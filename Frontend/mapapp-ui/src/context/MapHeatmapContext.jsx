import { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Isı haritası analiz modunun görünürlüğünü Header "Görünüm" menüsü ile Map.jsx arasında paylaşır.
 */
const MapHeatmapContext = createContext(null)

export function MapHeatmapProvider({ children }) {
  const [isHeatmapActive, setIsHeatmapActive] = useState(false)

  const toggleHeatmap = useCallback(() => {
    setIsHeatmapActive((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({
      isHeatmapActive,
      setIsHeatmapActive,
      toggleHeatmap,
    }),
    [isHeatmapActive, toggleHeatmap],
  )

  return <MapHeatmapContext.Provider value={value}>{children}</MapHeatmapContext.Provider>
}

export function useMapHeatmap() {
  const context = useContext(MapHeatmapContext)
  if (!context) {
    throw new Error('useMapHeatmap yalnızca MapHeatmapProvider içinde kullanılabilir.')
  }
  return context
}
