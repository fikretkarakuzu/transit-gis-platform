import { useCallback, useEffect, useRef, useState } from 'react'
import * as signalR from '@microsoft/signalr'
import { MAP_API_BASE } from '../utils/mapApi'

/** Backend SimulationHub endpoint (JWT access_token query ile). */
export const SIMULATION_HUB_URL = `${MAP_API_BASE}/simulationHub`

function readAccessToken() {
  return localStorage.getItem('token') || ''
}

/**
 * Canlı araç simülasyonu SignalR bağlantısı.
 * Admin yayınlar (UpdateVehicleLocation); kullanıcılar ReceiveVehicleLocation ile dinler.
 */
export function useSimulationHub() {
  const connectionRef = useRef(null)
  const [connectionState, setConnectionState] = useState(signalR.HubConnectionState.Disconnected)
  const [lastError, setLastError] = useState(null)

  const getConnection = useCallback(() => {
    if (connectionRef.current) return connectionRef.current

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(SIMULATION_HUB_URL, {
        accessTokenFactory: () => readAccessToken(),
        withCredentials: true,
      })
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Information)
      .build()

    connection.onreconnecting(() => {
      setConnectionState(signalR.HubConnectionState.Reconnecting)
    })
    connection.onreconnected(() => {
      setConnectionState(signalR.HubConnectionState.Connected)
    })
    connection.onclose(() => {
      setConnectionState(signalR.HubConnectionState.Disconnected)
    })

    connectionRef.current = connection
    return connection
  }, [])

  const ensureConnected = useCallback(async () => {
    const connection = getConnection()
    if (connection.state === signalR.HubConnectionState.Connected) {
      setConnectionState(connection.state)
      return connection
    }
    if (connection.state === signalR.HubConnectionState.Connecting
      || connection.state === signalR.HubConnectionState.Reconnecting) {
      // Kısa bekleme — mevcut handshake bitsin
      await new Promise((resolve) => setTimeout(resolve, 300))
      if (connection.state === signalR.HubConnectionState.Connected) return connection
    }

    try {
      setLastError(null)
      await connection.start()
      setConnectionState(connection.state)
      return connection
    } catch (err) {
      setLastError(err)
      setConnectionState(connection.state)
      throw err
    }
  }, [getConnection])

  const joinRouteGroup = useCallback(async (routeId) => {
    const connection = await ensureConnected()
    await connection.invoke('JoinRouteGroup', String(routeId))
  }, [ensureConnected])

  /** Admin: simülasyon başlat (grup + sistem logu). */
  const startSimulation = useCallback(async (routeId) => {
    const connection = await ensureConnected()
    await connection.invoke('StartSimulation', String(routeId))
  }, [ensureConnected])

  const leaveRouteGroup = useCallback(async (routeId) => {
    const connection = connectionRef.current
    if (!connection || connection.state !== signalR.HubConnectionState.Connected) return
    await connection.invoke('LeaveRouteGroup', String(routeId))
  }, [])

  const updateVehicleLocation = useCallback(async (
    routeId,
    lon,
    lat,
    progress,
    speedKmh = 0,
    nextStopName = '',
    distanceToNextMeters = 0,
    timeToNextSeconds = 0,
    totalEtaSeconds = 0,
  ) => {
    const connection = await ensureConnected()
    await connection.invoke(
      'UpdateVehicleLocation',
      String(routeId),
      lon,
      lat,
      progress,
      speedKmh,
      nextStopName ?? '',
      distanceToNextMeters,
      timeToNextSeconds,
      totalEtaSeconds,
    )
  }, [ensureConnected])

  const stopSimulation = useCallback(async (routeId) => {
    const connection = await ensureConnected()
    await connection.invoke('StopSimulation', String(routeId))
  }, [ensureConnected])

  const onReceiveVehicleLocation = useCallback((handler) => {
    const connection = getConnection()
    connection.on('ReceiveVehicleLocation', handler)
    return () => connection.off('ReceiveVehicleLocation', handler)
  }, [getConnection])

  const onSimulationStopped = useCallback((handler) => {
    const connection = getConnection()
    connection.on('SimulationStopped', handler)
    return () => connection.off('SimulationStopped', handler)
  }, [getConnection])

  useEffect(() => () => {
    const connection = connectionRef.current
    if (!connection) return
    connection.stop().catch(() => {})
    connectionRef.current = null
  }, [])

  return {
    connectionState,
    lastError,
    ensureConnected,
    joinRouteGroup,
    startSimulation,
    leaveRouteGroup,
    updateVehicleLocation,
    stopSimulation,
    onReceiveVehicleLocation,
    onSimulationStopped,
  }
}
