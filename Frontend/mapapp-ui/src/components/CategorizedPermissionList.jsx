import { groupPermissionsByCategory } from '../utils/permissionCategories'

/**
 * Tek bir yetki satırı — checkbox + açıklama + opsiyonel rozet (miras vb.)
 */
function PermissionCheckboxRow({
  permissionId,
  name,
  description,
  systemName,
  checked,
  disabled,
  onToggle,
  badge,
  accentClass = 'text-blue-500',
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
        disabled
          ? 'cursor-not-allowed border-slate-700/50 bg-slate-900/30 opacity-90'
          : 'cursor-pointer border-slate-700/80 bg-slate-900/60 hover:border-slate-600'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={() => onToggle(permissionId, disabled)}
        className={`mt-1 h-4 w-4 shrink-0 rounded border-slate-600 bg-slate-800 focus:ring-2 focus:ring-offset-0 focus:ring-offset-slate-900 ${accentClass} focus:ring-current disabled:cursor-not-allowed disabled:opacity-60`}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* Başlık ve rozet aynı satırda; sığmazsa alt satıra kayar (taşma önlenir) */}
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-slate-100">{name}</p>
          {badge}
        </div>
        {description && (
          <p className="text-xs leading-snug text-slate-500">{description}</p>
        )}
        <p className="break-all font-mono text-xs text-slate-600">{systemName}</p>
      </div>
    </label>
  )
}

/**
 * Kategorize edilmiş yetki checkbox listesi.
 * Rol modalı ve kullanıcı yetki matrisi modalında ortak kullanılır.
 */
export default function CategorizedPermissionList({
  permissions = [],
  getPermissionState,
  onToggle,
  accentClass = 'text-blue-500',
  emptyMessage = 'Gösterilecek yetki bulunamadı.',
}) {
  const { groups, uncategorized } = groupPermissionsByCategory(permissions)

  if (groups.length === 0 && uncategorized.length === 0) {
    return <p className="py-4 text-sm text-slate-500">{emptyMessage}</p>
  }

  const renderPermission = (permission) => {
    const permissionId = permission.id ?? permission.permissionId
    const {
      checked = false,
      disabled = false,
      badge = null,
    } = getPermissionState(permission)

    return (
      <PermissionCheckboxRow
        key={permissionId}
        permissionId={permissionId}
        name={permission.name ?? permission.permissionName}
        description={permission.description}
        systemName={permission.systemName}
        checked={checked}
        disabled={disabled}
        onToggle={onToggle}
        badge={badge}
        accentClass={accentClass}
      />
    )
  }

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.id}>
          <h3 className="mt-2 border-b border-slate-700 pb-2 text-base font-bold text-slate-100">
            {group.title}
          </h3>
          {group.description && (
            <p className="mt-1 text-xs text-slate-500">{group.description}</p>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {group.permissions.map(renderPermission)}
          </div>
        </section>
      ))}

      {uncategorized.length > 0 && (
        <section>
          <h3 className="mt-2 border-b border-slate-700 pb-2 text-base font-bold text-slate-100">
            Diğer Yetkiler
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {uncategorized.map(renderPermission)}
          </div>
        </section>
      )}
    </div>
  )
}
