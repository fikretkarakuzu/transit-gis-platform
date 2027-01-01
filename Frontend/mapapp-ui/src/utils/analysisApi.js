import { ADMIN_API_BASE, fetchAdminPost } from './adminApi'

/**
 * Suitability Analysis — hedef poligon + kriter ağırlıklarıyla POI listesi.
 * @param {{ polygonWkt: string, criteria: Array<{ categoryId: number, weight: number }> }} payload
 * @returns {Promise<Array<{ id: number, name: string, categoryName: string, x: number, y: number, weight: number }>>}
 */
export async function runSuitabilityAnalysis(payload) {
  return fetchAdminPost('/api/analysis/suitability', {
    polygonWkt: payload.polygonWkt,
    criteria: (payload.criteria ?? []).map((c) => ({
      categoryId: Number(c.categoryId),
      weight: Number(c.weight),
    })),
  })
}

export { ADMIN_API_BASE }
