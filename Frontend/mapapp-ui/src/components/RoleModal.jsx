import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAdminGet, fetchAdminPost, fetchAdminPut, SYSTEM_ADMIN_ROLE_ID } from '../utils/adminApi'
import CategorizedPermissionList from './CategorizedPermissionList'

/**
 * Rol oluşturma ve düzenleme modalı.
 * Create modunda boş form; Edit modunda rolün mevcut adı, açıklaması ve yetkileri doldurulur.
 * Sistem Yöneticisi (Id=1) için ad alanı ve mevcut yetki checkbox'ları kilitlenir.
 */
export default function RoleModal({ role, isOpen, onClose, onSaved }) {
  const isEditMode = Boolean(role?.id)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedPermissionIds, setSelectedPermissionIds] = useState([])
  /** Sistem Yöneticisi düzenlemesinde kaldırılamayan mevcut yetki kimlikleri */
  const [lockedPermissionIds, setLockedPermissionIds] = useState([])

  const [allPermissions, setAllPermissions] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const isSystemAdminRole = isEditMode && role.id === SYSTEM_ADMIN_ROLE_ID
  const isNameLocked = isSystemAdminRole

  /** Modal açıldığında yetki listesini yükle ve formu doldur */
  useEffect(() => {
    if (!isOpen) return undefined

    let cancelled = false

    const loadPermissions = async () => {
      setIsLoading(true)
      setError('')

      try {
        const permissions = await fetchAdminGet('/api/admin/permissions')
        if (cancelled) return

        setAllPermissions(permissions)

        if (role) {
          setName(role.name ?? '')
          setDescription(role.description ?? '')
          const permissionIds = role.permissionIds ?? []
          setSelectedPermissionIds(permissionIds)
          setLockedPermissionIds(role.id === SYSTEM_ADMIN_ROLE_ID ? [...permissionIds] : [])
        } else {
          setName('')
          setDescription('')
          setSelectedPermissionIds([])
          setLockedPermissionIds([])
        }
      } catch (err) {
        if (!cancelled) setError(err.message || 'Yetki listesi yüklenemedi.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadPermissions()
    return () => { cancelled = true }
  }, [isOpen, role])

  const handlePermissionToggle = useCallback((permissionId) => {
    // Sistem Yöneticisi rolünden mevcut yetki kaldırılamaz
    if (lockedPermissionIds.includes(permissionId)) return

    setSelectedPermissionIds((prev) =>
      prev.includes(permissionId)
        ? prev.filter((id) => id !== permissionId)
        : [...prev, permissionId],
    )
  }, [lockedPermissionIds])

  const modalTitle = useMemo(
    () => (isEditMode ? 'Rolü Düzenle' : 'Yeni Rol Ekle'),
    [isEditMode],
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('Rol adı zorunludur.')
      return
    }

    setIsSaving(true)
    setError('')

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      permissionIds: selectedPermissionIds,
    }

    try {
      if (isEditMode) {
        await fetchAdminPut(`/api/admin/roles/${role.id}`, payload)
      } else {
        await fetchAdminPost('/api/admin/roles', payload)
      }

      onSaved?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Kaydetme sırasında hata oluştu.')
    } finally {
      setIsSaving(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Modalı kapat"
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-modal-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/50"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 id="role-modal-title" className="text-lg font-semibold text-white">
              {modalTitle}
            </h2>
            {isEditMode && (
              <p className="mt-0.5 text-sm text-slate-400">
                <span className="font-medium text-slate-300">{role.name}</span> rolünü düzenliyorsunuz
              </p>
            )}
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

        {isSystemAdminRole && (
          <div className="mx-6 mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            Sistem Yöneticisi rolünün adı değiştirilemez ve mevcut yetkiler kaldırılamaz.
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div>
              <label htmlFor="role-name" className="mb-1.5 block text-sm font-medium text-slate-300">
                Rol Adı
              </label>
              <input
                id="role-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isNameLocked || isLoading}
                placeholder="Örn. Harita Editörü"
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="role-description" className="mb-1.5 block text-sm font-medium text-slate-300">
                Açıklama
              </label>
              <textarea
                id="role-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isLoading}
                rows={3}
                placeholder="Rolün kapsamını kısaca açıklayın…"
                className="w-full resize-none rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/40 disabled:opacity-60"
              />
            </div>

            <section className="rounded-xl border border-slate-800 bg-slate-800/50 p-4">
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Yetkiler
              </h3>
              <p className="mb-4 text-xs text-slate-500">
                Tüm yetkiler veritabanından dinamik yüklenir; bölgesel yetkiler ayrı kategoride listelenir.
              </p>

              {isLoading ? (
                <div className="flex items-center gap-2 py-4 text-sm text-slate-400">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-500" />
                  Yetkiler yükleniyor…
                </div>
              ) : (
                <CategorizedPermissionList
                  permissions={allPermissions}
                  accentClass="text-emerald-500 focus:ring-emerald-500/40"
                  getPermissionState={(permission) => {
                    const permissionId = permission.id
                    const isLocked = lockedPermissionIds.includes(permissionId)
                    return {
                      checked: selectedPermissionIds.includes(permissionId),
                      disabled: isLocked,
                      badge: isLocked ? (
                        <span className="shrink-0 rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-300">
                          Sistem rolü
                        </span>
                      ) : null,
                    }
                  }}
                  onToggle={handlePermissionToggle}
                  emptyMessage="Henüz tanımlı yetki bulunamadı. Migration uygulandığından emin olun."
                />
              )}
            </section>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="rounded-lg border border-emerald-500/40 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? 'Kaydediliyor…' : isEditMode ? 'Güncelle' : 'Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
