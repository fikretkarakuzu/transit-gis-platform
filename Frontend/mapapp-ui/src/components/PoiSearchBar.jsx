import { useCallback, useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePoiMapBridge } from '../context/PoiMapBridgeContext'
import { PERMISSIONS } from '../utils/permissions'
import { searchPois } from '../utils/poiApi'

const DEBOUNCE_MS = 320

/**
 * Üst bar ortasında glassmorphic POI arama kutusu.
 * Sonuç kartına tıklanınca haritada zoom + bilgi popup'ı açılır.
 */
export default function PoiSearchBar() {
  const { hasPermission, rolesLoading } = useAuth()
  const { focusOnPoiSearchResult } = usePoiMapBridge()
  const containerRef = useRef(null)
  const debounceRef = useRef(null)
  const requestIdRef = useRef(0)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  const canSearch = hasPermission(PERMISSIONS.POI_VIEW) || hasPermission(PERMISSIONS.POI_CREATE)

  const runSearch = useCallback(async (rawQuery) => {
    const trimmed = String(rawQuery ?? '').trim()
    if (trimmed.length < 2) {
      setResults([])
      setError('')
      setIsLoading(false)
      return
    }

    const requestId = ++requestIdRef.current
    setIsLoading(true)
    setError('')

    try {
      const data = await searchPois(trimmed)
      if (requestId !== requestIdRef.current) return
      setResults(Array.isArray(data) ? data : [])
      setIsOpen(true)
    } catch (err) {
      if (requestId !== requestIdRef.current) return
      setResults([])
      setError(err.message || 'Arama başarısız oldu.')
      setIsOpen(true)
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!canSearch) return undefined

    if (debounceRef.current) clearTimeout(debounceRef.current)

    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setResults([])
      setError('')
      setIsLoading(false)
      return undefined
    }

    debounceRef.current = setTimeout(() => {
      runSearch(trimmed)
    }, DEBOUNCE_MS)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query, canSearch, runSearch])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  if (rolesLoading || !canSearch) return null

  const handleSelect = async (item) => {
    setIsOpen(false)
    setQuery(item.name ?? item.Name ?? '')
    try {
      await focusOnPoiSearchResult(item)
    } catch (err) {
      console.error('POI odaklı navigasyon başarısız:', err)
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (debounceRef.current) clearTimeout(debounceRef.current)
    runSearch(query)
    setIsOpen(true)
  }

  const clearQuery = () => {
    setQuery('')
    setResults([])
    setError('')
    setIsOpen(false)
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <form onSubmit={handleSubmit} className="relative">
        <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-1.5 shadow-lg shadow-black/20 backdrop-blur-md ring-1 ring-white/5">
          <Search className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIsOpen(true)
            }}
            onFocus={() => {
              if (results.length > 0 || error) setIsOpen(true)
            }}
            placeholder="POI ara (ad veya kategori)..."
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 outline-none"
            autoComplete="off"
            aria-label="POI ara"
          />
          {query && (
            <button
              type="button"
              onClick={clearQuery}
              className="rounded-md p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Aramayı temizle"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={isLoading || query.trim().length < 2}
            className="rounded-xl bg-indigo-500/80 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            {isLoading ? '...' : 'Ara'}
          </button>
        </div>
      </form>

      {isOpen && (results.length > 0 || error || isLoading) && (
        <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-50 max-h-72 overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/90 p-2 shadow-2xl shadow-black/40 backdrop-blur-xl">
          {error && (
            <p className="px-3 py-2 text-sm text-red-300">{error}</p>
          )}
          {!error && isLoading && results.length === 0 && (
            <p className="px-3 py-2 text-sm text-slate-400">Aranıyor...</p>
          )}
          {!error && !isLoading && results.length === 0 && query.trim().length >= 2 && (
            <p className="px-3 py-2 text-sm text-slate-400">Sonuç bulunamadı.</p>
          )}
          <ul className="space-y-1.5">
            {results.map((item) => {
              const id = item.id ?? item.Id
              const name = item.name ?? item.Name ?? '—'
              const category = item.categoryName ?? item.CategoryName ?? ''
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item)}
                    className="flex w-full items-start gap-3 rounded-xl border border-transparent bg-white/5 px-3 py-2.5 text-left transition hover:border-indigo-400/30 hover:bg-indigo-500/15"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/25 text-sm text-indigo-200">
                      📍
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{name}</span>
                      <span className="block truncate text-xs text-slate-400">
                        {category || 'Kategori yok'}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
