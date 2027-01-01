import { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Ulaşım katman görünürlüğü:
 * - isTransportVisible → duraklar (v_transport_stations)
 * - isOsrmRoutesVisible → OSRM rotaları (v_transport_osrm_routes)
 */
const MapTransportVisibilityContext = createContext(null)

export function MapTransportVisibilityProvider({ children }) {
  const [isTransportVisible, setIsTransportVisible] = useState(false)
  const [isOsrmRoutesVisible, setIsOsrmRoutesVisible] = useState(false)

  const toggleTransportVisibility = useCallback(() => {
    setIsTransportVisible((prev) => !prev)
  }, [])

  const toggleOsrmRoutesVisibility = useCallback(() => {
    setIsOsrmRoutesVisible((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({
      isTransportVisible,
      setIsTransportVisible,
      toggleTransportVisibility,
      isOsrmRoutesVisible,
      setIsOsrmRoutesVisible,
      toggleOsrmRoutesVisibility,
    }),
    [
      isTransportVisible,
      toggleTransportVisibility,
      isOsrmRoutesVisible,
      toggleOsrmRoutesVisibility,
    ],
  )

  return (
    <MapTransportVisibilityContext.Provider value={value}>
      {children}
    </MapTransportVisibilityContext.Provider>
  )
}

export function useMapTransportVisibility() {
  const context = useContext(MapTransportVisibilityContext)
  if (!context) {
    return {
      isTransportVisible: false,
      setIsTransportVisible: () => {},
      toggleTransportVisibility: () => {},
      isOsrmRoutesVisible: false,
      setIsOsrmRoutesVisible: () => {},
      toggleOsrmRoutesVisibility: () => {},
    }
  }
  return context
}
