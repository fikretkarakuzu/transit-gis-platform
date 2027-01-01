import { useEffect, useRef, useState } from 'react'
import { BASEMAP_OPTIONS, useMapBasemap } from '../context/MapBasemapContext'
import { useMapLayerVisibility } from '../context/MapLayerVisibilityContext'
import { useMapWms } from '../context/MapWmsContext'
import { useMapHeatmap } from '../context/MapHeatmapContext'
import { useMapPoiVisibility } from '../context/MapPoiVisibilityContext'
import { useMapTransportVisibility } from '../context/MapTransportVisibilityContext'
import { useAuth } from '../context/AuthContext'
import { GEOMETRY_VIEW_PERMISSION_MAP, PERMISSIONS } from '../utils/permissions'

/** Harita sayfasına özel üst bar araçları — altlık harita ve katman görünürlüğü */
export default function MapHeaderTools() {
  const { hasPermission } = useAuth()
  const { basemap, setBasemap } = useMapBasemap()
  const {
    showPoints,
    showLines,
    showPolygons,
    toggleShowPoints,
    toggleShowLines,
    toggleShowPolygons,
  } = useMapLayerVisibility()
  const { isWmsVisible, toggleWmsLayer } = useMapWms()
  const { isHeatmapActive, setIsHeatmapActive } = useMapHeatmap()
  const { isPoiVisible, togglePoiVisibility } = useMapPoiVisibility()
  const {
    isTransportVisible,
    toggleTransportVisibility,
  } = useMapTransportVisibility()
  const viewMenuRef = useRef(null)
  const [viewMenuOpen, setViewMenuOpen] = useState(false)

  const canViewPoints = hasPermission(GEOMETRY_VIEW_PERMISSION_MAP.Point)
  const canViewLines = hasPermission(GEOMETRY_VIEW_PERMISSION_MAP.LineString)
  const canViewPolygons = hasPermission(GEOMETRY_VIEW_PERMISSION_MAP.Polygon)
  const canViewPoi = hasPermission(PERMISSIONS.POI_VIEW) || hasPermission(PERMISSIONS.POI_CREATE)

  useEffect(() => {
    if (!viewMenuOpen) return undefined
    const handleClickOutside = (event) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(event.target)) {
        setViewMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [viewMenuOpen])

  return (
    <div className="relative ml-2" ref={viewMenuRef}>
      <button
        type="button"
        onClick={() => setViewMenuOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-800/60 px-3 py-1.5 text-sm text-slate-200 backdrop-blur-sm transition-colors hover:border-slate-600 hover:bg-slate-700/70"
        aria-expanded={viewMenuOpen}
      >
        <span>Görünüm</span>
        <svg
          className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${viewMenuOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      <div
        className={`absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border border-slate-700/80 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-md transition-all duration-200 ${
          viewMenuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Altlık Harita</p>
        <div className="flex flex-col gap-2">
          {BASEMAP_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setBasemap(option.id)}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                basemap === option.id
                  ? 'border-blue-500/60 bg-blue-600/20 font-medium text-white'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="my-3 border-t border-slate-700/80" />
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Katman Kontrolü</p>
        <div className="flex justify-between gap-2">
          <button
            type="button"
            onClick={toggleShowPoints}
            disabled={!canViewPoints}
            title={
              canViewPoints
                ? (isHeatmapActive ? 'Isı haritasında noktaları filtrele' : 'Noktaları göster/gizle')
                : 'Nokta görüntüleme yetkisi yok'
            }
            className={`flex h-12 w-12 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40 ${showPoints && canViewPoints ? 'bg-blue-600 text-white' : 'bg-slate-800 text-gray-500'}`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-current" />
          </button>
          <button
            type="button"
            onClick={toggleShowLines}
            disabled={!canViewLines}
            title={
              canViewLines
                ? (isHeatmapActive ? 'Isı haritasında çizgileri filtrele' : 'Çizgileri göster/gizle')
                : 'Çizgi görüntüleme yetkisi yok'
            }
            className={`flex h-12 w-12 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40 ${showLines && canViewLines ? 'bg-blue-600 text-white' : 'bg-slate-800 text-gray-500'}`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none"><line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="2.5" /></svg>
          </button>
          <button
            type="button"
            onClick={toggleShowPolygons}
            disabled={!canViewPolygons}
            title={
              canViewPolygons
                ? (isHeatmapActive ? 'Isı haritasında poligonları filtrele' : 'Poligonları göster/gizle')
                : 'Poligon görüntüleme yetkisi yok'
            }
            className={`flex h-12 w-12 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40 ${showPolygons && canViewPolygons ? 'bg-blue-600 text-white' : 'bg-slate-800 text-gray-500'}`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none"><path d="M12 3L20 9V17L12 21L4 17V9L12 3Z" stroke="currentColor" strokeWidth="2" /></svg>
          </button>
        </div>
        <div className="mt-3 space-y-2">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5">
            <span className="text-sm text-slate-200">Durakları Göster</span>
            <button
              type="button"
              role="switch"
              aria-checked={isTransportVisible}
              onClick={toggleTransportVisibility}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                isTransportVisible ? 'bg-sky-500' : 'bg-slate-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  isTransportVisible ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </label>
        </div>
        <div className="my-3 border-t border-slate-700/80" />
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Kayıtlı Veriler</p>
        <button
          type="button"
          onClick={toggleWmsLayer}
          disabled={isHeatmapActive}
          className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            isWmsVisible
              ? 'border-emerald-500/60 bg-emerald-600/20 font-medium text-white'
              : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {isWmsVisible ? 'Kayıtlı Verileri Gizle' : 'Kayıtlı Verileri Göster'}
        </button>
        <div className="my-3 border-t border-slate-700/80" />
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Analiz</p>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5">
          <span className="text-sm text-slate-200">Isı Haritası Analizi</span>
          <button
            type="button"
            role="switch"
            aria-checked={isHeatmapActive}
            onClick={() => setIsHeatmapActive((prev) => !prev)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              isHeatmapActive ? 'bg-orange-500' : 'bg-slate-600'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                isHeatmapActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </label>
        {canViewPoi && (
          <>
            <div className="my-3 border-t border-slate-700/80" />
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">POI</p>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5">
              <span className="text-sm text-slate-200">
                {isHeatmapActive ? 'Isı Haritasında POI' : "Tüm POI'leri Göster"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isPoiVisible}
                onClick={togglePoiVisibility}
                title={
                  isHeatmapActive
                    ? 'Isı haritasındaki POI verilerini filtrele (WMS açılmaz)'
                    : "Tüm POI'leri göster/gizle"
                }
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  isPoiVisible ? 'bg-indigo-500' : 'bg-slate-600'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    isPoiVisible ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </label>
          </>
        )}
      </div>
    </div>
  )
}
