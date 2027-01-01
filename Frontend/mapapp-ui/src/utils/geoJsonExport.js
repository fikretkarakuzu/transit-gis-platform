import GeoJSON from 'ol/format/GeoJSON'
import WKT from 'ol/format/WKT'

const geoJsonFormat = new GeoJSON()
const wktFormat = new WKT()

function sanitizeFilename(name) {
  const base = String(name || 'cizim').trim() || 'cizim'
  return base.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 80)
}

function triggerDownload(filename, jsonObject) {
  const blob = new Blob([JSON.stringify(jsonObject, null, 2)], { type: 'application/geo+json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename.endsWith('.geojson') ? filename : `${filename}.geojson`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

function coordinatesToGeometry(geometryType, coordinates) {
  let coords = coordinates
  if (typeof coordinates === 'string') {
    try {
      coords = JSON.parse(coordinates)
    } catch {
      return null
    }
  }
  if (!Array.isArray(coords) || coords.length === 0) return null

  const type = String(geometryType ?? '').toLowerCase()
  if (type.includes('nokta') || type === 'point') {
    return { type: 'Point', coordinates: coords[0] }
  }
  if (type.includes('çizgi') || type.includes('cizgi') || type === 'linestring' || type === 'line') {
    return { type: 'LineString', coordinates: coords }
  }
  if (type.includes('poligon') || type === 'polygon') {
    return { type: 'Polygon', coordinates: [coords] }
  }
  return null
}

/** WKT (EPSG:4326) veya koordinat dizisinden FeatureCollection indirir */
export function downloadDrawingAsGeoJson({
  name,
  wkt,
  coordinates,
  geometryType,
  color,
  ownerName,
  extraProperties = {},
}) {
  let geometry = null

  if (wkt) {
    const geom = wktFormat.readGeometry(wkt, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:4326',
    })
    geometry = geoJsonFormat.writeGeometryObject(geom)
  } else if (coordinates) {
    geometry = coordinatesToGeometry(geometryType, coordinates)
  }

  if (!geometry) {
    throw new Error('Geometri verisi bulunamadı.')
  }

  const featureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry,
        properties: {
          name: name || '-',
          geometryType,
          color: color || '#3388ff',
          ownerName: ownerName || undefined,
          ...extraProperties,
        },
      },
    ],
  }

  triggerDownload(sanitizeFilename(name), featureCollection)
}

/** FeatureCollection GeoJSON'u doğrudan indirir (mekânsal sorgu sonuçları vb.) */
export function downloadGeoJsonFeatureCollection(geoJson, filename = 'mekansal_sorgu_sonuclari') {
  if (!geoJson?.features) {
    throw new Error('İndirilecek GeoJSON verisi bulunamadı.')
  }
  triggerDownload(sanitizeFilename(filename), geoJson)
}
