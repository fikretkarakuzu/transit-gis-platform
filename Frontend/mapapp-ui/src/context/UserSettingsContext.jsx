import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import {

  fetchUserMe,

  updateDrawingPreferences,

} from '../utils/userSettingsApi'

import {

  DEFAULT_USER_PREFERENCES,

  normalizeUserPreferences,

} from '../utils/userPreferences'



const UserSettingsContext = createContext(null)



/**

 * Kullanıcı çizim tercihleri — harita ve Ayarlar sayfası ortak kaynağı.

 */

export function UserSettingsProvider({ children }) {

  const [preferences, setPreferences] = useState({ ...DEFAULT_USER_PREFERENCES })

  const [draftPreferences, setDraftPreferences] = useState({ ...DEFAULT_USER_PREFERENCES })

  const [isLoadingPreferences, setIsLoadingPreferences] = useState(false)



  const applyPreferences = useCallback((raw) => {

    const normalized = normalizeUserPreferences(raw)

    setPreferences(normalized)

    setDraftPreferences(normalized)

    return normalized

  }, [])



  /** Login yanıtındaki preferences veya GET /api/users/me ile yükler */

  const hydrateFromServer = useCallback(async (loginPreferences) => {

    if (loginPreferences) {

      applyPreferences(loginPreferences)

      return

    }



    const token = localStorage.getItem('token')

    const userId = localStorage.getItem('userId')

    if (!token || !userId) {

      applyPreferences(null)

      return

    }



    setIsLoadingPreferences(true)

    try {

      const profile = await fetchUserMe()

      applyPreferences(profile?.preferences ?? profile?.Preferences)

    } catch (error) {

      console.error('Kullanıcı çizim ayarları yüklenemedi:', error)

      applyPreferences(null)

    } finally {

      setIsLoadingPreferences(false)

    }

  }, [applyPreferences])



  const resetToDefaults = useCallback(() => {

    const defaults = { ...DEFAULT_USER_PREFERENCES }

    setPreferences(defaults)

    setDraftPreferences(defaults)

  }, [])



  useEffect(() => {

    hydrateFromServer()

  }, [hydrateFromServer])



  const resetDraftFromSaved = useCallback(() => {

    setDraftPreferences({ ...preferences })

  }, [preferences])



  const updateDraftPreference = useCallback((key, value) => {

    setDraftPreferences((prev) => ({ ...prev, [key]: value }))

  }, [])



  const commitDraftPreferences = useCallback(async () => {

    const response = await updateDrawingPreferences(draftPreferences)

    const next = normalizeUserPreferences(response?.preferences ?? draftPreferences)

    setPreferences(next)

    setDraftPreferences(next)

    return next

  }, [draftPreferences])



  const value = useMemo(

    () => ({

      preferences,

      draftPreferences,

      updateDraftPreference,

      resetDraftFromSaved,

      commitDraftPreferences,

      hydrateFromServer,

      resetToDefaults,

      isLoadingPreferences,

    }),

    [

      preferences,

      draftPreferences,

      updateDraftPreference,

      resetDraftFromSaved,

      commitDraftPreferences,

      hydrateFromServer,

      resetToDefaults,

      isLoadingPreferences,

    ],

  )



  return <UserSettingsContext.Provider value={value}>{children}</UserSettingsContext.Provider>

}



export function useUserSettings() {

  const context = useContext(UserSettingsContext)

  if (!context) {

    throw new Error('useUserSettings yalnızca UserSettingsProvider içinde kullanılabilir.')

  }

  return context

}


