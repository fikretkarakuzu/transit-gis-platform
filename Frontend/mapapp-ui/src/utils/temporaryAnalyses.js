/**
 * Geçici analiz poligonları için izole localStorage yönetimi.
 * Bu veriler envanter/arşiv akışından tamamen bağımsızdır;
 * RightSidebar yalnızca backend'den veri çeker, buraya dokunmaz.
 */
const TEMPORARY_ANALYSES_KEY = 'temporary_analyses'

/** localStorage'dan tüm geçici analiz kayıtlarını okur */
export function loadTemporaryAnalyses() {
  try {
    const raw = localStorage.getItem(TEMPORARY_ANALYSES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Geçici analiz listesini localStorage'a yazar */
export function saveTemporaryAnalyses(analyses) {
  localStorage.setItem(TEMPORARY_ANALYSES_KEY, analyses)
}

/**
 * Yeni analiz poligonu kaydı ekler.
 * Kayıt envanter tablolarına veya arşiv API'sine gitmez.
 */
export function addTemporaryAnalysis(entry) {
  const list = loadTemporaryAnalyses()
  list.push(entry)
  saveTemporaryAnalyses(list)
  return entry
}

/** Sürükleme sonrası yalnızca WKT alanını günceller */
export function updateTemporaryAnalysisWkt(id, wkt) {
  const list = loadTemporaryAnalyses()
  const index = list.findIndex((item) => item.id === id)
  if (index === -1) return false

  list[index] = { ...list[index], wkt }
  saveTemporaryAnalyses(list)
  return true
}

/** Tek bir analiz poligonunu localStorage'dan siler */
export function removeTemporaryAnalysis(id) {
  saveTemporaryAnalyses(loadTemporaryAnalyses().filter((item) => item.id !== id))
}

/** Tüm geçici analiz kayıtlarını temizler */
export function clearTemporaryAnalyses() {
  localStorage.removeItem(TEMPORARY_ANALYSES_KEY)
}

/** Aktif kullanıcıya ait geçici analizleri filtreler */
export function loadTemporaryAnalysesForUser(userId) {
  if (!userId) return []
  return loadTemporaryAnalyses().filter((item) => String(item.userId) === String(userId))
}

/** Benzersiz analiz poligonu kimliği üretir */
export function createTemporaryAnalysisId() {
  return `analysis_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}
