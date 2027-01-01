import { MAP_API_BASE } from './mapApi'

const OSRM_DRIVING_ROUTE_URL = 'http://localhost:5000/route/v1/driving'
const OSRM_FOOT_ROUTE_URL = 'http://localhost:5001/route/v1/foot'

/**
 * Backend transit yol tarifi.
 * @returns {Promise<{
 *   totalDurationMinutes: number,
 *   totalDistanceMeters: number,
 *   steps: Array,
 *   message?: string
 * }>}
 */
export async function fetchDirections(points) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('En az iki rota noktası gereklidir.')
  }

  const response = await fetch(`${MAP_API_BASE}/api/routing/directions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      points: points.map((point) => ({
        lat: point.lat,
        lon: point.lon,
      })),
    }),
  })
  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(data?.message || `Yol tarifi alınamadı (${response.status}).`)
  }

  return {
    totalDurationMinutes: data.totalDurationMinutes ?? data.TotalDurationMinutes ?? 0,
    totalDistanceMeters: data.totalDistanceMeters ?? data.TotalDistanceMeters ?? 0,
    steps: normalizeSteps(data.steps ?? data.Steps ?? []),
    message: data.message ?? data.Message ?? null,
  }
}

function normalizeSteps(steps) {
  if (!Array.isArray(steps)) return []
  return steps.map((step) => {
    const typeRaw = step.type ?? step.Type
    const type = normalizeEdgeType(typeRaw)
    const start = step.startCoord ?? step.StartCoord
    const end = step.endCoord ?? step.EndCoord
    return {
      instruction: step.instruction ?? step.Instruction ?? '',
      type,
      distanceMeters: Number(step.distanceMeters ?? step.DistanceMeters) || 0,
      durationMinutes: Number(step.durationMinutes ?? step.DurationMinutes) || 0,
      startNodeName: step.startNodeName ?? step.StartNodeName ?? '',
      endNodeName: step.endNodeName ?? step.EndNodeName ?? '',
      routeId: step.routeId ?? step.RouteId ?? null,
      stopCount: step.stopCount ?? step.StopCount ?? null,
      startCoord: start
        ? {
            lat: Number(start.lat ?? start.Lat),
            lon: Number(start.lon ?? start.Lon),
          }
        : null,
      endCoord: end
        ? {
            lat: Number(end.lat ?? end.Lat),
            lon: Number(end.lon ?? end.Lon),
          }
        : null,
    }
  })
}

/** C# enum sayı veya string → 'Walk' | 'Transit' | 'Transfer' */
export function normalizeEdgeType(value) {
  if (typeof value === 'string') {
    const key = value.trim().toLowerCase()
    if (key === 'walk' || key === '0') return 'Walk'
    if (key === 'transit' || key === '1') return 'Transit'
    if (key === 'transfer' || key === '2') return 'Transfer'
  }
  const n = Number(value)
  if (n === 1) return 'Transit'
  if (n === 2) return 'Transfer'
  return 'Walk'
}

/**
 * Adım tipine göre OSRM foot/driving — GeoJSON LineString (EPSG:4326).
 * Başarısız olursa null.
 */
export async function fetchOsrmRouteCoordinates(lon1, lat1, lon2, lat2, stepType = 'Transit') {
  if (![lon1, lat1, lon2, lat2].every(Number.isFinite)) return null

  const path = `${lon1},${lat1};${lon2},${lat2}`
  const baseUrl = stepType === 'Transit'
    ? OSRM_DRIVING_ROUTE_URL
    : OSRM_FOOT_ROUTE_URL
  const url = `${baseUrl}/${path}?overview=full&geometries=geojson`

  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const data = await response.json()
    const geometry = data?.routes?.[0]?.geometry
    if (!geometry || geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates)) {
      return null
    }
    return geometry.coordinates
  } catch {
    return null
  }
}

export function formatDurationMinutes(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0))
  if (m < 60) return `${m} dk`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem > 0 ? `${h} sa ${rem} dk` : `${h} sa`
}

export function formatDistanceMeters(meters) {
  const m = Math.max(0, Number(meters) || 0)
  if (m < 1000) return `${Math.round(m)} m`
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`
}

export function formatCoordLabel(coords) {
  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lon)) return ''
  return `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`
}
