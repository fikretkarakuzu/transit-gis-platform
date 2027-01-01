import { createContext, useCallback, useContext, useMemo, useState } from 'react'

// Envanter analizi — sol üstteki AnalysisFloatingMenu üzerinden yönetilir.
// Geçici analiz poligonları DB'ye kaydedilmeden kesişim sorgusu çalıştırır.
const MapAnalysisContext = createContext(null)

export function MapAnalysisProvider({ children }) {
  const [isAnalysisMode, setIsAnalysisMode] = useState(false)

  // Mod açık ↔ kapalı geçişi — Map.jsx bu state'e göre araç çubuğunu ve popup akışını değiştirir
  const toggleAnalysisMode = useCallback(() => {
    setIsAnalysisMode((prev) => !prev)
  }, [])

  const value = useMemo(
    () => ({ isAnalysisMode, setIsAnalysisMode, toggleAnalysisMode }),
    [isAnalysisMode, toggleAnalysisMode],
  )

  return <MapAnalysisContext.Provider value={value}>{children}</MapAnalysisContext.Provider>
}

export function useMapAnalysis() {
  const context = useContext(MapAnalysisContext)
  if (!context) {
    throw new Error('useMapAnalysis yalnızca MapAnalysisProvider içinde kullanılabilir.')
  }
  return context
}
