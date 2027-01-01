import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { fromLonLat, transformExtent } from 'ol/proj'
import { fetchAdminGet } from './adminApi'

/** Dual heatmap OpenLayers kaynak / katman tutamakları (Map.jsx init'te bağlanır). */
let coverageSource = null
let coverageLayer = null
let blindSpotSource = null
let blindSpotLayer = null

/**
 * Map.jsx harita init sonrası dual heatmap kaynaklarını bağlar.
 * @param {{ coverageSource: import('ol/source/Vector').default, coverageLayer: import('ol/layer/Heatmap').default, blindSpotSource: import('ol/source/Vector').default, blindSpotLayer: import('ol/layer/Heatmap').default }} handles
 */
export function bindCoverageHeatmapHandles(handles) {
  coverageSource = handles?.coverageSource ?? null
  coverageLayer = handles?.coverageLayer ?? null
  blindSpotSource = handles?.blindSpotSource ?? null
  blindSpotLayer = handles?.blindSpotLayer ?? null
}

/**
 * EPSG:3857 BBOX → EPSG:4326, ardından coverage-blindspots API.
 * @param {number} minX
 * @param {number} minY
 * @param {number} maxX
 * @param {number} maxY
 * @returns {Promise<{ coveredStops: Array, blindSpots: Array }>}
 */
export async function fetchCoverageData(minX, minY, maxX, maxY) {
  const extent4326 = transformExtent([minX, minY, maxX, maxY], 'EPSG:3857', 'EPSG:4326')
  const [minLon, minLat, maxLon, maxLat] = extent4326

  const qs = new URLSearchParams({
    minLon: String(minLon),
    minLat: String(minLat),
    maxLon: String(maxLon),
    maxLat: String(maxLat),
  })

  const data = await fetchAdminGet(`/api/analysis/coverage-blindspots?${qs.toString()}`)
  return {
    coveredStops: Array.isArray(data?.coveredStops)
      ? data.coveredStops
      : Array.isArray(data?.CoveredStops)
        ? data.CoveredStops
        : [],
    blindSpots: Array.isArray(data?.blindSpots)
      ? data.blindSpots
      : Array.isArray(data?.BlindSpots)
        ? data.BlindSpots
        : [],
  }
}

/**
 * API sonucunu çifte ısı haritası kaynaklarına yazar.
 * @param {{ coveredStops?: Array, blindSpots?: Array }} data
 */
export function applyCoverageDualHeatmap(data) {
  if (!coverageSource || !blindSpotSource) return

  coverageSource.clear()
  blindSpotSource.clear()

  const stops = Array.isArray(data?.coveredStops) ? data.coveredStops : []
  const blinds = Array.isArray(data?.blindSpots) ? data.blindSpots : []

  const stopFeatures = stops
    .map((item) => {
      const lon = Number(item.lon ?? item.Lon)
      const lat = Number(item.lat ?? item.Lat)
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
      const feature = new Feature({ geometry: new Point(fromLonLat([lon, lat])) })
      feature.set('weight', 1)
      feature.set('isCoverageStop', true)
      return feature
    })
    .filter(Boolean)

  const blindFeatures = blinds
    .map((item) => {
      const lon = Number(item.lon ?? item.Lon)
      const lat = Number(item.lat ?? item.Lat)
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
      const feature = new Feature({ geometry: new Point(fromLonLat([lon, lat])) })
      feature.set('weight', 1)
      feature.set('isBlindSpot', true)
      feature.set('name', item.name ?? item.Name ?? '')
      feature.set('type', item.type ?? item.Type ?? '')
      return feature
    })
    .filter(Boolean)

  if (stopFeatures.length > 0) {
    coverageSource.addFeatures(stopFeatures)
    coverageLayer?.setVisible(true)
  } else {
    coverageLayer?.setVisible(false)
  }

  if (blindFeatures.length > 0) {
    blindSpotSource.addFeatures(blindFeatures)
    blindSpotLayer?.setVisible(true)
  } else {
    blindSpotLayer?.setVisible(false)
  }
}

/** Switch kapanınca / cleanup: her iki heatmap kaynağını boşaltır. */
export function clearCoverageLayers() {
  coverageSource?.clear()
  blindSpotSource?.clear()
  coverageLayer?.setVisible(false)
  blindSpotLayer?.setVisible(false)
}
