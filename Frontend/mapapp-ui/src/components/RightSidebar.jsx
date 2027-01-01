import { useCallback, useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import ConfirmModal from './ConfirmModal'
import FeatureEditModal from './FeatureEditModal'
import { useDrawingsPanel } from '../context/DrawingsPanelContext'
import { useAuth } from '../context/AuthContext'
import { PERMISSIONS } from '../utils/permissions'
import { downloadDrawingAsGeoJson } from '../utils/geoJsonExport'
import { deletePoi, fetchPois } from '../utils/poiApi'
import { authJsonHeaders } from '../utils/mapApi'

// Arşiv listesi ve soft-delete için backend uç noktaları
const API_GET_ALL_DRAWINGS_URL = 'http://localhost:5276/api/map/get-all-drawings'
const API_DELETE_DRAWING_URL = 'http://localhost:5276/api/map/delete-drawing'
// Renk bilgisi gelmezse kart üzerindeki kutucukta kullanılacak varsayılan
const DEFAULT_COLOR = '#3388ff'
const POI_COLOR = '#000000'

// Filtre popup'ındaki şekil türü butonları — yalnızca Çizimlerim sekmesi
const GEOMETRY_TYPE_OPTIONS = [
  { id: 'Point', label: 'Nokta' },
  { id: 'Line', label: 'Çizgi' },
  { id: 'Polygon', label: 'Poligon' },
]

const ARCHIVE_TAB_DRAWINGS = 'drawings'
const ARCHIVE_TAB_POIS = 'pois'

/**
 * Tarih alanını Türkçe kısa tarih + saat formatına çevirir.
 * Backend'den gelen CreatedDate alanı için kullanılır.
 */
function formatDate(dateString) {
  if (!dateString) return '-'
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(dateString))
  } catch {
    return '-'
  }
}

/**
 * Aynı id farklı geometri tiplerinde olabileceğinden
 * liste anahtarı olarak tip + id birleşimi kullanılır.
 */
function getDrawingKey(drawing) {
  return `${drawing.geometryType}-${drawing.id}`
}

function mapPoiToArchiveItem(poi) {
  return {
    id: poi.id,
    name: poi.name || '-',
    geometryType: 'Poi',
    wkt: poi.wkt,
    color: POI_COLOR,
    createdDate: poi.createdAt,
    isPoi: true,
    categoryId: poi.categoryId,
    categoryPath: poi.categoryPath,
    categoryName: poi.categoryName,
    workingHours: poi.workingHours,
    userId: poi.userId,
    username: poi.username,
  }
}

/**
 * Geometri tipine göre sol tarafta gösterilecek ikon.
 * Point → nokta, LineString → çizgi, Polygon → çokgen, Poi → siyah nokta.
 */
function GeometryIcon({ geometryType, className = 'h-10 w-10' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-900/80 text-slate-300 ${className}`}
      aria-hidden="true"
    >
      {(geometryType === 'Point' || geometryType === 'Poi') && (
        <span className={`h-2.5 w-2.5 rounded-full ${geometryType === 'Poi' ? 'bg-black ring-1 ring-white/40' : 'bg-current'}`} />
      )}
      {(geometryType === 'LineString' || geometryType === 'Line') && (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
          <line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}
      {geometryType === 'Polygon' && (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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

/**
 * Sorgulama ve Arşiv Paneli (Right Sidebar)
 *
 * Arama ve filtreleme sunucu tarafında (query parametreleri ile) yapılır.
 * Filtre değişikliklerinde liste otomatik yenilenir; arama yalnızca Enter ile tetiklenir.
 *
 * forceHidden: Taşıma veya analiz modunda panel tamamen gizlenir.
 */
export default function RightSidebar({ forceHidden = false }) {
  const {
    activeRightPanel,
    isSidebarOpen,
    setSidebarOpen,
    toggleSidebar,
    zoomToDrawing,
    removeDrawingFromMap,
    updateDrawingOnMap,
    registerRefreshArchiveHandler,
  } = useDrawingsPanel()
  const { hasPermission } = useAuth()

  // Granüler yetki kontrolleri — arşiv paneli ve kart işlemleri
  const canViewArchive =
    hasPermission(PERMISSIONS.MAP_ARCHIVE_VIEW)
    || hasPermission(PERMISSIONS.POI_VIEW)
  const canDeleteFeature = hasPermission(PERMISSIONS.MAP_DELETE_FEATURE)
  const canDeletePoi = hasPermission(PERMISSIONS.POI_DELETE)
  const canEditAttributes =
    hasPermission(PERMISSIONS.MAP_EDIT_ATTRIBUTES)
    || hasPermission(PERMISSIONS.POI_EDIT)
  const [drawings, setDrawings] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Seçili kart (görsel vurgu) ve silme işlemi devam eden kart anahtarı
  const [selectedKey, setSelectedKey] = useState(null)
  const [deletingKey, setDeletingKey] = useState(null)
  /** Silme onay modalında bekleyen çizim — null ise modal kapalı */
  const [pendingDeleteDrawing, setPendingDeleteDrawing] = useState(null)
  /** Detay/düzenleme modalında gösterilecek çizim */
  const [editingDrawing, setEditingDrawing] = useState(null)
  /** Arşiv sekmeleri: Çizimlerim | POI Listesi */
  const [activeTab, setActiveTab] = useState(ARCHIVE_TAB_DRAWINGS)

  // ── Sunucu tarafı filtre state'leri ──────────────────────────────────────
  // searchTerm: arama kutusu metni (Enter ile API'ye gider)
  const [searchTerm, setSearchTerm] = useState('')
  // activeTypes: hangi geometri türlerinin listeleneceği (varsayılan: envanter türleri)
  const [activeTypes, setActiveTypes] = useState(['Point', 'Line', 'Polygon'])
  // sortBy: "date" (CreatedDate) veya "name"
  const [sortBy, setSortBy] = useState('date')
  // sortDir: "asc" veya "desc"
  const [sortDir, setSortDir] = useState('desc')
  // isFilterOpen: filtre popup menüsünün görünürlüğü
  const [isFilterOpen, setIsFilterOpen] = useState(false)

  // Arama metnini effect bağımlılığına sokmadan okumak için ref
  // (yazarken her tuşta istek atılmasın; yalnızca Enter ve filtre değişiminde)
  const searchTermRef = useRef(searchTerm)
  searchTermRef.current = searchTerm

  // Filtre popup'ı dışına tıklanınca kapatmak için
  const filterMenuRef = useRef(null)

  /**
   * Aktif sekmeye göre listeyi doldurur.
   * Çizimlerim → envanter; POI Listesi → POI.
   */
  const fetchDrawings = useCallback(async () => {
    const userId = localStorage.getItem('userId')
    if (!userId) {
      setError('Kullanıcı bilgisi bulunamadı.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const search = searchTermRef.current.trim()

      if (activeTab === ARCHIVE_TAB_POIS) {
        let items = (await fetchPois(Number(userId))).map(mapPoiToArchiveItem)
        if (search) {
          const q = search.toLowerCase()
          items = items.filter((p) =>
            (p.name || '').toLowerCase().includes(q)
            || (p.categoryPath || '').toLowerCase().includes(q)
            || (p.workingHours || '').toLowerCase().includes(q))
        }
        items.sort((a, b) => {
          if (sortBy === 'name') {
            const cmp = (a.name || '').localeCompare(b.name || '', 'tr')
            return sortDir === 'asc' ? cmp : -cmp
          }
          const da = new Date(a.createdDate || 0).getTime()
          const db = new Date(b.createdDate || 0).getTime()
          return sortDir === 'asc' ? da - db : db - da
        })
        setDrawings(items)
        return
      }

      const params = new URLSearchParams()
      if (search) params.set('search', search)

      const inventoryTypes = activeTypes.filter((t) => t !== 'Poi')
      if (inventoryTypes.length > 0) {
        params.set('types', inventoryTypes.join(','))
      } else {
        params.set('types', 'None')
      }
      params.set('sortBy', sortBy)
      params.set('sortDir', sortDir)

      if (inventoryTypes.length === 0) {
        setDrawings([])
        return
      }

      const response = await fetch(`${API_GET_ALL_DRAWINGS_URL}/${userId}?${params}`, {
        headers: authJsonHeaders(),
      })
      if (!response.ok) throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
      const data = await response.json()
      setDrawings(data.drawings ?? [])
    } catch (err) {
      console.error('Çizim arşivi yüklenirken hata oluştu', err)
      const message = activeTab === ARCHIVE_TAB_POIS
        ? 'POI listesi yüklenemedi.'
        : 'Çizimler yüklenemedi.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [activeTab, activeTypes, sortBy, sortDir])

  // Haritada kayıt/güncelleme/silme sonrası arşiv listesini yenilemek için Map.jsx'e handler kaydet
  useEffect(() => {
    return registerRefreshArchiveHandler(fetchDrawings)
  }, [registerRefreshArchiveHandler, fetchDrawings])

  // Panel açıkken ve filtreler değiştiğinde listeyi sunucudan yenile
  useEffect(() => {
    if (isSidebarOpen && !forceHidden) {
      fetchDrawings()
    }
  }, [isSidebarOpen, forceHidden, fetchDrawings])

  // Taşıma / analiz modunda panel zorla kapatılır
  useEffect(() => {
    if (forceHidden) {
      setSidebarOpen(false)
      setIsFilterOpen(false)
    }
  }, [forceHidden, setSidebarOpen])

  // Filtre popup dışına tıklanınca kapat
  useEffect(() => {
    if (!isFilterOpen) return undefined

    const handleClickOutside = (event) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target)) {
        setIsFilterOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isFilterOpen])

  /** Açma/kapama butonu — panel ile birlikte hareket eder */
  const handleToggle = () => {
    toggleSidebar()
    setIsFilterOpen(false)
  }

  /**
   * Arama kutusunda Enter'a basılınca sunucu tarafı aramayı tetikler.
   * Yazarken istek atılmaz; yalnızca Enter ile fetchDrawings çağrılır.
   */
  const handleSearchKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      fetchDrawings()
    }
  }

  /**
   * Şekil türü butonunu aktif/pasif yapar.
   * activeTypes değişince useEffect → fetchDrawings otomatik çalışır.
   */
  const toggleType = (typeId) => {
    setActiveTypes((prev) => {
      if (prev.includes(typeId)) {
        return prev.filter((t) => t !== typeId)
      }
      return [...prev, typeId]
    })
  }

  /**
   * Tombul karta tıklanınca haritayı ilgili geometriye odaklar.
   */
  const handleCardClick = (drawing) => {
    const key = getDrawingKey(drawing)
    setSelectedKey(key)
    zoomToDrawing(drawing)
  }

  /**
   * Bilgi (i) butonu — kart tıklamasını tetiklemeden detay modalını açar
   */
  const openFeatureEditModal = (event, drawing) => {
    event.stopPropagation()
    setEditingDrawing(drawing)
  }

  /** FeatureEditModal kaydı sonrası arşiv listesi ve haritadaki feature güncellenir */
  const handleFeatureSaved = (updatedDrawing) => {
    const rowKey = getDrawingKey(updatedDrawing)
    setDrawings((prev) => prev.map((item) => (
      getDrawingKey(item) === rowKey ? { ...item, ...updatedDrawing } : item
    )))
    updateDrawingOnMap(updatedDrawing, {
      name: updatedDrawing.name,
      color: updatedDrawing.color,
      workingHours: updatedDrawing.workingHours,
      categoryPath: updatedDrawing.categoryPath,
    })
  }

  /**
   * Silme butonuna basılınca onay modalını açar (window.confirm yerine ConfirmModal).
   */
  const requestDeleteDrawing = (event, drawing) => {
    event.stopPropagation()
    setPendingDeleteDrawing(drawing)
  }

  const handleDownloadDrawing = (event, drawing) => {
    event.stopPropagation()
    try {
      downloadDrawingAsGeoJson({
        name: drawing.name,
        wkt: drawing.wkt,
        geometryType: drawing.isPoi || drawing.geometryType === 'Poi' ? 'Point' : drawing.geometryType,
        color: drawing.color,
      })
    } catch (error) {
      console.error('GeoJSON indirilemedi:', error)
    }
  }

  /**
   * Onay modalında "Evet, Sil" sonrası soft-delete API isteğini atar,
   * kartı listeden kaldırır ve harita katmanından da siler.
   */
  const confirmDeleteDrawing = async () => {
    const drawing = pendingDeleteDrawing
    if (!drawing) return

    const userId = localStorage.getItem('userId')
    if (!userId) {
      setPendingDeleteDrawing(null)
      return
    }

    const rowKey = getDrawingKey(drawing)
    setDeletingKey(rowKey)

    try {
      if (drawing.isPoi || drawing.geometryType === 'Poi') {
        await deletePoi(drawing.id, Number(userId))
      } else {
        const response = await fetch(API_DELETE_DRAWING_URL, {
          method: 'POST',
          headers: authJsonHeaders(),
          body: JSON.stringify({
            userId: Number(userId),
            geometryType: drawing.geometryType,
            id: drawing.id,
          }),
        })

        if (!response.ok) {
          throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
        }
      }

      setDrawings((prev) => prev.filter((d) => getDrawingKey(d) !== rowKey))
      if (selectedKey === rowKey) setSelectedKey(null)
      removeDrawingFromMap(drawing)
      setPendingDeleteDrawing(null)
    } catch (err) {
      console.error('Çizim silinirken hata oluştu', err)
    } finally {
      setDeletingKey(null)
    }
  }

  const canDeleteRow = (drawing) => (
    drawing.isPoi || drawing.geometryType === 'Poi'
      ? canDeletePoi
      : canDeleteFeature
  )

  // Taşıma veya analiz modunda panel gizlenir; arşiv yetkisi yoksa panel hiç render edilmez
  if (forceHidden || !canViewArchive) return null

  const showRailButton = activeRightPanel !== 'routes'

  return (
    <>
    {showRailButton && (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={isSidebarOpen ? 'Arşiv panelini kapat' : 'Arşiv panelini aç'}
        aria-expanded={isSidebarOpen}
        className="fixed top-1/3 z-40 flex h-16 w-10 items-center justify-center rounded-l-lg border border-r-0 border-slate-700 bg-slate-900 text-slate-300 shadow-lg transition-[right] duration-300 ease-in-out hover:bg-slate-800 hover:text-white"
        style={{ right: isSidebarOpen ? '20rem' : '0' }}
      >
        {isSidebarOpen ? (
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        ) : (
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        )}
      </button>
    )}

    <aside
      className={`fixed right-0 top-24 z-40 flex h-[calc(100vh-6rem)] w-80 flex-col rounded-2xl bg-slate-900 text-white shadow-2xl transition-transform duration-300 ease-in-out ${
        isSidebarOpen ? 'translate-x-0' : 'translate-x-full'
      }`}
      aria-label="Sorgulama ve Arşiv Paneli"
    >
      {/* ── Panel başlığı: sekmeler + arama / filtre / yenile ── */}
      <div className="relative flex shrink-0 flex-col gap-3 border-b border-slate-700/80 px-4 py-4">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-white">
            Sorgulama ve Arşiv
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {loading ? 'Yükleniyor...' : `${drawings.length} kayıt`}
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-700/80 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => setActiveTab(ARCHIVE_TAB_DRAWINGS)}
            className={`flex-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
              activeTab === ARCHIVE_TAB_DRAWINGS
                ? 'bg-slate-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Çizimlerim
          </button>
          <button
            type="button"
            onClick={() => setActiveTab(ARCHIVE_TAB_POIS)}
            className={`flex-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
              activeTab === ARCHIVE_TAB_POIS
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            POI Listesi
          </button>
        </div>

        {/* Arama kutusu + Filtre + Yenile */}
        <div className="flex items-center gap-2">
          {/* Enter ile sunucu tarafı isim araması tetiklenir */}
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={
              activeTab === ARCHIVE_TAB_POIS
                ? 'POI ara... (Enter)'
                : 'İsimle ara... (Enter)'
            }
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors focus:border-slate-500 focus:ring-1 focus:ring-slate-500"
            aria-label="İsimle ara"
          />

          {/* Filtre butonu + absolute popup menü */}
          <div className="relative" ref={filterMenuRef}>
            <button
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              aria-label="Filtrele"
              aria-expanded={isFilterOpen}
              title="Filtrele"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                isFilterOpen
                  ? 'border-slate-500 bg-slate-700 text-white'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-600 hover:bg-slate-700 hover:text-white'
              }`}
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
                />
              </svg>
            </button>

            {/*
              Filtre popup'ı — sıralama ölçütü, yön ve (Çizimlerim için) şekil türleri.
            */}
            {isFilterOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-700 bg-slate-800 p-3 shadow-xl shadow-black/40">
                {/* Sıralama ölçütü */}
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Sıralama Ölçütü
                </p>
                <div className="mb-3 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSortBy('date')}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                      sortBy === 'date'
                        ? 'bg-slate-600 text-white'
                        : 'bg-slate-900/60 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    Tarihe Göre
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortBy('name')}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                      sortBy === 'name'
                        ? 'bg-slate-600 text-white'
                        : 'bg-slate-900/60 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    İsme Göre
                  </button>
                </div>

                {/* Sıralama yönü */}
                <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Sıralama Yönü
                </p>
                <div className="mb-3 flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSortDir('asc')}
                    className={`rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                      sortDir === 'asc'
                        ? 'bg-slate-600 text-white'
                        : 'bg-slate-900/60 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    Artan (Eskiden Yeniye / A-Z)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortDir('desc')}
                    className={`rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                      sortDir === 'desc'
                        ? 'bg-slate-600 text-white'
                        : 'bg-slate-900/60 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                    }`}
                  >
                    Azalan (Yeniden Eskiye / Z-A)
                  </button>
                </div>

                {/* Şekil türleri — yalnızca Çizimlerim */}
                {activeTab === ARCHIVE_TAB_DRAWINGS && (
                  <>
                    <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      Şekil Türleri
                    </p>
                    <div className="flex gap-1.5">
                      {GEOMETRY_TYPE_OPTIONS.map((option) => {
                        const isActive = activeTypes.includes(option.id)
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => toggleType(option.id)}
                            title={option.label}
                            aria-pressed={isActive}
                            className={`flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] font-medium transition-colors ${
                              isActive
                                ? 'bg-slate-600 text-white'
                                : 'bg-slate-900/60 text-slate-500 opacity-60 hover:bg-slate-700 hover:text-slate-300 hover:opacity-100'
                            }`}
                          >
                            <GeometryIcon geometryType={option.id} className="h-8 w-8" />
                            {option.label}
                          </button>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Yenile butonu — mevcut filtrelerle listeyi yeniden çeker */}
          <button
            type="button"
            onClick={fetchDrawings}
            disabled={loading}
            aria-label="Listeyi yenile"
            title="Yenile"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 transition-colors hover:border-slate-600 hover:bg-slate-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Kaydırılabilir tombul kart listesi (scrollbar gizli, tekerlek ile kayar) ── */}
      <div className="archive-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error && (
          <div className="px-2 py-6 text-center text-sm text-red-400">{error}</div>
        )}

        {!error && !loading && drawings.length === 0 && (
          <div className="px-2 py-10 text-center text-sm text-slate-400">
            {searchTerm.trim() || (activeTab === ARCHIVE_TAB_DRAWINGS && activeTypes.length < GEOMETRY_TYPE_OPTIONS.length)
              ? 'Filtrelere uygun kayıt bulunamadı.'
              : activeTab === ARCHIVE_TAB_POIS
                ? 'Henüz POI kaydı bulunmuyor.'
                : 'Henüz kayıtlı çiziminiz bulunmuyor.'}
          </div>
        )}

        {!error && drawings.length > 0 && (
          <ul className="list-none p-0">
            {drawings.map((drawing) => {
              const rowKey = getDrawingKey(drawing)
              const isSelected = selectedKey === rowKey
              const isDeleting = deletingKey === rowKey
              const swatchColor = drawing.color || DEFAULT_COLOR
              const showDelete = canDeleteRow(drawing)
              const showEdit = canEditAttributes

              return (
                <li key={rowKey}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleCardClick(drawing)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleCardClick(drawing)
                      }
                    }}
                    className={`mb-3 flex cursor-pointer items-center justify-between rounded-xl bg-slate-800 p-4 shadow-md transition-colors hover:bg-slate-700 ${
                      isSelected ? 'ring-1 ring-slate-500' : ''
                    } ${isDeleting ? 'opacity-50' : ''}`}
                  >
                    <GeometryIcon geometryType={drawing.geometryType} />

                    <div className="mx-3 flex min-w-0 flex-1 flex-col">
                      <div className="flex items-center gap-2">
                        <span
                          className="truncate text-sm font-semibold text-slate-100"
                          title={drawing.name}
                        >
                          {drawing.name || '-'}
                        </span>
                        <span
                          className="h-4 w-4 shrink-0 rounded shadow-sm ring-1 ring-slate-600/50"
                          style={{ backgroundColor: swatchColor }}
                          title={drawing.isPoi ? 'POI' : 'Çizim rengi'}
                        />
                      </div>
                      <span className="mt-0.5 block text-xs text-gray-400">
                        {drawing.isPoi && drawing.categoryPath
                          ? `${drawing.categoryPath} · ${formatDate(drawing.createdDate)}`
                          : formatDate(drawing.createdDate)}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => handleDownloadDrawing(e, drawing)}
                        disabled={isDeleting}
                        aria-label={`${drawing.name || 'Kayıt'} indir`}
                        title="GeoJSON indir"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-700/80 hover:text-emerald-300 disabled:cursor-not-allowed"
                      >
                        <Download className="h-4 w-4" />
                      </button>

                      {showEdit && (
                      <button
                        type="button"
                        onClick={(e) => openFeatureEditModal(e, drawing)}
                        disabled={isDeleting}
                        aria-label={`${drawing.name || 'Kayıt'} detayları`}
                        title="Detay ve düzenle"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-700/80 hover:text-blue-300 disabled:cursor-not-allowed"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" strokeWidth={2} />
                          <path strokeLinecap="round" strokeWidth={2} d="M12 10v6M12 7h.01" />
                        </svg>
                      </button>
                      )}

                      {showDelete && (
                      <button
                        type="button"
                        onClick={(e) => requestDeleteDrawing(e, drawing)}
                        disabled={isDeleting}
                        aria-label={`${drawing.name || 'Kayıt'} sil`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-red-400 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:cursor-not-allowed"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                          />
                        </svg>
                      </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </aside>

    <FeatureEditModal
      drawing={editingDrawing}
      isOpen={Boolean(editingDrawing)}
      onClose={() => setEditingDrawing(null)}
      onSaved={handleFeatureSaved}
    />

    <ConfirmModal
      isOpen={Boolean(pendingDeleteDrawing)}
      onClose={() => !deletingKey && setPendingDeleteDrawing(null)}
      onConfirm={confirmDeleteDrawing}
      title={pendingDeleteDrawing?.isPoi || pendingDeleteDrawing?.geometryType === 'Poi' ? 'POI sil' : 'Çizimi sil'}
      message={
        pendingDeleteDrawing
          ? `"${pendingDeleteDrawing.name || 'Kayıt'}" kalıcı olarak silinecek. Bu işlem geri alınamaz.`
          : ''
      }
      danger
      isBusy={Boolean(deletingKey)}
      confirmLabel="Evet, Sil"
    />
    </>
  )
}
