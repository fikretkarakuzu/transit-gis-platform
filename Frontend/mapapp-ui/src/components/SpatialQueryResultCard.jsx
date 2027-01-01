/** Arşiv panelindeki tombul kart ile aynı görsel dil — mekânsal sorgu sonuçları için */

function GeometryIcon({ geometryType, className = 'h-10 w-10' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-900/80 text-slate-300 ${className}`}
      aria-hidden="true"
    >
      {geometryType === 'Point' && (
        <span className="h-2.5 w-2.5 rounded-full bg-current" />
      )}
      {(geometryType === 'LineString' || geometryType === 'Line') && (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
          <line x1="5" y1="19" x2="19" y2="5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}
      {geometryType === 'Polygon' && (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3L20 9V17L12 21L4 17V9L12 3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            fill="rgba(148,163,184,0.15)"
          />
        </svg>
      )}
    </div>
  )
}

export default function SpatialQueryResultCard({ item }) {
  const swatchColor = item.color || '#3388ff'

  return (
    <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-800 p-4 shadow-md">
      <GeometryIcon geometryType={item.geometryType} />

      <div className="mx-3 flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <span
            className="truncate text-sm font-semibold text-slate-100"
            title={item.name}
          >
            {item.name || '-'}
          </span>
          <span
            className="h-4 w-4 shrink-0 rounded shadow-sm ring-1 ring-slate-600/50"
            style={{ backgroundColor: swatchColor }}
            title="Çizim rengi"
          />
        </div>
        {item.id != null && (
          <span className="mt-0.5 block text-xs text-gray-400">
            ID: {item.id}
          </span>
        )}
      </div>
    </div>
  )
}
