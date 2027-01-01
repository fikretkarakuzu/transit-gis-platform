import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { createRouteBulk } from '../utils/transportApi'

const DEFAULT_ROUTE_COLOR = '#3498db'

/**
 * Güzergah toplu kayıt modalı — çizgi WKT + Shift+tık ile bırakılan duraklar.
 */
export default function TransportBulkModal({
  isOpen,
  routeWkt,
  stations = [],
  onCancel,
  onSaved,
}) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(DEFAULT_ROUTE_COLOR)
  const [stationNames, setStationNames] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setName('')
    setColor(DEFAULT_ROUTE_COLOR)
    setStationNames(
      (stations ?? []).map((_, index) => `Durak ${index + 1}`),
    )
    setSaving(false)
  }, [isOpen, stations])

  if (!isOpen) return null

  const handleStationNameChange = (index, value) => {
    setStationNames((prev) => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Güzergah adı zorunludur.')
      return
    }
    if (!routeWkt?.trim()) {
      toast.error('Güzergah geometrisi bulunamadı.')
      return
    }
    if (!stations?.length) {
      toast.error('En az bir durak eklenmelidir (Shift + tık).')
      return
    }

    const emptyStation = stationNames.findIndex((n) => !String(n ?? '').trim())
    if (emptyStation >= 0) {
      toast.error(`Durak ${emptyStation + 1} adı boş olamaz.`)
      return
    }

    const body = {
      name: name.trim(),
      color: color || DEFAULT_ROUTE_COLOR,
      routeWkt: routeWkt.trim(),
      stations: stations.map((station, index) => ({
        name: String(stationNames[index] ?? `Durak ${index + 1}`).trim(),
        stationWkt: station.wkt,
        orderIndex: index,
      })),
    }

    setSaving(true)
    try {
      const saved = await createRouteBulk(body)
      toast.success('Güzergah kaydedildi.')
      onSaved?.(saved)
    } catch (err) {
      toast.error(err.message || 'Güzergah kaydedilemedi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transport-bulk-title"
        className="pointer-events-auto flex max-h-[min(90vh,640px)] w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50"
      >
        <div className="border-b border-slate-700/80 px-6 py-4">
          <h2 id="transport-bulk-title" className="text-lg font-semibold text-white">
            Güzergah Kaydet
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Güzergah bilgilerini girin ve durak adlarını düzenleyin.
          </p>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-4">
          <div>
            <label htmlFor="route-name" className="mb-1.5 block text-sm font-medium text-slate-300">
              Güzergah Adı
            </label>
            <input
              id="route-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={saving}
              placeholder="Örn: Hat 1"
              className="w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="route-color" className="mb-1.5 block text-sm font-medium text-slate-300">
              Güzergah Rengi
            </label>
            <div className="flex items-center gap-3">
              <input
                id="route-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                disabled={saving}
                className="h-10 w-14 cursor-pointer rounded-lg border border-slate-600 bg-slate-800 p-1"
              />
              <span className="font-mono text-sm text-slate-400">{color}</span>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-300">
              Duraklar ({stations.length})
            </p>
            <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-950/50 p-3">
              {stations.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Durak yok. Çizim sırasında Shift + tık ile durak ekleyin.
                </p>
              ) : (
                stations.map((_, index) => (
                  <div key={`station-${index}`}>
                    <label
                      htmlFor={`station-name-${index}`}
                      className="mb-1 block text-xs text-slate-500"
                    >
                      Durak {index + 1} Adı
                    </label>
                    <input
                      id={`station-name-${index}`}
                      type="text"
                      value={stationNames[index] ?? ''}
                      onChange={(e) => handleStationNameChange(index, e.target.value)}
                      disabled={saving}
                      className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-700/80 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </div>
      </div>
    </div>
  )
}

export { DEFAULT_ROUTE_COLOR }
