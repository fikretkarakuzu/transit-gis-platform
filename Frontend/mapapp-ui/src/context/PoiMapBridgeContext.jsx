/**
 * Harita sayfası ile üst bardaki POI arama kutusu arasında köprü.
 * Map mount olduğunda focus handler kaydeder; Header arama sonucundan çağırır.
 */
import { createContext, useCallback, useContext, useMemo, useRef } from 'react'

const PoiMapBridgeContext = createContext(null)

export function PoiMapBridgeProvider({ children }) {
  const focusHandlerRef = useRef(null)

  const registerFocusHandler = useCallback((handler) => {
    focusHandlerRef.current = typeof handler === 'function' ? handler : null
    return () => {
      if (focusHandlerRef.current === handler) {
        focusHandlerRef.current = null
      }
    }
  }, [])

  const focusOnPoiSearchResult = useCallback(async (result) => {
    if (!result || typeof focusHandlerRef.current !== 'function') return
    await focusHandlerRef.current(result)
  }, [])

  const value = useMemo(
    () => ({ registerFocusHandler, focusOnPoiSearchResult }),
    [registerFocusHandler, focusOnPoiSearchResult],
  )

  return (
    <PoiMapBridgeContext.Provider value={value}>
      {children}
    </PoiMapBridgeContext.Provider>
  )
}

export function usePoiMapBridge() {
  const context = useContext(PoiMapBridgeContext)
  if (!context) {
    throw new Error('usePoiMapBridge yalnızca PoiMapBridgeProvider içinde kullanılabilir.')
  }
  return context
}
