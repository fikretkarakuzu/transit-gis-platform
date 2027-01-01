import { useCallback, useEffect, useState } from 'react'
import RoleModal from '../components/RoleModal'
import { fetchAdminDelete, fetchAdminGet, PROTECTED_ROLE_IDS } from '../utils/adminApi'

/** Admin — rol listesi ve CRUD; GET/POST/PUT/DELETE /api/admin/roles */
export default function RolesPage() {
  const [roles, setRoles] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedRole, setSelectedRole] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const loadRoles = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const data = await fetchAdminGet('/api/admin/roles')
      setRoles(data)
    } catch (err) {
      setError(err.message || 'Rol listesi yüklenemedi.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRoles()
  }, [loadRoles])

  const openCreateModal = () => {
    setSelectedRole(null)
    setIsModalOpen(true)
  }

  const openEditModal = (role) => {
    setSelectedRole(role)
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    setSelectedRole(null)
  }

  const handleSaved = () => {
    loadRoles()
  }

  /** Silme öncesi onay; sistem rolleri (Id 1 ve 2) için buton zaten devre dışı */
  const handleDelete = async (role) => {
    if (PROTECTED_ROLE_IDS.includes(role.id)) return

    const confirmed = window.confirm(
      `"${role.name}" rolünü silmek istediğinize emin misiniz?\n\nBu role atanmış kullanıcılar bu rolden çıkarılır.`,
    )
    if (!confirmed) return

    setError('')
    try {
      await fetchAdminDelete(`/api/admin/roles/${role.id}`)
      await loadRoles()
    } catch (err) {
      setError(err.message || 'Rol silinemedi.')
    }
  }

  const isProtectedRole = (roleId) => PROTECTED_ROLE_IDS.includes(roleId)

  return (
    <section>
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Roller ve Yetkiler</h1>
          <p className="mt-1 text-sm text-slate-400">Rol tanımlarını görüntüleyin ve yetki atamalarını yönetin.</p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-emerald-500"
        >
          + Yeni Rol Ekle
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-800 shadow-xl">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700 bg-slate-900/60">
              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Rol Adı</th>
              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Açıklama</th>
              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Yetki Sayısı</th>
              <th className="px-5 py-3.5 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">İşlemler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/80">
            {isLoading && (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-slate-400">
                  <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-500" />
                  Roller yükleniyor…
                </td>
              </tr>
            )}
            {!isLoading && roles.length === 0 && (
              <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-500">Kayıtlı rol bulunamadı.</td></tr>
            )}
            {!isLoading && roles.map((role) => {
              const protectedRole = isProtectedRole(role.id)

              return (
                <tr key={role.id} className="transition-colors hover:bg-slate-700/40">
                  <td className="px-5 py-3.5 font-medium text-slate-100">
                    {role.name}
                    {protectedRole && (
                      <span className="ml-2 rounded-full border border-slate-600 bg-slate-700/50 px-2 py-0.5 text-xs text-slate-400">
                        Sistem
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-slate-300">{role.description || '—'}</td>
                  <td className="px-5 py-3.5 text-slate-400">{role.permissionIds?.length ?? 0}</td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(role)}
                        className="rounded-lg border border-slate-600 bg-slate-700/50 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        Düzenle
                      </button>
                      {protectedRole ? (
                        <span
                          title="Sistem rolleri silinemez"
                          className="cursor-not-allowed rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-1.5 text-xs text-slate-600"
                        >
                          Sil
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDelete(role)}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/20"
                        >
                          Sil
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <RoleModal
        role={selectedRole}
        isOpen={isModalOpen}
        onClose={closeModal}
        onSaved={handleSaved}
      />
    </section>
  )
}
