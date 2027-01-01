import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react'

import CreateUserModal from './CreateUserModal'
import PermissionMatrixModal from './PermissionMatrixModal'
import ConfirmModal from './ConfirmModal'
import {
  fetchAdminDelete,
  fetchAdminGet,
  fetchAdminPut,
} from '../utils/adminApi'

const PAGE_SIZE = 10
const SUPER_ADMIN_USER_ID = 1

/** Aktif/Pasif durumu için şık, küçük toggle switch */
function StatusToggle({ isActive, disabled, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isActive}
      disabled={disabled}
      onClick={onToggle}
      title={disabled ? 'Super Admin durumu değiştirilemez' : isActive ? 'Aktif — pasife almak için tıklayın' : 'Pasif — aktife almak için tıklayın'}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-50 ${
        isActive ? 'bg-emerald-500' : 'bg-slate-600'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          isActive ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}

export default function UserManagement() {
  const [pageData, setPageData] = useState(null)
  const [page, setPage] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState(null)
  const [isPermissionModalOpen, setIsPermissionModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadUsers = useCallback(async () => {
    setIsLoading(true)
    try {
      const data = await fetchAdminGet(`/api/admin/users?page=${page}&pageSize=${PAGE_SIZE}`)
      setPageData(data)
    } catch (err) {
      toast.error(err.message || 'Kullanıcı listesi yüklenemedi.')
      setPageData(null)
    } finally {
      setIsLoading(false)
    }
  }, [page])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  const handleToggleStatus = async (user) => {
    if (user.id === SUPER_ADMIN_USER_ID) return

    try {
      await fetchAdminPut(`/api/admin/users/${user.id}/toggle-status`)
      toast.success(`"${user.username}" ${user.isActive ? 'pasife alındı' : 'aktifleştirildi'}.`)
      await loadUsers()
    } catch (err) {
      toast.error(err.message || 'Durum güncellenemedi.')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await fetchAdminDelete(`/api/admin/users/${deleteTarget.id}`)
      toast.success(`"${deleteTarget.username}" silindi.`)
      setDeleteTarget(null)
      if (pageData?.items?.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        await loadUsers()
      }
    } catch (err) {
      toast.error(err.message || 'Kullanıcı silinemedi.')
    } finally {
      setIsDeleting(false)
    }
  }

  const users = pageData?.items ?? []
  const totalPages = pageData?.totalPages ?? 0
  const totalCount = pageData?.totalCount ?? 0

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Kullanıcı Yönetimi</h1>
          <p className="mt-1 text-sm text-slate-400">
            Sistem kullanıcılarını listeleyin, durumlarını yönetin ve yeni hesaplar oluşturun.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-500"
        >
          <Plus className="h-4 w-4" />
          Yeni Kullanıcı Ekle
        </button>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-800 shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-700 bg-slate-900/60">
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">ID</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Kullanıcı Adı</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">E-posta</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Roller</th>
              <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">Durum</th>
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">İşlemler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/80">
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />
                  Kullanıcılar yükleniyor…
                </td>
              </tr>
            )}

            {!isLoading && users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                  Kayıtlı kullanıcı bulunamadı.
                </td>
              </tr>
            )}

            {!isLoading && users.map((user) => {
              const isProtected = user.id === SUPER_ADMIN_USER_ID

              return (
                <tr key={user.id} className="transition-colors hover:bg-slate-700/30">
                  <td className="px-4 py-3 font-mono text-xs text-slate-400">#{user.id}</td>
                  <td className="px-4 py-3 font-medium text-slate-100">{user.username}</td>
                  <td className="px-4 py-3 text-slate-300">{user.email || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {user.roleNames?.length > 0 ? (
                        user.roleNames.map((role) => (
                          <span
                            key={`${user.id}-${role}`}
                            className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-xs font-medium text-indigo-300"
                          >
                            {role}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-500">Rol yok</span>
                      )}
                    </div>
                  </td>

                  {/* Durum — küçük toggle switch + etiket */}
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-center gap-1">
                      <StatusToggle
                        isActive={user.isActive}
                        disabled={isProtected}
                        onToggle={() => handleToggleStatus(user)}
                      />
                      <span className={`text-[11px] font-medium ${user.isActive ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {user.isActive ? 'Aktif' : 'Pasif'}
                      </span>
                    </div>
                  </td>

                  {/* İşlemler — belirgin primary buton + küçük sil ikonu */}
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUser(user)
                          setIsPermissionModalOpen(true)
                        }}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-500"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Yetkileri Yönet
                      </button>
                      <button
                        type="button"
                        title={isProtected ? 'Super Admin silinemez' : 'Kullanıcıyı sil'}
                        disabled={isProtected}
                        onClick={() => setDeleteTarget(user)}
                        className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-700 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {!isLoading && totalPages > 0 && (
          <div className="flex items-center justify-between border-t border-slate-700 px-4 py-3">
            <p className="text-xs text-slate-500">
              Toplam {totalCount} kullanıcı · Sayfa {page} / {totalPages}
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-slate-700 disabled:opacity-40"
                aria-label="Önceki sayfa"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-slate-700 disabled:opacity-40"
                aria-label="Sonraki sayfa"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <CreateUserModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={async () => {
          toast.success('Kullanıcı oluşturuldu.')
          await loadUsers()
        }}
      />

      <PermissionMatrixModal
        user={selectedUser}
        isOpen={isPermissionModalOpen}
        onClose={() => {
          setIsPermissionModalOpen(false)
          setSelectedUser(null)
        }}
        onSaved={() => {
          toast.success('Yetkiler güncellendi.')
          loadUsers()
        }}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        danger
        title="Kullanıcıyı Sil"
        message={deleteTarget ? `"${deleteTarget.username}" kullanıcısını silmek istediğinize emin misiniz?` : ''}
        confirmLabel="Evet, Sil"
        isBusy={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </section>
  )
}
