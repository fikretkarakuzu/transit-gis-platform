// Tarayıcı oturum kimliği (sessionStorage) yönetimi — harita çizimlerinin aktif oturuma bağlanması için kullanılır
export const SESSION_STORAGE_KEY = 'currentSessionId'

export function getOrCreateSessionId() {
  let sessionId = sessionStorage.getItem(SESSION_STORAGE_KEY)
  if (!sessionId) {
    sessionId = crypto.randomUUID()
    sessionStorage.setItem(SESSION_STORAGE_KEY, sessionId)
  }
  return sessionId
}

// Çıkış yapıldığında oturum kimliğini tamamen sıfırlar; yeni girişte yeni UUID üretilir
export function clearSessionId() {
  sessionStorage.removeItem(SESSION_STORAGE_KEY)
  // POI aktif oturum listesini de temizle (çıkış/giriş → haritada boş)
  try {
    sessionStorage.removeItem('mapActivePoiIds')
  } catch {
    // ignore
  }
}

// Mevcut oturum kimliğini okur; yoksa null döner (çıkış öncesi remove-from-session için)
export function getSessionId() {
  return sessionStorage.getItem(SESSION_STORAGE_KEY)
}
