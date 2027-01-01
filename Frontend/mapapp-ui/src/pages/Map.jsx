import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search } from 'lucide-react'
import toast from 'react-hot-toast'
import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import ImageLayer from 'ol/layer/Image'
import VectorLayer from 'ol/layer/Vector'
import Heatmap from 'ol/layer/Heatmap'
import OSM from 'ol/source/OSM'
import XYZ from 'ol/source/XYZ'
import ImageWMS from 'ol/source/ImageWMS'
import TileWMS from 'ol/source/TileWMS'
import VectorSource from 'ol/source/Vector'
import Cluster from 'ol/source/Cluster'
import Draw from 'ol/interaction/Draw'
import Modify from 'ol/interaction/Modify'
import Select from 'ol/interaction/Select'
import Translate from 'ol/interaction/Translate'
import { bbox as bboxStrategy } from 'ol/loadingstrategy'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import LineString from 'ol/geom/LineString'
import GeoJSON from 'ol/format/GeoJSON'
import WKT from 'ol/format/WKT'
import { Circle, Fill, Icon, RegularShape, Stroke, Style, Text } from 'ol/style'
import { unByKey } from 'ol/Observable'
import { easeOut } from 'ol/easing'
import Overlay from 'ol/Overlay'
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj'
import { getCenter } from 'ol/extent'
import AnalysisFloatingMenu from '../components/AnalysisFloatingMenu'
import DirectionsPanel, { ACCESSIBILITY_START_ID } from '../components/DirectionsPanel'
import ConfirmModal from '../components/ConfirmModal'
import FeatureEditModal from '../components/FeatureEditModal'
import PoiSavePopup, { POI_DEFAULT_COLOR } from '../components/PoiSavePopup'
import RightSidebar from '../components/RightSidebar'
import RoutesSidebar from '../components/RoutesSidebar'
import SpatialQueryModal from '../components/SpatialQueryModal'
import LocationAnalysisModal from '../components/LocationAnalysisModal'
import RouteEditPopup from '../components/RouteEditPopup'
import StationAddPopup from '../components/StationAddPopup'
import { useSpatialQueryMapView } from '../context/SpatialQueryMapViewContext'
import { useLocationAnalysis } from '../context/LocationAnalysisContext'
import { useDrawingsPanel } from '../context/DrawingsPanelContext'
import { useKeybinds } from '../context/KeybindContext'
import { useMapBasemap } from '../context/MapBasemapContext'
import { useMapLayerVisibility } from '../context/MapLayerVisibilityContext'
import { useMapWms } from '../context/MapWmsContext'
import { useMapHeatmap } from '../context/MapHeatmapContext'
import { useMapPoiVisibility } from '../context/MapPoiVisibilityContext'
import { useMapTransportVisibility } from '../context/MapTransportVisibilityContext'
import { useUserSettings } from '../context/UserSettingsContext'
import { useAuth } from '../context/AuthContext'
import { usePoiMapBridge } from '../context/PoiMapBridgeContext'
import { canManagePoi, getMapDrawingToolbarMode } from '../utils/adminApi'
import { GEOMETRY_PERMISSION_MAP, PERMISSIONS, canAccessAnalysis } from '../utils/permissions'
import { deletePoi, fetchPois } from '../utils/poiApi'
import { createTransportStation, fetchTransportRouteById, normalizeTransportRoute } from '../utils/transportApi'
import {
  applyCoverageDualHeatmap,
  bindCoverageHeatmapHandles,
  clearCoverageLayers,
  fetchCoverageData,
} from '../utils/coverageApi'
import {
  EMPTY_SIMULATION_DATA,
  buildSimulationTelemetry,
  buildStationFractionsAlongLine,
  createPhysicsState,
  stepSimulationPhysics,
} from '../utils/simulationPhysics'
import {
  fetchOsrmRouteCoordinates,
} from '../utils/routingApi'
import { useSimulationHub } from '../hooks/useSimulationHub'
import { formatWorkingHoursSummary } from '../utils/workingHours'
import { createPoiPointStyle, resolvePoiCategoryColor } from '../utils/poiStyles'
import {
  addActivePoiId,
  clearActivePoiIds,
  removeActivePoiId,
  setActivePoiIds,
} from '../utils/activePoisSession'
import {
  createGeofenceInteractionCondition,
  isCoordinateAllowedForGeofence,
} from '../utils/regionGeofence'
import {
  analyzeTemporaryWkt,
  authJsonHeaders,
  fetchAllArchiveDrawings,
  fetchFeaturesAtBbox,
  fetchWfsFeaturesByCql,
  updateGeometryAttributes,
} from '../utils/mapApi'
import { formatEncounterSummary } from '../utils/encounterSummary'
import { getOrCreateSessionId, getSessionId } from '../utils/session'
import {
  addTemporaryAnalysis,
  clearTemporaryAnalyses,
  createTemporaryAnalysisId,
  loadTemporaryAnalysesForUser,
  removeTemporaryAnalysis,
  updateTemporaryAnalysisWkt,
} from '../utils/temporaryAnalyses'
import {
  eventMatchesKeybind,
  isEditableTarget,
} from '../utils/keybindSettings'
import {
  buildMeasurementLines,
  computeGeodesicFromGeometry,
  normalizeMeasurementGeometryType,
} from '../utils/geodesicMeasurements'
import { geoJsonToOlFeatures, cleanWktString } from '../utils/spatialQueryApi'
import 'ol/ol.css'

const ACTIVE_TOOL_CLASSES =
  'scale-110 ring-2 ring-indigo-500 ring-offset-2 ring-offset-slate-950 bg-indigo-600 font-bold'

const TURKEY_CENTER = fromLonLat([35.0, 39.0])
const DEFAULT_ZOOM = 6
// Varsayılan çizim rengi — backend entity varsayılanı ile aynı (#3388ff)
const DEFAULT_DRAWING_COLOR = '#3388ff'

/** Güzergah taslak katmanı — numaralı geçici durak noktaları */
const ROUTE_DRAFT_STATION_STYLE = new Style({
  image: new Circle({
    radius: 10,
    fill: new Fill({ color: '#ef4444' }),
    stroke: new Stroke({ color: '#ffffff', width: 2 }),
  }),
})

/** Canlı simülasyon — gömülü otobüs SVG ikonu */
const SIMULATION_BUS_ICON_SRC = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">
  <defs>
    <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.45"/>
    </filter>
  </defs>
  <g filter="url(#s)">
    <rect x="8" y="14" width="48" height="30" rx="8" fill="#f59e0b"/>
    <rect x="8" y="28" width="48" height="16" rx="4" fill="#d97706"/>
    <rect x="14" y="18" width="12" height="8" rx="2" fill="#e0f2fe"/>
    <rect x="28" y="18" width="12" height="8" rx="2" fill="#e0f2fe"/>
    <rect x="42" y="18" width="8" height="8" rx="2" fill="#e0f2fe"/>
    <circle cx="20" cy="46" r="5.5" fill="#0f172a"/>
    <circle cx="20" cy="46" r="2.5" fill="#94a3b8"/>
    <circle cx="44" cy="46" r="5.5" fill="#0f172a"/>
    <circle cx="44" cy="46" r="2.5" fill="#94a3b8"/>
    <rect x="52" y="30" width="4" height="6" rx="1" fill="#fde68a"/>
    <rect x="10" y="32" width="3" height="5" rx="1" fill="#fef3c7"/>
  </g>
</svg>
`)}`

const SIMULATION_VEHICLE_STYLE = new Style({
  image: new Icon({
    src: SIMULATION_BUS_ICON_SRC,
    scale: 0.72,
    anchor: [0.5, 0.85],
    anchorXUnits: 'fraction',
    anchorYUnits: 'fraction',
  }),
})

/** SignalR konum yayını — rAF'tan bağımsız interval */
const SIMULATION_BROADCAST_INTERVAL_MS = 1000
/** İzleyici: targetFraction'a yol üzerinde yakalama süresi */
const SIMULATION_WATCH_CATCH_UP_MS = 1000
const SIMULATION_CAMERA_ZOOM = 16
/** Canlı takip UI telemetri yenileme (ms) */
const SIMULATION_UI_UPDATE_MS = 100
const simulationWktFormat = new WKT()

const DIRECTIONS_WALK_STYLE = new Style({
  stroke: new Stroke({
    color: '#7dd3fc',
    width: 3.5,
    lineDash: [10, 12],
  }),
})

const DIRECTIONS_TRANSIT_STYLE = new Style({
  stroke: new Stroke({
    color: '#0369a1',
    width: 6,
    lineCap: 'round',
    lineJoin: 'round',
  }),
})

function createDirectionsMarkerStyle(kind, label = '') {
  const isAnalysis = kind === 'analysis'
  const isStart = kind === 'start'
  const isEnd = kind === 'end'
  return new Style({
    image: new Circle({
      radius: 14,
      fill: new Fill({
        color: isAnalysis ? '#0ea5e9' : isStart ? '#10b981' : isEnd ? '#f43f5e' : '#f59e0b',
      }),
      stroke: new Stroke({ color: '#ffffff', width: 2.5 }),
    }),
    text: new Text({
      text: label || (isAnalysis ? '●' : isStart ? 'A' : 'B'),
      fill: new Fill({ color: '#ffffff' }),
      font: 'bold 12px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    }),
  })
}

/** SignalR progress → 0–1 fraction (yüzde veya oran kabul eder). */
function normalizeSimulationFraction(progress) {
  const value = Number(progress)
  if (!Number.isFinite(value)) return null
  if (value > 1) return Math.min(1, Math.max(0, value / 100))
  return Math.min(1, Math.max(0, value))
}

/**
 * OSRM LineString'i EPSG:3857 olarak çözer (WFS katmanı veya API routeWkt).
 * @param {number|string} routeId
 * @param {import('ol/source/Vector').default|null} osrmWfsSource
 * @returns {Promise<import('ol/geom/LineString').default>}
 */
async function resolveOsrmLineString3857(routeId, osrmWfsSource) {
  const numericId = Number(routeId)
  if (osrmWfsSource) {
    const match = osrmWfsSource.getFeatures().find((feature) => {
      if (!feature.get('isOsrmRoute')) return false
      if (Number(feature.get('routeId')) === numericId) return true
      const props = feature.get('wmsProperties') || {}
      const propRouteId = parseDrawingId(
        props.transport_route_id ?? props.transportRouteId ?? props.id ?? props.Id,
      )
      return propRouteId === numericId
    })
    const geometry = match?.getGeometry?.()
    if (geometry && geometry.getType() === 'LineString') {
      return geometry.clone()
    }
  }

  const data = await fetchTransportRouteById(routeId)
  const route = normalizeTransportRoute(data)
  const routeWkt = route?.routeWkt?.trim()
  if (!routeWkt) {
    throw new Error('Bu güzergah için OSRM rotası yok. Önce "Rota Hesapla" çalıştırın.')
  }

  const geometry = simulationWktFormat.readGeometry(routeWkt)
  if (!geometry || geometry.getType() !== 'LineString') {
    throw new Error('OSRM geometrisi geçerli bir LineString değil.')
  }

  const coords = geometry.getCoordinates()
  const sample = coords?.[0]
  if (Array.isArray(sample) && Math.abs(sample[0]) <= 180 && Math.abs(sample[1]) <= 90) {
    geometry.transform('EPSG:4326', 'EPSG:3857')
  }

  return geometry
}

function createRouteDraftStationStyle(orderIndex) {
  return new Style({
    image: new Circle({
      radius: 11,
      fill: new Fill({ color: '#ef4444' }),
      stroke: new Stroke({ color: '#ffffff', width: 2 }),
    }),
    text: new Text({
      text: String(orderIndex + 1),
      fill: new Fill({ color: '#ffffff' }),
      font: 'bold 11px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    }),
  })
}

const API_SAVE_URL = 'http://localhost:5276/api/map/save'
// Kullanıcının erişim yetkisi olan coğrafi alan sınırları (hafif saydam katman + geofence kontrolü)
const API_MY_BOUNDARIES_URL = 'http://localhost:5276/api/map/my-boundaries'

// GeoServer WMS — kayıtlı geometriler artık .NET/JSON yerine doğrudan resim (tile) olarak yüklenir
const GEOSERVER_WMS_URL = 'http://localhost:8080/geoserver/transit_gis/wms'
const GEOSERVER_WMS_LAYER_POINT = 'transit_gis:point_datas'
const GEOSERVER_WMS_LAYER_LINE = 'transit_gis:line_datas'
const GEOSERVER_WMS_LAYER_POLYGON = 'transit_gis:polygon_datas'
const GEOSERVER_WMS_LAYER_POI = 'transit_gis:poi_datas'
const GEOSERVER_WMS_LAYER_TRANSPORT_STATIONS = 'transit_gis:v_transport_stations'
const GEOSERVER_WMS_LAYER_TRANSPORT_OSRM = 'transit_gis:v_transport_osrm_routes'
const GEOSERVER_WMS_LAYERS_TRANSPORT = GEOSERVER_WMS_LAYER_TRANSPORT_STATIONS
const GEOSERVER_WMS_LAYERS = `${GEOSERVER_WMS_LAYER_POINT},${GEOSERVER_WMS_LAYER_LINE},${GEOSERVER_WMS_LAYER_POLYGON}`
// Temizle butonu: çizimleri silmeden aktif oturumdan ayırır (SessionId sıfırlanır)
const API_REMOVE_FROM_SESSION_URL = 'http://localhost:5276/api/map/remove-from-session'
// Arşiv panelinden haritaya geri çağrılan çizimi aktif oturuma bağlar (F5 sonrası kaybolmaması için)
const API_ATTACH_TO_SESSION_URL = 'http://localhost:5276/api/map/attach-to-session'
const API_GET_ACTIVE_DRAWINGS_URL = 'http://localhost:5276/api/map/get-active-drawings'
const API_ANALYZE_POLYGON_URL = 'http://localhost:5276/api/map/analyze-polygon'
// Poligon popup'ındaki envanter butonları — içerideki nokta/çizgi/poligonları WKT olarak getirir
const API_GET_POINTS_INSIDE_URL = 'http://localhost:5276/api/map/get-points-inside'
const API_GET_LINES_INSIDE_URL = 'http://localhost:5276/api/map/get-lines-inside'
const API_GET_POLYGONS_INSIDE_URL = 'http://localhost:5276/api/map/get-polygons-inside'
// Öznitelik popup'ından isim/renk güncellemesi mapApi.js üzerinden yapılır
// Geçici (DB'ye kaydedilmeyen) analiz poligonu WKT sorguları
const API_GET_POINTS_BY_WKT_URL = 'http://localhost:5276/api/map/get-points-by-wkt'
const API_GET_LINES_BY_WKT_URL = 'http://localhost:5276/api/map/get-lines-by-wkt'
const API_GET_POLYGONS_BY_WKT_URL = 'http://localhost:5276/api/map/get-polygons-by-wkt'

// Nokta taşıma modunda ekran kenarına bu kadar piksel yaklaşınca harita otomatik kayar (MOBA tarzı auto-pan)
const AUTO_PAN_EDGE_THRESHOLD_PX = 30
// Üst menü çubuğu harita konteynerinin üstünde olduğu için yukarı kaydırma daha geniş alanda tetiklenir
const AUTO_PAN_TOP_THRESHOLD_PX = 80
// Auto-pan döngüsü: her 20ms'de bir görünüm merkezi güncellenir
const AUTO_PAN_INTERVAL_MS = 20
// Her auto-pan adımında kaydırılacak ekran pikseli (harita birimine resolution ile çevrilir)
const AUTO_PAN_PIXEL_STEP = 6

// WMS uzak zoom (≤15), WFS yakın zoom (≥14.5) — 14.5–15 arası overlap ile WFS loader erken tetiklenir
const WMS_MAX_ZOOM = 15
const WFS_MIN_ZOOM = 14.5
/** POI hibrit: zoom < 15 → WMS görüntü; zoom >= 15 → tıklanabilir WFS vektör */
const POI_WMS_MAX_ZOOM = 15
const POI_WFS_MIN_ZOOM = 15
const MAP_MAX_ZOOM = 24

/** Görünüm menüsündeki toggle'lara göre aktif GeoServer WMS katman adlarını döner. */
function getActiveWmsLayers(visibility) {
  const layers = []
  if (visibility.showPoints) layers.push(GEOSERVER_WMS_LAYER_POINT)
  if (visibility.showLines) layers.push(GEOSERVER_WMS_LAYER_LINE)
  if (visibility.showPolygons) layers.push(GEOSERVER_WMS_LAYER_POLYGON)
  return layers
}

/** GeoServer WMS katmanına kullanıcıya özel CQL_FILTER üretir (PostGIS snake_case). */
function buildWmsUserCqlFilter(userId, activeLayers) {
  const id = Number(userId)
  if (!Number.isFinite(id) || id <= 0) return null
  const singleFilter = `user_id=${id} AND is_deleted=false`
  const layers = activeLayers?.length
    ? activeLayers
    : GEOSERVER_WMS_LAYERS.split(',')
  if (layers.length === 0) return null
  return Array(layers.length).fill(singleFilter).join(';')
}

/** Görünüm menüsü filtrelerine göre WMS LAYERS + CQL_FILTER günceller ve resmi yeniler. */
function applyWmsGeometryLayers(source, visibility) {
  if (!source) return

  const activeLayers = getActiveWmsLayers(visibility)
  if (activeLayers.length === 0) return

  const params = {
    LAYERS: activeLayers.join(','),
    TIME: String(Date.now()),
  }
  const cqlFilter = buildWmsUserCqlFilter(localStorage.getItem('userId'), activeLayers)
  if (cqlFilter) params.CQL_FILTER = cqlFilter
  source.updateParams(params)
}

/** WMS kaynağına giriş yapmış kullanıcının filtresini uygular (tüm katmanlar — ısı haritası vb.). */
function applyWmsUserFilter(source) {
  if (!source) return
  const layers = GEOSERVER_WMS_LAYERS.split(',')
  const cqlFilter = buildWmsUserCqlFilter(localStorage.getItem('userId'), layers)
  if (!cqlFilter) return
  source.updateParams({ CQL_FILTER: cqlFilter })
}

/** WFS bbox loader'ına eklenecek feature'ları archiveKey/id ile tekilleştirir (çift ekleme önlenir). */
function filterNewWfsFeatures(source, features) {
  if (!features?.length) return []

  const existingKeys = new Set(
    source.getFeatures().map((feature) => {
      const archiveKey = feature.get('archiveKey')
      if (archiveKey) return archiveKey
      const id = feature.getId()
      return id != null ? String(id) : null
    }).filter(Boolean),
  )

  return features.filter((feature) => {
    const key = feature.get('archiveKey') || (feature.getId() != null ? String(feature.getId()) : null)
    if (!key) return true
    return !existingKeys.has(key)
  })
}

/** WFS seçiminden vektör katmanına klonlanmış hayalet çizimleri temizler (arşiv/oturum verisine dokunmaz). */
function clearPromotedDrawingFeatures(vectorSource) {
  if (!vectorSource) return
  vectorSource.getFeatures()
    .filter((feature) => feature.get('promotedFromWfs'))
    .forEach((feature) => vectorSource.removeFeature(feature))
}

const wktFormat = new WKT()

function buildPoiGeometryFromSearchResult(result) {
  const wkt = result?.wkt ?? result?.Wkt
  if (wkt) {
    try {
      return wktFormat.readGeometry(wkt, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857',
      })
    } catch (error) {
      console.error('POI arama WKT parse hatası', error)
    }
  }

  const x = Number(result?.x ?? result?.X)
  const y = Number(result?.y ?? result?.Y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null

  return wktFormat.readGeometry(`POINT(${x} ${y})`, {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  })
}

function poiDtoToFeature(poi) {
  const wkt = poi?.wkt ?? poi?.Wkt
  let geometry = null

  if (wkt) {
    try {
      geometry = wktFormat.readGeometry(wkt, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857',
      })
    } catch (error) {
      console.error('POI WKT parse hatası', error)
      return null
    }
  } else {
    geometry = buildPoiGeometryFromSearchResult(poi)
  }

  if (!geometry) return null

  try {
    const categoryName = poi.categoryName ?? poi.CategoryName ?? ''
    const categoryPath = poi.categoryPath ?? poi.CategoryPath ?? ''
    const color = resolvePoiCategoryColor(categoryName, categoryPath)
    const feature = new Feature({ geometry })
    feature.set('isPoi', true)
    feature.set('poiId', poi.id ?? poi.Id)
    feature.set('archiveKey', `Poi-${poi.id ?? poi.Id}`)
    feature.set('name', poi.name ?? poi.Name ?? '-')
    feature.set('categoryId', poi.categoryId ?? poi.CategoryId)
    feature.set('categoryPath', categoryPath || categoryName)
    feature.set('categoryName', categoryName)
    feature.set('workingHours', poi.workingHours ?? poi.WorkingHours ?? '')
    feature.set('userId', poi.userId ?? poi.UserId ?? null)
    feature.set('geometryType', 'Poi')
    feature.set('color', color)
    feature.setStyle(createPoiPointStyle(categoryName, categoryPath, poi.name ?? poi.Name ?? ''))
    return feature
  } catch (error) {
    console.error('POI feature oluşturma hatası', error)
    return null
  }
}

/**
 * isPoiVisible açıldığında WFS vektör kaynağına POI'leri yükler.
 */
async function loadPoiWfsFeatures(poiSource) {
  if (!poiSource) return

  try {
    const pois = await fetchPois()
    const list = Array.isArray(pois) ? pois : []
    const features = list.map(poiDtoToFeature).filter(Boolean)

    poiSource.clear()
    if (features.length > 0) {
      poiSource.addFeatures(features)
    }

    setActivePoiIds(list.map((poi) => poi.id ?? poi.Id).filter((id) => id != null))
  } catch (error) {
    console.error('POI WFS katmanı yüklenirken hata oluştu', error)
  }
}

/**
 * Çizim/POI geometrisini Heatmap için Point feature'a çevirir (çizgi/poligon → extent merkezi).
 */
function geometryFeatureToHeatmapPoint(feature, weight = 1) {
  const geometry = feature?.getGeometry?.()
  if (!geometry) return null

  const type = geometry.getType()
  let pointGeom = null

  if (type === 'Point') {
    pointGeom = geometry.clone()
  } else if (type === 'MultiPoint') {
    const first = geometry.getFirstCoordinate?.() ?? geometry.getCoordinates()?.[0]
    if (!first) return null
    pointGeom = new Point(first)
  } else {
    const extent = geometry.getExtent()
    if (!extent || !extent.every((v) => Number.isFinite(v))) return null
    pointGeom = new Point(getCenter(extent))
  }

  return new Feature({
    geometry: pointGeom,
    weight,
    heatmapKind: feature.get('isPoi') ? 'poi' : (feature.get('geometryType') || type),
  })
}

/**
 * Lon/lat (EPSG:4326) POI kaydını heatmap Point feature'ına çevirir.
 */
function poiRecordToHeatmapPoint(poi, weight = 1) {
  const feature = poiDtoToFeature(poi)
  if (!feature) return null
  return geometryFeatureToHeatmapPoint(feature, weight)
}

/**
 * Arşiv çizim kaydını (WKT) heatmap Point feature'ına çevirir.
 * Haritada yüklü olup olmadığına bakılmaz.
 */
function archiveDrawingToHeatmapPoint(drawing, weight = 1) {
  if (!drawing?.wkt) return null
  try {
    const geometry = wktFormat.readGeometry(drawing.wkt, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    })
    if (!geometry) return null
    const feature = new Feature({ geometry })
    feature.set('geometryType', drawing.geometryType ?? drawing.GeometryType)
    return geometryFeatureToHeatmapPoint(feature, weight)
  } catch (error) {
    console.error('Arşiv çizimi heatmap dönüşüm hatası', error)
    return null
  }
}

function isArchivePointType(geometryType) {
  return geometryType === 'Point' || geometryType === 'MultiPoint'
}

function isArchiveLineType(geometryType) {
  return geometryType === 'LineString' || geometryType === 'MultiLineString' || geometryType === 'Line'
}

function isArchivePolygonType(geometryType) {
  return geometryType === 'Polygon' || geometryType === 'MultiPolygon'
}

const geoJsonFormat = new GeoJSON()

/** GeoServer GetFeatureInfo yanıtındaki feature id'sinden geometri türünü çıkarır */
function inferGeometryTypeFromWmsFeatureId(featureId, geometryType) {
  const id = String(featureId ?? '').toLowerCase()
  if (id.includes('point_datas')) return 'Point'
  if (id.includes('line_datas')) return 'LineString'
  if (id.includes('polygon_datas')) return 'Polygon'
  if (id.includes('v_transport_stations') || id.includes('transport_station')) return 'Point'
  if (id.includes('v_transport_osrm_routes') || id.includes('transport_osrm')) return 'LineString'
  if (id.includes('v_transport_stations') || id.includes('transport_station')) return 'Point'

  if (geometryType === 'Point' || geometryType === 'MultiPoint') return 'Point'
  if (geometryType === 'LineString' || geometryType === 'MultiLineString') return 'LineString'
  return 'Polygon'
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

/** GeoServer WFS proxy yanıtındaki GeoJSON'u OpenLayers Feature listesine çevirir */
function serverGeoJsonToFeatures(geoJson) {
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
    const geometryType = props.geometry_type
      ?? props.geometryType
      ?? inferGeometryTypeFromWmsFeatureId(rawId, olGeomType)
    const name = props.name ?? props.Name ?? props.NAME ?? '-'
    const color = props.color ?? props.Color ?? props.COLOR ?? DEFAULT_DRAWING_COLOR

    feature.setId(rawId ?? id ?? null)
    feature.set('drawingId', id)
    feature.set('geometryType', geometryType)
    feature.set('name', name)
    feature.set('color', color)
    feature.set('geometry_type', geometryType)
    feature.set('wmsProperties', props)
    if (id) {
      feature.set('archiveKey', `${geometryType}-${id}`)
      if (geometryType === 'Polygon') {
        feature.set('polygonId', id)
      }
    }
    feature.set('fromWms', true)
    return feature
  }).filter((feature) => Boolean(feature.get('drawingId')))
}

/** Ulaşım WFS GeoJSON → OpenLayers Feature (pop-up için) */
function transportGeoJsonToFeatures(geoJson, kind) {
  if (!geoJson?.features?.length) return []

  const olFeatures = geoJsonFormat.readFeatures(geoJson, {
    dataProjection: 'EPSG:3857',
    featureProjection: 'EPSG:3857',
  })

  return olFeatures.map((feature, index) => {
    const raw = geoJson.features[index]
    const props = raw?.properties ?? {}
    const rawId = raw?.id
      ?? props.id
      ?? props.Id
      ?? props.fid
    const id = parseDrawingId(rawId)
    const name = props.name ?? props.Name ?? props.NAME ?? '-'
    const color = props.color ?? props.Color ?? props.COLOR ?? '#3498db'

    if (kind === 'route') {
      feature.setId(rawId ?? `transport-route-${id}`)
      feature.set('archiveKey', `transport-route-${id}`)
      feature.set('isTransportRoute', true)
      feature.set('routeId', id)
      feature.set('geometryType', 'LineString')
      feature.set('name', name)
      feature.set('color', color)
      feature.set('Color', color)
    } else {
      feature.setId(rawId ?? `transport-station-${id}`)
      feature.set('archiveKey', `transport-station-${id}`)
      feature.set('isTransportStation', true)
      feature.set('stationId', id)
      feature.set('routeId', parseDrawingId(props.transport_route_id ?? props.transportRouteId ?? props.TransportRouteId))
      feature.set('geometryType', 'Point')
      feature.set('name', name)
      feature.set('color', color)
      feature.set('Color', color)
    }

    feature.set('fromTransportWfs', true)
    feature.set('wmsProperties', props)
    return feature
  }).filter((feature) => {
    if (kind === 'route') return Boolean(feature.get('routeId'))
    return Boolean(feature.get('stationId'))
  })
}

/** Çakışma menüsü için feature listesini tekilleştirir */
function dedupeEligibleFeatures(features) {
  const uniqueFeatures = []
  const seenIds = new Set()

  features.forEach((feature) => {
    if (feature.get('isTransportRoute')) {
      const key = `transport-route-${feature.get('routeId')}`
      if (seenIds.has(key)) return
      seenIds.add(key)
      uniqueFeatures.push(feature)
      return
    }
    if (feature.get('isTransportStation')) {
      const key = `transport-station-${feature.get('stationId')}`
      if (seenIds.has(key)) return
      seenIds.add(key)
      uniqueFeatures.push(feature)
      return
    }
    if (feature.get('isOsrmRoute')) {
      const key = `osrm-route-${feature.get('routeId')}`
      if (seenIds.has(key)) return
      seenIds.add(key)
      uniqueFeatures.push(feature)
      return
    }

    const key = feature.get('isTemporary')
      ? `temp-${feature.get('analysisLocalId') || feature.ol_uid}`
      : feature.get('archiveKey') || `${feature.get('geometryType')}-${feature.get('drawingId')}-${feature.ol_uid}`
    if (seenIds.has(key)) return
    seenIds.add(key)
    uniqueFeatures.push(feature)
  })

  return uniqueFeatures
}

/** Görünürlük ve drawingId kurallarına göre tıklanabilir feature'ları filtreler */
function filterEligibleClickFeatures(features, layerVisibility) {
  return features.filter((feature) => {
    if (feature.get('isPoi')) return true
    if (feature.get('isTransportRoute') || feature.get('isTransportStation') || feature.get('isOsrmRoute')) return true

    const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
    if (!isGeometryTypeVisible(geometryType, layerVisibility)) return false

    if (feature.get('isTemporary')) {
      return !!feature.get('analysisWkt')
    }

    const drawingId = feature.get('drawingId') || feature.get('polygonId')
    return !!drawingId
  })
}

// Hex renk kodunu yarı şeffaf rgba'ya çevirir (poligon dolgusu için)
function hexToRgba(hex, alpha = 0.35) {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!match) return `rgba(51, 136, 255, ${alpha})`
  const r = parseInt(match[1], 16)
  const g = parseInt(match[2], 16)
  const b = parseInt(match[3], 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

// Gizlenen geometri türleri için boş stil — haritada çizilmez ama feature kaynakta kalır
const EMPTY_STYLE = new Style({})

/**
 * Görünüm menüsündeki katman anahtarlarına göre geometri tipinin görünür olup olmadığını döner.
 * Point / LineString / Polygon OpenLayers tip adlarıyla eşleştirilir.
 */
function isGeometryTypeVisible(geometryType, visibility) {
  if (geometryType === 'Point' || geometryType === 'MultiPoint') return visibility.showPoints
  if (geometryType === 'LineString' || geometryType === 'MultiLineString' || geometryType === 'Line') {
    return visibility.showLines
  }
  if (geometryType === 'Polygon' || geometryType === 'MultiPolygon') return visibility.showPolygons
  return true
}

/**
 * Ulaşım WFS stil fonksiyonu — güzergah çizgisi / durak noktası.
 * Renk: feature Color|color (SQL join); durakta beyaz çerçeveli Circle.
 */
function getTransportWfsLayerStyle(feature) {
  const props = feature.get('wmsProperties') || {}
  const color = feature.get('Color')
    || feature.get('color')
    || props.Color
    || props.color
    || props.COLOR
    || '#3498db'
  const geomType = feature.getGeometry()?.getType()
  const isStation = feature.get('isTransportStation')
    || geomType === 'Point'
    || geomType === 'MultiPoint'

  if (isStation) {
    return new Style({
      image: new Circle({
        radius: 6,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
    })
  }

  return new Style({
    stroke: new Stroke({ color, width: 3.5 }),
  })
}

/** OSRM çizgisi üzerinde yön okları — segment ortalarına RegularShape üçgen. */
function appendOsrmDirectionArrowStyles(styles, coordinates, color, resolution) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return

  const spacing = Math.max(48, (resolution || 1) * 56)
  let distSinceLast = spacing

  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const start = coordinates[i]
    const end = coordinates[i + 1]
    const dx = end[0] - start[0]
    const dy = end[1] - start[1]
    const segLen = Math.sqrt(dx * dx + dy * dy)
    if (segLen < 1e-3) continue

    distSinceLast += segLen
    if (distSinceLast < spacing) continue
    distSinceLast = 0

    const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
    // atan2: doğudan CCW; OL RegularShape 0 = kuzey, saat yönü pozitif → PI/2 ofseti
    const rotation = Math.PI / 2 - Math.atan2(dy, dx)
    styles.push(
      new Style({
        geometry: new Point(mid),
        image: new RegularShape({
          fill: new Fill({ color }),
          stroke: new Stroke({ color: '#ffffff', width: 1.25 }),
          points: 3,
          radius: 7,
          rotation,
          rotateWithView: true,
        }),
      }),
    )
  }
}

/**
 * OSRM WFS stil — Color/color çizgi (5px) + yön okları.
 * Style fonksiyonu (feature, resolution) ile çağrılır.
 */
function getOsrmRouteWfsLayerStyle(feature, resolution) {
  const props = feature.get('wmsProperties') || {}
  const color = feature.get('Color')
    || feature.get('color')
    || props.Color
    || props.color
    || props.COLOR
    || '#3498db'

  const styles = [
    new Style({
      stroke: new Stroke({ color, width: 5 }),
    }),
  ]

  const geometry = feature.getGeometry()
  if (!geometry) return styles

  const geomType = geometry.getType()
  if (geomType === 'LineString') {
    appendOsrmDirectionArrowStyles(styles, geometry.getCoordinates(), color, resolution)
  } else if (geomType === 'MultiLineString') {
    geometry.getCoordinates().forEach((lineCoords) => {
      appendOsrmDirectionArrowStyles(styles, lineCoords, color, resolution)
    })
  }

  return styles
}

/** OSRM WFS GeoJSON → OpenLayers Feature */
function osrmGeoJsonToFeatures(geoJson) {
  if (!geoJson?.features?.length) return []

  const olFeatures = geoJsonFormat.readFeatures(geoJson, {
    dataProjection: 'EPSG:3857',
    featureProjection: 'EPSG:3857',
  })

  return olFeatures.map((feature, index) => {
    const raw = geoJson.features[index]
    const props = raw?.properties ?? {}
    const rawId = raw?.id
      ?? props.id
      ?? props.Id
      ?? props.fid
    const id = parseDrawingId(rawId)
    const name = props.name ?? props.Name ?? props.NAME ?? '-'
    const color = props.color ?? props.Color ?? props.COLOR ?? '#3498db'

    feature.setId(rawId ?? `osrm-route-${id ?? index}`)
    feature.set('archiveKey', `osrm-route-${id ?? index}`)
    feature.set('isOsrmRoute', true)
    feature.set('routeId', id)
    feature.set('geometryType', 'LineString')
    feature.set('name', name)
    feature.set('color', color)
    feature.set('Color', color)
    feature.set('fromOsrmWfs', true)
    feature.set('wmsProperties', props)
    return feature
  })
}

/** WFS katman stil fonksiyonu — görünüm menüsü filtrelerine göre anında gizler/gösterir. */
function getWfsVectorLayerStyle(feature, visibility) {
  const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
  if (!isGeometryTypeVisible(geometryType, visibility)) {
    return null
  }
  return getFeatureStyle(feature)
}

/** Küme (cluster) stili — birden fazla noktada sayı gösterir, tekil noktada normal stil. */
function getWfsClusterStyle(clusterFeature, visibility) {
  if (!visibility.showPoints) return null

  const children = clusterFeature.get('features')
  const size = Array.isArray(children) ? children.length : 0

  if (size > 1) {
    return new Style({
      image: new Circle({
        radius: Math.min(22, 14 + Math.log2(size) * 3),
        fill: new Fill({ color: '#000000' }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
      text: new Text({
        text: String(size),
        fill: new Fill({ color: '#ffffff' }),
        font: 'bold 12px sans-serif',
      }),
    })
  }

  if (size === 1) {
    return getWfsVectorLayerStyle(children[0], visibility)
  }

  return null
}

function isClusterFeature(feature) {
  return Array.isArray(feature?.get('features'))
}

/** Küme tıklamalarını çözer: tekil nokta açılır, çoklu küme atlanır */
function resolveClickFeatures(features) {
  const resolved = []

  features.forEach((feature) => {
    const children = feature.get('features')
    if (Array.isArray(children)) {
      if (children.length === 1) {
        resolved.push(children[0])
      } else if (children.length > 1) {
        console.debug('Kümeye tıklandı:', children.length, 'nokta')
      }
      return
    }
    resolved.push(feature)
  })

  return resolved
}

function normalizePopupGeometryType(geometryType) {
  return normalizeMeasurementGeometryType(geometryType) || String(geometryType ?? '')
}

/** Küme feature'ını popup/ölçüm için tekil geometriye indirger */
function resolvePopupFeature(feature) {
  if (!feature) return null
  if (!isClusterFeature(feature)) return feature

  const children = feature.get('features') ?? []
  if (children.length === 1) return children[0]
  return null
}

function buildAttributeDetailFromDrawing(drawing) {
  return {
    id: drawing.id,
    name: drawing.name || '-',
    color: drawing.color || DEFAULT_DRAWING_COLOR,
    geometryType: normalizePopupGeometryType(drawing.geometryType),
    encounteredPointCount: 0,
    encounteredLineCount: 0,
    encounteredPolygonCount: 0,
    encounteredPoiCount: 0,
  }
}

function mapActiveDrawingItem(item) {
  return {
    id: item.id ?? item.Id,
    geometryType: item.geometryType ?? item.GeometryType,
    wkt: item.wkt ?? item.Wkt,
    color: item.color ?? item.Color,
    name: item.name ?? item.Name,
  }
}

async function fetchActiveSessionDrawings() {
  const userId = localStorage.getItem('userId')
  const sessionId = getOrCreateSessionId()
  if (!userId || !sessionId) return []

  try {
    const response = await fetch(
      `${API_GET_ACTIVE_DRAWINGS_URL}/${userId}/${encodeURIComponent(sessionId)}`,
      { headers: authJsonHeaders() },
    )
    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    const points = (data.points ?? data.Points ?? []).map(mapActiveDrawingItem)
    const lines = (data.lines ?? data.Lines ?? []).map(mapActiveDrawingItem)
    const polygons = (data.polygons ?? data.Polygons ?? []).map(mapActiveDrawingItem)

    return [...points, ...lines, ...polygons].filter((drawing) => drawing.wkt && drawing.id)
  } catch (error) {
    console.error('Aktif oturum çizimleri yüklenemedi:', error)
    return []
  }
}

/** F5 sonrası oturuma bağlı çizimleri vektör katmanına geri yükler */
async function loadActiveSessionDrawingsOnMap(vectorSource) {
  if (!vectorSource) return

  const drawings = await fetchActiveSessionDrawings()
  addInventoryDrawingsToMap(vectorSource, drawings)
}

function redistributeWfsPointFeatures(vectorSource, pointSource, useClustering) {
  if (!vectorSource || !pointSource) return

  const pointsOnVector = vectorSource.getFeatures().filter((feature) => {
    const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
    return isPointGeometryType(geometryType)
  })
  const pointsOnCluster = pointSource.getFeatures()

  if (useClustering) {
    pointsOnVector.forEach((feature) => {
      vectorSource.removeFeature(feature)
      pointSource.addFeature(feature)
    })
  } else {
    pointsOnCluster.forEach((feature) => {
      pointSource.removeFeature(feature)
      vectorSource.addFeature(feature)
    })
  }
}

function isPointGeometryType(geometryType) {
  return geometryType === 'Point' || geometryType === 'MultiPoint'
}

function distributeWfsFeatures(vectorSource, pointSource, features, useClustering) {
  const linePolyFeatures = []
  const pointFeatures = []

  features.forEach((feature) => {
    const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
    if (isPointGeometryType(geometryType)) {
      pointFeatures.push(feature)
    } else {
      linePolyFeatures.push(feature)
    }
  })

  if (linePolyFeatures.length > 0) {
    const novel = filterNewWfsFeatures(vectorSource, linePolyFeatures)
    if (novel.length > 0) vectorSource.addFeatures(novel)
  }

  if (pointFeatures.length > 0) {
    const pointTarget = useClustering ? pointSource : vectorSource
    const novelPoints = filterNewWfsFeatures(pointTarget, pointFeatures)
    if (novelPoints.length > 0) pointTarget.addFeatures(novelPoints)
  }
}

/**
 * Tarayıcı ekran koordinatlarını (clientX/clientY) fixed menü konumuna çevirir.
 * Menü document.body üzerinde olduğu için viewport sınırları kullanılır.
 */
function clampOverlapMenuPosition(screenX, screenY, viewportWidth, viewportHeight, menuWidth = 256, menuHeight = 220) {
  const padding = 8
  const offset = 6
  let x = screenX + offset
  let y = screenY + offset

  if (x + menuWidth > viewportWidth - padding) {
    x = viewportWidth - menuWidth - padding
  }
  if (y + menuHeight > viewportHeight - padding) {
    y = viewportHeight - menuHeight - padding
  }
  if (x < padding) x = padding
  if (y < padding) y = padding

  return { x, y }
}

/**
 * Çakışma seçim menüsündeki ufak kartlarda gösterilecek geometri ikonu.
 */
function OverlapGeometryIcon({ geometryType }) {
  return (
    <div
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-slate-300"
      aria-hidden="true"
    >
      {geometryType === 'Point' && (
        <span className="h-2 w-2 rounded-full bg-current" />
      )}
      {(geometryType === 'LineString' || geometryType === 'Line') && (
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
          <line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}
      {geometryType === 'Polygon' && (
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3L20 9V17L12 21L4 17V9L12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            fill="rgba(148,163,184,0.15)"
          />
        </svg>
      )}
    </div>
  )
}

// Geometri tipine göre OpenLayers stil nesnesi üretir; renk anlık güncellemelerde kullanılır
function createFeatureStyle(color, geometryType) {
  const stroke = new Stroke({ color, width: 2.5 })
  const polygonFill = new Fill({ color: hexToRgba(color) })

  if (geometryType === 'Point') {
    return new Style({
      image: new Circle({
        radius: 7,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
    })
  }

  if (geometryType === 'LineString') {
    return new Style({ stroke })
  }

  // Poligon: kenar opak, iç dolgu yarı şeffaf
  return new Style({ stroke, fill: polygonFill })
}

// VectorLayer'ın style fonksiyonu — kayıtlı veya yeni çizimlerin rengini feature özelliğinden okur
function getFeatureStyle(feature) {
  const color = feature.get('color') || DEFAULT_DRAWING_COLOR
  const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
  return createFeatureStyle(color, geometryType)
}

// Geçici envanter analiz poligonu — kesik çizgili kenar; veritabanına kaydedilmez
function createTemporaryAnalysisStyle(color) {
  const strokeColor = color || DEFAULT_DRAWING_COLOR
  return new Style({
    stroke: new Stroke({ color: strokeColor, width: 2.5, lineDash: [10, 8] }),
    fill: new Fill({ color: hexToRgba(strokeColor, 0.22) }),
  })
}

/**
 * Ctrl+C kopyalama önizlemesi — yarı saydam, kesik çizgili; fare ucunda gezdirilir.
 */
function createCopyPreviewStyle(color, geometryType) {
  const strokeColor = color || DEFAULT_DRAWING_COLOR
  const stroke = new Stroke({ color: strokeColor, width: 2.5, lineDash: [8, 6] })

  if (geometryType === 'Point') {
    return new Style({
      image: new Circle({
        radius: 7,
        fill: new Fill({ color: hexToRgba(strokeColor, 0.55) }),
        stroke: new Stroke({ color: '#ffffff', width: 2 }),
      }),
    })
  }

  if (geometryType === 'LineString') {
    return new Style({ stroke })
  }

  return new Style({
    stroke,
    fill: new Fill({ color: hexToRgba(strokeColor, 0.25) }),
  })
}

/**
 * Geometrinin sınırlayıcı kutu merkezini hedef harita koordinatına taşır (translate).
 * Her pointermove'da taban klon üzerinden yeniden hesaplanır — kayma birikmez.
 */
function moveGeometryCenterTo(geometry, targetCoordinate) {
  const extent = geometry.getExtent()
  const center = getCenter(extent)
  geometry.translate(
    targetCoordinate[0] - center[0],
    targetCoordinate[1] - center[1],
  )
}

// Konum değiştirme modunda geometri tipine göre parlak vurgu (highlight) stili uygulanır
function createMoveModeHighlightStyle(color, geometryType) {
  const baseColor = color || DEFAULT_DRAWING_COLOR
  const neonGlow = new Stroke({ color: 'rgba(0, 255, 200, 0.95)', width: 4 })
  const outerGlow = new Stroke({ color: 'rgba(0, 255, 255, 0.45)', width: 2 })

  if (geometryType === 'Point') {
    return [
      new Style({
        image: new Circle({
          radius: 7,
          fill: new Fill({ color: baseColor }),
          stroke: new Stroke({ color: '#ffffff', width: 2 }),
        }),
      }),
      new Style({
        image: new Circle({ radius: 16, stroke: neonGlow }),
      }),
      new Style({
        image: new Circle({ radius: 22, stroke: outerGlow }),
      }),
    ]
  }

  if (geometryType === 'LineString') {
    return [
      new Style({ stroke: new Stroke({ color: baseColor, width: 3.5 }) }),
      new Style({ stroke: new Stroke({ color: 'rgba(0, 255, 200, 0.95)', width: 7 }) }),
      new Style({ stroke: new Stroke({ color: 'rgba(0, 255, 255, 0.45)', width: 10 }) }),
    ]
  }

  // Poligon — dolgu + neon kenar halkaları
  return [
    new Style({
      stroke: new Stroke({ color: baseColor, width: 2.5 }),
      fill: new Fill({ color: hexToRgba(baseColor, 0.35) }),
    }),
    new Style({ stroke: new Stroke({ color: 'rgba(0, 255, 200, 0.95)', width: 5 }) }),
    new Style({ stroke: new Stroke({ color: 'rgba(0, 255, 255, 0.45)', width: 8 }) }),
  ]
}

function getArchiveKey(drawing) {
  return `${drawing.geometryType}-${drawing.id}`
}

function findFeatureOnMap(vectorSource, drawing) {
  if (!vectorSource || !drawing) return null

  if (drawing.isPoi || drawing.geometryType === 'Poi') {
    const byPoiId = vectorSource.getFeatures().find(
      (feature) => feature.get('poiId') === drawing.id || feature.get('archiveKey') === `Poi-${drawing.id}`,
    )
    if (byPoiId) return byPoiId
  }

  const archiveKey = getArchiveKey(drawing)
  const byKey = vectorSource.getFeatures().find((feature) => feature.get('archiveKey') === archiveKey)
  if (byKey) return byKey

  const targetWkt = drawing.wkt?.trim()
  if (!targetWkt) return null

  return vectorSource.getFeatures().find((feature) => {
    const geometry = feature.getGeometry()?.clone()
    if (!geometry) return false
    geometry.transform('EPSG:3857', 'EPSG:4326')
    return wktFormat.writeGeometry(geometry) === targetWkt
  }) ?? null
}

function createFeatureFromDrawing(drawing) {
  const geometry = wktFormat.readGeometry(drawing.wkt)
  geometry.transform('EPSG:4326', 'EPSG:3857')
  const feature = new Feature({ geometry })
  // Veritabanından gelen hex renk kodu; yoksa varsayılan mavi kullanılır
  const color = drawing.color || DEFAULT_DRAWING_COLOR
  feature.set('archiveKey', getArchiveKey(drawing))
  feature.set('drawingId', drawing.id)
  feature.set('geometryType', drawing.geometryType)
  feature.set('color', color)
  feature.set('name', drawing.name)
  if (drawing.geometryType === 'Polygon') {
    feature.set('polygonId', drawing.id)
  }
  // OpenLayers Style/Stroke/Fill/Circle ile DB rengini feature'a enjekte et
  feature.setStyle(createFeatureStyle(color, drawing.geometryType))
  return feature
}

/**
 * localStorage'daki geçici analiz kaydından harita feature'ı üretir.
 * isTemporary + analysisLocalId ile envanter çizimlerinden ayrılır.
 */
function createTemporaryAnalysisFeature(analysis) {
  const geometry = wktFormat.readGeometry(analysis.wkt)
  geometry.transform('EPSG:4326', 'EPSG:3857')
  const feature = new Feature({ geometry })
  feature.set('geometryType', 'Polygon')
  feature.set('isTemporary', true)
  feature.set('analysisWkt', analysis.wkt)
  feature.set('analysisLocalId', analysis.id)
  feature.set('name', analysis.name || '-')
  feature.set('color', analysis.color || DEFAULT_DRAWING_COLOR)
  feature.setStyle(createTemporaryAnalysisStyle(analysis.color || DEFAULT_DRAWING_COLOR))
  return feature
}

/** Sayfa yüklendiğinde localStorage'daki analiz poligonlarını haritaya geri yükler */
function loadTemporaryAnalysesOnMap(vectorSource) {
  const userId = localStorage.getItem('userId')
  if (!vectorSource || !userId) return

  loadTemporaryAnalysesForUser(userId).forEach((analysis) => {
    if (!analysis?.wkt) return
    const feature = createTemporaryAnalysisFeature(analysis)
    vectorSource.addFeature(feature)
  })
}

// Poligon içi / analiz WKT envanter butonlarından gelen çizimleri haritaya ekler
function addInventoryDrawingsToMap(vectorSource, drawings, loadedByAnalysisLocalId = null) {
  if (!vectorSource || !drawings?.length) return 0

  const featuresToAdd = []

  drawings.forEach((drawing) => {
    // archiveKey ile mükerrer ekleme engellenir (haritada zaten varsa atla)
    if (findFeatureOnMap(vectorSource, drawing)) return

    const feature = createFeatureFromDrawing(drawing)
    // Analiz popup'ından çağrılan envanterler taşıma sonrası temizlenebilsin diye etiketlenir
    if (loadedByAnalysisLocalId) {
      feature.set('loadedByAnalysisLocalId', loadedByAnalysisLocalId)
    }
    featuresToAdd.push(feature)
  })

  if (featuresToAdd.length > 0) {
    vectorSource.addFeatures(featuresToAdd)
  }

  return featuresToAdd.length
}

/**
 * Belirli bir analiz poligonu üzerinden haritaya çağrılmış envanter feature'larını siler.
 * Analiz poligonu taşındığında eski konumdaki kesişim sonuçları haritada kalmasın diye kullanılır.
 */
function clearAnalysisLoadedInventory(vectorSource, analysisLocalId) {
  if (!vectorSource || !analysisLocalId) return

  vectorSource.getFeatures()
    .filter((feature) => feature.get('loadedByAnalysisLocalId') === analysisLocalId)
    .forEach((feature) => vectorSource.removeFeature(feature))
}

function zoomToGeometry(map, geometry) {
  const view = map.getView()
  const type = geometry.getType()

  if (type === 'Point') {
    view.animate({
      center: geometry.getCoordinates(),
      zoom: Math.max(view.getZoom() ?? DEFAULT_ZOOM, 14),
      duration: 800,
      easing: easeOut,
    })
    return
  }

  view.fit(geometry.getExtent(), {
    padding: [80, 80, 80, 80],
    duration: 800,
    easing: easeOut,
    maxZoom: 16,
  })
}

/**
 * Kullanıcının erişim yetkisi olan coğrafi alan sınırlarını backend'den çekip
 * izole boundary katmanına ekler. WKT (EPSG:4326) → harita projeksiyonu (EPSG:3857).
 * Bu sınırlar kalıcıdır; "Temizle" işleminden etkilenmez.
 */
async function loadUserBoundaries(boundarySource) {
  const userId = localStorage.getItem('userId')
  if (!userId) return

  try {
    const response = await fetch(`${API_MY_BOUNDARIES_URL}/${userId}`, {
      headers: authJsonHeaders(),
    })
    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const boundaries = await response.json()
    if (!Array.isArray(boundaries)) return

    const features = boundaries
      .filter((boundary) => boundary?.wkt)
      .map((boundary) => {
        const geometry = wktFormat.readGeometry(boundary.wkt, {
          dataProjection: 'EPSG:4326',
          featureProjection: 'EPSG:3857',
        })
        const feature = new Feature({ geometry })
        feature.set('isBoundary', true)
        feature.set('boundaryName', boundary.name)
        feature.set('systemName', boundary.systemName)
        return feature
      })

    boundarySource.addFeatures(features)
    console.log(`${features.length} yetki sınırı haritaya yüklendi.`)
  } catch (error) {
    console.error('Kullanıcı alan sınırları yüklenemedi:', error)
  }
}

// Temizle / çıkış işlemi: ekrandaki çizimleri aktif oturumdan koparır (arşivde kalır, F5'te geri gelmez)
// createSessionIfMissing: Temizle butonunda oturum yoksa oluştur; çıkışta false kalmalı (yeni UUID üretilmesin)
async function removeDrawingsFromSession({ createSessionIfMissing = false } = {}) {
  const userId = localStorage.getItem('userId')
  const sessionId = createSessionIfMissing ? getOrCreateSessionId() : getSessionId()

  if (!userId || !sessionId) {
    console.warn('Oturumdan ayırma atlandı: kullanıcı veya oturum kimliği bulunamadı.')
    return false
  }

  try {
    const response = await fetch(API_REMOVE_FROM_SESSION_URL, {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({
        userId: Number(userId),
        sessionId,
      }),
    })

    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    console.log(`Oturumdan ${data.detachedCount ?? 0} çizim ayrıldı.`)
    return true
  } catch (error) {
    console.error('Oturumdan ayırma sırasında hata oluştu', error)
    return false
  }
}

// Arşiv panelinden seçilen çizimi mevcut oturuma bağlar — DB'deki SessionId güncellenir
async function attachDrawingToSession(drawing) {
  const userId = localStorage.getItem('userId')
  const sessionId = getOrCreateSessionId()

  if (!userId || !drawing?.id || !drawing?.geometryType) {
    console.error('Oturuma bağlama için gerekli bilgiler eksik.')
    return false
  }

  try {
    const response = await fetch(API_ATTACH_TO_SESSION_URL, {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({
        userId: Number(userId),
        drawingId: drawing.id,
        sessionId,
        geometryType: drawing.geometryType,
      }),
    })

    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    console.log(`Çizim oturuma bağlandı (Id: ${data.drawingId ?? drawing.id}).`)
    return true
  } catch (error) {
    console.error('Çizim oturuma bağlanırken hata oluştu', error)
    return false
  }
}

// Mevcut çizimin isim/renk güncellemesi → utils/mapApi.js (updateGeometryAttributes)

// Çizimi backend'e kaydeder; başarılı yanıt verisini (analiz sayıları dahil) döndürür
async function saveGeometry(wktString, geometryType, name, color) {
  const userId = localStorage.getItem('userId')
  const sessionId = getOrCreateSessionId()

  if (!userId) {
    console.error('Kullanıcı Id bulunamadı. Lütfen tekrar giriş yapın.')
    return { success: false, data: null }
  }

  try {
    const response = await fetch(API_SAVE_URL, {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({
        wkt: wktString,
        type: geometryType,
        userId: Number(userId),
        sessionId,
        name: name?.trim() || '-',
        color: color || DEFAULT_DRAWING_COLOR,
      }),
    })

    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    console.log('Geometri başarıyla kaydedildi:', data)
    return { success: true, data }
  } catch (error) {
    console.error("API'ye gönderilirken hata oluştu", error)
    return { success: false, data: null }
  }
}

// Kayıtlı poligon için backend'de anlık mekansal analiz (spatial join) sorgusu
async function fetchPolygonAnalysis(polygonId) {
  const userId = localStorage.getItem('userId')
  if (!userId) return null

  try {
    const response = await fetch(`${API_ANALYZE_POLYGON_URL}/${polygonId}`, {
      headers: authJsonHeaders(),
    })
    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }
    return await response.json()
  } catch (error) {
    console.error('Poligon analizi alınırken hata oluştu', error)
    return null
  }
}

// Geçici WKT analizi → utils/mapApi.js (analyzeTemporaryWkt)

// Geçici analiz bölgesi WKT'si ile kesişen envanteri getirir.
// sessionId gönderilir → backend oturuma bağlar; F5 sonrası get-active-drawings ile haritada kalır.
async function fetchInventoryByWkt(wktString, inventoryType) {
  const userId = localStorage.getItem('userId')
  const sessionId = getOrCreateSessionId()
  if (!userId || !wktString) return []

  const endpointByType = {
    points: API_GET_POINTS_BY_WKT_URL,
    lines: API_GET_LINES_BY_WKT_URL,
    polygons: API_GET_POLYGONS_BY_WKT_URL,
  }
  const url = endpointByType[inventoryType]
  if (!url) return []

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: authJsonHeaders(),
      body: JSON.stringify({
        wktString,
        sessionId,
      }),
    })
    if (!response.ok) throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    const data = await response.json()
    return data.drawings ?? []
  } catch (error) {
    console.error('WKT envanter sorgusu sırasında hata oluştu', error)
    return []
  }
}

// Poligon popup'ındaki envanter butonları için iç geometrileri getirir (points | lines | polygons)
async function fetchInventoryInsidePolygon(polygonId, inventoryType) {
  const userId = localStorage.getItem('userId')
  const sessionId = getOrCreateSessionId()
  if (!userId || !polygonId) return []

  const endpointByType = {
    points: API_GET_POINTS_INSIDE_URL,
    lines: API_GET_LINES_INSIDE_URL,
    polygons: API_GET_POLYGONS_INSIDE_URL,
  }

  const baseUrl = endpointByType[inventoryType]
  if (!baseUrl) return []

  try {
    // sessionId gönderilir — backend envanteri aktif oturuma bağlar (F5 sonrası haritada kalır)
    const response = await fetch(
      `${baseUrl}/${polygonId}?sessionId=${encodeURIComponent(sessionId)}`,
      { headers: authJsonHeaders() },
    )
    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    return data.drawings ?? []
  } catch (error) {
    console.error('Poligon içi envanter getirilirken hata oluştu', error)
    return []
  }
}

const MAIN_FAB_SIZE = 56
const CHILD_FAB_SIZE = 48
const MAIN_CENTER = MAIN_FAB_SIZE / 2
const CHILD_HALF = CHILD_FAB_SIZE / 2

const ARC_RADIUS = 80
const BUTTON_GAP = 12

/** Ana FAB'ın sağında yatay sıra — index 0 soldan başlar */
function getRowPosition(index) {
  const left = MAIN_FAB_SIZE + BUTTON_GAP + index * (CHILD_FAB_SIZE + BUTTON_GAP)
  const bottom = (MAIN_FAB_SIZE - CHILD_FAB_SIZE) / 2
  const centerX = left + CHILD_HALF
  const centerY = bottom + CHILD_HALF

  return {
    left,
    bottom,
    closedX: MAIN_CENTER - centerX,
    closedY: MAIN_CENTER - centerY,
  }
}

function getArcPosition(angleDeg, radius = ARC_RADIUS) {
  const rad = (angleDeg * Math.PI) / 180
  const offsetX = radius * Math.sin(rad)
  const offsetY = radius * Math.cos(rad)

  return {
    left: MAIN_CENTER + offsetX - CHILD_HALF,
    bottom: MAIN_CENTER + offsetY - CHILD_HALF,
    closedX: -offsetX,
    closedY: -offsetY,
  }
}

function getClearPosition(polygonPosition) {
  const left = polygonPosition.left + CHILD_FAB_SIZE + BUTTON_GAP
  const bottom = polygonPosition.bottom
  const clearCenterX = left + CHILD_HALF
  const clearCenterY = bottom + CHILD_HALF

  return {
    left,
    bottom,
    closedX: MAIN_CENTER - clearCenterX,
    closedY: MAIN_CENTER - clearCenterY,
  }
}

const ARC_FAB_ITEMS = [
  { angle: 0, label: 'Nokta Çiz', type: 'Point', delay: 0 },
  { angle: 45, label: 'Çizgi Çiz', type: 'LineString', delay: 50 },
  { angle: 90, label: 'Poligon Çiz', type: 'Polygon', delay: 100 },
]


function FabAction({ label, onClick, open, position, variant = 'default', delay = 0, disabled = false, isActive = false, children }) {
  const isDanger = variant === 'danger'
  const { left, bottom, closedX, closedY } = position

  // isActive: MOBA tarzı anlık araç vurgusu — Q→W geçişinde parlama kayar
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-label={label}
      aria-disabled={disabled}
      style={{
        left: `${left}px`,
        bottom: `${bottom}px`,
        transitionDelay: open ? `${delay}ms` : '0ms',
        transform: open
          ? 'translate(0, 0) scale(1)'
          : `translate(${closedX}px, ${closedY}px) scale(0.7)`,
        opacity: open ? (disabled ? 0.35 : 1) : 0,
        pointerEvents: open && !disabled ? 'auto' : 'none',
      }}
      className={`group absolute flex h-12 w-12 items-center justify-center rounded-full shadow-lg shadow-black/30 transition-all duration-200 ease-out ${
        isActive ? ACTIVE_TOOL_CLASSES : ''
      } ${
        disabled
          ? 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-500'
          : isDanger
            ? 'bg-red-600 text-white hover:bg-red-700'
            : 'border border-slate-700 bg-slate-900 text-white hover:bg-[#2a2a2a]'
      }`}
    >
      {children}
      <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-950/95 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100">
        {label}
      </span>
    </button>
  )
}

function MeasurementDisplay({ geometryType, measurements }) {
  const lines = buildMeasurementLines(geometryType, measurements)
  if (!lines.length) return null

  return (
    <div className="mb-3 space-y-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-slate-300">
      {lines.map((line) => (
        <p key={line.label}>
          <span className="text-slate-400">{line.label}:</span> {line.value}
        </p>
      ))}
    </div>
  )
}

export default function Map() {
  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const vectorSourceRef = useRef(null)
  const vectorLayerRef = useRef(null)
  const poiSourceRef = useRef(null)
  const poiLayerRef = useRef(null)
  const poiWmsLayerRef = useRef(null)
  const routeDraftSourceRef = useRef(null)
  const routeDraftLayerRef = useRef(null)
  const isRouteDrawingModeRef = useRef(false)
  const routeSerialListenerKeysRef = useRef([])
  const routeSerialClickTimerRef = useRef(null)
  const finishSerialStationModeRef = useRef(null)
  const canEditTransportRef = useRef(false)
  const routeShiftListenerKeyRef = useRef(null)
  const transportWmsSourceRef = useRef(null)
  const transportWmsLayerRef = useRef(null)
  const transportWfsSourceRef = useRef(null)
  const transportWfsLayerRef = useRef(null)
  const osrmWmsSourceRef = useRef(null)
  const osrmWmsLayerRef = useRef(null)
  const osrmWfsSourceRef = useRef(null)
  const osrmWfsLayerRef = useRef(null)
  const simulationSourceRef = useRef(null)
  const simulationLayerRef = useRef(null)
  const simulationVehicleFeatureRef = useRef(null)
  const simulationRafRef = useRef(null)
  const simulationBroadcastIntervalRef = useRef(null)
  const simulationRouteIdRef = useRef(null)
  const simulationLineRef = useRef(null)
  const simulationPhysicsRef = useRef(null)
  const simulationLastUiUpdateRef = useRef(0)
  const simulationLastUiPercentRef = useRef(-1)
  const directionsMarkerSourceRef = useRef(null)
  const directionsMarkerLayerRef = useRef(null)
  const directionsRouteSourceRef = useRef(null)
  const directionsRouteLayerRef = useRef(null)
  const selectingPointRef = useRef(null)
  const isCameraLockedRef = useRef(true)
  const isFollowingRef = useRef(false)
  const watchRafRef = useRef(null)
  const watchCurrentFractionRef = useRef(0)
  const watchTargetFractionRef = useRef(0)
  const watchLerpFromFractionRef = useRef(0)
  const watchLerpToFractionRef = useRef(0)
  const watchLerpStartTimeRef = useRef(0)
  const stopRouteSimulationRef = useRef(async () => {})
  const leaveFollowRouteRef = useRef(async () => {})
  const updateVehicleLocationRef = useRef(async () => {})
  const applySimulationDataRef = useRef(() => {})
  const transportSnapSourceRef = useRef(null)
  const singleStationDrawSourceRef = useRef(null)
  const snapInteractionRef = useRef(null)
  const isSingleStationAddModeRef = useRef(false)
  const isTransportVisibleRef = useRef(false)
  const isOsrmRoutesVisibleRef = useRef(false)
  const refreshTransportRoutesRef = useRef(async () => {})
  const refreshOsrmRoutesRef = useRef(() => {})
  const transportManagementCancelRef = useRef(() => {})
  const cancelStationNamePromptRef = useRef(() => {})
  const poiWmsSourceRef = useRef(null)
  const isPoiVisibleRef = useRef(false)
  // Görünüm menüsündeki katman görünürlük bayrakları — stil fonksiyonu bu ref'i okur
  const layerVisibilityRef = useRef({
    showPoints: true,
    showLines: true,
    showPolygons: true,
  })
  const drawInteractionRef = useRef(null)
  /** Coğrafi bölge sınır katmanı — geofencing kontrolleri bu kaynağı okur */
  const boundarySourceRef = useRef(null)
  const boundaryLayerRef = useRef(null)
  // GeoServer WMS kaynağı — kayıt/silme sonrası updateParams ile anında yenilenir
  const wmsSourceRef = useRef(null)
  const wmsLayerRef = useRef(null)
  // GeoServer WFS vektör katmanı — zoom ≥16 iken bbox stratejisiyle yüklenir
  const wfsVectorSourceRef = useRef(null)
  const wfsVectorLayerRef = useRef(null)
  const wfsPointSourceRef = useRef(null)
  const wfsClusterSourceRef = useRef(null)
  const wfsClusterLayerRef = useRef(null)
  const analysisResultsSourceRef = useRef(null)
  const analysisResultsLayerRef = useRef(null)
  /** Konum Analizi (Suitability) OpenLayers Heatmap katmanı */
  const suitabilityHeatmapSourceRef = useRef(null)
  const suitabilityHeatmapLayerRef = useRef(null)
  /** Ulaşılabilirlik Analizi OpenLayers Heatmap katmanı */
  const accessibilityHeatmapSourceRef = useRef(null)
  const accessibilityHeatmapLayerRef = useRef(null)
  /** Durak kapsamı (mavi) + kör nokta (kırmızı) çifte ısı haritası */
  const coverageHeatmapSourceRef = useRef(null)
  const coverageHeatmapLayerRef = useRef(null)
  const blindSpotHeatmapSourceRef = useRef(null)
  const blindSpotHeatmapLayerRef = useRef(null)
  const isClusteringEnabledRef = useRef(false)
  const showMeasurementsRef = useRef(true)
  const measureOverlayRef = useRef(null)
  const measureTooltipElRef = useRef(null)
  const measureGeometryListenerRef = useRef(null)
  const heatmapSourceRef = useRef(null)
  const heatmapLayerRef = useRef(null)
  /** Genel heatmap için önbelleğe alınmış POI listesi (API) */
  const heatmapPoiCacheRef = useRef(null)
  /** Genel heatmap için önbelleğe alınmış arşiv çizimleri (API) */
  const heatmapDrawingsCacheRef = useRef(null)
  const selectInteractionRef = useRef(null)
  const modifyInteractionRef = useRef(null)
  /** WFS bbox loader closure'ında güncel görünürlük bayrağı */
  const isWmsVisibleRef = useRef(false)
  const isHeatmapActiveRef = useRef(false)
  // WMS yenileme fonksiyonu ref'te tutulur; useEffect bağımlılık döngüsü oluşmaz
  const refreshWmsLayersRef = useRef(() => {})
  const refreshWfsLayersRef = useRef(() => {})
  const lastWmsRefreshAtRef = useRef(0)
  // Geofence katmanı yalnızca yetki durumu gerçekten değişince yeniden yüklenir
  const geofenceConfigKeyRef = useRef('')
  /** Harita init closure'larında güncel yetki listesine erişim için */
  const permissionsRef = useRef([])
  /** Aktif Draw etkileşimi varken singleclick seçim menüsünü engellemek için */
  const isDrawingActiveRef = useRef(false)
  /** Kayıt popup'ı açıkken harita tıklamalarını yok saymak için senkron ref */
  const isPopupOpenRef = useRef(false)
  const isPoiPopupOpenRef = useRef(false)
  const translateInteractionRef = useRef(null)
  const basemapLayersRef = useRef(null)
  // Popup açıkken düzenlenen geçici feature — kaydet/iptal sonrası temizlenir
  const pendingFeatureRef = useRef(null)
  const pendingGeometryTypeRef = useRef(null)
  const colorInputRef = useRef(null)
  // OpenLayers harita üstü öznitelik popup'ı için overlay ve DOM referansları
  const attributeOverlayRef = useRef(null)
  const attributePopupRef = useRef(null)
  // Öznitelik popup'ı açıkken tıklanan harita feature'ı — kaydet sonrası stil güncellemesi için
  const selectedFeatureRef = useRef(null)
  // Nokta konum değiştirme modu referansları
  const movingFeatureRef = useRef(null)
  // İptal durumunda geometriyi geri yüklemek için taşıma öncesi klonlanmış geometri
  const originalGeometryRef = useRef(null)
  const originalStyleRef = useRef(null)
  const moveContextRef = useRef(null)
  const isDraggingPointRef = useRef(false)
  const isMoveModeActiveRef = useRef(false)
  const autoPanIntervalRef = useRef(null)
  const lastPointerRef = useRef({ x: 0, y: 0 })
  // Harita init effect'i closure dışında kalmak için tıklama işleyicilerini ref ile köprüler
  const processFeatureClickRef = useRef(null)
  const showAttributeOverlayRef = useRef(null)
  const openOverlapMenuRef = useRef(null)
  const closeOverlapMenuRef = useRef(null)
  const prevClusteringEnabledRef = useRef(null)
  // Çakışma menüsü açıldığında öznitelik popup'ının hangi koordinatta açılacağını saklar
  const overlapClickCoordinateRef = useRef(null)
  const overlapMenuRef = useRef(null)
  /** Kopyala-yapıştır önizleme katmanı ve taban geometri klonu */
  const copyPreviewSourceRef = useRef(null)
  const copyPreviewLayerRef = useRef(null)
  const copyPreviewFeatureRef = useRef(null)
  const copyBaseGeometryRef = useRef(null)
  const copyMetaRef = useRef({ geometryType: null, name: '', color: DEFAULT_DRAWING_COLOR })
  const isCopyPastingRef = useRef(false)
  const attributeDetailRef = useRef(null)
  const isOverlappingOpenRef = useRef(false)
  const startCopyPasteRef = useRef(null)
  const cancelCopyPasteRef = useRef(null)
  const placeCopiedFeatureRef = useRef(null)

  const [fabOpen, setFabOpen] = useState(false)
  const [analysisMenuOpen, setAnalysisMenuOpen] = useState(false)
  const [activeTool, setActiveTool] = useState(null)
  /** Kullanıcı haritaya fiilen çiziyor mu? (drawstart → drawend/iptal) — yalnızca bu sürede kısayollar kilitlenir */
  const [isCurrentlyDrawing, setIsCurrentlyDrawing] = useState(false)
  /** Sağ tık iptali gibi harita init closure'ından erişim için */
  const cancelDrawToolRef = useRef(null)
  // Öznitelik popup state'leri
  const [isPopupOpen, setIsPopupOpen] = useState(false)
  const [isPoiPopupOpen, setIsPoiPopupOpen] = useState(false)
  const [isRouteDrawingMode, setIsRouteDrawingMode] = useState(false)
  const [tempStations, setTempStations] = useState([]) // [{ wkt, orderIndex }]
  const [isSingleStationAddMode, setIsSingleStationAddMode] = useState(false)
  const [isStationNamePromptOpen, setIsStationNamePromptOpen] = useState(false)
  const [pendingStationAdd, setPendingStationAdd] = useState(null) // { routeId, stationWkt }
  const [stationNameInput, setStationNameInput] = useState('')
  const [isSavingStation, setIsSavingStation] = useState(false)
  const [routeEditPopup, setRouteEditPopup] = useState(null) // { routeId } | { createDraft } | null
  const [isSimulationRunning, setIsSimulationRunning] = useState(false)
  const [isFollowingSimulation, setIsFollowingSimulation] = useState(false)
  const [isCameraLocked, setIsCameraLocked] = useState(true)
  const [simulationProgressPercent, setSimulationProgressPercent] = useState(0)
  const [activeSimulationRouteId, setActiveSimulationRouteId] = useState(null)
  const [simulationData, setSimulationData] = useState(EMPTY_SIMULATION_DATA)
  const [selectingPoint, setSelectingPoint] = useState(null) // waypoint id | accessibility-start | null
  const [analysisStartPoint, setAnalysisStartPoint] = useState(null) // { lat, lon, name } | null
  const [isCoverageActive, setIsCoverageActive] = useState(false)
  const [directionsWaypoints, setDirectionsWaypoints] = useState([
    {
      id: 'directions-start',
      coord: null,
      searchText: '',
      searchResults: [],
      isSearching: false,
    },
    {
      id: 'directions-end',
      coord: null,
      searchText: '',
      searchResults: [],
      isSearching: false,
    },
  ])
  const [stationAddPopup, setStationAddPopup] = useState(null) // { stationWkt, coordinateLabel } | null
  const routeEditPopupRef = useRef(null)
  const stationAddPopupRef = useRef(null)
  const [drawingName, setDrawingName] = useState('')
  const [selectedColor, setSelectedColor] = useState(DEFAULT_DRAWING_COLOR)
  const [isSaving, setIsSaving] = useState(false)
  // Poligon kaydı sonrası gösterilen toast bildirimi
  const [toastMessage, setToastMessage] = useState(null)
  const [spatialQueryOpen, setSpatialQueryOpen] = useState(false)
  const [spatialQueryMapViewHidden, setSpatialQueryMapViewHidden] = useState(false)
  const [locationAnalysisDrawHidden, setLocationAnalysisDrawHidden] = useState(false)
  const [locationAnalysisDrawnWkt, setLocationAnalysisDrawnWkt] = useState(null)
  const locationAnalysisDrawActiveRef = useRef(false)
  /** POI CRUD sonrası genel heatmap yenileme tetikleyicisi */
  const [heatmapRebuildToken, setHeatmapRebuildToken] = useState(0)
  const [spatialQuerySource, setSpatialQuerySource] = useState(null)
  // Harita üzerindeki öznitelik detay paneli (poligon analiz sonuçları)
  const [attributeDetail, setAttributeDetail] = useState(null)
  // Öznitelik popup'ında düzenleme modu ve form alanları
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState(DEFAULT_DRAWING_COLOR)
  const [isUpdating, setIsUpdating] = useState(false)
  // Nokta sürükle-bırak konum değiştirme modu — aktifken FAB, popup ve arşiv paneli gizlenir
  const [isMoveModeActive, setIsMoveModeActive] = useState(false)
  // Envanter butonlarına tıklanınca hangi tipin yüklendiğini göstermek için
  const [loadingInventoryType, setLoadingInventoryType] = useState(null)
  // 'save' = normal çizim kaydı (api/map/save), 'analyze' = geçici analiz poligonu (DB'ye gitmez)
  const [drawPopupKind, setDrawPopupKind] = useState('save')
  // Çakışma seçim menüsü — aynı pikselde birden fazla feature olduğunda gösterilir
  const [isOverlappingOpen, setIsOverlappingOpen] = useState(false)
  const [overlappingFeatures, setOverlappingFeatures] = useState([])
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 })
  /** Geçici analiz poligonu silme onay modalı */
  const [isDeleteAnalysisConfirmOpen, setIsDeleteAnalysisConfirmOpen] = useState(false)
  /** Harita öznitelik panelinden POI silme onay modalı */
  const [isDeletePoiConfirmOpen, setIsDeletePoiConfirmOpen] = useState(false)
  const [isDeletingPoi, setIsDeletingPoi] = useState(false)
  /** Overlay'den açılan POI düzenleme modalı */
  const [editingPoiDrawing, setEditingPoiDrawing] = useState(null)
  /** Kayıt popup'ı açıkken arka planda çalışan ön analiz özeti */
  const [drawPreviewAnalysis, setDrawPreviewAnalysis] = useState({ loading: false, summary: null })
  const [pendingMeasurements, setPendingMeasurements] = useState(null)
  /** Ctrl+C ile kopyalanan şekil fare ucunda yerleştirilmeyi bekliyor mu? */
  const [isCopyPasting, setIsCopyPasting] = useState(false)

  useEffect(() => {
    isPopupOpenRef.current = isPopupOpen
  }, [isPopupOpen])

  useEffect(() => {
    isPoiPopupOpenRef.current = isPoiPopupOpen
  }, [isPoiPopupOpen])

  useEffect(() => {
    isRouteDrawingModeRef.current = isRouteDrawingMode
  }, [isRouteDrawingMode])

  useEffect(() => {
    attributeDetailRef.current = attributeDetail
  }, [attributeDetail])

  useEffect(() => {
    isOverlappingOpenRef.current = isOverlappingOpen
  }, [isOverlappingOpen])

  useEffect(() => {
    isCopyPastingRef.current = isCopyPasting
  }, [isCopyPasting])

  const { basemap } = useMapBasemap()
  const { showPoints, showLines, showPolygons } = useMapLayerVisibility()
  const { isWmsVisible, setIsWmsVisible } = useMapWms()
  const { isHeatmapActive, toggleHeatmap } = useMapHeatmap()
  const { preferences } = useUserSettings()
  const preferencesRef = useRef(preferences)
  const { hasPermission, permissions, rolesLoading, isSystemAdmin, roleNames } = useAuth()
  const { registerFocusHandler } = usePoiMapBridge()
  const { isPoiVisible, setIsPoiVisible } = useMapPoiVisibility()
  const { isTransportVisible, setIsTransportVisible, isOsrmRoutesVisible, setIsOsrmRoutesVisible } = useMapTransportVisibility()
  // RBAC çizim FAB: admin | operator | user
  const toolbarMode = isSystemAdmin
    ? 'admin'
    : getMapDrawingToolbarMode(roleNames, hasPermission)
  const showInventoryDrawTools = toolbarMode === 'admin' || toolbarMode === 'user'
  const showPoiDrawTool = toolbarMode === 'admin' || toolbarMode === 'operator'
  const showRouteDrawTool = toolbarMode === 'admin' || toolbarMode === 'operator'
  const showClearDrawTool = toolbarMode === 'admin' || toolbarMode === 'operator'
  const canEditTransport = showRouteDrawTool
  canEditTransportRef.current = canEditTransport
  const canSimulateTransport = canEditTransport
  const canFollowTransport = toolbarMode === 'user'
  const {
    joinRouteGroup,
    startSimulation,
    leaveRouteGroup,
    updateVehicleLocation,
    stopSimulation: broadcastStopSimulation,
    onReceiveVehicleLocation,
    onSimulationStopped,
  } = useSimulationHub()

  useEffect(() => {
    isCameraLockedRef.current = isCameraLocked
  }, [isCameraLocked])

  useEffect(() => {
    selectingPointRef.current = selectingPoint
    const mapEl = mapRef.current
    if (mapEl) {
      mapEl.style.cursor = selectingPoint ? 'crosshair' : ''
    }
  }, [selectingPoint])

  useEffect(() => {
    isFollowingRef.current = isFollowingSimulation
  }, [isFollowingSimulation])

  useEffect(() => {
    updateVehicleLocationRef.current = updateVehicleLocation
  }, [updateVehicleLocation])

  const { isMapViewMode, setIsMapViewMode } = useSpatialQueryMapView()
  const {
    isOpen: isLocationAnalysisOpen,
    closeLocationAnalysis,
    setIsSuitabilityHeatmapActive,
    registerSuitabilityClearHandler,
  } = useLocationAnalysis()
  const { keybinds } = useKeybinds()

  useEffect(() => {
    preferencesRef.current = preferences
    isClusteringEnabledRef.current = preferences.isClusteringEnabled
    showMeasurementsRef.current = preferences.showMeasurements
  }, [preferences])

  useEffect(() => {
    routeEditPopupRef.current = routeEditPopup
  }, [routeEditPopup])

  useEffect(() => {
    stationAddPopupRef.current = stationAddPopup
  }, [stationAddPopup])

  useEffect(() => {
    isWmsVisibleRef.current = isWmsVisible
  }, [isWmsVisible])

  useEffect(() => {
    isTransportVisibleRef.current = isTransportVisible
  }, [isTransportVisible])

  useEffect(() => {
    isOsrmRoutesVisibleRef.current = isOsrmRoutesVisible
  }, [isOsrmRoutesVisible])

  useEffect(() => {
    isHeatmapActiveRef.current = isHeatmapActive
  }, [isHeatmapActive])

  // Geofence condition ve imleç kontrolleri harita init effect'inden sonra da güncel yetkileri okur
  useEffect(() => {
    permissionsRef.current = permissions
  }, [permissions])
  const {
    registerZoomHandler,
    registerZoomToRouteHandler,
    registerRemoveHandler,
    registerUpdateDrawingHandler,
    registerLogoutCleanup,
    toggleSidebar,
    setSidebarOpen,
    refreshArchiveList,
    refreshRoutesList,
  } = useDrawingsPanel()

  const refreshArchiveListRef = useRef(() => {})
  useEffect(() => {
    refreshArchiveListRef.current = refreshArchiveList
  }, [refreshArchiveList])

  const refreshRoutesListRef = useRef(() => {})
  useEffect(() => {
    refreshRoutesListRef.current = refreshRoutesList
  }, [refreshRoutesList])

  /** WMS/WFS katmanlarını yeniler ve arşiv / güzergah listelerini günceller */
  const syncDrawingLayersAfterMutation = useCallback(() => {
    refreshWmsLayersRef.current()
    refreshWfsLayersRef.current()
    refreshArchiveListRef.current()
    refreshRoutesListRef.current()
  }, [])

  /**
   * Feature'a katman görünürlüğünü de dikkate alarak stil uygular.
   * Tür gizliyse EMPTY_STYLE; taşıma modu / geçici analiz / normal çizim ayrımı yapılır.
   */
  const applyFeatureStyle = (feature) => {
    if (!feature) return

    const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
    const visibility = layerVisibilityRef.current

    // Görünüm menüsünde kapatılan türler haritada çizilmez
    if (!isGeometryTypeVisible(geometryType, visibility)) {
      feature.setStyle(EMPTY_STYLE)
      return
    }

    if (feature === movingFeatureRef.current) {
      const moveType = feature.get('geometryType') || feature.getGeometry()?.getType()
      feature.setStyle(createMoveModeHighlightStyle(feature.get('color'), moveType))
      return
    }

    if (feature.get('isTemporary')) {
      feature.setStyle(createTemporaryAnalysisStyle(feature.get('color')))
      return
    }

    feature.setStyle(createFeatureStyle(feature.get('color') || DEFAULT_DRAWING_COLOR, geometryType))
  }

  // Toast bildirimini belirli süre sonra otomatik kapat
  useEffect(() => {
    if (!toastMessage) return undefined
    const timer = setTimeout(() => setToastMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [toastMessage])

  // Poligon analiz sonucunu veya nokta/çizgi özniteliklerini harita üzerindeki Overlay'de göster
  const showAttributeOverlay = useCallback((analysis, coordinate, feature = null) => {
    const overlay = attributeOverlayRef.current
    if (!overlay || !coordinate) return

    const popupFeature = resolvePopupFeature(feature)
    selectedFeatureRef.current = popupFeature
    setIsEditing(false)

    const geometryType = normalizePopupGeometryType(
      analysis?.geometryType
        || popupFeature?.get('geometryType')
        || popupFeature?.getGeometry()?.getType(),
    )

    let measurements = null
    if (showMeasurementsRef.current && popupFeature?.getGeometry()) {
      try {
        const map = mapInstanceRef.current
        const projection = map?.getView()?.getProjection()
        measurements = computeGeodesicFromGeometry(
          popupFeature.getGeometry(),
          geometryType,
          projection,
        )
      } catch (error) {
        console.warn('Ölçüm hesaplanamadı:', error)
        measurements = null
      }
    }

    setAttributeDetail({
      ...analysis,
      geometryType,
      measurements,
    })
    overlay.setPosition(coordinate)
  }, [])

  const hideAttributeOverlay = () => {
    attributeOverlayRef.current?.setPosition(undefined)
    setAttributeDetail(null)
    setLoadingInventoryType(null)
    setIsEditing(false)
    selectedFeatureRef.current = null
    selectInteractionRef.current?.getFeatures()?.clear()
  }

  /**
   * Üst bardaki POI arama sonucuna tıklanınca: POI katmanını aç,
   * zoom 17 ile WFS aralığına gir, feature ekle/bul ve popup aç.
   */
  useEffect(() => {
    const handler = async (result) => {
      const map = mapInstanceRef.current
      const poiSource = poiSourceRef.current
      if (!map || !poiSource || !result) return

      setIsPoiVisible(true)
      isPoiVisibleRef.current = true
      poiWmsLayerRef.current?.setVisible(true)
      poiLayerRef.current?.setVisible(true)

      if (poiSource.getFeatures().length === 0) {
        await loadPoiWfsFeatures(poiSource)
      }

      const poiId = Number(result.id ?? result.Id)
      let feature = Number.isFinite(poiId)
        ? poiSource.getFeatures().find((f) => Number(f.get('poiId')) === poiId)
        : null

      if (!feature) {
        feature = poiDtoToFeature(result)
        if (feature) {
          poiSource.addFeature(feature)
          if (poiId) addActivePoiId(poiId)
        }
      }

      if (!feature) {
        toast.error('POI konumu çözülemedi.')
        return
      }

      const geometry = feature.getGeometry()
      if (!geometry) return

      const coordinate = geometry.getCoordinates()
      map.getView().animate({
        center: coordinate,
        zoom: 17,
        duration: 650,
        easing: easeOut,
      })

      const categoryName = feature.get('categoryName') || result.categoryName || result.CategoryName || ''
      const categoryPath = feature.get('categoryPath') || categoryName || '—'

      showAttributeOverlay(
        {
          isPoi: true,
          poiId: feature.get('poiId') || poiId,
          userId: feature.get('userId') ?? result.userId ?? result.UserId,
          name: feature.get('name') || result.name || result.Name || '-',
          categoryPath,
          categoryName,
          categoryId: feature.get('categoryId'),
          workingHours: feature.get('workingHours') || '—',
          geometryType: 'Point',
          color: feature.get('color') || resolvePoiCategoryColor(categoryName, categoryPath),
          wkt: result.wkt || result.Wkt || '',
        },
        coordinate,
        feature,
      )
    }

    return registerFocusHandler(handler)
  }, [registerFocusHandler, showAttributeOverlay, setIsPoiVisible])

  /** Çakışma seçim menüsünü kapatır; feature listesini ve koordinat ref'ini güvenle sıfırlar */
  const closeOverlapMenu = useCallback(() => {
    setIsOverlappingOpen(false)
    setOverlappingFeatures([])
    overlapClickCoordinateRef.current = null
  }, [])

  const openRouteEditPopup = useCallback((routeId) => {
    if (!routeId) return
    hideAttributeOverlay()
    closeOverlapMenu()
    setRouteEditPopup({ routeId: Number(routeId) })
  }, [closeOverlapMenu])

  const closeRouteEditPopup = useCallback(() => {
    setRouteEditPopup(null)
  }, [])

  const clearSimulationVehicle = useCallback(() => {
    if (simulationRafRef.current != null) {
      cancelAnimationFrame(simulationRafRef.current)
      simulationRafRef.current = null
    }
    if (simulationBroadcastIntervalRef.current != null) {
      clearInterval(simulationBroadcastIntervalRef.current)
      simulationBroadcastIntervalRef.current = null
    }
    if (watchRafRef.current != null) {
      cancelAnimationFrame(watchRafRef.current)
      watchRafRef.current = null
    }
    simulationLineRef.current = null
    simulationPhysicsRef.current = null
    simulationLastUiUpdateRef.current = 0
    simulationLastUiPercentRef.current = -1
    watchCurrentFractionRef.current = 0
    watchTargetFractionRef.current = 0
    watchLerpFromFractionRef.current = 0
    watchLerpToFractionRef.current = 0
    watchLerpStartTimeRef.current = 0
    simulationVehicleFeatureRef.current = null
    simulationSourceRef.current?.clear()
    setSimulationProgressPercent(0)
    setSimulationData({ ...EMPTY_SIMULATION_DATA })
  }, [])

  const applySimulationTelemetry = useCallback((telemetry, { force = false } = {}) => {
    if (!telemetry) return
    const now = performance.now()
    if (!force && now - simulationLastUiUpdateRef.current < SIMULATION_UI_UPDATE_MS) {
      return
    }
    simulationLastUiUpdateRef.current = now

    const progress = Number(telemetry.progress) || 0
    const roundedPercent = Math.round(progress * 100)
    if (roundedPercent !== simulationLastUiPercentRef.current) {
      simulationLastUiPercentRef.current = roundedPercent
      setSimulationProgressPercent(roundedPercent)
    }

    setSimulationData({
      lon: telemetry.lon ?? null,
      lat: telemetry.lat ?? null,
      progress,
      speedKmh: Number(telemetry.speedKmh) || 0,
      nextStopName: telemetry.nextStopName || '',
      distanceToNextMeters: Number(telemetry.distanceToNextMeters) || 0,
      timeToNextSeconds: Number(telemetry.timeToNextSeconds) || 0,
      totalEtaSeconds: Number(telemetry.totalEtaSeconds) || 0,
      isWaitingAtStop: Boolean(telemetry.isWaitingAtStop),
    })
  }, [])

  useEffect(() => {
    applySimulationDataRef.current = applySimulationTelemetry
  }, [applySimulationTelemetry])

  const stopRouteSimulation = useCallback(async (routeId) => {
    const activeRouteId = routeId ?? simulationRouteIdRef.current
    clearSimulationVehicle()
    setIsSimulationRunning(false)
    setIsCameraLocked(true)
    setActiveSimulationRouteId(null)

    if (activeRouteId == null) return

    try {
      await broadcastStopSimulation(activeRouteId)
      await leaveRouteGroup(activeRouteId)
    } catch (err) {
      console.error('Simülasyon durdurma SignalR hatası:', err)
    } finally {
      simulationRouteIdRef.current = null
    }
  }, [broadcastStopSimulation, clearSimulationVehicle, leaveRouteGroup])

  useEffect(() => {
    stopRouteSimulationRef.current = stopRouteSimulation
  }, [stopRouteSimulation])

  const leaveFollowRoute = useCallback(async (routeId) => {
    const activeRouteId = routeId ?? simulationRouteIdRef.current
    isFollowingRef.current = false
    clearSimulationVehicle()
    setIsFollowingSimulation(false)
    setIsCameraLocked(true)
    setActiveSimulationRouteId(null)

    if (activeRouteId == null) return

    try {
      await leaveRouteGroup(activeRouteId)
    } catch (err) {
      console.error('Takip bırakma SignalR hatası:', err)
    } finally {
      simulationRouteIdRef.current = null
    }
  }, [clearSimulationVehicle, leaveRouteGroup])

  useEffect(() => {
    leaveFollowRouteRef.current = leaveFollowRoute
  }, [leaveFollowRoute])

  const ensureWatcherVehicleAtFraction = useCallback((fraction) => {
    const line = simulationLineRef.current
    const simulationSource = simulationSourceRef.current
    if (!line || !simulationSource) return null

    const clamped = Math.min(1, Math.max(0, fraction))
    const coord3857 = line.getCoordinateAt(clamped)
    let feature = simulationVehicleFeatureRef.current

    if (!feature) {
      feature = new Feature({ geometry: new Point(coord3857) })
      feature.set('isSimulationVehicle', true)
      feature.set('isWatcherVehicle', true)
      feature.setStyle(SIMULATION_VEHICLE_STYLE)
      simulationSource.clear()
      simulationSource.addFeature(feature)
      simulationVehicleFeatureRef.current = feature

      const map = mapInstanceRef.current
      if (map) {
        map.getView().animate({
          center: coord3857,
          zoom: SIMULATION_CAMERA_ZOOM,
          duration: 600,
        })
      }
    } else {
      feature.getGeometry()?.setCoordinates(coord3857)
    }
    return feature
  }, [])

  const runWatchPathFrame = useCallback(() => {
    if (!isFollowingRef.current) {
      watchRafRef.current = null
      return
    }

    const line = simulationLineRef.current
    const feature = simulationVehicleFeatureRef.current
    if (!line) {
      watchRafRef.current = requestAnimationFrame(runWatchPathFrame)
      return
    }

    const lerpStart = watchLerpStartTimeRef.current
    const fromFrac = watchLerpFromFractionRef.current
    const toFrac = watchLerpToFractionRef.current
    let currentFraction = watchCurrentFractionRef.current

    if (lerpStart > 0) {
      const t = Math.min(1, Math.max(0, (Date.now() - lerpStart) / SIMULATION_WATCH_CATCH_UP_MS))
      currentFraction = fromFrac + (toFrac - fromFrac) * t
      watchCurrentFractionRef.current = currentFraction
      if (t >= 1) {
        watchLerpStartTimeRef.current = 0
        watchCurrentFractionRef.current = toFrac
        currentFraction = toFrac
      }
    } else {
      currentFraction = watchTargetFractionRef.current
      watchCurrentFractionRef.current = currentFraction
    }

    const coord3857 = line.getCoordinateAt(currentFraction)
    if (feature) {
      feature.getGeometry()?.setCoordinates(coord3857)
    } else {
      ensureWatcherVehicleAtFraction(currentFraction)
    }

    const map = mapInstanceRef.current
    if (map && isCameraLockedRef.current) {
      map.getView().setCenter(coord3857)
    }

    watchRafRef.current = requestAnimationFrame(runWatchPathFrame)
  }, [ensureWatcherVehicleAtFraction])

  const applyWatcherProgress = useCallback((progress) => {
    if (!isFollowingRef.current) return

    const targetFraction = normalizeSimulationFraction(progress)
    if (targetFraction == null) return

    watchTargetFractionRef.current = targetFraction
    watchLerpFromFractionRef.current = watchCurrentFractionRef.current
    watchLerpToFractionRef.current = targetFraction
    watchLerpStartTimeRef.current = Date.now()

    if (!simulationVehicleFeatureRef.current && simulationLineRef.current) {
      ensureWatcherVehicleAtFraction(watchCurrentFractionRef.current)
    }

    if (watchRafRef.current == null) {
      watchRafRef.current = requestAnimationFrame(runWatchPathFrame)
    }
  }, [ensureWatcherVehicleAtFraction, runWatchPathFrame])

  const handleRemoteSimulationStopped = useCallback(() => {
    if (!isFollowingRef.current) return
    toast('Simülasyon Sona Erdi')
    leaveFollowRouteRef.current()
  }, [])

  // SignalR izleyici event'leri — progress + zengin telemetri
  useEffect(() => {
    const unsubscribeLocation = onReceiveVehicleLocation((
      lon,
      lat,
      progress,
      speedKmh,
      nextStopName,
      distanceToNextMeters,
      timeToNextSeconds,
      totalEtaSeconds,
    ) => {
      if (!isFollowingRef.current) return
      applyWatcherProgress(progress)
      applySimulationDataRef.current?.({
        lon,
        lat,
        progress: normalizeSimulationFraction(progress) ?? 0,
        speedKmh,
        nextStopName,
        distanceToNextMeters,
        timeToNextSeconds,
        totalEtaSeconds,
        isWaitingAtStop: Number(speedKmh) < 0.5 && Number(distanceToNextMeters) < 12,
      })
    })
    const unsubscribeStopped = onSimulationStopped(() => {
      handleRemoteSimulationStopped()
    })
    return () => {
      unsubscribeLocation()
      unsubscribeStopped()
    }
  }, [
    applyWatcherProgress,
    handleRemoteSimulationStopped,
    onReceiveVehicleLocation,
    onSimulationStopped,
  ])

  /** Admin: kinematik fizik motoru + harita ikonu */
  const runAdminVisualFrame = useCallback((frameTime) => {
    const line = simulationLineRef.current
    const feature = simulationVehicleFeatureRef.current
    const phys = simulationPhysicsRef.current
    if (!line || !feature || simulationRouteIdRef.current == null || !phys) {
      simulationRafRef.current = null
      return
    }

    const now = typeof frameTime === 'number' ? frameTime : performance.now()
    const last = phys.lastFrameTime || now
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    phys.lastFrameTime = now

    stepSimulationPhysics(phys, dt)

    const fraction = phys.fraction
    const coord3857 = line.getCoordinateAt(Math.min(1, Math.max(0, fraction)))
    feature.getGeometry()?.setCoordinates(coord3857)

    const map = mapInstanceRef.current
    if (map && isCameraLockedRef.current) {
      map.getView().setCenter(coord3857)
    }

    const telemetry = buildSimulationTelemetry(phys, line)
    applySimulationDataRef.current?.(telemetry)

    if (phys.finished) {
      simulationRafRef.current = null
      return
    }

    simulationRafRef.current = requestAnimationFrame(runAdminVisualFrame)
  }, [])

  /** Admin: SignalR yayını — saniyede 1, zengin telemetri */
  const broadcastAdminVehicleLocation = useCallback(() => {
    const line = simulationLineRef.current
    const routeId = simulationRouteIdRef.current
    const phys = simulationPhysicsRef.current
    if (!line || routeId == null || !phys) return

    const telemetry = buildSimulationTelemetry(phys, line)
    applySimulationDataRef.current?.(telemetry, { force: true })

    updateVehicleLocationRef.current(
      routeId,
      telemetry.lon,
      telemetry.lat,
      telemetry.progress,
      telemetry.speedKmh,
      telemetry.nextStopName,
      telemetry.distanceToNextMeters,
      telemetry.timeToNextSeconds,
      telemetry.totalEtaSeconds,
    ).catch((err) => {
      console.error('UpdateVehicleLocation hatası:', err)
    })

    if (phys.finished) {
      if (simulationBroadcastIntervalRef.current != null) {
        clearInterval(simulationBroadcastIntervalRef.current)
        simulationBroadcastIntervalRef.current = null
      }
      if (simulationRafRef.current != null) {
        cancelAnimationFrame(simulationRafRef.current)
        simulationRafRef.current = null
      }
      stopRouteSimulationRef.current(routeId)
    }
  }, [])

  const startRouteSimulation = useCallback(async (routeId) => {
    if (routeId == null) return
    if (isSimulationRunning || isFollowingSimulation) {
      toast.error(isFollowingSimulation
        ? 'Önce takibi bırakın.'
        : 'Zaten bir simülasyon çalışıyor.')
      return
    }

    let joinedGroup = false
    try {
      const line3857 = await resolveOsrmLineString3857(routeId, osrmWfsSourceRef.current)
      if (!(line3857 instanceof LineString) || line3857.getCoordinates().length < 2) {
        throw new Error('OSRM rotası hareket için yetersiz.')
      }

      const routeData = normalizeTransportRoute(await fetchTransportRouteById(routeId))
      const stations = routeData?.stations || []
      if (stations.length < 2) {
        throw new Error('Simülasyon için en az 2 durak gerekir.')
      }

      const stationFractions = buildStationFractionsAlongLine(line3857, stations)
      if (stationFractions.length < 2) {
        throw new Error('Duraklar güzergah çizgisine yerleştirilemedi.')
      }

      await startSimulation(routeId)
      joinedGroup = true

      const physics = createPhysicsState(line3857, stationFractions)
      simulationPhysicsRef.current = physics

      const startCoord = line3857.getCoordinateAt(physics.fraction)
      const vehicleFeature = new Feature({
        geometry: new Point(startCoord),
      })
      vehicleFeature.set('isSimulationVehicle', true)
      vehicleFeature.setStyle(SIMULATION_VEHICLE_STYLE)

      const simulationSource = simulationSourceRef.current
      if (!simulationSource) {
        throw new Error('Simülasyon katmanı hazır değil.')
      }
      simulationSource.clear()
      simulationSource.addFeature(vehicleFeature)

      simulationVehicleFeatureRef.current = vehicleFeature
      simulationLineRef.current = line3857
      simulationRouteIdRef.current = routeId
      setActiveSimulationRouteId(Number(routeId))
      setSimulationProgressPercent(0)
      simulationLastUiPercentRef.current = 0
      simulationLastUiUpdateRef.current = 0
      setIsCameraLocked(true)
      isCameraLockedRef.current = true
      setIsSimulationRunning(true)
      closeRouteEditPopup()

      const initialTelemetry = buildSimulationTelemetry(physics, line3857)
      applySimulationTelemetry(initialTelemetry, { force: true })

      const map = mapInstanceRef.current
      if (map) {
        map.getView().animate({
          center: startCoord,
          zoom: SIMULATION_CAMERA_ZOOM,
          duration: 700,
        })
      }

      await updateVehicleLocation(
        routeId,
        initialTelemetry.lon,
        initialTelemetry.lat,
        initialTelemetry.progress,
        initialTelemetry.speedKmh,
        initialTelemetry.nextStopName,
        initialTelemetry.distanceToNextMeters,
        initialTelemetry.timeToNextSeconds,
        initialTelemetry.totalEtaSeconds,
      )

      physics.lastFrameTime = performance.now()
      simulationRafRef.current = requestAnimationFrame(runAdminVisualFrame)
      simulationBroadcastIntervalRef.current = setInterval(
        broadcastAdminVehicleLocation,
        SIMULATION_BROADCAST_INTERVAL_MS,
      )

      toast.success('Simülasyon başlatıldı.')
    } catch (err) {
      clearSimulationVehicle()
      setIsSimulationRunning(false)
      setActiveSimulationRouteId(null)
      simulationRouteIdRef.current = null
      if (joinedGroup) {
        leaveRouteGroup(routeId).catch(() => {})
      }
      toast.error(err.message || 'Simülasyon başlatılamadı.')
    }
  }, [
    applySimulationTelemetry,
    broadcastAdminVehicleLocation,
    clearSimulationVehicle,
    closeRouteEditPopup,
    isFollowingSimulation,
    isSimulationRunning,
    leaveRouteGroup,
    runAdminVisualFrame,
    startSimulation,
    updateVehicleLocation,
  ])

  const handleToggleCameraLock = useCallback(() => {
    setIsCameraLocked((prev) => {
      const next = !prev
      isCameraLockedRef.current = next
      if (next) {
        const coord = simulationVehicleFeatureRef.current?.getGeometry()?.getCoordinates?.()
        const map = mapInstanceRef.current
        if (map && coord) {
          map.getView().animate({
            center: coord,
            zoom: SIMULATION_CAMERA_ZOOM,
            duration: 400,
          })
        }
      }
      return next
    })
  }, [])

  const handleFollowRoute = useCallback(async (routeId) => {
    if (routeId == null) return
    if (isSimulationRunning || isFollowingSimulation) {
      toast.error(isSimulationRunning
        ? 'Simülasyon çalışırken takip başlatılamaz.'
        : 'Zaten bir güzergah takip ediliyor.')
      return
    }

    try {
      const line3857 = await resolveOsrmLineString3857(routeId, osrmWfsSourceRef.current)
      if (!(line3857 instanceof LineString) || line3857.getCoordinates().length < 2) {
        throw new Error('Takip için OSRM rotası bulunamadı. Admin önce rota hesaplamalı.')
      }

      await joinRouteGroup(routeId)

      simulationLineRef.current = line3857
      simulationRouteIdRef.current = routeId
      setActiveSimulationRouteId(Number(routeId))
      watchCurrentFractionRef.current = 0
      watchTargetFractionRef.current = 0
      watchLerpFromFractionRef.current = 0
      watchLerpToFractionRef.current = 0
      watchLerpStartTimeRef.current = 0
      simulationLastUiPercentRef.current = -1
      setSimulationProgressPercent(0)
      setSimulationData({ ...EMPTY_SIMULATION_DATA })
      setIsCameraLocked(true)
      isCameraLockedRef.current = true
      isFollowingRef.current = true
      setIsFollowingSimulation(true)
      closeRouteEditPopup()

      // OSRM başlangıcında bekleyen araç; ilk SignalR paketinde fraction güncellenir
      ensureWatcherVehicleAtFraction(0)
      if (watchRafRef.current == null) {
        watchRafRef.current = requestAnimationFrame(runWatchPathFrame)
      }

      toast.success('Takip başlatıldı. Admin yayını bekleniyor...')
    } catch (err) {
      isFollowingRef.current = false
      setIsFollowingSimulation(false)
      setActiveSimulationRouteId(null)
      clearSimulationVehicle()
      simulationRouteIdRef.current = null
      toast.error(err.message || 'Takip başlatılamadı.')
    }
  }, [
    clearSimulationVehicle,
    closeRouteEditPopup,
    ensureWatcherVehicleAtFraction,
    isFollowingSimulation,
    isSimulationRunning,
    joinRouteGroup,
    runWatchPathFrame,
  ])

  /**
   * WMS'ten seçilen feature'ı düzenlenebilir vektör katmanına taşır.
   * Zaten haritada varsa mevcut feature döner.
   */
  const promoteWmsFeatureToActiveLayer = useCallback((feature) => {
    if (!feature?.get('fromWms')) return feature

    const vectorSource = vectorSourceRef.current
    if (!vectorSource) return feature
    const activeFeature = feature.clone()
    activeFeature.unset('fromWms', true)
    activeFeature.set('promotedFromWfs', true)
    applyFeatureStyle(activeFeature)

    // Önceki WFS klonunu kaldır; arşiv/oturum ve geçici analiz feature'ları korunur.
    vectorSource.getFeatures()
      .filter((f) => f.get('promotedFromWfs'))
      .forEach((f) => vectorSource.removeFeature(f))
    vectorSource.addFeature(activeFeature)

    return activeFeature
  }, [])

  /**
   * Çakışan feature listesini tıklanan ekran koordinatında açar.
   * Menü createPortal ile document.body'ye enjekte edildiği için
   * menuPosition tarayıcı clientX/clientY (fixed) değerlerini taşır.
   */
  const openOverlapMenu = useCallback((features, screenPosition, coordinate) => {
    overlapClickCoordinateRef.current = coordinate

    const clamped = clampOverlapMenuPosition(
      screenPosition.x,
      screenPosition.y,
      window.innerWidth,
      window.innerHeight,
    )

    setOverlappingFeatures(features)
    setMenuPosition(clamped)
    setIsOverlappingOpen(true)
  }, [])

  /**
   * Tek bir feature seçildiğinde öznitelik popup'ını açan orijinal tıklama akışı.
   * Harita tıklaması ve çakışma menüsü kart seçimi bu fonksiyonu paylaşır.
   */
  const processFeatureClick = useCallback((feature, coordinate) => {
    if (!feature) {
      hideAttributeOverlay()
      closeOverlapMenu()
      return
    }

    let targetFeature = resolvePopupFeature(feature)
    if (!targetFeature) {
      if (isClusterFeature(feature)) {
        console.debug('Kümeye tıklandı:', feature.get('features')?.length ?? 0, 'nokta')
      }
      return
    }

    const activeFeature = promoteWmsFeatureToActiveLayer(targetFeature)
    selectedFeatureRef.current = activeFeature

    const selectedCollection = selectInteractionRef.current?.getFeatures()
    selectedCollection?.clear()
    selectedCollection?.push(activeFeature)

    const geometryType = normalizePopupGeometryType(
      activeFeature.get('geometryType') || activeFeature.getGeometry()?.getType(),
    )

    // Görünüm menüsünde gizlenen türler tıklanamaz (POI / ulaşım katmanları her zaman tıklanabilir)
    if (
      !activeFeature.get('isPoi')
      && !activeFeature.get('isTransportRoute')
      && !activeFeature.get('isTransportStation')
      && !activeFeature.get('isOsrmRoute')
      && !isGeometryTypeVisible(geometryType, layerVisibilityRef.current)
    ) {
      hideAttributeOverlay()
      return
    }

    closeOverlapMenu()

    // Geçici analiz poligonu — envanter değil; özel analiz popup'ı açılır
    if (activeFeature.get('isTemporary')) {
      const wkt = activeFeature.get('analysisWkt')
      if (wkt) {
        analyzeTemporaryWkt(wkt).then((analysis) => {
          if (!analysis) return
          showAttributeOverlay(
            {
              ...analysis,
              isTemporary: true,
              analysisWkt: wkt,
              analysisLocalId: activeFeature.get('analysisLocalId'),
              name: activeFeature.get('name') || analysis.name,
              color: activeFeature.get('color') || analysis.color,
              geometryType: 'Polygon',
            },
            coordinate,
            activeFeature,
          )
        })
      }
      return
    }

    // POI (Point of Interest) — kategori yolu ve mesai saatleri
    if (activeFeature.get('isPoi')) {
      const categoryName = activeFeature.get('categoryName') || ''
      const categoryPath = activeFeature.get('categoryPath') || categoryName || '—'
      showAttributeOverlay(
        {
          isPoi: true,
          poiId: activeFeature.get('poiId'),
          userId: activeFeature.get('userId'),
          name: activeFeature.get('name') || '-',
          categoryPath,
          categoryName,
          workingHours: activeFeature.get('workingHours') || '—',
          geometryType: 'Point',
          color: activeFeature.get('color') || resolvePoiCategoryColor(categoryName, categoryPath),
          categoryId: activeFeature.get('categoryId'),
          wkt: (() => {
            try {
              const geom = activeFeature.getGeometry()
              return geom
                ? wktFormat.writeGeometry(geom.clone().transform('EPSG:3857', 'EPSG:4326'))
                : ''
            } catch {
              return ''
            }
          })(),
        },
        coordinate,
        activeFeature,
      )
      return
    }

    if (activeFeature.get('isTransportRoute') || activeFeature.get('isOsrmRoute')) {
      const routeId = activeFeature.get('routeId')
      if (routeId) openRouteEditPopup(routeId)
      return
    }

    if (activeFeature.get('isTransportStation')) {
      const routeId = activeFeature.get('routeId')
      if (routeId) openRouteEditPopup(routeId)
      return
    }

    const drawingId = activeFeature.get('drawingId') || activeFeature.get('polygonId')

    if (!drawingId) {
      hideAttributeOverlay()
      return
    }

    if (geometryType === 'Polygon') {
      fetchPolygonAnalysis(drawingId).then((analysis) => {
        if (analysis) {
          showAttributeOverlay(
            { ...analysis, geometryType: 'Polygon' },
            coordinate,
            activeFeature,
          )
        }
      })
      return
    }

    // Nokta ve çizgi — envanter analizi yok; yalnızca öznitelik detayı
    showAttributeOverlay(
      buildAttributeDetailFromDrawing({
        id: drawingId,
        name: activeFeature.get('name'),
        color: activeFeature.get('color'),
        geometryType,
      }),
      coordinate,
      activeFeature,
    )
  }, [closeOverlapMenu, openRouteEditPopup, promoteWmsFeatureToActiveLayer, showAttributeOverlay])

  /**
   * Çakışma menüsündeki küçük karta tıklanınca seçilen feature için orijinal akışı tetikler.
   * stopPropagation/preventDefault ile olayın haritaya sızması engellenir;
   * portal DOM'u kapandıktan sonra processFeatureClick bir sonraki frame'de çalışır.
   */
  const handleOverlapSelection = useCallback((event, feature) => {
    event.stopPropagation()
    event.preventDefault()

    const coordinate = overlapClickCoordinateRef.current
    closeOverlapMenu()

    if (!coordinate) return

    // OpenLayers DOM güncellemesi ile React portal temizliğinin çakışmaması için ertele
    requestAnimationFrame(() => {
      processFeatureClickRef.current?.(feature, coordinate)
    })
  }, [closeOverlapMenu])

  // Map init effect'inin güncel tıklama fonksiyonlarına erişmesi için ref köprüsü
  useEffect(() => {
    processFeatureClickRef.current = processFeatureClick
    showAttributeOverlayRef.current = showAttributeOverlay
    openOverlapMenuRef.current = openOverlapMenu
    closeOverlapMenuRef.current = closeOverlapMenu
  }, [processFeatureClick, showAttributeOverlay, openOverlapMenu, closeOverlapMenu])

  // Çakışma menüsü açıkken dışarı tıklanınca kapat
  useEffect(() => {
    if (!isOverlappingOpen) return undefined

    const handleClickOutside = (event) => {
      if (overlapMenuRef.current && !overlapMenuRef.current.contains(event.target)) {
        closeOverlapMenu()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOverlappingOpen, closeOverlapMenu])

  // Kalem butonuna basıldığında düzenleme moduna geç; mevcut isim/renk form alanlarına doldurulur
  const handleStartEditing = () => {
    if (!attributeDetail) return
    setEditName(attributeDetail.name || '-')
    setEditColor(attributeDetail.color || DEFAULT_DRAWING_COLOR)
    setIsEditing(true)
  }

  const handleCancelEditing = () => {
    setIsEditing(false)
  }

  // Düzenleme modunda kaydet: backend PUT + harita feature stilini anlık güncelle
  const handleSaveAttributeEdit = async () => {
    if (!attributeDetail?.id || !attributeDetail?.geometryType) return

    setIsUpdating(true)

    const savedName = editName.trim() || '-'
    const savedColor = editColor || DEFAULT_DRAWING_COLOR

    const { success } = await updateGeometryAttributes(
      attributeDetail.id,
      attributeDetail.geometryType,
      savedName,
      savedColor,
    )

    if (success) {
      const feature = selectedFeatureRef.current
      if (feature) {
        feature.set('name', savedName)
        feature.set('color', savedColor)
        applyFeatureStyle(feature)
      }

      setAttributeDetail((prev) => (prev ? { ...prev, name: savedName, color: savedColor } : prev))
      setIsEditing(false)
      clearPromotedDrawingFeatures(vectorSourceRef.current)
      // Güncelleme WMS görüntüsüne ve arşiv listesine yansısın
      syncDrawingLayersAfterMutation()
    }

    setIsUpdating(false)
  }

  // Ref'ler güncel kalsın — map init içindeki closure'lar isMoveModeActiveRef üzerinden okur
  useEffect(() => {
    isMoveModeActiveRef.current = isMoveModeActive
  }, [isMoveModeActive])

  // Auto-pan setInterval döngüsünü durdurur
  const stopAutoPan = () => {
    if (autoPanIntervalRef.current) {
      clearInterval(autoPanIntervalRef.current)
      autoPanIntervalRef.current = null
    }
  }

  // Nokta/çizgi/poligon geometrisini taşıma öncesi haline geri yükler (iptal / sağ tık)
  const restoreFeatureGeometry = (feature) => {
    if (!feature || !originalGeometryRef.current) return
    feature.setGeometry(originalGeometryRef.current.clone())
  }

  /**
   * Taşıma modu bittiğinde highlight stilini kaldırır ve feature'ı varsayılan görünüme döndürür.
   * setStyle(undefined) ile feature'a özel stil temizlenir; changed() ile katman yeniden çizilir.
   */
  const resetFeatureStyleAfterMove = (feature) => {
    if (!feature) return

    // Feature'a özel taşıma stili kaldırılır — katman stil fonksiyonu devreye girer
    feature.setStyle(undefined)
    applyFeatureStyle(feature)

    // OpenLayers'a geometri/stil değiştiğini bildir; highlight anında kaybolur
    feature.changed()
    vectorSourceRef.current?.changed()
    vectorLayerRef.current?.changed()

    // Seçili feature referansı temizlenir (Select interaction yerine ref tabanlı seçim)
    if (selectedFeatureRef.current === feature) {
      selectedFeatureRef.current = null
    }
  }

  // Sürükleme modundan çık: etkileşimleri kaldır, stilleri normale döndür, arayüzü göster
  const exitMoveMode = ({ keepNewPosition = false } = {}) => {
    const feature = movingFeatureRef.current
    stopAutoPan()
    isDraggingPointRef.current = false

    const map = mapInstanceRef.current
    if (map && translateInteractionRef.current) {
      map.removeInteraction(translateInteractionRef.current)
      translateInteractionRef.current = null
    }

    // movingFeatureRef önce temizlenmeli — aksi halde applyFeatureStyle taşıma stilini tekrar uygular
    movingFeatureRef.current = null

    if (feature) {
      if (!keepNewPosition) {
        restoreFeatureGeometry(feature)
      }
      resetFeatureStyleAfterMove(feature)
    }

    originalGeometryRef.current = null
    originalStyleRef.current = null
    moveContextRef.current = null
    setIsMoveModeActive(false)
  }

  // Sağ tık ile sürükleme iptali
  const cancelMoveMode = () => {
    exitMoveMode({ keepNewPosition: false })
  }

  // "Konum Değiştir" — envanter çizimleri ve geçici analiz poligonları için taşıma modu
  const handleStartMoveMode = () => {
    const feature = selectedFeatureRef.current
    const detail = attributeDetail
    if (!feature || !detail) return

    const geometry = feature.getGeometry()
    if (!geometry) return

    // ── Geçici analiz poligonu: localStorage + analyze-temporary-wkt (DB'ye gitmez) ──
    if (detail.isTemporary && feature.get('isTemporary')) {
      originalGeometryRef.current = geometry.clone()
      movingFeatureRef.current = feature
      moveContextRef.current = {
        isTemporaryAnalysis: true,
        analysisLocalId: feature.get('analysisLocalId'),
        name: detail.name || feature.get('name') || '-',
        color: detail.color || feature.get('color') || DEFAULT_DRAWING_COLOR,
        geometryType: 'Polygon',
      }

      feature.setStyle(createMoveModeHighlightStyle(moveContextRef.current.color, 'Polygon'))
      hideAttributeOverlay()
      setFabOpen(false)
      setIsMoveModeActive(true)
      return
    }

    // ── Envanter çizimi: update-geometry endpoint'i ile DB güncellenir ──
    const allowedTypes = ['Point', 'LineString', 'Polygon']
    if (!detail.id || detail.isTemporary || !allowedTypes.includes(detail.geometryType)) return

    const geometryType = detail.geometryType

    originalGeometryRef.current = geometry.clone()
    originalStyleRef.current = feature.getStyle() ?? createFeatureStyle(
      feature.get('color') || DEFAULT_DRAWING_COLOR,
      geometryType,
    )
    movingFeatureRef.current = feature
    moveContextRef.current = {
      isTemporaryAnalysis: false,
      id: detail.id,
      name: detail.name || feature.get('name') || '-',
      color: detail.color || feature.get('color') || DEFAULT_DRAWING_COLOR,
      geometryType,
    }

    feature.setStyle(createMoveModeHighlightStyle(moveContextRef.current.color, geometryType))

    hideAttributeOverlay()
    setFabOpen(false)
    setIsMoveModeActive(true)
  }

  /** Geçici analiz poligonunu haritadan ve localStorage'dan siler — envanter endpoint'i çağrılmaz */
  const handleDeleteAnalysis = () => {
    const feature = selectedFeatureRef.current
    const localId = feature?.get('analysisLocalId') || attributeDetail?.analysisLocalId
    const vectorSource = vectorSourceRef.current

    // Bu analizden haritaya çağrılmış envanterleri de temizle
    if (vectorSource && localId) {
      clearAnalysisLoadedInventory(vectorSource, localId)
    }

    if (feature && vectorSource) {
      vectorSource.removeFeature(feature)
    }
    if (localId) {
      removeTemporaryAnalysis(localId)
    }
    hideAttributeOverlay()
    setIsDeleteAnalysisConfirmOpen(false)
  }

  /** Kaydedilmiş POI'yi soft-delete eder ve harita/arşivden kaldırır */
  const handleConfirmDeletePoi = async () => {
    const feature = selectedFeatureRef.current
    const poiId = attributeDetail?.poiId || feature?.get('poiId')
    const userId = Number(localStorage.getItem('userId'))

    if (!poiId || !userId) {
      setIsDeletePoiConfirmOpen(false)
      return
    }

    setIsDeletingPoi(true)
    try {
      await deletePoi(poiId, userId)
      removeActivePoiId(poiId)
      const poiSource = poiSourceRef.current
      if (feature && poiSource) {
        poiSource.removeFeature(feature)
      } else if (poiSource) {
        const match = poiSource.getFeatures().find((f) => f.get('poiId') === poiId)
        if (match) poiSource.removeFeature(match)
      }
      hideAttributeOverlay()
      refreshArchiveListRef.current?.()
      heatmapPoiCacheRef.current = null
      setHeatmapRebuildToken((n) => n + 1)
      toast.success('POI silindi.')
      setIsDeletePoiConfirmOpen(false)
    } catch (err) {
      toast.error(err.message || 'POI silinemedi.')
    } finally {
      setIsDeletingPoi(false)
    }
  }

  useEffect(() => {
    isMoveModeActiveRef.current = isMoveModeActive
  }, [isMoveModeActive])

  /**
   * Analiz / envanter popup'ındaki butona basılınca kesişen çizimleri haritaya ekler.
   * Geçici analiz → get-*-by-wkt (sessionId ile oturuma bağlanır, F5 sonrası kalır).
   * Kayıtlı poligon → get-*-inside endpoint'i kullanılır.
   */
  const handleLoadInventoryToMap = async (inventoryType) => {
    const vectorSource = vectorSourceRef.current
    if (!vectorSource) return

    setLoadingInventoryType(inventoryType)

    try {
      let drawings = []
      const analysisLocalId = attributeDetail?.isTemporary ? attributeDetail.analysisLocalId : null

      if (attributeDetail?.isTemporary && attributeDetail?.analysisWkt) {
        // Analiz poligonunun güncel WKT'si ile kesişen envanter — DB'ye kaydedilmez
        drawings = await fetchInventoryByWkt(attributeDetail.analysisWkt, inventoryType)
      } else {
        const polygonId = attributeDetail?.id
        if (!polygonId) return
        drawings = await fetchInventoryInsidePolygon(polygonId, inventoryType)
      }

      // WKT reader ile feature'a dönüştürülüp vectorSource'a eklenir; analiz kaynaklı ise etiketlenir
      const addedCount = addInventoryDrawingsToMap(vectorSource, drawings, analysisLocalId)

      drawings.forEach((drawing) => {
        const feature = findFeatureOnMap(vectorSource, drawing)
        if (feature) applyFeatureStyle(feature)
      })

      console.log(`${addedCount} adet ${inventoryType} envanteri haritaya eklendi.`)
    } finally {
      setLoadingInventoryType(null)
    }
  }

  // Analiz poligonu popup'ında gösterilecek tıklanabilir envanter butonları (0 olanlar pasif)
  const analysisInventoryActionItems = attributeDetail?.isTemporary
    ? [
        {
          key: 'points',
          count: attributeDetail.encounteredPointCount ?? 0,
          label: 'Nokta',
          inventoryType: 'points',
          loadable: true,
        },
        {
          key: 'lines',
          count: attributeDetail.encounteredLineCount ?? 0,
          label: 'Çizgi',
          inventoryType: 'lines',
          loadable: true,
        },
        {
          key: 'polygons',
          count: attributeDetail.encounteredPolygonCount ?? 0,
          label: 'Poligon',
          inventoryType: 'polygons',
          loadable: true,
        },
        {
          key: 'pois',
          count: attributeDetail.encounteredPoiCount ?? 0,
          label: 'POI',
          inventoryType: 'pois',
          loadable: false,
        },
      ]
    : []

  // Popup'ta gösterilecek envanter butonları — sayısı 0 olanlar listeden çıkarılır
  const inventoryActionItems = attributeDetail
    ? [
        {
          key: 'points',
          count: attributeDetail.encounteredPointCount ?? 0,
          label: 'Nokta',
          inventoryType: 'points',
          loadable: true,
        },
        {
          key: 'lines',
          count: attributeDetail.encounteredLineCount ?? 0,
          label: 'Çizgi',
          inventoryType: 'lines',
          loadable: true,
        },
        {
          key: 'polygons',
          count: attributeDetail.encounteredPolygonCount ?? 0,
          label: 'Poligon',
          inventoryType: 'polygons',
          loadable: true,
        },
        {
          key: 'pois',
          count: attributeDetail.encounteredPoiCount ?? 0,
          label: 'POI',
          inventoryType: 'pois',
          loadable: false,
        },
      ].filter((item) => item.count > 0)
    : []

  // Poligon tıklandığında veya listeden seçildiğinde analiz endpoint'ini çağır
  const analyzeAndShowPolygon = async (polygonId, coordinate, feature = null) => {
    const analysis = await fetchPolygonAnalysis(polygonId)
    if (analysis) {
      showAttributeOverlay(
        { ...analysis, geometryType: 'Polygon' },
        coordinate,
        feature,
      )
    }
  }

  const buildSpatialQuerySourceFromFeature = useCallback((feature, detail) => {
    if (!feature) return null

    let geometry = feature.getGeometry()?.clone()
    if (!geometry) return null

    if (feature.get('isTemporary') && detail?.analysisWkt) {
      geometry = wktFormat.readGeometry(detail.analysisWkt, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857',
      })
    }

    const wkt = cleanWktString(wktFormat.writeGeometry(geometry))
    const geometryType = normalizePopupGeometryType(
      detail?.geometryType
        || feature.get('geometryType')
        || geometry.getType(),
    )

    return {
      wkt,
      geometryType,
      name: detail?.name || feature.get('name') || 'Seçili Geometri',
    }
  }, [])

  const handleOpenSpatialQuery = useCallback(() => {
    const feature = selectedFeatureRef.current
    const source = buildSpatialQuerySourceFromFeature(feature, attributeDetailRef.current)
    if (!source?.wkt) return

    hideAttributeOverlay()
    setSpatialQuerySource(source)
    setSpatialQueryMapViewHidden(false)
    setSpatialQueryOpen(true)
  }, [buildSpatialQuerySourceFromFeature])

  const handleCloseSpatialQuery = useCallback(() => {
    setSpatialQueryOpen(false)
    setSpatialQueryMapViewHidden(false)
    setSpatialQuerySource(null)
    setIsMapViewMode(false)
    analysisResultsSourceRef.current?.clear()
    analysisResultsLayerRef.current?.setVisible(false)
  }, [setIsMapViewMode])

  const enterSpatialQueryMapView = useCallback((geoJson) => {
    const map = mapInstanceRef.current
    const source = analysisResultsSourceRef.current
    const layer = analysisResultsLayerRef.current
    if (!map || !source || !layer || !geoJson?.features?.length) return

    setSpatialQueryMapViewHidden(true)
    setIsMapViewMode(true)
    setFabOpen(false)
    setAnalysisMenuOpen(false)
    setSidebarOpen(false)
    hideAttributeOverlay()
    closeOverlapMenu()

    source.clear()
    const features = geoJsonToOlFeatures(geoJson)
    if (features.length > 0) {
      source.addFeatures(features)
    }
    layer.setVisible(true)
    source.changed()
    layer.changed()

    const extent = source.getExtent()
    if (extent && extent.every((value) => Number.isFinite(value))) {
      map.getView().fit(extent, {
        padding: [100, 60, 60, 60],
        maxZoom: 18,
        duration: 450,
      })
    }
  }, [closeOverlapMenu, setIsMapViewMode, setSidebarOpen])

  const exitSpatialQueryMapView = useCallback(() => {
    analysisResultsSourceRef.current?.clear()
    analysisResultsLayerRef.current?.setVisible(false)
    setIsMapViewMode(false)
    setSpatialQueryMapViewHidden(false)
  }, [setIsMapViewMode])

  // Seri durak ekleme / eski Shift dinleyicilerini kaldırır
  const detachSerialStationListeners = () => {
    if (routeSerialClickTimerRef.current != null) {
      window.clearTimeout(routeSerialClickTimerRef.current)
      routeSerialClickTimerRef.current = null
    }
    const keys = routeSerialListenerKeysRef.current
    if (Array.isArray(keys) && keys.length > 0) {
      keys.forEach((key) => unByKey(key))
      routeSerialListenerKeysRef.current = []
    }
    const legacyKey = routeShiftListenerKeyRef.current
    if (legacyKey) {
      unByKey(legacyKey)
      routeShiftListenerKeyRef.current = null
    }
  }

  const stopDrawing = () => {
    detachSerialStationListeners()
    const map = mapInstanceRef.current
    if (map && drawInteractionRef.current) {
      map.removeInteraction(drawInteractionRef.current)
      drawInteractionRef.current = null
    }
    isDrawingActiveRef.current = false
    setIsCurrentlyDrawing(false)
  }

  /**
   * Çizim aracını tamamen bırakır — sağ tık iptali veya araç değişiminde kullanılır.
   * Yarım kalan sketch abortDrawing ile temizlenir; buton vurgusu anında söner.
   */
  const clearRouteDraftLayer = useCallback(() => {
    routeDraftSourceRef.current?.clear()
  }, [])

  /** Yeni hat oluştururken OSRM LineString'i taslak katmana çizer. */
  const previewDraftOsrmRoute = useCallback((geometry, routeColor) => {
    const source = routeDraftSourceRef.current
    const map = mapInstanceRef.current
    if (!source || !geometry?.coordinates?.length) return

    source.getFeatures()
      .filter((feature) => feature.get('isDraftOsrm'))
      .forEach((feature) => source.removeFeature(feature))

    const coords3857 = geometry.coordinates.map((coord) => fromLonLat(coord))
    const feature = new Feature({
      geometry: new LineString(coords3857),
    })
    feature.set('isDraftOsrm', true)
    feature.set('routeColor', routeColor || '#8b5cf6')
    source.addFeature(feature)

    const extent = feature.getGeometry()?.getExtent()
    if (map && extent && extent.every(Number.isFinite)) {
      map.getView().fit(extent, {
        padding: [80, 80, 80, 80],
        maxZoom: 16,
        duration: 600,
        easing: easeOut,
      })
    }
  }, [])

  const cancelActiveDrawTool = useCallback(() => {
    const map = mapInstanceRef.current
    const draw = drawInteractionRef.current
    if (map && draw) {
      draw.abortDrawing()
      map.removeInteraction(draw)
      drawInteractionRef.current = null
    }
    isDrawingActiveRef.current = false
    setIsCurrentlyDrawing(false)
    setActiveTool(null)

    if (isRouteDrawingModeRef.current) {
      detachSerialStationListeners()
      isRouteDrawingModeRef.current = false
      clearRouteDraftLayer()
      setTempStations([])
      setIsRouteDrawingMode(false)
      finishSerialStationModeRef.current = null
      toast.dismiss('route-draw-hint')
    }

    // Konum Analizi çizimi iptal edildiyse modalı geri getir
    if (locationAnalysisDrawActiveRef.current) {
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
    }

    if (isSingleStationAddModeRef.current) {
      if (map && snapInteractionRef.current) {
        map.removeInteraction(snapInteractionRef.current)
        snapInteractionRef.current = null
      }
      singleStationDrawSourceRef.current?.clear()
      transportSnapSourceRef.current?.clear()
      isSingleStationAddModeRef.current = false
      setIsSingleStationAddMode(false)
      transportManagementCancelRef.current?.()
    }
  }, [clearRouteDraftLayer])

  /**
   * Aktif OpenLayers Draw sketch'inden son köşeyi geri alır.
   *
   * - 2+ köşe varsa: removeLastPoint() ile yalnızca son köşe silinir.
   * - 1 köşe (başlangıç) kaldıysa: abortDrawing() ile sketch temizlenir.
   *
   * Not: Bu fonksiyon harita View'ını veya imleci hareket ettirmez;
   * yalnızca Draw etkileşiminin geçici sketch geometrisine müdahale eder.
   */
  const undoLastSketchPoint = useCallback(() => {
    const draw = drawInteractionRef.current
    if (!draw) return

    // OpenLayers Draw içindeki anlık sketch feature'ı (çizim bitmeden önceki geçici geometri)
    const sketchFeature = draw.sketchFeature_
    const sketchGeometry = sketchFeature?.getGeometry?.()
    if (!sketchGeometry) return

    const geometryType = sketchGeometry.getType()
    let validVertexCount = 0

    if (geometryType === 'Polygon') {
      // Polygon'da ilk ring'in son koordinatı kapanış için ilk koordinatın tekrarıdır.
      // Bu nedenle gerçek köşe sayısı için son eleman düşülür.
      const ring = sketchGeometry.getCoordinates()?.[0] ?? []
      validVertexCount = Math.max(0, ring.length - 1)
    } else if (geometryType === 'LineString') {
      validVertexCount = sketchGeometry.getCoordinates()?.length ?? 0
    } else {
      // Point / Circle gibi diğer türlerde güvenli varsayılan
      validVertexCount = sketchGeometry.getCoordinates() ? 1 : 0
    }

    if (validVertexCount > 1) {
      draw.removeLastPoint()
      // OpenLayers bazen removeLastPoint sonrası bir sonraki pointermove'u bekler (lazy render).
      // Bu çağrı canvas'ı aynı frame içinde yeniden çizdirerek köşe silmeyi anında görünür yapar.
      const map = mapInstanceRef.current
      map?.render()

      // Bazı tarayıcı/sürücü kombinasyonlarında render() tek başına gecikebilir.
      // Bu durumda viewport'a sentetik pointermove gönderip renderer'ı kesin tetikleriz.
      const viewport = map?.getViewport()
      if (viewport) {
        viewport.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
      }
      return
    }

    // Tek köşe kaldığında sketch tamamen temizlenir; interaction aktif kaldığı için
    // kullanıcı çizim aracını elinde tutmaya devam eder.
    draw.abortDrawing()
    setIsCurrentlyDrawing(false)
  }, [])

  useEffect(() => {
    if (!mapRef.current) return

    const vectorSource = new VectorSource()
    const vectorLayer = new VectorLayer({
      source: vectorSource,
      zIndex: 10,
      // Katman stil fonksiyonu — feature'a özel stil yoksa bu çalışır.
      // Görünüm menüsünde kapatılan türler EMPTY_STYLE ile gizlenir.
      style: (feature) => {
        const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
        if (!isGeometryTypeVisible(geometryType, layerVisibilityRef.current)) {
          return EMPTY_STYLE
        }
        return getFeatureStyle(feature)
      },
    })
    vectorSourceRef.current = vectorSource
    vectorLayerRef.current = vectorLayer

    // POI hibrit katmanları — uzak zoom WMS, yakın zoom WFS (vektör)
    const poiSource = new VectorSource()
    const poiWfsLayer = new VectorLayer({
      source: poiSource,
      zIndex: 12,
      minZoom: POI_WFS_MIN_ZOOM,
      visible: false,
      declutter: true,
      style: (feature) => createPoiPointStyle(
        feature.get('categoryName') || '',
        feature.get('categoryPath') || '',
        feature.get('name') || feature.get('Name') || '',
      ),
    })
    poiSourceRef.current = poiSource
    poiLayerRef.current = poiWfsLayer

    const poiWmsSource = new TileWMS({
      url: GEOSERVER_WMS_URL,
      params: {
        LAYERS: GEOSERVER_WMS_LAYER_POI,
        TILED: true,
        FORMAT: 'image/png',
        TRANSPARENT: true,
      },
      serverType: 'geoserver',
      crossOrigin: 'anonymous',
      transition: 0,
    })
    const poiWmsLayer = new TileLayer({
      source: poiWmsSource,
      zIndex: 15,
      visible: false,
      maxZoom: POI_WMS_MAX_ZOOM,
    })
    poiWmsSourceRef.current = poiWmsSource
    poiWmsLayerRef.current = poiWmsLayer

    // Kullanıcının erişim yetkisi olan coğrafi alan sınırları — izole, hafif saydam katman.
    // "Temizle" bu katmanı ETKİLEMEZ; yalnızca kullanıcının geçici çizimleri (vectorSource) silinir.
    const boundarySource = new VectorSource()
    const boundaryLayer = new VectorLayer({
      source: boundarySource,
      zIndex: 2,
      // Alttaki uydu/sokak görünümünü bozmayan çok hafif saydam sınır stili
      style: new Style({
        stroke: new Stroke({ color: '#3b82f6', width: 2 }),
        fill: new Fill({ color: 'rgba(59, 130, 246, 0.1)' }),
      }),
    })
    boundarySourceRef.current = boundarySource
    boundaryLayerRef.current = boundaryLayer
    // Sınırların yüklenip yüklenmeyeceği (geofence uygulanıp uygulanmayacağı) yetki effect'inde belirlenir.

    // GeoServer WMS katmanı — ImageWMS tek resim isteğiyle tile fırtınasını önler.
    // CQL_FILTER ile yalnızca giriş yapmış kullanıcının verileri gösterilir.
    const wmsParams = { LAYERS: GEOSERVER_WMS_LAYERS }
    const wmsCqlFilter = buildWmsUserCqlFilter(localStorage.getItem('userId'))
    if (wmsCqlFilter) {
      wmsParams.CQL_FILTER = wmsCqlFilter
    }

    const wmsSource = new ImageWMS({
      url: GEOSERVER_WMS_URL,
      params: wmsParams,
      serverType: 'geoserver',
      ratio: 1,
      crossOrigin: 'anonymous',
    })
    const wmsLayer = new ImageLayer({
      source: wmsSource,
      zIndex: 1,
      visible: false,
      maxZoom: WMS_MAX_ZOOM,
    })
    wmsSourceRef.current = wmsSource
    wmsLayerRef.current = wmsLayer

    // Genel ısı haritası — VectorSource + Heatmap (çizimler + POI, görünüm filtreli)
    const heatmapVectorSource = new VectorSource()
    const heatmapLayer = new Heatmap({
      source: heatmapVectorSource,
      blur: 15,
      radius: 15,
      weight: (feature) => {
        const raw = Number(feature.get('weight'))
        if (!Number.isFinite(raw)) return 1
        return Math.min(1, Math.max(0, raw))
      },
      zIndex: 3,
      visible: false,
    })
    heatmapSourceRef.current = heatmapVectorSource
    heatmapLayerRef.current = heatmapLayer

    // WMS yenileme — ref üzerinden; React effect bağımlılığına gerek kalmaz.
    // 300ms debounce ile ardışık updateParams çağrıları tarayıcıyı kilitlemez.
    refreshWmsLayersRef.current = () => {
      const source = wmsSourceRef.current
      if (!source) return

      const now = Date.now()
      if (now - lastWmsRefreshAtRef.current < 300) return
      lastWmsRefreshAtRef.current = now

      source.updateParams({ TIME: String(now) })
    }

    // GeoServer WFS vektör katmanı — zoom ≥14.5 iken bbox stratejisiyle otomatik yüklenir.
    const wfsPointSource = new VectorSource()
    wfsPointSourceRef.current = wfsPointSource

    const wfsVectorSource = new VectorSource({
      strategy: bboxStrategy,
      loader: (extent, resolution, projection, success, failure) => {
        if (!isWmsVisibleRef.current || isHeatmapActiveRef.current) {
          success([])
          return
        }

        const visibility = layerVisibilityRef.current
        if (!visibility.showPoints && !visibility.showLines && !visibility.showPolygons) {
          success([])
          return
        }

        const userId = localStorage.getItem('userId')
        if (!userId) {
          success([])
          return
        }

        const [minX, minY, maxX, maxY] = extent

        fetchFeaturesAtBbox(Number(userId), { minX, minY, maxX, maxY })
          .then((geoJson) => {
            const features = serverGeoJsonToFeatures(geoJson)
            if (features && features.length > 0) {
              distributeWfsFeatures(
                wfsVectorSource,
                wfsPointSource,
                features,
                isClusteringEnabledRef.current,
              )
            }
            success(features)
          })
          .catch((err) => {
            console.error('WFS BBOX yükleme hatası:', err)
            wfsVectorSource.removeLoadedExtent(extent)
            failure()
          })
      },
    })
    const wfsVectorLayer = new VectorLayer({
      source: wfsVectorSource,
      zIndex: 5,
      minZoom: WFS_MIN_ZOOM,
      visible: false,
      style: (feature) => getWfsVectorLayerStyle(feature, layerVisibilityRef.current),
    })
    wfsVectorSourceRef.current = wfsVectorSource
    wfsVectorLayerRef.current = wfsVectorLayer

    const wfsClusterSource = new Cluster({
      distance: 40,
      source: wfsPointSource,
    })
    const wfsClusterLayer = new VectorLayer({
      source: wfsClusterSource,
      zIndex: 6,
      minZoom: WFS_MIN_ZOOM,
      visible: false,
      style: (feature) => getWfsClusterStyle(feature, layerVisibilityRef.current),
    })
    wfsClusterSourceRef.current = wfsClusterSource
    wfsClusterLayerRef.current = wfsClusterLayer

    refreshWfsLayersRef.current = () => {
      const vectorSource = wfsVectorSourceRef.current
      const pointSource = wfsPointSourceRef.current
      if (!vectorSource) return
      vectorSource.clear()
      pointSource?.clear()
      vectorSource.refresh()
    }

    // Kopyala-yapıştır önizleme katmanı — ana vektör katmanının üstünde, yarı saydam ghost şekil
    const copyPreviewSource = new VectorSource()
    const copyPreviewLayer = new VectorLayer({
      source: copyPreviewSource,
      style: (feature) => {
        const color = feature.get('color') || DEFAULT_DRAWING_COLOR
        const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
        return createCopyPreviewStyle(color, geometryType)
      },
      zIndex: 20,
    })
    copyPreviewSourceRef.current = copyPreviewSource
    copyPreviewLayerRef.current = copyPreviewLayer

    const analysisResultsSource = new VectorSource()
    const analysisResultsLayer = new VectorLayer({
      source: analysisResultsSource,
      zIndex: 25,
      visible: false,
      style: (feature) => {
        const color = feature.get('color') || DEFAULT_DRAWING_COLOR
        const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
        return createFeatureStyle(color, geometryType)
      },
    })
    analysisResultsSourceRef.current = analysisResultsSource
    analysisResultsLayerRef.current = analysisResultsLayer

    // Konum Analizi suitability ısı haritası — ağırlıklı POI noktaları
    const suitabilityHeatmapSource = new VectorSource()
    const suitabilityHeatmapLayer = new Heatmap({
      source: suitabilityHeatmapSource,
      blur: 15,
      radius: 15,
      weight: (feature) => {
        const raw = Number(feature.get('weight'))
        if (!Number.isFinite(raw)) return 0
        return Math.min(1, Math.max(0, raw / 100))
      },
      zIndex: 28,
      visible: false,
    })
    suitabilityHeatmapSourceRef.current = suitabilityHeatmapSource
    suitabilityHeatmapLayerRef.current = suitabilityHeatmapLayer

    // Ulaşılabilirlik yüzeyi — sokağa snap'li topolojik ısı haritası (POI değil)
    const accessibilityHeatmapSource = new VectorSource()
    const accessibilityHeatmapLayer = new Heatmap({
      source: accessibilityHeatmapSource,
      blur: 35,
      radius: 25,
      gradient: ['#1e3a8a', '#2563eb', '#22c55e', '#fbbf24', '#f97316', '#ef4444'],
      weight: (feature) => {
        const raw = Number(feature.get('weight'))
        if (!Number.isFinite(raw)) return 0.1
        return Math.min(1, Math.max(0.1, raw))
      },
      zIndex: 29,
      visible: false,
    })
    accessibilityHeatmapSourceRef.current = accessibilityHeatmapSource
    accessibilityHeatmapLayerRef.current = accessibilityHeatmapLayer

    // Durak kapsamı (mavi bulut) + kör nokta (kırmızı alarm) — çifte ısı haritası
    const coverageHeatmapSource = new VectorSource()
    const coverageHeatmapLayer = new Heatmap({
      source: coverageHeatmapSource,
      blur: 15,
      radius: 12,
      opacity: 0.7,
      gradient: ['#00000000', '#0044ff', '#00ffff'],
      weight: () => 1,
      zIndex: 30,
      visible: false,
    })
    coverageHeatmapSourceRef.current = coverageHeatmapSource
    coverageHeatmapLayerRef.current = coverageHeatmapLayer

    const blindSpotHeatmapSource = new VectorSource()
    const blindSpotHeatmapLayer = new Heatmap({
      source: blindSpotHeatmapSource,
      blur: 12,
      radius: 10,
      gradient: ['#00000000', '#ff0000', '#ff8800', '#ffff00'],
      weight: () => 1,
      zIndex: 31,
      visible: false,
    })
    blindSpotHeatmapSourceRef.current = blindSpotHeatmapSource
    blindSpotHeatmapLayerRef.current = blindSpotHeatmapLayer

    bindCoverageHeatmapHandles({
      coverageSource: coverageHeatmapSource,
      coverageLayer: coverageHeatmapLayer,
      blindSpotSource: blindSpotHeatmapSource,
      blindSpotLayer: blindSpotHeatmapLayer,
    })

    // Ulaşım güzergahı taslak katmanı — seri durak noktaları
    const routeDraftSource = new VectorSource()
    const routeDraftLayer = new VectorLayer({
      source: routeDraftSource,
      zIndex: 25,
      style: (feature) => {
        if (feature.get('isDraftOsrm')) {
          const strokeColor = feature.get('routeColor') || '#8b5cf6'
          return new Style({
            stroke: new Stroke({ color: strokeColor, width: 5 }),
          })
        }
        if (feature.get('isRouteStation')) {
          const orderIndex = Number(feature.get('orderIndex') ?? 0)
          return createRouteDraftStationStyle(orderIndex)
        }
        return ROUTE_DRAFT_STATION_STYLE
      },
    })
    routeDraftSourceRef.current = routeDraftSource
    routeDraftLayerRef.current = routeDraftLayer

    // Duraklar — hibrit WMS ≤15, WFS ≥14.5 (manuel güzergah çizgisi yok)
    const transportWmsSource = new ImageWMS({
      url: GEOSERVER_WMS_URL,
      params: {
        LAYERS: GEOSERVER_WMS_LAYERS_TRANSPORT,
        TRANSPARENT: true,
        FORMAT: 'image/png',
      },
      serverType: 'geoserver',
      ratio: 1,
      crossOrigin: 'anonymous',
    })
    const transportWmsLayer = new ImageLayer({
      source: transportWmsSource,
      zIndex: 21,
      visible: false,
      maxZoom: WMS_MAX_ZOOM,
    })
    transportWmsSourceRef.current = transportWmsSource
    transportWmsLayerRef.current = transportWmsLayer

    const transportWfsSource = new VectorSource({
      strategy: bboxStrategy,
      loader: (extent, resolution, projection, success, failure) => {
        if (!isTransportVisibleRef.current) {
          success([])
          return
        }

        const [minX, minY, maxX, maxY] = extent
        const cqlFilter = `BBOX(geom, ${minX}, ${minY}, ${maxX}, ${maxY}, 'EPSG:3857')`

        fetchWfsFeaturesByCql(GEOSERVER_WMS_LAYER_TRANSPORT_STATIONS, cqlFilter, 200)
          .then((stationsJson) => {
            const features = transportGeoJsonToFeatures(stationsJson, 'station')
            const fresh = filterNewWfsFeatures(transportWfsSource, features)
            if (fresh.length > 0) {
              transportWfsSource.addFeatures(fresh)
            }
            success(features)
          })
          .catch((err) => {
            console.error('Ulaşım durak WFS BBOX yükleme hatası:', err)
            transportWfsSource.removeLoadedExtent(extent)
            failure()
          })
      },
    })
    const transportWfsLayer = new VectorLayer({
      source: transportWfsSource,
      zIndex: 22,
      visible: false,
      minZoom: WFS_MIN_ZOOM,
      style: (feature) => getTransportWfsLayerStyle(feature),
    })
    transportWfsSourceRef.current = transportWfsSource
    transportWfsLayerRef.current = transportWfsLayer

    // OSRM rotaları — aynı hibrit: WMS ≤15, WFS ≥14.5 (yön okları WFS stilinde)
    const osrmWmsSource = new ImageWMS({
      url: GEOSERVER_WMS_URL,
      params: {
        LAYERS: GEOSERVER_WMS_LAYER_TRANSPORT_OSRM,
        TRANSPARENT: true,
        FORMAT: 'image/png',
      },
      serverType: 'geoserver',
      ratio: 1,
      crossOrigin: 'anonymous',
    })
    const osrmWmsLayer = new ImageLayer({
      source: osrmWmsSource,
      zIndex: 23,
      visible: false,
      maxZoom: WMS_MAX_ZOOM,
    })
    osrmWmsSourceRef.current = osrmWmsSource
    osrmWmsLayerRef.current = osrmWmsLayer

    const osrmWfsSource = new VectorSource({
      strategy: bboxStrategy,
      loader: (extent, resolution, projection, success, failure) => {
        if (!isOsrmRoutesVisibleRef.current) {
          success([])
          return
        }

        const [minX, minY, maxX, maxY] = extent
        const cqlFilter = `BBOX(geom, ${minX}, ${minY}, ${maxX}, ${maxY}, 'EPSG:3857')`

        fetchWfsFeaturesByCql(GEOSERVER_WMS_LAYER_TRANSPORT_OSRM, cqlFilter, 200)
          .then((routesJson) => {
            const features = osrmGeoJsonToFeatures(routesJson)
            const fresh = filterNewWfsFeatures(osrmWfsSource, features)
            if (fresh.length > 0) {
              osrmWfsSource.addFeatures(fresh)
            }
            success(features)
          })
          .catch((err) => {
            console.error('OSRM WFS BBOX yükleme hatası:', err)
            osrmWfsSource.removeLoadedExtent(extent)
            failure()
          })
      },
    })
    const osrmWfsLayer = new VectorLayer({
      source: osrmWfsSource,
      zIndex: 24,
      visible: false,
      minZoom: WFS_MIN_ZOOM,
      style: (feature, resolution) => getOsrmRouteWfsLayerStyle(feature, resolution),
    })
    osrmWfsSourceRef.current = osrmWfsSource
    osrmWfsLayerRef.current = osrmWfsLayer

    // Canlı araç simülasyonu — Admin yayıncı + User izleyici (aynı katman)
    const simulationSource = new VectorSource()
    const simulationLayer = new VectorLayer({
      source: simulationSource,
      zIndex: 40,
      style: SIMULATION_VEHICLE_STYLE,
    })
    simulationSourceRef.current = simulationSource
    simulationLayerRef.current = simulationLayer

    // Yol tarifi — A/B marker + OSRM rota çizgileri
    const directionsMarkerSource = new VectorSource()
    const directionsMarkerLayer = new VectorLayer({
      source: directionsMarkerSource,
      zIndex: 45,
      style: (feature) => createDirectionsMarkerStyle(
        feature.get('directionsPoint') || 'waypoint',
        feature.get('directionsLabel') || '',
      ),
    })
    directionsMarkerSourceRef.current = directionsMarkerSource
    directionsMarkerLayerRef.current = directionsMarkerLayer

    const directionsRouteSource = new VectorSource()
    const directionsRouteLayer = new VectorLayer({
      source: directionsRouteSource,
      zIndex: 35,
      style: (feature) => (
        feature.get('directionsKind') === 'transit'
          ? DIRECTIONS_TRANSIT_STYLE
          : DIRECTIONS_WALK_STYLE
      ),
    })
    directionsRouteSourceRef.current = directionsRouteSource
    directionsRouteLayerRef.current = directionsRouteLayer

    const normalLayer = new TileLayer({
      source: new OSM(),
      visible: true,
      zIndex: 0,
    })

    const satelliteLayer = new TileLayer({
      source: new XYZ({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attributions: 'Tiles © Esri',
      }),
      visible: false,
      zIndex: 0,
    })

    const topographyLayer = new TileLayer({
      source: new XYZ({
        url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attributions: '© OpenTopoMap contributors',
      }),
      visible: false,
      zIndex: 0,
    })

    basemapLayersRef.current = {
      normal: normalLayer,
      satellite: satelliteLayer,
      topography: topographyLayer,
    }

    const map = new OLMap({
      target: mapRef.current,
      layers: [normalLayer, satelliteLayer, topographyLayer, wmsLayer, heatmapLayer, wfsVectorLayer, wfsClusterLayer, boundaryLayer, vectorLayer, poiWmsLayer, poiWfsLayer, copyPreviewLayer, analysisResultsLayer, suitabilityHeatmapLayer, accessibilityHeatmapLayer, coverageHeatmapLayer, blindSpotHeatmapLayer, transportWmsLayer, transportWfsLayer, osrmWmsLayer, osrmWfsLayer, directionsRouteLayer, routeDraftLayer, simulationLayer, directionsMarkerLayer],
      // Varsayılan +/- zoom kontrollerini kaldır — üst barın arkasından taşmayı önler
      controls: [],
      view: new View({
        center: TURKEY_CENTER,
        zoom: DEFAULT_ZOOM,
        maxZoom: MAP_MAX_ZOOM,
      }),
    })

    mapInstanceRef.current = map

    // Select / Modify — WFS ve oturum vektör katmanları üzerinde çalışır.
    // Otomatik tıklama seçimi kapalı; çakışma menüsü singleclick ile yönetilir.
    const selectInteraction = new Select({
      layers: [wfsVectorLayer, wfsClusterLayer, vectorLayer, poiWfsLayer, transportWfsLayer, osrmWfsLayer],
      hitTolerance: 5,
      condition: () => false,
    })
    const modifyInteraction = new Modify({
      features: selectInteraction.getFeatures(),
      condition: (mapEvent) => {
        if (isDrawingActiveRef.current || isMoveModeActiveRef.current || isCopyPastingRef.current) {
          return false
        }
        return createGeofenceInteractionCondition(
          permissionsRef,
          boundarySourceRef,
          () => toast.error('Bu alan yetkinizin dışındadır.', { id: 'geofence-denied' }),
        )(mapEvent)
      },
    })
    map.addInteraction(selectInteraction)
    map.addInteraction(modifyInteraction)
    selectInteractionRef.current = selectInteraction
    modifyInteractionRef.current = modifyInteraction

    // Öznitelik detayı için OpenLayers Overlay — poligon tıklanınca harita üzerinde açılır
    const attributeOverlay = new Overlay({
      element: attributePopupRef.current,
      positioning: 'bottom-center',
      stopEvent: true,
      offset: [0, -12],
    })
    map.addOverlay(attributeOverlay)
    attributeOverlayRef.current = attributeOverlay

    // Kayıtlı geometriler artık GeoServer WMS katmanından (yukarıda) resim olarak gelir;
    // .NET/JSON ile tek tek çekilip vektöre çizilmez. Vektör katmanı yalnızca devam eden çizim içindir.
    // Geçici analiz poligonları yalnızca localStorage'dan yüklenir — backend arşivine dahil değildir.
    loadTemporaryAnalysesOnMap(vectorSource)
    loadActiveSessionDrawingsOnMap(vectorSource)
    // Oturumda aktif tutulan POI'ler — F5 sonrası kalır; çıkış / Haritayı Temizle ile gider
    // POI katmanları Görünüm menüsünden açılır (isPoiVisible) — otomatik yükleme yok
    // loadPoiWfsFeatures isPoiVisible effect'inde çağrılır


    // Haritada feature tıklanınca öznitelik popup'ı veya çakışma menüsü açılır
    const openClickResultForFeatures = (uniqueFeatures, clickEvent) => {
      if (uniqueFeatures.length === 0) {
        hideAttributeOverlay()
        closeOverlapMenuRef.current?.()
        return
      }

      if (uniqueFeatures.length === 1) {
        processFeatureClickRef.current?.(uniqueFeatures[0], clickEvent.coordinate)
        return
      }

      hideAttributeOverlay()

      const originalEvent = clickEvent.originalEvent
      const screenPosition = {
        x: originalEvent?.clientX ?? 0,
        y: originalEvent?.clientY ?? 0,
      }

      requestAnimationFrame(() => {
        openOverlapMenuRef.current?.(uniqueFeatures, screenPosition, clickEvent.coordinate)
      })
    }

    const handleMapClick = async (event) => {
      // Shift + sol tık → StationAddPopup: YALNIZCA güzergah/durak çizim aracı aktifken
      if (isRouteDrawingModeRef.current && event.originalEvent?.shiftKey) {
        event.stopPropagation()
        if (
          canEditTransportRef.current
          && !isSingleStationAddModeRef.current
          && !stationAddPopupRef.current
          && !routeEditPopupRef.current
        ) {
          const coordinate = event.coordinate
          if (coordinate) {
            const allowed = isCoordinateAllowedForGeofence(
              coordinate,
              permissionsRef.current ?? [],
              boundarySourceRef.current,
            )
            if (!allowed) {
              toast.error('Bu alan yetkinizin dışındadır.', { id: 'geofence-denied' })
            } else {
              const geometry = new Point(coordinate).clone()
              geometry.transform('EPSG:3857', 'EPSG:4326')
              const stationWkt = wktFormat.writeGeometry(geometry)
              const [lon, lat] = toLonLat(coordinate)
              setStationAddPopup({
                stationWkt,
                coordinateLabel: `${lat.toFixed(5)}°, ${lon.toFixed(5)}°`,
              })
            }
          }
        }
        return
      }

      if (isHeatmapActiveRef.current) return

      // Yol tarifi / Ulaşılabilirlik — haritadan nokta seçimi
      if (selectingPointRef.current) {
        event.stopPropagation()
        const waypointId = selectingPointRef.current
        const coordinate = event.coordinate
        if (coordinate) {
          const [lon, lat] = toLonLat(coordinate)
          const point = { lat, lon }
          const label = `${lat.toFixed(5)}, ${lon.toFixed(5)}`

          if (waypointId === ACCESSIBILITY_START_ID) {
            setAnalysisStartPoint({ lat, lon, name: label })
            setSelectingPoint(null)
            toast.success('Analiz başlangıç noktası seçildi', {
              id: 'directions-picked',
            })
            return
          }

          setDirectionsWaypoints((items) => items.map((item) => (
            item.id === waypointId
              ? {
                  ...item,
                  coord: point,
                  searchText: label,
                  searchResults: [],
                  isSearching: false,
                }
              : item
          )))
          directionsRouteSourceRef.current?.clear()
          setSelectingPoint(null)
          toast.success('Rota noktası seçildi', {
            id: 'directions-picked',
          })
        }
        return
      }

      // Kopyala-yapıştır modunda sol tık yerleştirme ayrı dinleyicide işlenir
      if (isCopyPastingRef.current) return
      if (isMoveModeActiveRef.current) return

      // Seri durak modunda normal feature seçimini engelle
      if (isRouteDrawingModeRef.current) {
        event.stopPropagation()
        return
      }

      // Çizim aktifken (Draw) seçim ve çakışma menüsünü tamamen engelle
      const hasDrawInteraction = drawInteractionRef.current
        || isDrawingActiveRef.current
        || map.getInteractions().getArray().some((interaction) => interaction instanceof Draw)

      if (hasDrawInteraction) {
        event.stopPropagation()
        return
      }

      // Kayıt popup'ı veya kaydedilmemiş çizim varken arka plan tıklamalarını yok say
      if (isPopupOpenRef.current || isPoiPopupOpenRef.current || pendingFeatureRef.current) {
        return
      }
      if (routeEditPopupRef.current || stationAddPopupRef.current) {
        return
      }

      let uniqueFeatures = []

      // Tıklanabilirlik: yalnızca vektör katmanları (POI / çizim / ulaşım WFS).
      // WMS zoom'unda WFS katmanı minZoom nedeniyle hit vermez — ekstra zoom if'i yok.
      if (!isWmsVisibleRef.current) {
        const temporaryOnly = map.getFeaturesAtPixel(event.pixel, {
          layerFilter: (layer) => (
            layer === vectorLayer
            || layer === poiWfsLayer
            || layer === transportWfsLayer
            || layer === osrmWfsLayer
          ),
          hitTolerance: 5,
        }) ?? []
        uniqueFeatures = dedupeEligibleFeatures(
          filterEligibleClickFeatures(
            temporaryOnly.filter((feature) => (
              feature.get('isTemporary')
              || feature.get('isPoi')
              || feature.get('isTransportRoute')
              || feature.get('isTransportStation')
              || feature.get('isOsrmRoute')
            )),
            layerVisibilityRef.current,
          ),
        )
      } else {
        const featuresAtPixel = map.getFeaturesAtPixel(event.pixel, {
          layerFilter: (layer) => (
            layer === vectorLayer
            || layer === wfsVectorLayer
            || layer === wfsClusterLayer
            || layer === poiWfsLayer
            || layer === transportWfsLayer
            || layer === osrmWfsLayer
          ),
          hitTolerance: 8,
        }) ?? []

        uniqueFeatures = dedupeEligibleFeatures(
          filterEligibleClickFeatures(resolveClickFeatures(featuresAtPixel), layerVisibilityRef.current),
        )
      }

      openClickResultForFeatures(uniqueFeatures, event)
    }

    map.on('singleclick', handleMapClick)

    const handleContextMenu = (e) => {
      e.preventDefault()
      if (isMoveModeActiveRef.current) return
      // Kopyalama modunda sağ tık — ghost şekli iptal et
      if (isCopyPastingRef.current) {
        cancelCopyPasteRef.current?.()
        return
      }
      // Seri durak modunda sağ tık = işlemi bitir
      if (isRouteDrawingModeRef.current) {
        finishSerialStationModeRef.current?.()
        return
      }
      if (drawInteractionRef.current) {
        // Sağ tık: araç elden düşer, buton efekti ve kısayol kilidi sıfırlanır
        cancelDrawToolRef.current?.()
      }
    }

    const mapContainer = mapRef.current
    mapContainer.addEventListener('contextmenu', handleContextMenu)

    return () => {
      clearDrawMeasureOverlay()
      map.un('singleclick', handleMapClick)
      mapContainer.removeEventListener('contextmenu', handleContextMenu)
      map.setTarget(null)
      mapInstanceRef.current = null
      vectorSourceRef.current = null
      vectorLayerRef.current = null
      poiSourceRef.current = null
      poiLayerRef.current = null
      poiWmsLayerRef.current = null
      poiWmsSourceRef.current = null
      wfsVectorSourceRef.current = null
      wfsVectorLayerRef.current = null
      wfsPointSourceRef.current = null
      wfsClusterSourceRef.current = null
      wfsClusterLayerRef.current = null
      heatmapSourceRef.current = null
      heatmapLayerRef.current = null
      selectInteractionRef.current = null
      modifyInteractionRef.current = null
      drawInteractionRef.current = null
      basemapLayersRef.current = null
      attributeOverlayRef.current = null
      copyPreviewSourceRef.current = null
      copyPreviewLayerRef.current = null
      analysisResultsSourceRef.current = null
      analysisResultsLayerRef.current = null
      suitabilityHeatmapSourceRef.current = null
      suitabilityHeatmapLayerRef.current = null
      accessibilityHeatmapSourceRef.current = null
      accessibilityHeatmapLayerRef.current = null
      coverageHeatmapSourceRef.current = null
      coverageHeatmapLayerRef.current = null
      blindSpotHeatmapSourceRef.current = null
      blindSpotHeatmapLayerRef.current = null
      bindCoverageHeatmapHandles({})
      routeDraftSourceRef.current = null
      routeDraftLayerRef.current = null
      transportWmsSourceRef.current = null
      transportWmsLayerRef.current = null
      transportWfsSourceRef.current = null
      transportWfsLayerRef.current = null
      osrmWmsSourceRef.current = null
      osrmWmsLayerRef.current = null
      osrmWfsSourceRef.current = null
      osrmWfsLayerRef.current = null
      if (simulationRafRef.current != null) {
        cancelAnimationFrame(simulationRafRef.current)
        simulationRafRef.current = null
      }
      if (simulationBroadcastIntervalRef.current != null) {
        clearInterval(simulationBroadcastIntervalRef.current)
        simulationBroadcastIntervalRef.current = null
      }
      if (watchRafRef.current != null) {
        cancelAnimationFrame(watchRafRef.current)
        watchRafRef.current = null
      }
      simulationSourceRef.current = null
      simulationLayerRef.current = null
      simulationVehicleFeatureRef.current = null
      simulationLineRef.current = null
      directionsMarkerSourceRef.current = null
      directionsMarkerLayerRef.current = null
      directionsRouteSourceRef.current = null
      directionsRouteLayerRef.current = null
      copyPreviewFeatureRef.current = null
      copyBaseGeometryRef.current = null
      boundarySourceRef.current = null
      boundaryLayerRef.current = null
      wmsSourceRef.current = null
      wmsLayerRef.current = null
      refreshWmsLayersRef.current = () => {}
      refreshWfsLayersRef.current = () => {}
      geofenceConfigKeyRef.current = ''
    }
  }, [])

  useEffect(() => {
    const layers = basemapLayersRef.current
    if (!layers) return

    // Altlık harita katmanları birbirini dışlar — yalnızca seçili TileLayer görünür.
    // setVisible(true/false) OpenLayers'da katmanı anında gösterir/gizler; harita yeniden oluşturulmaz.
    layers.normal.setVisible(basemap === 'normal')
    layers.satellite.setVisible(basemap === 'satellite')
    layers.topography.setVisible(basemap === 'topography')
  }, [basemap])

  // WMS/WFS katman görünürlüğü — ısı haritası aktifken veya tüm geometri tipleri kapalıyken gizlenir
  useEffect(() => {
    const wmsLayer = wmsLayerRef.current
    const wfsLayer = wfsVectorLayerRef.current
    const wfsClusterLayer = wfsClusterLayerRef.current
    const wfsSource = wfsVectorSourceRef.current
    if (!wmsLayer) return

    const geometryVisibility = { showPoints, showLines, showPolygons }
    const anyGeometryVisible = showPoints || showLines || showPolygons
    const showDataLayers = !isHeatmapActive && isWmsVisible && anyGeometryVisible
    const useClustering = isClusteringEnabledRef.current

    wmsLayer.setVisible(showDataLayers)
    wfsLayer?.setVisible(showDataLayers)
    wfsClusterLayer?.setVisible(showDataLayers && useClustering && showPoints)

    if (showDataLayers) {
      applyWmsGeometryLayers(wmsSourceRef.current, geometryVisibility)
      wfsSource?.refresh()
    } else if (!isHeatmapActive) {
      hideAttributeOverlay()
      closeOverlapMenuRef.current?.()
      wfsSource?.clear()
      wfsPointSourceRef.current?.clear()
    }
  }, [isWmsVisible, isHeatmapActive, showPoints, showLines, showPolygons])

  // Isı haritası katmanı — arşivdeki TÜM çizimler + TÜM POI'ler; görünüm menüsü yalnızca filtre
  useEffect(() => {
    const heatmapLayer = heatmapLayerRef.current
    const heatmapSource = heatmapSourceRef.current
    if (!heatmapLayer || !heatmapSource) return undefined

    heatmapLayer.setVisible(isHeatmapActive)

    if (!isHeatmapActive) {
      heatmapSource.clear()
      return undefined
    }

    let cancelled = false

    const rebuild = async () => {
      const features = []
      const needDrawings = showPoints || showLines || showPolygons

      // Arşiv API — haritada yüklü olup olmamalarına bakılmaksızın tüm çizimler (her seferinde taze)
      if (needDrawings) {
        let drawings = []
        try {
          drawings = await fetchAllArchiveDrawings()
          heatmapDrawingsCacheRef.current = drawings
        } catch (error) {
          console.error('Isı haritası arşiv çizimleri yükleme hatası', error)
          drawings = []
        }
        if (cancelled) return

        for (const drawing of drawings) {
          const geometryType = drawing.geometryType ?? drawing.GeometryType
          if (isArchivePointType(geometryType) && !showPoints) continue
          if (isArchiveLineType(geometryType) && !showLines) continue
          if (isArchivePolygonType(geometryType) && !showPolygons) continue
          if (
            !isArchivePointType(geometryType)
            && !isArchiveLineType(geometryType)
            && !isArchivePolygonType(geometryType)
          ) {
            continue
          }

          const heatFeature = archiveDrawingToHeatmapPoint(drawing, 1)
          if (heatFeature) features.push(heatFeature)
        }
      }

      // POI API — tüm POI'ler; isPoiVisible yalnızca filtre (WMS açılmaz)
      if (isPoiVisible) {
        let pois = []
        try {
          const data = await fetchPois()
          pois = Array.isArray(data) ? data : []
          heatmapPoiCacheRef.current = pois
        } catch (error) {
          console.error('Isı haritası POI yükleme hatası', error)
          pois = []
        }
        if (cancelled) return

        for (const poi of pois) {
          const heatFeature = poiRecordToHeatmapPoint(poi, 1)
          if (heatFeature) features.push(heatFeature)
        }
      }

      if (cancelled) return
      heatmapSource.clear()
      if (features.length > 0) {
        heatmapSource.addFeatures(features)
      }
    }

    rebuild()

    return () => {
      cancelled = true
    }
  }, [isHeatmapActive, showPoints, showLines, showPolygons, isPoiVisible, heatmapRebuildToken])

  // Isı haritası modunda çizim/WFS dışı vektör katmanlarını gizle
  useEffect(() => {
    const showDrawingLayers = !isHeatmapActive
    vectorLayerRef.current?.setVisible(showDrawingLayers)
    boundaryLayerRef.current?.setVisible(showDrawingLayers)
    copyPreviewLayerRef.current?.setVisible(showDrawingLayers)
  }, [isHeatmapActive])

  /**
   * Görünüm → "Tüm POI'leri Göster": WMS + WFS katman görünürlüğü.
   * Heatmap aktifken WMS/WFS AÇILMAZ; toggle yalnızca heatmap POI filtresine hizmet eder.
   */
  useEffect(() => {
    isPoiVisibleRef.current = isPoiVisible
    const showPoiLayers = isPoiVisible && !isHeatmapActive
    const poiWms = poiWmsLayerRef.current
    const poiWfs = poiLayerRef.current
    const poiSource = poiSourceRef.current
    const poiWmsSource = poiWmsSourceRef.current

    poiWms?.setVisible(showPoiLayers)
    poiWfs?.setVisible(showPoiLayers)

    if (showPoiLayers) {
      poiWmsSource?.updateParams({ TIME: Date.now() })
      if (poiSource && poiSource.getFeatures().length === 0) {
        loadPoiWfsFeatures(poiSource)
      }
    } else if (!isHeatmapActive && poiSource) {
      // Heatmap dışındayken POI kapatılırsa kaynak temizlenir
      poiSource.clear()
      clearActivePoiIds()
    }
  }, [isPoiVisible, isHeatmapActive])

  // Isı haritası açılınca çizim araçlarını ve panelleri kapat
  useEffect(() => {
    if (!isHeatmapActive) return

    setFabOpen(false)
    setAnalysisMenuOpen(false)
    setSidebarOpen(false)
    hideAttributeOverlay()
    closeOverlapMenu()
    cancelDrawToolRef.current?.()
    cancelCopyPasteRef.current?.()
  }, [isHeatmapActive, closeOverlapMenu, setSidebarOpen])

  // Görünüm menüsündeki envanter katman anahtarları değişince WMS LAYERS + WFS stilini güncelle
  useEffect(() => {
    const geometryVisibility = { showPoints, showLines, showPolygons }
    layerVisibilityRef.current = geometryVisibility

    const vectorSource = vectorSourceRef.current
    if (vectorSource) {
      // Her feature'a görünürlük farkında stil uygula (gizli türler EMPTY_STYLE alır)
      vectorSource.getFeatures().forEach((feature) => applyFeatureStyle(feature))
    }

    wfsVectorSourceRef.current?.getFeatures().forEach((feature) => {
      // WFS görünürlüğü katman stil fonksiyonu ile yönetilir; feature bazlı stil override'ı kaldır
      feature.setStyle(undefined)
    })

    // Görünüm toggle'ında WFS stillerini anında yeniden hesaplat
    vectorLayerRef.current?.changed()
    wfsVectorLayerRef.current?.changed()
    wfsClusterLayerRef.current?.changed()
    wfsVectorSourceRef.current?.changed()

    const anyGeometryVisible = showPoints || showLines || showPolygons
    const wmsLayer = wmsLayerRef.current
    const wfsLayer = wfsVectorLayerRef.current
    const wfsClusterLayer = wfsClusterLayerRef.current
    const showDataLayers = !isHeatmapActive && isWmsVisible && anyGeometryVisible
    const useClustering = isClusteringEnabledRef.current

    wmsLayer?.setVisible(showDataLayers)
    wfsLayer?.setVisible(showDataLayers)
    wfsClusterLayer?.setVisible(showDataLayers && useClustering && showPoints)

    if (showDataLayers) {
      applyWmsGeometryLayers(wmsSourceRef.current, geometryVisibility)
    }
  }, [showPoints, showLines, showPolygons, isWmsVisible, isHeatmapActive])

  useEffect(() => {
    isClusteringEnabledRef.current = preferences.isClusteringEnabled

    const clusterLayer = wfsClusterLayerRef.current
    const vectorSource = wfsVectorSourceRef.current
    const pointSource = wfsPointSourceRef.current
    if (!clusterLayer || !vectorSource || !pointSource) return

    clusterLayer.setVisible(
      preferences.isClusteringEnabled
      && showPoints
      && !isHeatmapActive
      && isWmsVisible,
    )
    clusterLayer.changed()

    if (prevClusteringEnabledRef.current === null) {
      prevClusteringEnabledRef.current = preferences.isClusteringEnabled
      return
    }

    if (prevClusteringEnabledRef.current !== preferences.isClusteringEnabled) {
      prevClusteringEnabledRef.current = preferences.isClusteringEnabled
      redistributeWfsPointFeatures(vectorSource, pointSource, preferences.isClusteringEnabled)
      wfsVectorLayerRef.current?.changed()
      clusterLayer.changed()
    }
  }, [preferences.isClusteringEnabled, showPoints, isHeatmapActive, isWmsVisible])

  /**
   * Kayıt popup'ı açıldığında çizilen geometrinin WKT'si ile ön analiz çalıştırır.
   * Sonuç kaydet butonunun üstünde mavi badge olarak gösterilir; toplam 0 ise gizlenir.
   */
  useEffect(() => {
    if (!isPopupOpen || drawPopupKind !== 'save') {
      setDrawPreviewAnalysis({ loading: false, summary: null })
      return undefined
    }

    const feature = pendingFeatureRef.current
    if (!feature) return undefined

    let cancelled = false
    setDrawPreviewAnalysis({ loading: true, summary: null })

    const geometry = feature.getGeometry()?.clone()
    if (!geometry) {
      setDrawPreviewAnalysis({ loading: false, summary: null })
      return undefined
    }

    geometry.transform('EPSG:3857', 'EPSG:4326')
    const wkt = wktFormat.writeGeometry(geometry)

    analyzeTemporaryWkt(wkt).then((analysis) => {
      if (cancelled) return
      setDrawPreviewAnalysis({
        loading: false,
        summary: formatEncounterSummary(analysis),
      })
    })

    return () => { cancelled = true }
  }, [isPopupOpen, drawPopupKind])

  // Konum değiştirme modunda sağ tık: sürüklemeyi iptal et ve noktayı eski konuma döndür
  useEffect(() => {
    if (!isMoveModeActive) return

    const mapEl = mapRef.current
    if (!mapEl) return

    const handleMoveModeContextMenu = (event) => {
      event.preventDefault()
      cancelMoveMode()
    }

    mapEl.addEventListener('contextmenu', handleMoveModeContextMenu)
    return () => mapEl.removeEventListener('contextmenu', handleMoveModeContextMenu)
  }, [isMoveModeActive])

  // MOBA tarzı ekran kenarı auto-pan: sürükleme sırasında fare kenara yaklaşınca harita kayar
  useEffect(() => {
    if (!isMoveModeActive) return

    const map = mapInstanceRef.current
    const mapEl = mapRef.current
    if (!map || !mapEl) return

    // Yukarı kaydırma: ekran üstü veya harita konteyner üstüne 80px içinde tetiklenir
    const isNearTopEdge = (clientY, rect) =>
      clientY < AUTO_PAN_TOP_THRESHOLD_PX || clientY - rect.top < AUTO_PAN_TOP_THRESHOLD_PX

    const panFromPointer = (clientX, clientY) => {
      const rect = mapEl.getBoundingClientRect()
      const view = map.getView()
      const resolution = view.getResolution() ?? 1
      const center = view.getCenter()
      if (!center) return

      let dxPx = 0
      let dyPx = 0

      if (clientX - rect.left < AUTO_PAN_EDGE_THRESHOLD_PX) dxPx = AUTO_PAN_PIXEL_STEP
      if (rect.right - clientX < AUTO_PAN_EDGE_THRESHOLD_PX) dxPx = -AUTO_PAN_PIXEL_STEP
      if (isNearTopEdge(clientY, rect)) dyPx = -AUTO_PAN_PIXEL_STEP
      if (rect.bottom - clientY < AUTO_PAN_EDGE_THRESHOLD_PX) dyPx = AUTO_PAN_PIXEL_STEP

      if (dxPx === 0 && dyPx === 0) return

      view.setCenter([
        center[0] - dxPx * resolution,
        center[1] - dyPx * resolution,
      ])
    }

    const handlePointerMove = (event) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY }

      if (!isDraggingPointRef.current) {
        stopAutoPan()
        return
      }

      const rect = mapEl.getBoundingClientRect()
      const nearEdge =
        event.clientX - rect.left < AUTO_PAN_EDGE_THRESHOLD_PX ||
        rect.right - event.clientX < AUTO_PAN_EDGE_THRESHOLD_PX ||
        isNearTopEdge(event.clientY, rect) ||
        rect.bottom - event.clientY < AUTO_PAN_EDGE_THRESHOLD_PX

      if (nearEdge) {
        if (!autoPanIntervalRef.current) {
          autoPanIntervalRef.current = setInterval(() => {
            if (!isDraggingPointRef.current) {
              stopAutoPan()
              return
            }
            panFromPointer(lastPointerRef.current.x, lastPointerRef.current.y)
          }, AUTO_PAN_INTERVAL_MS)
        }
      } else {
        stopAutoPan()
      }
    }

    // Fare üst menü üzerindeyken de auto-pan çalışsın diye document dinlenir
    document.addEventListener('pointermove', handlePointerMove)
    return () => {
      document.removeEventListener('pointermove', handlePointerMove)
      stopAutoPan()
    }
  }, [isMoveModeActive])

  /**
   * Yetki alanı dışında bir işlem denendiğinde tek seferlik (id ile tekilleştirilmiş)
   * kırmızı toast bildirimi gösterir — react-hot-toast ekranın sağ üstünde çıkar.
   */
  const notifyGeofenceDenied = useCallback(() => {
    toast.error('Bu alan yetkinizin dışındadır.', { id: 'geofence-denied' })
  }, [])

  // Geofence sınır katmanı yalnızca STANDART kullanıcılar için yüklenir.
  // Sistem Yöneticisi veya map.geofence.bypass yetkisi olan kullanıcıda mavi sınır katmanı
  // hiç doldurulmaz ve gizlenir → imleç/çizim kısıtlaması tamamen devre dışı kalır.
  // geofenceConfigKeyRef ile aynı yetki durumunda effect tekrar çalışmaz (sonsuz döngü önlenir).
  useEffect(() => {
    if (rolesLoading) return

    const source = boundarySourceRef.current
    const layer = boundaryLayerRef.current
    if (!source || !layer) return

    const isExempt = isSystemAdmin || permissions.includes(PERMISSIONS.MAP_GEOFENCE_BYPASS)
    const configKey = `${isExempt}|${permissions.join('|')}`
    if (configKey === geofenceConfigKeyRef.current) return
    geofenceConfigKeyRef.current = configKey

    if (isExempt) {
      source.clear()
      layer.setVisible(false)
      return
    }

    layer.setVisible(!isHeatmapActiveRef.current)
    source.clear()
    loadUserBoundaries(source)
  }, [rolesLoading, isSystemAdmin, permissions])

  // OpenLayers Translate etkileşimi — Point/LineString/Polygon taşınabilir; MouseWheelZoom etkilenmez
  useEffect(() => {
    if (!isMoveModeActive) return

    const map = mapInstanceRef.current
    const vectorLayer = vectorLayerRef.current
    const feature = movingFeatureRef.current
    if (!map || !vectorLayer || !feature) return

    /*
      Translate: seçili feature'ın tüm koordinatlarını fareyle kaydırır.
      filter yalnızca movingFeatureRef ile eşleşeni sürükler — geometri tipi fark etmez.
    */
    const translate = new Translate({
      filter: (candidate) => candidate === movingFeatureRef.current,
      layers: [vectorLayer],
      // Taşıma başlatma noktası yetki alanı dışındaysa sürüklemeyi engelle + toast göster
      condition: createGeofenceInteractionCondition(permissionsRef, boundarySourceRef, notifyGeofenceDenied),
    })

    translateInteractionRef.current = translate
    map.addInteraction(translate)

    const handleTranslateStart = () => {
      isDraggingPointRef.current = true
    }

    const handleTranslateEnd = async () => {
      isDraggingPointRef.current = false
      stopAutoPan()

      const movingFeature = movingFeatureRef.current
      const ctx = moveContextRef.current
      if (!movingFeature || !ctx) {
        exitMoveMode()
        return
      }

      const geometry = movingFeature.getGeometry()?.clone()
      if (!geometry) {
        exitMoveMode()
        return
      }

      geometry.transform('EPSG:3857', 'EPSG:4326')
      const wkt = wktFormat.writeGeometry(geometry)

      // Taşıma sonrası hedef konum yetkisiz bölgedeyse değişikliği geri al
      const geometryForCheck = movingFeature.getGeometry()
      const extentForCheck = geometryForCheck?.getExtent()
      const checkCoordinate = extentForCheck ? getCenter(extentForCheck) : null
      if (
        checkCoordinate
        && !isCoordinateAllowedForGeofence(
          checkCoordinate,
          permissionsRef.current,
          boundarySourceRef.current,
        )
      ) {
        notifyGeofenceDenied()
        exitMoveMode({ keepNewPosition: false })
        return
      }

      // ── Geçici analiz poligonu: yalnızca localStorage WKT + analyze-temporary-wkt ──
      // update-geometry gibi envanter endpoint'lerine ASLA istek gitmez
      if (ctx.isTemporaryAnalysis) {
        const vectorSource = vectorSourceRef.current
        // Taşıma öncesi bu analizden çağrılmış envanterleri haritadan kaldır
        if (vectorSource && ctx.analysisLocalId) {
          clearAnalysisLoadedInventory(vectorSource, ctx.analysisLocalId)
        }

        movingFeature.set('analysisWkt', wkt)
        if (ctx.analysisLocalId) {
          updateTemporaryAnalysisWkt(ctx.analysisLocalId, wkt)
        }

        const analysis = await analyzeTemporaryWkt(wkt)
        const mapGeom = movingFeature.getGeometry()
        const extent = mapGeom?.getExtent()
        const centerCoord = extent
          ? [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2]
          : null

        exitMoveMode({ keepNewPosition: true })

        if (analysis && centerCoord) {
          showAttributeOverlay(
            {
              ...analysis,
              isTemporary: true,
              analysisWkt: wkt,
              analysisLocalId: ctx.analysisLocalId,
              name: ctx.name,
              color: ctx.color,
              geometryType: 'Polygon',
            },
            centerCoord,
            movingFeature,
          )
        }
        return
      }

      const geometryLabel = ctx.geometryType === 'Point'
        ? 'Nokta'
        : ctx.geometryType === 'LineString'
          ? 'Çizgi'
          : 'Poligon'

      const confirmed = window.confirm(`${geometryLabel} konumu veritabanına kaydedilsin mi?`)

      if (!confirmed) {
        exitMoveMode({ keepNewPosition: false })
        return
      }

      // Envanter çizimi — DB güncelleme endpoint'i
      const { success } = await updateGeometryAttributes(
        ctx.id,
        ctx.geometryType,
        ctx.name,
        ctx.color,
        wkt,
      )

      exitMoveMode({ keepNewPosition: success })

      // Geometri konumu değişti → WMS katmanını yenile
      if (success) {
        clearPromotedDrawingFeatures(vectorSourceRef.current)
        syncDrawingLayersAfterMutation()
      }
    }

    translate.on('translatestart', handleTranslateStart)
    translate.on('translateend', handleTranslateEnd)

    return () => {
      translate.un('translatestart', handleTranslateStart)
      translate.un('translateend', handleTranslateEnd)
      if (translateInteractionRef.current) {
        map.removeInteraction(translate)
        translateInteractionRef.current = null
      }
      stopAutoPan()
    }
  }, [isMoveModeActive])

  useEffect(() => {
    return registerZoomToRouteHandler(async (route) => {
      const map = mapInstanceRef.current
      if (!map || !route) return

      const routeId = route.id
      setIsTransportVisible(true)
      setIsOsrmRoutesVisible(true)
      isTransportVisibleRef.current = true
      isOsrmRoutesVisibleRef.current = true
      refreshTransportRoutesRef.current?.()

      try {
        const routeWkt = (route.routeWkt || route.RouteWkt || '').trim()
        if (routeWkt) {
          const geom = wktFormat.readGeometry(routeWkt, {
            dataProjection: 'EPSG:4326',
            featureProjection: 'EPSG:3857',
          })
          if (geom) {
            zoomToGeometry(map, geom)
            return
          }
        }

        const stations = Array.isArray(route.stations) ? route.stations : []
        if (stations.length > 0) {
          const coords = stations
            .map((station) => {
              const x = Number(station.x ?? station.X)
              const y = Number(station.y ?? station.Y)
              if (Number.isFinite(x) && Number.isFinite(y)) {
                return Math.abs(x) > 180 || Math.abs(y) > 90
                  ? [x, y]
                  : fromLonLat([x, y])
              }
              if (station.stationWkt || station.StationWkt) {
                const g = wktFormat.readGeometry(station.stationWkt || station.StationWkt, {
                  dataProjection: 'EPSG:4326',
                  featureProjection: 'EPSG:3857',
                })
                return g?.getCoordinates?.() ?? null
              }
              return null
            })
            .filter(Boolean)
          if (coords.length > 0) {
            const xs = coords.map((c) => c[0])
            const ys = coords.map((c) => c[1])
            const extent = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
            map.getView().fit(extent, {
              padding: [80, 320, 80, 80],
              maxZoom: 16,
              duration: 800,
              easing: easeOut,
            })
            return
          }
        }

        if (routeId) {
          const line = await resolveOsrmLineString3857(routeId, osrmWfsSourceRef.current)
          if (line) zoomToGeometry(map, line)
        }
      } catch (err) {
        console.error('Güzergaha zoom hatası:', err)
      }
    })
  }, [registerZoomToRouteHandler, setIsOsrmRoutesVisible, setIsTransportVisible])

  useEffect(() => {
    return registerZoomHandler(async (drawing) => {
      const map = mapInstanceRef.current
      if (!map || !drawing?.wkt) return

      const isRoute = drawing.isTransportRoute || drawing.geometryType === 'TransportRoute'
      if (isRoute) {
        const routeId = drawing.id
        setIsTransportVisible(true)
        setIsOsrmRoutesVisible(true)
        isTransportVisibleRef.current = true
        isOsrmRoutesVisibleRef.current = true
        refreshTransportRoutesRef.current?.()
        if (routeId) openRouteEditPopup(routeId)

        try {
          const stations = Array.isArray(drawing.stations) ? drawing.stations : []
          if (stations.length > 0) {
            const coords = stations
              .map((station) => {
                const x = Number(station.x ?? station.X)
                const y = Number(station.y ?? station.Y)
                if (Number.isFinite(x) && Number.isFinite(y)) {
                  return Math.abs(x) > 180 || Math.abs(y) > 90
                    ? [x, y]
                    : fromLonLat([x, y])
                }
                if (station.stationWkt || station.StationWkt) {
                  const g = wktFormat.readGeometry(station.stationWkt || station.StationWkt, {
                    dataProjection: 'EPSG:4326',
                    featureProjection: 'EPSG:3857',
                  })
                  return g?.getCoordinates?.() ?? null
                }
                return null
              })
              .filter(Boolean)
            if (coords.length > 0) {
              const xs = coords.map((c) => c[0])
              const ys = coords.map((c) => c[1])
              const extent = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
              map.getView().fit(extent, { padding: [80, 80, 80, 80], maxZoom: 16, duration: 400 })
              return
            }
          }
          if (drawing.wkt) {
            const geom = wktFormat.readGeometry(drawing.wkt, {
              dataProjection: 'EPSG:4326',
              featureProjection: 'EPSG:3857',
            })
            zoomToGeometry(map, geom)
          }
        } catch {
          /* ignore */
        }
        return
      }

      const isPoi = drawing.isPoi || drawing.geometryType === 'Poi'
      const source = isPoi ? poiSourceRef.current : vectorSourceRef.current
      if (!source) return

      if (isPoi) {
        setIsPoiVisible(true)
        isPoiVisibleRef.current = true
        poiWmsLayerRef.current?.setVisible(true)
        poiLayerRef.current?.setVisible(true)
        if (source.getFeatures().length === 0) {
          await loadPoiWfsFeatures(source)
        }
      }

      let feature = findFeatureOnMap(source, drawing)
      if (!feature) {
        if (isPoi) {
          feature = poiDtoToFeature(drawing)
          if (feature) source.addFeature(feature)
        } else {
          feature = createFeatureFromDrawing(drawing)
          source.addFeature(feature)
          applyFeatureStyle(feature)
        }
      }

      if (!feature) return

      // Envanter çizimini aktif oturuma bağla — F5 sonrası get-active-drawings ile yüklensin
      if (!isPoi) {
        await attachDrawingToSession(drawing)
      } else if (drawing.id) {
        addActivePoiId(drawing.id)
      }

      const geometry = feature.getGeometry()
      if (!geometry) return

      if (isPoi) {
        map.getView().animate({
          center: geometry.getCoordinates(),
          zoom: 17,
          duration: 650,
          easing: easeOut,
        })
      } else {
        zoomToGeometry(map, geometry)
      }

      const extent = geometry.getExtent()
      const coordinate = geometry.getType() === 'Point'
        ? geometry.getCoordinates()
        : [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2]

      if (isPoi) {
        showAttributeOverlayRef.current?.(
          {
            isPoi: true,
            poiId: drawing.id,
            userId: drawing.userId ?? feature.get('userId'),
            name: drawing.name || feature.get('name') || '-',
            categoryPath: drawing.categoryPath || feature.get('categoryPath') || '—',
            categoryName: drawing.categoryName || feature.get('categoryName') || '',
            categoryId: drawing.categoryId ?? feature.get('categoryId'),
            workingHours: drawing.workingHours || feature.get('workingHours') || '—',
            geometryType: 'Point',
            color: feature.get('color') || resolvePoiCategoryColor(
              drawing.categoryName || feature.get('categoryName'),
              drawing.categoryPath || feature.get('categoryPath'),
            ),
            wkt: drawing.wkt || '',
          },
          coordinate,
          feature,
        )
        return
      }

      if (drawing.geometryType === 'Polygon' && drawing.id) {
        await analyzeAndShowPolygon(drawing.id, coordinate, feature)
        return
      }

      if (drawing.id) {
        showAttributeOverlayRef.current?.(
          buildAttributeDetailFromDrawing(drawing),
          coordinate,
          feature,
        )
      }
    })
  }, [registerZoomHandler, setIsPoiVisible, setIsTransportVisible, setIsOsrmRoutesVisible, openRouteEditPopup])

  // Çıkış yapıldığında: DB'deki SessionId bağlarını kopar ve harita katmanını temizle
  useEffect(() => {
    return registerLogoutCleanup(async () => {
      await removeDrawingsFromSession()
      clearActivePoiIds()
      const vectorSource = vectorSourceRef.current
      if (vectorSource) {
        vectorSource.clear()
      }
      const poiSource = poiSourceRef.current
      if (poiSource) {
        poiSource.clear()
      }
    })
  }, [registerLogoutCleanup])

  // Arşiv panelinden silinen çizimi harita katmanından da kaldır
  useEffect(() => {
    return registerRemoveHandler((drawing) => {
      const isPoi = drawing?.isPoi || drawing?.geometryType === 'Poi'
      const source = isPoi ? poiSourceRef.current : vectorSourceRef.current
      if (source) {
        const feature = findFeatureOnMap(source, drawing)
        if (feature) {
          source.removeFeature(feature)
        }
      }

      if (isPoi && drawing?.id) {
        removeActivePoiId(drawing.id)
      }

      if (!isPoi) {
        // Kalıcı kayıt silindi → WMS katmanını yenile ki tile'dan da düşsün
        syncDrawingLayersAfterMutation()
      }

      hideAttributeOverlay()
    })
  }, [registerRemoveHandler, syncDrawingLayersAfterMutation])

  // Arşiv modalından düzenleme sonrası haritadaki feature isim/renk güncellemesi
  useEffect(() => {
    return registerUpdateDrawingHandler((drawing, updates) => {
      const isPoi = drawing?.isPoi || drawing?.geometryType === 'Poi'
      const source = isPoi ? poiSourceRef.current : vectorSourceRef.current
      if (source) {
        const feature = findFeatureOnMap(source, drawing)
        if (feature) {
          if (updates.name !== undefined) feature.set('name', updates.name)
          if (updates.workingHours !== undefined) feature.set('workingHours', updates.workingHours)
          if (updates.categoryPath !== undefined) feature.set('categoryPath', updates.categoryPath)
          if (!isPoi && updates.color !== undefined) {
            feature.set('color', updates.color)
            applyFeatureStyle(feature)
          }
        }
      }
      if (!isPoi) {
        // İsim/renk güncellemesi WMS stiline yansısın diye katmanı yenile
        syncDrawingLayersAfterMutation()
      }
    })
  }, [registerUpdateDrawingHandler, syncDrawingLayersAfterMutation])

  // Popup state'lerini ve geçici feature referansını sıfırlar
  const resetPopupState = () => {
    const defaultColor = preferencesRef.current?.defaultDrawColor || DEFAULT_DRAWING_COLOR
    pendingFeatureRef.current = null
    pendingGeometryTypeRef.current = null
    setDrawingName('')
    setSelectedColor(defaultColor)
    setPendingMeasurements(null)
    setIsPopupOpen(false)
    setIsSaving(false)
    setDrawPopupKind('save')
    setDrawPreviewAnalysis({ loading: false, summary: null })
  }

  const clearDrawMeasureOverlay = useCallback(() => {
    const map = mapInstanceRef.current
    const overlay = measureOverlayRef.current
    const listenerKey = measureGeometryListenerRef.current

    if (listenerKey) {
      unByKey(listenerKey)
      measureGeometryListenerRef.current = null
    }

    if (overlay && map) {
      overlay.setPosition(undefined)
      map.removeOverlay(overlay)
      measureOverlayRef.current = null
    }

    if (measureTooltipElRef.current) {
      measureTooltipElRef.current.remove()
      measureTooltipElRef.current = null
    }
  }, [])

  const updateDrawMeasureTooltip = useCallback((geometry, geometryType) => {
    const overlay = measureOverlayRef.current
    const tooltipEl = measureTooltipElRef.current
    if (!overlay || !tooltipEl || !geometry) return

    const map = mapInstanceRef.current
    const projection = map?.getView()?.getProjection()
    const measurements = computeGeodesicFromGeometry(geometry, geometryType, projection)
    const lines = buildMeasurementLines(geometryType, measurements)
    if (lines.length === 0) {
      overlay.setPosition(undefined)
      return
    }

    tooltipEl.innerHTML = lines
      .map((line) => `<div><span style="color:#94a3b8">${line.label}:</span> ${line.value}</div>`)
      .join('')

    const coords = geometry.getCoordinates()
    let anchor = null
    if (geometryType === 'Polygon' && coords?.[0]?.length) {
      anchor = coords[0][coords[0].length - 1]
    } else if (Array.isArray(coords) && coords.length > 0) {
      anchor = coords[coords.length - 1]
    }

    if (anchor) {
      overlay.setPosition(anchor)
    }
  }, [])

  const attachDrawMeasureOverlay = useCallback((draw, geometryType) => {
    if (!showMeasurementsRef.current) return

    const map = mapInstanceRef.current
    if (!map) return

    clearDrawMeasureOverlay()

    const tooltipEl = document.createElement('div')
    tooltipEl.className = 'rounded-lg border border-slate-600 bg-slate-950/95 px-3 py-2 text-xs font-medium text-white shadow-lg'
    measureTooltipElRef.current = tooltipEl

    const overlay = new Overlay({
      element: tooltipEl,
      offset: [12, -12],
      positioning: 'bottom-left',
    })
    map.addOverlay(overlay)
    measureOverlayRef.current = overlay

    draw.on('drawstart', (event) => {
      const geometry = event.feature.getGeometry()
      if (!geometry) return

      updateDrawMeasureTooltip(geometry, geometryType)

      if (measureGeometryListenerRef.current) {
        unByKey(measureGeometryListenerRef.current)
      }

      measureGeometryListenerRef.current = geometry.on('change', () => {
        updateDrawMeasureTooltip(geometry, geometryType)
      })
    })

    const cleanup = () => clearDrawMeasureOverlay()
    draw.on('drawend', cleanup)
    draw.on('drawabort', cleanup)
  }, [clearDrawMeasureOverlay, updateDrawMeasureTooltip])

  // Haritadaki tüm geçici analiz poligonlarını kaldırır; localStorage izole alanı da temizlenir
  const clearAnalysisRegions = () => {
    const vectorSource = vectorSourceRef.current
    if (!vectorSource) return

    vectorSource.getFeatures()
      .filter((feature) => feature.get('isTemporary') === true)
      .forEach((feature) => vectorSource.removeFeature(feature))

    clearTemporaryAnalyses()
    hideAttributeOverlay()
  }

  /**
   * Kopyala-yapıştır modunu temizler — önizleme katmanı boşaltılır, fare serbest bırakılır.
   */
  const cancelCopyPaste = useCallback(() => {
    const previewSource = copyPreviewSourceRef.current
    if (previewSource) {
      previewSource.clear()
    }
    copyPreviewFeatureRef.current = null
    copyBaseGeometryRef.current = null
    copyMetaRef.current = { geometryType: null, name: '', color: DEFAULT_DRAWING_COLOR }
    setIsCopyPasting(false)
  }, [])

  /**
   * Ctrl+C ile tetiklenir: seçili envanter şeklini klonlar, tüm panelleri kapatır,
   * yarı saydam önizlemeyi fare ucuna bağlar. Pan (sürükleme) engellenmez.
   */
  const startCopyPaste = useCallback(() => {
    const sourceFeature = selectedFeatureRef.current
    if (!sourceFeature || sourceFeature.get('isTemporary')) return

    const sourceGeometry = sourceFeature.getGeometry()
    if (!sourceGeometry) return

    const geometryType = sourceFeature.get('geometryType') || sourceGeometry.getType()
    const name = sourceFeature.get('name') || attributeDetailRef.current?.name || '-'
    const color = sourceFeature.get('color') || attributeDetailRef.current?.color || DEFAULT_DRAWING_COLOR

    // Taban klon — her pointermove'da bu geometriden yeniden translate edilir
    const clonedGeo = sourceGeometry.clone()
    copyBaseGeometryRef.current = clonedGeo
    copyMetaRef.current = { geometryType, name, color }

    // Açık tüm arayüzleri kapat (detay popup, çakışma menüsü, arşiv paneli, çizim araçları)
    hideAttributeOverlay()
    closeOverlapMenu()
    setSidebarOpen(false)
    setAnalysisMenuOpen(false)
    cancelActiveDrawTool()
    resetPopupState()

    const previewSource = copyPreviewSourceRef.current
    if (!previewSource) return

    previewSource.clear()
    const previewFeature = new Feature({
      geometry: clonedGeo.clone(),
    })
    previewFeature.set('geometryType', geometryType)
    previewFeature.set('color', color)
    previewFeature.set('isCopyPreview', true)
    copyPreviewFeatureRef.current = previewFeature
    previewSource.addFeature(previewFeature)

    setIsCopyPasting(true)
  }, [cancelActiveDrawTool, closeOverlapMenu, setSidebarOpen])

  /**
   * Sol tık yerleştirme: önizleme geometrisini ana katmana taşır ve kayıt popup'ını açar.
   * Mevcut save akışı (ön analiz + POST /api/map/save) aynen kullanılır.
   */
  const placeCopiedFeature = useCallback((coordinate) => {
    const previewFeature = copyPreviewFeatureRef.current
    const vectorSource = vectorSourceRef.current
    const { geometryType, name, color } = copyMetaRef.current

    if (!previewFeature || !vectorSource || !geometryType) return

    // Kopya yerleştirme noktası yetkisiz bölgedeyse işlemi engelle
    if (
      coordinate
      && !isCoordinateAllowedForGeofence(
        coordinate,
        permissionsRef.current,
        boundarySourceRef.current,
      )
    ) {
      notifyGeofenceDenied()
      return
    }

    const placedGeometry = previewFeature.getGeometry()?.clone()
    if (!placedGeometry) return

    // Tıklanan noktaya son kez hizala (pointermove ile aynı mantık)
    if (coordinate) {
      moveGeometryCenterTo(placedGeometry, coordinate)
    }

    const newFeature = new Feature({ geometry: placedGeometry })
    newFeature.set('geometryType', geometryType)
    newFeature.set('color', color)
    applyFeatureStyle(newFeature)
    vectorSource.addFeature(newFeature)

    pendingFeatureRef.current = newFeature
    pendingGeometryTypeRef.current = geometryType
    const copyLabel = name && name !== '-' ? `${name} (Kopya)` : 'Kopya'
    setDrawingName(copyLabel)
    setSelectedColor(color)
    setDrawPopupKind('save')
    setIsPopupOpen(true)

    cancelCopyPaste()
  }, [cancelCopyPaste])

  /**
   * Kopyalama modunda fare hareketini dinler — ghost şekil imleci takip eder.
   * Harita pan/zoom etkileşimleri engellenmez (yalnızca pointermove dinlenir).
   */
  useEffect(() => {
    if (!isCopyPasting) return undefined

    const map = mapInstanceRef.current
    const mapEl = mapRef.current
    if (!map || !mapEl) return undefined

    const handlePointerMove = (event) => {
      const baseGeometry = copyBaseGeometryRef.current
      const previewFeature = copyPreviewFeatureRef.current
      if (!baseGeometry || !previewFeature) return

      const moved = baseGeometry.clone()
      moveGeometryCenterTo(moved, event.coordinate)
      previewFeature.setGeometry(moved)
    }

    const handlePlaceClick = (event) => {
      event.stopPropagation()
      placeCopiedFeature(event.coordinate)
    }

    map.on('pointermove', handlePointerMove)
    map.on('singleclick', handlePlaceClick)

    return () => {
      map.un('pointermove', handlePointerMove)
      map.un('singleclick', handlePlaceClick)
      mapEl.style.cursor = ''
    }
  }, [isCopyPasting, placeCopiedFeature])

  // Renk paletinden seçim — analiz modunda kesik çizgili stil uygulanır
  const handleColorChange = (event) => {
    const color = event.target.value
    setSelectedColor(color)

    const feature = pendingFeatureRef.current
    const geometryType = pendingGeometryTypeRef.current
    if (feature && geometryType) {
      feature.set('color', color)
      applyFeatureStyle(feature)
    }
  }

  // Kaydet: WKT + isim + renk backend'e gönderilir
  const handleSaveDrawing = async () => {
    const feature = pendingFeatureRef.current
    const geometryType = pendingGeometryTypeRef.current
    if (!feature || !geometryType) return

    setIsSaving(true)

    const geometry = feature.getGeometry().clone()
    geometry.transform('EPSG:3857', 'EPSG:4326')
    const wkt = wktFormat.writeGeometry(geometry)

    const { success, data } = await saveGeometry(wkt, geometryType, drawingName, selectedColor)

    if (success) {
      const savedName = drawingName.trim() || '-'
      const savedGeometryType = geometryType
      const shouldContinueDrawing = preferencesRef.current?.isContinuousDrawing === true

      // WMS mimarisi: kaydedilen geometri artık GeoServer tile'ından gelir.
      // Geçici vektör feature'ı haritadan kaldırılır ki tile ile çift görünmesin.
      clearPromotedDrawingFeatures(vectorSourceRef.current)

      // GeoServer WMS katmanını anında yenile — yeni çizim sayfa yenilenmeden görünür
      syncDrawingLayersAfterMutation()

      // Poligon kaydı sonrası envanter analiz sonuçlarını toast ile bildir
      if (geometryType === 'Polygon') {
        const pointCount = data?.encounteredPointCount ?? 0
        const lineCount = data?.encounteredLineCount ?? 0
        const polygonCount = data?.encounteredPolygonCount ?? 0
        const poiCount = data?.encounteredPoiCount ?? 0

        // Sadece 0'dan büyük envanter tiplerini metne ekle; 0 değerleri tamamen gizlenir
        const detailLines = []
        if (pointCount > 0) detailLines.push(`${pointCount} Nokta bulundu`)
        if (lineCount > 0) detailLines.push(`${lineCount} Çizgi bulundu`)
        if (polygonCount > 0) detailLines.push(`${polygonCount} Poligon bulundu`)
        if (poiCount > 0) detailLines.push(`${poiCount} POI bulundu`)

        // Hiç envanter yoksa sadece temel başarı metni gösterilir
        const toastText = detailLines.length
          ? `"${savedName}" çizimi başarıyla oluşturuldu.\n${detailLines.join('\n')}`
          : `"${savedName}" çizimi başarıyla oluşturuldu.`

        setToastMessage(toastText)
      }

      resetPopupState()

      if (shouldContinueDrawing) {
        startDrawing(savedGeometryType)
      }
    } else {
      setIsSaving(false)
    }
  }

  // İptal: geçici çizimi haritadan kaldırır ve popup'ı kapatır
  const handleCancelDrawing = () => {
    const feature = pendingFeatureRef.current
    const vectorSource = vectorSourceRef.current
    if (feature && vectorSource) {
      vectorSource.removeFeature(feature)
    }
    clearDrawMeasureOverlay()
    stopDrawing()
    setActiveTool(null)
    resetPopupState()
  }

  // Analiz Et akışı — api/map/save ÇAĞRILMAZ:
  // 1) EPSG:3857 → 4326 WKT üretilir
  // 2) feature'a isTemporary + analysisWkt atanır, kesik çizgili stil uygulanır
  // 3) analyze-temporary-wkt POST → sayılar attribute overlay'de buton olarak gösterilir
  const handleAnalyzeDrawing = async () => {
    const feature = pendingFeatureRef.current
    if (!feature) return

    setIsSaving(true)

    const geometry = feature.getGeometry()?.clone()
    if (!geometry) {
      setIsSaving(false)
      return
    }

    geometry.transform('EPSG:3857', 'EPSG:4326')
    const wkt = wktFormat.writeGeometry(geometry)
    const savedName = drawingName.trim() || '-'
    const savedColor = selectedColor || DEFAULT_DRAWING_COLOR

    feature.set('geometryType', 'Polygon')
    feature.set('isTemporary', true)
    const analysisLocalId = createTemporaryAnalysisId()
    feature.set('analysisLocalId', analysisLocalId)
    feature.set('analysisWkt', wkt)
    feature.set('name', savedName)
    feature.set('color', savedColor)
    applyFeatureStyle(feature)

    const userId = localStorage.getItem('userId')
    // localStorage izole anahtar — envanter/arşiv listesine karışmaz
    addTemporaryAnalysis({
      id: analysisLocalId,
      userId: userId ? Number(userId) : null,
      name: savedName,
      color: savedColor,
      wkt,
      createdAt: new Date().toISOString(),
    })

    const analysis = await analyzeTemporaryWkt(wkt)

    if (analysis) {
      const mapGeom = feature.getGeometry()
      const extent = mapGeom?.getExtent()
      const centerCoord = extent
        ? [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2]
        : null

      if (centerCoord) {
        showAttributeOverlay(
          {
            ...analysis,
            isTemporary: true,
            analysisWkt: wkt,
            analysisLocalId,
            name: savedName,
            color: savedColor,
            geometryType: 'Polygon',
          },
          centerCoord,
          feature,
        )
      }
    }

    pendingFeatureRef.current = null
    pendingGeometryTypeRef.current = null
    setIsPopupOpen(false)
    setIsSaving(false)
    setDrawPopupKind('save')
  }

  /**
   * OpenLayers Draw yaşam döngüsü — drawstart'ta kısayol kilidi, drawend/abort'ta sıfırlama.
   * Araç seçiliyken (henüz çizilmemiş) Q/W/E/T serbestçe değiştirilebilir.
   */
  const attachDrawLifecycleListeners = (draw, onDrawEnd) => {
    draw.on('drawstart', () => {
      // İlk köşe/nokta kondu — oyun içi kısayol kilidi tam bu anda devreye girer
      setIsCurrentlyDrawing(true)
    })

    draw.on('drawend', (event) => {
      setIsCurrentlyDrawing(false)
      setActiveTool(null)
      onDrawEnd(event)
    })

    draw.on('drawabort', () => {
      // abortDrawing sonrası yalnızca "şu an çizim yapılıyor mu?" bayrağı düşer.
      // Interaction haritada kalır; kullanıcı aynı araçla devam edebilir.
      setIsCurrentlyDrawing(false)
    })
  }

  const startDrawing = (type) => {
    const requiredPermission = GEOMETRY_PERMISSION_MAP[type]
    if (requiredPermission && !hasPermission(requiredPermission)) {
      window.alert('Bu çizim türü için yetkiniz bulunmuyor.')
      return
    }

    const map = mapInstanceRef.current
    const vectorSource = vectorSourceRef.current
    if (!map || !vectorSource) return

    if (locationAnalysisDrawActiveRef.current) {
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
    }

    // Önceki kaydedilmemiş çizim varsa iptal et (çakışmayı önler)
    if (isPopupOpen || isPoiPopupOpen || isRouteDrawingMode) {
      handleCancelDrawing()
      handleCancelPoiDrawing()
      clearRouteDraftLayer()
      setIsRouteDrawingMode(false)
      detachSerialStationListeners()
    }

    // Başka araç seçiliyse kaldır — çizim yapılmadan Q→W geçişi anlık olur
    if (drawInteractionRef.current) {
      const previousDraw = drawInteractionRef.current
      previousDraw.abortDrawing()
      map.removeInteraction(previousDraw)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    const draw = new Draw({
      source: vectorSource,
      type,
      // Sol tık + geofence kontrolü — yetki alanı dışında köşe/nokta konulamaz, toast gösterilir
      condition: createGeofenceInteractionCondition(permissionsRef, boundarySourceRef, notifyGeofenceDenied),
    })

    const defaultColor = preferencesRef.current?.defaultDrawColor || DEFAULT_DRAWING_COLOR

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature

      pendingFeatureRef.current = feature
      pendingGeometryTypeRef.current = type
      feature.set('geometryType', type)
      feature.set('color', defaultColor)
      applyFeatureStyle(feature)

      setDrawingName('')
      setSelectedColor(defaultColor)
      setPendingMeasurements(
        computeGeodesicFromGeometry(
          feature.getGeometry(),
          type,
          mapInstanceRef.current?.getView()?.getProjection(),
        ),
      )
      setIsPopupOpen(true)

      stopDrawing()
    })

    attachDrawMeasureOverlay(draw, type)

    map.addInteraction(draw)
    drawInteractionRef.current = draw
    isDrawingActiveRef.current = true
    setActiveTool(type)
  }

  /** Operatör POI Point çizimi — kayıt sonrası siyah stil, özel popup */
  const startPoiDrawing = () => {
    if (!hasPermission(PERMISSIONS.POI_CREATE)) {
      window.alert('POI ekleme yetkiniz bulunmuyor.')
      return
    }

    const map = mapInstanceRef.current
    const poiSource = poiSourceRef.current
    if (!map || !poiSource) return

    if (locationAnalysisDrawActiveRef.current) {
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
    }

    // Çizim sırasında WFS katmanının görünür olması gerekir
    setIsPoiVisible(true)
    isPoiVisibleRef.current = true
    poiLayerRef.current?.setVisible(true)
    poiWmsLayerRef.current?.setVisible(true)

    if (isPopupOpen) handleCancelDrawing()
    if (isPoiPopupOpen) handleCancelPoiDrawing()
    if (isRouteDrawingMode) {
      clearRouteDraftLayer()
      setIsRouteDrawingMode(false)
      detachSerialStationListeners()
    }

    if (drawInteractionRef.current) {
      const previousDraw = drawInteractionRef.current
      previousDraw.abortDrawing()
      map.removeInteraction(previousDraw)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    const draw = new Draw({
      source: poiSource,
      type: 'Point',
      condition: createGeofenceInteractionCondition(permissionsRef, boundarySourceRef, notifyGeofenceDenied),
    })

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature
      pendingFeatureRef.current = feature
      pendingGeometryTypeRef.current = 'Point'
      feature.set('geometryType', 'Point')
      feature.set('isPoi', true)
      feature.set('color', POI_DEFAULT_COLOR)
      feature.setStyle(createPoiPointStyle())
      setIsPoiPopupOpen(true)
      stopDrawing()
    })

    map.addInteraction(draw)
    drawInteractionRef.current = draw
    isDrawingActiveRef.current = true
    setActiveTool('poi')
  }

  /**
   * Seri durak ekleme — Draw(Point). Her drawend → tempStations.
   * "Durak Seçimini Bitir" / sağ tık → RouteEditPopup.
   */
  const startRouteDrawing = () => {
    const map = mapInstanceRef.current
    const routeSource = routeDraftSourceRef.current
    if (!map || !routeSource) return

    if (locationAnalysisDrawActiveRef.current) {
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
    }

    if (isPopupOpen) handleCancelDrawing()
    if (isPoiPopupOpen) handleCancelPoiDrawing()
    if (stationAddPopup) setStationAddPopup(null)
    if (routeEditPopup) setRouteEditPopup(null)

    clearRouteDraftLayer()
    setTempStations([])
    detachSerialStationListeners()

    if (drawInteractionRef.current) {
      const previousDraw = drawInteractionRef.current
      previousDraw.abortDrawing()
      map.removeInteraction(previousDraw)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    if (snapInteractionRef.current) {
      map.removeInteraction(snapInteractionRef.current)
      snapInteractionRef.current = null
    }

    const syncTempStationsFromSource = () => {
      const stations = routeSource.getFeatures()
        .filter((f) => f.get('isRouteStation'))
        .sort((a, b) => (a.get('orderIndex') ?? 0) - (b.get('orderIndex') ?? 0))
        .map((f, index) => {
          const g = f.getGeometry()?.clone()
          if (!g) return null
          g.transform('EPSG:3857', 'EPSG:4326')
          return { wkt: wktFormat.writeGeometry(g), orderIndex: index }
        })
        .filter(Boolean)
      setTempStations(stations)
      return stations
    }

    const finishSerialStationMode = () => {
      if (!isRouteDrawingModeRef.current) return
      const stations = syncTempStationsFromSource()
      if (stations.length === 0) {
        toast.error('En az bir durak ekleyin.')
        return
      }

      if (drawInteractionRef.current) {
        map.removeInteraction(drawInteractionRef.current)
        drawInteractionRef.current = null
      }
      isRouteDrawingModeRef.current = false
      isDrawingActiveRef.current = false
      setIsRouteDrawingMode(false)
      setIsCurrentlyDrawing(false)
      setActiveTool(null)
      toast.dismiss('route-draw-hint')
      setRouteEditPopup({ createDraft: { stations } })
    }

    finishSerialStationModeRef.current = finishSerialStationMode

    const geofenceCondition = createGeofenceInteractionCondition(
      permissionsRef,
      boundarySourceRef,
      notifyGeofenceDenied,
    )

    const draw = new Draw({
      source: routeSource,
      type: 'Point',
      // Shift+tık StationAddPopup'a gider; Draw yalnızca düz sol tıkta nokta ekler
      condition: (mapEvent) => {
        if (mapEvent.originalEvent?.shiftKey) return false
        return geofenceCondition(mapEvent)
      },
    })

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature
      const orderIndex = routeSource.getFeatures().filter((f) => f.get('isRouteStation')).length
      feature.set('isRouteStation', true)
      feature.set('orderIndex', orderIndex)
      feature.set('geometryType', 'Point')
      feature.setStyle(createRouteDraftStationStyle(orderIndex))
      syncTempStationsFromSource()
    })

    map.addInteraction(draw)
    drawInteractionRef.current = draw
    isRouteDrawingModeRef.current = true
    isDrawingActiveRef.current = true
    setIsRouteDrawingMode(true)
    setIsCurrentlyDrawing(true)
    setActiveTool('route')

    toast('Haritaya tıklayarak durak ekleyin. Shift+tık ile mevcut hatta tekil durak. Bitirmek için «Durak Seçimini Bitir» veya sağ tık.', {
      id: 'route-draw-hint',
      duration: 5000,
    })
  }

  const handleCancelRouteCreate = () => {
    setRouteEditPopup(null)
    setTempStations([])
    clearRouteDraftLayer()
    isRouteDrawingModeRef.current = false
    setIsRouteDrawingMode(false)
    detachSerialStationListeners()
    stopDrawing()
    setActiveTool(null)
    finishSerialStationModeRef.current = null
    toast.dismiss('route-draw-hint')
  }

  const handleRouteCreateSaved = () => {
    setRouteEditPopup(null)
    setTempStations([])
    clearRouteDraftLayer()
    isRouteDrawingModeRef.current = false
    setIsRouteDrawingMode(false)
    detachSerialStationListeners()
    stopDrawing()
    setActiveTool(null)
    finishSerialStationModeRef.current = null
    toast.dismiss('route-draw-hint')
    refreshArchiveListRef.current?.()
    refreshRoutesListRef.current?.()
    setIsTransportVisible(true)
    setIsOsrmRoutesVisible(true)
    isTransportVisibleRef.current = true
    isOsrmRoutesVisibleRef.current = true
    refreshTransportRoutesRef.current?.()
  }

  const handleCancelPoiDrawing = () => {
    const feature = pendingFeatureRef.current
    const poiSource = poiSourceRef.current
    if (feature && poiSource && feature.get('isPoi') && !feature.get('poiId')) {
      poiSource.removeFeature(feature)
    }
    stopDrawing()
    setActiveTool(null)
    pendingFeatureRef.current = null
    pendingGeometryTypeRef.current = null
    setIsPoiPopupOpen(false)
    setIsSaving(false)
  }

  const handlePoiSaved = (saved, feature) => {
    const poiSource = poiSourceRef.current
    heatmapPoiCacheRef.current = null
    setHeatmapRebuildToken((n) => n + 1)
    // Geçici Draw feature'ını kaldır — aksi halde kayıt sonrası çift / asılı nokta kalır
    if (feature && poiSource) {
      poiSource.removeFeature(feature)
    }
    pendingFeatureRef.current = null
    pendingGeometryTypeRef.current = null
    setIsPoiPopupOpen(false)
    setIsSaving(false)
    setActiveTool(null)

    setIsPoiVisible(true)
    isPoiVisibleRef.current = true

    // Heatmap modundayken POI WMS/WFS açılmaz; yalnızca kaynak/önbellek güncellenir
    if (!isHeatmapActiveRef.current) {
      poiWmsLayerRef.current?.setVisible(true)
      poiLayerRef.current?.setVisible(true)
    }

    // Yalnızca yeni kaydı haritaya ekle (tüm POI listesini yeniden basma — temiz ekranı bozmasın)
    const persisted = poiDtoToFeature(saved)
    if (persisted && poiSource) {
      poiSource.addFeature(persisted)
    }
    if (saved?.id) {
      addActivePoiId(saved.id)
    }
    if (!isHeatmapActiveRef.current) {
      poiWmsSourceRef.current?.updateParams({ TIME: Date.now() })
    }
    refreshArchiveListRef.current?.()
  }

  const clearUnsavedPoiFeatures = () => {
    const poiSource = poiSourceRef.current
    if (!poiSource) return
    poiSource.getFeatures()
      .filter((feature) => feature.get('isPoi') && !feature.get('poiId'))
      .forEach((feature) => poiSource.removeFeature(feature))
  }

  const writePendingGeometryAsWkt4326 = (geometry3857) => {
    const geometry = geometry3857.clone()
    geometry.transform('EPSG:3857', 'EPSG:4326')
    return wktFormat.writeGeometry(geometry)
  }

  // Analiz modu çizim aracı — yalnızca Polygon, kesik çizgili geçici stil.
  // drawend → drawPopupKind='analyze', isPopupOpen=true → "Analiz Et" butonlu popup açılır
  const startAnalysisDrawing = () => {
    if (!canAccessAnalysis(hasPermission)) {
      window.alert('Analiz araçları için yetkiniz bulunmuyor.')
      return
    }

    const map = mapInstanceRef.current
    const vectorSource = vectorSourceRef.current
    if (!map || !vectorSource) return

    if (locationAnalysisDrawActiveRef.current) {
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
    }

    setFabOpen(false)

    if (isPopupOpen) {
      handleCancelDrawing()
    }

    if (drawInteractionRef.current) {
      const previousDraw = drawInteractionRef.current
      previousDraw.abortDrawing()
      map.removeInteraction(previousDraw)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    const draw = new Draw({
      source: vectorSource,
      type: 'Polygon',
      // Analiz poligonu da geofence yetki alanına tabidir
      condition: createGeofenceInteractionCondition(permissionsRef, boundarySourceRef, notifyGeofenceDenied),
    })

    const defaultColor = preferencesRef.current?.defaultDrawColor || DEFAULT_DRAWING_COLOR

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature
      pendingFeatureRef.current = feature
      pendingGeometryTypeRef.current = 'Polygon'
      feature.set('geometryType', 'Polygon')
      feature.set('color', defaultColor)
      applyFeatureStyle(feature)

      setDrawingName('')
      setSelectedColor(defaultColor)
      setPendingMeasurements(
        computeGeodesicFromGeometry(
          feature.getGeometry(),
          'Polygon',
          mapInstanceRef.current?.getView()?.getProjection(),
        ),
      )
      setDrawPopupKind('analyze')
      setIsPopupOpen(true)
      stopDrawing()
    })

    attachDrawMeasureOverlay(draw, 'Polygon')

    map.addInteraction(draw)
    drawInteractionRef.current = draw
    isDrawingActiveRef.current = true
    setActiveTool('analysis')
  }

  /**
   * Konum Analizi için geçici poligon çizimi.
   * drawend → WKT (EPSG:4326) üretilir, feature kaydedilmez, modal yeniden açılır.
   */
  const startLocationAnalysisDrawing = () => {
    const map = mapInstanceRef.current
    const vectorSource = vectorSourceRef.current
    if (!map || !vectorSource) return

    setFabOpen(false)
    setAnalysisMenuOpen(false)
    setSidebarOpen(false)
    hideAttributeOverlay()
    closeOverlapMenu()

    if (isPopupOpen) {
      handleCancelDrawing()
    }
    if (isPoiPopupOpen) {
      handleCancelPoiDrawing()
    }

    if (drawInteractionRef.current) {
      const previousDraw = drawInteractionRef.current
      previousDraw.abortDrawing()
      map.removeInteraction(previousDraw)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    const draw = new Draw({
      source: vectorSource,
      type: 'Polygon',
      condition: createGeofenceInteractionCondition(
        permissionsRef,
        boundarySourceRef,
        notifyGeofenceDenied,
      ),
    })

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature
      const geometry = feature.getGeometry()?.clone()
      if (geometry) {
        geometry.transform('EPSG:3857', 'EPSG:4326')
        setLocationAnalysisDrawnWkt(wktFormat.writeGeometry(geometry))
      }

      // Geçici çizim — envantere eklenmez
      vectorSource.removeFeature(feature)
      stopDrawing()
      locationAnalysisDrawActiveRef.current = false
      setLocationAnalysisDrawHidden(false)
      toast.dismiss('location-analysis-draw')
      toast.success('Analiz alanı seçildi.')
    })

    map.addInteraction(draw)
    drawInteractionRef.current = draw
    isDrawingActiveRef.current = true
    locationAnalysisDrawActiveRef.current = true
    setActiveTool('locationAnalysis')
    setLocationAnalysisDrawHidden(true)
    toast('Haritada analiz alanını çizin', {
      id: 'location-analysis-draw',
      duration: 5000,
    })
  }

  const cancelLocationAnalysisDrawing = () => {
    if (!locationAnalysisDrawActiveRef.current) {
      setLocationAnalysisDrawHidden(false)
      return
    }
    cancelActiveDrawTool()
  }

  const handleLocationAnalysisMapDrawnConsumed = useCallback(() => {
    setLocationAnalysisDrawnWkt(null)
  }, [])

  const clearSuitabilityHeatmapLayer = useCallback(() => {
    const source = suitabilityHeatmapSourceRef.current
    const layer = suitabilityHeatmapLayerRef.current
    source?.clear()
    layer?.setVisible(false)
    setIsSuitabilityHeatmapActive(false)
  }, [setIsSuitabilityHeatmapActive])

  useEffect(() => {
    return registerSuitabilityClearHandler(clearSuitabilityHeatmapLayer)
  }, [registerSuitabilityClearHandler, clearSuitabilityHeatmapLayer])

  const applySuitabilityHeatmap = useCallback((pois) => {
    const map = mapInstanceRef.current
    const source = suitabilityHeatmapSourceRef.current
    const layer = suitabilityHeatmapLayerRef.current
    if (!map || !source || !layer) return

    const list = Array.isArray(pois) ? pois : []
    source.clear()

    const features = list
      .map((poi) => {
        const x = Number(poi.x ?? poi.X)
        const y = Number(poi.y ?? poi.Y)
        const weight = Number(poi.weight ?? poi.Weight)
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null

        return new Feature({
          geometry: new Point(fromLonLat([x, y])),
          weight: Number.isFinite(weight) ? weight : 0,
          poiId: poi.id ?? poi.Id,
          name: poi.name ?? poi.Name,
          categoryName: poi.categoryName ?? poi.CategoryName,
        })
      })
      .filter(Boolean)

    if (features.length === 0) return

    source.addFeatures(features)
    layer.setVisible(true)
    setIsSuitabilityHeatmapActive(true)

    // Isı haritasının net görünmesi için POI WMS/WFS katmanlarını gizle
    setIsPoiVisible(false)

    const extent = source.getExtent()
    if (extent && extent.every((value) => Number.isFinite(value))) {
      map.getView().fit(extent, {
        padding: [80, 80, 80, 80],
        maxZoom: 16,
        duration: 450,
      })
    }

    closeLocationAnalysis()
    setLocationAnalysisDrawHidden(false)
    setLocationAnalysisDrawnWkt(null)
  }, [closeLocationAnalysis, setIsPoiVisible, setIsSuitabilityHeatmapActive])

  const handleCloseLocationAnalysis = useCallback(() => {
    if (locationAnalysisDrawActiveRef.current) {
      cancelActiveDrawTool()
    }
    closeLocationAnalysis()
    setLocationAnalysisDrawHidden(false)
    setLocationAnalysisDrawnWkt(null)
  }, [cancelActiveDrawTool, closeLocationAnalysis])

  const clearAll = async () => {
    if (!showClearDrawTool) {
      window.alert('Oturum çizimlerini temizlemek için yetkiniz bulunmuyor.')
      return
    }

    // Aktif çizim modunu kapat
    stopDrawing()
    setActiveTool(null)

    // Konum Analizi ısı haritasını temizle
    clearSuitabilityHeatmapLayer()

    // Açık öznitelik / POI kayıt popup'ı ve harita overlay'ini kapat
    if (isPoiPopupOpen) {
      handleCancelPoiDrawing()
    }
    resetPopupState()
    hideAttributeOverlay()
    closeOverlapMenu()
    setToastMessage(null)

    // Önce backend'de SessionId sıfırla — böylece F5 veya çıkış-giriş sonrası çizimler geri gelmez
    if (hasPermission(PERMISSIONS.MAP_DELETE_FEATURE)) {
      await removeDrawingsFromSession({ createSessionIfMissing: true })
    }

    // Sonra ekrandaki vektör katmanını temizle (anında görsel boşaltma)
    const vectorSource = vectorSourceRef.current
    if (vectorSource) {
      vectorSource.clear()
    }

    // POI katmanını da ekrandan tamamen temizle (soft-delete değil; arşivden tekrar getirilebilir)
    clearActivePoiIds()
    const poiSource = poiSourceRef.current
    if (poiSource) {
      poiSource.clear()
    }
    clearUnsavedPoiFeatures()
    clearRouteDraftLayer()
    setIsRouteDrawingMode(false)
    detachSerialStationListeners()
    poiWmsLayerRef.current?.setVisible(false)
    poiLayerRef.current?.setVisible(false)
    setIsPoiVisible(false)
    isPoiVisibleRef.current = false

    // Geçici analiz kayıtları envanterden ayrı tutulur — harita temizlenince silinir
    clearTemporaryAnalyses()

    // WMS/WFS görünürse gizle — ekran ilk açılış statüsüne döner
    const wmsLayer = wmsLayerRef.current
    const wfsLayer = wfsVectorLayerRef.current
    if (wmsLayer?.getVisible()) {
      wmsLayer.setVisible(false)
      wfsLayer?.setVisible(false)
      wfsVectorSourceRef.current?.clear()
      setIsWmsVisible(false)
    }
  }

  const toggleFab = () => {
    setFabOpen((prev) => !prev)
  }

  const mapActionsRef = useRef({})
  mapActionsRef.current = {
    toggleSidebar,
    setFabOpen,
    setAnalysisMenuOpen,
    setActiveTool,
    startDrawing,
    startAnalysisDrawing,
    clearAnalysisRegions,
  }

  cancelDrawToolRef.current = cancelActiveDrawTool
  startCopyPasteRef.current = startCopyPaste
  cancelCopyPasteRef.current = cancelCopyPaste
  placeCopiedFeatureRef.current = placeCopiedFeature

  /** Global kısayol dinleyicisi — yalnızca fiilen çizim yapılırken kilitlenir */
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (isEditableTarget(document.activeElement)) return

      // Escape — tekil durak ekleme / ad prompt iptali
      if (event.key === 'Escape' && (isSingleStationAddModeRef.current || isStationNamePromptOpen)) {
        event.preventDefault()
        if (isStationNamePromptOpen) {
          cancelStationNamePromptRef.current?.()
        } else {
          cancelDrawToolRef.current?.()
        }
        return
      }

      // Escape — kopyala-yapıştır modundan çık
      if (event.key === 'Escape' && isCopyPastingRef.current) {
        event.preventDefault()
        cancelCopyPasteRef.current?.()
        return
      }

      // Kopyalama modunda diğer tüm kısayollar kilitli
      if (isCopyPastingRef.current) return

      // Fiili çizim sırasında yalnızca "son köşeyi geri al" kısayoluna izin verilir.
      // Q/W/E/T/A gibi diğer kısayollar bu aşamada bilinçli olarak bloklanır.
      if (isCurrentlyDrawing) {
        if (eventMatchesKeybind(event, keybinds.undoLastPoint)) {
          event.preventDefault()
          undoLastSketchPoint()
        }
        return
      }
      if (isMoveModeActiveRef.current) return

      const heatmapKey = preferencesRef.current?.heatmapShortcut ?? 'h'
      if (
        event.key?.length === 1
        && event.key.toLowerCase() === heatmapKey
        && !event.ctrlKey
        && !event.altKey
        && !event.metaKey
      ) {
        event.preventDefault()
        toggleHeatmap()
        return
      }

      // Kopyalama yalnızca çizim dışı durumda ve öznitelik popup'ı açıksa çalışır.
      if (eventMatchesKeybind(event, keybinds.copyFeature)) {
        const sourceFeature = selectedFeatureRef.current
        const canCopy = attributeDetailRef.current
          && sourceFeature
          && !isOverlappingOpenRef.current
          && !sourceFeature.get('isTemporary')
          && !isPopupOpenRef.current

        if (canCopy) {
          event.preventDefault()
          startCopyPasteRef.current?.()
        }
        return
      }

      const actions = mapActionsRef.current

      if (eventMatchesKeybind(event, keybinds.openSidebar)) {
        if (
          !hasPermission(PERMISSIONS.MAP_ARCHIVE_VIEW)
          && !hasPermission(PERMISSIONS.POI_VIEW)
        ) return
        event.preventDefault()
        actions.toggleSidebar()
        return
      }

      if (eventMatchesKeybind(event, keybinds.drawPoint)) {
        if (toolbarMode === 'operator') return
        if (!hasPermission(PERMISSIONS.MAP_DRAW_POINT)) return
        event.preventDefault()
        actions.setFabOpen(true)
        actions.startDrawing('Point')
        return
      }

      if (eventMatchesKeybind(event, keybinds.drawLine)) {
        if (toolbarMode === 'operator') return
        if (!hasPermission(PERMISSIONS.MAP_DRAW_LINE)) return
        event.preventDefault()
        actions.setFabOpen(true)
        actions.startDrawing('LineString')
        return
      }

      if (eventMatchesKeybind(event, keybinds.drawPolygon)) {
        if (toolbarMode === 'operator') return
        if (!hasPermission(PERMISSIONS.MAP_DRAW_POLYGON)) return
        event.preventDefault()
        actions.setFabOpen(true)
        actions.startDrawing('Polygon')
        return
      }

      if (eventMatchesKeybind(event, keybinds.openAnalysis)) {
        if (!canAccessAnalysis(hasPermission)) return
        event.preventDefault()
        actions.setAnalysisMenuOpen(true)
        actions.startAnalysisDrawing()
        return
      }

      if (eventMatchesKeybind(event, keybinds.clearAnalysis)) {
        if (!canAccessAnalysis(hasPermission)) return
        event.preventDefault()
        actions.clearAnalysisRegions()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [keybinds, isCurrentlyDrawing, isCopyPasting, isStationNamePromptOpen, undoLastSketchPoint, permissions, hasPermission, toggleHeatmap, toolbarMode])

  /** Üst bar toggle / kayıt sonrası — GeoServer WMS + WFS ulaşım katmanlarını yeniler */
  const refreshTransportWmsLayers = useCallback(() => {
    const wmsSource = transportWmsSourceRef.current
    const wmsLayer = transportWmsLayerRef.current
    const wfsSource = transportWfsSourceRef.current
    const wfsLayer = transportWfsLayerRef.current
    if (wmsLayer) wmsLayer.setVisible(true)
    if (wfsLayer) wfsLayer.setVisible(true)
    wmsSource?.updateParams({ TIME: String(Date.now()) })
    wfsSource?.clear()
    wfsSource?.refresh()
  }, [])

  /** OSRM rota WMS + WFS kaynaklarını temizleyip yeniler */
  const refreshOsrmRouteLayers = useCallback(() => {
    const wmsSource = osrmWmsSourceRef.current
    const wmsLayer = osrmWmsLayerRef.current
    const wfsSource = osrmWfsSourceRef.current
    const wfsLayer = osrmWfsLayerRef.current
    if (wmsLayer) wmsLayer.setVisible(true)
    if (wfsLayer) wfsLayer.setVisible(true)
    wmsSource?.updateParams({ TIME: String(Date.now()) })
    wfsSource?.clear()
    wfsSource?.refresh()
  }, [])

  /** Haritadan tekil durak ekleme modunu kapatır */
  const stopSingleStationAddMode = useCallback(() => {
    const map = mapInstanceRef.current
    if (snapInteractionRef.current && map) {
      map.removeInteraction(snapInteractionRef.current)
      snapInteractionRef.current = null
    }
    if (drawInteractionRef.current && isSingleStationAddModeRef.current && map) {
      drawInteractionRef.current.abortDrawing()
      map.removeInteraction(drawInteractionRef.current)
      drawInteractionRef.current = null
    }
    // Snap yardımcısı olarak eklenen geçici güzergah feature'ını temizle
    transportWfsSourceRef.current
      ?.getFeatures()
      .filter((feature) => feature.get('isSnapHelper'))
      .forEach((feature) => transportWfsSourceRef.current.removeFeature(feature))
    singleStationDrawSourceRef.current?.clear()
    transportSnapSourceRef.current?.clear()
    isSingleStationAddModeRef.current = false
    isDrawingActiveRef.current = false
    setIsSingleStationAddMode(false)
    setIsCurrentlyDrawing(false)
    setActiveTool(null)
  }, [])

  /** Mevcut güzergaha haritadan serbest Point ile tekil durak ekleme */
  const startSingleStationAddMode = useCallback((routeId) => {
    const map = mapInstanceRef.current
    if (!map || !routeId) return

    setRouteEditPopup(null)

    if (isPopupOpen) handleCancelDrawing()
    if (isPoiPopupOpen) handleCancelPoiDrawing()
    if (isRouteDrawingMode) {
      clearRouteDraftLayer()
      setTempStations([])
      setIsRouteDrawingMode(false)
      detachSerialStationListeners()
    }
    if (drawInteractionRef.current && !isSingleStationAddModeRef.current) {
      drawInteractionRef.current.abortDrawing()
      map.removeInteraction(drawInteractionRef.current)
      drawInteractionRef.current = null
      setIsCurrentlyDrawing(false)
    }

    stopSingleStationAddMode()
    setIsTransportVisible(true)
    isTransportVisibleRef.current = true
    transportWmsLayerRef.current?.setVisible(true)
    transportWfsLayerRef.current?.setVisible(true)
    refreshTransportWmsLayers()

    if (!singleStationDrawSourceRef.current) {
      singleStationDrawSourceRef.current = new VectorSource()
    }
    singleStationDrawSourceRef.current.clear()

    const geofenceCondition = createGeofenceInteractionCondition(
      permissionsRef,
      boundarySourceRef,
      notifyGeofenceDenied,
    )

    const draw = new Draw({
      source: singleStationDrawSourceRef.current,
      type: 'Point',
      condition: geofenceCondition,
    })

    map.addInteraction(draw)
    drawInteractionRef.current = draw

    attachDrawLifecycleListeners(draw, (event) => {
      const feature = event.feature
      const geometry = feature.getGeometry()?.clone()
      singleStationDrawSourceRef.current?.removeFeature(feature)
      stopSingleStationAddMode()

      if (!geometry) {
        toast.error('Geçersiz durak konumu.')
        openRouteEditPopup(routeId)
        return
      }

      geometry.transform('EPSG:3857', 'EPSG:4326')
      const stationWkt = wktFormat.writeGeometry(geometry)
      setPendingStationAdd({ routeId: Number(routeId), stationWkt })
      setStationNameInput('')
      setIsStationNamePromptOpen(true)
    })

    isDrawingActiveRef.current = true
    isSingleStationAddModeRef.current = true
    setIsSingleStationAddMode(true)
    toast('Haritaya tıklayarak yeni durağı yerleştirin.', { id: 'station-add-hint', duration: 4000 })
  }, [
    clearRouteDraftLayer,
    isPoiPopupOpen,
    isPopupOpen,
    isRouteDrawingMode,
    notifyGeofenceDenied,
    openRouteEditPopup,
    refreshTransportWmsLayers,
    setIsTransportVisible,
    stopSingleStationAddMode,
  ])

  const handleSaveStationName = async () => {
    if (!pendingStationAdd || !stationNameInput.trim()) {
      toast.error('Durak adı boş olamaz.')
      return
    }

    setIsSavingStation(true)
    try {
      await createTransportStation({
        routeId: pendingStationAdd.routeId,
        name: stationNameInput.trim(),
        stationWkt: pendingStationAdd.stationWkt,
      })
      toast.success('Durak eklendi.')
      const routeId = pendingStationAdd.routeId
      setIsStationNamePromptOpen(false)
      setPendingStationAdd(null)
      setStationNameInput('')
      refreshTransportWmsLayers()
      refreshArchiveList()
      refreshRoutesList()
      openRouteEditPopup(routeId)
    } catch (err) {
      toast.error(err.message || 'Durak eklenemedi.')
    } finally {
      setIsSavingStation(false)
    }
  }

  const handleCancelStationName = () => {
    const routeId = pendingStationAdd?.routeId
    setIsStationNamePromptOpen(false)
    setPendingStationAdd(null)
    setStationNameInput('')
    stopSingleStationAddMode()
    if (routeId) openRouteEditPopup(routeId)
  }

  transportManagementCancelRef.current = () => {
    stopSingleStationAddMode()
    const routeId = routeEditPopupRef.current?.routeId || pendingStationAdd?.routeId
    if (routeId) openRouteEditPopup(routeId)
  }
  cancelStationNamePromptRef.current = handleCancelStationName

  refreshTransportRoutesRef.current = refreshTransportWmsLayers
  refreshOsrmRoutesRef.current = refreshOsrmRouteLayers

  useEffect(() => {
    const wmsLayer = transportWmsLayerRef.current
    const wmsSource = transportWmsSourceRef.current
    const wfsLayer = transportWfsLayerRef.current
    const wfsSource = transportWfsSourceRef.current
    if (!wmsLayer) return undefined

    if (!isTransportVisible) {
      wmsLayer.setVisible(false)
      wfsLayer?.setVisible(false)
      wfsSource?.clear()
      return undefined
    }

    wmsLayer.setVisible(true)
    wfsLayer?.setVisible(true)
    wmsSource?.updateParams({ TIME: String(Date.now()) })
    wfsSource?.refresh()
    return undefined
  }, [isTransportVisible])

  useEffect(() => {
    const wmsLayer = osrmWmsLayerRef.current
    const wmsSource = osrmWmsSourceRef.current
    const wfsLayer = osrmWfsLayerRef.current
    const wfsSource = osrmWfsSourceRef.current
    if (!wmsLayer) return undefined

    if (!isOsrmRoutesVisible) {
      wmsLayer.setVisible(false)
      wfsLayer?.setVisible(false)
      wfsSource?.clear()
      return undefined
    }

    wmsLayer.setVisible(true)
    wfsLayer?.setVisible(true)
    wmsSource?.updateParams({ TIME: String(Date.now()) })
    wfsSource?.refresh()
    return undefined
  }, [isOsrmRoutesVisible])

  // Yol tarifi + ulaşılabilirlik başlangıç marker senkronu
  useEffect(() => {
    const source = directionsMarkerSourceRef.current
    if (!source) return

    source.clear()
    directionsWaypoints.forEach((waypoint, index) => {
      if (!waypoint.coord) return
      const isFirst = index === 0
      const isLast = index === directionsWaypoints.length - 1
      const kind = isFirst ? 'start' : isLast ? 'end' : 'waypoint'
      const label = isFirst ? 'A' : isLast ? 'B' : String(index)
      const feature = new Feature({
        geometry: new Point(fromLonLat([waypoint.coord.lon, waypoint.coord.lat])),
      })
      feature.set('directionsPoint', kind)
      feature.set('directionsLabel', label)
      feature.setStyle(createDirectionsMarkerStyle(kind, label))
      source.addFeature(feature)
    })

    if (analysisStartPoint?.lat != null && analysisStartPoint?.lon != null) {
      const feature = new Feature({
        geometry: new Point(fromLonLat([analysisStartPoint.lon, analysisStartPoint.lat])),
      })
      feature.set('directionsPoint', 'analysis')
      feature.set('directionsLabel', '●')
      feature.setStyle(createDirectionsMarkerStyle('analysis', '●'))
      source.addFeature(feature)
    }
  }, [directionsWaypoints, analysisStartPoint])

  const clearDirectionsRoute = useCallback(() => {
    directionsRouteSourceRef.current?.clear()
  }, [])

  const clearAccessibilityHeatmap = useCallback(() => {
    const source = accessibilityHeatmapSourceRef.current
    const layer = accessibilityHeatmapLayerRef.current
    source?.clear()
    layer?.setVisible(false)
  }, [])

  // Durak Kapsamı / Kör Nokta — moveend + debounce → dual heatmap
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !isCoverageActive) {
      clearCoverageLayers()
      return undefined
    }

    let debounceTimer = null
    let requestSeq = 0
    let cancelled = false

    const publishCurrentBbox = () => {
      const size = map.getSize()
      if (!size) return
      const extent = map.getView().calculateExtent(size)
      if (!extent || extent.length < 4) return

      // Zoom out'ta piksel radius kabalaşmasın diye yarıçapı zoom'a göre sıkıştır
      const currentZoom = map.getView().getZoom() ?? 0
      const dynamicRadius = currentZoom > 14 ? 15 : currentZoom > 11 ? 8 : 4
      coverageHeatmapLayerRef.current?.setRadius(dynamicRadius)
      blindSpotHeatmapLayerRef.current?.setRadius(Math.max(2, dynamicRadius - 2))

      const [minX, minY, maxX, maxY] = extent
      const seq = ++requestSeq
      fetchCoverageData(minX, minY, maxX, maxY)
        .then((data) => {
          if (cancelled || seq !== requestSeq) return
          applyCoverageDualHeatmap(data)
        })
        .catch((err) => {
          if (cancelled || seq !== requestSeq) return
          console.error('coverage-blindspots isteği başarısız:', err)
          toast.error('Kapsam analizi yüklenemedi')
        })
    }

    const handleMoveEnd = () => {
      if (debounceTimer != null) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = null
        publishCurrentBbox()
      }, 500)
    }

    map.on('moveend', handleMoveEnd)
    publishCurrentBbox()

    return () => {
      cancelled = true
      if (debounceTimer != null) clearTimeout(debounceTimer)
      map.un('moveend', handleMoveEnd)
      clearCoverageLayers()
    }
  }, [isCoverageActive])

  const applyAccessibilityHeatmap = useCallback((surfacePoints) => {
    const map = mapInstanceRef.current
    const source = accessibilityHeatmapSourceRef.current
    const layer = accessibilityHeatmapLayerRef.current
    if (!map || !source || !layer) return

    const list = Array.isArray(surfacePoints) ? surfacePoints : []
    source.clear()

    const features = list
      .map((point) => {
        const lon = Number(point.lon ?? point.Lon)
        const lat = Number(point.lat ?? point.Lat)
        const weight = Number(point.weight ?? point.Weight)
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null

        const feature = new Feature({
          geometry: new Point(fromLonLat([lon, lat])),
        })
        feature.set('weight', Number.isFinite(weight) ? Math.min(1, Math.max(0.1, weight)) : 0.5)
        feature.set('durationSeconds', point.durationSeconds ?? point.DurationSeconds)
        feature.set('isReachabilitySurface', true)
        return feature
      })
      .filter(Boolean)

    if (features.length === 0) {
      layer.setVisible(false)
      return
    }

    source.addFeatures(features)
    layer.setVisible(true)

    const extent = source.getExtent()
    if (extent && extent.every((value) => Number.isFinite(value))) {
      map.getView().fit(extent, {
        padding: [80, 80, 80, 80],
        maxZoom: 15,
        duration: 450,
      })
    }
  }, [])

  const focusDirectionsCoordinate = useCallback((coord) => {
    const map = mapInstanceRef.current
    if (!map || !coord || !Number.isFinite(coord.lat) || !Number.isFinite(coord.lon)) return
    map.getView().animate({
      center: fromLonLat([coord.lon, coord.lat]),
      zoom: Math.max(map.getView().getZoom() ?? DEFAULT_ZOOM, 16),
      duration: 650,
      easing: easeOut,
    })
  }, [])

  const drawDirectionsRoute = useCallback(async (routeResult) => {
    const source = directionsRouteSourceRef.current
    const map = mapInstanceRef.current
    if (!source || !map) return

    source.clear()
    const steps = Array.isArray(routeResult?.steps) ? routeResult.steps : []

    for (const step of steps) {
      const start = step.startCoord
      const end = step.endCoord
      if (!start || !end) continue
      if (![start.lat, start.lon, end.lat, end.lon].every(Number.isFinite)) continue

      let coordinates4326 = await fetchOsrmRouteCoordinates(
        start.lon,
        start.lat,
        end.lon,
        end.lat,
        step.type,
      )

      // OSRM yoksa düz çizgi fallback
      if (!coordinates4326?.length) {
        coordinates4326 = [
          [start.lon, start.lat],
          [end.lon, end.lat],
        ]
      }

      const line = new LineString(coordinates4326).transform('EPSG:4326', 'EPSG:3857')
      const feature = new Feature({ geometry: line })
      const kind = step.type === 'Transit' ? 'transit' : 'walk'
      feature.set('directionsKind', kind)
      feature.set('directionsStepType', step.type)
      source.addFeature(feature)
    }

    const extent = source.getExtent()
    if (extent && extent.every(Number.isFinite) && extent[0] !== Infinity) {
      map.getView().fit(extent, {
        padding: [80, 80, 80, 80],
        maxZoom: 16,
        duration: 1000,
        easing: easeOut,
      })
    }
  }, [])

  const handleDrawToolClick = (type) => {
    startDrawing(type)
  }

  const handleAnalysisDrawClick = () => {
    startAnalysisDrawing()
  }

  // Yatay sıra: Nokta → Çizgi → Poligon → Güzergah → POI → Silme (en sonda)
  const inventoryFabItems = ARC_FAB_ITEMS
  let fabIndex = 0
  const inventoryPositions = showInventoryDrawTools
    ? inventoryFabItems.map(() => getRowPosition(fabIndex++))
    : []
  const routeFabPosition = showRouteDrawTool ? getRowPosition(fabIndex++) : null
  const poiFabPosition = showPoiDrawTool ? getRowPosition(fabIndex++) : null
  const clearPosition = showClearDrawTool ? getRowPosition(fabIndex++) : null

  const fabSideExtent = Math.max(
    MAIN_FAB_SIZE,
    ...(inventoryPositions.map((p) => p.left + CHILD_FAB_SIZE)),
    routeFabPosition ? routeFabPosition.left + CHILD_FAB_SIZE : 0,
    poiFabPosition ? poiFabPosition.left + CHILD_FAB_SIZE : 0,
    clearPosition ? clearPosition.left + CHILD_FAB_SIZE : 0,
  )
  const fabContainerWidth = fabSideExtent + 8
  const fabContainerHeight = MAIN_FAB_SIZE + 8

  const canUseAnalysis = canAccessAnalysis(hasPermission)
  const canClearSession = showClearDrawTool && (
    hasPermission(PERMISSIONS.MAP_DELETE_FEATURE) || toolbarMode === 'operator' || toolbarMode === 'admin'
  )

  return (
    <div className="relative h-full w-full overflow-hidden overscroll-none">
      <div
        ref={mapRef}
        className="absolute inset-0 z-0 h-full w-full"
      />

      {/*
        Çakışma Seçim Menüsü — createPortal ile document.body'ye enjekte edilir.
        OpenLayers harita konteynerinin DOM'unu yönettiği alanın dışında kalır;
        böylece insertBefore çakışması (NotFoundError) önlenir.
        position: fixed + clientX/clientY → tıklanan noktanın üzerinde konumlanır.
      */}
      {isOverlappingOpen && overlappingFeatures.length > 0 && createPortal(
        <div
          ref={overlapMenuRef}
          className="pointer-events-auto fixed z-[1000] w-64 rounded-xl border border-slate-800 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-sm"
          style={{ left: menuPosition.x, top: menuPosition.y }}
          role="dialog"
          aria-label="Çakışan nesneler arasından seçim yapın"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
            Seçim Yapınız
          </p>

          <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
            {overlappingFeatures.map((feature) => {
              const geometryType = feature.get('geometryType') || feature.getGeometry()?.getType()
              const name = feature.get('name') || '-'
              const color = feature.get('color') || DEFAULT_DRAWING_COLOR
              const isAnalysisRegion = feature.get('isTemporary') === true
              const itemKey = isAnalysisRegion
                ? `temp-${feature.get('analysisLocalId') || feature.ol_uid}`
                : feature.get('archiveKey')
                  || `${geometryType}-${feature.get('drawingId')}-${feature.ol_uid}`

              return (
                <button
                  key={itemKey}
                  type="button"
                  onClick={(e) => handleOverlapSelection(e, feature)}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-2 transition-colors hover:bg-slate-800"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <OverlapGeometryIcon geometryType={geometryType} />
                    <div className="min-w-0 flex flex-col items-start">
                      {isAnalysisRegion && (
                        <span className="text-[10px] font-medium text-cyan-400">Analiz Bölgesi</span>
                      )}
                      <span
                        className="max-w-[120px] truncate text-sm font-medium text-white"
                        title={name}
                      >
                        {name}
                      </span>
                    </div>
                  </div>
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded border border-white/10"
                    style={{ backgroundColor: color }}
                    title="Çizim rengi"
                  />
                </button>
              )
            })}
          </div>
        </div>,
        document.body,
      )}

      {/* OpenLayers Overlay DOM — poligon öznitelik detayı burada render edilir */}
      <div
        ref={attributePopupRef}
        className="pointer-events-auto absolute z-30 min-w-[260px] max-w-xs rounded-xl border border-slate-600 bg-slate-950/95 p-4 shadow-2xl shadow-black/50"
      >
        {attributeDetail && (
          <>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                  {attributeDetail.isTransportRoute
                    ? 'Güzergah Bilgisi'
                    : attributeDetail.isTransportStation
                      ? 'Durak Bilgisi'
                      : attributeDetail.isPoi
                        ? 'POI Bilgisi'
                        : attributeDetail.isTemporary
                          ? 'Analiz Bölgesi'
                          : 'Öznitelik Detayı'}
                </p>
                {!isEditing && (
                  <h3 className="text-base font-semibold text-white">{attributeDetail.name}</h3>
                )}
              </div>
              <div className="flex items-center gap-1">
                {!isEditing && attributeDetail.isTemporary && (
                  <button
                    type="button"
                    onClick={handleStartMoveMode}
                    className="rounded-md p-1 text-cyan-400 hover:bg-slate-800 hover:text-cyan-300"
                    aria-label="Analiz bölgesini taşı"
                    title="Konumu Taşı"
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                      />
                    </svg>
                  </button>
                )}
                {!isEditing && !attributeDetail.isTemporary && !attributeDetail.isPoi && !attributeDetail.isTransportRoute && !attributeDetail.isTransportStation && (
                  <>
                    {['Point', 'LineString', 'Polygon'].includes(attributeDetail.geometryType) && (
                      <button
                        type="button"
                        onClick={handleStartMoveMode}
                        className="rounded-md p-1 text-cyan-400 hover:bg-slate-800 hover:text-cyan-300"
                        aria-label="Konum değiştir (sürükle)"
                        title="Konum Değiştir"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                          />
                        </svg>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleStartEditing}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      aria-label="Öznitelikleri düzenle"
                    >
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={hideAttributeOverlay}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  aria-label="Detayı kapat"
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {isEditing ? (
              <div className="space-y-3">
                <div>
                  <label htmlFor="edit-drawing-name" className="mb-1 block text-xs text-slate-400">
                    İsim
                  </label>
                  <input
                    id="edit-drawing-name"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="edit-drawing-color" className="mb-1 block text-xs text-slate-400">
                    Renk
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="edit-drawing-color"
                      type="color"
                      value={editColor}
                      onChange={(e) => setEditColor(e.target.value)}
                      className="h-10 w-14 cursor-pointer rounded border border-slate-600 bg-transparent"
                    />
                    <span className="text-sm text-slate-300">{editColor}</span>
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveAttributeEdit}
                    disabled={isUpdating}
                    className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    {isUpdating ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEditing}
                    disabled={isUpdating}
                    className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-60"
                  >
                    İptal
                  </button>
                </div>
              </div>
            ) : attributeDetail.isPoi ? (
              <div className="space-y-2 rounded-lg bg-slate-900/80 p-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Kategori</span>
                  <span className="text-right font-medium text-white">
                    {attributeDetail.categoryPath || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="shrink-0 text-slate-400">Mesai Saatleri</span>
                  <span className="max-w-[14rem] text-right text-xs font-medium leading-relaxed text-white">
                    {formatWorkingHoursSummary(attributeDetail.workingHours)}
                  </span>
                </div>
                {canManagePoi(
                  roleNames,
                  attributeDetail.userId,
                  Number(localStorage.getItem('userId')),
                ) && attributeDetail.poiId && (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPoiDrawing({
                          id: attributeDetail.poiId,
                          isPoi: true,
                          geometryType: 'Poi',
                          name: attributeDetail.name,
                          categoryId: attributeDetail.categoryId
                            || selectedFeatureRef.current?.get('categoryId'),
                          categoryPath: attributeDetail.categoryPath,
                          categoryName: attributeDetail.categoryName,
                          workingHours: attributeDetail.workingHours === '—'
                            ? ''
                            : attributeDetail.workingHours,
                          wkt: attributeDetail.wkt || '',
                          userId: attributeDetail.userId,
                          color: attributeDetail.color || POI_DEFAULT_COLOR,
                        })
                      }}
                      className="flex-1 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-sm font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25"
                    >
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDeletePoiConfirmOpen(true)}
                      className="flex-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-300 transition-colors hover:bg-red-500/20"
                    >
                      Sil
                    </button>
                  </div>
                )}
                {!attributeDetail.poiId && (
                  <button
                    type="button"
                    onClick={() => {
                      const feature = selectedFeatureRef.current
                      const poiSource = poiSourceRef.current
                      if (feature && poiSource) {
                        poiSource.removeFeature(feature)
                      }
                      hideAttributeOverlay()
                    }}
                    className="mt-2 w-full rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
                  >
                    Kaydedilmemiş noktayı kaldır
                  </button>
                )}
              </div>
            ) : attributeDetail.isTransportRoute || attributeDetail.isTransportStation ? (
              <div className="space-y-2 rounded-lg bg-slate-900/80 p-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Tip</span>
                  <span className="font-medium text-white">
                    {attributeDetail.isTransportRoute ? 'Güzergah' : 'Durak'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Adı</span>
                  <span className="text-right font-medium text-white">{attributeDetail.name || '—'}</span>
                </div>
              </div>
            ) : (
              <>
                {!attributeDetail.isTemporary && (
                  <div className="mb-3 flex items-center gap-2 text-sm text-slate-300">
                    <span
                      className="inline-block h-4 w-4 rounded border border-slate-600"
                      style={{ backgroundColor: attributeDetail.color || DEFAULT_DRAWING_COLOR }}
                    />
                    <span>{attributeDetail.color || DEFAULT_DRAWING_COLOR}</span>
                  </div>
                )}

                <MeasurementDisplay
                  geometryType={attributeDetail.geometryType}
                  measurements={attributeDetail.measurements}
                />

                {isSystemAdmin && !isEditing && ['Point', 'LineString', 'Polygon'].includes(attributeDetail.geometryType) && (
                  <button
                    type="button"
                    onClick={handleOpenSpatialQuery}
                    className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2.5 text-sm font-medium text-violet-200 transition-colors hover:bg-violet-500/20"
                  >
                    <Search className="h-4 w-4" />
                    Mekânsal Sorgu
                  </button>
                )}

                {/* Geçici analiz poligonu — kesişen envanter sayıları */}
                {attributeDetail.isTemporary && (
                  <div className="space-y-1.5 rounded-lg bg-slate-900/80 p-3 text-sm">
                    {analysisInventoryActionItems.filter((item) => item.count > 0).length === 0 ? (
                      <p className="text-slate-400">Bu alanda envanter bulunamadı.</p>
                    ) : (
                      analysisInventoryActionItems
                        .filter((item) => item.count > 0)
                        .map((item) => {
                          if (!item.loadable) {
                            return (
                              <div
                                key={item.key}
                                className="flex w-full items-center justify-between rounded p-2 text-slate-300"
                              >
                                <span>
                                  <span className="font-semibold text-white">{item.count}</span>
                                  {' '}adet {item.label}
                                </span>
                              </div>
                            )
                          }

                          const isDisabled = loadingInventoryType !== null
                          const isLoading = loadingInventoryType === item.inventoryType

                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => handleLoadInventoryToMap(item.inventoryType)}
                              disabled={isDisabled}
                              className="flex w-full cursor-pointer items-center justify-between rounded p-2 text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span>
                                <span className="font-semibold text-white">{item.count}</span>
                                {' '}adet {item.label}
                              </span>
                              <span className="text-xs text-slate-400">
                                {isLoading ? 'Yükleniyor...' : 'Haritaya ekle'}
                              </span>
                            </button>
                          )
                        })
                    )}
                    <button
                      type="button"
                      onClick={() => setIsDeleteAnalysisConfirmOpen(true)}
                      className="mt-2 w-full rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-300 transition-colors hover:bg-red-500/20"
                    >
                      Analizi Sil
                    </button>
                  </div>
                )}

                {/* Kayıtlı envanter poligonu — iç envanter yükleme butonları */}
                {!attributeDetail.isTemporary && attributeDetail.geometryType === 'Polygon' && (
                  <div className="space-y-1.5 rounded-lg bg-slate-900/80 p-3 text-sm">
                    {inventoryActionItems.length > 0 ? (
                      inventoryActionItems.map((item) => {
                        if (!item.loadable) {
                          return (
                            <div
                              key={item.key}
                              className="flex w-full items-center justify-between rounded-md border border-slate-700/80 px-3 py-2 text-left text-slate-300"
                            >
                              <span>
                                <span className="font-medium text-white">{item.count}</span>
                                {' '}adet {item.label}
                              </span>
                            </div>
                          )
                        }

                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => handleLoadInventoryToMap(item.inventoryType)}
                            disabled={loadingInventoryType !== null}
                            className="flex w-full items-center justify-between rounded-md border border-slate-700/80 px-3 py-2 text-left text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-wait disabled:opacity-60"
                          >
                            <span>
                              <span className="font-medium text-white">{item.count}</span>
                              {' '}adet {item.label}
                            </span>
                            <span className="text-xs text-slate-400">
                              {loadingInventoryType === item.inventoryType ? 'Yükleniyor...' : 'Haritaya ekle'}
                            </span>
                          </button>
                        )
                      })
                    ) : (
                      <p className="text-slate-400">Bu poligon içinde envanter bulunamadı.</p>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Poligon kaydı sonrası envanter analizi toast bildirimi */}
      {toastMessage && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 w-[min(92vw,480px)] -translate-x-1/2">
          <div className="pointer-events-auto rounded-xl border border-emerald-500/40 bg-slate-900/95 px-4 py-3 text-sm text-emerald-100 shadow-xl shadow-black/40">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-emerald-400" aria-hidden="true">✓</span>
              <p className="whitespace-pre-line">{toastMessage}</p>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="ml-auto shrink-0 text-slate-400 hover:text-white"
                aria-label="Bildirimi kapat"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konum değiştirme modu bilgi şeridi */}
      {isMoveModeActive && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 w-[min(92vw,520px)] -translate-x-1/2">
          <div className="rounded-xl border border-cyan-500/50 bg-slate-900/95 px-4 py-3 text-center text-sm text-cyan-100 shadow-xl">
            {isMoveModeActive && moveContextRef.current?.isTemporaryAnalysis
              ? 'Analiz bölgesini sürükleyin. Konum yalnızca analiz için güncellenir (veritabanına kaydedilmez). Sağ tık ile iptal.'
              : 'Şekli sürükleyin (Nokta, Çizgi veya Poligon). Sağ tık ile iptal edebilirsiniz. Fare tekerleği ile zoom yapılabilir.'}
          </div>
        </div>
      )}

      {/* Kopyala-yapıştır modu bilgi şeridi */}
      {isCopyPasting && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 w-[min(92vw,560px)] -translate-x-1/2">
          <div className="rounded-xl border border-indigo-500/50 bg-slate-900/95 px-4 py-3 text-center text-sm text-indigo-100 shadow-xl">
            Kopyalanan şekil fare ucunda — sol tıkla yerleştir, sağ tık veya Escape ile iptal et. Haritayı sürükleyerek gezebilirsiniz.
          </div>
        </div>
      )}

      {/* Tekil durak ekleme modu bilgi şeridi */}
      {isSingleStationAddMode && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 w-[min(92vw,560px)] -translate-x-1/2">
          <div className="rounded-xl border border-emerald-500/50 bg-slate-900/95 px-4 py-3 text-center text-sm text-emerald-100 shadow-xl">
            Güzergah için haritaya tıklayarak yeni durak ekleyin. Escape ile iptal edebilirsiniz.
          </div>
        </div>
      )}

      {/*
        Rol tabanlı çizim FAB — taşıma / heatmap / mekânsal sorgu modunda gizlenir.
        cbsuser: nokta/çizgi/poligon | cbsoperator: POI + güzergah + sil | admin: hepsi
      */}
      <div className={`pointer-events-none absolute bottom-5 left-5 z-20 ${isMoveModeActive || isHeatmapActive || isMapViewMode ? 'hidden' : ''}`}>
        <div
          className="pointer-events-auto relative"
          style={{
            width: `${fabContainerWidth}px`,
            height: `${fabContainerHeight}px`,
          }}
        >
          {fabOpen && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 rounded-full border border-dashed border-slate-500/20"
            />
          )}

          {showInventoryDrawTools && inventoryFabItems.map((item, index) => {
            const position = inventoryPositions[index] ?? getRowPosition(index)
            const requiredPermission = GEOMETRY_PERMISSION_MAP[item.type]
            const canDraw = !requiredPermission || hasPermission(requiredPermission)

            return (
              <FabAction
                key={item.label}
                label={canDraw ? item.label : `${item.label} (Yetki yok)`}
                open={fabOpen}
                delay={index * 40}
                position={position}
                disabled={!canDraw}
                onClick={() => handleDrawToolClick(item.type)}
                isActive={activeTool === item.type}
              >
                {item.type === 'Point' && (
                  <span className="h-3 w-3 rounded-full bg-white" aria-hidden="true" />
                )}
                {item.type === 'LineString' && (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="5" cy="19" r="2" fill="currentColor" />
                    <circle cx="19" cy="5" r="2" fill="currentColor" />
                    <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                  </svg>
                )}
                {item.type === 'Polygon' && (
                  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M12 4L20 18H4L12 4Z"
                      fill="rgba(255, 255, 255, 0.2)"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </FabAction>
            )
          })}

          {showRouteDrawTool && routeFabPosition && (
            <FabAction
              label="Yeni Güzergah Oluştur"
              open={fabOpen}
              delay={120}
              position={routeFabPosition}
              onClick={() => {
                startRouteDrawing()
                setFabOpen(false)
              }}
              isActive={activeTool === 'route' || isRouteDrawingMode}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h8m-8 5h5m-9 5l3-14 3 7 3-4 3 11" />
                <circle cx="6" cy="19" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="18" cy="19" r="1.5" fill="currentColor" stroke="none" />
              </svg>
            </FabAction>
          )}

          {showPoiDrawTool && poiFabPosition && (
            <FabAction
              label={hasPermission(PERMISSIONS.POI_CREATE) ? 'POI Ekle' : 'POI Ekle (Yetki yok)'}
              open={fabOpen}
              delay={160}
              position={poiFabPosition}
              disabled={!hasPermission(PERMISSIONS.POI_CREATE)}
              onClick={() => {
                startPoiDrawing()
                setFabOpen(false)
              }}
              isActive={activeTool === 'poi'}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z" />
              </svg>
            </FabAction>
          )}

          {showClearDrawTool && clearPosition && (
            <FabAction
              label={canClearSession ? (toolbarMode === 'operator' ? 'Haritayı Temizle' : 'Temizle') : 'Temizle (Yetki yok)'}
              open={fabOpen}
              delay={200}
              position={clearPosition}
              variant="danger"
              disabled={!canClearSession}
              onClick={clearAll}
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </FabAction>
          )}

          <button
            type="button"
            onClick={toggleFab}
            aria-label={fabOpen ? 'Çizim araçlarını kapat' : 'Çizim araçlarını aç'}
            aria-expanded={fabOpen}
            className={`absolute bottom-0 left-0 z-10 flex h-14 w-14 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-white shadow-xl shadow-black/40 transition-all duration-300 hover:bg-[#2a2a2a] ${
              fabOpen ? 'rotate-[-8deg] scale-105' : 'rotate-0 scale-100'
            }`}
          >
            {toolbarMode === 'operator' ? (
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z" />
              </svg>
            ) : (
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Sol üst uçan analiz menüsü — poligon çiz ve analizleri temizle */}
      {!isMoveModeActive && !isHeatmapActive && !isMapViewMode && (
        <AnalysisFloatingMenu
          isOpen={analysisMenuOpen}
          onOpenChange={setAnalysisMenuOpen}
          onDrawAnalysis={handleAnalysisDrawClick}
          onClearAnalyses={clearAnalysisRegions}
          disabled={!canUseAnalysis}
          isDrawAnalysisActive={activeTool === 'analysis'}
        />
      )}

      {!isMoveModeActive && !isHeatmapActive && !isMapViewMode && (
        <DirectionsPanel
          selectingPoint={selectingPoint}
          onSelectingPointChange={setSelectingPoint}
          waypoints={directionsWaypoints}
          onWaypointsChange={(nextWaypoints) => {
            setDirectionsWaypoints(nextWaypoints)
            clearDirectionsRoute()
          }}
          onWaypointSelected={focusDirectionsCoordinate}
          onRouteCalculated={drawDirectionsRoute}
          onClearRoute={clearDirectionsRoute}
          analysisStartPoint={analysisStartPoint}
          onAnalysisStartPointChange={setAnalysisStartPoint}
          onAccessibilityHeatmapUpdate={applyAccessibilityHeatmap}
          onClearAccessibilityHeatmap={clearAccessibilityHeatmap}
        />
      )}

      <RightSidebar forceHidden={isMoveModeActive || isHeatmapActive || isMapViewMode} />
      <RoutesSidebar
        forceHidden={isMoveModeActive || isHeatmapActive || isMapViewMode}
        canSimulate={canSimulateTransport}
        canFollow={canFollowTransport}
        canDelete={canEditTransport}
        isSimulationRunning={isSimulationRunning}
        isFollowingSimulation={isFollowingSimulation}
        activeSimulationRouteId={activeSimulationRouteId}
        simulationData={simulationData}
        isCameraLocked={isCameraLocked}
        isCoverageActive={isCoverageActive}
        onCoverageActiveChange={setIsCoverageActive}
        onStartSimulation={startRouteSimulation}
        onStopSimulation={stopRouteSimulation}
        onFollowRoute={handleFollowRoute}
        onLeaveFollow={leaveFollowRoute}
        onToggleCameraLock={handleToggleCameraLock}
        onRouteDeleted={() => {
          refreshTransportWmsLayers()
          refreshOsrmRouteLayers()
          refreshRoutesList()
        }}
      />

      {isMapViewMode && (
        <div className="pointer-events-none absolute left-1/2 top-6 z-[80] -translate-x-1/2">
          <button
            type="button"
            onClick={exitSpatialQueryMapView}
            className="pointer-events-auto rounded-xl border border-slate-600 bg-slate-950/95 px-5 py-2.5 text-sm font-semibold text-white shadow-2xl transition-colors hover:bg-slate-800"
          >
            ← Geri Dön
          </button>
        </div>
      )}

      <SpatialQueryModal
        isOpen={spatialQueryOpen}
        isMapViewHidden={spatialQueryMapViewHidden}
        source={spatialQuerySource}
        onClose={handleCloseSpatialQuery}
        onEnterMapView={enterSpatialQueryMapView}
      />

      <LocationAnalysisModal
        isOpen={isLocationAnalysisOpen}
        isHiddenForDraw={locationAnalysisDrawHidden}
        onClose={handleCloseLocationAnalysis}
        onRequestMapDraw={startLocationAnalysisDrawing}
        mapDrawnWkt={locationAnalysisDrawnWkt}
        onMapDrawnWktConsumed={handleLocationAnalysisMapDrawnConsumed}
        onAnalysisComplete={applySuitabilityHeatmap}
      />

      {locationAnalysisDrawHidden && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-[80] -translate-x-1/2">
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-cyan-500/40 bg-slate-950/95 px-4 py-2.5 text-sm text-white shadow-2xl backdrop-blur-md">
            <span>Haritada analiz alanını çizin</span>
            <button
              type="button"
              onClick={cancelLocationAnalysisDrawing}
              className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
            >
              İptal
            </button>
          </div>
        </div>
      )}

      {isHeatmapActive && (
        <div
          className="pointer-events-none absolute bottom-6 right-6 z-40 min-w-[200px] rounded-xl border border-white/10 bg-black/60 px-4 py-3 shadow-2xl backdrop-blur-md"
          aria-label="Isı haritası yoğunluk göstergesi"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/90">Yoğunluk</p>
          <div
            className="mb-1.5 h-3 w-full rounded-full"
            style={{ background: 'linear-gradient(to right, #4444FF, #00FF00, #FFFF00, #FF0000)' }}
          />
          <div className="flex justify-between text-[11px] text-white/80">
            <span>Düşük</span>
            <span>Yüksek</span>
          </div>
        </div>
      )}


      {isRouteDrawingMode && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 -translate-x-1/2 sm:top-24">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/55 px-3 py-1.5 shadow-lg shadow-black/30 backdrop-blur-md">
            <span className="whitespace-nowrap text-xs font-medium text-slate-100">
              📌 {tempStations.length} Durak Eklendi
            </span>
            <span className="h-3 w-px bg-white/20" aria-hidden="true" />
            <button
              type="button"
              onClick={() => finishSerialStationModeRef.current?.()}
              title="Çizimi Bitir"
              aria-label="Çizimi Bitir"
              className="rounded-full bg-sky-500/90 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-400"
            >
              Çizimi Bitir
            </button>
            <button
              type="button"
              onClick={() => cancelActiveDrawTool()}
              title="İptal"
              aria-label="İptal"
              className="rounded-full p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <PoiSavePopup
        isOpen={isPoiPopupOpen}
        isSaving={isSaving}
        feature={pendingFeatureRef.current}
        writeWkt4326={writePendingGeometryAsWkt4326}
        onCancel={handleCancelPoiDrawing}
        onSaved={handlePoiSaved}
      />

      {(routeEditPopup?.routeId || routeEditPopup?.createDraft) && (
        <RouteEditPopup
          routeId={routeEditPopup.routeId ?? null}
          createDraft={routeEditPopup.createDraft ?? null}
          canEdit={canEditTransport}
          onClose={() => {
            if (routeEditPopup.createDraft) {
              handleCancelRouteCreate()
            } else {
              closeRouteEditPopup()
            }
          }}
          onSaved={() => {
            if (routeEditPopup.createDraft) {
              handleRouteCreateSaved()
            } else {
              refreshTransportWmsLayers()
              refreshArchiveList()
              refreshRoutesList()
            }
          }}
          onOsrmSaved={() => {
            setIsOsrmRoutesVisible(true)
            isOsrmRoutesVisibleRef.current = true
            setIsTransportVisible(true)
            isTransportVisibleRef.current = true
            refreshOsrmRouteLayers()
            refreshTransportWmsLayers()
            refreshRoutesList()
          }}
          onOsrmPreview={(geometry, routeColor) => {
            previewDraftOsrmRoute(geometry, routeColor)
          }}
          onStartAddStation={(routeId) => {
            startSingleStationAddMode(routeId)
          }}
        />
      )}

      {stationAddPopup && (
        <StationAddPopup
          stationWkt={stationAddPopup.stationWkt}
          coordinateLabel={stationAddPopup.coordinateLabel}
          onClose={() => setStationAddPopup(null)}
          onSaved={() => {
            setStationAddPopup(null)
            // Tekil durak kaydı sonrası çizim aracını bırak — pan/select moda dön
            cancelActiveDrawTool()
            setActiveTool(null)
            setIsTransportVisible(true)
            refreshTransportWmsLayers()
            refreshArchiveList()
            refreshRoutesList()
          }}
        />
      )}

      {isStationNamePromptOpen && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="station-name-title"
            className="pointer-events-auto w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl shadow-black/50"
          >
            <h2 id="station-name-title" className="mb-1 text-lg font-semibold text-white">
              Yeni Durak Adı
            </h2>
            <p className="mb-5 text-sm text-slate-400">
              Haritada seçilen konuma eklenecek durağa bir ad verin.
            </p>
            <input
              type="text"
              value={stationNameInput}
              onChange={(event) => setStationNameInput(event.target.value)}
              placeholder="Örn: Merkez Durak"
              className="mb-5 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleSaveStationName()
              }}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSaveStationName}
                disabled={isSavingStation || !stationNameInput.trim()}
                className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSavingStation ? 'Kaydediliyor...' : 'Durak Ekle'}
              </button>
              <button
                type="button"
                onClick={handleCancelStationName}
                disabled={isSavingStation}
                className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-60"
              >
                İptal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Öznitelik popup'ı — çizim bittiğinde isim ve renk almak için */}
      {isPopupOpen && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawing-popup-title"
            className="pointer-events-auto w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl shadow-black/50"
          >
            <h2 id="drawing-popup-title" className="mb-1 text-lg font-semibold text-white">
              {drawPopupKind === 'analyze' ? 'Analiz Bölgesi Öznitelikleri' : 'Çizim Öznitelikleri'}
            </h2>
            <p className="mb-5 text-sm text-slate-400">
              {drawPopupKind === 'analyze'
                ? 'Bölgeye isim ve renk verin. Analiz Et ile DB\'ye kaydetmeden sorgu çalıştırılır.'
                : 'Çiziminize bir isim verin ve rengini seçin. Renk haritada anlık olarak güncellenir.'}
            </p>

            <div className="mb-5">
              <div className="mb-1.5 flex gap-x-3">
                <label htmlFor="drawing-name" className="flex-1 text-xs font-medium text-slate-300">
                  İsim / Açıklama
                </label>
                <label htmlFor="drawing-color-trigger" className="w-11 shrink-0 text-xs font-medium text-slate-300">
                  Renk
                </label>
              </div>
              <div className="flex items-center gap-x-3">
                <input
                  id="drawing-name"
                  type="text"
                  value={drawingName}
                  onChange={(e) => setDrawingName(e.target.value)}
                  placeholder="Örn: Ana bina, Sınır hattı..."
                  className="h-11 min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-800 px-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  autoFocus
                />
                <button
                  id="drawing-color-trigger"
                  type="button"
                  onClick={() => colorInputRef.current?.click()}
                  className="h-11 w-11 shrink-0 rounded-lg border-2 border-slate-600 shadow-inner transition-transform hover:scale-105"
                  style={{ backgroundColor: selectedColor }}
                  aria-label="Renk seç"
                />
                <input
                  ref={colorInputRef}
                  type="color"
                  value={selectedColor}
                  onChange={handleColorChange}
                  className="sr-only"
                  tabIndex={-1}
                />
              </div>
            </div>

            <MeasurementDisplay
              geometryType={pendingGeometryTypeRef.current}
              measurements={pendingMeasurements}
            />

            {/* Ön analiz özeti — kayıt öncesi kesişim sayıları (0 ise gizlenir) */}
            {drawPopupKind === 'save' && (drawPreviewAnalysis.loading || drawPreviewAnalysis.summary) && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-blue-500/25 bg-blue-500/10 px-3 py-2">
                {drawPreviewAnalysis.loading ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-400/30 border-t-blue-300" />
                    <span className="text-xs font-medium text-blue-200">Kesişim analizi yapılıyor…</span>
                  </>
                ) : (
                  <span className="text-xs font-medium text-blue-200">{drawPreviewAnalysis.summary}</span>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={handleCancelDrawing}
                disabled={isSaving}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={drawPopupKind === 'analyze' ? handleAnalyzeDrawing : handleSaveDrawing}
                disabled={isSaving}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                  drawPopupKind === 'analyze'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {drawPopupKind === 'analyze'
                  ? (isSaving ? 'Analiz ediliyor...' : 'Analiz Et')
                  : (isSaving ? 'Kaydediliyor...' : 'Kaydet')}
              </button>
            </div>
          </div>
        </div>
      )}

      <FeatureEditModal
        drawing={editingPoiDrawing}
        isOpen={Boolean(editingPoiDrawing)}
        onClose={() => setEditingPoiDrawing(null)}
        onSaved={(updated) => {
          const poiSource = poiSourceRef.current
          const poiId = updated?.id
          if (poiSource && poiId != null) {
            const match = poiSource.getFeatures().find((f) => Number(f.get('poiId')) === Number(poiId))
            if (match) {
              match.set('name', updated.name)
              match.set('workingHours', updated.workingHours || '')
              match.set('categoryId', updated.categoryId ?? match.get('categoryId'))
              match.set('categoryPath', updated.categoryPath || match.get('categoryPath'))
              match.set('categoryName', updated.categoryName || match.get('categoryName'))
              const color = resolvePoiCategoryColor(match.get('categoryName'), match.get('categoryPath'))
              match.set('color', color)
              match.setStyle(createPoiPointStyle(
                match.get('categoryName'),
                match.get('categoryPath'),
                updated.name ?? match.get('name'),
              ))
            }
          }
          if (attributeDetail?.isPoi && Number(attributeDetail.poiId) === Number(poiId)) {
            setAttributeDetail((prev) => (prev ? {
              ...prev,
              name: updated.name ?? prev.name,
              workingHours: updated.workingHours || prev.workingHours,
            } : prev))
          }
          setEditingPoiDrawing(null)
          refreshArchiveListRef.current?.()
          heatmapPoiCacheRef.current = null
          setHeatmapRebuildToken((n) => n + 1)
          toast.success('POI güncellendi.')
        }}
      />

      <ConfirmModal
        isOpen={isDeleteAnalysisConfirmOpen}
        onClose={() => setIsDeleteAnalysisConfirmOpen(false)}
        onConfirm={handleDeleteAnalysis}
        title="Analiz bölgesini sil"
        message="Geçici analiz poligonu ve bu analizden haritaya eklenen envanterler kaldırılacak. Bu işlem geri alınamaz."
      />

      <ConfirmModal
        isOpen={isDeletePoiConfirmOpen}
        onClose={() => !isDeletingPoi && setIsDeletePoiConfirmOpen(false)}
        onConfirm={handleConfirmDeletePoi}
        title="POI sil"
        message={
          attributeDetail?.name
            ? `"${attributeDetail.name}" kalıcı olarak silinecek. Bu işlem geri alınamaz.`
            : 'Bu POI kalıcı olarak silinecek. Bu işlem geri alınamaz.'
        }
        danger
        isBusy={isDeletingPoi}
        confirmLabel="Evet, Sil"
      />
    </div>
  )
}
