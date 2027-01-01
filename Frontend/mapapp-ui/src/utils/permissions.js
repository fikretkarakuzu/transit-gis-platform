/**
 * RBAC yetki sistem adları — backend Permission seed verisi ile birebir eşleşmelidir.
 */
export const PERMISSIONS = {
  // Harita görüntüleme (geometri tipine göre)
  MAP_VIEW_POINT: 'map.view_point',
  MAP_VIEW_LINE: 'map.view_line',
  MAP_VIEW_POLYGON: 'map.view_polygon',
  // Harita çizim
  MAP_DRAW_POINT: 'map.draw_point',
  MAP_DRAW_LINE: 'map.draw_line',
  MAP_DRAW_POLYGON: 'map.draw_polygon',
  // Düzenleme ve silme
  MAP_EDIT_GEOMETRY: 'map.edit_geometry',
  MAP_EDIT_ATTRIBUTES: 'map.edit_attributes',
  MAP_DELETE_FEATURE: 'map.delete_feature',
  MAP_GEOFENCE_BYPASS: 'map.geofence.bypass',
  // Coğrafi bölge çizim yetkileri (Türkiye 7 bölge geofencing)
  MAP_REGION_MARMARA: 'map.region.marmara',
  MAP_REGION_EGE: 'map.region.ege',
  MAP_REGION_AKDENIZ: 'map.region.akdeniz',
  MAP_REGION_ICANADOLU: 'map.region.icanadolu',
  MAP_REGION_KARADENIZ: 'map.region.karadeniz',
  MAP_REGION_DOGUANADOLU: 'map.region.doguanadolu',
  MAP_REGION_GUNEYDOGU: 'map.region.guneydogu',
  // Paneller
  MAP_ARCHIVE_VIEW: 'map.archive.view',
  SYSTEM_SETTINGS_VIEW: 'system.settings.view',
  // Admin
  ADMIN_USERS_VIEW: 'admin.users.view',
  ADMIN_DASHBOARD_VIEW: 'admin.dashboard.view',
  // POI
  POI_VIEW: 'poi.view',
  POI_CREATE: 'poi.create',
  POI_EDIT: 'poi.edit',
  POI_DELETE: 'poi.delete',
  POI_CATEGORY_MANAGE: 'poi.category.manage',
}

/** OpenLayers çizim tipi → gerekli çizim yetkisi */
export const GEOMETRY_PERMISSION_MAP = {
  Point: PERMISSIONS.MAP_DRAW_POINT,
  LineString: PERMISSIONS.MAP_DRAW_LINE,
  Polygon: PERMISSIONS.MAP_DRAW_POLYGON,
}

/** OpenLayers geometri tipi → görüntüleme yetkisi */
export const GEOMETRY_VIEW_PERMISSION_MAP = {
  Point: PERMISSIONS.MAP_VIEW_POINT,
  LineString: PERMISSIONS.MAP_VIEW_LINE,
  Polygon: PERMISSIONS.MAP_VIEW_POLYGON,
}

/** Admin paneline erişim — dashboard veya kullanıcı yönetimi yetkisi yeterlidir */
export function canAccessAdminPanel(hasPermission) {
  return (
    hasPermission(PERMISSIONS.ADMIN_DASHBOARD_VIEW)
    || hasPermission(PERMISSIONS.ADMIN_USERS_VIEW)
  )
}

/** Analiz / geofence araçları — poligon görüntüleme veya sınır atlama yetkisi */
export function canAccessAnalysis(hasPermission) {
  return (
    hasPermission(PERMISSIONS.MAP_VIEW_POLYGON)
    || hasPermission(PERMISSIONS.MAP_GEOFENCE_BYPASS)
  )
}

/** Verilen yetki listesinden herhangi birine sahip mi kontrol eder */
export function hasAnyPermission(permissions, ...names) {
  return names.some((name) => permissions.includes(name))
}
