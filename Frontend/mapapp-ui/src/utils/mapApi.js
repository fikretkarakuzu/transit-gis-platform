/** Harita API kök adresi */
export const MAP_API_BASE = 'http://localhost:5276'

/** JWT Bearer + JSON Content-Type (yazma istekleri için). */
export function authJsonHeaders(extra = {}) {
  const token = localStorage.getItem('token')
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  }
}

const API_ANALYZE_TEMPORARY_WKT_URL = `${MAP_API_BASE}/api/map/analyze-temporary-wkt`
const API_ANALYZE_GEOMETRY_INTERSECTIONS_URL = `${MAP_API_BASE}/api/map/analyze-geometry-intersections`
const API_UPDATE_GEOMETRY_URL = `${MAP_API_BASE}/api/map/update-geometry`
const API_GET_FEATURES_AT_COORDINATE_URL = `${MAP_API_BASE}/api/map/get-features-at-coordinate`

const DEFAULT_DRAWING_COLOR = '#3388ff'

/**
 * Geçici WKT ile envanter kesişim sayımı — kayıtlı Id gerekmez.
 * POST analyze-temporary-wkt → ST_Intersects ile nokta/çizgi/poligon sayıları döner.
 */
export async function analyzeTemporaryWkt(wktString) {
  const userId = localStorage.getItem('userId')
  if (!userId || !wktString) return null

  try {
    const response = await fetch(API_ANALYZE_TEMPORARY_WKT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wktString, userId: Number(userId) }),
    })
    if (!response.ok) throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    return await response.json()
  } catch (error) {
    console.error('Geçici WKT analizi sırasında hata oluştu', error)
    return null
  }
}

/**
 * Kayıtlı geometri için detaylı kesişim analizi — isim/tür listesi döner.
 * excludeDrawingId ile sorgulanan nesnenin kendisi sonuçtan çıkarılır.
 */
export async function analyzeGeometryIntersections(wktString, excludeDrawingId, excludeGeometryType) {
  const userId = localStorage.getItem('userId')
  if (!userId || !wktString) return null

  try {
    const response = await fetch(API_ANALYZE_GEOMETRY_INTERSECTIONS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        wktString,
        userId: Number(userId),
        excludeDrawingId: excludeDrawingId ?? 0,
        excludeGeometryType: excludeGeometryType ?? '',
      }),
    })
    if (!response.ok) throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    return await response.json()
  } catch (error) {
    console.error('Detaylı kesişim analizi sırasında hata oluştu', error)
    return null
  }
}

/**
 * Mevcut çizimin isim, renk ve isteğe bağlı WKT geometrisini backend'de günceller.
 */
export async function updateGeometryAttributes(id, geometryType, name, color, wktString = null) {
  const userId = localStorage.getItem('userId')

  if (!userId) {
    console.error('Kullanıcı Id bulunamadı. Güncelleme yapılamadı.')
    return { success: false, data: null }
  }

  const activeUserId = Number(userId)

  const payload = {
    geometryType,
    userId: activeUserId,
    modifiedUserId: activeUserId,
    name: name?.trim() || '-',
    color: color || DEFAULT_DRAWING_COLOR,
  }

  if (wktString) {
    payload.wktString = wktString
  }

  try {
    const response = await fetch(`${API_UPDATE_GEOMETRY_URL}/${id}`, {
      method: 'PUT',
      headers: authJsonHeaders(),
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }

    const data = await response.json()
    return { success: true, data }
  } catch (error) {
    console.error('Öznitelik güncellenirken hata oluştu', error)
    return { success: false, data: null }
  }
}

/**
 * Ekran extent'i (BBOX) içindeki feature'ları GeoServer WFS proxy üzerinden sorgular.
 * WFS vektör katmanının bbox loader'ı tarafından kullanılır.
 */
export async function fetchFeaturesAtBbox(userId, bbox) {
  if (!userId || !bbox) return null

  const { minX, minY, maxX, maxY } = bbox
  if ([minX, minY, maxX, maxY].some((v) => v == null)) {
    return null
  }

  try {
    // Tarayıcı/HTTP önbelleğini kırmak için zaman damgası
    const cacheBustUrl = `${API_GET_FEATURES_AT_COORDINATE_URL}?_t=${Date.now()}`
    const response = await fetch(cacheBustUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        userId: Number(userId),
        minX,
        minY,
        maxX,
        maxY,
      }),
    })

    if (!response.ok) {
      let errorDetail = null
      try {
        errorDetail = await response.json()
      } catch {
        // JSON parse edilemezse yalnızca status kodu kullanılır
      }
      console.error('BBOX WFS sorgusu başarısız', {
        status: response.status,
        message: errorDetail?.message,
        geoServerResponse: errorDetail?.geoServerResponse,
      })
      return null
    }
    return await response.json()
  } catch (error) {
    console.error('BBOX WFS sorgusu sırasında hata oluştu', error)
    return null
  }
}

/**
 * Arşivdeki tüm çizimleri getirir (Point + Line + Polygon) — heatmap kaynak verisi.
 * Haritada görünür olup olmamalarından bağımsızdır.
 * @returns {Promise<Array>}
 */
export async function fetchAllArchiveDrawings() {
  const userId = localStorage.getItem('userId')
  if (!userId) return []

  const params = new URLSearchParams({
    types: 'Point,Line,Polygon',
    sortBy: 'date',
    sortDir: 'desc',
  })

  try {
    const response = await fetch(
      `${MAP_API_BASE}/api/map/get-all-drawings/${userId}?${params}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(localStorage.getItem('token')
            ? { Authorization: `Bearer ${localStorage.getItem('token')}` }
            : {}),
        },
      },
    )
    if (!response.ok) {
      throw new Error(`Sunucu ${response.status} koduyla yanıt verdi`)
    }
    const data = await response.json()
    return Array.isArray(data?.drawings) ? data.drawings : []
  } catch (error) {
    console.error('Arşiv çizimleri (heatmap) yüklenirken hata oluştu', error)
    return []
  }
}

/**
 * Genel CQL WFS proxy — typeName + cqlFilter ile GeoJSON döner.
 * POST /api/map/get-features-by-cql (uzun CQL / WKT için body kullanılır)
 */
export async function fetchWfsFeaturesByCql(typeName, cqlFilter, maxFeatures = 20) {
  if (!typeName || !cqlFilter) return null

  try {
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
      let detail = null
      try {
        detail = await response.json()
      } catch {
        // ignore
      }
      console.error('CQL WFS sorgusu başarısız', {
        status: response.status,
        typeName,
        message: detail?.message,
      })
      return null
    }
    return await response.json()
  } catch (error) {
    console.error('CQL WFS sorgusu sırasında hata oluştu', error)
    return null
  }
}

