import { useMemo, useState } from 'react'
import { Download, Eye, Loader2, Search, X } from 'lucide-react'
import SpatialQueryResultCard from './SpatialQueryResultCard'
import { downloadGeoJsonFeatureCollection } from '../utils/geoJsonExport'
import {
  executeSpatialWfsQuery,
  mapSpatialQueryResults,
  SPATIAL_QUERY_MODES,
} from '../utils/spatialQueryApi'

const TARGET_OPTIONS = [
  { value: 'Point', label: 'Nokta' },
  { value: 'LineString', label: 'Çizgi' },
  { value: 'Polygon', label: 'Poligon' },
]

const DISTANCE_UNIT_OPTIONS = [
  { value: 'm', label: 'Metre' },
  { value: 'km', label: 'Kilometre' },
]

export default function SpatialQueryModal({
  isOpen,
  isMapViewHidden = false,
  source,
  onClose,
  onEnterMapView,
}) {
  const [mode, setMode] = useState(SPATIAL_QUERY_MODES.PROXIMITY)
  const [distanceValue, setDistanceValue] = useState('500')
  const [distanceUnit, setDistanceUnit] = useState('m')
  const [targetType, setTargetType] = useState('Point')
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const resultItems = useMemo(
    () => mapSpatialQueryResults(results),
    [results],
  )

  if (!isOpen) return null

  const handleAnalyze = async () => {
    if (!source?.wkt) {
      setError('Kaynak geometri bulunamadı.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const geoJson = await executeSpatialWfsQuery({
        mode,
        sourceWkt: source.wkt,
        distanceValue,
        distanceUnit,
        targetGeometryType: targetType,
        maxFeatures: 100,
      })
      setResults(geoJson)
    } catch (err) {
      console.error('Mekânsal sorgu hatası:', err)
      setResults({ type: 'FeatureCollection', features: [] })
      setError(err?.message || 'Sorgu çalıştırılamadı.')
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = () => {
    if (!results?.features?.length) return
    try {
      downloadGeoJsonFeatureCollection(
        results,
        `mekansal_sorgu_${source?.name || 'sonuclar'}`,
      )
    } catch (err) {
      setError(err?.message || 'İndirme başarısız.')
    }
  }

  const handleViewOnMap = () => {
    if (!results?.features?.length) return
    onEnterMapView?.(results)
  }

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${
        isMapViewHidden ? 'invisible pointer-events-none' : ''
      }`}
    >
      <button
        type="button"
        aria-label="Kapat"
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="spatial-query-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              Mekânsal Sorgu
            </p>
            <h2 id="spatial-query-title" className="mt-1 text-lg font-semibold text-white">
              {source?.name || 'Seçili Geometri'}
            </h2>
            {source?.geometryType && (
              <p className="mt-0.5 text-xs text-slate-400">
                Kaynak türü: {source.geometryType}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-5 flex gap-2">
            <button
              type="button"
              onClick={() => setMode(SPATIAL_QUERY_MODES.PROXIMITY)}
              className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                mode === SPATIAL_QUERY_MODES.PROXIMITY
                  ? 'border-blue-500/60 bg-blue-600/20 text-white'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Yakınlık Analizi
            </button>
            <button
              type="button"
              onClick={() => setMode(SPATIAL_QUERY_MODES.INTERSECTION)}
              className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                mode === SPATIAL_QUERY_MODES.INTERSECTION
                  ? 'border-blue-500/60 bg-blue-600/20 text-white'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Kesişim Analizi
            </button>
          </div>

          <div className="mb-5 rounded-xl border border-slate-700/80 bg-slate-800/60 px-4 py-4 text-sm leading-relaxed text-slate-200">
            {mode === SPATIAL_QUERY_MODES.PROXIMITY ? (
              <p className="flex flex-wrap items-center gap-2">
                <span>Seçili geometrinin</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={distanceValue}
                  onChange={(e) => setDistanceValue(e.target.value)}
                  className="w-24 rounded-lg border border-slate-600 bg-slate-900 px-2 py-1.5 text-center text-white outline-none focus:border-blue-500"
                  aria-label="Mesafe"
                />
                <select
                  value={distanceUnit}
                  onChange={(e) => setDistanceUnit(e.target.value)}
                  className="rounded-lg border border-slate-600 bg-slate-900 px-2 py-1.5 text-white outline-none focus:border-blue-500"
                  aria-label="Mesafe birimi"
                >
                  {DISTANCE_UNIT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span>yakınındaki</span>
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                  className="rounded-lg border border-slate-600 bg-slate-900 px-2 py-1.5 text-white outline-none focus:border-blue-500"
                  aria-label="Hedef geometri türü"
                >
                  {TARGET_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span>kayıtlarını bul.</span>
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-2">
                <span>Seçili geometri ile kesişen</span>
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                  className="rounded-lg border border-slate-600 bg-slate-900 px-2 py-1.5 text-white outline-none focus:border-blue-500"
                  aria-label="Hedef geometri türü"
                >
                  {TARGET_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span>kayıtlarını bul.</span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={loading}
            className="mb-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-md transition-colors hover:bg-blue-500 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Analiz Et
          </button>

          {error && (
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}

          {results && (
            <div className="border-t border-slate-800 pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-300">
                  <span className="font-semibold text-white">{resultItems.length}</span> sonuç bulundu
                  {results.features?.length >= 100 ? ' (en fazla 100)' : ''}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={!results.features?.length}
                    title="GeoJSON indir"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    İndir
                  </button>
                  <button
                    type="button"
                    onClick={handleViewOnMap}
                    disabled={!results.features?.length}
                    title="Haritada gör"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Haritada Gör
                  </button>
                </div>
              </div>

              {resultItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  Bu kriterlere uygun kayıt bulunamadı.
                </p>
              ) : (
                <ul className="list-none p-0">
                  {resultItems.map((item) => (
                    <li key={item.key}>
                      <SpatialQueryResultCard item={item} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
