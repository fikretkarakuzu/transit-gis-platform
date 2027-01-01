import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAdminGet, fetchAdminPost } from '../utils/adminApi'
import { mergePermissionsWithMatrix } from '../utils/permissionCategories'
import CategorizedPermissionList from './CategorizedPermissionList'

/**
 * Seçili rollerden bir yetkiyi hangi rol adlarının sağladığını hesaplar.
 * Rol checkbox'ları değiştiğinde miras durumu anlık güncellenir.
 */
function getInheritedRoleNames(permissionId, selectedRoleIds, allRoles) {
  return allRoles
    .filter((role) => selectedRoleIds.includes(role.id) && role.permissionIds?.includes(permissionId))
    .map((role) => role.name)
}

/**
 * Kullanıcı yetki matrisi düzenleme modalı.
 * Sol: rol seçimi | Sağ: yetki matrisi (rol mirası disabled + badge)
 */
export default function PermissionMatrixModal({ user, isOpen, onClose, onSaved }) {
  const [allRoles, setAllRoles] = useState([])
  const [permissions, setPermissions] = useState([])
  const [selectedRoleIds, setSelectedRoleIds] = useState([])
  const [directPermissionIds, setDirectPermissionIds] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  /** Modal açıldığında roller, yetkiler ve kullanıcının mevcut matrisini yükle */
  useEffect(() => {
    if (!isOpen || !user) return undefined

    let cancelled = false

    const loadData = async () => {
      setIsLoading(true)
      setError('')

      try {
        const [roles, permissionCatalog, matrix] = await Promise.all([
          fetchAdminGet('/api/admin/roles'),
          fetchAdminGet('/api/admin/permissions'),
          fetchAdminGet(`/api/admin/users/${user.id}/permissions-matrix`),
        ])

        if (cancelled) return

        setAllRoles(roles)
        // Tam yetki kataloğu + kullanıcı matrisi birleştirilir — yeni bölge yetkileri de görünür
        setPermissions(mergePermissionsWithMatrix(permissionCatalog, matrix))

        // Mevcut roller: kullanıcının roleNames listesinden eşleştir
        const initialRoleIds = roles
          .filter((role) => user.roleNames?.includes(role.name))
          .map((role) => role.id)
        setSelectedRoleIds(initialRoleIds)

        // Doğrudan atanan özel yetkiler: erişimi var ama rolden miras değil
        const initialDirect = matrix
          .filter((row) => row.hasAccess && !row.isInheritedFromRole)
          .map((row) => row.permissionId)
        setDirectPermissionIds(initialDirect)
      } catch (err) {
        if (!cancelled) setError(err.message || 'Veriler yüklenemedi.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadData()
    return () => { cancelled = true }
  }, [isOpen, user])

  /** Her yetki satırı için görüntüleme durumunu hesapla */
  const permissionRows = useMemo(() => {
    return permissions.map((row) => {
      const inheritedNames = getInheritedRoleNames(row.permissionId, selectedRoleIds, allRoles)
      const isInherited = inheritedNames.length > 0
      const isDirect = directPermissionIds.includes(row.permissionId)

      return {
        ...row,
        isInherited,
        inheritedNames,
        isChecked: isInherited || isDirect,
        isDisabled: isInherited,
      }
    })
  }, [permissions, selectedRoleIds, directPermissionIds, allRoles])

  const handleRoleToggle = useCallback((roleId) => {
    // Super Admin (Id=1) için Sistem Yöneticisi rolü kaldırılamaz
    if (user?.id === 1 && roleId === 1) {
      return
    }

    setSelectedRoleIds((prev) => {
      const next = prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId]

      // Rol mirasına geçen yetkiler özel listeden çıkarılır (mentör kuralı)
      const roleById = Object.fromEntries(allRoles.map((r) => [r.id, r]))
      const inheritedNow = new Set()
      next.forEach((id) => {
        roleById[id]?.permissionIds?.forEach((pid) => inheritedNow.add(pid))
      })

      setDirectPermissionIds((direct) => direct.filter((pid) => !inheritedNow.has(pid)))
      return next
    })
  }, [allRoles, user?.id])

  const handlePermissionToggle = useCallback((permissionId, isDisabled) => {
    if (isDisabled) return

    setDirectPermissionIds((prev) =>
      prev.includes(permissionId)
        ? prev.filter((id) => id !== permissionId)
        : [...prev, permissionId],
    )
  }, [])

  const handleSave = async () => {
    if (!user) return

    setIsSaving(true)
    setError('')

    try {
      // Rol atamalarını kaydet
      await fetchAdminPost(`/api/admin/users/${user.id}/assign-roles`, {
        roleIds: selectedRoleIds,
      })

      // Yalnızca rolden miras alınmayan özel yetkileri kaydet
      const inheritedSet = new Set()
      selectedRoleIds.forEach((roleId) => {
        const role = allRoles.find((r) => r.id === roleId)
        role?.permissionIds?.forEach((pid) => inheritedSet.add(pid))
      })

      const customPermissionIds = directPermissionIds.filter((pid) => !inheritedSet.has(pid))

      await fetchAdminPost(`/api/admin/users/${user.id}/assign-permissions`, {
        permissionIds: customPermissionIds,
      })

      onSaved?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Kaydetme sırasında hata oluştu.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!isOpen || !user) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Bulanık arka plan */}
      <button
        type="button"
        aria-label="Modalı kapat"
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="permission-modal-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50"
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="permission-modal-title" className="text-lg font-semibold text-white">
              Yetkileri Düzenle
            </h2>
            <p className="mt-0.5 text-sm text-slate-400">
              <span className="font-medium text-slate-300">{user.username}</span> için rol ve özel yetki atamaları
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            ✕
          </button>
        </div>

        {error && (
          <div role="alert" className="mx-6 mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-1 items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />
              <p className="text-sm text-slate-400">Yetki matrisi yükleniyor…</p>
            </div>
          </div>
        ) : (
          <div className="grid flex-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
            {/* Sol: Rol seçimi */}
            <section className="rounded-xl border border-slate-800 bg-slate-800/50 p-4">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Rol Atamaları
              </h3>
              <div className="space-y-2">
                {allRoles.map((role) => {
                  const isSuperAdminUser = user?.id === 1
                  const isLockedSystemAdminRole = isSuperAdminUser && role.id === 1

                  return (
                  <label
                    key={role.id}
                    className={`flex items-start gap-3 rounded-lg border border-slate-700/80 bg-slate-900/60 px-3 py-2.5 transition-colors ${
                      isLockedSystemAdminRole ? 'cursor-not-allowed opacity-80' : 'cursor-pointer hover:border-slate-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedRoleIds.includes(role.id)}
                      disabled={isLockedSystemAdminRole}
                      onChange={() => handleRoleToggle(role.id)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 text-blue-500 focus:ring-blue-500/40 disabled:cursor-not-allowed"
                    />
                    <div>
                      <p className="text-sm font-medium text-slate-100">{role.name}</p>
                      {role.description && (
                        <p className="mt-0.5 text-xs text-slate-500">{role.description}</p>
                      )}
                    </div>
                  </label>
                  )
                })}
              </div>
            </section>

            {/* Sağ: Kategorize yetki matrisi */}
            <section className="rounded-xl border border-slate-800 bg-slate-800/50 p-4">
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Yetki Matrisi
              </h3>
              <p className="mb-4 text-xs text-slate-500">
                Yetkiler veritabanından dinamik yüklenir; rol mirası alınanlar kilitli görünür.
              </p>

              <CategorizedPermissionList
                permissions={permissionRows}
                getPermissionState={(row) => ({
                  checked: row.isChecked,
                  disabled: row.isDisabled,
                  badge: row.isInherited ? (
                    <span className="inline-flex max-w-full items-center gap-1 break-words rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                      Miras: {row.inheritedNames.join(', ')}
                    </span>
                  ) : null,
                })}
                onToggle={(permissionId, isDisabled) => handlePermissionToggle(permissionId, isDisabled)}
                emptyMessage="Yetki listesi boş. Migration sonrası sayfayı yenileyin."
              />
            </section>
          </div>
        )}

        {/* Alt aksiyonlar */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isLoading || isSaving}
            className="rounded-lg border border-blue-500/40 bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-md transition-all hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Kaydediliyor…' : 'Değişiklikleri Kaydet'}
          </button>
        </div>
      </div>
    </div>
  )
}
