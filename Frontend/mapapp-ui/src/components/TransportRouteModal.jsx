import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, MapPin, Save, Trash2, Waypoints, X } from 'lucide-react'
import toast from 'react-hot-toast'
import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import ImageLayer from 'ol/layer/Image'
import VectorLayer from 'ol/layer/Vector'
import OSM from 'ol/source/OSM'
import ImageWMS from 'ol/source/ImageWMS'
import VectorSource from 'ol/source/Vector'
import Draw from 'ol/interaction/Draw'
import GeoJSON from 'ol/format/GeoJSON'
import WKT from 'ol/format/WKT'
import { Circle, Fill, Stroke, Style } from 'ol/style'
import { fromLonLat, transform } from 'ol/proj'
import {
  createTransportStation,
  deleteTransportStation,
  fetchTransportRouteById,
  normalizeTransportRoute,
  updateOsrmRoute,
  updateTransportRouteFull,
} from '../utils/transportApi'
import { fetchWfsFeaturesByCql } from '../utils/mapApi'

const wktFormat = new WKT()
const geoJsonFormat = new GeoJSON()
const OSRM_ROUTE_URL = 'http://localhost:5000/route/v1/driving'
const GEOSERVER_WMS_URL = 'http://localhost:8080/geoserver/transit_gis/wms'
const LAYER_STATIONS = 'transit_gis:v_transport_stations'
const LAYER_OSRM = 'transit_gis:v_transport_osrm_routes'

function SortableStationRow({ station, index, onNameChange, onDelete, disabled = false }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform: dndTransform,
    transition,
    isDragging,
  } = useSortable({ id: station.clientId, disabled })

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(dndTransform),
        transition,
        opacity: disabled ? 0.5 : 1,
      }}
      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${
        isDragging ? 'border-sky-400/50 bg-sky-500/10' : 'border-slate-700 bg-slate-900/80'
      }`}
    >
      <button
        type="button"
        className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-800 active:cursor-grabbing"
        aria-label="Sürükle"
        disabled={disabled}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs text-sky-300">
        {index + 1}
      </span>
      <input
        type="text"
        value={station.name}
        disabled={disabled}
        onChange={(event) => onNameChange(station.clientId, event.target.value)}
        className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white outline-none focus:border-sky-500 disabled:opacity-70"
      />
      <button
        type="button"
        onClick={() => onDelete(station.clientId)}
        disabled={disabled}
        className="rounded p-1.5 text-red-400 hover:bg-red-500/15 disabled:opacity-50"
        aria-label="Sil"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  )
}

function stationToLonLat(station) {
  const x = Number(station.x)
  const y = Number(station.y)
  if (Number.isFinite(x) && Number.isFinite(y)) {
    if (Math.abs(x) > 180 || Math.abs(y) > 90) {
      return transform([x, y], 'EPSG:3857', 'EPSG:4326')
    }
    return [x, y]
  }
  if (station.stationWkt) {
    const geometry = wktFormat.readGeometry(station.stationWkt)
    const coords = geometry?.getCoordinates?.()
    if (Array.isArray(coords) && coords.length >= 2) {
      const [lon, lat] = coords
      if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
        return transform([lon, lat], 'EPSG:3857', 'EPSG:4326')
      }
      return [lon, lat]
    }
  }
  throw new Error(`"${station.name || 'Durak'}" koordinatı okunamadı.`)
}

async function recalculateOsrmForRoute(routeId, stations) {
  if (!stations || stations.length < 2) {
    throw new Error('OSRM için en az 2 durak gerekir.')
  }
  const lonLats = stations.map(stationToLonLat)
  const path = lonLats.map(([lon, lat]) => `${lon},${lat}`).join(';')
  const osrmUrl = `${OSRM_ROUTE_URL}/${path}?overview=full&geometries=geojson`
  const osrmResponse = await fetch(osrmUrl)
  if (!osrmResponse.ok) {
    throw new Error(`OSRM isteği başarısız (${osrmResponse.status}).`)
  }
  const osrmData = await osrmResponse.json()
  const geometry = osrmData?.routes?.[0]?.geometry
  if (!geometry || geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates)) {
    throw new Error('OSRM geçerli bir rota geometrisi döndürmedi.')
  }
  await updateOsrmRoute(routeId, { geometry })
}

/**
 * Admin güzergah düzenleme modalı — WMS/WFS (stations + OSRM) mini harita.
 */
export default function TransportRouteModal({ route: initialRoute, onClose, onSaved }) {
  const mapNodeRef = useRef(null)
  const mapRef = useRef(null)
  const stationsWfsSourceRef = useRef(null)
  const osrmWfsSourceRef = useRef(null)
  const stationsWmsSourceRef = useRef(null)
  const osrmWmsSourceRef = useRef(null)
  const draftSourceRef = useRef(null)
  const drawRef = useRef(null)

  const routeId = Number(initialRoute.id)

  const [name, setName] = useState(initialRoute.name)
  const [color, setColor] = useState(initialRoute.color || '#3498db')
  const [stations, setStations] = useState(
    (initialRoute.stations || []).map((station) => ({
      ...station,
      clientId: station.id != null ? `s-${station.id}` : `tmp-${Math.random()}`,
    })),
  )
  const [saving, setSaving] = useState(false)
  const [deletingStationId, setDeletingStationId] = useState(null)
  const [isAddingStation, setIsAddingStation] = useState(false)
  const [updatingRoute, setUpdatingRoute] = useState(false)
  const [pendingStationWkt, setPendingStationWkt] = useState(null)
  const [pendingStationName, setPendingStationName] = useState('')
  const [pendingOrderIndex, setPendingOrderIndex] = useState(0)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const refreshTransportLayers = useCallback(async () => {
    const stationsSource = stationsWfsSourceRef.current
    const osrmSource = osrmWfsSourceRef.current
    stationsWmsSourceRef.current?.updateParams({ TIME: String(Date.now()) })
    osrmWmsSourceRef.current?.updateParams({ TIME: String(Date.now()) })

    if (stationsSource) {
      stationsSource.clear()
      const cql = `transport_route_id=${routeId}`
      const json = await fetchWfsFeaturesByCql(LAYER_STATIONS, cql, 200)
      if (json?.features?.length) {
        const features = geoJsonFormat.readFeatures(json, {
          dataProjection: 'EPSG:3857',
          featureProjection: 'EPSG:3857',
        })
        features.forEach((f) => f.set('isStation', true))
        stationsSource.addFeatures(features)
      }
    }

    if (osrmSource) {
      osrmSource.clear()
      const cql = `id=${routeId}`
      const json = await fetchWfsFeaturesByCql(LAYER_OSRM, cql, 5)
      if (json?.features?.length) {
        const features = geoJsonFormat.readFeatures(json, {
          dataProjection: 'EPSG:3857',
          featureProjection: 'EPSG:3857',
        })
        features.forEach((f) => f.set('isOsrm', true))
        osrmSource.addFeatures(features)
      }
    }

    const map = mapRef.current
    const extents = []
    stationsSource?.getFeatures().forEach((f) => {
      const e = f.getGeometry()?.getExtent()
      if (e && Number.isFinite(e[0])) extents.push(e)
    })
    osrmSource?.getFeatures().forEach((f) => {
      const e = f.getGeometry()?.getExtent()
      if (e && Number.isFinite(e[0])) extents.push(e)
    })
    if (map && extents.length > 0) {
      const merged = extents.reduce((acc, e) => [
        Math.min(acc[0], e[0]),
        Math.min(acc[1], e[1]),
        Math.max(acc[2], e[2]),
        Math.max(acc[3], e[3]),
      ])
      map.getView().fit(merged, { padding: [40, 40, 40, 40], maxZoom: 16, duration: 250 })
    }
  }, [routeId])

  const reloadStationsFromApi = useCallback(async () => {
    const data = await fetchTransportRouteById(routeId)
    const route = normalizeTransportRoute(data)
    if (!route) return null
    setName(route.name)
    setColor(route.color)
    setStations(
      route.stations.map((station) => ({
        ...station,
        clientId: `s-${station.id}`,
      })),
    )
    return route
  }, [routeId])

  useEffect(() => {
    if (!mapNodeRef.current) return undefined

    const stationsWfsSource = new VectorSource()
    const osrmWfsSource = new VectorSource()
    const draftSource = new VectorSource()
    stationsWfsSourceRef.current = stationsWfsSource
    osrmWfsSourceRef.current = osrmWfsSource
    draftSourceRef.current = draftSource

    const stationsWmsSource = new ImageWMS({
      url: GEOSERVER_WMS_URL,
      params: {
        LAYERS: LAYER_STATIONS,
        TRANSPARENT: true,
        FORMAT: 'image/png',
        CQL_FILTER: `transport_route_id=${routeId}`,
      },
      ratio: 1,
      crossOrigin: 'anonymous',
    })
    const osrmWmsSource = new ImageWMS({
      url: GEOSERVER_WMS_URL,
      params: {
        LAYERS: LAYER_OSRM,
        TRANSPARENT: true,
        FORMAT: 'image/png',
        CQL_FILTER: `id=${routeId}`,
      },
      ratio: 1,
      crossOrigin: 'anonymous',
    })
    stationsWmsSourceRef.current = stationsWmsSource
    osrmWmsSourceRef.current = osrmWmsSource

    const map = new OLMap({
      target: mapNodeRef.current,
      layers: [
        new TileLayer({ source: new OSM() }),
        new ImageLayer({ source: osrmWmsSource, opacity: 0.85 }),
        new ImageLayer({ source: stationsWmsSource }),
        new VectorLayer({
          source: osrmWfsSource,
          style: new Style({
            stroke: new Stroke({ color: color || '#8b5cf6', width: 4 }),
          }),
        }),
        new VectorLayer({
          source: stationsWfsSource,
          style: (feature) => new Style({
            image: new Circle({
              radius: 6,
              fill: new Fill({ color: feature.get('color') || color || '#3498db' }),
              stroke: new Stroke({ color: '#fff', width: 2 }),
            }),
          }),
        }),
        new VectorLayer({
          source: draftSource,
          style: new Style({
            image: new Circle({
              radius: 7,
              fill: new Fill({ color: '#10b981' }),
              stroke: new Stroke({ color: '#fff', width: 2 }),
            }),
          }),
          zIndex: 10,
        }),
      ],
      view: new View({
        center: fromLonLat([32.85, 39.92]),
        zoom: 11,
      }),
      controls: [],
    })
    mapRef.current = map

    refreshTransportLayers()

    const resizeObserver = new ResizeObserver(() => {
      map.updateSize()
    })
    resizeObserver.observe(mapNodeRef.current)

    return () => {
      resizeObserver.disconnect()
      if (drawRef.current) map.removeInteraction(drawRef.current)
      map.setTarget(null)
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once per route
  }, [routeId])

  const stopAddStationMode = useCallback(() => {
    const map = mapRef.current
    if (drawRef.current && map) {
      map.removeInteraction(drawRef.current)
      drawRef.current = null
    }
    draftSourceRef.current?.clear()
    setIsAddingStation(false)
  }, [])

  const startAddStationAndUpdateRoute = () => {
    const map = mapRef.current
    if (!map) return

    stopAddStationMode()
    setPendingStationWkt(null)
    setPendingStationName(`Durak ${stations.length + 1}`)
    setPendingOrderIndex(stations.length)

    const draw = new Draw({
      source: draftSourceRef.current,
      type: 'Point',
    })

    draw.on('drawend', (event) => {
      const geometry = event.feature.getGeometry()?.clone()
      draftSourceRef.current?.clear()
      stopAddStationMode()
      if (!geometry) return
      geometry.transform('EPSG:3857', 'EPSG:4326')
      setPendingStationWkt(wktFormat.writeGeometry(geometry))
    })

    map.addInteraction(draw)
    drawRef.current = draw
    setIsAddingStation(true)
    toast('Mini haritada yeni durak konumuna tıklayın.', { id: 'admin-add-station' })
  }

  const confirmPendingStationAndOsrm = async () => {
    if (!pendingStationWkt || !pendingStationName.trim()) {
      toast.error('Durak adı gerekli.')
      return
    }

    setUpdatingRoute(true)
    try {
      await createTransportStation({
        routeId,
        name: pendingStationName.trim(),
        stationWkt: pendingStationWkt,
        orderIndex: Number(pendingOrderIndex) || 0,
      })

      const route = await reloadStationsFromApi()
      if (route?.stations?.length >= 2) {
        await recalculateOsrmForRoute(routeId, route.stations)
        toast.success('Durak eklendi ve rota güncellendi.')
      } else {
        toast.success('Durak eklendi. Rota için en az 2 durak gerekir.')
      }

      setPendingStationWkt(null)
      setPendingStationName('')
      await refreshTransportLayers()
      onSaved?.(route || normalizeTransportRoute(await fetchTransportRouteById(routeId)))
    } catch (err) {
      toast.error(err.message || 'Durak / rota güncellenemedi.')
    } finally {
      setUpdatingRoute(false)
    }
  }

  const handleRecalculateOsrm = async () => {
    setUpdatingRoute(true)
    try {
      await recalculateOsrmForRoute(routeId, stations)
      await refreshTransportLayers()
      toast.success('Rota güncellendi.')
    } catch (err) {
      toast.error(err.message || 'Rota hesaplanamadı.')
    } finally {
      setUpdatingRoute(false)
    }
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Güzergah adı boş olamaz.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        color,
        stations: stations.map((station, index) => ({
          id: station.id ?? null,
          name: station.name.trim() || `Durak ${index + 1}`,
          stationWkt: station.stationWkt || null,
          orderIndex: index,
          isDeleted: false,
        })),
      }
      const updated = await updateTransportRouteFull(initialRoute.id, payload)
      toast.success('Güzergah kaydedildi.')
      onSaved?.(normalizeTransportRoute(updated))
      await refreshTransportLayers()
    } catch (err) {
      toast.error(err.message || 'Kayıt başarısız.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[min(92vh,880px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-300">Güzergah Yönetimi</p>
            <h2 className="text-lg font-semibold text-white">{name || 'Güzergah'}</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopAddStationMode()
              onClose?.()
            }}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-0 overflow-hidden lg:grid-cols-2">
          <div className="relative min-h-[280px] border-b border-slate-800 lg:border-b-0 lg:border-r">
            <div ref={mapNodeRef} className="absolute inset-0" />
            {isAddingStation && (
              <div className="pointer-events-none absolute left-3 right-3 top-3 rounded-full border border-emerald-500/40 bg-slate-950/70 px-3 py-1.5 text-center text-xs text-emerald-200 backdrop-blur-md">
                Yeni durak konumuna tıklayın
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-500"
                  placeholder="Güzergah adı"
                />
                <input
                  type="color"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="h-11 w-12 rounded-lg border border-slate-700 bg-slate-900 p-1"
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-slate-400">Duraklar ({stations.length})</p>
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(event) => {
                    const { active, over } = event
                    if (!over || active.id === over.id) return
                    setStations((items) => {
                      const oldIndex = items.findIndex((item) => item.clientId === active.id)
                      const newIndex = items.findIndex((item) => item.clientId === over.id)
                      if (oldIndex < 0 || newIndex < 0) return items
                      return arrayMove(items, oldIndex, newIndex)
                    })
                  }}
                >
                  <SortableContext
                    items={stations.map((s) => s.clientId)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="space-y-2">
                      {stations.map((station, index) => (
                        <SortableStationRow
                          key={station.clientId}
                          station={station}
                          index={index}
                          disabled={deletingStationId === station.id}
                          onNameChange={(clientId, value) => {
                            setStations((items) =>
                              items.map((item) =>
                                item.clientId === clientId ? { ...item, name: value } : item,
                              ),
                            )
                          }}
                          onDelete={async (clientId) => {
                            const target = stations.find((item) => item.clientId === clientId)
                            if (!target) return

                            if (target.id) {
                              setDeletingStationId(target.id)
                              try {
                                await deleteTransportStation(target.id)
                                toast.success('Durak silindi.')
                                await refreshTransportLayers()
                              } catch (err) {
                                toast.error(err.message || 'Durak silinemedi.')
                                setDeletingStationId(null)
                                return
                              } finally {
                                setDeletingStationId(null)
                              }
                            }

                            setStations((items) => items.filter((item) => item.clientId !== clientId))
                          }}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
              </div>

              {pendingStationWkt && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="mb-2 text-xs font-medium text-emerald-200">Yeni durak</p>
                  <input
                    type="text"
                    value={pendingStationName}
                    onChange={(event) => setPendingStationName(event.target.value)}
                    className="mb-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    placeholder="Durak adı"
                    autoFocus
                  />
                  <label className="mb-1 block text-[11px] text-slate-400">Sıra (OrderIndex)</label>
                  <input
                    type="number"
                    min={0}
                    max={stations.length}
                    value={pendingOrderIndex}
                    onChange={(event) => setPendingOrderIndex(Number(event.target.value))}
                    className="mb-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={confirmPendingStationAndOsrm}
                      disabled={updatingRoute}
                      className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      {updatingRoute ? 'Güncelleniyor...' : 'Kaydet ve Rotayı Güncelle'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingStationWkt(null)
                        setPendingStationName('')
                      }}
                      className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
                    >
                      İptal
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-slate-800 p-5">
              <button
                type="button"
                onClick={startAddStationAndUpdateRoute}
                disabled={isAddingStation || updatingRoute}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-60"
              >
                <MapPin className="h-4 w-4" />
                {isAddingStation ? 'Haritadan seçim bekleniyor...' : 'Yeni Durak Ekle ve Rotayı Güncelle'}
              </button>
              <button
                type="button"
                onClick={handleRecalculateOsrm}
                disabled={updatingRoute || saving || stations.length < 2}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 py-2.5 text-sm font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-60"
              >
                <Waypoints className="h-4 w-4" />
                {updatingRoute ? 'Rota hesaplanıyor...' : 'Rota Hesapla'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || updatingRoute}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
