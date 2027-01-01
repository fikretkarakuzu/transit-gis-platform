import { createContext, useContext, useMemo, useState } from 'react'

const MapBasemapContext = createContext(null)

export const BASEMAP_OPTIONS = [
  { id: 'normal', label: 'Standart Harita' },
  { id: 'satellite', label: 'Uydu Görünümü' },
  { id: 'topography', label: 'Topografya' },
]

export function MapBasemapProvider({ children }) {
  const [basemap, setBasemap] = useState('normal')
  const value = useMemo(() => ({ basemap, setBasemap }), [basemap])

  return <MapBasemapContext.Provider value={value}>{children}</MapBasemapContext.Provider>
}

export function useMapBasemap() {
  const context = useContext(MapBasemapContext)
  if (!context) {
    throw new Error('useMapBasemap yalnızca MapBasemapProvider içinde kullanılabilir.')
  }
  return context
}
