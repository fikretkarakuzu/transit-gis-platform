import { fromLonLat, toLonLat } from 'ol/proj'
import WKT from 'ol/format/WKT'

const wktFormat = new WKT()

/** Maksimum hız (km/h → m/s) */
export const SIM_MAX_SPEED_KMH = 50
export const SIM_MAX_SPEED_MS = SIM_MAX_SPEED_KMH / 3.6
/** İvme / fren (m/s²) */
export const SIM_ACCELERATION_MS2 = 2.2
export const SIM_DECELERATION_MS2 = 3.5
/** Durakta bekleme */
export const SIM_STOP_WAIT_MS = 5000
/** Durağa varış eşiği (metre) */
export const SIM_ARRIVAL_THRESHOLD_M = 6
/** ETA hesabında hız ~0 iken kullanılan ortalama hız */
export const SIM_AVERAGE_SPEED_MS = 28 / 3.6

export const EMPTY_SIMULATION_DATA = {
  lon: null,
  lat: null,
  progress: 0,
  speedKmh: 0,
  nextStopName: '',
  distanceToNextMeters: 0,
  timeToNextSeconds: 0,
  totalEtaSeconds: 0,
  isWaitingAtStop: false,
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value))
}

/** Durak koordinatını EPSG:3857'ye çevirir. */
export function stationCoordinateTo3857(station) {
  const x = Number(station?.x ?? station?.X)
  const y = Number(station?.y ?? station?.Y)
  if (Number.isFinite(x) && Number.isFinite(y)) {
    if (Math.abs(x) > 180 || Math.abs(y) > 90) return [x, y]
    return fromLonLat([x, y])
  }

  const wkt = station?.stationWkt || station?.StationWkt
  if (wkt) {
    const geometry = wktFormat.readGeometry(wkt)
    const coords = geometry?.getCoordinates?.()
    if (Array.isArray(coords) && coords.length >= 2) {
      const [lon, lat] = coords
      if (Math.abs(lon) > 180 || Math.abs(lat) > 90) return [lon, lat]
      return fromLonLat([lon, lat])
    }
  }

  return null
}

/**
 * Hedef noktanın LineString başından itibaren projeksiyon uzunluğu (3857 birimi ≈ m).
 */
export function lengthAlongLineToPoint(line3857, targetPoint) {
  const coords = line3857.getCoordinates()
  if (!Array.isArray(coords) || coords.length < 2 || !targetPoint) return 0

  let bestDist = Infinity
  let bestAlong = 0
  let along = 0

  for (let i = 0; i < coords.length - 1; i += 1) {
    const a = coords[i]
    const b = coords[i + 1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const segLen = Math.hypot(dx, dy)
    if (segLen < 1e-9) continue

    const t = Math.max(0, Math.min(1, ((targetPoint[0] - a[0]) * dx + (targetPoint[1] - a[1]) * dy) / (segLen * segLen)))
    const px = a[0] + t * dx
    const py = a[1] + t * dy
    const d = Math.hypot(targetPoint[0] - px, targetPoint[1] - py)
    if (d < bestDist) {
      bestDist = d
      bestAlong = along + t * segLen
    }
    along += segLen
  }

  return bestAlong
}

/**
 * Durakların OSRM çizgisi üzerindeki fraction değerlerini hesaplar.
 * @returns {Array<{ name: string, fraction: number }>}
 */
export function buildStationFractionsAlongLine(line3857, stations) {
  const lineLength = line3857?.getLength?.() ?? 0
  if (!line3857 || lineLength <= 0) return []

  const ordered = Array.isArray(stations) ? [...stations] : []
  ordered.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0) || (a.id ?? 0) - (b.id ?? 0))

  const mapped = ordered.map((station, index) => {
    const coord = stationCoordinateTo3857(station)
    let fraction = index === 0 ? 0 : index / Math.max(1, ordered.length - 1)
    if (coord) {
      const along = lengthAlongLineToPoint(line3857, line3857.getClosestPoint(coord))
      fraction = clamp01(along / lineLength)
    }
    return {
      name: station.name || station.Name || `Durak ${index + 1}`,
      fraction,
    }
  })

  // Monoton artan fraction — sıralama bozulmasın
  for (let i = 1; i < mapped.length; i += 1) {
    if (mapped[i].fraction < mapped[i - 1].fraction) {
      mapped[i].fraction = mapped[i - 1].fraction
    }
  }

  if (mapped.length > 0) {
    mapped[0].fraction = 0
    if (mapped.length > 1) {
      mapped[mapped.length - 1].fraction = 1
    }
  }

  return mapped
}

export function createPhysicsState(line3857, stationFractions) {
  const lineLengthM = line3857.getLength()
  const stations = stationFractions.length > 0
    ? stationFractions
    : [{ name: 'Bitiş', fraction: 1 }]

  return {
    currentSpeed: 0,
    fraction: stations[0]?.fraction ?? 0,
    isWaitingAtStop: false,
    waitUntil: 0,
    targetStopIndex: Math.min(1, stations.length - 1),
    lastFrameTime: performance.now(),
    stations,
    lineLengthM,
    maxSpeedMs: SIM_MAX_SPEED_MS,
    accel: SIM_ACCELERATION_MS2,
    decel: SIM_DECELERATION_MS2,
    finished: false,
  }
}

/**
 * Kinematik bir adım — dt saniye.
 * Mutates phys.
 */
export function stepSimulationPhysics(phys, dt) {
  if (!phys || phys.finished || dt <= 0) return phys

  const { stations, lineLengthM, maxSpeedMs, accel, decel } = phys
  if (!stations.length || lineLengthM <= 0) {
    phys.finished = true
    return phys
  }

  if (phys.isWaitingAtStop) {
    if (Date.now() >= phys.waitUntil) {
      phys.isWaitingAtStop = false
      if (phys.targetStopIndex >= stations.length - 1) {
        phys.finished = true
        phys.currentSpeed = 0
        return phys
      }
      phys.targetStopIndex += 1
    } else {
      phys.currentSpeed = 0
      return phys
    }
  }

  const target = stations[phys.targetStopIndex]
  if (!target) {
    phys.finished = true
    return phys
  }

  const distToTarget = Math.max(0, (target.fraction - phys.fraction) * lineLengthM)
  const speed = phys.currentSpeed
  const brakingDist = (speed * speed) / (2 * Math.max(decel, 0.01))

  if (distToTarget <= SIM_ARRIVAL_THRESHOLD_M) {
    phys.fraction = target.fraction
    phys.currentSpeed = 0
    if (phys.targetStopIndex >= stations.length - 1) {
      phys.finished = true
      return phys
    }
    phys.isWaitingAtStop = true
    phys.waitUntil = Date.now() + SIM_STOP_WAIT_MS
    return phys
  }

  if (distToTarget <= brakingDist) {
    phys.currentSpeed = Math.max(0, speed - decel * dt)
  } else if (speed < maxSpeedMs) {
    phys.currentSpeed = Math.min(maxSpeedMs, speed + accel * dt)
  } else {
    phys.currentSpeed = maxSpeedMs
  }

  // Sıfır hızda (kalkış) minimum itiş — yoksa fren mesafesi 0 iken takılı kalır
  if (phys.currentSpeed < 0.15 && distToTarget > SIM_ARRIVAL_THRESHOLD_M) {
    phys.currentSpeed = Math.min(maxSpeedMs, phys.currentSpeed + accel * dt)
  }

  const distanceThisFrame = phys.currentSpeed * dt
  const deltaFraction = distanceThisFrame / lineLengthM
  phys.fraction = Math.min(target.fraction, phys.fraction + deltaFraction)

  if (phys.fraction >= target.fraction - 1e-8 && distToTarget - distanceThisFrame <= SIM_ARRIVAL_THRESHOLD_M) {
    phys.fraction = target.fraction
    phys.currentSpeed = 0
    if (phys.targetStopIndex >= stations.length - 1) {
      phys.finished = true
    } else {
      phys.isWaitingAtStop = true
      phys.waitUntil = Date.now() + SIM_STOP_WAIT_MS
    }
  }

  return phys
}

/** Anlık telemetri paketi (SignalR + UI). */
export function buildSimulationTelemetry(phys, line3857) {
  if (!phys || !line3857) return { ...EMPTY_SIMULATION_DATA }

  const { stations, lineLengthM, fraction, currentSpeed, isWaitingAtStop, waitUntil } = phys
  const target = stations[phys.targetStopIndex] || stations[stations.length - 1]
  const last = stations[stations.length - 1]
  const distToNext = Math.max(0, ((target?.fraction ?? 1) - fraction) * lineLengthM)
  const distToEnd = Math.max(0, ((last?.fraction ?? 1) - fraction) * lineLengthM)
  const speedKmh = currentSpeed * 3.6
  const speedForEta = currentSpeed > 1 ? currentSpeed : SIM_AVERAGE_SPEED_MS
  const timeToNextSeconds = isWaitingAtStop
    ? Math.max(0, (waitUntil - Date.now()) / 1000)
    : distToNext / speedForEta

  const remainingStopWaits = stations.filter((s) => s.fraction > fraction + 1e-4).length
  const waitPenalty = Math.max(0, remainingStopWaits - (isWaitingAtStop ? 0 : 1)) * (SIM_STOP_WAIT_MS / 1000)
  const waitingNow = isWaitingAtStop ? Math.max(0, (waitUntil - Date.now()) / 1000) : 0
  const totalEtaSeconds = distToEnd / SIM_AVERAGE_SPEED_MS + waitPenalty + waitingNow

  const coord3857 = line3857.getCoordinateAt(clamp01(fraction))
  const [lon, lat] = toLonLat(coord3857)

  return {
    lon,
    lat,
    progress: clamp01(fraction),
    speedKmh,
    nextStopName: target?.name || '',
    distanceToNextMeters: isWaitingAtStop ? 0 : distToNext,
    timeToNextSeconds,
    totalEtaSeconds,
    isWaitingAtStop: Boolean(isWaitingAtStop),
  }
}

export function formatDurationLabel(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  if (s < 60) return `${s} sn`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return rem > 0 ? `${m} dk ${rem} sn` : `${m} dk`
  const h = Math.floor(m / 60)
  const rm = m % 60
  return rm > 0 ? `${h} sa ${rm} dk` : `${h} sa`
}

export function formatDistanceLabel(meters) {
  const m = Math.max(0, Number(meters) || 0)
  if (m < 1000) return `${Math.round(m)} m`
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`
}
