import { Crosshair, Lock, LockOpen, Radio, Square } from 'lucide-react'

/**
 * Simülasyon / takip yüzen kontrol paneli.
 * mode: 'broadcast' (Admin) | 'watch' (User)
 */
export default function SimulationControlPanel({
  mode = 'broadcast',
  progressPercent = 0,
  isCameraLocked = true,
  onToggleCameraLock,
  onStop,
}) {
  const percent = Math.max(0, Math.min(100, Math.round(progressPercent)))
  const isWatch = mode === 'watch'

  return (
    <div className="pointer-events-none absolute bottom-6 right-6 z-[60] w-[min(100%-1.5rem,17.5rem)]">
      <div className="pointer-events-auto rounded-2xl border border-slate-700/90 bg-slate-950/95 p-4 shadow-2xl shadow-black/50 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/80">
              {isWatch ? 'Canlı Takip' : 'Canlı Simülasyon'}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-white">
              Durum: %{percent}
            </p>
          </div>
          <div className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
        </div>

        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-[width] duration-150"
            style={{ width: `${percent}%` }}
          />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onToggleCameraLock}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800"
          >
            {isCameraLocked ? (
              <>
                <LockOpen className="h-4 w-4 text-sky-300" />
                Kamera Kilidini Aç
              </>
            ) : (
              <>
                <Crosshair className="h-4 w-4 text-amber-300" />
                Araca Odaklan
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStop}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-400/50 bg-red-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
          >
            {isWatch ? (
              <>
                <Radio className="h-4 w-4" />
                Takibi Bırak
              </>
            ) : (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                Simülasyonu Bitir
              </>
            )}
          </button>
        </div>

        {isCameraLocked && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="h-3 w-3" />
            Kamera aracı takip ediyor
          </p>
        )}
      </div>
    </div>
  )
}
