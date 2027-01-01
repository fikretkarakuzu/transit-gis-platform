/**
 * Yetki kategorileri — SystemName önekine göre admin panelinde gruplama yapılır.
 * Yeni yetkiler eklendiğinde backend'den otomatik gelir; burada yalnızca görünüm kuralı tanımlanır.
 */
export const PERMISSION_CATEGORY_DEFINITIONS = [
  {
    id: 'map',
    title: 'Harita ve Çizim İşlemleri',
    description: 'Görüntüleme, çizim, düzenleme, silme ve harita araçları',
    matchSystemName: (systemName) =>
      systemName.startsWith('map.')
      && !systemName.startsWith('map.region.'),
  },
  {
    id: 'admin-system',
    title: 'Yönetim ve Sistem',
    description: 'Admin paneli, kullanıcı/rol yönetimi ve uygulama ayarları',
    matchSystemName: (systemName) =>
      systemName.startsWith('admin.')
      || systemName.startsWith('system.'),
  },
  {
    id: 'poi',
    title: 'POI (Point of Interest)',
    description: 'POI görüntüleme, ekleme, düzenleme ve kategori yönetimi',
    matchSystemName: (systemName) => systemName.startsWith('poi.'),
  },
  {
    id: 'regions',
    title: 'Bölgesel Erişim Yetkileri',
    description: 'Türkiye coğrafi bölgelerinde çizim ve düzenleme izinleri',
    matchSystemName: (systemName) => systemName.startsWith('map.region.'),
  },
]

/** Harita kategorisindeki yetkilerin görüntülenme sırası */
const MAP_PERMISSION_ORDER = [
  'map.view_point',
  'map.view_line',
  'map.view_polygon',
  'map.draw_point',
  'map.draw_line',
  'map.draw_polygon',
  'map.edit_geometry',
  'map.edit_attributes',
  'map.delete_feature',
  'map.geofence.bypass',
  'map.archive.view',
]

/** Yönetim kategorisindeki yetkilerin görüntülenme sırası */
const ADMIN_PERMISSION_ORDER = [
  'admin.dashboard.view',
  'admin.users.view',
  'admin.users.create',
  'admin.users.edit',
  'admin.roles.view',
  'admin.roles.manage',
  'system.settings.view',
]

/** POI kategorisindeki yetkilerin görüntülenme sırası */
const POI_PERMISSION_ORDER = [
  'poi.view',
  'poi.create',
  'poi.edit',
  'poi.delete',
  'poi.category.manage',
]

function getSystemName(permission) {
  return permission?.systemName ?? ''
}

function getPermissionId(permission) {
  return permission?.id ?? permission?.permissionId
}

function sortBySystemNameOrder(permissions, orderList) {
  return [...permissions].sort((a, b) => {
    const aIndex = orderList.indexOf(getSystemName(a))
    const bIndex = orderList.indexOf(getSystemName(b))
    const aRank = aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex
    const bRank = bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex
    if (aRank !== bRank) return aRank - bRank
    return getPermissionId(a) - getPermissionId(b)
  })
}

/**
 * Backend'den gelen yetki listesini kategorilere ayırır.
 * @returns {{ groups: Array, uncategorized: Array }}
 */
export function groupPermissionsByCategory(permissions = []) {
  const groups = PERMISSION_CATEGORY_DEFINITIONS.map((definition) => ({
    ...definition,
    permissions: [],
  }))

  const uncategorized = []

  permissions.forEach((permission) => {
    const systemName = getSystemName(permission)
    const category = groups.find((group) => group.matchSystemName(systemName))

    if (category) {
      category.permissions.push(permission)
    } else {
      uncategorized.push(permission)
    }
  })

  const mapGroup = groups.find((group) => group.id === 'map')
  if (mapGroup) {
    mapGroup.permissions = sortBySystemNameOrder(mapGroup.permissions, MAP_PERMISSION_ORDER)
  }

  const adminGroup = groups.find((group) => group.id === 'admin-system')
  if (adminGroup) {
    adminGroup.permissions = sortBySystemNameOrder(adminGroup.permissions, ADMIN_PERMISSION_ORDER)
  }

  const poiGroup = groups.find((group) => group.id === 'poi')
  if (poiGroup) {
    poiGroup.permissions = sortBySystemNameOrder(poiGroup.permissions, POI_PERMISSION_ORDER)
  }

  const regionGroup = groups.find((group) => group.id === 'regions')
  if (regionGroup) {
    // Coğrafi alan yetkileri artık dinamik (map.region.<slug>) — ada göre alfabetik sıralanır
    regionGroup.permissions.sort((a, b) => {
      const nameCompare = (a?.name ?? '').localeCompare(b?.name ?? '', 'tr')
      if (nameCompare !== 0) return nameCompare
      return getPermissionId(a) - getPermissionId(b)
    })
  }

  return {
    groups: groups.filter((group) => group.permissions.length > 0),
    uncategorized: sortBySystemNameOrder(uncategorized, []),
  }
}

/**
 * Tam yetki listesi ile kullanıcı matris satırlarını birleştirir.
 * Matriste olmayan yeni yetkiler de (ör. map.region.*) checkbox olarak görünür.
 */
export function mergePermissionsWithMatrix(allPermissions = [], matrixRows = []) {
  const matrixByPermissionId = new Map(
    matrixRows.map((row) => [row.permissionId, row]),
  )

  return allPermissions.map((permission) => {
    const matrixRow = matrixByPermissionId.get(permission.id)

    if (matrixRow) {
      return {
        permissionId: matrixRow.permissionId,
        permissionName: matrixRow.permissionName ?? permission.name,
        systemName: matrixRow.systemName ?? permission.systemName,
        description: permission.description,
        hasAccess: matrixRow.hasAccess,
        isInheritedFromRole: matrixRow.isInheritedFromRole,
        inheritedRoleNames: matrixRow.inheritedRoleNames,
      }
    }

    return {
      permissionId: permission.id,
      permissionName: permission.name,
      systemName: permission.systemName,
      description: permission.description,
      hasAccess: false,
      isInheritedFromRole: false,
      inheritedRoleNames: '',
    }
  })
}
