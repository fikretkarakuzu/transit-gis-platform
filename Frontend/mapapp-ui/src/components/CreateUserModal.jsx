import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { fetchAdminGet, fetchAdminPost } from '../utils/adminApi'

const DEFAULT_ROLE_ID = 2

/**
 * Yeni kullanıcı oluşturma modalı.
 * POST /api/admin/users ile kayıt oluşturur ve başarıda tabloyu yeniler.
 */
export default function CreateUserModal({ isOpen, onClose, onCreated }) {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [roleId, setRoleId] = useState(String(DEFAULT_ROLE_ID))
  const [roles, setRoles] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  // Modal açıldığında rol listesini yükle
  useEffect(() => {
    if (!isOpen) return

    setError('')
    setUsername('')
    setEmail('')
    setPassword('')
    setRoleId(String(DEFAULT_ROLE_ID))

    fetchAdminGet('/api/admin/roles')
      .then((data) => setRoles(data))
      .catch(() => setRoles([]))
  }, [isOpen])

  if (!isOpen) return null

  const handleSubmit = async (event) => {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    try {
      await fetchAdminPost('/api/admin/users', {
        username: username.trim(),
        email: email.trim(),
        password,
        roleId: Number(roleId),
      })
      onCreated?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Kullanıcı oluşturulamadı.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Modal başlık çubuğu */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 id="create-user-title" className="text-lg font-semibold text-white">
            Yeni Kullanıcı Ekle
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="create-username" className="mb-1.5 block text-sm font-medium text-slate-300">
              Kullanıcı Adı
            </label>
            <input
              id="create-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              placeholder="ör. ahmet.yilmaz"
            />
          </div>

          <div>
            <label htmlFor="create-email" className="mb-1.5 block text-sm font-medium text-slate-300">
              E-posta
            </label>
            <input
              id="create-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              placeholder="ornek@example.com"
            />
          </div>

          <div>
            <label htmlFor="create-password" className="mb-1.5 block text-sm font-medium text-slate-300">
              Şifre
            </label>
            <input
              id="create-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              placeholder="En az 6 karakter"
            />
          </div>

          <div>
            <label htmlFor="create-role" className="mb-1.5 block text-sm font-medium text-slate-300">
              Rol
            </label>
            <select
              id="create-role"
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
