import { useState } from 'react'
import {
  Bus,
  KeyRound,
  LayoutDashboard,
  MapPinned,
  ScrollText,
  ShieldCheck,
  Users,
} from 'lucide-react'

import Header from '../components/Header'
import DashboardOverview from '../components/DashboardOverview'
import UserManagement from '../components/UserManagement'
import PermissionsManagement from '../components/PermissionsManagement'
import RecentActivities from '../components/RecentActivities'
import PoiManagement from '../components/PoiManagement'
import TransportManagement from '../components/TransportManagement'
import RolesPage from '../pages/RolesPage'
import { DrawingsPanelProvider } from '../context/DrawingsPanelContext'

/** Sol menü öğeleri — lucide-react ikonları ile kurumsal admin navigasyonu */
const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'users', label: 'Kullanıcı Yönetimi', icon: Users },
  { id: 'roles', label: 'Roller', icon: KeyRound },
  { id: 'permissions', label: 'Yetkiler', icon: ShieldCheck },
  { id: 'pois', label: 'POI Yönetimi', icon: MapPinned },
  { id: 'transport', label: 'Güzergah Yönetimi', icon: Bus },
  { id: 'logs', label: 'Son İşlemler', icon: ScrollText },
]

/**
 * Admin paneli ana layout'u — üst bar, sol sidebar ve içerik alanı.
 * Sol menüdeki activeTab state'i ile modüler sayfa geçişi sağlar.
 */
export default function AdminLayout() {
  const [activeTab, setActiveTab] = useState('overview')

  const handleMenuClick = (item) => {
    setActiveTab(item.id)
  }

  return (
    <DrawingsPanelProvider>
      <div className="min-h-screen bg-slate-950">
        <Header />
        <div className="flex min-h-[calc(100vh-5.5rem)] pt-[5.5rem]">
          <aside className="sticky top-[5.5rem] flex h-[calc(100vh-5.5rem)] w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950">
            <div className="border-b border-slate-800 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Admin Paneli</p>
              <h2 className="mt-1 text-sm font-medium text-slate-200">Yönetim Merkezi</h2>
            </div>
            <nav className="flex flex-1 flex-col gap-1 p-3">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon
                const isActive = activeTab === item.id

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleMenuClick(item)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-600/20 text-blue-400'
                        : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </nav>
          </aside>

          <main className="min-w-0 flex-1 bg-slate-900 p-6">
            {activeTab === 'overview' && <DashboardOverview />}
            {activeTab === 'users' && <UserManagement />}
            {activeTab === 'roles' && <RolesPage />}
            {activeTab === 'permissions' && <PermissionsManagement />}
            {activeTab === 'pois' && <PoiManagement />}
            {activeTab === 'transport' && <TransportManagement />}
            {activeTab === 'logs' && <RecentActivities />}
          </main>
        </div>
      </div>
    </DrawingsPanelProvider>
  )
}
