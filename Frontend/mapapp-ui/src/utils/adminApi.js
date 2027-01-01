/** Admin paneli API kök adresi */
export const ADMIN_API_BASE = 'http://localhost:5276'

/**
 * Oturum token'ı ile admin API'sine GET isteği gönderir.
 * @param {string} path - Örn. '/api/admin/users'
 */
export async function fetchAdminGet(path) {
  const token = localStorage.getItem('token')

  const response = await fetch(`${ADMIN_API_BASE}${path}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `İstek başarısız oldu (${response.status})`)
  }

  return response.json()
}

/**
 * Oturum token'ı ile admin API'sine POST isteği gönderir.
 * @param {string} path
 * @param {object} body
 */
export async function fetchAdminPost(path, body) {
  const token = localStorage.getItem('token')

  const response = await fetch(`${ADMIN_API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `İstek başarısız oldu (${response.status})`)
  }

  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/**
 * Oturum token'ı ile admin API'sine PUT isteği gönderir.
 * @param {string} path
 * @param {object} body
 */
export async function fetchAdminPut(path, body) {
  const token = localStorage.getItem('token')

  const response = await fetch(`${ADMIN_API_BASE}${path}`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `İstek başarısız oldu (${response.status})`)
  }

  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/**
 * Oturum token'ı ile admin API'sine DELETE isteği gönderir.
 * @param {string} path
 */
export async function fetchAdminDelete(path) {
  const token = localStorage.getItem('token')

  const response = await fetch(`${ADMIN_API_BASE}${path}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `İstek başarısız oldu (${response.status})`)
  }

  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/** Silinemez sistem rolleri — backend RbacConstants ile eşleşir */
export const PROTECTED_ROLE_IDS = [1, 2, 10, 11, 12]

/** Sistem Yöneticisi rolü — adı ve mevcut yetkileri düzenlemede kilitlenir */
export const SYSTEM_ADMIN_ROLE_ID = 1

/** Sistem yöneticisi rol adları (cbsadmin dahil) */
export const SYSTEM_ADMIN_ROLE_NAMES = ['Sistem Yöneticisi', 'admin', 'cbsadmin']

export const CBS_OPERATOR_ROLE_NAME = 'cbsoperator'
export const CBS_USER_ROLE_NAME = 'cbsuser'
export const CBS_ADMIN_ROLE_NAME = 'cbsadmin'

/**
 * Kullanıcının cbsadmin rolü var mı?
 * @param {string[]} roleNames
 */
export function hasCbsAdminRole(roleNames = []) {
  return roleNames.some(
    (role) => role.toLowerCase() === CBS_ADMIN_ROLE_NAME,
  )
}

/**
 * Kullanıcının cbsoperator rolü var mı?
 * @param {string[]} roleNames
 */
export function hasCbsOperatorRole(roleNames = []) {
  return roleNames.some(
    (role) => role.toLowerCase() === CBS_OPERATOR_ROLE_NAME,
  )
}

/**
 * Kullanıcının cbsuser rolü var mı?
 * @param {string[]} roleNames
 */
export function hasCbsUserRole(roleNames = []) {
  return roleNames.some(
    (role) => role.toLowerCase() === CBS_USER_ROLE_NAME,
  )
}

/**
 * POI düzenle / sil buton görünürlüğü (RBAC).
 * cbsadmin / Sistem Yöneticisi → her zaman; cbsoperator → yalnız kendi kaydı; cbsuser → gizle.
 * @param {string[]} roleNames
 * @param {number|string|null|undefined} poiUserId
 * @param {number|string|null|undefined} currentUserId
 */
export function canManagePoi(roleNames = [], poiUserId, currentUserId) {
  if (hasSystemAdminRole(roleNames)) return true

  if (hasCbsOperatorRole(roleNames)) {
    const ownerId = Number(poiUserId)
    const actorId = Number(currentUserId)
    return Number.isFinite(ownerId) && Number.isFinite(actorId) && ownerId === actorId
  }

  // cbsuser ve diğer rollerde map popup düzenleme/silme kapalı
  return false
}

/**
 * POI operatör FAB görünümü — rol adı veya yetki kombinasyonu.
 * map.draw_* yok + poi.create var → operatör modu (soluk standart çizim araçları gösterilmez).
 * @param {string[]} roleNames
 * @param {(systemName: string) => boolean} hasPermission
 */
export function isPoiOperatorMode(roleNames = [], hasPermission) {
  if (hasCbsOperatorRole(roleNames)) return true
  if (typeof hasPermission !== 'function') return false

  const canCreatePoi = hasPermission('poi.create')
  const canDrawInventory =
    hasPermission('map.draw_point')
    || hasPermission('map.draw_line')
    || hasPermission('map.draw_polygon')

  return canCreatePoi && !canDrawInventory
}

/**
 * Harita çizim FAB görünüm modu (RBAC).
 * - admin: tüm araçlar (nokta/çizgi/poligon + POI + güzergah + sil)
 * - operator: yalnızca POI, güzergah, sil
 * - user: yalnızca nokta/çizgi/poligon (POI / güzergah / sil yok)
 *
 * @param {string[]} roleNames
 * @param {(systemName: string) => boolean} [hasPermission]
 * @returns {'admin' | 'operator' | 'user'}
 */
export function getMapDrawingToolbarMode(roleNames = [], hasPermission) {
  if (hasSystemAdminRole(roleNames) || hasCbsAdminRole(roleNames)) return 'admin'
  if (hasCbsOperatorRole(roleNames) || isPoiOperatorMode(roleNames, hasPermission)) {
    return 'operator'
  }
  return 'user'
}

/**
 * Rol listesinde sistem yöneticisi yetkisi var mı kontrol eder.
 * @param {string[]} roleNames
 */
export function hasSystemAdminRole(roleNames = []) {
  return roleNames.some((role) =>
    SYSTEM_ADMIN_ROLE_NAMES.some(
      (adminRole) => role.toLowerCase() === adminRole.toLowerCase(),
    ),
  )
}
