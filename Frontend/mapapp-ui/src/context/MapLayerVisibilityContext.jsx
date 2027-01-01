import { createContext, useCallback, useContext, useMemo, useState } from 'react'

/**
 * Envanter katmanlarının (Nokta, Çizgi, Poligon) haritada görünürlüğünü
 * Header'daki "Görünüm" menüsü ile Map.jsx arasında paylaşır.
 */
const MapLayerVisibilityContext = createContext(null)

export function MapLayerVisibilityProvider({ children }) {
  // Varsayılan: tüm envanter katmanları görünür
  const [showPoints, setShowPoints] = useState(true)
  const [showLines, setShowLines] = useState(true)
  const [showPolygons, setShowPolygons] = useState(true)

  const toggleShowPoints = useCallback(() => setShowPoints((prev) => !prev), [])
  const toggleShowLines = useCallback(() => setShowLines((prev) => !prev), [])
  const toggleShowPolygons = useCallback(() => setShowPolygons((prev) => !prev), [])

  const value = useMemo(
    () => ({
      showPoints,
      showLines,
      showPolygons,
      toggleShowPoints,
      toggleShowLines,
      toggleShowPolygons,
    }),
    [showPoints, showLines, showPolygons, toggleShowPoints, toggleShowLines, toggleShowPolygons],
  )

  return (
    <MapLayerVisibilityContext.Provider value={value}>
      {children}
    </MapLayerVisibilityContext.Provider>
  )
}

export function useMapLayerVisibility() {
  const context = useContext(MapLayerVisibilityContext)
  if (!context) {
    throw new Error('useMapLayerVisibility yalnızca MapLayerVisibilityProvider içinde kullanılabilir.')
  }
  return context
}
