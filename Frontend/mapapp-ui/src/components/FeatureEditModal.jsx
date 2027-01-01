import { useEffect, useState } from 'react'
import { analyzeGeometryIntersections, updateGeometryAttributes } from '../utils/mapApi'
import { updatePoi } from '../utils/poiApi'
import WorkingHoursEditor from './WorkingHoursEditor'
import {
  createDefaultWeekSchedule,
  normalizeWorkingHours,
  parseWorkingHours,
} from '../utils/workingHours'

const DEFAULT_COLOR = '#3388ff'
const POI_COLOR = '#000000'

/** Kesişen envanter türü → ikon ve Türkçe etiket */
const ENCOUNTER_TYPE_META = {
  Point: { icon: '📍', label: 'Nokta' },
  LineString: { icon: '📏', label: 'Çizgi' },
  Line: { icon: '📏', label: 'Çizgi' },
  Polygon: { icon: '⬡', label: 'Poligon' },
  Poi: { icon: '📍', label: 'POI' },
  POI: { icon: '📍', label: 'POI' },
}

function getEncounterTypeMeta(type) {
  return ENCOUNTER_TYPE_META[type] ?? { icon: '•', label: type || 'Bilinmeyen' }
}

function isPoiDrawing(drawing) {
  return Boolean(drawing?.isPoi || drawing?.geometryType === 'Poi')
}

/**
 * Arşiv panelinden açılan detay/düzenleme modalı.
 * Haritaya zoom yapmaz; isim/renk (veya POI mesai) düzenler ve kesişen envanter listesini gösterir.
 */
export default function FeatureEditModal({ drawing, isOpen, onClose, onSaved }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [weekSchedule, setWeekSchedule] = useState(createDefaultWeekSchedule)
  const [hoursError, setHoursError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const [analysisLoading, setAnalysisLoading] = useState(false)
  /** Backend'den gelen kesişen nesne listesi: [{ name, type }] */
  const [encounterItems, setEncounterItems] = useState([])

  const isPoi = isPoiDrawing(drawing)

  /** Modal açıldığında formu doldur ve kendi Id'si hariç kesişim listesini yükle */
  useEffect(() => {
    if (!isOpen || !drawing) return undefined

    let cancelled = false

    setName(drawing.name || '')
    setColor(drawing.color || (isPoiDrawing(drawing) ? POI_COLOR : DEFAULT_COLOR))
    setWeekSchedule(parseWorkingHours(drawing.workingHours || ''))
    setHoursError('')
    setError('')
    setEncounterItems([])

    if (isPoiDrawing(drawing)) {
      setAnalysisLoading(false)
      return undefined
    }

    setAnalysisLoading(true)

    const loadAnalysis = async () => {
      if (!drawing.wkt) {
        setAnalysisLoading(false)
        return
      }

      const analysis = await analyzeGeometryIntersections(
        drawing.wkt,
        drawing.id,
        drawing.geometryType,
      )
      if (cancelled) return

      setEncounterItems(analysis?.items ?? [])
      setAnalysisLoading(false)
    }

    loadAnalysis()

    return () => { cancelled = true }
  }, [isOpen, drawing])

  const geometryTypeLabel = isPoi
    ? 'POI'
    : (drawing?.type || drawing?.geometryType || 'Çizim')

  const handleSave = async () => {
    if (!drawing) return

    setIsSaving(true)
    setError('')

    if (isPoi) {
      const hoursResult = normalizeWorkingHours(weekSchedule)
      if (!hoursResult.ok) {
        setHoursError(hoursResult.error)
        setIsSaving(false)
        return
      }

      const userId = Number(localStorage.getItem('userId'))
      if (!userId) {
        setError('Oturum bulunamadı.')
        setIsSaving(false)
        return
      }

      try {
        const saved = await updatePoi(drawing.id, {
          name: name.trim() || '-',
          categoryId: drawing.categoryId,
          workingHours: hoursResult.value,
          userId,
        })
        setWeekSchedule(parseWorkingHours(hoursResult.value))
        onSaved?.({
          ...drawing,
          name: saved?.name ?? (name.trim() || '-'),
          workingHours: saved?.workingHours ?? hoursResult.value,
          categoryPath: saved?.categoryPath ?? drawing.categoryPath,
          color: POI_COLOR,
        })
        onClose()
      } catch (err) {
        setError(err.message || 'POI güncellenemedi.')
      } finally {
        setIsSaving(false)
      }
      return
    }

    const { success } = await updateGeometryAttributes(
      drawing.id,
      drawing.geometryType,
      name,
      color,
    )

    setIsSaving(false)

    if (!success) {
      setError('Değişiklikler kaydedilemedi. Lütfen tekrar deneyin.')
      return
    }

    onSaved?.({
      ...drawing,
      name: name.trim() || '-',
      color,
    })
    onClose()
  }

  if (!isOpen || !drawing) return null

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Detay modalını kapat"
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
        disabled={isSaving}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feature-edit-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="feature-edit-title" className="text-lg font-semibold text-white">
              {isPoi ? 'POI Detayı' : 'Çizim Detayı'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-400">
              {geometryTypeLabel} · ID {drawing.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            ✕
          </button>
        </div>

        {error && (
          <div role="alert" className="mx-6 mt-4 shrink-0 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          <div>
            <label htmlFor="feature-edit-name" className="mb-1.5 block text-sm font-medium text-slate-300">
              İsim / Açıklama
            </label>
            <input
              id="feature-edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSaving}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/40"
            />
          </div>

          {isPoi ? (
            <>
              {drawing.categoryPath && (
                <div className="rounded-lg border border-slate-800 bg-slate-800/50 px-3 py-2 text-sm text-slate-300">
                  <span className="text-slate-500">Kategori · </span>
                  {drawing.categoryPath}
                </div>
              )}
              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-300">Mesai Saatleri</p>
                <WorkingHoursEditor
                  value={weekSchedule}
                  onChange={(next) => {
                    setWeekSchedule(next)
                    setHoursError('')
                  }}
                  disabled={isSaving}
                  error={hoursError}
                />
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="feature-edit-color" className="mb-1.5 block text-sm font-medium text-slate-300">
                Renk
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="feature-edit-color"
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  disabled={isSaving}
                  className="h-11 w-14 cursor-pointer rounded-lg border border-slate-600 bg-transparent"
                />
                <span className="font-mono text-sm text-slate-400">{color}</span>
              </div>
            </div>
          )}

          {!isPoi && (
            <section className="rounded-xl border border-slate-800 bg-slate-800/50 px-4 py-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                İçerik Analizi
              </p>

              {analysisLoading && (
                <p className="flex items-center gap-2 text-sm text-slate-400">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />
                  Kesişim sorgusu çalışıyor…
                </p>
              )}

              {!analysisLoading && encounterItems.length > 0 && (
                <ul className="max-h-32 space-y-1.5 overflow-y-auto pr-1">
                  {encounterItems.map((item, index) => {
                    const meta = getEncounterTypeMeta(item.type)
                    return (
                      <li
                        key={`${item.type}-${item.name}-${index}`}
                        className="flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/60 px-2.5 py-1.5 text-sm text-slate-200"
                      >
                        <span aria-hidden="true">{meta.icon}</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                        <span className="shrink-0 text-xs text-slate-500">({meta.label})</span>
                      </li>
                    )
                  })}
                </ul>
              )}

              {!analysisLoading && encounterItems.length === 0 && (
                <p className="text-sm text-slate-500">
                  Bu alanın içinde herhangi bir envanter bulunamadı.
                </p>
              )}
            </section>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            Kapat
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="rounded-lg border border-blue-500/40 bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Kaydediliyor…' : 'Değişiklikleri Kaydet'}
          </button>
        </div>
      </div>
    </div>
  )
}
