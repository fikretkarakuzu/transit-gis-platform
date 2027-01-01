import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

import PoiCategoryTreeSelect from './PoiCategoryTreeSelect'
import WorkingHoursEditor from './WorkingHoursEditor'
import { createPoi, fetchPoiCategoryTree } from '../utils/poiApi'
import {
  createDefaultWeekSchedule,
  normalizeWorkingHours,
} from '../utils/workingHours'

const POI_DEFAULT_COLOR = '#000000'

/**
 * Operatör POI kayıt popup'ı — isim, kategori ve 7 günlük mesai.
 */
export default function PoiSavePopup({
  isOpen,
  isSaving,
  onCancel,
  onSaved,
  feature,
  writeWkt4326,
}) {
  const [categories, setCategories] = useState([])
  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState(null)
  const [weekSchedule, setWeekSchedule] = useState(createDefaultWeekSchedule)
  const [hoursError, setHoursError] = useState('')
  const [loadingCategories, setLoadingCategories] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return

    setName('')
    setCategoryId(null)
    setWeekSchedule(createDefaultWeekSchedule())
    setHoursError('')
    setLoadingCategories(true)

    fetchPoiCategoryTree()
      .then((tree) => setCategories(Array.isArray(tree) ? tree : []))
      .catch((err) => {
        toast.error(err.message || 'Kategoriler yüklenemedi.')
        setCategories([])
      })
      .finally(() => setLoadingCategories(false))
  }, [isOpen])

  if (!isOpen) return null

  const busy = saving || isSaving

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('POI adı zorunludur.')
      return
    }
    if (!categoryId) {
      toast.error('Kategori seçmelisiniz.')
      return
    }

    const hoursResult = normalizeWorkingHours(weekSchedule)
    if (!hoursResult.ok) {
      setHoursError(hoursResult.error)
      toast.error(hoursResult.error)
      return
    }
    setHoursError('')

    if (!feature || !writeWkt4326) {
      toast.error('Konum bulunamadı.')
      return
    }

    const userId = Number(localStorage.getItem('userId'))
    if (!userId) {
      toast.error('Oturum bulunamadı. Tekrar giriş yapın.')
      return
    }

    const geometry = feature.getGeometry()?.clone()
    if (!geometry) {
      toast.error('Geometri okunamadı.')
      return
    }

    const wkt = writeWkt4326(geometry)
    setSaving(true)

    try {
      const saved = await createPoi({
        name: name.trim(),
        categoryId,
        workingHours: hoursResult.value,
        wkt,
        userId,
      })

      toast.success('POI kaydedildi.')
      onSaved?.(saved, feature)
    } catch (err) {
      toast.error(err.message || 'POI kaydedilemedi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="poi-popup-title"
        className="pointer-events-auto flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl shadow-black/50 backdrop-blur-md"
      >
        <div className="shrink-0 border-b border-slate-800 px-6 py-4">
          <h2 id="poi-popup-title" className="text-lg font-semibold text-white">
            POI Kaydı
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Nokta için isim, kategori ve haftalık mesai saatlerini girin.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div>
            <label htmlFor="poi-name" className="mb-1.5 block text-xs font-medium text-slate-300">
              İsim
            </label>
            <input
              id="poi-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn: Merkez Restoran"
              className="h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="poi-category" className="mb-1.5 block text-xs font-medium text-slate-300">
              Kategori
            </label>
            <PoiCategoryTreeSelect
              id="poi-category"
              categories={categories}
              value={categoryId}
              onChange={setCategoryId}
              disabled={busy || loadingCategories}
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-300">Mesai Saatleri</p>
            <WorkingHoursEditor
              value={weekSchedule}
              onChange={(next) => {
                setWeekSchedule(next)
                setHoursError('')
              }}
              disabled={busy}
              error={hoursError}
            />
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || loadingCategories}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>
      </div>
    </div>
  )
}

export { POI_DEFAULT_COLOR }
