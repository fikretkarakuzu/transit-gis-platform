import {
  fetchAdminDelete,
  fetchAdminGet,
  fetchAdminPost,
  fetchAdminPut,
} from './adminApi'

/**
 * Güzergah + durakları tek istekte kaydeder (bulk / sepet).
 * routeWkt boş olabilir — backend duraklardan LineString türetir.
 * @param {{
 *   name: string,
 *   color: string,
 *   routeWkt?: string|null,
 *   stations: Array<{ name: string, stationWkt: string, orderIndex: number }>
 * }} body
 */
export async function createRouteBulk(body) {
  return fetchAdminPost('/api/transport/route-bulk', body)
}

/**
 * Mevcut güzergaha tekil durak ekler.
 * @param {{ routeId: number, name: string, stationWkt: string, orderIndex?: number|null }} body
 */
export async function createTransportStation(body) {
  return fetchAdminPost('/api/transport/station', body)
}

/**
 * Güzergah durak sırasını günceller.
 * @param {number} routeId
 * @param {number[]} stationIds - Yeni sıraya göre durak kimlikleri
 */
export async function reorderRouteStations(routeId, stationIds) {
  return fetchAdminPut(`/api/transport/route/${routeId}/reorder`, { stationIds })
}

/**
 * Silinmemiş tüm güzergahları duraklarıyla getirir.
 * @returns {Promise<Array>}
 */
export async function fetchTransportRoutes() {
  return fetchAdminGet('/api/transport/routes')
}

/**
 * Tek güzergahı duraklarıyla getirir.
 * @param {number} routeId
 */
export async function fetchTransportRouteById(routeId) {
  return fetchAdminGet(`/api/transport/route/${routeId}`)
}

/**
 * Güzergah + durakları tek transaction ile günceller.
 * @param {number} routeId
 * @param {{
 *   name: string,
 *   color: string,
 *   stations: Array<{
 *     id?: number|null,
 *     name: string,
 *     stationWkt?: string|null,
 *     orderIndex: number,
 *     isDeleted?: boolean
 *   }>
 * }} body
 */
export async function updateTransportRouteFull(routeId, body) {
  return fetchAdminPut(`/api/transport/route/${routeId}`, body)
}

/**
 * Durak soft-delete.
 * @param {number} stationId
 */
export async function deleteTransportStation(stationId) {
  return fetchAdminDelete(`/api/transport/station/${stationId}`)
}

/**
 * OSRM LineString geometrisini güzergaha kaydeder.
 * @param {number} routeId
 * @param {{ routeWkt?: string, geometry?: { type: string, coordinates: number[][] } }} body
 */
export async function updateOsrmRoute(routeId, body) {
  return fetchAdminPost(`/api/transport/route/${routeId}/update-osrm-route`, body)
}

/**
 * Güzergah soft-delete (bağlı duraklar dahil).
 * @param {number} routeId
 */
export async function deleteTransportRoute(routeId) {
  return fetchAdminDelete(`/api/transport/route/${routeId}`)
}

/** API yanıtını normalize eder (camelCase / PascalCase). */
export function normalizeTransportRoute(route) {
  if (!route) return null
  const stations = Array.isArray(route.stations)
    ? route.stations
    : (route.Stations || [])

  return {
    id: route.id ?? route.Id,
    name: route.name ?? route.Name ?? '',
    color: route.color ?? route.Color ?? '#3498db',
    routeWkt: route.routeWkt ?? route.RouteWkt ?? '',
    createdAt: route.createdAt ?? route.CreatedAt,
    isActive: route.isActive ?? route.IsActive ?? true,
    stations: [...stations]
      .map((station) => ({
        id: station.id ?? station.Id,
        name: station.name ?? station.Name ?? '',
        orderIndex: station.orderIndex ?? station.OrderIndex ?? 0,
        stationWkt: station.stationWkt ?? station.StationWkt ?? '',
        x: station.x ?? station.X,
        y: station.y ?? station.Y,
        transportRouteId: station.transportRouteId ?? station.TransportRouteId,
      }))
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id - b.id),
  }
}
