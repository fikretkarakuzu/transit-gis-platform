import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

/**
 * Çizim arşivi / güzergah paneli ile harita arasındaki köprü.
 * activeRightPanel: exclusive sağ panel — 'archive' | 'routes' | null
 */
const DrawingsPanelContext = createContext(null)

export function DrawingsPanelProvider({ children }) {
  const [activeRightPanel, setActiveRightPanel] = useState(null) // 'archive' | 'routes' | null

  const isSidebarOpen = activeRightPanel === 'archive'
  const isRoutesSidebarOpen = activeRightPanel === 'routes'

  const setSidebarOpen = useCallback((open) => {
    setActiveRightPanel((prev) => {
      const nextOpen = typeof open === 'function' ? open(prev === 'archive') : open
      // false → tüm sağ panelleri kapat (taşıma / heatmap vb. mevcut çağrılar)
      if (!nextOpen) return null
      return 'archive'
    })
  }, [])

  const toggleSidebar = useCallback(() => {
    setActiveRightPanel((prev) => (prev === 'archive' ? null : 'archive'))
  }, [])

  const setRoutesSidebarOpen = useCallback((open) => {
    setActiveRightPanel((prev) => {
      const nextOpen = typeof open === 'function' ? open(prev === 'routes') : open
      if (nextOpen) return 'routes'
      return prev === 'routes' ? null : prev
    })
  }, [])

  const toggleRoutesSidebar = useCallback(() => {
    setActiveRightPanel((prev) => (prev === 'routes' ? null : 'routes'))
  }, [])

  /** Her iki sağ paneli de kapatır (taşıma / heatmap / map-view vb.). */
  const closeRightPanels = useCallback(() => {
    setActiveRightPanel(null)
  }, [])

  const zoomHandlerRef = useRef(null)
  const zoomRouteHandlerRef = useRef(null)
  const removeHandlerRef = useRef(null)
  const logoutCleanupRef = useRef(null)

  // Map.jsx, arşiv kartına tıklanınca çalışacak zoom işleyicisini kaydeder
  const registerZoomHandler = useCallback((handler) => {
    zoomHandlerRef.current = handler
    return () => {
      if (zoomHandlerRef.current === handler) {
        zoomHandlerRef.current = null
      }
    }
  }, [])

  /** Güzergah paneli — yalnızca zoom/pan (RouteEditPopup açmaz). */
  const registerZoomToRouteHandler = useCallback((handler) => {
    zoomRouteHandlerRef.current = handler
    return () => {
      if (zoomRouteHandlerRef.current === handler) {
        zoomRouteHandlerRef.current = null
      }
    }
  }, [])

  // Map.jsx, soft-delete sonrası haritadan feature kaldırma işleyicisini kaydeder
  const registerRemoveHandler = useCallback((handler) => {
    removeHandlerRef.current = handler
    return () => {
      if (removeHandlerRef.current === handler) {
        removeHandlerRef.current = null
      }
    }
  }, [])

  // RightSidebar kart tıklamasında çağırır → harita ilgili geometriye odaklanır
  const zoomToDrawing = useCallback((drawing) => {
    zoomHandlerRef.current?.(drawing)
  }, [])

  const zoomToRoute = useCallback((route) => {
    zoomRouteHandlerRef.current?.(route)
  }, [])

  // RightSidebar silme sonrası çağırır → feature harita katmanından çıkarılır
  const removeDrawingFromMap = useCallback((drawing) => {
    removeHandlerRef.current?.(drawing)
  }, [])

  const updateHandlerRef = useRef(null)
  const refreshArchiveRef = useRef(null)
  const refreshRoutesRef = useRef(null)

  // Map.jsx, arşiv modalından düzenleme sonrası haritadaki feature stilini günceller
  const registerUpdateDrawingHandler = useCallback((handler) => {
    updateHandlerRef.current = handler
    return () => {
      if (updateHandlerRef.current === handler) {
        updateHandlerRef.current = null
      }
    }
  }, [])

  const updateDrawingOnMap = useCallback((drawing, updates) => {
    updateHandlerRef.current?.(drawing, updates)
  }, [])

  // RightSidebar arşiv listesini yenileme işleyicisini kaydeder
  const registerRefreshArchiveHandler = useCallback((handler) => {
    refreshArchiveRef.current = handler
    return () => {
      if (refreshArchiveRef.current === handler) {
        refreshArchiveRef.current = null
      }
    }
  }, [])

  const refreshArchiveList = useCallback(() => {
    refreshArchiveRef.current?.()
  }, [])

  const registerRefreshRoutesHandler = useCallback((handler) => {
    refreshRoutesRef.current = handler
    return () => {
      if (refreshRoutesRef.current === handler) {
        refreshRoutesRef.current = null
      }
    }
  }, [])

  const refreshRoutesList = useCallback(() => {
    refreshRoutesRef.current?.()
  }, [])

  // Map bileşeni çıkış öncesi temizlik işlemlerini (DB + harita) buraya kaydeder
  const registerLogoutCleanup = useCallback((handler) => {
    logoutCleanupRef.current = handler
    return () => {
      if (logoutCleanupRef.current === handler) {
        logoutCleanupRef.current = null
      }
    }
  }, [])

  // Header'daki Logout butonu bu fonksiyonu çağırır
  const runLogoutCleanup = useCallback(async () => {
    await logoutCleanupRef.current?.()
  }, [])

  const value = useMemo(
    () => ({
      activeRightPanel,
      setActiveRightPanel,
      isSidebarOpen,
      isRoutesSidebarOpen,
      setSidebarOpen,
      setRoutesSidebarOpen,
      toggleSidebar,
      toggleRoutesSidebar,
      closeRightPanels,
      registerZoomHandler,
      registerZoomToRouteHandler,
      registerRemoveHandler,
      registerUpdateDrawingHandler,
      registerRefreshArchiveHandler,
      registerRefreshRoutesHandler,
      registerLogoutCleanup,
      runLogoutCleanup,
      zoomToDrawing,
      zoomToRoute,
      removeDrawingFromMap,
      updateDrawingOnMap,
      refreshArchiveList,
      refreshRoutesList,
    }),
    [
      activeRightPanel,
      isSidebarOpen,
      isRoutesSidebarOpen,
      setSidebarOpen,
      setRoutesSidebarOpen,
      toggleSidebar,
      toggleRoutesSidebar,
      closeRightPanels,
      registerZoomHandler,
      registerZoomToRouteHandler,
      registerRemoveHandler,
      registerUpdateDrawingHandler,
      registerRefreshArchiveHandler,
      registerRefreshRoutesHandler,
      registerLogoutCleanup,
      runLogoutCleanup,
      zoomToDrawing,
      zoomToRoute,
      removeDrawingFromMap,
      updateDrawingOnMap,
      refreshArchiveList,
      refreshRoutesList,
    ],
  )

  return <DrawingsPanelContext.Provider value={value}>{children}</DrawingsPanelContext.Provider>
}

export function useDrawingsPanel() {
  const context = useContext(DrawingsPanelContext)
  if (!context) {
    throw new Error('useDrawingsPanel yalnızca DrawingsPanelProvider içinde kullanılabilir.')
  }
  return context
}
