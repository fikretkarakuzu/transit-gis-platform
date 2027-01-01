import {
  ADMIN_API_BASE,
  fetchAdminDelete,
  fetchAdminGet,
  fetchAdminPost,
  fetchAdminPut,
} from './adminApi'

/**
 * POI kategorilerini ağaç olarak getirir.
 * @returns {Promise<Array>}
 */
export async function fetchPoiCategoryTree() {
  return fetchAdminGet('/api/poi/categories')
}

/**
 * Yeni ana veya alt kategori oluşturur.
 * @param {{ name: string, parentId?: number|null }} body
 */
export async function createPoiCategory(body) {
  return fetchAdminPost('/api/poi/categories', body)
}

/**
 * Kategori günceller.
 * @param {number} id
 * @param {{ name: string, parentId?: number|null, isActive?: boolean }} body
 */
export async function updatePoiCategory(id, body) {
  return fetchAdminPut(`/api/poi/categories/${id}`, body)
}

/**
 * Kategoriyi soft-delete eder.
 * @param {number} id
 */
export async function deletePoiCategory(id) {
  return fetchAdminDelete(`/api/poi/categories/${id}`)
}

/**
 * POI kayıtlarını listeler (yetkili roller için tüm kayıtlar).
 * @param {number} [userId] Geriye dönük uyumluluk — backend yok sayabilir.
 * @param {{ allUsers?: boolean }} [options]
 * @returns {Promise<Array>}
 */
export async function fetchPois(
  userId = Number(localStorage.getItem('userId')),
  options = {},
) {
  const params = new URLSearchParams()
  if (userId) params.set('userId', String(userId))
  if (options.allUsers) params.set('allUsers', 'true')
  const qs = params.toString()
  return fetchAdminGet(qs ? `/api/poi?${qs}` : '/api/poi')
}

/**
 * POI geo-arama (ad veya kategori ILIKE). Hafif DTO: id, name, categoryName, x, y, wkt.
 * @param {string} query
 * @returns {Promise<Array>}
 */
export async function searchPois(query) {
  const trimmed = String(query ?? '').trim()
  if (!trimmed) return []
  const params = new URLSearchParams({ query: trimmed })
  return fetchAdminGet(`/api/poi/search?${params}`)
}

/**
 * Yeni POI kaydı oluşturur (WKT Point, EPSG:4326).
 * @param {{ name: string, categoryId: number, workingHours: string, wkt: string, userId: number }} body
 */
export async function createPoi(body) {
  return fetchAdminPost('/api/poi', body)
}

/**
 * POI günceller.
 * @param {number} id
 * @param {{ name: string, categoryId: number, workingHours: string, wkt?: string, userId: number }} body
 */
export async function updatePoi(id, body) {
  return fetchAdminPut(`/api/poi/${id}`, body)
}

/**
 * POI soft-delete — yetki JWT'den; userId isteğe bağlı (geriye dönük).
 * @param {number} id
 * @param {number} [userId]
 */
export async function deletePoi(id, userId = Number(localStorage.getItem('userId'))) {
  const qs = userId ? `?userId=${userId}` : ''
  return fetchAdminDelete(`/api/poi/${id}${qs}`)
}

/**
 * Ağaçtaki tüm düğümleri düz listeye çevirir (select/search için).
 * @param {Array} tree
 * @param {string} [prefix]
 * @returns {Array<{ id: number, name: string, label: string, parentId: number|null, depth: number }>}
 */
export function flattenPoiCategoryTree(tree = [], prefix = '', depth = 0) {
  const rows = []

  for (const node of tree) {
    const label = prefix ? `${prefix} > ${node.name}` : node.name
    rows.push({
      id: node.id,
      name: node.name,
      label,
      parentId: node.parentId ?? null,
      depth,
      isActive: node.isActive,
    })

    if (node.children?.length) {
      rows.push(...flattenPoiCategoryTree(node.children, label, depth + 1))
    }
  }

  return rows
}

export { ADMIN_API_BASE }
