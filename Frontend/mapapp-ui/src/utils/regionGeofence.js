import { primaryAction } from 'ol/events/condition'
import { PERMISSIONS } from './permissions'

/** Backend Permission.SystemName ile eşleşen coğrafi alan yetki öneki */
export const REGION_PERMISSION_PREFIX = 'map.region.'

/** Kullanıcı coğrafi sınır kısıtlamasını atlayabilir mi? */
export function hasGeofenceBypass(permissions) {
  return permissions?.includes(PERMISSIONS.MAP_GEOFENCE_BYPASS) ?? false
}

/** Kullanıcıya en az bir coğrafi alan sınırı atanmış mı? */
export function hasAssignedBoundaries(boundarySource) {
  return Boolean(boundarySource && boundarySource.getFeatures().length > 0)
}

/**
 * Koordinatın (EPSG:3857) çizim/düzenleme için geofence kurallarına uygun olup olmadığını kontrol eder.
 *
 * Kurallar:
 *  - Geofence bypass yetkisi → her yerde serbest.
 *  - Kullanıcıya hiç alan sınırı atanmamışsa → kısıtlama yok (serbest çalışır).
 *  - Aksi halde koordinat, atanmış sınır poligonlarından en az birinin içinde olmalıdır.
 */
export function isCoordinateAllowedForGeofence(coordinate, permissions, boundarySource) {
  if (hasGeofenceBypass(permissions)) return true
  if (!hasAssignedBoundaries(boundarySource)) return true
  if (!coordinate) return false

  return boundarySource
    .getFeatures()
    .some((feature) => feature.getGeometry()?.intersectsCoordinate(coordinate))
}

/**
 * OpenLayers Draw/Translate/Modify condition fabrikası.
 * primaryAction (sol tık) + geofence kontrolü birlikte değerlendirilir.
 * Tıklanan koordinat yetki alanı dışındaysa onDenied() çağrılır ve false döner
 * (OpenLayers seviyesinde nokta/köşe atımı iptal edilir).
 */
export function createGeofenceInteractionCondition(permissionsRef, boundarySourceRef, onDenied) {
  return (mapEvent) => {
    if (!primaryAction(mapEvent)) return false

    const allowed = isCoordinateAllowedForGeofence(
      mapEvent.coordinate,
      permissionsRef.current ?? [],
      boundarySourceRef.current,
    )

    if (!allowed && typeof onDenied === 'function') {
      onDenied()
    }

    return allowed
  }
}
