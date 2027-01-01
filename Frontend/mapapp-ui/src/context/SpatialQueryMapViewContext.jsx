import { createContext, useContext, useMemo, useState } from 'react'

const SpatialQueryMapViewContext = createContext(null)

/** Mekânsal sorgu harita izolasyon modunda Header ve harita araçlarını gizlemek için paylaşılan bayrak */
export function SpatialQueryMapViewProvider({ children }) {
  const [isMapViewMode, setIsMapViewMode] = useState(false)

  const value = useMemo(
    () => ({ isMapViewMode, setIsMapViewMode }),
    [isMapViewMode],
  )

  return (
    <SpatialQueryMapViewContext.Provider value={value}>
      {children}
    </SpatialQueryMapViewContext.Provider>
  )
}

export function useSpatialQueryMapView() {
  const context = useContext(SpatialQueryMapViewContext)
  if (!context) {
    return { isMapViewMode: false, setIsMapViewMode: () => {} }
  }
  return context
}
