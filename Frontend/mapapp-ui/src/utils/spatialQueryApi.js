import GeoJSON from 'ol/format/GeoJSON'
import { MAP_API_BASE } from './mapApi'

const geoJsonFormat = new GeoJSON()

/** GeoServer katmanındaki geometri sütunu — backend BBOX/CQL filtreleriyle uyumlu */
const GEOMETRY_ATTR = 'geom'

export const SPATIAL_QUERY_TARGET_LAYERS = {
  Point: 'transit_gis:point_datas',
  LineString: 'transit_gis:line_datas',
  Polygon: 'transit_gis:polygon_datas',
}

export const SPATIAL_QUERY_MODES = {
  PROXIMITY: 'proximity',
  INTERSECTION: 'intersection',
}

/** EWKT önekini (SRID=...;) kaldırır — saf WKT döner */
export function cleanWktString(wkt) {
  let cleaned = String(wkt ?? '').trim()
  if (/^SRID=\d+;/i.test(cleaned)) {
    cleaned = cleaned.split(';').pop()?.trim() ?? cleaned
  }
  return cleaned
}

/** ECQL geometri literal — EPSG:3857 (harita projeksiyonu) */
export function toCqlGeometryLiteral(wkt) {
  const cleanWkt = cleanWktString(wkt)
  if (!cleanWkt) {
    throw new Error('Geçerli bir WKT geometrisi gerekli.')
  }
  return `SRID=3857;${cleanWkt}`
}

/**
 * Yakınlık veya kesişim analizi için GeoServer ECQL/CQL filtresi üretir.
 * fromWKT / geom'...' kullanılmaz; SRID=3857;WKT doğrudan gömülür.
 */
export function buildSpatialQueryCql({ mode, sourceWkt, distanceMeters }) {
  const cqlGeom = toCqlGeometryLiteral(sourceWkt)
  const baseFilter = 'is_deleted=false'

  if (mode === SPATIAL_QUERY_MODES.PROXIMITY) {
    const meters = Number(distanceMeters)
    if (!Number.isFinite(meters) || meters <= 0) {
      throw new Error('Geçerli bir mesafe girin.')
    }
    return `${baseFilter} AND DWITHIN(${GEOMETRY_ATTR}, ${cqlGeom}, ${meters}, meters)`
  }

  return `${baseFilter} AND INTERSECTS(${GEOMETRY_ATTR}, ${cqlGeom})`
}

export function metersFromDistanceInput(value, unit) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw new Error('Geçerli bir mesafe girin.')
  }
  return unit === 'km' ? numeric * 1000 : numeric
}

/**
 * CQL filtreli WFS sorgusunu backend proxy üzerinden çalıştırır.
 * POST /api/map/get-features-by-cql
 */
export async function executeSpatialWfsQuery({
  mode,
  sourceWkt,
  distanceValue,
  distanceUnit = 'm',
  targetGeometryType,
  maxFeatures = 100,
}) {
  if (!sourceWkt?.trim()) {
    throw new Error('Kaynak geometri bulunamadı.')
  }

  const typeName = SPATIAL_QUERY_TARGET_LAYERS[targetGeometryType]
  if (!typeName) {
    throw new Error('Geçersiz hedef geometri türü.')
  }

  const distanceMeters = mode === SPATIAL_QUERY_MODES.PROXIMITY
    ? metersFromDistanceInput(distanceValue, distanceUnit)
    : null

  const cqlFilter = buildSpatialQueryCql({
    mode,
    sourceWkt,
    distanceMeters,
  })

  const response = await fetch(`${MAP_API_BASE}/api/map/get-features-by-cql`, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(localStorage.getItem('token')
        ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
        : {}),
    },
    body: JSON.stringify({
      typeName,
      cqlFilter,
      maxFeatures,
    }),
  })

  if (!response.ok) {
    let errorDetail = null
    try {
      errorDetail = await response.json()
    } catch {
      // JSON parse edilemezse yalnızca status kodu kullanılır
    }

    const geoServerHint = errorDetail?.geoServerResponse
      ? ` — ${String(errorDetail.geoServerResponse).slice(0, 240)}`
      : ''

    throw new Error(
      errorDetail?.message
        ? `${errorDetail.message}${geoServerHint}`
        : `WFS sorgusu başarısız (${response.status})`,
    )
  }

  const geoJson = await response.json()
  if (!geoJson?.features) {
    return { type: 'FeatureCollection', features: [] }
  }

  return geoJson
}

function parseDrawingId(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const fromTail = parseInt(value.split('.').pop(), 10)
    if (Number.isFinite(fromTail)) return fromTail
    const asInt = parseInt(value, 10)
    if (Number.isFinite(asInt)) return asInt
  }
  return null
}

function inferGeometryType(rawId, olGeomType, props) {
  const fromProps = props?.geometry_type ?? props?.geometryType
  if (fromProps) return fromProps

  const id = String(rawId ?? '').toLowerCase()
  if (id.includes('point_datas')) return 'Point'
  if (id.includes('line_datas')) return 'LineString'
  if (id.includes('polygon_datas')) return 'Polygon'

  if (olGeomType === 'Point' || olGeomType === 'MultiPoint') return 'Point'
  if (olGeomType === 'LineString' || olGeomType === 'MultiLineString') return 'LineString'
  return 'Polygon'
}

/** WFS GeoJSON sonucunu liste kartları için düzleştirir */
export function mapSpatialQueryResults(geoJson) {
  if (!geoJson?.features?.length) return []

  return geoJson.features.map((feature, index) => {
    const props = feature.properties ?? {}
    const rawId = feature.id ?? props.drawingId ?? props.drawing_id ?? props.id ?? props.Id
    const id = parseDrawingId(rawId)
    const geometryType = inferGeometryType(rawId, feature.geometry?.type, props)

    return {
      key: id != null ? `${geometryType}-${id}` : `result-${index}`,
      id,
      name: props.name ?? props.Name ?? props.NAME ?? '-',
      color: props.color ?? props.Color ?? props.COLOR ?? '#3388ff',
      geometryType,
      rawFeature: feature,
    }
  })
}

/** Mekânsal sorgu sonuç GeoJSON'unu harita vektör katmanı feature'larına çevirir */
export function geoJsonToOlFeatures(geoJson) {
  if (!geoJson?.features?.length) return []

  const olFeatures = geoJsonFormat.readFeatures(geoJson, {
    dataProjection: 'EPSG:3857',
    featureProjection: 'EPSG:3857',
  })

  return olFeatures.map((feature, index) => {
    const raw = geoJson.features[index]
    const props = raw?.properties ?? {}
    const rawId = raw?.id
      ?? props.drawingId
      ?? props.drawing_id
      ?? props.id
      ?? props.Id
    const id = parseDrawingId(rawId)
    const olGeomType = feature.getGeometry()?.getType()
    const geometryType = inferGeometryType(rawId, olGeomType, props)
    const name = props.name ?? props.Name ?? props.NAME ?? '-'
    const color = props.color ?? props.Color ?? props.COLOR ?? '#3388ff'

    feature.set('drawingId', id)
    feature.set('geometryType', geometryType)
    feature.set('name', name)
    feature.set('color', color)
    if (id) {
      feature.set('archiveKey', `${geometryType}-${id}`)
    }
    return feature
  })
}
