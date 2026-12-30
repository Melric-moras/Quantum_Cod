import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  LogOut,
  Map as MapIcon,
  MessageSquareLock,
  Shield,
  SlidersHorizontal,
  Building2,
} from 'lucide-react';
import { NavLink, Route, Routes } from 'react-router-dom';
import TipsInbox from '../extras/TipsInbox';
import { useAuth } from '../shared/auth';
import CasesPage from './CasesPage';
import LookoutBroadcaster from './LookoutBroadcaster';
import MapPage from './MapPage';
import PostsPage from './PostsPage';
import ReportsPage from './ReportsPage';
import RulesPage from './RulesPage';

const NAV_ITEMS = [
  { to: '/admin', label: 'GIS Map', end: true, Icon: MapIcon },
  { to: '/admin/posts', label: 'Posts & Staff', end: false, Icon: Building2 },
  { to: '/admin/cases', label: 'Cases', end: false, Icon: Briefcase },
  { to: '/admin/rules', label: 'Rules', end: false, Icon: SlidersHorizontal },
  { to: '/admin/alerts', label: 'Alerts', end: false, Icon: AlertTriangle },
  { to: '/admin/tips', label: 'Tips', end: false, Icon: MessageSquareLock },
  { to: '/admin/reports', label: 'Reports', end: false, Icon: BarChart3 },
];

export function AdminRoutes() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-100">
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                Shivamogga District · Command Centre
              </p>
              <h1 className="text-sm font-bold tracking-tight text-white">CheckMitra</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-xs font-semibold text-white">{user?.full_name ?? 'Admin'}</p>
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                {user?.role ?? 'admin'}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Logout
            </button>
          </div>
        </div>

        <nav
          className="flex overflow-x-auto border-t border-slate-800 bg-slate-900/90 px-2"
          aria-label="Admin navigation"
        >
          {NAV_ITEMS.map(({ to, label, end, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-emerald-400 text-white'
                    : 'border-transparent text-slate-300 hover:border-slate-600 hover:text-white'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        <Routes>
          <Route index element={<MapPage />} />
          <Route path="posts" element={<PostsPage />} />
          <Route path="cases" element={<CasesPage />} />
          <Route path="rules" element={<RulesPage />} />
          <Route path="alerts" element={<LookoutBroadcaster />} />
          <Route path="tips" element={<TipsInbox />} />
          <Route path="reports" element={<ReportsPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default AdminRoutes;
