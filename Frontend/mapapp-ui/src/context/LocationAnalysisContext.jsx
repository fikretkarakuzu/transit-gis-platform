import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

const LocationAnalysisContext = createContext(null)

/** Üst bar ↔ Map: Konum Analizi modalı ve suitability ısı haritası temizleme */
export function LocationAnalysisProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isSuitabilityHeatmapActive, setIsSuitabilityHeatmapActive] = useState(false)
  const clearHandlerRef = useRef(null)

  const openLocationAnalysis = useCallback(() => setIsOpen(true), [])
  const closeLocationAnalysis = useCallback(() => setIsOpen(false), [])

  const registerSuitabilityClearHandler = useCallback((handler) => {
    clearHandlerRef.current = typeof handler === 'function' ? handler : null
    return () => {
      if (clearHandlerRef.current === handler) {
        clearHandlerRef.current = null
      }
    }
  }, [])

  const clearSuitabilityHeatmap = useCallback(() => {
    if (typeof clearHandlerRef.current === 'function') {
      clearHandlerRef.current()
    }
    setIsSuitabilityHeatmapActive(false)
  }, [])

  const value = useMemo(
    () => ({
      isOpen,
      openLocationAnalysis,
      closeLocationAnalysis,
      isSuitabilityHeatmapActive,
      setIsSuitabilityHeatmapActive,
      registerSuitabilityClearHandler,
      clearSuitabilityHeatmap,
    }),
    [
      isOpen,
      openLocationAnalysis,
      closeLocationAnalysis,
      isSuitabilityHeatmapActive,
      registerSuitabilityClearHandler,
      clearSuitabilityHeatmap,
    ],
  )

  return (
    <LocationAnalysisContext.Provider value={value}>
      {children}
    </LocationAnalysisContext.Provider>
  )
}

export function useLocationAnalysis() {
  const context = useContext(LocationAnalysisContext)
  if (!context) {
    return {
      isOpen: false,
      openLocationAnalysis: () => {},
      closeLocationAnalysis: () => {},
      isSuitabilityHeatmapActive: false,
      setIsSuitabilityHeatmapActive: () => {},
      registerSuitabilityClearHandler: () => () => {},
      clearSuitabilityHeatmap: () => {},
    }
  }
  return context
}
