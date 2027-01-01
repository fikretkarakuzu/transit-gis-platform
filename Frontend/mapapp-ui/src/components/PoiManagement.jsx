import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'

import ConfirmModal from './ConfirmModal'
import {
  createPoiCategory,
  deletePoiCategory,
  fetchPoiCategoryTree,
  fetchPois,
  updatePoiCategory,
} from '../utils/poiApi'
import { formatWorkingHoursSummary } from '../utils/workingHours'

function formatDate(value) {
  if (!value) return '—'
  try {
    return new Date(value).toLocaleString('tr-TR')
  } catch {
    return '—'
  }
}

function CategoryNode({
  node,
  depth,
  expandedIds,
  onToggleExpand,
  onAddChild,
  onEdit,
  onDelete,
}) {
  const hasChildren = node.children?.length > 0
  const isExpanded = expandedIds.has(node.id)

  return (
    <div>
      <div
        className="group flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5 backdrop-blur-sm transition-colors hover:bg-white/[0.06]"
        style={{ marginLeft: depth * 16 }}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggleExpand(node.id)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 ${
            hasChildren ? 'hover:bg-slate-700 hover:text-white' : 'opacity-30'
          }`}
          aria-label={isExpanded ? 'Daralt' : 'Genişlet'}
          disabled={!hasChildren}
        >
          {hasChildren ? (
            isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{node.name}</p>
          <p className="text-[11px] text-slate-500">#{node.id}{node.parentId ? ` · üst #${node.parentId}` : ' · ana kategori'}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={() => onAddChild(node)}
            className="rounded-lg p-1.5 text-emerald-400 hover:bg-emerald-500/15"
            title="Alt kategori ekle"
          >
            <FolderPlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onEdit(node)}
            className="rounded-lg p-1.5 text-blue-400 hover:bg-blue-500/15"
            title="Düzenle"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(node)}
            className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/15"
            title="Sil"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {hasChildren && isExpanded && (
        <div className="mt-1.5 space-y-1.5">
          {node.children.map((child) => (
            <CategoryNode
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onAddChild={onAddChild}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function CategoryFormModal({ isOpen, mode, initialName, parentLabel, onClose, onSubmit, isSaving }) {
  const [name, setName] = useState(initialName || '')

  useEffect(() => {
    if (isOpen) setName(initialName || '')
  }, [isOpen, initialName])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900/95 p-6 shadow-2xl">
        <h3 className="text-lg font-semibold text-white">
          {mode === 'edit' ? 'Kategori Düzenle' : parentLabel ? 'Alt Kategori Ekle' : 'Ana Kategori Ekle'}
        </h3>
        {parentLabel && mode !== 'edit' && (
          <p className="mt-1 text-sm text-slate-400">Üst: {parentLabel}</p>
        )}

        <label htmlFor="cat-name" className="mt-5 mb-1.5 block text-xs font-medium text-slate-300">
          Kategori adı
        </label>
        <input
          id="cat-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-11 w-full rounded-xl border border-slate-600 bg-slate-800 px-3 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          autoFocus
        />

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-xl border border-slate-600 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            İptal
          </button>
          <button
            type="button"
            disabled={isSaving || !name.trim()}
            onClick={() => onSubmit(name.trim())}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {isSaving ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Admin POI Yönetimi — kategori ağacı + POI listesi.
 */
export default function PoiManagement() {
  const [section, setSection] = useState('categories')
  const [tree, setTree] = useState([])
  const [pois, setPois] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedIds, setExpandedIds] = useState(() => new Set())
  const [formState, setFormState] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadCategories = useCallback(async () => {
    const data = await fetchPoiCategoryTree()
    const next = Array.isArray(data) ? data : []
    setTree(next)
    setExpandedIds((prev) => {
      if (prev.size > 0) return prev
      return new Set(next.map((n) => n.id))
    })
  }, [])

  const loadPois = useCallback(async () => {
    const data = await fetchPois(undefined, { allUsers: true })
    setPois(Array.isArray(data) ? data : [])
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      await Promise.all([loadCategories(), loadPois()])
    } catch (err) {
      toast.error(err.message || 'POI verileri yüklenemedi.')
    } finally {
      setLoading(false)
    }
  }, [loadCategories, loadPois])

  useEffect(() => {
    reload()
  }, [reload])

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleFormSubmit = async (name) => {
    if (!formState) return
    setIsSaving(true)
    try {
      if (formState.mode === 'edit') {
        await updatePoiCategory(formState.node.id, {
          name,
          parentId: formState.node.parentId ?? null,
        })
        toast.success('Kategori güncellendi.')
      } else {
        await createPoiCategory({
          name,
          parentId: formState.parentId ?? null,
        })
        toast.success('Kategori oluşturuldu.')
      }
      setFormState(null)
      await loadCategories()
    } catch (err) {
      toast.error(err.message || 'Kategori kaydedilemedi.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await deletePoiCategory(deleteTarget.id)
      toast.success('Kategori silindi.')
      setDeleteTarget(null)
      await loadCategories()
    } catch (err) {
      toast.error(err.message || 'Kategori silinemedi.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">POI Yönetimi</h1>
          <p className="mt-1 text-sm text-slate-400">
            Hiyerarşik kategoriler ve haritaya eklenen Point of Interest kayıtları
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-700/80 bg-slate-950/40 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setSection('categories')}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
              section === 'categories'
                ? 'bg-blue-600/25 text-blue-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Kategoriler
          </button>
          <button
            type="button"
            onClick={() => setSection('pois')}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
              section === 'pois'
                ? 'bg-blue-600/25 text-blue-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            POI Listesi
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-800/50 p-10 text-center text-sm text-slate-400 backdrop-blur-sm">
          Yükleniyor…
        </div>
      ) : section === 'categories' ? (
        <div className="rounded-2xl border border-slate-700/60 bg-gradient-to-br from-slate-800/80 to-slate-900/80 p-5 shadow-xl shadow-black/20 backdrop-blur-md">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Kategori Ağacı</h2>
              <p className="text-xs text-slate-500">Ana / alt kategori ekleyin, düzenleyin veya silin</p>
            </div>
            <button
              type="button"
              onClick={() => setFormState({ mode: 'create', parentId: null, parentLabel: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-900/30 hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" />
              Ana Kategori
            </button>
          </div>

          {tree.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Henüz kategori yok.</p>
          ) : (
            <div className="max-h-[calc(100vh-18rem)] space-y-1.5 overflow-y-auto pr-1">
              {tree.map((node) => (
                <CategoryNode
                  key={node.id}
                  node={node}
                  depth={0}
                  expandedIds={expandedIds}
                  onToggleExpand={toggleExpand}
                  onAddChild={(n) => setFormState({
                    mode: 'create',
                    parentId: n.id,
                    parentLabel: n.name,
                  })}
                  onEdit={(n) => setFormState({
                    mode: 'edit',
                    node: n,
                    parentLabel: null,
                  })}
                  onDelete={setDeleteTarget}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-gradient-to-br from-slate-800/80 to-slate-900/80 shadow-xl shadow-black/20 backdrop-blur-md">
          <div className="border-b border-slate-700/60 px-5 py-4">
            <h2 className="text-base font-semibold text-white">Kayıtlı POI&apos;ler</h2>
            <p className="text-xs text-slate-500">
              Toplam {pois.length} kayıt — ekleyen kullanıcı, kategori ve mesai bilgisi
            </p>
          </div>

          {pois.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">Henüz POI eklenmemiş.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-950/50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">POI</th>
                    <th className="px-5 py-3 font-medium">Kategori</th>
                    <th className="px-5 py-3 font-medium">Mesai</th>
                    <th className="px-5 py-3 font-medium">Ekleyen</th>
                    <th className="px-5 py-3 font-medium">Tarih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {pois.map((poi) => (
                    <tr key={poi.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/40 text-slate-200">
                            <MapPin className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="font-medium text-white">{poi.name}</p>
                            <p className="text-[11px] text-slate-500">#{poi.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-slate-300">
                        <p className="font-medium">{poi.categoryName || '—'}</p>
                        <p className="text-[11px] text-slate-500">{poi.categoryPath || ''}</p>
                      </td>
                      <td className="max-w-xs px-5 py-3 text-xs leading-relaxed text-slate-300">
                        {formatWorkingHoursSummary(poi.workingHours)}
                      </td>
                      <td className="px-5 py-3 text-slate-300">
                        <p>{poi.username || '—'}</p>
                        <p className="text-[11px] text-slate-500">uid {poi.userId}</p>
                      </td>
                      <td className="px-5 py-3 text-slate-400">{formatDate(poi.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <CategoryFormModal
        isOpen={Boolean(formState)}
        mode={formState?.mode}
        initialName={formState?.mode === 'edit' ? formState.node?.name : ''}
        parentLabel={formState?.parentLabel}
        onClose={() => setFormState(null)}
        onSubmit={handleFormSubmit}
        isSaving={isSaving}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Kategoriyi sil"
        message={
          deleteTarget
            ? `"${deleteTarget.name}" kategorisi silinecek. Alt kategorisi veya bağlı POI varsa işlem reddedilir.`
            : ''
        }
        danger
        isBusy={isDeleting}
      />
    </section>
  )
}
