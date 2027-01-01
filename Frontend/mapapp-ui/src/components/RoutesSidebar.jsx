import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bus,
  Crosshair,
  Gauge,
  Lock,
  LockOpen,
  MapPin,
  MoreVertical,
  Play,
  Radio,
  ScanSearch,
  Square,
  Timer,
  Trash2,
} from 'lucide-react'
import WKT from 'ol/format/WKT'
import { getLength } from 'ol/sphere'
import toast from 'react-hot-toast'
import ConfirmModal from './ConfirmModal'
import { useDrawingsPanel } from '../context/DrawingsPanelContext'
import {
  deleteTransportRoute,
  fetchTransportRoutes,
  normalizeTransportRoute,
} from '../utils/transportApi'
import {
  EMPTY_SIMULATION_DATA,
  formatDistanceLabel,
  formatDurationLabel,
} from '../utils/simulationPhysics'

const wktFormat = new WKT()
const DEFAULT_COLOR = '#3498db'

/** OSRM LineString WKT → km (yoksa null). */
function computeRouteLengthKm(routeWkt) {
  if (!routeWkt || typeof routeWkt !== 'string' || !routeWkt.trim()) return null
  try {
    const geometry = wktFormat.readGeometry(routeWkt.trim())
    if (!geometry || geometry.getType() !== 'LineString') return null
    const lengthM = getLength(geometry, { projection: 'EPSG:4326' })
    if (!Number.isFinite(lengthM) || lengthM <= 0) return null
    return lengthM / 1000
  } catch {
    return null
  }
}

function formatLengthLabel(km) {
  if (km == null) return 'Bilinmiyor'
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km.toFixed(km < 10 ? 1 : 0)} km`
}

/**
 * Güzergah ve Simülasyon Paneli — sağ kenardan açılır, Arşiv ile exclusive.
 */
export default function RoutesSidebar({
  forceHidden = false,
  canSimulate = false,
  canFollow = false,
  canDelete = false,
  isSimulationRunning = false,
  isFollowingSimulation = false,
  activeSimulationRouteId = null,
  simulationData = EMPTY_SIMULATION_DATA,
  isCameraLocked = true,
  isCoverageActive = false,
  onCoverageActiveChange,
  onStartSimulation,
  onStopSimulation,
  onFollowRoute,
  onLeaveFollow,
  onToggleCameraLock,
  onRouteDeleted,
}) {
  const {
    activeRightPanel,
    isRoutesSidebarOpen,
    toggleRoutesSidebar,
    setRoutesSidebarOpen,
    zoomToRoute,
    registerRefreshRoutesHandler,
  } = useDrawingsPanel()

  const [routes, setRoutes] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [expandedId, setExpandedId] = useState(null)
  const [menuOpenId, setMenuOpenId] = useState(null)
  const [pendingDeleteRoute, setPendingDeleteRoute] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const menuRef = useRef(null)

  const isLiveSession = isSimulationRunning || isFollowingSimulation
  const liveRouteId = activeSimulationRouteId != null ? Number(activeSimulationRouteId) : null

  const fetchRoutes = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchTransportRoutes()
      const normalized = (Array.isArray(data) ? data : [])
        .map(normalizeTransportRoute)
        .filter(Boolean)
      setRoutes(normalized)
    } catch (err) {
      console.error('Güzergah listesi yüklenemedi', err)
      setError(err.message || 'Güzergah listesi yüklenemedi.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    return registerRefreshRoutesHandler(fetchRoutes)
  }, [registerRefreshRoutesHandler, fetchRoutes])

  useEffect(() => {
    if (isRoutesSidebarOpen && !forceHidden) {
      fetchRoutes()
    }
  }, [isRoutesSidebarOpen, forceHidden, fetchRoutes])

  useEffect(() => {
    if (forceHidden) {
      setRoutesSidebarOpen(false)
      setMenuOpenId(null)
    }
  }, [forceHidden, setRoutesSidebarOpen])

  useEffect(() => {
    if (menuOpenId == null) return undefined
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpenId(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpenId])

  // Canlı oturum başlayınca ilgili kartı açık tut
  useEffect(() => {
    if (liveRouteId != null) {
      setExpandedId(liveRouteId)
    }
  }, [liveRouteId])

  const handleToggle = () => {
    toggleRoutesSidebar()
    setMenuOpenId(null)
  }

  const handleCardToggle = (route) => {
    const id = Number(route.id)
    const nextExpanded = expandedId === id ? null : id
    setExpandedId(nextExpanded)
    setMenuOpenId(null)
    if (nextExpanded != null) {
      zoomToRoute(route)
    }
  }

  const confirmDelete = async () => {
    const route = pendingDeleteRoute
    if (!route?.id) return
    setDeleting(true)
    try {
      await deleteTransportRoute(route.id)
      setRoutes((prev) => prev.filter((r) => Number(r.id) !== Number(route.id)))
      if (expandedId === Number(route.id)) setExpandedId(null)
      setPendingDeleteRoute(null)
      toast.success('Güzergah silindi.')
      onRouteDeleted?.(route)
    } catch (err) {
      toast.error(err.message || 'Güzergah silinemedi.')
    } finally {
      setDeleting(false)
    }
  }

  const showRailButton = !forceHidden && activeRightPanel !== 'archive'

  if (forceHidden) return null

  return (
    <>
      {showRailButton && (
        <button
          type="button"
          onClick={handleToggle}
          aria-label={isRoutesSidebarOpen ? 'Güzergah panelini kapat' : 'Güzergah panelini aç'}
          aria-expanded={isRoutesSidebarOpen}
          title={isRoutesSidebarOpen ? 'Kapat' : 'Güzergah ve Simülasyon'}
          className="fixed z-40 flex h-16 w-10 items-center justify-center rounded-l-lg border border-r-0 border-slate-700 bg-slate-900 text-slate-300 shadow-lg transition-[right] duration-300 ease-in-out hover:bg-slate-800 hover:text-white"
          style={{
            top: 'calc(33.333% + 4.5rem)',
            right: isRoutesSidebarOpen ? '20rem' : '0',
          }}
        >
          {isRoutesSidebarOpen ? (
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          ) : (
            <Bus className="h-5 w-5 text-amber-300" aria-hidden="true" />
          )}
        </button>
      )}

      <aside
        className={`fixed right-0 top-24 z-40 flex h-[calc(100vh-6rem)] w-80 flex-col rounded-2xl bg-slate-900 text-white shadow-2xl transition-transform duration-300 ease-in-out ${
          isRoutesSidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        aria-label="Güzergah ve Simülasyon Paneli"
        aria-hidden={!isRoutesSidebarOpen}
      >
        <div className="relative flex shrink-0 flex-col gap-1 border-b border-slate-700/80 px-4 py-4">
          <div className="flex items-center gap-2 text-amber-300">
            <Bus className="h-4 w-4" />
            <span className="text-[11px] font-semibold uppercase tracking-wide">Ulaşım</span>
          </div>
          <h2 className="text-sm font-semibold tracking-tight text-white">
            Güzergah ve Simülasyon
          </h2>
          <p className="text-xs text-slate-400">
            {loading ? 'Yükleniyor...' : `${routes.length} güzergah`}
          </p>
          <button
            type="button"
            onClick={fetchRoutes}
            disabled={loading}
            className="absolute right-3 top-3 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          >
            Yenile
          </button>

          {/* Kapsam / Kör Nokta — BBOX tematik heatmap toggle */}
          <div
            className={`mt-3 flex items-center justify-between gap-3 rounded-2xl border px-3 py-3 backdrop-blur-sm transition-colors ${
              isCoverageActive
                ? 'border-violet-400/40 bg-violet-500/15 shadow-lg shadow-violet-950/30'
                : 'border-white/10 bg-slate-950/50'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    isCoverageActive
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <ScanSearch className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    Kapsam ve Kör Nokta Analizi
                  </p>
                  <p className="truncate text-[10px] text-slate-400">
                    {isCoverageActive ? 'Harita hareketiyle BBOX güncellenir' : 'Tematik ısı haritası kapalı'}
                  </p>
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isCoverageActive}
              aria-label="Kapsam ve Kör Nokta Analizi"
              onClick={() => onCoverageActiveChange?.(!isCoverageActive)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                isCoverageActive ? 'bg-violet-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  isCoverageActive ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="archive-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {error && (
            <div className="px-2 py-6 text-center text-sm text-red-400">{error}</div>
          )}

          {!error && !loading && routes.length === 0 && (
            <div className="px-2 py-10 text-center text-sm text-slate-400">
              Henüz güzergah kaydı bulunmuyor.
            </div>
          )}

          {!error && routes.length > 0 && (
            <ul className="list-none space-y-2.5 p-0">
              {routes.map((route) => {
                const routeId = Number(route.id)
                const isExpanded = expandedId === routeId
                const isLiveCard = isLiveSession && liveRouteId === routeId
                const stationCount = Array.isArray(route.stations) ? route.stations.length : 0
                const lengthKm = computeRouteLengthKm(route.routeWkt)
                const swatch = route.color || DEFAULT_COLOR

                return (
                  <li key={routeId}>
                    <div
                      className={`rounded-xl bg-slate-800 shadow-md transition-colors ${
                        isExpanded ? 'ring-1 ring-amber-500/40' : 'hover:bg-slate-700'
                      } ${isLiveCard ? 'ring-1 ring-amber-400/60' : ''}`}
                    >
                      <div className="flex items-start gap-2 p-3.5">
                        <button
                          type="button"
                          onClick={() => handleCardToggle(route)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        >
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900/80 text-amber-300">
                            <Bus className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-slate-100" title={route.name}>
                                {route.name || 'Adsız güzergah'}
                              </span>
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded shadow-sm ring-1 ring-slate-600/50"
                                style={{ backgroundColor: swatch }}
                              />
                            </div>
                            {!isExpanded && (
                              <span className="mt-0.5 block text-xs text-slate-400">
                                {stationCount} durak
                              </span>
                            )}
                          </div>
                        </button>

                        {canDelete && !isLiveCard && (
                          <div className="relative shrink-0" ref={menuOpenId === routeId ? menuRef : null}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setMenuOpenId((prev) => (prev === routeId ? null : routeId))
                              }}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-700 hover:text-white"
                              aria-label="Güzergah menüsü"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                            {menuOpenId === routeId && (
                              <div className="absolute right-0 top-full z-20 mt-1 min-w-[7.5rem] overflow-hidden rounded-lg border border-slate-600 bg-slate-900 shadow-xl">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setMenuOpenId(null)
                                    setPendingDeleteRoute(route)
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-400 hover:bg-red-500/10"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Sil
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-700/60 px-3.5 pb-3.5 pt-3">
                          {isLiveCard ? (
                            <LiveTrackingBody
                              mode={isFollowingSimulation ? 'watch' : 'broadcast'}
                              simulationData={simulationData}
                              isCameraLocked={isCameraLocked}
                              onToggleCameraLock={onToggleCameraLock}
                              onStop={() => {
                                if (isFollowingSimulation) {
                                  onLeaveFollow?.(routeId)
                                } else {
                                  onStopSimulation?.(routeId)
                                }
                              }}
                            />
                          ) : (
                            <>
                              <div className="mb-3 flex gap-2">
                                <div className="flex-1 rounded-lg border border-slate-700/80 bg-slate-900/60 px-2.5 py-2">
                                  <p className="text-[10px] uppercase tracking-wide text-slate-500">Durak</p>
                                  <p className="text-sm font-semibold text-sky-300">{stationCount} Durak</p>
                                </div>
                                <div className="flex-1 rounded-lg border border-slate-700/80 bg-slate-900/60 px-2.5 py-2">
                                  <p className="text-[10px] uppercase tracking-wide text-slate-500">Rota</p>
                                  <p className="text-sm font-semibold text-slate-100">
                                    {formatLengthLabel(lengthKm)}
                                  </p>
                                </div>
                              </div>

                              {canSimulate && (
                                <button
                                  type="button"
                                  onClick={() => onStartSimulation?.(routeId)}
                                  disabled={isLiveSession}
                                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-amber-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-amber-950/40 hover:bg-amber-400 disabled:opacity-60"
                                >
                                  <Play className="h-4 w-4 shrink-0 fill-current" />
                                  Simülasyonu Başlat
                                </button>
                              )}

                              {canFollow && !canSimulate && (
                                <button
                                  type="button"
                                  onClick={() => onFollowRoute?.(routeId)}
                                  disabled={isLiveSession}
                                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-400/40 bg-sky-500/15 px-4 py-3 text-sm font-semibold text-sky-100 hover:bg-sky-500/25 disabled:opacity-60"
                                >
                                  <Radio className="h-4 w-4 shrink-0" />
                                  Takip Et
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </aside>

      <ConfirmModal
        isOpen={Boolean(pendingDeleteRoute)}
        onClose={() => !deleting && setPendingDeleteRoute(null)}
        onConfirm={confirmDelete}
        title="Güzergahı sil"
        message={
          pendingDeleteRoute
            ? `"${pendingDeleteRoute.name || 'Güzergah'}" kalıcı olarak silinecek. Bu işlem geri alınamaz.`
            : ''
        }
        danger
        isBusy={deleting}
        confirmLabel="Evet, Sil"
      />
    </>
  )
}

/** Kart içi canlı takip / simülasyon telemetrisi. */
function LiveTrackingBody({
  mode = 'broadcast',
  simulationData = EMPTY_SIMULATION_DATA,
  isCameraLocked = true,
  onToggleCameraLock,
  onStop,
}) {
  const isWatch = mode === 'watch'
  const speedKmh = Math.max(0, Math.round(Number(simulationData?.speedKmh) || 0))
  const nextStop = simulationData?.nextStopName || '—'
  const isWaiting = Boolean(simulationData?.isWaitingAtStop)
    || (speedKmh < 1 && Number(simulationData?.distanceToNextMeters) < 12)
  const distanceLabel = formatDistanceLabel(simulationData?.distanceToNextMeters)
  const timeToNextLabel = formatDurationLabel(simulationData?.timeToNextSeconds)
  const etaLabel = formatDurationLabel(simulationData?.totalEtaSeconds)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80">
          {isWatch ? 'Canlı Takip' : 'Canlı Simülasyon'}
        </p>
        <div className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
      </div>

      <div className="rounded-xl border border-amber-500/25 bg-gradient-to-br from-slate-950 to-slate-900 px-3 py-3">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Hız</p>
            <p className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-3xl font-bold tabular-nums tracking-tight text-amber-300">
                {speedKmh}
              </span>
              <span className="text-xs font-semibold text-slate-400">km/s</span>
            </p>
          </div>
          <Gauge className="mb-1 h-5 w-5 text-amber-500/70" aria-hidden="true" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2">
        <div className="rounded-lg border border-slate-700/70 bg-slate-950/70 px-2.5 py-2">
          <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
            <MapPin className="h-3 w-3" />
            Sonraki Durak
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-sky-200" title={nextStop}>
            Hedef: {nextStop}
          </p>
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-slate-950/70 px-2.5 py-2">
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Durağa Kalan</p>
          {isWaiting ? (
            <p className="mt-0.5 text-sm font-semibold text-emerald-300">
              Yolcu İndiriyor…
            </p>
          ) : (
            <p className="mt-0.5 text-sm font-semibold text-slate-100">
              {distanceLabel}
              <span className="font-normal text-slate-400"> (~ {timeToNextLabel})</span>
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-700/70 bg-slate-950/70 px-2.5 py-2">
          <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-slate-500">
            <Timer className="h-3 w-3" />
            Tahmini Varış (ETA)
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">
            Son durağa ~ {etaLabel}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleCameraLock}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800"
      >
        {isCameraLocked ? (
          <>
            <LockOpen className="h-4 w-4 text-sky-300" />
            Kamera Kilidini Bırak
          </>
        ) : (
          <>
            <Crosshair className="h-4 w-4 text-amber-300" />
            Araca Odaklan
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onStop}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-400/50 bg-red-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
      >
        {isWatch ? (
          <>
            <Radio className="h-4 w-4" />
            Takibi Bırak
          </>
        ) : (
          <>
            <Square className="h-3.5 w-3.5 fill-current" />
            Simülasyonu Durdur
          </>
        )}
      </button>

      {isCameraLocked && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Lock className="h-3 w-3" />
          Kamera aracı takip ediyor
        </p>
      )}
    </div>
  )
}
