import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_KEYBINDS,
} from '../utils/keybindSettings'
import { fetchUserSettings, updateUserSettings } from '../utils/userSettingsApi'

const KeybindContext = createContext(null)

/**
 * Merkezi kısayol state'i — harita dinleyicisi ve Ayarlar sayfası aynı kaynağı kullanır.
 * keybinds: aktif (haritada kullanılan) atamalar
 * draftKeybinds: Ayarlar sayfasında düzenlenen taslak
 */
export function KeybindProvider({ children }) {
  const [keybinds, setKeybinds] = useState({ ...DEFAULT_KEYBINDS })
  const [draftKeybinds, setDraftKeybinds] = useState({ ...DEFAULT_KEYBINDS })
  const [isLoadingKeybinds, setIsLoadingKeybinds] = useState(false)

  /**
   * Buluttan (DB) ayarları çekip merkezi state'e basar.
   * Kullanıcı login olduğunda veya uygulama token ile açıldığında çağrılır.
   */
  const hydrateFromServer = useCallback(async () => {
    const token = localStorage.getItem('token')
    const userId = localStorage.getItem('userId')
    if (!token || !userId) {
      setKeybinds({ ...DEFAULT_KEYBINDS })
      setDraftKeybinds({ ...DEFAULT_KEYBINDS })
      return
    }

    setIsLoadingKeybinds(true)
    try {
      const payload = await fetchUserSettings()
      const merged = { ...DEFAULT_KEYBINDS, ...(payload?.keybinds ?? {}) }
      setKeybinds(merged)
      setDraftKeybinds(merged)
    } catch (error) {
      // Ağ hatasında kullanıcıyı bloklamamak için varsayılanlara düş.
      console.error('Kullanıcı keybind ayarları yüklenemedi:', error)
      setKeybinds({ ...DEFAULT_KEYBINDS })
      setDraftKeybinds({ ...DEFAULT_KEYBINDS })
    } finally {
      setIsLoadingKeybinds(false)
    }
  }, [])

  /**
   * Logout sonrası istemci state'ini temizler; bir sonraki kullanıcıya sızmayı engeller.
   */
  const resetToDefaults = useCallback(() => {
    setKeybinds({ ...DEFAULT_KEYBINDS })
    setDraftKeybinds({ ...DEFAULT_KEYBINDS })
  }, [])

  useEffect(() => {
    hydrateFromServer()
  }, [hydrateFromServer])

  const resetDraftToDefaults = useCallback(() => {
    setDraftKeybinds({ ...DEFAULT_KEYBINDS })
  }, [])

  const resetDraftFromSaved = useCallback(() => {
    setDraftKeybinds({ ...keybinds })
  }, [keybinds])

  /**
   * Taslağı onayla + backend'e kalıcı kaydet.
   * Başarılıysa harita dinleyicisi yeni keybinds state'ini anında kullanır.
   */
  const commitDraft = useCallback(async () => {
    await updateUserSettings(draftKeybinds)
    setKeybinds({ ...draftKeybinds })
  }, [draftKeybinds])

  const updateDraftBinding = useCallback((actionId, codeBinding) => {
    setDraftKeybinds((prev) => ({
      ...prev,
      [actionId]: codeBinding,
    }))
  }, [])

  const value = useMemo(
    () => ({
      keybinds,
      draftKeybinds,
      setDraftKeybinds,
      updateDraftBinding,
      resetDraftToDefaults,
      resetDraftFromSaved,
      commitDraft,
      hydrateFromServer,
      resetToDefaults,
      isLoadingKeybinds,
    }),
    [keybinds, draftKeybinds, updateDraftBinding, resetDraftToDefaults, resetDraftFromSaved, commitDraft, hydrateFromServer, resetToDefaults, isLoadingKeybinds],
  )

  return <KeybindContext.Provider value={value}>{children}</KeybindContext.Provider>
}

export function useKeybinds() {
  const context = useContext(KeybindContext)
  if (!context) {
    throw new Error('useKeybinds yalnızca KeybindProvider içinde kullanılabilir.')
  }
  return context
}
