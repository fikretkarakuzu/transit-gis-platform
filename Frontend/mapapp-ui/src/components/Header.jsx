import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bus, Crosshair, Route } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useDrawingsPanel } from '../context/DrawingsPanelContext'
import { useKeybinds } from '../context/KeybindContext'
import { useUserSettings } from '../context/UserSettingsContext'
import { useLocationAnalysis } from '../context/LocationAnalysisContext'
import { useMapTransportVisibility } from '../context/MapTransportVisibilityContext'
import { clearSessionId } from '../utils/session'
import { canAccessAdminPanel, PERMISSIONS } from '../utils/permissions'
import { useSpatialQueryMapView } from '../context/SpatialQueryMapViewContext'
import MapHeaderTools from './MapHeaderTools'
import PoiSearchBar from './PoiSearchBar'

const DEFAULT_SESSION_MS = 10 * 60 * 1000

function getTokenExpiryMs(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    if (payload.exp) return payload.exp * 1000
  } catch { /* varsayılan süre */ }
  return Date.now() + DEFAULT_SESSION_MS
}

function formatCountdown(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/**
 * Dinamik üst bar — harita (/) ve admin (/admin) sayfalarında ortak kullanılır.
 */
export default function Header() {
  const navigate = useNavigate()
  const location = useLocation()
  const { hasPermission } = useAuth()
  const { runLogoutCleanup } = useDrawingsPanel()
  const { resetToDefaults: resetKeybindsToDefaults } = useKeybinds()
  const { resetToDefaults: resetUserPreferencesToDefaults } = useUserSettings()
  const menuRef = useRef(null)
  const sessionExpiredRef = useRef(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [remainingMs, setRemainingMs] = useState(DEFAULT_SESSION_MS)
  const [username, setUsername] = useState('Kullanıcı')

  const isMapPage = location.pathname === '/' || location.pathname === '/map'
  const isAdminPage = location.pathname.startsWith('/admin')

  const LOGOUT_URL = 'http://localhost:5276/api/Auth/logout'

  const logout = useCallback(async () => {
    const token = localStorage.getItem('token')
    try {
      if (token) {
        await fetch(LOGOUT_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        })
      }
    } catch (error) {
      console.error('Çıkış logu gönderilemedi:', error)
    } finally {
      await runLogoutCleanup()
      clearSessionId()
      localStorage.clear()
      resetKeybindsToDefaults()
      resetUserPreferencesToDefaults()
      navigate('/login', { replace: true })
    }
  }, [navigate, runLogoutCleanup, resetKeybindsToDefaults, resetUserPreferencesToDefaults])

  const forceLogout = useCallback(async () => {
    const token = localStorage.getItem('token')
    try {
      if (token) {
        await fetch(LOGOUT_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        })
      }
    } catch (error) {
      console.error('Çıkış logu gönderilemedi:', error)
    } finally {
      await runLogoutCleanup()
      clearSessionId()
      localStorage.clear()
      resetKeybindsToDefaults()
      resetUserPreferencesToDefaults()
      window.location.replace('/login')
    }
  }, [runLogoutCleanup, resetKeybindsToDefaults, resetUserPreferencesToDefaults])

  useEffect(() => {
    const token = localStorage.getItem('token')
    const storedUsername = localStorage.getItem('username')
    if (storedUsername) setUsername(storedUsername)
    if (!token) { logout(); return undefined }

    const expiresAt = getTokenExpiryMs(token)
    const tick = () => {
      const left = expiresAt - Date.now()
      setRemainingMs(left)
      if (left <= 0 && !sessionExpiredRef.current) {
        sessionExpiredRef.current = true
        window.alert('Oturum süreniz doldu. Lütfen tekrar giriş yapın.')
        forceLogout()
      }
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [logout, forceLogout])

  useEffect(() => {
    if (!menuOpen) return undefined
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpen])

  const { isMapViewMode } = useSpatialQueryMapView()
  const {
    openLocationAnalysis,
    isSuitabilityHeatmapActive,
    clearSuitabilityHeatmap,
  } = useLocationAnalysis()
  const {
    isTransportVisible,
    toggleTransportVisibility,
    isOsrmRoutesVisible,
    toggleOsrmRoutesVisibility,
  } = useMapTransportVisibility()
  const canOpenAdmin = canAccessAdminPanel(hasPermission)
  const canOpenSettings = hasPermission(PERMISSIONS.SYSTEM_SETTINGS_VIEW)
  const isLowTime = remainingMs <= 60 * 1000

  if (isMapPage && isMapViewMode) {
    return null
  }

  return (
    <header className="fixed top-4 left-4 right-4 z-30 flex h-14 items-center justify-between rounded-2xl border border-slate-800/50 bg-slate-950/75 px-5 shadow-2xl shadow-black/30 backdrop-blur-md">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800/80 ring-1 ring-slate-700/50">
          <svg className="h-5 w-5 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
        </div>
        <span className="text-lg font-semibold tracking-tight text-white">Transit GIS</span>
        {isMapPage && <MapHeaderTools />}
      </div>

      {isMapPage && (
        <div className="absolute left-1/2 top-1/2 z-10 flex w-[min(38rem,58vw)] -translate-x-1/2 -translate-y-1/2 items-center gap-2">
          <div className="min-w-0 flex-1">
            <PoiSearchBar />
          </div>
          <button
            type="button"
            onClick={toggleOsrmRoutesVisibility}
            title={isOsrmRoutesVisible ? 'OSRM rotalarını gizle' : 'OSRM rotalarını göster'}
            aria-label={isOsrmRoutesVisible ? 'OSRM rotalarını gizle' : 'OSRM rotalarını göster'}
            aria-pressed={isOsrmRoutesVisible}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-lg shadow-black/20 backdrop-blur-md transition-all ${
              isOsrmRoutesVisible
                ? 'border-violet-400/55 bg-violet-500/20 text-violet-200'
                : 'border-slate-600/50 bg-slate-900/80 text-slate-300 hover:border-violet-400/40 hover:bg-violet-500/10 hover:text-violet-200'
            }`}
          >
            <Route className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <button
            type="button"
            onClick={toggleTransportVisibility}
            title={isTransportVisible ? 'Durakları gizle' : 'Durakları göster'}
            aria-label={isTransportVisible ? 'Durakları gizle' : 'Durakları göster'}
            aria-pressed={isTransportVisible}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border shadow-lg shadow-black/20 backdrop-blur-md transition-all ${
              isTransportVisible
                ? 'border-amber-400/55 bg-amber-500/20 text-amber-200'
                : 'border-slate-600/50 bg-slate-900/80 text-slate-300 hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-amber-200'
            }`}
          >
            <Bus className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <button
            type="button"
            onClick={openLocationAnalysis}
            title="Konum Analizi"
            aria-label="Konum Analizi"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/35 bg-slate-900/80 text-cyan-300 shadow-lg shadow-black/20 backdrop-blur-md transition-all hover:border-cyan-400/55 hover:bg-cyan-500/15 hover:text-cyan-200"
          >
            <Crosshair className="h-4 w-4" strokeWidth={2.25} />
          </button>
          {isSuitabilityHeatmapActive && (
            <button
              type="button"
              onClick={clearSuitabilityHeatmap}
              title="Analizi Temizle"
              className="shrink-0 rounded-xl border border-red-500/45 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300 shadow-lg shadow-black/20 backdrop-blur-md transition-all hover:border-red-400/60 hover:bg-red-500/25 hover:text-red-200"
            >
              Analizi Temizle
            </button>
          )}
        </div>
      )}

      <div className="flex shrink-0 items-center justify-end gap-3">
        <div className={`rounded-xl border px-3 py-1.5 text-sm font-medium tabular-nums backdrop-blur-sm ${isLowTime ? 'border-red-500/40 bg-red-500/10 text-red-300' : 'border-slate-700/60 bg-slate-800/60 text-slate-300'}`}>
          Kalan Süre: {formatCountdown(remainingMs)}
        </div>

        {(canOpenAdmin || isAdminPage) && (
          <Link
            to={isAdminPage ? '/' : '/admin'}
            className="rounded-xl border border-indigo-400/40 bg-gradient-to-r from-blue-600/90 to-indigo-600/90 px-4 py-1.5 text-sm font-semibold text-white shadow-md backdrop-blur-sm transition-all hover:from-blue-500 hover:to-indigo-500"
          >
            {isAdminPage ? 'Harita' : 'Admin'}
          </Link>
        )}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((p) => !p)}
            className="flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-800/70 px-3 py-1.5 backdrop-blur-sm transition-colors hover:bg-slate-700/80"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-600">
              <svg className="h-4 w-4 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <span className="text-sm text-slate-300">{username}</span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-700/80 bg-slate-900/95 py-1 shadow-2xl backdrop-blur-md">
              {canOpenSettings && (
                <button type="button" onClick={() => { setMenuOpen(false); navigate('/settings') }} className="w-full px-4 py-2.5 text-left text-sm text-slate-300 hover:bg-slate-700">
                  Ayarlar
                </button>
              )}
              <button type="button" onClick={logout} className="w-full px-4 py-2.5 text-left text-sm font-medium text-red-400 hover:bg-red-500/10">
                Çıkış Yap
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
