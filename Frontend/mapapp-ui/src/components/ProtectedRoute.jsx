import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { canAccessAdminPanel } from '../utils/permissions'

/**
 * Admin paneli rotalarını korur — admin.dashboard.view veya admin.users.view gerekir.
 * Yetkisiz kullanıcılar ana harita sayfasına (/) yönlendirilir.
 */
export default function ProtectedRoute({ children }) {
  const { hasPermission, rolesLoading } = useAuth()

  if (rolesLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-blue-500" />
          <p className="text-sm text-slate-400">Yetki kontrolü yapılıyor…</p>
        </div>
      </div>
    )
  }

  if (!canAccessAdminPanel(hasPermission)) {
    return <Navigate to="/" replace />
  }

  return children
}
