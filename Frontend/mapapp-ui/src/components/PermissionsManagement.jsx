import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import {
  MapPin,
  Save,
  Search,
  Trash2,
  Loader2,
  X,
  ShieldCheck,
  PencilRuler,
  Eye,
} from 'lucide-react'

import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import OSM from 'ol/source/OSM'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import Draw from 'ol/interaction/Draw'
import Modify from 'ol/interaction/Modify'
import Snap from 'ol/interaction/Snap'
import WKT from 'ol/format/WKT'
import GeoJSON from 'ol/format/GeoJSON'
import { Fill, Stroke, Style } from 'ol/style'
import { fromLonLat } from 'ol/proj'
import 'ol/ol.css'

import { fetchAdminGet, fetchAdminPost, fetchAdminDelete } from '../utils/adminApi'
import ConfirmModal from './ConfirmModal'

/** Harita başlangıç merkezi — Türkiye (EPSG:4326 → 3857) */
const TURKEY_CENTER = fromLonLat([35.0, 39.0])
const DEFAULT_ZOOM = 6

/** Nominatim (OpenStreetMap) coğrafi arama uç noktası */
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'

const areaStyle = new Style({
  fill: new Fill({ color: 'rgba(37, 99, 235, 0.18)' }),
  stroke: new Stroke({ color: '#2563eb', width: 2.5 }),
})

// "Haritada Gör" önizleme stili — sarı, şeffaf
const previewStyle = new Style({
  fill: new Fill({ color: 'rgba(234, 179, 8, 0.18)' }),
  stroke: new Stroke({ color: '#eab308', width: 2.5 }),
})

const wktFormat = new WKT()
const geoJsonFormat = new GeoJSON()

/** Üst sekme tanımları */
const TABS = [
  { id: 'alan', label: 'Alan Yetkileri', icon: MapPin },
  { id: 'yonetim', label: 'Yönetim Yetkileri', icon: ShieldCheck },
  { id: 'cizim', label: 'Çizim ve Harita Yetkileri', icon: PencilRuler },
]

function formatDate(value) {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return value
  }
}

/** Backend'den gelen yetki listesini 3 kategoriye ayırır */
function categorizePermissions(permissions) {
  const spatial = []
  const management = []
  const general = []

  permissions.forEach((p) => {
    const systemName = p.systemName ?? ''
    if (p.isSpatial) {
      spatial.push(p)
    } else if (systemName.startsWith('admin.') || systemName.startsWith('system.')) {
      management.push(p)
    } else {
      general.push(p)
    }
  })

  return { spatial, management, general }
}

export default function PermissionsManagement() {
  const [activeTab, setActiveTab] = useState('alan')

  const mapRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const vectorSourceRef = useRef(null)
  // "Haritada Gör" için sarı önizleme katmanı kaynağı
  const previewSourceRef = useRef(null)

  const [permissions, setPermissions] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  const [hasArea, setHasArea] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const [searchTerm, setSearchTerm] = useState('')
  const [isSearching, setIsSearching] = useState(false)

  // İsim modalı (window.prompt yerine)
  const [nameModalOpen, setNameModalOpen] = useState(false)
  const [areaName, setAreaName] = useState('')
  const pendingWktRef = useRef(null)

  // Silme onay modalı
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const { spatial, management, general } = useMemo(
    () => categorizePermissions(permissions),
    [permissions],
  )

  const tabCounts = { alan: spatial.length, yonetim: management.length, cizim: general.length }

  const loadPermissions = useCallback(async () => {
    setIsLoading(true)
    try {
      const data = await fetchAdminGet('/api/admin/permissions')
      setPermissions(Array.isArray(data) ? data : [])
    } catch (err) {
      toast.error(err.message || 'Yetkiler yüklenemedi.')
      setPermissions([])
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPermissions()
  }, [loadPermissions])

  // --- Harita kurulumu — yalnızca "Alan Yetkileri" sekmesi aktifken ---
  useEffect(() => {
    if (activeTab !== 'alan' || !mapRef.current) return undefined

    const vectorSource = new VectorSource()
    vectorSourceRef.current = vectorSource

    const vectorLayer = new VectorLayer({ source: vectorSource, style: areaStyle })

    // Kayıtlı bir alanı "Haritada Gör" ile göstermek için ayrı, sarı önizleme katmanı
    const previewSource = new VectorSource()
    previewSourceRef.current = previewSource
    const previewLayer = new VectorLayer({ source: previewSource, style: previewStyle })

    const map = new OLMap({
      target: mapRef.current,
      layers: [new TileLayer({ source: new OSM() }), previewLayer, vectorLayer],
      view: new View({ center: TURKEY_CENTER, zoom: DEFAULT_ZOOM }),
    })

    // Poligon çizim aracı sürekli aktif — aynı anda tek alan tutulur
    const draw = new Draw({ source: vectorSource, type: 'Polygon' })
    draw.on('drawstart', () => vectorSource.clear())

    const modify = new Modify({ source: vectorSource })
    const snap = new Snap({ source: vectorSource })

    map.addInteraction(draw)
    map.addInteraction(modify)
    map.addInteraction(snap)

    const syncHasArea = () => setHasArea(vectorSource.getFeatures().length > 0)
    vectorSource.on('addfeature', syncHasArea)
    vectorSource.on('removefeature', syncHasArea)
    vectorSource.on('clear', syncHasArea)

    mapInstanceRef.current = map

    // Container yeni mount olduğu için boyutu bir sonraki frame'de güncelle
    requestAnimationFrame(() => map.updateSize())

    return () => {
      map.setTarget(null)
      mapInstanceRef.current = null
      vectorSourceRef.current = null
      previewSourceRef.current = null
      setHasArea(false)
    }
  }, [activeTab])

  // --- Çizilen alanı kaydetmek için isim modalını aç ---
  const openSaveModal = () => {
    const source = vectorSourceRef.current
    const feature = source?.getFeatures()[0]
    if (!feature) return

    const geometry = feature.getGeometry().clone()
    geometry.transform('EPSG:3857', 'EPSG:4326')
    pendingWktRef.current = wktFormat.writeGeometry(geometry)

    setAreaName('')
    setNameModalOpen(true)
  }

  const handleConfirmSave = async (event) => {
    event?.preventDefault()
    const name = areaName.trim()
    if (!name) {
      toast.error('Alan adı boş olamaz.')
      return
    }
    if (!pendingWktRef.current) return

    setIsSaving(true)
    try {
      // Doğrudan ana Permissions API'sine (SystemName + Boundary/WKT) kaydedilir
      await fetchAdminPost('/api/admin/spatial-permissions', {
        name,
        wkt: pendingWktRef.current,
      })
      vectorSourceRef.current?.clear()
      pendingWktRef.current = null
      setNameModalOpen(false)
      toast.success(`"${name}" alan yetkisi kaydedildi.`)
      await loadPermissions()
    } catch (err) {
      toast.error(err.message || 'Alan kaydedilemedi.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleClearDrawing = () => vectorSourceRef.current?.clear()

  const handleClearMap = () => {
    vectorSourceRef.current?.clear()
    previewSourceRef.current?.clear()
    pendingWktRef.current = null
    setHasArea(false)
  }

  // --- Nominatim ile şehir/bölge arama ---
  const handleSearch = async (event) => {
    event?.preventDefault()
    const query = searchTerm.trim()
    if (!query) return

    setIsSearching(true)
    try {
      // İllerin idari sınırlarını (administrative boundaries) getirmek için
      // aramaya ", Türkiye" eklenir; yalnızca format=geojson & polygon_geojson=1 kullanılır.
      const params = new URLSearchParams({
        q: `${query}, Türkiye`,
        format: 'geojson',
        polygon_geojson: '1',
        limit: '5',
      })
      const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`Arama başarısız oldu (${response.status})`)

      const geojson = await response.json()
      const rawFeatures = geojson?.features ?? []
      const polygonFeature = rawFeatures.find((f) =>
        ['Polygon', 'MultiPolygon'].includes(f?.geometry?.type),
      )

      if (!polygonFeature) {
        toast.error('Bu arama için sınır (poligon) bulunamadı. Farklı bir terim deneyin.')
        return
      }

      const olFeatures = geoJsonFormat.readFeatures(polygonFeature, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857',
      })

      const source = vectorSourceRef.current
      const map = mapInstanceRef.current
      if (!source || !map || olFeatures.length === 0) return

      source.clear()
      source.addFeatures(olFeatures)
      map.getView().fit(source.getExtent(), {
        padding: [40, 40, 40, 40],
        duration: 600,
        maxZoom: 13,
      })
      toast.success(`"${polygonFeature.properties?.display_name?.split(',')[0] ?? query}" haritaya eklendi. Köşeleri düzenleyip kaydedebilirsiniz.`)
    } catch (err) {
      toast.error(err.message || 'Arama sırasında bir hata oluştu.')
    } finally {
      setIsSearching(false)
    }
  }

  // --- Kayıtlı alanı haritada göster (sarı önizleme + kameraya sığdır) ---
  const handleViewOnMap = (area) => {
    if (!area?.wkt) {
      toast.error('Bu kaydın sınır (geometri) verisi bulunmuyor.')
      return
    }

    const source = previewSourceRef.current
    const map = mapInstanceRef.current
    if (!source || !map) return

    try {
      const feature = wktFormat.readFeature(area.wkt, {
        dataProjection: 'EPSG:4326',
        featureProjection: 'EPSG:3857',
      })

      source.clear()
      source.addFeature(feature)

      map.getView().fit(feature.getGeometry().getExtent(), {
        padding: [40, 40, 40, 40],
        duration: 1000,
        maxZoom: 13,
      })
      toast.success(`"${area.name}" haritada gösteriliyor.`)
    } catch (err) {
      toast.error(err.message || 'Alan haritada gösterilemedi.')
    }
  }

  // --- Alan yetkisini sil ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await fetchAdminDelete(`/api/admin/spatial-permissions/${deleteTarget.id}`)
      toast.success(`"${deleteTarget.name}" silindi.`)
      setDeleteTarget(null)
      await loadPermissions()
    } catch (err) {
      toast.error(err.message || 'Alan silinemedi.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="flex flex-col">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-white">Yetkiler</h1>
        <p className="mt-1 text-sm text-slate-400">
          Coğrafi alan yetkilerini harita üzerinden tanımlayın; tüm sistem yetkilerini kategori bazında görüntüleyin.
        </p>
      </div>

      {/* Üst yatay sekme menüsü */}
      <div className="mb-6 flex flex-wrap gap-4 border-b border-slate-800 pb-2">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`group relative inline-flex items-center gap-2 rounded-t-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                isActive
                  ? 'bg-blue-600/15 text-blue-400'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  isActive ? 'bg-blue-500/25 text-blue-300' : 'bg-slate-700/60 text-slate-400'
                }`}
              >
                {tabCounts[tab.id]}
              </span>
              {/* Aktif sekmenin altında mavi çizgi */}
              <span
                className={`absolute inset-x-2 -bottom-2 h-0.5 rounded-full transition-colors ${
                  isActive ? 'bg-blue-500' : 'bg-transparent'
                }`}
              />
            </button>
          )
        })}
      </div>

      {/* ALAN YETKİLERİ SEKMESİ — Harita + Arama + Tablo */}
      {activeTab === 'alan' && (
        <div className="space-y-6">
          <div className="relative w-full overflow-hidden rounded-xl border border-slate-800 shadow-sm">
            <div ref={mapRef} className="h-[500px] w-full bg-slate-800" />

            <button
              type="button"
              onClick={handleClearMap}
              className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg backdrop-blur transition-colors hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
              Haritayı Temizle
            </button>

            <form onSubmit={handleSearch} className="absolute left-4 top-4 z-10 w-72 max-w-[calc(100%-2rem)]">
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 p-1.5 shadow-lg backdrop-blur">
                <Search className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Şehir/Bölge Ara…"
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSearching || !searchTerm.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Ara'}
                </button>
              </div>
            </form>

            {hasArea && (
              <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearDrawing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg backdrop-blur transition-colors hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  Temizle
                </button>
                <button
                  type="button"
                  onClick={openSaveModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-emerald-500"
                >
                  <Save className="h-4 w-4" />
                  Bu Alanı Yetki Olarak Kaydet
                </button>
              </div>
            )}

            <div className="pointer-events-none absolute bottom-4 left-4 z-10 rounded-lg bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300 shadow backdrop-blur">
              Boşluğa tıklayarak alan çizin · köşeleri sürükleyerek düzeltin
            </div>
          </div>

          <SpatialPermissionTable
            rows={spatial}
            isLoading={isLoading}
            onView={handleViewOnMap}
            onDelete={(area) => setDeleteTarget(area)}
          />
        </div>
      )}

      {/* YÖNETİM YETKİLERİ SEKMESİ */}
      {activeTab === 'yonetim' && (
        <CatalogPermissionTable
          title="Yönetim Yetkileri"
          description="Kullanıcı ekleme, rol atama, dashboard ve sistem ayarları gibi yönetsel izinler."
          icon={ShieldCheck}
          accent="text-indigo-400"
          rows={management}
          isLoading={isLoading}
        />
      )}

      {/* ÇİZİM VE HARİTA YETKİLERİ SEKMESİ */}
      {activeTab === 'cizim' && (
        <CatalogPermissionTable
          title="Çizim ve Harita Yetkileri"
          description="Harita görüntüleme, nokta/çizgi/poligon çizme, düzenleme ve silme izinleri."
          icon={PencilRuler}
          accent="text-emerald-400"
          rows={general}
          isLoading={isLoading}
        />
      )}

      {/* İsim modalı */}
      {nameModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Kapat"
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
            onClick={() => !isSaving && setNameModalOpen(false)}
          />
          <form
            onSubmit={handleConfirmSave}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                  <MapPin className="h-5 w-5" />
                </span>
                <h2 className="text-base font-semibold text-white">Alan Yetkisini Kaydet</h2>
              </div>
              <button
                type="button"
                onClick={() => setNameModalOpen(false)}
                disabled={isSaving}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-50"
                aria-label="Kapat"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="px-5 py-5">
              <label htmlFor="area-name" className="mb-1.5 block text-sm font-medium text-slate-300">
                Alan Adı
              </label>
              <input
                id="area-name"
                type="text"
                autoFocus
                value={areaName}
                onChange={(e) => setAreaName(e.target.value)}
                placeholder="Örn: Ankara Çalışma Alanı"
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
              <p className="mt-2 text-xs text-slate-500">
                Bu alan, ana yetki listesine <span className="font-mono text-slate-400">map.region.*</span> olarak eklenir ve rollere/kullanıcılara atanabilir.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 px-5 py-4">
              <button
                type="button"
                onClick={() => setNameModalOpen(false)}
                disabled={isSaving}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-md transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        danger
        title="Alan Yetkisini Sil"
        message={deleteTarget
          ? `"${deleteTarget.name}" alan yetkisi kalıcı olarak silinecek ve atanmış rol/kullanıcılardan kaldırılacak. Devam edilsin mi?`
          : ''}
        confirmLabel="Evet, Sil"
        isBusy={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </section>
  )
}

/** Alan Yetkileri tablosu — sadece haritadan çizilen coğrafi yetkiler */
function SpatialPermissionTable({ rows, isLoading, onView, onDelete }) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-800 shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-700 bg-slate-900/40 px-4 py-3">
        <MapPin className="h-4 w-4 text-blue-400" />
        <h2 className="text-sm font-semibold text-slate-100">Alan Yetkileri</h2>
        <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-xs text-slate-400">{rows.length}</span>
        <p className="ml-2 hidden text-xs text-slate-500 sm:block">Haritadan çizilen coğrafi çalışma alanları</p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-700 bg-slate-900/60">
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">ID</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Alan Adı</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Sistem Adı</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Oluşturulma Tarihi</th>
            <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">İşlemler</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/80">
          {isLoading && (
            <tr>
              <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />
                Yükleniyor…
              </td>
            </tr>
          )}
          {!isLoading && rows.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                Henüz kayıtlı alan yetkisi yok. Haritadan bir alan çizerek başlayın.
              </td>
            </tr>
          )}
          {!isLoading && rows.map((area) => (
            <tr key={area.id} className="transition-colors hover:bg-slate-700/30">
              <td className="px-4 py-3 font-mono text-xs text-slate-400">#{area.id}</td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2 font-medium text-slate-100">
                  <MapPin className="h-4 w-4 shrink-0 text-blue-400" />
                  {area.name}
                </div>
              </td>
              <td className="px-4 py-3 font-mono text-xs text-slate-500">{area.systemName}</td>
              <td className="px-4 py-3 text-slate-300">{formatDate(area.createdAt)}</td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    title="Haritada Gör"
                    onClick={() => onView(area)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/60 hover:bg-amber-500/10 hover:text-amber-400"
                  >
                    <Eye className="h-4 w-4" />
                    Haritada Gör
                  </button>
                  <button
                    type="button"
                    title="Sil"
                    onClick={() => onDelete(area)}
                    className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-700 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Salt-okunur yetki kataloğu tablosu (yönetim / çizim) */
function CatalogPermissionTable({ title, description, icon: Icon, accent, rows, isLoading }) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-800 shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-700 bg-slate-900/40 px-4 py-3">
        <Icon className={`h-4 w-4 ${accent}`} />
        <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
        <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-xs text-slate-400">{rows.length}</span>
        <p className="ml-2 hidden text-xs text-slate-500 sm:block">{description}</p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-700 bg-slate-900/60">
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">ID</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Yetki Adı</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Sistem Adı</th>
            <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Açıklama</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/80">
          {isLoading && (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />
                Yükleniyor…
              </td>
            </tr>
          )}
          {!isLoading && rows.length === 0 && (
            <tr>
              <td colSpan={4} className="px-4 py-10 text-center text-slate-500">Bu kategoride yetki bulunmuyor.</td>
            </tr>
          )}
          {!isLoading && rows.map((perm) => (
            <tr key={perm.id} className="transition-colors hover:bg-slate-700/30">
              <td className="px-4 py-3 font-mono text-xs text-slate-400">#{perm.id}</td>
              <td className="px-4 py-3 font-medium text-slate-100">{perm.name}</td>
              <td className="px-4 py-3 font-mono text-xs text-slate-500">{perm.systemName}</td>
              <td className="px-4 py-3 text-slate-300">{perm.description || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
