import { getArea, getLength } from 'ol/sphere'

/** Metre cinsinden uzunluğu m veya km olarak formatlar */
export function formatGeodesicLength(meters) {
  if (!Number.isFinite(meters)) return '—'
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`
  return `${meters.toFixed(1)} m`
}

/** Metrekare cinsinden alanı m² veya km² olarak formatlar */
export function formatGeodesicArea(squareMeters) {
  if (!Number.isFinite(squareMeters)) return '—'
  if (squareMeters >= 1_000_000) return `${(squareMeters / 1_000_000).toFixed(2)} km²`
  return `${squareMeters.toFixed(1)} m²`
}

export function normalizeMeasurementGeometryType(geometryType) {
  const type = String(geometryType ?? '')
  if (type === 'Line' || type === 'MultiLineString') return 'LineString'
  if (type === 'MultiPoint') return 'Point'
  if (type === 'MultiPolygon') return 'Polygon'
  if (type === 'Point' || type === 'LineString' || type === 'Polygon') return type
  return null
}

function geometryMatchesMeasurementType(geometry, type) {
  if (!geometry || !type) return false
  const olType = geometry.getType()
  if (type === 'Point') return olType === 'Point' || olType === 'MultiPoint'
  if (type === 'LineString') return olType === 'LineString' || olType === 'MultiLineString'
  if (type === 'Polygon') return olType === 'Polygon' || olType === 'MultiPolygon'
  return false
}

/**
 * Harita projeksiyonunda geodezik ölçüm hesaplar.
 * Point için null döner; LineString yalnızca uzunluk; Polygon alan + çevre.
 */
export function computeGeodesicFromGeometry(geometry, geometryType, projection) {
  if (!geometry) return null

  let type = normalizeMeasurementGeometryType(geometryType)
  if (!type) {
    type = normalizeMeasurementGeometryType(geometry.getType())
  }
  if (!type || type === 'Point') return null
  if (!geometryMatchesMeasurementType(geometry, type)) return null

  const proj = projection ?? 'EPSG:3857'
  const sphereOptions = { projection: proj }

  try {
    if (type === 'LineString') {
      return { length: getLength(geometry, sphereOptions) }
    }

    if (type === 'Polygon') {
      return {
        area: getArea(geometry, sphereOptions),
        length: getLength(geometry, sphereOptions),
      }
    }

    return null
  } catch {
    return null
  }
}

/** Tooltip ve popup için okunabilir ölçüm satırları */
export function buildMeasurementLines(geometryType, measurements) {
  if (!measurements) return []

  const type = normalizeMeasurementGeometryType(geometryType)

  if (type === 'LineString' && measurements.length != null) {
    return [{ label: 'Uzunluk', value: formatGeodesicLength(measurements.length) }]
  }

  if (type === 'Polygon') {
    const lines = []
    if (measurements.area != null) {
      lines.push({ label: 'Alan', value: formatGeodesicArea(measurements.area) })
    }
    if (measurements.length != null) {
      lines.push({ label: 'Çevre', value: formatGeodesicLength(measurements.length) })
    }
    return lines
  }

  return []
}
