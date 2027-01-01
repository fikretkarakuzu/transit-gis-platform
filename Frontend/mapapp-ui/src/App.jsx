import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './context/AuthContext'
import { KeybindProvider } from './context/KeybindContext'
import { UserSettingsProvider } from './context/UserSettingsContext'
import RequireAuth from './components/RequireAuth'
import ProtectedRoute from './components/ProtectedRoute'
import MapPageLayout from './components/Layout'
import AdminLayout from './layouts/AdminLayout'
import Login from './pages/Login'
import SettingsPage from './pages/SettingsPage'
import { getOrCreateSessionId } from './utils/session'

function App() {
  useEffect(() => {
    getOrCreateSessionId()
  }, [])

  return (
    <AuthProvider>
      <UserSettingsProvider>
      <KeybindProvider>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: {
            background: '#1e293b',
            color: '#e2e8f0',
            border: '1px solid #334155',
            fontSize: '14px',
          },
          success: { iconTheme: { primary: '#10b981', secondary: '#0f172a' } },
          error: { iconTheme: { primary: '#ef4444', secondary: '#0f172a' } },
        }}
      />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            path="/"
            element={(
              <RequireAuth>
                <MapPageLayout />
              </RequireAuth>
            )}
          />

          <Route
            path="/admin"
            element={(
              <RequireAuth>
                <ProtectedRoute>
                  <AdminLayout />
                </ProtectedRoute>
              </RequireAuth>
            )}
          />

          {/* Tam ekran ayarlar — üst bar yok */}
          <Route
            path="/settings"
            element={(
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            )}
          />

          <Route path="/map" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
      </KeybindProvider>
      </UserSettingsProvider>
    </AuthProvider>
  )
}

export default App
