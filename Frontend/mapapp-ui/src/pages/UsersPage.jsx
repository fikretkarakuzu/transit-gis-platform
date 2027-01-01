import { useCallback, useEffect, useState } from 'react'

import PermissionMatrixModal from '../components/PermissionMatrixModal'
import { useAuth } from '../context/AuthContext'
import { fetchAdminGet } from '../utils/adminApi'



/** Admin — kullanıcı listesi; GET /api/admin/users */

export default function UsersPage() {

  const { refreshUserRoles } = useAuth()
  const [users, setUsers] = useState([])

  const [isLoading, setIsLoading] = useState(true)

  const [error, setError] = useState('')

  const [selectedUser, setSelectedUser] = useState(null)

  const [isModalOpen, setIsModalOpen] = useState(false)



  const loadUsers = useCallback(async () => {

    setIsLoading(true)

    setError('')

    try {

      const data = await fetchAdminGet('/api/admin/users')

      setUsers(data)

    } catch (err) {

      setError(err.message || 'Kullanıcı listesi yüklenemedi.')

    } finally {

      setIsLoading(false)

    }

  }, [])



  useEffect(() => {

    loadUsers()

  }, [loadUsers])



  const openModal = (user) => {

    setSelectedUser(user)

    setIsModalOpen(true)

  }



  const closeModal = () => {

    setIsModalOpen(false)

    setSelectedUser(null)

  }



  const handleSaved = () => {

    loadUsers()

    if (selectedUser?.id === Number(localStorage.getItem('userId'))) {
      refreshUserRoles()
    }

  }



  return (

    <section>

      <div className="mb-6">

        <h1 className="text-xl font-semibold text-white">Kullanıcı Yönetimi</h1>

        <p className="mt-1 text-sm text-slate-400">Sistemdeki tüm kullanıcıları görüntüleyin ve yetkilerini yönetin.</p>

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

              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Kullanıcı Adı</th>

              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">E-posta</th>

              <th className="px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">Roller</th>

              <th className="px-5 py-3.5 text-right text-xs font-semibold uppercase tracking-wider text-slate-400">İşlemler</th>

            </tr>

          </thead>

          <tbody className="divide-y divide-slate-700/80">

            {isLoading && (

              <tr>

                <td colSpan={4} className="px-5 py-10 text-center text-slate-400">

                  <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />

                  Kullanıcılar yükleniyor…

                </td>

              </tr>

            )}

            {!isLoading && users.length === 0 && (

              <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-500">Kayıtlı kullanıcı bulunamadı.</td></tr>

            )}

            {!isLoading && users.map((user) => (

              <tr key={user.id} className="transition-colors hover:bg-slate-700/40">

                <td className="px-5 py-3.5 font-medium text-slate-100">{user.username}</td>

                <td className="px-5 py-3.5 text-slate-300">{user.email || '—'}</td>

                <td className="px-5 py-3.5">

                  <div className="flex flex-wrap gap-1.5">

                    {user.roleNames?.length > 0 ? user.roleNames.map((role) => (

                      <span key={`${user.id}-${role}`} className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300">

                        {role}

                      </span>

                    )) : <span className="text-xs text-slate-500">Rol atanmamış</span>}

                  </div>

                </td>

                <td className="px-5 py-3.5 text-right">

                  <button

                    type="button"

                    onClick={() => openModal(user)}

                    className="rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-300 transition-colors hover:bg-blue-600/30 hover:text-blue-200"

                  >

                    Yetkileri Düzenle

                  </button>

                </td>

              </tr>

            ))}

          </tbody>

        </table>

      </div>



      <PermissionMatrixModal

        user={selectedUser}

        isOpen={isModalOpen}

        onClose={closeModal}

        onSaved={handleSaved}

      />

    </section>

  )

}


