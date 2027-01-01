import { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Görünüm menüsündeki "Tüm POI'leri Göster" anahtarı.
 * Varsayılan kapalı — kullanıcı açana kadar WMS/WFS yüklenmez.
 */
const MapPoiVisibilityContext = createContext(null)

export function MapPoiVisibilityProvider({ children }) {
  const [isPoiVisible, setIsPoiVisible] = useState(false)

  const togglePoiVisibility = useCallback(() => {
    setIsPoiVisible((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({
      isPoiVisible,
      setIsPoiVisible,
      togglePoiVisibility,
    }),
    [isPoiVisible, togglePoiVisibility],
  )

  return (
    <MapPoiVisibilityContext.Provider value={value}>
      {children}
    </MapPoiVisibilityContext.Provider>
  )
}

export function useMapPoiVisibility() {
  const context = useContext(MapPoiVisibilityContext)
  if (!context) {
    throw new Error('useMapPoiVisibility yalnızca MapPoiVisibilityProvider içinde kullanılabilir.')
  }
  return context
}
