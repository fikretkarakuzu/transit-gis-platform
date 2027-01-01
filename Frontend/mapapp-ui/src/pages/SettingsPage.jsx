import { useCallback, useEffect, useState } from 'react'

import { useNavigate } from 'react-router-dom'

import { useKeybinds } from '../context/KeybindContext'

import { useUserSettings } from '../context/UserSettingsContext'

import { useAuth } from '../context/AuthContext'

import { PERMISSIONS } from '../utils/permissions'

import { updateUserCredentials } from '../utils/userSettingsApi'

import {

  DEFAULT_KEYBINDS,

  KEYBIND_LABELS,

  formatCodeFromEvent,

  formatKeybindDisplay,

} from '../utils/keybindSettings'



/** CS2 tarzı yatay sekmeler */

const SETTINGS_TABS = [

  { id: 'user', label: 'Hesap Ayarları' },

  { id: 'keybinds', label: 'Kısayol Ayarları' },

  { id: 'ui', label: 'Arayüz Ayarları' },

  { id: 'drawing', label: 'Çizim Ayarları' },

]



function ToggleRow({ id, label, description, checked, onChange }) {

  return (

    <label

      htmlFor={id}

      className="flex cursor-pointer items-start justify-between gap-6 border-b border-slate-800/80 py-4 last:border-b-0"

    >

      <div>

        <span className="block text-sm font-medium text-slate-200">{label}</span>

        {description && (

          <span className="mt-1 block text-xs text-slate-500">{description}</span>

        )}

      </div>

      <input

        id={id}

        type="checkbox"

        checked={checked}

        onChange={(event) => onChange(event.target.checked)}

        className="mt-1 h-5 w-5 shrink-0 rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500/40"

      />

    </label>

  )

}



/**

 * Tek bir kısayol satırı

 */

function KeybindRow({ actionId, label, value, isListening, onStartListen }) {

  return (

    <div className="flex items-center justify-between gap-6 border-b border-slate-800/80 py-3 last:border-b-0">

      <span className="text-sm font-medium text-slate-200">{label}</span>

      <button

        type="button"

        onClick={() => onStartListen(actionId)}

        className={`min-w-[9rem] rounded-lg border px-4 py-2 text-center text-sm font-mono transition-all ${

          isListening

            ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200 ring-2 ring-indigo-400/40'

            : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-500 hover:bg-slate-800'

        }`}

      >

        {isListening ? 'Bir tuşa basın…' : value}

      </button>

    </div>

  )

}



/**

 * Tam ekran ayarlar sayfası — minimalist düzen, üst bar yok.

 * ESC veya sağ üst X ile haritaya dönülür.

 */

export default function SettingsPage() {

  const navigate = useNavigate()

  const { hasPermission, rolesLoading } = useAuth()

  const canOpenSettings = hasPermission(PERMISSIONS.SYSTEM_SETTINGS_VIEW)

  const [activeTab, setActiveTab] = useState('user')



  const {

    draftKeybinds,

    updateDraftBinding,

    resetDraftToDefaults,

    resetDraftFromSaved,

    commitDraft,

  } = useKeybinds()



  const {

    draftPreferences,

    updateDraftPreference,

    resetDraftFromSaved: resetDrawingDraftFromSaved,

    commitDraftPreferences,

  } = useUserSettings()



  const [newUsername, setNewUsername] = useState(() => localStorage.getItem('username') || '')

  const [newPassword, setNewPassword] = useState('')

  const [isUpdatingCredentials, setIsUpdatingCredentials] = useState(false)



  const [listeningAction, setListeningAction] = useState(null)

  const [isListeningHeatmapShortcut, setIsListeningHeatmapShortcut] = useState(false)

  const [saveNotice, setSaveNotice] = useState('')



  useEffect(() => {

    if (!rolesLoading && !canOpenSettings) {

      navigate('/', { replace: true })

    }

  }, [rolesLoading, canOpenSettings, navigate])



  useEffect(() => {

    resetDraftFromSaved()

    resetDrawingDraftFromSaved()

  }, [resetDraftFromSaved, resetDrawingDraftFromSaved])



  const goBack = useCallback(() => {

    navigate('/')

  }, [navigate])



  useEffect(() => {

    const handleKeyDown = (event) => {

      if (event.key !== 'Escape') return



      if (listeningAction || isListeningHeatmapShortcut) {

        setListeningAction(null)

        setIsListeningHeatmapShortcut(false)

        return

      }



      goBack()

    }



    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)

  }, [goBack, listeningAction, isListeningHeatmapShortcut])



  useEffect(() => {

    if (!listeningAction) return undefined



    const handleCapture = (event) => {

      if (event.key === 'Escape') return



      event.preventDefault()

      event.stopPropagation()



      const codeBinding = formatCodeFromEvent(event)

      if (!codeBinding) return



      updateDraftBinding(listeningAction, codeBinding)

      setListeningAction(null)

    }



    window.addEventListener('keydown', handleCapture, true)

    return () => window.removeEventListener('keydown', handleCapture, true)

  }, [listeningAction, updateDraftBinding])



  useEffect(() => {

    if (!isListeningHeatmapShortcut) return undefined



    const handleCapture = (event) => {

      if (event.key === 'Escape') return



      event.preventDefault()

      event.stopPropagation()



      const key = event.key?.length === 1 ? event.key.toLowerCase() : ''

      if (!key || !/^[a-z0-9]$/.test(key)) return



      updateDraftPreference('heatmapShortcut', key)

      setIsListeningHeatmapShortcut(false)

    }



    window.addEventListener('keydown', handleCapture, true)

    return () => window.removeEventListener('keydown', handleCapture, true)

  }, [isListeningHeatmapShortcut, updateDraftPreference])



  const handleResetKeybinds = () => {

    resetDraftToDefaults()

    setSaveNotice('Kısayollar varsayılana sıfırlandı (henüz kaydedilmedi).')

  }



  const handleSaveKeybinds = () => {
    Promise.all([commitDraft(), commitDraftPreferences()])
      .then(() => {
        setSaveNotice('Kısayol ayarları kaydedildi.')
      })
      .catch((error) => {
        console.error('Kısayol ayarları kaydedilemedi:', error)
        setSaveNotice('Kısayol ayarları kaydedilemedi. Lütfen tekrar deneyin.')
      })
  }



  const handleSaveDrawingSettings = () => {

    commitDraftPreferences()

      .then(() => {

        setSaveNotice('Çizim ayarları kaydedildi.')

      })

      .catch((error) => {

        console.error('Çizim ayarları kaydedilemedi:', error)

        setSaveNotice('Çizim ayarları kaydedilemedi. Lütfen tekrar deneyin.')

      })

  }



  const handleUpdateCredentials = async () => {

    const trimmedUsername = newUsername.trim()

    const hasUsername = trimmedUsername.length > 0

      && trimmedUsername !== (localStorage.getItem('username') || '')

    const hasPassword = newPassword.length > 0



    if (!hasUsername && !hasPassword) {

      setSaveNotice('Yeni kullanıcı adı veya parola girin.')

      return

    }



    setIsUpdatingCredentials(true)

    setSaveNotice('')



    try {

      const result = await updateUserCredentials({

        username: hasUsername ? trimmedUsername : undefined,

        password: hasPassword ? newPassword : undefined,

      })



      if (result?.username) {

        localStorage.setItem('username', result.username)

        setNewUsername(result.username)

      }



      setNewPassword('')

      setSaveNotice('Bilgileriniz güncellendi.')

    } catch (error) {

      console.error('Kimlik bilgileri güncellenemedi:', error)

      setSaveNotice(error.message || 'Bilgiler güncellenemedi. Lütfen tekrar deneyin.')

    } finally {

      setIsUpdatingCredentials(false)

    }

  }



  if (rolesLoading || !canOpenSettings) {

    return (

      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">

        Yükleniyor…

      </div>

    )

  }



  return (

    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-white">

      <button

        type="button"

        onClick={goBack}

        aria-label="Ayarları kapat"

        className="absolute right-6 top-6 z-20 rounded-md p-2 text-slate-500 transition-colors hover:text-white"

      >

        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">

          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />

        </svg>

      </button>



      <nav

        className="flex shrink-0 justify-center gap-1 border-b border-slate-800/80 px-6 pt-14 pb-1"

        aria-label="Ayar sekmeleri"

      >

        {SETTINGS_TABS.map((tab) => {

          const isActive = activeTab === tab.id

          return (

            <button

              key={tab.id}

              type="button"

              onClick={() => setActiveTab(tab.id)}

              className={`relative px-5 py-2.5 text-sm font-medium transition-colors ${

                isActive

                  ? 'text-indigo-400'

                  : 'text-slate-500 hover:text-slate-300'

              }`}

            >

              {tab.label}

              {isActive && (

                <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.6)]" />

              )}

            </button>

          )

        })}

      </nav>



      <main className="flex flex-1 flex-col overflow-y-auto px-6 pb-6 pt-5">

        {activeTab === 'user' && (

          <div className="mx-auto flex w-full max-w-lg flex-col gap-6">

            <div className="group relative mx-auto">

              <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-slate-700 bg-slate-800 text-3xl text-slate-500">

                {newUsername?.charAt(0)?.toUpperCase() || '?'}

              </div>

            </div>



            <div>

              <label htmlFor="settings-username" className="mb-1.5 block text-sm font-medium text-slate-400">

                Yeni Kullanıcı Adı

              </label>

              <input

                id="settings-username"

                type="text"

                value={newUsername}

                onChange={(e) => setNewUsername(e.target.value)}

                autoComplete="username"

                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"

              />

            </div>



            <div>

              <label htmlFor="settings-password" className="mb-1.5 block text-sm font-medium text-slate-400">

                Yeni Parola

              </label>

              <input

                id="settings-password"

                type="password"

                value={newPassword}

                onChange={(e) => setNewPassword(e.target.value)}

                autoComplete="new-password"

                placeholder="Değiştirmek istemiyorsanız boş bırakın"

                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/40"

              />

            </div>



            <button

              type="button"

              onClick={handleUpdateCredentials}

              disabled={isUpdatingCredentials}

              className="rounded-lg border border-indigo-500/40 bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/30 transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"

            >

              {isUpdatingCredentials ? 'Güncelleniyor…' : 'Bilgilerimi Güncelle'}

            </button>



            {saveNotice && activeTab === 'user' && (

              <p

                className={`text-center text-sm ${

                  saveNotice.includes('kaydedilemedi') || saveNotice.includes('güncellenemedi') || saveNotice.includes('girin')

                    ? 'text-rose-400'

                    : 'text-emerald-400'

                }`}

              >

                {saveNotice}

              </p>

            )}

          </div>

        )}



        {activeTab === 'keybinds' && (

          <div className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col">

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 px-8 py-5 shadow-2xl shadow-black/30 backdrop-blur-sm">

              {Object.entries(KEYBIND_LABELS).map(([actionId, label]) => (

                <KeybindRow

                  key={actionId}

                  actionId={actionId}

                  label={label}

                  value={formatKeybindDisplay(draftKeybinds[actionId] ?? DEFAULT_KEYBINDS[actionId])}

                  isListening={listeningAction === actionId}

                  onStartListen={setListeningAction}

                />

              ))}

              <div className="flex items-center justify-between gap-6 border-t border-slate-800/80 py-4">
                <div>
                  <span className="block text-sm font-medium text-slate-200">Isı Haritası Kısayolu</span>
                  <span className="mt-1 block text-xs text-slate-500">Haritada ısı haritasını aç/kapa</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsListeningHeatmapShortcut(true)}
                  className={`min-w-[9rem] rounded-lg border px-4 py-2 text-center text-sm font-mono uppercase transition-all ${
                    isListeningHeatmapShortcut
                      ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200 ring-2 ring-indigo-400/40'
                      : 'border-slate-600 bg-slate-900 text-slate-300 hover:border-slate-500 hover:bg-slate-800'
                  }`}
                >
                  {isListeningHeatmapShortcut ? 'Bir tuşa basın…' : draftPreferences.heatmapShortcut}
                </button>
              </div>
            </div>



            {saveNotice && activeTab === 'keybinds' && (

              <p

                className={`mt-3 text-center text-sm ${

                  saveNotice.includes('kaydedilemedi') ? 'text-rose-400' : 'text-emerald-400'

                }`}

              >

                {saveNotice}

              </p>

            )}



            <div className="mt-auto flex justify-end gap-3 pt-6">

              <button

                type="button"

                onClick={handleResetKeybinds}

                className="rounded-lg border border-slate-600 bg-slate-800 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-700"

              >

                Varsayılana Sıfırla

              </button>

              <button

                type="button"

                onClick={handleSaveKeybinds}

                className="rounded-lg border border-indigo-500/40 bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/30 transition-colors hover:bg-indigo-500"

              >

                Kaydet

              </button>

            </div>

          </div>

        )}



        {activeTab === 'ui' && (

          <div className="mx-auto max-w-lg text-center">

            <p className="text-sm text-slate-500">

              Tema, dil ve panel görünürlüğü seçenekleri yakında eklenecek.

            </p>

          </div>

        )}



        {activeTab === 'drawing' && (

          <div className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col">

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 px-8 py-5 shadow-2xl shadow-black/30 backdrop-blur-sm">

              <div className="border-b border-slate-800/80 py-4">

                <label htmlFor="default-draw-color" className="mb-2 block text-sm font-medium text-slate-200">

                  Varsayılan Renk

                </label>

                <div className="flex items-center gap-4">

                  <input

                    id="default-draw-color"

                    type="color"

                    value={draftPreferences.defaultDrawColor}

                    onChange={(event) => updateDraftPreference('defaultDrawColor', event.target.value)}

                    className="h-10 w-14 cursor-pointer rounded border border-slate-600 bg-slate-900"

                  />

                  <span className="font-mono text-sm text-slate-400">{draftPreferences.defaultDrawColor}</span>

                </div>

              </div>



              <ToggleRow

                id="continuous-drawing"

                label="Seri Çizim"

                description="Çizim bittikten sonra aracı kapatma"

                checked={draftPreferences.isContinuousDrawing}

                onChange={(value) => updateDraftPreference('isContinuousDrawing', value)}

              />



              <ToggleRow

                id="crosshair-cursor"

                label="İmleç Stili"

                description="Çizim sırasında imleci (+) yap"

                checked={draftPreferences.useCrosshairCursor}

                onChange={(value) => updateDraftPreference('useCrosshairCursor', value)}

              />



              <ToggleRow

                id="clustering-enabled"

                label="Nokta Kümeleme"

                description="Yakın noktaları küme olarak göster"

                checked={draftPreferences.isClusteringEnabled}

                onChange={(value) => updateDraftPreference('isClusteringEnabled', value)}

              />



              <ToggleRow

                id="show-measurements"

                label="Çizimde Ölçüm Göster"

                description="Çizim sırasında uzunluk ve alan tooltip'i"

                checked={draftPreferences.showMeasurements}

                onChange={(value) => updateDraftPreference('showMeasurements', value)}

              />

            </div>



            {saveNotice && activeTab === 'drawing' && (

              <p

                className={`mt-3 text-center text-sm ${

                  saveNotice.includes('kaydedilemedi') ? 'text-rose-400' : 'text-emerald-400'

                }`}

              >

                {saveNotice}

              </p>

            )}



            <div className="mt-auto flex justify-end pt-6">

              <button

                type="button"

                onClick={handleSaveDrawingSettings}

                className="rounded-lg border border-indigo-500/40 bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/30 transition-colors hover:bg-indigo-500"

              >

                Kaydet

              </button>

            </div>

          </div>

        )}

      </main>

    </div>

  )

}


