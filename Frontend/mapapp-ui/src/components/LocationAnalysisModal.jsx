import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  Crosshair,
  Loader2,
  MapPinned,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import GeoJSON from 'ol/format/GeoJSON'
import WKT from 'ol/format/WKT'

import { fetchPoiCategoryTree, flattenPoiCategoryTree } from '../utils/poiApi'
import { runSuitabilityAnalysis } from '../utils/analysisApi'

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const MAX_CRITERIA = 5
const MIN_CRITERIA = 2
const TARGET_WEIGHT = 100

const MOCK_CATEGORIES = [
  { id: 1, name: 'Sağlık', label: 'Sağlık' },
  { id: 2, name: 'Eğitim', label: 'Eğitim' },
  { id: 3, name: 'Ulaşım', label: 'Ulaşım' },
  { id: 4, name: 'Alışveriş', label: 'Alışveriş' },
  { id: 5, name: 'Park ve Yeşil Alan', label: 'Park ve Yeşil Alan' },
]

const geoJsonFormat = new GeoJSON()
const wktFormat = new WKT()

let criterionKeySeq = 0
function createCriterionRow(overrides = {}) {
  criterionKeySeq += 1
  return {
    key: `crit-${criterionKeySeq}`,
    categoryId: '',
    weight: 50,
    ...overrides,
  }
}

function createInitialCriteria() {
  return [createCriterionRow({ weight: 50 }), createCriterionRow({ weight: 50 })]
}

/**
 * Konum Analizi (Suitability Analysis) modalı — poligon seçimi + ağırlıklı kriter paneli.
 */
export default function LocationAnalysisModal({
  isOpen,
  isHiddenForDraw = false,
  onClose,
  onRequestMapDraw,
  mapDrawnWkt = null,
  onMapDrawnWktConsumed,
  onAnalysisComplete,
}) {
  const titleId = useId()
  const [searchTerm, setSearchTerm] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [targetPolygon, setTargetPolygon] = useState(null)
  const [criteria, setCriteria] = useState(createInitialCriteria)
  const [categories, setCategories] = useState(MOCK_CATEGORIES)
  const [loadingCategories, setLoadingCategories] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined

    let cancelled = false
    setLoadingCategories(true)

    fetchPoiCategoryTree()
      .then((tree) => {
        if (cancelled) return
        const flat = flattenPoiCategoryTree(Array.isArray(tree) ? tree : [])
          .filter((row) => row.isActive !== false)
          .map((row) => ({ id: row.id, name: row.name, label: row.label }))
        setCategories(flat.length > 0 ? flat : MOCK_CATEGORIES)
      })
      .catch(() => {
        if (!cancelled) setCategories(MOCK_CATEGORIES)
      })
      .finally(() => {
        if (!cancelled) setLoadingCategories(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen])

  useEffect(() => {
    if (!mapDrawnWkt) return
    setTargetPolygon({
      wkt: mapDrawnWkt,
      label: 'Haritada çizilen alan',
      source: 'draw',
    })
    onMapDrawnWktConsumed?.()
  }, [mapDrawnWkt, onMapDrawnWktConsumed])

  const totalWeight = useMemo(
    () => criteria.reduce((sum, row) => sum + (Number(row.weight) || 0), 0),
    [criteria],
  )
  const isWeightValid = totalWeight === TARGET_WEIGHT
  const canStart = Boolean(targetPolygon?.wkt) && isWeightValid

  const selectedCategoryIds = useMemo(
    () => new Set(criteria.map((row) => String(row.categoryId)).filter(Boolean)),
    [criteria],
  )

  const handleClose = () => {
    onClose?.()
  }

  const handleSearch = async (event) => {
    event?.preventDefault()
    const query = searchTerm.trim()
    if (!query) return

    setIsSearching(true)
    try {
      const params = new URLSearchParams({
        q: `${query}, Türkiye`,
        format: 'geojson',
        polygon_geojson: '1',
        limit: '5',
      })
      const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`Arama başarısız oldu (${response.status})`)

      const geojson = await response.json()
      const rawFeatures = geojson?.features ?? []
      const polygonFeature = rawFeatures.find((f) =>
        ['Polygon', 'MultiPolygon'].includes(f?.geometry?.type),
      )

      if (!polygonFeature) {
        toast.error('Bu arama için sınır (poligon) bulunamadı. Farklı bir terim deneyin.')
        return
      }

      const feature = geoJsonFormat.readFeature(polygonFeature, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:4326',
      })
      const geometry = feature.getGeometry()
      if (!geometry) {
        toast.error('Geometri okunamadı.')
        return
      }

      const wkt = wktFormat.writeGeometry(geometry)
      const placeName =
        polygonFeature.properties?.display_name?.split(',')[0]?.trim() ?? query

      setTargetPolygon({
        wkt,
        label: placeName,
        source: 'search',
      })
      toast.success(`"${placeName}" hedef bölge olarak seçildi.`)
    } catch (err) {
      toast.error(err.message || 'Arama sırasında bir hata oluştu.')
    } finally {
      setIsSearching(false)
    }
  }

  const handleRequestDraw = () => {
    onRequestMapDraw?.()
  }

  const updateCriterion = useCallback((key, patch) => {
    setCriteria((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }, [])

  const addCriterion = () => {
    if (criteria.length >= MAX_CRITERIA) return
    setCriteria((prev) => [...prev, createCriterionRow({ weight: 0 })])
  }

  const removeCriterion = (key) => {
    if (criteria.length <= MIN_CRITERIA) return
    setCriteria((prev) => prev.filter((row) => row.key !== key))
  }

  const handleStartAnalysis = async () => {
    if (!canStart || isAnalyzing) return

    const payload = {
      polygonWkt: targetPolygon.wkt,
      criteria: criteria
        .filter((row) => row.categoryId !== '' && row.categoryId != null)
        .map((row) => ({
          categoryId: Number(row.categoryId),
          weight: Number(row.weight) || 0,
        })),
    }

    if (payload.criteria.length === 0) {
      toast.error('En az bir kategori seçmelisiniz.')
      return
    }

    setIsAnalyzing(true)
    try {
      const results = await runSuitabilityAnalysis(payload)
      const list = Array.isArray(results) ? results : []
      if (list.length === 0) {
        toast.error('Seçilen bölgede kriterlere uyan POI bulunamadı.')
        return
      }
      onAnalysisComplete?.(list)
      toast.success(`${list.length} POI ile ısı haritası oluşturuldu.`)
    } catch (err) {
      toast.error(err.message || 'Analiz isteği başarısız oldu.')
    } finally {
      setIsAnalyzing(false)
    }
  }

  const clearTarget = () => setTargetPolygon(null)

  if (!isOpen) return null

  const progressPct = Math.min(100, Math.max(0, (totalWeight / TARGET_WEIGHT) * 100))

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${
        isHiddenForDraw ? 'invisible pointer-events-none' : ''
      }`}
    >
      <button
        type="button"
        aria-label="Kapat"
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
        onClick={handleClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-start justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              <Crosshair className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Suitability Analysis
              </p>
              <h2 id={titleId} className="mt-0.5 text-lg font-semibold text-white">
                Konum Analizi
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Hedef bölge ve POI kriter ağırlıklarıyla uygunluk analizi hazırlayın.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Hedef Bölge */}
          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-200">Hedef Bölge</h3>

            <form onSubmit={handleSearch} className="mb-3 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Şehir veya bölge ara (örn. Ankara)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-500/60"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching || !searchTerm.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSearching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Ara
              </button>
            </form>

            <button
              type="button"
              onClick={handleRequestDraw}
              className="mb-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20"
            >
              <MapPinned className="h-4 w-4" />
              Haritada Çiz
            </button>

            {targetPolygon ? (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-400/90">
                    Seçili alan
                  </p>
                  <p className="mt-0.5 truncate text-sm text-emerald-100">
                    {targetPolygon.label}
                  </p>
                  <p className="mt-1 font-mono text-[10px] leading-relaxed text-emerald-200/60 line-clamp-2">
                    {targetPolygon.wkt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearTarget}
                  className="shrink-0 rounded-lg p-1.5 text-emerald-300/80 transition-colors hover:bg-emerald-500/20 hover:text-white"
                  aria-label="Hedef bölgeyi temizle"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-700 bg-slate-800/40 px-3.5 py-3 text-xs text-slate-400">
                Henüz hedef bölge seçilmedi. Hazır arama veya haritada çizim kullanın.
              </p>
            )}
          </section>

          {/* Kriterler */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-200">Kriterler</h3>
              <span className="text-xs text-slate-500">
                {criteria.length}/{MAX_CRITERIA} satır
              </span>
            </div>

            <div className="space-y-2.5">
              {criteria.map((row, index) => (
                <div
                  key={row.key}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/50 p-2.5 sm:flex-nowrap"
                >
                  <span className="hidden w-5 shrink-0 text-center text-xs text-slate-500 sm:block">
                    {index + 1}
                  </span>
                  <select
                    value={row.categoryId}
                    onChange={(e) => updateCriterion(row.key, { categoryId: e.target.value })}
                    disabled={loadingCategories}
                    className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-900 px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-500/60"
                    aria-label={`Kriter ${index + 1} kategori`}
                  >
                    <option value="">
                      {loadingCategories ? 'Kategoriler yükleniyor…' : 'Kategori seçin'}
                    </option>
                    {categories.map((cat) => {
                      const idStr = String(cat.id)
                      const taken =
                        selectedCategoryIds.has(idStr) && String(row.categoryId) !== idStr
                      return (
                        <option key={cat.id} value={cat.id} disabled={taken}>
                          {cat.label || cat.name}
                          {taken ? ' (seçili)' : ''}
                        </option>
                      )
                    })}
                  </select>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={row.weight}
                      onChange={(e) => {
                        const next = Math.min(100, Math.max(0, Number(e.target.value) || 0))
                        updateCriterion(row.key, { weight: next })
                      }}
                      className="w-20 rounded-lg border border-slate-600 bg-slate-900 px-2 py-2 text-center text-sm text-white outline-none focus:border-cyan-500/60"
                      aria-label={`Kriter ${index + 1} ağırlık`}
                    />
                    <span className="w-4 text-xs text-slate-500">%</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeCriterion(row.key)}
                    disabled={criteria.length <= MIN_CRITERIA}
                    className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Kriteri sil"
                    title={
                      criteria.length <= MIN_CRITERIA
                        ? `En az ${MIN_CRITERIA} kriter gerekli`
                        : 'Kriteri sil'
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            {criteria.length < MAX_CRITERIA && (
              <button
                type="button"
                onClick={addCriterion}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Yeni Kriter Ekle
              </button>
            )}

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span
                  className={`font-medium ${
                    isWeightValid ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  Toplam: {totalWeight}/{TARGET_WEIGHT}
                </span>
                {!isWeightValid && (
                  <span className="text-red-400/80">
                    {totalWeight < TARGET_WEIGHT
                      ? `${TARGET_WEIGHT - totalWeight} puan eksik`
                      : `${totalWeight - TARGET_WEIGHT} puan fazla`}
                  </span>
                )}
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700/80">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isWeightValid ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </section>
        </div>

        <div className="border-t border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={handleStartAnalysis}
            disabled={!canStart || isAnalyzing}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-900/30 transition-all hover:from-cyan-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analiz çalışıyor…
              </>
            ) : (
              'Analizi Başlat'
            )}
          </button>
          {!canStart && (
            <p className="mt-2 text-center text-[11px] text-slate-500">
              {!targetPolygon?.wkt
                ? 'Hedef bölge seçilmeli ve toplam ağırlık 100 olmalıdır.'
                : 'Toplam ağırlık tam olarak 100 olmalıdır.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
