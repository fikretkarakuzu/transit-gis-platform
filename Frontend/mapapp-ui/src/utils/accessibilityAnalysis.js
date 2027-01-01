import { fetchAdminGet } from './adminApi'

/**
 * GET /api/analysis/reachability-surface — heatmap ızgara noktaları (POI yok).
 * @returns {Promise<Array<{ lat: number, lon: number, durationSeconds: number }>>}
 */
export async function fetchReachabilitySurface({ lat, lon, minutes, mode = 'walk' }) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    minutes: String(minutes),
    mode: String(mode ?? 'walk'),
  })

  const data = await fetchAdminGet(`/api/analysis/reachability-surface?${params.toString()}`)
  if (!Array.isArray(data)) return []

  return data
    .map((item) => {
      const latValue = Number(item.lat ?? item.Lat)
      const lonValue = Number(item.lon ?? item.Lon)
      const durationSeconds = Number(
        item.totalDurationSeconds
        ?? item.TotalDurationSeconds
        ?? item.durationSeconds
        ?? item.DurationSeconds,
      )
      if (!Number.isFinite(latValue) || !Number.isFinite(lonValue) || !Number.isFinite(durationSeconds)) {
        return null
      }
      return { lat: latValue, lon: lonValue, durationSeconds }
    })
    .filter(Boolean)
}

/**
 * GET /api/analysis/reachable-pois-list — yalnızca panel listesi (haritaya çizilmez).
 * @returns {Promise<Array<{ id: number, name: string, category: string, durationSeconds: number }>>}
 */
export async function fetchReachablePoisList({ lat, lon, minutes }) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    minutes: String(minutes),
  })

  const data = await fetchAdminGet(`/api/analysis/reachable-pois-list?${params.toString()}`)
  if (!Array.isArray(data)) return []

  return data
    .map((item) => {
      const durationSeconds = Number(item.durationSeconds ?? item.DurationSeconds)
      if (!Number.isFinite(durationSeconds)) return null
      return {
        id: item.id ?? item.Id,
        name: item.name ?? item.Name ?? 'İsimsiz POI',
        category: item.category ?? item.Category ?? '',
        categoryName: item.category ?? item.Category ?? '',
        durationSeconds,
        durationMinutes: durationSeconds / 60,
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.durationSeconds - b.durationSeconds)
}

/** Heatmap ağırlığı: yakın = sıcak; uçlar en az 0.1 (hafif mavi). */
export function computeAccessibilityWeight(durationSeconds, maxSeconds) {
  const max = Number(maxSeconds)
  const duration = Number(durationSeconds)
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(duration)) return 0.5
  return Math.max(0.1, Math.min(1, 1 - (duration / max)))
}
