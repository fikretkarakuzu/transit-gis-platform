import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { Bus, GripVertical, MapPin, Save, Trash2, Waypoints, X } from 'lucide-react'
import WKT from 'ol/format/WKT'
import { transform } from 'ol/proj'
import toast from 'react-hot-toast'
import {
  createRouteBulk,
  deleteTransportStation,
  fetchTransportRouteById,
  normalizeTransportRoute,
  updateOsrmRoute,
  updateTransportRouteFull,
} from '../utils/transportApi'

const OSRM_ROUTE_URL = 'http://localhost:5000/route/v1/driving'
const DEFAULT_ROUTE_COLOR = '#3498db'
const wktFormat = new WKT()

/** Durak koordinatını EPSG:4326 [lon, lat] olarak döner. */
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
    if (!Array.isArray(coords) || coords.length < 2) {
      throw new Error(`"${station.name || 'Durak'}" koordinatı okunamadı.`)
    }
    const [lon, lat] = coords
    if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
      return transform([lon, lat], 'EPSG:3857', 'EPSG:4326')
    }
    return [lon, lat]
  }

  throw new Error(`"${station.name || 'Durak'}" için koordinat bulunamadı.`)
}

/** Durak listesinden OSRM driving LineString GeoJSON geometrisi alır. */
async function fetchOsrmGeometryFromStations(orderedStations) {
  if (!orderedStations || orderedStations.length < 2) {
    throw new Error('OSRM için en az 2 durak gerekir.')
  }

  const lonLats = orderedStations.map((station) => stationToLonLat(station))
  const coordinatesPath = lonLats.map(([lon, lat]) => `${lon},${lat}`).join(';')
  const osrmUrl = `${OSRM_ROUTE_URL}/${coordinatesPath}?overview=full&geometries=geojson`
  const osrmResponse = await fetch(osrmUrl)
  if (!osrmResponse.ok) {
    throw new Error(`OSRM isteği başarısız (${osrmResponse.status}).`)
  }

  const osrmData = await osrmResponse.json()
  const geometry = osrmData?.routes?.[0]?.geometry
  if (!geometry || geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates)) {
    throw new Error('OSRM geçerli bir rota geometrisi döndürmedi.')
  }
  return geometry
}

function SortableStationRow({ station, index, onNameChange, onDelete, canEdit }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: station.clientId, disabled: !canEdit })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${
        isDragging
          ? 'border-sky-400/60 bg-sky-500/10 shadow-lg'
          : 'border-slate-700/80 bg-slate-900/70'
      }`}
    >
      {canEdit && (
        <button
          type="button"
          className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 active:cursor-grabbing"
          aria-label="Sürükleyerek sırala"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-sky-300">
        {index + 1}
      </span>
      {canEdit ? (
        <input
          type="text"
          value={station.name}
          onChange={(event) => onNameChange(station.clientId, event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white outline-none focus:border-sky-500"
        />
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{station.name || '—'}</span>
      )}
      {canEdit && (
        <button
          type="button"
          onClick={() => onDelete(station.clientId)}
          className="rounded p-1.5 text-red-400 hover:bg-red-500/15"
          aria-label="Durağı sil"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  )
}

/**
 * Harita güzergah pop-up'ı — oluşturma (createDraft) veya düzenleme (routeId).
 */
export default function RouteEditPopup({
  routeId = null,
  createDraft = null,
  coordinateLabel,
  canEdit = false,
  onClose,
  onSaved,
  onOsrmSaved,
  onOsrmPreview,
  onStartAddStation,
}) {
  const isCreateMode = Boolean(createDraft) && !routeId
  const [loading, setLoading] = useState(!isCreateMode)
  const [saving, setSaving] = useState(false)
  const [creatingOsrmRoute, setCreatingOsrmRoute] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState(DEFAULT_ROUTE_COLOR)
  const [stations, setStations] = useState([])
  const [deletingStationId, setDeletingStationId] = useState(null)
  /** Create modunda hesaplanan OSRM GeoJSON — kayitte backend'e yazılır */
  const [pendingOsrmGeometry, setPendingOsrmGeometry] = useState(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const loadRoute = useCallback(async () => {
    if (!routeId) return
    setLoading(true)
    try {
      const data = await fetchTransportRouteById(routeId)
      const route = normalizeTransportRoute(data)
      if (!route) throw new Error('Güzergah bulunamadı.')
      setName(route.name)
      setColor(route.color)
      setStations(
        route.stations.map((station) => ({
          ...station,
          clientId: `s-${station.id}`,
        })),
      )
    } catch (err) {
      toast.error(err.message || 'Güzergah yüklenemedi.')
      onClose?.()
    } finally {
      setLoading(false)
    }
  }, [routeId, onClose])

  useEffect(() => {
    if (isCreateMode) {
      const draftStations = Array.isArray(createDraft?.stations) ? createDraft.stations : []
      setName('')
      setColor(DEFAULT_ROUTE_COLOR)
      setStations(
        draftStations.map((station, index) => ({
          clientId: `draft-${index}`,
          id: null,
          name: station.name || `Durak ${index + 1}`,
          stationWkt: station.wkt || station.stationWkt || '',
          orderIndex: index,
        })),
      )
      setPendingOsrmGeometry(null)
      setLoading(false)
      return
    }
    loadRoute()
  }, [isCreateMode, createDraft, loadRoute])

  const sortableIds = useMemo(() => stations.map((s) => s.clientId), [stations])

  const handleDragEnd = (event) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setPendingOsrmGeometry(null)
    setStations((items) => {
      const oldIndex = items.findIndex((item) => item.clientId === active.id)
      const newIndex = items.findIndex((item) => item.clientId === over.id)
      if (oldIndex < 0 || newIndex < 0) return items
      return arrayMove(items, oldIndex, newIndex)
    })
  }

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error('Güzergah adı boş olamaz.')
      return
    }

    if (isCreateMode) {
      if (stations.length === 0) {
        toast.error('En az bir durak eklenmelidir.')
        return
      }
      const emptyStation = stations.findIndex((s) => !String(s.name ?? '').trim())
      if (emptyStation >= 0) {
        toast.error(`Durak ${emptyStation + 1} adı boş olamaz.`)
        return
      }

      setSaving(true)
      try {
        let osrmGeometry = pendingOsrmGeometry
        if (!osrmGeometry && stations.length >= 2) {
          osrmGeometry = await fetchOsrmGeometryFromStations(stations)
        }

        const saved = await createRouteBulk({
          name: name.trim(),
          color,
          routeWkt: null,
          stations: stations.map((station, index) => ({
            name: station.name.trim() || `Durak ${index + 1}`,
            stationWkt: station.stationWkt,
            orderIndex: index,
          })),
        })
        const normalized = normalizeTransportRoute(saved) ?? saved
        const newRouteId = normalized?.id ?? saved?.id ?? saved?.Id

        if (osrmGeometry && newRouteId) {
          await updateOsrmRoute(newRouteId, { geometry: osrmGeometry })
          onOsrmSaved?.()
        }

        toast.success(
          osrmGeometry
            ? 'Güzergah ve OSRM rotası kaydedildi.'
            : 'Güzergah kaydedildi.',
        )
        onSaved?.(normalized)
      } catch (err) {
        toast.error(err.message || 'Kayıt başarısız.')
      } finally {
        setSaving(false)
      }
      return
    }

    setSaving(true)
    try {
      const payloadStations = stations.map((station, index) => ({
        id: station.id,
        name: station.name.trim() || `Durak ${index + 1}`,
        stationWkt: station.stationWkt || null,
        orderIndex: index,
        isDeleted: false,
      }))
      const updated = await updateTransportRouteFull(routeId, {
        name: name.trim(),
        color,
        stations: payloadStations,
      })
      toast.success('Güzergah kaydedildi.')
      onSaved?.(normalizeTransportRoute(updated))
      await loadRoute()
    } catch (err) {
      toast.error(err.message || 'Kayıt başarısız.')
    } finally {
      setSaving(false)
    }
  }

  /** Durak sırasına göre OSRM driving rotası — create: harita önizlemesi, edit: backend kaydı. */
  const handleCreateOsrmRoute = async () => {
    if (stations.length < 2) {
      toast.error('En az 2 durak gereklidir.')
      return
    }

    setCreatingOsrmRoute(true)
    try {
      const geometry = await fetchOsrmGeometryFromStations(stations)

      if (isCreateMode || !routeId) {
        setPendingOsrmGeometry(geometry)
        onOsrmPreview?.(geometry, color)
        toast.success('Rota hesaplandı — haritada önizleniyor. Kaydet ile kalıcı olur.')
        return
      }

      await updateOsrmRoute(routeId, { geometry })
      toast.success('Rota başarıyla oluşturuldu ve kaydedildi')
      onOsrmSaved?.()
    } catch (err) {
      toast.error(err.message || 'OSRM rotası oluşturulamadı.')
    } finally {
      setCreatingOsrmRoute(false)
    }
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="route-edit-title"
        className="pointer-events-auto flex max-h-[min(88vh,720px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl shadow-black/50"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sky-300">
              <Bus className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wide">Güzergah</span>
            </div>
            <h2 id="route-edit-title" className="text-lg font-semibold text-white">
              {isCreateMode
                ? 'Yeni Güzergah Kaydet'
                : canEdit
                  ? 'Güzergah Düzenle'
                  : 'Güzergah Bilgisi'}
            </h2>
            {coordinateLabel && (
              <p className="mt-1 text-xs text-slate-500">{coordinateLabel}</p>
            )}
            {isCreateMode && (
              <p className="mt-1 text-xs text-slate-500">
                {stations.length} durak seçildi — hat adı ve rengi girip kaydedin.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading ? (
            <p className="text-sm text-slate-400">Yükleniyor...</p>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400" htmlFor="route-edit-name">
                  Güzergah adı
                </label>
                <div className="flex gap-2">
                  <input
                    id="route-edit-name"
                    type="text"
                    value={name}
                    disabled={!canEdit && !isCreateMode}
                    onChange={(event) => setName(event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-500 disabled:opacity-70"
                  />
                  {(canEdit || isCreateMode) && (
                    <input
                      type="color"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="h-11 w-12 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 p-1"
                      title="Renk"
                    />
                  )}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-slate-400">
                  Duraklar ({stations.length})
                </p>
                {stations.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-4 text-center text-sm text-slate-400">
                    Bu güzergahta durak yok.
                  </div>
                ) : (
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                      <ul className="space-y-2">
                        {stations.map((station, index) => (
                          <SortableStationRow
                            key={station.clientId}
                            station={station}
                            index={index}
                            canEdit={canEdit || isCreateMode}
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
                                } catch (err) {
                                  toast.error(err.message || 'Durak silinemedi.')
                                  setDeletingStationId(null)
                                  return
                                } finally {
                                  setDeletingStationId(null)
                                }
                              }

                              setPendingOsrmGeometry(null)
                              setStations((items) => items.filter((item) => item.clientId !== clientId))
                            }}
                          />
                        ))}
                      </ul>
                    </SortableContext>
                  </DndContext>
                )}
              </div>
            </>
          )}
        </div>

        {(canEdit || isCreateMode) && !loading && (
          <div className="space-y-2 border-t border-slate-800 px-5 py-4">
            {!isCreateMode && (
              <button
                type="button"
                onClick={() => onStartAddStation?.(routeId)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                <MapPin className="h-4 w-4" />
                Yeni Durak Ekle
              </button>
            )}
            <button
              type="button"
              onClick={handleCreateOsrmRoute}
              disabled={creatingOsrmRoute || saving || deletingStationId != null || stations.length < 2}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 py-2.5 text-sm font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-60"
            >
              <Waypoints className="h-4 w-4 shrink-0" />
              {creatingOsrmRoute ? 'Rota hesaplanıyor...' : 'Rota Hesapla'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || creatingOsrmRoute}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
