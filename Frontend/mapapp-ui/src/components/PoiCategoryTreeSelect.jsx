/**
 * Kademeli POI kategori seçici — ağaç yapısını girintili option listesi olarak sunar.
 */
export default function PoiCategoryTreeSelect({
  categories = [],
  value,
  onChange,
  disabled = false,
  id = 'poi-category',
  className = '',
}) {
  const options = []

  const walk = (nodes, depth = 0) => {
    for (const node of nodes) {
      const indent = depth > 0 ? `${'—'.repeat(depth)} ` : ''
      options.push({
        id: node.id,
        label: `${indent}${node.name}`,
        disabled: node.isActive === false,
      })
      if (node.children?.length) {
        walk(node.children, depth + 1)
      }
    }
  }

  walk(categories)

  return (
    <select
      id={id}
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => {
        const raw = e.target.value
        onChange(raw === '' ? null : Number(raw))
      }}
      className={
        className
        || 'h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50'
      }
    >
      <option value="">Kategori seçin…</option>
      {options.map((opt) => (
        <option key={opt.id} value={opt.id} disabled={opt.disabled}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}
