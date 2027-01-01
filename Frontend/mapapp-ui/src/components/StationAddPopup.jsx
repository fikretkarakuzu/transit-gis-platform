import { useEffect, useMemo, useState } from 'react'
import { Bus, MapPin, Save, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  createTransportStation,
  fetchTransportRoutes,
  normalizeTransportRoute,
} from '../utils/transportApi'

/**
 * Shift+tık ile tekil durak ekleme pop-up'ı.
 * Mevcut güzergah seçimi + OrderIndex + ad.
 */
export default function StationAddPopup({
  stationWkt,
  coordinateLabel,
  onClose,
  onSaved,
}) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [routes, setRoutes] = useState([])
  const [routeId, setRouteId] = useState('')
  const [name, setName] = useState('')
  const [orderIndex, setOrderIndex] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const data = await fetchTransportRoutes()
        const list = (Array.isArray(data) ? data : [])
          .map(normalizeTransportRoute)
          .filter(Boolean)
        if (cancelled) return
        setRoutes(list)
        if (list.length > 0) {
          setRouteId(String(list[0].id))
          setOrderIndex(list[0].stations?.length ?? 0)
        }
      } catch (err) {
        toast.error(err.message || 'Güzergahlar yüklenemedi.')
        onClose?.()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [onClose])

  const selectedRoute = useMemo(
    () => routes.find((route) => String(route.id) === String(routeId)) ?? null,
    [routes, routeId],
  )

  const maxOrderIndex = selectedRoute?.stations?.length ?? 0

  useEffect(() => {
    if (!selectedRoute) return
    setOrderIndex(selectedRoute.stations?.length ?? 0)
  }, [selectedRoute])

  const handleSave = async () => {
    if (!routeId) {
      toast.error('Bir güzergah seçin.')
      return
    }
    if (!name.trim()) {
      toast.error('Durak adı boş olamaz.')
      return
    }
    if (!stationWkt?.trim()) {
      toast.error('Durak konumu bulunamadı.')
      return
    }

    const clampedOrder = Math.max(0, Math.min(Number(orderIndex) || 0, maxOrderIndex))

    setSaving(true)
    try {
      await createTransportStation({
        routeId: Number(routeId),
        name: name.trim(),
        stationWkt: stationWkt.trim(),
        orderIndex: clampedOrder,
      })
      toast.success('Durak eklendi.')
      onSaved?.({ routeId: Number(routeId) })
    } catch (err) {
      toast.error(err.message || 'Durak eklenemedi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="station-add-title"
        className="pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl shadow-black/50"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-emerald-300">
              <MapPin className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wide">Tekil Durak</span>
            </div>
            <h2 id="station-add-title" className="text-lg font-semibold text-white">
              Durak Ekle
            </h2>
            {coordinateLabel && (
              <p className="mt-1 text-xs text-slate-500">{coordinateLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {loading ? (
            <p className="text-sm text-slate-400">Güzergahlar yükleniyor...</p>
          ) : routes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-4 text-sm text-slate-400">
              Sistemde kayıtlı güzergah yok. Önce bir güzergah oluşturun.
            </p>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400" htmlFor="station-add-route">
                  Güzergah
                </label>
                <div className="relative">
                  <Bus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <select
                    id="station-add-route"
                    value={routeId}
                    onChange={(event) => setRouteId(event.target.value)}
                    disabled={saving}
                    className="w-full appearance-none rounded-lg border border-slate-700 bg-slate-900 py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-emerald-500"
                  >
                    {routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.name} ({route.stations?.length ?? 0} durak)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400" htmlFor="station-add-name">
                  Durak adı
                </label>
                <input
                  id="station-add-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={saving}
                  placeholder="Örn: Merkez Durak"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleSave()
                  }}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400" htmlFor="station-add-order">
                  Sıra (OrderIndex)
                </label>
                <input
                  id="station-add-order"
                  type="number"
                  min={0}
                  max={maxOrderIndex}
                  value={orderIndex}
                  onChange={(event) => setOrderIndex(Number(event.target.value))}
                  disabled={saving}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  0 = başa, {maxOrderIndex} = sona. Seçilen güzergahta şu an {maxOrderIndex} durak var.
                </p>
                {selectedRoute?.stations?.length > 0 && (
                  <div className="mt-2 max-h-28 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/60 p-2 text-xs text-slate-400">
                    {selectedRoute.stations.map((station, index) => (
                      <div key={station.id} className="flex justify-between gap-2 py-0.5">
                        <span>{index}. {station.name || '—'}</span>
                      </div>
                    ))}
                    <div className="py-0.5 text-emerald-400/80">{maxOrderIndex}. (yeni — sona)</div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {!loading && routes.length > 0 && (
          <div className="border-t border-slate-800 px-5 py-4">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
