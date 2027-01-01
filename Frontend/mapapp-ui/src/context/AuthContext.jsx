import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { fetchAdminGet, hasSystemAdminRole } from '../utils/adminApi'

const AuthContext = createContext(null)
const ROLE_NAMES_STORAGE_KEY = 'roleNames'
const PERMISSIONS_STORAGE_KEY = 'permissionSystemNames'

/**
 * Aktif kullanıcının rol ve yetki bilgisini yükler.
 * ProtectedRoute, Header ve harita çizim butonları bu context'i kullanır.
 */
export function AuthProvider({ children }) {
  const [roleNames, setRoleNames] = useState(() => {
    try {
      const cached = localStorage.getItem(ROLE_NAMES_STORAGE_KEY)
      return cached ? JSON.parse(cached) : []
    } catch {
      return []
    }
  })

  const [permissions, setPermissions] = useState(() => {
    try {
      const cached = localStorage.getItem(PERMISSIONS_STORAGE_KEY)
      return cached ? JSON.parse(cached) : []
    } catch {
      return []
    }
  })

  const [rolesLoading, setRolesLoading] = useState(true)

  /** Roller ve yetki sistem adlarını backend'den yeniler */
  const refreshUserRoles = useCallback(async () => {
    const userId = localStorage.getItem('userId')
    const token = localStorage.getItem('token')

    if (!userId || !token) {
      setRoleNames([])
      setPermissions([])
      localStorage.removeItem(ROLE_NAMES_STORAGE_KEY)
      localStorage.removeItem(PERMISSIONS_STORAGE_KEY)
      setRolesLoading(false)
      return
    }

    setRolesLoading(true)

    try {
      const [roleNamesResponse, permissionNames] = await Promise.all([
        fetchAdminGet(`/api/admin/users/${userId}/role-names`),
        fetchAdminGet(`/api/admin/users/${userId}/permission-system-names`),
      ])

      const names = Array.isArray(roleNamesResponse) ? roleNamesResponse : []
      const nextPermissions = Array.isArray(permissionNames) ? permissionNames : []

      setRoleNames(names)
      setPermissions(nextPermissions)
      localStorage.setItem(ROLE_NAMES_STORAGE_KEY, JSON.stringify(names))
      localStorage.setItem(PERMISSIONS_STORAGE_KEY, JSON.stringify(nextPermissions))

      console.log('Mevcut Frontend Rolleri: ', names)
      console.log('Mevcut Frontend Yetkileri: ', nextPermissions)
    } catch (error) {
      console.error('Kullanıcı yetki bilgileri yüklenemedi:', error)
      setRoleNames([])
      setPermissions([])
      localStorage.removeItem(ROLE_NAMES_STORAGE_KEY)
      localStorage.removeItem(PERMISSIONS_STORAGE_KEY)
    } finally {
      setRolesLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshUserRoles()
  }, [refreshUserRoles])

  const isSystemAdmin = useMemo(() => hasSystemAdminRole(roleNames), [roleNames])

  /** Belirtilen sistem yetkisine sahip mi kontrol eder */
  const hasPermission = useCallback(
    (systemName) => permissions.includes(systemName),
    [permissions],
  )

  /** Verilen yetkilerden en az birine sahip mi kontrol eder */
  const hasAnyPermission = useCallback(
    (...systemNames) => systemNames.some((name) => permissions.includes(name)),
    [permissions],
  )

  const value = useMemo(
    () => ({
      roleNames,
      permissions,
      rolesLoading,
      isSystemAdmin,
      hasPermission,
      hasAnyPermission,
      refreshUserRoles,
    }),
    [roleNames, permissions, rolesLoading, isSystemAdmin, hasPermission, hasAnyPermission, refreshUserRoles],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth yalnızca AuthProvider içinde kullanılabilir.')
  }
  return context
}
