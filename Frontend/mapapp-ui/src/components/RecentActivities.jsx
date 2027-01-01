import { useCallback, useEffect, useState } from 'react'
import {
  ChevronDown,
  Hexagon,
  LogIn,
  MapPin,
  Minus,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react'
import { fetchAdminGet } from '../utils/adminApi'

const BADGE_BY_TYPE = {
  geometry_create: { label: 'Oluşturma', className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  geometry_delete: { label: 'Silme', className: 'bg-red-500/15 text-red-400 border-red-500/30' },
  geometry_update: { label: 'Güncelleme', className: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  user_login: { label: 'Giriş', className: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  user_register: { label: 'Kayıt', className: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
}

const DEFAULT_BADGE = { label: 'İşlem', className: 'bg-slate-500/15 text-slate-300 border-slate-500/30' }

function normalizeLogType(rawType) {
  const value = String(rawType ?? '').toLowerCase()
  if (value.includes('delete') || value.includes('sil')) return 'geometry_delete'
  if (value.includes('create') || value.includes('oluştur') || value.includes('save')) return 'geometry_create'
  if (value.includes('update') || value.includes('güncelle')) return 'geometry_update'
  if (value.includes('login') || value.includes('giriş')) return 'user_login'
  if (value.includes('register') || value.includes('kayıt')) return 'user_register'
  return value || 'unknown'
}

function deriveTitle(type, geometryType) {
  if (type === 'geometry_delete') {
    if (geometryType === 'Point') return 'Nokta Silindi'
    if (geometryType === 'LineString') return 'Çizgi Silindi'
    if (geometryType === 'Polygon') return 'Poligon Silindi'
    if (geometryType === 'Poi' || geometryType === 'POI') return 'POI Silindi'
    return 'Çizim Silindi'
  }
  if (type === 'geometry_create') {
    if (geometryType === 'Point') return 'Nokta Oluşturuldu'
    if (geometryType === 'LineString') return 'Çizgi Oluşturuldu'
    if (geometryType === 'Polygon') return 'Poligon Oluşturuldu'
    if (geometryType === 'Poi' || geometryType === 'POI') return 'POI Oluşturuldu'
    return 'Çizim Oluşturuldu'
  }
  if (type === 'geometry_update') {
    if (geometryType === 'Poi' || geometryType === 'POI') return 'POI Güncellendi'
    return 'Çizim Güncellendi'
  }
  if (type === 'user_login') return 'Kullanıcı Giriş Yaptı'
  if (type === 'user_register') return 'Yeni Kullanıcı Kaydı'
  return 'Sistem İşlemi'
}

function formatLogDate(rawDate) {
  if (!rawDate) return '—'
  const parsed = new Date(rawDate)
  if (Number.isNaN(parsed.getTime())) return String(rawDate)
  return parsed.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function parseCoordinates(raw) {
  if (!raw) return null
  if (Array.isArray(raw) && raw.every((item) => Array.isArray(item))) return raw
  if (Array.isArray(raw) && raw.length >= 2 && typeof raw[0] === 'number') return [raw]
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parseCoordinates(parsed)
    } catch {
      return null
    }
  }
  return null
}

function mapLogDetails(entry, type) {
  const details = entry.details ?? entry.Details ?? entry
  const drawingName = details.drawingName
    ?? details.drawing_name
    ?? details.name
    ?? details.Name
    ?? entry.drawingName
    ?? entry.drawing_name
    ?? entry.geometryName
    ?? entry.GeometryName
  const color = details.color ?? details.Color ?? entry.color ?? entry.Color ?? entry.colorCode ?? entry.ColorCode
  const coordinates = parseCoordinates(
    details.coordinates ?? details.Coordinates ?? entry.coordinates ?? entry.Coordinates,
  )

  if (!drawingName && !color && !coordinates) {
    return type.startsWith('user') ? null : undefined
  }

  return {
    drawingName: drawingName || undefined,
    color: color || undefined,
    coordinates: coordinates || undefined,
  }
}

function normalizeGeometryType(rawType) {
  const value = String(rawType ?? '')
  if (value === 'Line') return 'LineString'
  if (value === 'Poi' || value === 'POI') return 'Poi'
  if (value === 'Point' || value === 'LineString' || value === 'Polygon') return value
  return rawType
}

function mapApiLogEntry(entry, index) {
  const actionName = entry.actionName ?? entry.ActionName
  const actionType = entry.actionType ?? entry.ActionType
  const type = normalizeLogType(entry.type ?? entry.Type ?? actionName ?? actionType)
  const geometryType = normalizeGeometryType(
    entry.geometryType
      ?? entry.geometry_type
      ?? entry.GeometryType
      ?? (['Point', 'Line', 'LineString', 'Polygon', 'Poi', 'POI'].includes(actionType) ? actionType : null),
  )

  return {
    id: entry.id ?? entry.Id ?? `log-${index}`,
    type,
    geometryType,
    title: entry.title ?? entry.Title ?? actionName ?? deriveTitle(type, geometryType),
    actor: entry.actor
      ?? entry.actorName
      ?? entry.ActorName
      ?? entry.userName
      ?? entry.UserName
      ?? entry.username
      ?? entry.Username
      ?? '—',
    date: formatLogDate(
      entry.date ?? entry.Date ?? entry.createdAt ?? entry.CreatedAt ?? entry.createdDate ?? entry.CreatedDate,
    ),
    badge: BADGE_BY_TYPE[type] ?? DEFAULT_BADGE,
    details: mapLogDetails(entry, type),
  }
}

function extractLogsPayload(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.logs)) return data.logs
  if (Array.isArray(data?.Logs)) return data.Logs
  if (Array.isArray(data?.items)) return data.items
  if (Array.isArray(data?.Items)) return data.Items
  return []
}

function getLogIcon(log) {
  if (log.type === 'user_login') return LogIn
  if (log.type === 'user_register') return UserPlus
  if (log.geometryType === 'Polygon') return Hexagon
  if (log.geometryType === 'LineString') return Minus
  if (log.geometryType === 'Point' || log.geometryType === 'Poi') return MapPin
  if (log.type === 'geometry_delete') return Trash2
  return User
}

function getIconAccent(log) {
  if (log.type === 'geometry_delete') return 'bg-red-500/15 text-red-400'
  if (log.type === 'geometry_create') return 'bg-emerald-500/15 text-emerald-400'
  if (log.type === 'geometry_update') return 'bg-amber-500/15 text-amber-400'
  if (log.type === 'user_login') return 'bg-blue-500/15 text-blue-400'
  if (log.type === 'user_register') return 'bg-violet-500/15 text-violet-400'
  return 'bg-slate-700 text-slate-300'
}

function formatCoordinates(coordinates) {
  if (!coordinates?.length) return '—'
  return coordinates.map((pair) => `[${pair[0]}, ${pair[1]}]`).join(', ')
}

function ActivityCard({ log, isExpanded, onToggle }) {
  const Icon = getLogIcon(log)

  return (
    <article className="overflow-hidden rounded-xl border border-slate-800 bg-slate-800/70 shadow-md transition-shadow hover:shadow-lg">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-slate-800/90"
        aria-expanded={isExpanded}
      >
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${getIconAccent(log)}`}>
          <Icon className="h-5 w-5" aria-hidden />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-white">{log.title}</h3>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${log.badge.className}`}>
              {log.badge.label}
            </span>
          </div>
        </div>

        <div className="hidden shrink-0 text-right sm:block">
          <p className="text-sm font-medium text-slate-200">{log.actor}</p>
          <p className="text-xs text-slate-500">{log.date}</p>
        </div>

        <ChevronDown
          className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      <div
        className={`grid transition-all duration-300 ease-in-out ${
          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="border-t border-slate-700/80 bg-slate-900/60 px-4 py-4">
            <div className="mb-3 flex items-center justify-between gap-3 sm:hidden">
              <p className="text-sm text-slate-300">
                <span className="text-slate-500">İşlemi yapan:</span> {log.actor}
              </p>
              <p className="text-xs text-slate-500">{log.date}</p>
            </div>

            {log.details?.drawingName && (
              <p className="text-sm text-slate-300">
                <span className="font-medium text-slate-400">
                  {log.type.startsWith('user') ? 'Kullanıcı:' : 'Çizim İsmi:'}
                </span>{' '}
                {log.details.drawingName}
              </p>
            )}

            {log.details?.coordinates && (
              <p className="mt-2 text-sm text-slate-300">
                <span className="font-medium text-slate-400">Koordinatlar:</span>{' '}
                <span className="font-mono text-xs text-slate-400">{formatCoordinates(log.details.coordinates)}</span>
              </p>
            )}

            {log.details?.color && (
              <div className="mt-2 flex items-center gap-2 text-sm text-slate-300">
                <span className="font-medium text-slate-400">Renk:</span>
                <span className="font-mono text-xs">{log.details.color}</span>
                <span
                  className="inline-block h-4 w-4 rounded border border-white/10"
                  style={{ backgroundColor: log.details.color }}
                  title={log.details.color}
                />
              </div>
            )}

            {!log.details && (
              <p className="text-sm text-slate-500">Bu işlem için ek geometri detayı bulunmuyor.</p>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-3">
      {[1, 2, 3].map((item) => (
        <div
          key={item}
          className="animate-pulse rounded-xl border border-slate-800 bg-slate-800/50 p-4 shadow-md"
        >
          <div className="flex items-center gap-4">
            <div className="h-11 w-11 rounded-xl bg-slate-700" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-48 rounded bg-slate-700" />
              <div className="h-3 w-24 rounded bg-slate-700/70" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Admin paneli — Son İşlemler akordeon kart listesi (GET /api/admin/logs). */
export default function RecentActivities() {
  const [logs, setLogs] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  const loadLogs = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const data = await fetchAdminGet('/api/admin/logs')
      const mapped = extractLogsPayload(data).map(mapApiLogEntry)
      setLogs(mapped)
    } catch (err) {
      setError(err.message || 'Son işlemler yüklenemedi.')
      setLogs([])
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  const handleToggle = (id) => {
    setExpandedId((prev) => (prev === id ? null : id))
  }

  return (
    <section>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-white">Son İşlemler</h1>
        <p className="mt-1 text-sm text-slate-400">
          Sistemde gerçekleşen geometri ve kullanıcı aktivitelerinin zaman çizelgesi.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      {isLoading ? (
        <LoadingState />
      ) : logs.length === 0 ? (
        <p className="py-16 text-center text-sm text-slate-500">
          Henüz bir işlem bulunmamaktadır.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {logs.map((log) => (
            <ActivityCard
              key={log.id}
              log={log}
              isExpanded={expandedId === log.id}
              onToggle={() => handleToggle(log.id)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
