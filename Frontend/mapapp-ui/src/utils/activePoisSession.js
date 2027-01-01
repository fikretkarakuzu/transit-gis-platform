/** Haritada aktif (oturumda görünen) POI Id listesi — F5'te kalır, çıkış/temizle'de silinir */

export const ACTIVE_POI_IDS_KEY = 'mapActivePoiIds'

/**
 * @returns {number[]}
 */
export function getActivePoiIds() {
  try {
    const raw = sessionStorage.getItem(ACTIVE_POI_IDS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.map(Number).filter((id) => Number.isFinite(id) && id > 0)
  } catch {
    return []
  }
}

/**
 * @param {number[]} ids
 */
export function setActivePoiIds(ids) {
  const unique = [...new Set((ids || []).map(Number).filter((id) => Number.isFinite(id) && id > 0))]
  if (unique.length === 0) {
    sessionStorage.removeItem(ACTIVE_POI_IDS_KEY)
    return
  }
  sessionStorage.setItem(ACTIVE_POI_IDS_KEY, JSON.stringify(unique))
}

/**
 * @param {number} id
 */
export function addActivePoiId(id) {
  const n = Number(id)
  if (!Number.isFinite(n) || n <= 0) return
  const next = new Set(getActivePoiIds())
  next.add(n)
  setActivePoiIds([...next])
}

/**
 * @param {number} id
 */
export function removeActivePoiId(id) {
  const n = Number(id)
  setActivePoiIds(getActivePoiIds().filter((x) => x !== n))
}

export function clearActivePoiIds() {
  sessionStorage.removeItem(ACTIVE_POI_IDS_KEY)
}
