import { WEEK_DAYS, createDefaultWeekSchedule } from '../utils/workingHours'

/**
 * 7 günlük mesai editörü — Kapalı + açılış/kapanış time inputları.
 */
export default function WorkingHoursEditor({
  value,
  onChange,
  disabled = false,
  error = '',
}) {
  const week = value && typeof value === 'object' ? value : createDefaultWeekSchedule()

  const updateDay = (day, patch) => {
    const current = week[day] ?? { isClosed: false, open: '', close: '' }
    let next = { ...current, ...patch }

    if (patch.isClosed === true) {
      next = { isClosed: true, open: '', close: '' }
    } else if (patch.isClosed === false && current.isClosed) {
      next = { isClosed: false, open: '09:00', close: '18:00' }
    }

    onChange?.({ ...week, [day]: next })
  }

  return (
    <div className="space-y-2">
      <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-700/80 bg-slate-800/40 p-2.5 pr-2">
        {WEEK_DAYS.map((day) => {
          const row = week[day] ?? { isClosed: false, open: '', close: '' }
          const closed = Boolean(row.isClosed)

          return (
            <div
              key={day}
              className="grid grid-cols-[5.5rem_auto_1fr_1fr] items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-900/60 px-2.5 py-2"
            >
              <span className="truncate text-xs font-medium text-slate-300">{day}</span>

              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  checked={closed}
                  onChange={(e) => updateDay(day, { isClosed: e.target.checked })}
                  disabled={disabled}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-cyan-500 focus:ring-cyan-500/40"
                />
                Kapalı
              </label>

              <input
                type="time"
                value={closed ? '' : (row.open || '')}
                onChange={(e) => updateDay(day, { open: e.target.value })}
                disabled={disabled || closed}
                className="form-control h-8 w-full rounded-md border border-slate-600 bg-slate-800 px-1.5 text-xs text-white outline-none focus:border-cyan-500/60 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={`${day} açılış`}
              />
              <input
                type="time"
                value={closed ? '' : (row.close || '')}
                onChange={(e) => updateDay(day, { close: e.target.value })}
                disabled={disabled || closed}
                className="form-control h-8 w-full rounded-md border border-slate-600 bg-slate-800 px-1.5 text-xs text-white outline-none focus:border-cyan-500/60 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label={`${day} kapanış`}
              />
            </div>
          )
        })}
      </div>
      {error ? (
        <p className="text-[11px] text-red-400">{error}</p>
      ) : (
        <p className="text-[11px] text-slate-500">
          Kapalı günlerde saatler temizlenir. Açık günlerde HH:mm kullanın.
        </p>
      )}
    </div>
  )
}
