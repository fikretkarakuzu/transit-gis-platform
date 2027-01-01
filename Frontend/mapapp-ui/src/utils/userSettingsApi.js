const API_BASE = 'http://localhost:5276'

function authHeaders() {
  const token = localStorage.getItem('token')
  return {
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

/**
 * Oturum token'ı ile kullanıcı keybind ayarlarını backend'den çeker.
 */
export async function fetchUserSettings() {
  const response = await fetch(`${API_BASE}/api/user/settings`, {
    method: 'GET',
    headers: authHeaders(),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Ayarlar getirilemedi (${response.status})`)
  }

  return response.json()
}

/**
 * Oturum token'ı ile kullanıcı keybind ayarlarını backend'e yazar.
 */
export async function updateUserSettings(keybinds) {
  const response = await fetch(`${API_BASE}/api/user/settings`, {
    method: 'PUT',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ keybinds }),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Ayarlar kaydedilemedi (${response.status})`)
  }

  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/** Aktif kullanıcının profil ve çizim tercihlerini döner. */
export async function fetchUserMe() {
  const response = await fetch(`${API_BASE}/api/users/me`, {
    method: 'GET',
    headers: authHeaders(),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Profil getirilemedi (${response.status})`)
  }

  return response.json()
}

/** Çizim ve ısı haritası kısayol tercihlerini günceller. */
export async function updateDrawingPreferences(preferences) {
  const response = await fetch(`${API_BASE}/api/users/settings`, {
    method: 'PUT',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      defaultDrawColor: preferences.defaultDrawColor,
      isContinuousDrawing: preferences.isContinuousDrawing,
      useCrosshairCursor: preferences.useCrosshairCursor,
      heatmapShortcut: preferences.heatmapShortcut,
      isClusteringEnabled: preferences.isClusteringEnabled,
      showMeasurements: preferences.showMeasurements,
    }),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Çizim ayarları kaydedilemedi (${response.status})`)
  }

  return response.json()
}

/** Kullanıcı adı ve/veya parolayı günceller. */
export async function updateUserCredentials({ username, password }) {
  const response = await fetch(`${API_BASE}/api/users/credentials`, {
    method: 'PUT',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username, password }),
  })

  if (!response.ok) {
    const message = await response.text()
    throw new Error(message || `Kimlik bilgileri güncellenemedi (${response.status})`)
  }

  return response.json()
}
