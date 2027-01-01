import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const WMS_VISIBILITY_STORAGE_KEY = 'isWmsVisible'

/**
 * GeoServer WMS katmanının görünürlüğünü Header "Görünüm" menüsü ile Map.jsx arasında paylaşır.
 * Varsayılan: gizli — kullanıcı "Kayıtlı Verileri Göster" ile yükler.
 * F5 sonrası son durum localStorage'dan geri yüklenir.
 */
const MapWmsContext = createContext(null)

export function MapWmsProvider({ children }) {
  const [isWmsVisible, setIsWmsVisible] = useState(
    () => localStorage.getItem(WMS_VISIBILITY_STORAGE_KEY) === 'true',
  )

  useEffect(() => {
    localStorage.setItem(WMS_VISIBILITY_STORAGE_KEY, String(isWmsVisible))
  }, [isWmsVisible])

  const toggleWmsLayer = useCallback(() => {
    setIsWmsVisible((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({
      isWmsVisible,
      setIsWmsVisible,
      toggleWmsLayer,
    }),
    [isWmsVisible, toggleWmsLayer],
  )

  return <MapWmsContext.Provider value={value}>{children}</MapWmsContext.Provider>
}

export function useMapWms() {
  const context = useContext(MapWmsContext)
  if (!context) {
    throw new Error('useMapWms yalnızca MapWmsProvider içinde kullanılabilir.')
  }
  return context
}
