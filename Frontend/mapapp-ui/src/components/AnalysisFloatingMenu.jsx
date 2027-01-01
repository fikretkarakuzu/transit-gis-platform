import { useState } from 'react'

const ACTIVE_TOOL_CLASSES =
  'scale-110 ring-2 ring-indigo-500 ring-offset-2 ring-offset-slate-950 bg-indigo-600 font-bold'

/**
 * Sol üst köşede havada duran analiz menüsü.
 * Ana radar butonu tıklanınca sağa doğru iki alt eylem açılır:
 * analiz poligonu çiz ve geçici analizleri temizle.
 */
export default function AnalysisFloatingMenu({
  isOpen: controlledOpen,
  onOpenChange,
  onDrawAnalysis,
  onClearAnalyses,
  disabled = false,
  isDrawAnalysisActive = false,
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : internalOpen

  const setIsOpen = (next) => {
    const value = typeof next === 'function' ? next(isOpen) : next
    if (isControlled) {
      onOpenChange?.(value)
    } else {
      setInternalOpen(value)
    }
  }

  const toggleMenu = () => {
    if (disabled) return
    setIsOpen((prev) => !prev)
  }

  const handleDrawAnalysis = () => {
    onDrawAnalysis?.()
    setIsOpen(false)
  }

  const handleClearAnalyses = () => {
    onClearAnalyses?.()
    setIsOpen(false)
  }

  return (
    <div className="pointer-events-none absolute left-4 top-24 z-50">
      <div className="pointer-events-auto flex items-center gap-3">
        <button
          type="button"
          onClick={toggleMenu}
          disabled={disabled}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Analiz menüsünü kapat' : 'Analiz menüsünü aç'}
          className={`flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-white shadow-xl shadow-indigo-900/40 transition-all duration-300 hover:bg-indigo-500 hover:shadow-indigo-800/50 disabled:cursor-not-allowed disabled:opacity-50 ${
            isOpen ? 'rotate-90 ring-2 ring-indigo-400/50 ring-offset-2 ring-offset-slate-950' : ''
          }`}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 3a9 9 0 019 9M12 3a9 9 0 00-9 9M12 3v3M12 21v-3M3 12h3M21 12h-3"
            />
          </svg>
        </button>

        <div
          className={`flex items-center gap-2 transition-all duration-300 ease-out ${
            isOpen && !disabled
              ? 'translate-x-0 opacity-100'
              : 'pointer-events-none -translate-x-2 opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={handleDrawAnalysis}
            title="Analiz poligonu çiz"
            aria-label="Analiz poligonu çiz"
            className={`group relative flex h-10 w-10 items-center justify-center rounded-full text-white shadow-lg transition-all duration-200 ease-out hover:bg-slate-700 ${
              isDrawAnalysisActive
                ? ACTIVE_TOOL_CLASSES
                : 'bg-slate-800'
            }`}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3L19 9V17L12 21L5 17V9L12 3Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="4 3"
                strokeLinejoin="round"
                fill="rgba(255,255,255,0.1)"
              />
            </svg>
            <span className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-950/95 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100">
              Analiz Poligonu Çiz
            </span>
          </button>

          <button
            type="button"
            onClick={handleClearAnalyses}
            title="Analizleri temizle"
            aria-label="Analizleri temizle"
            className="group relative flex h-10 w-10 items-center justify-center rounded-full bg-rose-600/20 text-rose-400 shadow-lg transition-colors hover:bg-rose-600 hover:text-white"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
            <span className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-950/95 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100">
              Analizleri Temizle
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
