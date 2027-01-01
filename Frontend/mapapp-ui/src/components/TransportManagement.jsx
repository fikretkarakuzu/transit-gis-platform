import { useCallback, useEffect, useState } from 'react'
import { Bus, MapPinned, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import TransportRouteModal from './TransportRouteModal'
import { fetchTransportRoutes, normalizeTransportRoute } from '../utils/transportApi'

function formatDate(value) {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleString('tr-TR')
  } catch {
    return '—'
  }
}

/**
 * Admin paneli — güzergah kart listesi + mini-harita modal.
 */
export default function TransportManagement() {
  const [routes, setRoutes] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedRoute, setSelectedRoute] = useState(null)

  const loadRoutes = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchTransportRoutes()
      const normalized = (Array.isArray(data) ? data : [])
        .map(normalizeTransportRoute)
        .filter(Boolean)
      setRoutes(normalized)
    } catch (err) {
      toast.error(err.message || 'Güzergahlar yüklenemedi.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRoutes()
  }, [loadRoutes])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sky-300">
            <Bus className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">Ulaşım</span>
          </div>
          <h1 className="text-2xl font-semibold text-white">Güzergah Yönetimi</h1>
          <p className="mt-1 text-sm text-slate-400">
            Güzergahları kartlardan seçin; mini harita üzerinde durak ekleyin, sıralayın ve kaydedin.
          </p>
        </div>
        <button
          type="button"
          onClick={loadRoutes}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Yenile
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Yükleniyor...</p>
      ) : routes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 p-10 text-center">
          <MapPinned className="mx-auto mb-3 h-10 w-10 text-slate-600" />
          <p className="text-sm text-slate-400">Henüz kayıtlı güzergah yok.</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {routes.map((route) => (
            <button
              key={route.id}
              type="button"
              onClick={() => setSelectedRoute(route)}
              className="group rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-5 text-left shadow-lg shadow-black/20 transition-all hover:border-sky-500/40 hover:shadow-sky-900/20"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold text-white group-hover:text-sky-100">
                    {route.name || 'Adsız güzergah'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">#{route.id} · {formatDate(route.createdAt)}</p>
                </div>
                <span
                  className="mt-1 h-4 w-4 shrink-0 rounded-full border border-white/20 shadow"
                  style={{ backgroundColor: route.color || '#3498db' }}
                  title={route.color}
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5">
                <span className="text-xs text-slate-400">Durak sayısı</span>
                <span className="text-sm font-semibold text-sky-300">{route.stations?.length ?? 0}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedRoute && (
        <TransportRouteModal
          route={selectedRoute}
          onClose={() => setSelectedRoute(null)}
          onSaved={(updated) => {
            setRoutes((items) =>
              items.map((item) => (item.id === updated.id ? updated : item)),
            )
            setSelectedRoute(null)
          }}
        />
      )}
    </div>
  )
}
