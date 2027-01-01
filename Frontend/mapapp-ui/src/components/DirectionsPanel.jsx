import { useEffect, useRef, useState } from 'react'
import {
  Bus,
  Crosshair,
  Footprints,
  MapPin,
  MapPinned,
  Navigation,
  Plus,
  Radar,
  Route,
  Timer,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import {
  fetchDirections,
  formatCoordLabel,
  formatDistanceMeters,
  formatDurationMinutes,
} from '../utils/routingApi'
import { searchPois } from '../utils/poiApi'
import {
  computeAccessibilityWeight,
  fetchReachabilitySurface,
  fetchReachablePoisList,
} from '../utils/accessibilityAnalysis'
import { resolvePoiCategoryColor } from '../utils/poiStyles'

const SEARCH_DEBOUNCE_MS = 300
const ACCESSIBILITY_START_ID = 'accessibility-start'

function createEmptyWaypoint(id) {
  return {
    id,
    coord: null,
    searchText: '',
    searchResults: [],
    isSearching: false,
  }
}

function getPoiCoordinate(poi) {
  const lon = Number(poi?.x ?? poi?.X ?? poi?.lon ?? poi?.Lon)
  const lat = Number(poi?.y ?? poi?.Y ?? poi?.lat ?? poi?.Lat)
  if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon }

  const wkt = String(poi?.wkt ?? poi?.Wkt ?? '')
  const match = wkt.match(/POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i)
  if (!match) return null
  const wktLon = Number(match[1])
  const wktLat = Number(match[2])
  return Number.isFinite(wktLat) && Number.isFinite(wktLon)
    ? { lat: wktLat, lon: wktLon }
    : null
}

/**
 * Sol kenar panel — Yol Tarifi + Ulaşılabilirlik Analizi sekmeleri.
 */
export default function DirectionsPanel({
  forceHidden = false,
  selectingPoint = null,
  onSelectingPointChange,
  waypoints = [],
  onWaypointsChange,
  onWaypointSelected,
  onRouteCalculated,
  onClearRoute,
  analysisStartPoint = null,
  onAnalysisStartPointChange,
  onAccessibilityHeatmapUpdate,
  onClearAccessibilityHeatmap,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState('navigation') // 'navigation' | 'accessibility'
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [activeSearchId, setActiveSearchId] = useState(null)
  const searchTimersRef = useRef(new Map())
  const searchRequestIdsRef = useRef(new Map())

  // Ulaşılabilirlik analizi state
  const [analysisMode, setAnalysisMode] = useState('walk') // 'walk' | 'transit'
  const [analysisMaxTime, setAnalysisMaxTime] = useState(15)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [analysisResults, setAnalysisResults] = useState([])
  const [analysisStartSearch, setAnalysisStartSearch] = useState({
    searchText: '',
    searchResults: [],
    isSearching: false,
  })

  useEffect(() => () => {
    searchTimersRef.current.forEach((timer) => clearTimeout(timer))
    searchTimersRef.current.clear()
  }, [])

  // Haritadan seçilen accessibility noktasını input metnine yansıt
  useEffect(() => {
    if (!analysisStartPoint) return
    setAnalysisStartSearch((prev) => ({
      ...prev,
      searchText: analysisStartPoint.name
        || formatCoordLabel({ lat: analysisStartPoint.lat, lon: analysisStartPoint.lon }),
      searchResults: [],
      isSearching: false,
    }))
  }, [analysisStartPoint])

  if (forceHidden) return null

  const allPointsSelected = waypoints.length >= 2 && waypoints.every((item) => item.coord)

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev
      if (!next) {
        onSelectingPointChange?.(null)
        setActiveSearchId(null)
      }
      return next
    })
  }

  const handleTabChange = (tab) => {
    setActiveTab(tab)
    onSelectingPointChange?.(null)
    setActiveSearchId(null)
  }

  const handlePick = (waypoint) => {
    const next = selectingPoint === waypoint.id ? null : waypoint.id
    const timer = searchTimersRef.current.get(waypoint.id)
    if (timer) clearTimeout(timer)
    searchRequestIdsRef.current.set(
      waypoint.id,
      (searchRequestIdsRef.current.get(waypoint.id) ?? 0) + 1,
    )
    updateWaypoint(waypoint.id, { searchResults: [], isSearching: false })
    setActiveSearchId(null)
    onSelectingPointChange?.(next)
    if (next) {
      const index = waypoints.findIndex((item) => item.id === waypoint.id)
      const label = index === 0
        ? 'başlangıç'
        : index === waypoints.length - 1
          ? 'bitiş'
          : `${index}. ara`
      toast(`Haritadan ${label} noktasını seçin`, {
        id: 'directions-pick',
      })
    }
  }

  const updateWaypoint = (id, patch) => {
    onWaypointsChange?.((items) => items.map((item) => (
      item.id === id ? { ...item, ...patch } : item
    )))
    setResult(null)
    setError(null)
  }

  const runDebouncedPoiSearch = (id, value, applyResults) => {
    const trimmed = value.trim()
    const previousTimer = searchTimersRef.current.get(id)
    if (previousTimer) clearTimeout(previousTimer)

    const requestId = (searchRequestIdsRef.current.get(id) ?? 0) + 1
    searchRequestIdsRef.current.set(id, requestId)
    setActiveSearchId(id)

    if (trimmed.length < 2) {
      applyResults({ searchResults: [], isSearching: false })
      return
    }

    applyResults({ isSearching: true, searchResults: [] })

    const timer = setTimeout(async () => {
      try {
        const data = await searchPois(trimmed)
        if (searchRequestIdsRef.current.get(id) !== requestId) return
        applyResults({
          searchResults: Array.isArray(data) ? data : [],
          isSearching: false,
        })
      } catch (searchError) {
        if (searchRequestIdsRef.current.get(id) !== requestId) return
        console.error('POI araması başarısız:', searchError)
        applyResults({ searchResults: [], isSearching: false })
      }
    }, SEARCH_DEBOUNCE_MS)

    searchTimersRef.current.set(id, timer)
  }

  const handleSearchTextChange = (waypoint, value) => {
    updateWaypoint(waypoint.id, {
      searchText: value,
      coord: null,
      searchResults: [],
      isSearching: value.trim().length >= 2,
    })
    runDebouncedPoiSearch(waypoint.id, value, (patch) => {
      updateWaypoint(waypoint.id, patch)
    })
  }

  const handlePoiSelect = (waypoint, poi) => {
    const coord = getPoiCoordinate(poi)
    if (!coord) {
      toast.error('POI koordinatı okunamadı.')
      return
    }

    const timer = searchTimersRef.current.get(waypoint.id)
    if (timer) clearTimeout(timer)
    searchRequestIdsRef.current.set(
      waypoint.id,
      (searchRequestIdsRef.current.get(waypoint.id) ?? 0) + 1,
    )

    updateWaypoint(waypoint.id, {
      coord,
      searchText: poi.name ?? poi.Name ?? formatCoordLabel(coord),
      searchResults: [],
      isSearching: false,
    })
    setActiveSearchId(null)
    onSelectingPointChange?.(null)
    onWaypointSelected?.(coord)
    onClearRoute?.()
  }

  const addWaypoint = () => {
    const waypoint = {
      ...createEmptyWaypoint(`directions-waypoint-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    }
    onWaypointsChange?.([
      ...waypoints.slice(0, -1),
      waypoint,
      waypoints[waypoints.length - 1],
    ])
    setResult(null)
  }

  const removeWaypoint = (id) => {
    if (selectingPoint === id) onSelectingPointChange?.(null)
    const timer = searchTimersRef.current.get(id)
    if (timer) clearTimeout(timer)
    searchTimersRef.current.delete(id)
    searchRequestIdsRef.current.delete(id)
    if (activeSearchId === id) setActiveSearchId(null)
    onWaypointsChange?.(waypoints.filter((item) => item.id !== id))
    setResult(null)
    setError(null)
  }

  const handleClear = () => {
    onSelectingPointChange?.(null)
    onWaypointsChange?.([
      createEmptyWaypoint('directions-start'),
      createEmptyWaypoint('directions-end'),
    ])
    setResult(null)
    setError(null)
    onClearRoute?.()
  }

  const handleCalculate = async () => {
    if (!allPointsSelected) {
      toast.error('Tüm rota noktalarını seçin.')
      return
    }

    onSelectingPointChange?.(null)
    setLoading(true)
    setError(null)

    try {
      const data = await fetchDirections(waypoints.map((item) => item.coord))

      if (!data.steps?.length) {
        setResult(null)
        setError(data.message || 'Rota bulunamadı.')
        onClearRoute?.()
        toast.error(data.message || 'Rota bulunamadı.')
        return
      }

      setResult(data)
      await onRouteCalculated?.(data)
      toast.success('Yol tarifi hazır.')
    } catch (err) {
      setResult(null)
      setError(err.message || 'Yol tarifi alınamadı.')
      onClearRoute?.()
      toast.error(err.message || 'Yol tarifi alınamadı.')
    } finally {
      setLoading(false)
    }
  }

  // ── Ulaşılabilirlik: başlangıç noktası arama / seçim ───────────────────

  const handleAnalysisSearchTextChange = (value) => {
    setAnalysisStartSearch((prev) => ({
      ...prev,
      searchText: value,
    }))
    onAnalysisStartPointChange?.(null)
    runDebouncedPoiSearch(ACCESSIBILITY_START_ID, value, (patch) => {
      setAnalysisStartSearch((prev) => ({ ...prev, ...patch }))
    })
  }

  const handleAnalysisPoiSelect = (poi) => {
    const coord = getPoiCoordinate(poi)
    if (!coord) {
      toast.error('POI koordinatı okunamadı.')
      return
    }
    const name = poi.name ?? poi.Name ?? formatCoordLabel(coord)
    const timer = searchTimersRef.current.get(ACCESSIBILITY_START_ID)
    if (timer) clearTimeout(timer)
    searchRequestIdsRef.current.set(
      ACCESSIBILITY_START_ID,
      (searchRequestIdsRef.current.get(ACCESSIBILITY_START_ID) ?? 0) + 1,
    )
    setAnalysisStartSearch({
      searchText: name,
      searchResults: [],
      isSearching: false,
    })
    setActiveSearchId(null)
    onSelectingPointChange?.(null)
    onAnalysisStartPointChange?.({ ...coord, name })
    onWaypointSelected?.(coord)
  }

  const handleAnalysisPick = () => {
    const next = selectingPoint === ACCESSIBILITY_START_ID ? null : ACCESSIBILITY_START_ID
    setActiveSearchId(null)
    setAnalysisStartSearch((prev) => ({ ...prev, searchResults: [], isSearching: false }))
    onSelectingPointChange?.(next)
    if (next) {
      toast('Haritadan analiz başlangıç noktasını seçin', { id: 'directions-pick' })
    }
  }

  const handleAnalysisClearStart = () => {
    setAnalysisStartSearch({ searchText: '', searchResults: [], isSearching: false })
    setActiveSearchId(null)
    onAnalysisStartPointChange?.(null)
    onClearAccessibilityHeatmap?.()
    setAnalysisResults([])
  }

  const handleStartAnalysis = async () => {
    if (!analysisStartPoint?.lat || !analysisStartPoint?.lon) {
      toast.error('Analiz için başlangıç noktası seçin.')
      return
    }

    onSelectingPointChange?.(null)
    setAnalysisLoading(true)
    setAnalysisResults([])
    onClearAccessibilityHeatmap?.()

    try {
      const params = {
        lat: analysisStartPoint.lat,
        lon: analysisStartPoint.lon,
        minutes: analysisMaxTime,
      }

      const [surface, pois] = await Promise.all([
        fetchReachabilitySurface({ ...params, mode: analysisMode }),
        fetchReachablePoisList(params),
      ])

      const maxSeconds = analysisMaxTime * 60
      const surfaceFeatures = surface.map((point) => ({
        ...point,
        weight: computeAccessibilityWeight(point.durationSeconds, maxSeconds),
      }))

      // Isı haritası SADECE ızgara yüzeyi — POI'ler haritaya eklenmez
      onAccessibilityHeatmapUpdate?.(surfaceFeatures)
      setAnalysisResults(pois)

      if (surfaceFeatures.length === 0 && pois.length === 0) {
        toast('Bu sürede ulaşılabilir alan bulunamadı.')
      } else {
        toast.success(
          `Yüzey: ${surfaceFeatures.length} nokta · Liste: ${pois.length} POI`,
        )
      }
    } catch (err) {
      setAnalysisResults([])
      onClearAccessibilityHeatmap?.()
      toast.error(err.message || 'Analiz başarısız.')
    } finally {
      setAnalysisLoading(false)
    }
  }

  const isSelectingAccessibility = selectingPoint === ACCESSIBILITY_START_ID
  const isSelectingAnything = Boolean(selectingPoint)

  return (
    <div className="pointer-events-none absolute left-4 top-[10.5rem] z-50 flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Navigasyon panelini kapat' : 'Navigasyon panelini aç'}
        title="Navigasyon"
        className={`pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl shadow-emerald-950/40 transition-all duration-300 hover:bg-emerald-500 ${
          isOpen ? 'ring-2 ring-emerald-300/50 ring-offset-2 ring-offset-slate-950' : ''
        } ${isSelectingAnything ? 'animate-pulse' : ''}`}
      >
        <Navigation className="h-5 w-5" />
      </button>

      <aside
        className={`pointer-events-auto w-[min(100vw-2rem,22rem)] overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80 text-white shadow-2xl shadow-black/50 backdrop-blur-xl transition-all duration-300 ${
          isOpen
            ? 'max-h-[min(78vh,42rem)] translate-y-0 opacity-100'
            : 'pointer-events-none max-h-0 -translate-y-1 opacity-0'
        }`}
        aria-hidden={!isOpen}
      >
        <div className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <div className="mb-0.5 flex items-center gap-1.5 text-emerald-300">
              <Route className="h-3.5 w-3.5" />
              <span className="text-[10px] font-semibold uppercase tracking-wide">Harita</span>
            </div>
            <h2 className="text-sm font-semibold">Navigasyon</h2>
          </div>
          <button
            type="button"
            onClick={handleToggle}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sekmeler */}
        <div className="border-b border-white/10 px-3 py-2.5">
          <div className="flex rounded-xl border border-white/10 bg-slate-900/60 p-1">
            <button
              type="button"
              onClick={() => handleTabChange('navigation')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'navigation'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Navigation className="h-3.5 w-3.5" />
              Yol Tarifi
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('accessibility')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                activeTab === 'accessibility'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              Ulaşılabilirlik
            </button>
          </div>
        </div>

        <div className="max-h-[min(62vh,34rem)] space-y-3 overflow-y-auto px-4 py-3">
          {activeTab === 'navigation' ? (
            <>
              {waypoints.map((waypoint, index) => {
                const isFirst = index === 0
                const isLast = index === waypoints.length - 1
                return (
                  <PointRow
                    key={waypoint.id}
                    label={isFirst ? 'A — Başlangıç' : isLast ? 'B — Bitiş' : `${index}. Ara Nokta`}
                    accent={isFirst ? 'emerald' : isLast ? 'rose' : 'amber'}
                    value={waypoint.searchText ?? formatCoordLabel(waypoint.coord)}
                    placeholder="POI ara veya haritadan seç…"
                    isSelecting={selectingPoint === waypoint.id}
                    isSearchOpen={activeSearchId === waypoint.id}
                    isSearching={Boolean(waypoint.isSearching)}
                    searchResults={Array.isArray(waypoint.searchResults) ? waypoint.searchResults : []}
                    onTextChange={(value) => handleSearchTextChange(waypoint, value)}
                    onFocus={() => {
                      if (!waypoint.coord || waypoint.isSearching || waypoint.searchResults?.length > 0) {
                        setActiveSearchId(waypoint.id)
                      }
                    }}
                    onCloseSearch={() => setActiveSearchId((current) => (
                      current === waypoint.id ? null : current
                    ))}
                    onPoiSelect={(poi) => handlePoiSelect(waypoint, poi)}
                    onPick={() => handlePick(waypoint)}
                    onClear={() => {
                      updateWaypoint(waypoint.id, {
                        coord: null,
                        searchText: '',
                        searchResults: [],
                        isSearching: false,
                      })
                      setActiveSearchId(null)
                      onClearRoute?.()
                    }}
                    onRemove={!isFirst && !isLast ? () => {
                      removeWaypoint(waypoint.id)
                      onClearRoute?.()
                    } : null}
                  />
                )
              })}

              <button
                type="button"
                onClick={addWaypoint}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 px-3 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/15"
              >
                <Plus className="h-4 w-4" />
                Ara Nokta Ekle
              </button>

              {selectingPoint && selectingPoint !== ACCESSIBILITY_START_ID && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100">
                  Haritada tıklayarak seçili rota noktasını belirleyin.
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCalculate}
                  disabled={loading || !allPointsSelected}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <MapPinned className="h-4 w-4" />
                  {loading ? 'Hesaplanıyor…' : 'Yol Tarifi Al'}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="rounded-xl border border-white/15 px-3 py-2.5 text-sm text-slate-300 hover:bg-white/10"
                >
                  Temizle
                </button>
              </div>

              {error && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-300">
                  {error}
                </p>
              )}

              {result && (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300/80">
                      Toplam
                    </p>
                    <p className="mt-0.5 text-xl font-bold tracking-tight text-white">
                      {formatDurationMinutes(result.totalDurationMinutes)}
                      <span className="ml-2 text-sm font-medium text-slate-300">
                        ({formatDistanceMeters(result.totalDistanceMeters)})
                      </span>
                    </p>
                  </div>

                  {result.steps.length === 1 && result.steps[0].type === 'Walk' && (
                    <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs leading-relaxed text-sky-100">
                      Otobüs kullanmak avantajlı bulunmadı; doğrudan yürüme rotası oluşturuldu.
                    </p>
                  )}

                  <ol className="relative space-y-0 border-l border-slate-700 pl-4">
                    {result.steps.map((step, index) => {
                      const isTransit = step.type === 'Transit'
                      const isTransfer = step.type === 'Transfer'
                      return (
                        <li key={`step-${index}`} className="relative pb-4 last:pb-0">
                          <span
                            className={`absolute -left-[1.4rem] top-0 flex h-7 w-7 items-center justify-center rounded-full border ${
                              isTransit
                                ? 'border-sky-400/50 bg-sky-600 text-white'
                                : isTransfer
                                  ? 'border-violet-400/50 bg-violet-600 text-white'
                                  : 'border-slate-500 bg-slate-800 text-slate-200'
                            }`}
                          >
                            {isTransit ? (
                              <Bus className="h-3.5 w-3.5" />
                            ) : (
                              <Footprints className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div className="rounded-xl border border-white/10 bg-slate-900/70 px-2.5 py-2">
                            <p className="text-sm font-medium leading-snug text-slate-100">
                              {step.instruction}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {formatDurationMinutes(step.durationMinutes)}
                              {' · '}
                              {formatDistanceMeters(step.distanceMeters)}
                              {isTransit && step.stopCount != null ? ` · ${step.stopCount} durak` : ''}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              )}
            </>
          ) : (
            <AccessibilityForm
              analysisStartSearch={analysisStartSearch}
              analysisStartPoint={analysisStartPoint}
              analysisMode={analysisMode}
              analysisMaxTime={analysisMaxTime}
              analysisLoading={analysisLoading}
              analysisResults={analysisResults}
              isSelecting={isSelectingAccessibility}
              isSearchOpen={activeSearchId === ACCESSIBILITY_START_ID}
              onSearchTextChange={handleAnalysisSearchTextChange}
              onFocusSearch={() => {
                if (
                  !analysisStartPoint
                  || analysisStartSearch.isSearching
                  || analysisStartSearch.searchResults.length > 0
                ) {
                  setActiveSearchId(ACCESSIBILITY_START_ID)
                }
              }}
              onCloseSearch={() => setActiveSearchId((current) => (
                current === ACCESSIBILITY_START_ID ? null : current
              ))}
              onPoiSelect={handleAnalysisPoiSelect}
              onPick={handleAnalysisPick}
              onClearStart={handleAnalysisClearStart}
              onModeChange={setAnalysisMode}
              onMaxTimeChange={setAnalysisMaxTime}
              onStartAnalysis={handleStartAnalysis}
              onResultFocus={(item) => {
                if (Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
                  onWaypointSelected?.({ lat: item.lat, lon: item.lon })
                }
              }}
            />
          )}
        </div>
      </aside>
    </div>
  )
}

function AccessibilityForm({
  analysisStartSearch,
  analysisStartPoint,
  analysisMode,
  analysisMaxTime,
  analysisLoading,
  analysisResults,
  isSelecting,
  isSearchOpen,
  onSearchTextChange,
  onFocusSearch,
  onCloseSearch,
  onPoiSelect,
  onPick,
  onClearStart,
  onModeChange,
  onMaxTimeChange,
  onStartAnalysis,
  onResultFocus,
}) {
  return (
    <div className="space-y-3">
      <PointRow
        label="Başlangıç Noktası"
        accent="sky"
        value={analysisStartSearch.searchText}
        placeholder="POI ara veya haritadan seç…"
        isSelecting={isSelecting}
        isSearchOpen={isSearchOpen}
        isSearching={Boolean(analysisStartSearch.isSearching)}
        searchResults={analysisStartSearch.searchResults}
        onTextChange={onSearchTextChange}
        onFocus={onFocusSearch}
        onCloseSearch={onCloseSearch}
        onPoiSelect={onPoiSelect}
        onPick={onPick}
        onClear={onClearStart}
      />

      {isSelecting && (
        <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[11px] text-sky-100">
          Haritada tıklayarak analiz başlangıç noktasını seçin.
        </p>
      )}

      <div>
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
          Ulaşım Modu
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onModeChange('walk')}
            className={`flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-center transition-colors ${
              analysisMode === 'walk'
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 shadow-lg shadow-sky-950/30'
                : 'border-white/10 bg-slate-900/50 text-slate-400 hover:bg-white/5'
            }`}
          >
            <Footprints className="h-4 w-4" />
            <span className="text-[11px] font-semibold leading-tight">Sadece Yürüme</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('transit')}
            className={`flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-center transition-colors ${
              analysisMode === 'transit'
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-100 shadow-lg shadow-sky-950/30'
                : 'border-white/10 bg-slate-900/50 text-slate-400 hover:bg-white/5'
            }`}
          >
            <Bus className="h-4 w-4" />
            <span className="text-[11px] font-semibold leading-tight">Yürüme + Toplu Taşıma</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-slate-900/50 px-3 py-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
            <Timer className="h-3.5 w-3.5" />
            Maksimum Süre
          </p>
          <p className="text-sm font-bold tabular-nums text-sky-200">
            {analysisMaxTime}
            <span className="ml-1 text-xs font-medium text-slate-400">dk</span>
          </p>
        </div>
        <input
          type="range"
          min={5}
          max={60}
          step={5}
          value={analysisMaxTime}
          onChange={(event) => onMaxTimeChange(Number(event.target.value))}
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-800 accent-sky-500"
          aria-label="Maksimum süre (dakika)"
        />
        <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
          <span>5 dk</span>
          <span>60 dk</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onStartAnalysis}
        disabled={analysisLoading || !analysisStartPoint}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-sky-950/40 transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {analysisLoading ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            Analiz ediliyor…
          </>
        ) : (
          <>
            <Radar className="h-4 w-4" />
            Analizi Başlat
          </>
        )}
      </button>

      {analysisResults.length > 0 && (
        <div className="space-y-2 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Ulaşılabilir POI’ler
            </p>
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
              {analysisResults.length}
            </span>
          </div>

          <div className="accessibility-scroll max-h-[400px] space-y-2.5 overflow-y-auto pr-1">
            {analysisResults.map((item, index) => {
              const category = item.categoryName || item.category || ''
              const accent = resolvePoiCategoryColor(category, category)
              const durationLabel = formatDurationMinutes(
                item.durationMinutes ?? ((item.durationSeconds ?? 0) / 60),
              )
              const rowKey = `poi-${item.id ?? index}-${durationLabel}`
              return (
                <div
                  key={rowKey}
                  className="w-full rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900/90 to-slate-950/90 p-3.5 text-left shadow-md shadow-black/20 backdrop-blur-sm"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-inner"
                      style={{ backgroundColor: `${accent}33`, color: accent }}
                    >
                      <MapPin className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">
                        {item.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                        {category || 'Kategori yok'}
                      </span>
                      <span className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/60 px-2 py-1 text-[11px] font-medium text-sky-200">
                        <Timer className="h-3 w-3" />
                        {durationLabel}
                        {' '}
                        yürüme
                      </span>
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function PointRow({
  label,
  accent,
  value,
  placeholder,
  isSelecting,
  isSearchOpen,
  isSearching,
  searchResults,
  onTextChange,
  onFocus,
  onCloseSearch,
  onPoiSelect,
  onPick,
  onClear,
  onRemove,
}) {
  const accentRing = accent === 'rose'
    ? 'focus-within:border-rose-500'
    : accent === 'amber'
      ? 'focus-within:border-amber-500'
      : accent === 'sky'
        ? 'focus-within:border-sky-500'
        : 'focus-within:border-emerald-500'
  const pickActive = accent === 'rose'
    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
    : accent === 'amber'
      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
      : accent === 'sky'
        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
        : 'border-emerald-400 bg-emerald-500/20 text-emerald-200'

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          onCloseSearch?.()
        }
      }}
    >
      <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </label>
      <div className={`flex gap-1.5 rounded-2xl border border-white/10 bg-slate-900/70 p-1 backdrop-blur-sm ${accentRing}`}>
        <input
          type="text"
          value={value}
          onChange={(event) => onTextChange?.(event.target.value)}
          onFocus={onFocus}
          placeholder={placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl bg-transparent px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 outline-none"
        />
        <button
          type="button"
          onClick={onPick}
          title="Haritadan seç"
          aria-pressed={isSelecting}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
            isSelecting
              ? pickActive
              : 'border-transparent text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Crosshair className="h-4 w-4" />
        </button>
        {value && !onRemove && (
          <button
            type="button"
            onClick={onClear}
            title="Temizle"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            title="Ara noktayı sil"
            aria-label="Ara noktayı sil"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-red-400 hover:bg-red-500/10 hover:text-red-300"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {isSearchOpen && value.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-[70] mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
          {isSearching && (
            <p className="px-3 py-2 text-xs text-slate-400">POI aranıyor…</p>
          )}

          {!isSearching && searchResults.length === 0 && (
            <p className="px-3 py-2 text-xs text-slate-400">Sonuç bulunamadı.</p>
          )}

          {!isSearching && searchResults.length > 0 && (
            <ul className="space-y-1">
              {searchResults.map((poi) => {
                const id = poi.id ?? poi.Id
                const name = poi.name ?? poi.Name ?? 'İsimsiz POI'
                const category = poi.categoryName ?? poi.CategoryName ?? ''
                const address = poi.address ?? poi.Address ?? ''
                return (
                  <li key={id ?? `${name}-${poi.x ?? poi.X}-${poi.y ?? poi.Y}`}>
                    <button
                      type="button"
                      onClick={() => onPoiSelect?.(poi)}
                      className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-emerald-500/15"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
                        <MapPin className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{name}</span>
                        {(category || address) && (
                          <span className="block truncate text-[11px] text-slate-400">
                            {[category, address].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export { ACCESSIBILITY_START_ID }
