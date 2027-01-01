import { useCallback, useEffect, useMemo, useState } from 'react'

import {

  Activity,

  BarChart3,

  Check,

  ChevronDown,

  Download,

  Hexagon,

  Layers,

  MapPin,

  Minus,

  PieChart as PieChartIcon,

  Shield,

  Users,

  X,

} from 'lucide-react'

import {

  Bar,

  BarChart,

  Cell,

  Pie,

  PieChart,

  ResponsiveContainer,

  Tooltip,

  XAxis,

  YAxis,

} from 'recharts'

import { fetchAdminGet } from '../utils/adminApi'
import { downloadDrawingAsGeoJson } from '../utils/geoJsonExport'



const CHART_COLORS = {

  Nokta: '#3b82f6',

  Çizgi: '#10b981',

  Poligon: '#f59e0b',

  POI: '#f43f5e',

}



function StatCard({ icon: Icon, label, value, accent }) {

  return (

    <div className="rounded-xl border border-slate-800 bg-slate-800/80 p-5 shadow-sm transition-shadow hover:shadow-md">

      <div className="flex items-start justify-between">

        <div>

          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>

          <p className="mt-2 text-3xl font-bold text-white">{value ?? '—'}</p>

        </div>

        <div className={`rounded-lg p-2.5 ${accent}`}>

          <Icon className="h-5 w-5" aria-hidden />

        </div>

      </div>

    </div>

  )

}



function normalizeDrawing(entry) {

  return {

    id: entry.id ?? entry.Id,

    geometryType: entry.geometryType ?? entry.GeometryType ?? '—',

    ownerName: entry.ownerName ?? entry.OwnerName ?? '—',

    createdAt: entry.createdAt ?? entry.CreatedAt,

    isDeleted: Boolean(entry.isDeleted ?? entry.IsDeleted),

    geometryName: entry.geometryName ?? entry.GeometryName ?? '—',

    coordinates: entry.coordinates ?? entry.Coordinates ?? null,

    colorCode: entry.colorCode ?? entry.ColorCode ?? '#3388ff',

  }

}



function formatDrawingDate(rawDate) {

  if (!rawDate) return '—'

  const parsed = new Date(rawDate)

  if (Number.isNaN(parsed.getTime())) return String(rawDate)

  return parsed.toLocaleDateString('tr-TR', {

    day: '2-digit',

    month: '2-digit',

    year: 'numeric',

    hour: '2-digit',

    minute: '2-digit',

  })

}



function parseCoordinates(raw) {

  if (!raw) return null

  if (Array.isArray(raw)) return raw

  if (typeof raw === 'string') {

    try {

      const parsed = JSON.parse(raw)

      return Array.isArray(parsed) ? parsed : null

    } catch {

      return null

    }

  }

  return null

}



function formatCoordinates(coordinates) {

  if (!coordinates?.length) return '—'

  return coordinates.map((pair) => `[${pair[0]}, ${pair[1]}]`).join(', ')

}



function getGeometryIcon(geometryType) {

  if (geometryType === 'Poligon') return Hexagon

  if (geometryType === 'Çizgi') return Minus

  if (geometryType === 'Nokta' || geometryType === 'POI') return MapPin

  return Layers

}



function getGeometryAccent(geometryType) {

  if (geometryType === 'Poligon') return 'bg-amber-500/15 text-amber-400'

  if (geometryType === 'Çizgi') return 'bg-emerald-500/15 text-emerald-400'

  if (geometryType === 'Nokta') return 'bg-blue-500/15 text-blue-400'

  if (geometryType === 'POI') return 'bg-rose-500/15 text-rose-400'

  return 'bg-slate-700 text-slate-300'

}



function buildChartData(drawings) {
  const counts = { Nokta: 0, Çizgi: 0, Poligon: 0, POI: 0 }

  drawings.forEach((drawing) => {
    if (drawing.isDeleted) return
    if (counts[drawing.geometryType] !== undefined) {
      counts[drawing.geometryType] += 1
    }
  })

  return Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({
      name,
      value,
      fill: CHART_COLORS[name] ?? '#64748b',
    }))
}



function DrawingsChart({ data, chartType, onToggleChartType }) {

  const hasData = data.length > 0



  return (

    <div className="relative rounded-xl border border-slate-800 bg-slate-800/70 p-5 shadow-md">

      <div className="mb-4">

        <h2 className="text-base font-semibold text-white">Çizim Dağılımı</h2>

        <p className="mt-1 text-xs text-slate-500">Sistemdeki tüm geometrilerin tür bazında oranı</p>

      </div>



      {!hasData ? (

        <p className="py-16 text-center text-sm text-slate-500">Grafik için yeterli çizim verisi yok.</p>

      ) : (

        <div className="h-72 w-full">

          <ResponsiveContainer width="100%" height="100%">

            {chartType === 'pie' ? (

              <PieChart>

                <Pie

                  data={data}

                  dataKey="value"

                  nameKey="name"

                  cx="50%"

                  cy="50%"

                  outerRadius={100}

                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}

                >

                  {data.map((entry) => (

                    <Cell key={entry.name} fill={entry.fill} />

                  ))}

                </Pie>

                <Tooltip

                  contentStyle={{

                    backgroundColor: '#0f172a',

                    border: '1px solid #334155',

                    borderRadius: '8px',

                    color: '#e2e8f0',

                  }}

                />

              </PieChart>

            ) : (

              <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>

                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />

                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />

                <Tooltip

                  contentStyle={{

                    backgroundColor: '#0f172a',

                    border: '1px solid #334155',

                    borderRadius: '8px',

                    color: '#e2e8f0',

                  }}

                />

                <Bar dataKey="value" radius={[6, 6, 0, 0]}>

                  {data.map((entry) => (

                    <Cell key={entry.name} fill={entry.fill} />

                  ))}

                </Bar>

              </BarChart>

            )}

          </ResponsiveContainer>

        </div>

      )}



      <button

        type="button"

        onClick={onToggleChartType}

        className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 shadow-lg backdrop-blur transition-colors hover:bg-slate-800"

      >

        {chartType === 'pie' ? (

          <>

            <BarChart3 className="h-3.5 w-3.5" />

            Sütun

          </>

        ) : (

          <>

            <PieChartIcon className="h-3.5 w-3.5" />

            Pasta

          </>

        )}

      </button>

    </div>

  )

}



function DrawingCard({ drawing, isExpanded, onToggle }) {

  const Icon = getGeometryIcon(drawing.geometryType)

  const coordinates = parseCoordinates(drawing.coordinates)

  const StatusIcon = drawing.isDeleted ? X : Check

  const statusClass = drawing.isDeleted

    ? 'bg-red-500/15 text-red-400'

    : 'bg-emerald-500/15 text-emerald-400'



  const handleDownload = (event) => {

    event.stopPropagation()

    try {

      downloadDrawingAsGeoJson({

        name: drawing.geometryName,

        coordinates: drawing.coordinates,

        geometryType: drawing.geometryType,

        color: drawing.colorCode,

        ownerName: drawing.ownerName,

      })

    } catch (error) {

      console.error('GeoJSON indirilemedi:', error)

    }

  }



  return (

    <article className="overflow-hidden rounded-xl border border-slate-800 bg-slate-800/70 shadow-md transition-shadow hover:shadow-lg">

      <div className="flex items-center gap-2 px-4 py-4">

        <button

          type="button"

          onClick={onToggle}

          className="flex min-w-0 flex-1 items-center gap-4 text-left transition-colors hover:opacity-90"

          aria-expanded={isExpanded}

        >

          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${getGeometryAccent(drawing.geometryType)}`}>

            <Icon className="h-5 w-5" aria-hidden />

          </div>



          <div className="min-w-0 flex-1">

            <p className="truncate text-sm font-semibold text-white">{drawing.ownerName}</p>

            <p className="text-xs text-slate-500">{formatDrawingDate(drawing.createdAt)}</p>

          </div>



          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${statusClass}`}>

            <StatusIcon className="h-4 w-4" aria-hidden />

          </div>



          <ChevronDown

            className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}

            aria-hidden

          />

        </button>



        <button

          type="button"

          onClick={handleDownload}

          aria-label="GeoJSON indir"

          title="GeoJSON indir"

          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-700 hover:text-blue-300"

        >

          <Download className="h-4 w-4" />

        </button>

      </div>



      <div

        className={`grid transition-all duration-300 ease-in-out ${

          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'

        }`}

      >

        <div className="overflow-hidden">

          <div className="border-t border-slate-700/80 bg-slate-900/60 px-4 py-4">

            <p className="text-sm text-slate-300">

              <span className="font-medium text-slate-400">Çizim İsmi:</span> {drawing.geometryName}

            </p>

            <p className="mt-2 text-sm text-slate-300">

              <span className="font-medium text-slate-400">Tür:</span> {drawing.geometryType}

            </p>

            <p className="mt-2 text-sm text-slate-300">

              <span className="font-medium text-slate-400">Koordinatlar:</span>{' '}

              <span className="font-mono text-xs text-slate-400">{formatCoordinates(coordinates)}</span>

            </p>

            <div className="mt-2 flex items-center gap-2 text-sm text-slate-300">

              <span className="font-medium text-slate-400">Renk:</span>

              <span className="font-mono text-xs">{drawing.colorCode}</span>

              <span

                className="inline-block h-4 w-4 rounded border border-white/10"

                style={{ backgroundColor: drawing.colorCode }}

                title={drawing.colorCode}

              />

            </div>

          </div>

        </div>

      </div>

    </article>

  )

}



function DrawingsLoadingState() {

  return (

    <div className="flex flex-col gap-3">

      {[1, 2, 3].map((item) => (

        <div

          key={item}

          className="animate-pulse rounded-xl border border-slate-800 bg-slate-800/50 p-4 shadow-md"

        >

          <div className="flex items-center gap-4">

            <div className="h-11 w-11 rounded-xl bg-slate-700" />

            <div className="flex-1 space-y-2">

              <div className="h-4 w-32 rounded bg-slate-700" />

              <div className="h-3 w-24 rounded bg-slate-700/70" />

            </div>

          </div>

        </div>

      ))}

    </div>

  )

}



/** Admin Genel Bakış — metrikler, çizim grafiği ve tüm çizimler listesi. */

export default function DashboardOverview() {

  const [metrics, setMetrics] = useState(null)

  const [drawings, setDrawings] = useState([])

  const [isLoadingMetrics, setIsLoadingMetrics] = useState(true)

  const [isLoadingDrawings, setIsLoadingDrawings] = useState(true)

  const [error, setError] = useState('')

  const [chartType, setChartType] = useState('pie')

  const [expandedKey, setExpandedKey] = useState(null)



  const loadMetrics = useCallback(async () => {

    setIsLoadingMetrics(true)

    try {

      const data = await fetchAdminGet('/api/admin/metrics')

      setMetrics(data)

    } catch (err) {

      setError(err.message || 'Metrikler yüklenemedi.')

    } finally {

      setIsLoadingMetrics(false)

    }

  }, [])



  const loadDrawings = useCallback(async () => {

    setIsLoadingDrawings(true)

    try {

      const data = await fetchAdminGet('/api/admin/all-drawings')

      const list = Array.isArray(data) ? data.map(normalizeDrawing) : []

      setDrawings(list)

    } catch (err) {

      setError(err.message || 'Çizim listesi yüklenemedi.')

      setDrawings([])

    } finally {

      setIsLoadingDrawings(false)

    }

  }, [])



  useEffect(() => {

    loadMetrics()

    loadDrawings()

  }, [loadMetrics, loadDrawings])



  const chartData = useMemo(
    () => buildChartData(drawings),
    [drawings],
  )



  const handleToggleDrawing = (key) => {

    setExpandedKey((prev) => (prev === key ? null : key))

  }



  return (

    <section>

      <div className="mb-8">

        <h1 className="text-2xl font-semibold text-white">Genel Bakış</h1>

        <p className="mt-1 text-sm text-slate-400">

          Sistem metrikleri, çizim dağılımı ve tüm geometri kayıtları.

        </p>

      </div>



      {error && (

        <div

          role="alert"

          className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"

        >

          {error}

        </div>

      )}



      {isLoadingMetrics ? (

        <div className="flex items-center justify-center py-16 text-slate-400">

          <span className="mr-2 inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />

          Metrikler yükleniyor…

        </div>

      ) : (

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">

          <StatCard

            icon={Users}

            label="Toplam Kullanıcı"

            value={metrics?.totalUsers}

            accent="bg-blue-500/15 text-blue-400"

          />

          <StatCard

            icon={Activity}

            label="Aktif Kullanıcılar"

            value={metrics?.activeUsers}

            accent="bg-emerald-500/15 text-emerald-400"

          />

          <StatCard

            icon={Shield}

            label="Toplam Rol"

            value={metrics?.totalRoles}

            accent="bg-violet-500/15 text-violet-400"

          />

          <StatCard

            icon={Layers}

            label="Toplam Çizim"

            value={metrics?.totalDrawings}

            accent="bg-amber-500/15 text-amber-400"

          />

          <StatCard

            icon={MapPin}

            label="Toplam POI"

            value={metrics?.totalPois}

            accent="bg-rose-500/15 text-rose-400"

          />

        </div>

      )}



      <div className="mt-8">

        {isLoadingDrawings ? (

          <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-800/50 py-20 text-slate-400">

            <span className="mr-2 inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-blue-500" />

            Grafik verisi yükleniyor…

          </div>

        ) : (

          <DrawingsChart

            data={chartData}

            chartType={chartType}

            onToggleChartType={() => setChartType((prev) => (prev === 'pie' ? 'bar' : 'pie'))}

          />

        )}

      </div>



      <div className="mt-10">

        <h2 className="text-lg font-semibold text-white">Sistemdeki Tüm Çizimler</h2>

        <p className="mt-1 text-sm text-slate-500">

          Soft-delete uygulanmış kayıtlar dahil tüm geometriler.

        </p>



        <div className="mt-4">

          {isLoadingDrawings ? (

            <DrawingsLoadingState />

          ) : drawings.length === 0 ? (

            <p className="py-12 text-center text-sm text-slate-500">Henüz kayıtlı çizim bulunmuyor.</p>

          ) : (

            <div className="flex flex-col gap-3">

              {drawings.map((drawing) => {

                const cardKey = `${drawing.geometryType}-${drawing.id}`

                return (

                  <DrawingCard

                    key={cardKey}

                    drawing={drawing}

                    isExpanded={expandedKey === cardKey}

                    onToggle={() => handleToggleDrawing(cardKey)}

                  />

                )

              })}

            </div>

          )}

        </div>

      </div>

    </section>

  )

}


