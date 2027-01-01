import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useKeybinds } from '../context/KeybindContext'
import { useUserSettings } from '../context/UserSettingsContext'
import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import XYZ from 'ol/source/XYZ'
import VectorSource from 'ol/source/Vector'
import Feature from 'ol/Feature'
import { LineString, Polygon } from 'ol/geom'
import { fromLonLat } from 'ol/proj'
import { Style, Fill, Stroke } from 'ol/style'
import { defaults as defaultControls } from 'ol/control/defaults'
import 'ol/ol.css'

const LOGIN_URL = 'http://localhost:5276/api/Auth/login'
const REGISTER_URL = 'http://localhost:5276/api/Auth/register'

const TURKEY_CENTER = fromLonLat([35.0, 39.0])
const DEFAULT_ZOOM = 6

// Kara odaklı merkez havuzları (deniz ortasından kaçınmak için şehir/bölge merkezleri)
const LAND_ANCHORS = [
  { lon: 28.97, lat: 41.01 }, // İstanbul
  { lon: 32.85, lat: 39.93 }, // Ankara
  { lon: 27.14, lat: 38.42 }, // İzmir
  { lon: 37.38, lat: 37.16 }, // Gaziantep
  { lon: 41.27, lat: 37.91 }, // Diyarbakır
  { lon: 36.16, lat: 36.2 }, // Hatay
  { lon: 34.64, lat: 36.8 }, // Mersin
  { lon: 30.52, lat: 39.77 }, // Eskişehir
  { lon: 23.73, lat: 37.98 }, // Atina (Balkanlar)
  { lon: 21.17, lat: 42.7 }, // Üsküp
  { lon: 20.46, lat: 44.82 }, // Belgrad
  { lon: 12.5, lat: 41.9 }, // Roma
  { lon: 14.25, lat: 40.85 }, // Napoli
  { lon: 44.79, lat: 41.72 }, // Tiflis (Kafkaslar)
  { lon: 45.68, lat: 43.02 }, // Grozni bölgesi
  { lon: 35.21, lat: 31.77 }, // Kudüs
  { lon: 44.37, lat: 33.31 }, // Bağdat
  { lon: 36.29, lat: 33.51 }, // Şam
  { lon: 39.92, lat: 32.08 }, // Amman
]

const MAX_NETWORKS = 8
const SPAWN_INTERVAL_MS = 1500
const TICK_MS = 120
const SEGMENT_DRAW_MS = 520
const VERTEX_DWELL_MS = 160
const HOLD_MS_MIN = 1000
const HOLD_MS_MAX = 2000
const FADE_OUT_MS = 2200
// Zoom 6'da ~1 şehirden biraz daha geniş ağlar
const NETWORK_RADIUS_MIN = 0.70
const NETWORK_RADIUS_MAX = 1.5

const GLASS_CARD_STYLE = {
  background: 'rgba(15, 23, 42, 0.45)',
  backdropFilter: 'blur(16px)',
  border: '1px solid rgba(255, 255, 255, 0.15)',
  boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
}

function randomLandAnchor() {
  const base = LAND_ANCHORS[Math.floor(Math.random() * LAND_ANCHORS.length)]
  return {
    lon: base.lon + (Math.random() - 0.5) * 1.1,
    lat: base.lat + (Math.random() - 0.5) * 0.9,
  }
}

function buildMicroVertices(anchor, radiusDeg) {
  const vertexCount = 5 + Math.floor(Math.random() * 4) // 5-8 köşe
  const vertices = [fromLonLat([anchor.lon, anchor.lat])]
  let lon = anchor.lon
  let lat = anchor.lat

  for (let i = 1; i < vertexCount; i += 1) {
    const angle = Math.random() * Math.PI * 2
    const dist = radiusDeg * (0.45 + Math.random() * 0.55)
    lon += Math.cos(angle) * dist
    lat += Math.sin(angle) * dist * 0.9
    vertices.push(fromLonLat([lon, lat]))
  }

  return vertices
}

function getSegmentEndpoints(vertices, isPolygon, segmentIndex) {
  const nextIndex = isPolygon
    ? (segmentIndex + 1) % vertices.length
    : segmentIndex + 1
  return [vertices[segmentIndex], vertices[nextIndex]]
}

function getTotalSegments(vertices, isPolygon) {
  return isPolygon ? vertices.length : vertices.length - 1
}

function getWeaveLineCoords(vertices, isPolygon, completedSegments, segmentT) {
  if (vertices.length === 0) return []

  const coords = [vertices[0]]
  const totalSegments = getTotalSegments(vertices, isPolygon)

  for (let s = 0; s < completedSegments && s < totalSegments; s += 1) {
    const [, end] = getSegmentEndpoints(vertices, isPolygon, s)
    coords.push(end)
  }

  if (completedSegments < totalSegments) {
    const [start, end] = getSegmentEndpoints(vertices, isPolygon, completedSegments)
    coords.push([
      start[0] + (end[0] - start[0]) * segmentT,
      start[1] + (end[1] - start[1]) * segmentT,
    ])
  }

  return coords
}

function createAnimatedStyle(opacity, kind) {
  const stroke = `rgba(147, 197, 253, ${opacity})`
  const fill = `rgba(96, 165, 250, ${opacity * 0.22})`

  if (kind === 'polygon') {
    return new Style({
      fill: new Fill({ color: fill }),
      stroke: new Stroke({ color: stroke, width: 2.2, lineCap: 'round', lineJoin: 'round' }),
    })
  }

  return new Style({
    stroke: new Stroke({ color: stroke, width: 2.2, lineCap: 'round', lineJoin: 'round' }),
  })
}

function pickNetworkKind() {
  return Math.random() < 0.45 ? 'line' : 'polygon'
}

export default function Login() {
  const navigate = useNavigate()
  const { refreshUserRoles } = useAuth()
  const { hydrateFromServer: hydrateKeybindsFromServer } = useKeybinds()
  const { hydrateFromServer: hydratePreferencesFromServer } = useUserSettings()
  const mapRef = useRef(null)
  const [isRegister, setIsRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!mapRef.current) return

    const source = new VectorSource()
    const vectorLayer = new VectorLayer({
      source,
      style: (feature) => createAnimatedStyle(feature.get('opacity') ?? 0, feature.get('kind')),
    })

    const map = new OLMap({
      target: mapRef.current,
      controls: defaultControls({ zoom: false, rotate: false, attribution: false }),
      interactions: [],
      layers: [
        new TileLayer({
          source: new XYZ({
            url: 'https://{a-c}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}.png',
            attributions: '© OpenStreetMap © CARTO',
          }),
        }),
        vectorLayer,
      ],
      view: new View({
        center: TURKEY_CENTER,
        zoom: DEFAULT_ZOOM,
      }),
    })

    /**
     * @type {Array<{
     *   feature: import('ol/Feature').default,
     *   kind: string,
     *   isPolygon: boolean,
     *   vertices: number[][],
     *   phase: 'weave' | 'hold' | 'fade',
     *   completedSegments: number,
     *   segmentT: number,
     *   dwellUntil: number,
     *   holdUntil: number,
     *   fadeStart: number,
     * }>}
     */
    const activeNetworks = []

    const spawnNetwork = () => {
      if (activeNetworks.length >= MAX_NETWORKS) return

      const kind = pickNetworkKind()
      const isPolygon = kind === 'polygon'
      const anchor = randomLandAnchor()
      const radius = NETWORK_RADIUS_MIN + Math.random() * (NETWORK_RADIUS_MAX - NETWORK_RADIUS_MIN)
      const vertices = buildMicroVertices(anchor, radius)

      const feature = new Feature({
        geometry: new LineString([vertices[0]]),
      })
      feature.set('kind', isPolygon ? 'polygon' : 'line')
      feature.set('opacity', 0.15)
      source.addFeature(feature)

      activeNetworks.push({
        feature,
        kind: isPolygon ? 'polygon' : 'line',
        isPolygon,
        vertices,
        phase: 'weave',
        completedSegments: 0,
        segmentT: 0,
        dwellUntil: Date.now() + VERTEX_DWELL_MS,
        holdUntil: 0,
        fadeStart: 0,
      })
    }

    const updateNetworks = () => {
      const now = Date.now()

      for (let i = activeNetworks.length - 1; i >= 0; i -= 1) {
        const network = activeNetworks[i]

        if (network.phase === 'weave') {
          const totalSegments = getTotalSegments(network.vertices, network.isPolygon)
          const weaveProgress =
            (network.completedSegments + network.segmentT) / Math.max(totalSegments, 1)
          network.feature.set('opacity', 0.2 + weaveProgress * 0.65)

          if (now < network.dwellUntil) {
            const coords = getWeaveLineCoords(
              network.vertices,
              network.isPolygon,
              network.completedSegments,
              network.segmentT,
            )
            network.feature.getGeometry().setCoordinates(coords)
            continue
          }

          network.segmentT += TICK_MS / SEGMENT_DRAW_MS

          if (network.segmentT >= 1) {
            network.completedSegments += 1
            network.segmentT = 0
            network.dwellUntil = now + VERTEX_DWELL_MS
          }

          const coords = getWeaveLineCoords(
            network.vertices,
            network.isPolygon,
            network.completedSegments,
            Math.min(network.segmentT, 1),
          )
          network.feature.getGeometry().setCoordinates(coords)

          if (network.completedSegments >= totalSegments) {
            network.phase = 'hold'
            network.holdUntil = now + HOLD_MS_MIN + Math.random() * (HOLD_MS_MAX - HOLD_MS_MIN)
            network.feature.set('opacity', 0.88)

            if (network.isPolygon) {
              const ring = [...network.vertices, network.vertices[0]]
              network.feature.setGeometry(new Polygon([ring]))
            } else {
              network.feature.getGeometry().setCoordinates(network.vertices)
            }
          }
        } else if (network.phase === 'hold') {
          network.feature.set('opacity', 0.88)

          if (now >= network.holdUntil) {
            network.phase = 'fade'
            network.fadeStart = now
          }
        } else if (network.phase === 'fade') {
          const fadeAge = now - network.fadeStart
          const fadeT = Math.min(1, fadeAge / FADE_OUT_MS)
          const eased = 1 - fadeT * fadeT
          network.feature.set('opacity', 0.88 * eased)

          if (fadeT >= 1) {
            source.removeFeature(network.feature)
            activeNetworks.splice(i, 1)
          }
        }
      }

      source.changed()
    }

    const spawnTimer = setInterval(spawnNetwork, SPAWN_INTERVAL_MS)
    const tickTimer = setInterval(updateNetworks, TICK_MS)

    const initialSpawn = setTimeout(() => {
      spawnNetwork()
      setTimeout(spawnNetwork, 700)
      setTimeout(spawnNetwork, 1400)
    }, 400)

    return () => {
      clearTimeout(initialSpawn)
      clearInterval(spawnTimer)
      clearInterval(tickTimer)
      map.setTarget(null)
    }
  }, [])

  const toggleMode = () => {
    setIsRegister((prev) => !prev)
    setError('')
    setSuccess('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      if (isRegister) {
        const response = await fetch(REGISTER_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        })

        if (!response.ok) {
          const message = await response.text()
          throw new Error(message || 'Kayıt işlemi başarısız oldu.')
        }

        setSuccess('Kayıt başarılı, giriş yapabilirsiniz.')
        setPassword('')
        setIsRegister(false)
      } else {
        const response = await fetch(LOGIN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        })

        if (!response.ok) {
          const message = await response.text()
          throw new Error(message || 'Kullanıcı adı veya şifre hatalı.')
        }

        const data = await response.json()
        localStorage.setItem('token', data.token)
        localStorage.setItem('userId', data.userId)
        localStorage.setItem('username', data.username)
        await refreshUserRoles()
        await hydratePreferencesFromServer(data.preferences)
        await hydrateKeybindsFromServer()
        navigate('/')
      }
    } catch (err) {
      setError(err.message || 'İşlem başarısız. Lütfen tekrar deneyin.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <div
        ref={mapRef}
        className="absolute inset-0 z-0 h-screen w-screen"
        aria-hidden="true"
      />

      <div className="absolute inset-0 z-[1] bg-slate-900/20" aria-hidden="true" />

      <div className="relative z-10 flex h-screen w-screen items-center justify-center px-4">
        <div className="w-full max-w-md">
          <div className="rounded-2xl px-8 py-10 [&_*]:shadow-none" style={GLASS_CARD_STYLE}>
            <div className="text-center">
              <div className="mb-4 inline-flex items-center justify-center">
                <svg
                  className="h-10 w-10 text-blue-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                  />
                </svg>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white">Transit GIS</h1>
              <p className="mt-1 text-sm font-semibold text-white">
                {isRegister ? 'Kayıt Ol' : 'Giriş Yap'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5 border-0 outline-none">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg bg-red-500/20 px-1 py-2 text-red-100"
                >
                  <svg
                    className="mt-0.5 h-5 w-5 shrink-0"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="text-sm font-medium">{error}</span>
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-lg bg-emerald-500/20 px-1 py-2 text-emerald-100"
                >
                  <svg
                    className="mt-0.5 h-5 w-5 shrink-0"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="text-sm font-medium">{success}</span>
                </div>
              )}

              <div>
                <label htmlFor="username" className="mb-1.5 block text-sm font-semibold text-white">
                  Kullanıcı Adı
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="Kullanıcı adınızı girin"
                  className="w-full border-0 border-b border-white/35 bg-transparent px-0 py-2.5 font-medium text-white placeholder:font-normal placeholder:text-white/65 transition-colors focus:border-blue-400 focus:outline-none focus:ring-0"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-white">
                  Şifre
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  placeholder="Şifrenizi girin"
                  className="w-full border-0 border-b border-white/35 bg-transparent px-0 py-2.5 font-medium text-white placeholder:font-normal placeholder:text-white/65 transition-colors focus:border-blue-400 focus:outline-none focus:ring-0"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 w-full rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading
                  ? isRegister
                    ? 'Kayıt olunuyor...'
                    : 'Giriş yapılıyor...'
                  : isRegister
                    ? 'Kayıt Ol'
                    : 'Giriş Yap'}
              </button>

              <p className="text-center text-sm font-semibold text-white">
                {isRegister ? 'Zaten hesabın var mı?' : 'Hesabın yok mu?'}{' '}
                <button
                  type="button"
                  onClick={toggleMode}
                  className="font-semibold text-blue-300 transition-colors hover:text-blue-200 hover:underline"
                >
                  {isRegister ? 'Giriş Yap' : 'Kayıt Ol'}
                </button>
              </p>
            </form>

            <p className="mt-6 text-center text-xs font-semibold text-white/80">
              © {new Date().getFullYear()} Transit GIS Platform
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
