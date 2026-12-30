import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Building2,
  Map as MapIcon,
  MessageSquareLock,
  SlidersHorizontal,
} from 'lucide-react';
import { Route, Routes } from 'react-router-dom';
import TipsInbox from '../extras/TipsInbox';
import { AppShell, type ShellNavItem } from '../shared/AppShell';
import CasesPage from './CasesPage';
import LookoutBroadcaster from './LookoutBroadcaster';
import MapPage from './MapPage';
import PostsPage from './PostsPage';
import ReportsPage from './ReportsPage';
import RulesPage from './RulesPage';

const ADMIN_NAV: ShellNavItem[] = [
  { to: '/admin', label: 'GIS Map', end: true, Icon: MapIcon },
  { to: '/admin/posts', label: 'Posts & Staff', end: false, Icon: Building2 },
  { to: '/admin/cases', label: 'Cases', end: false, Icon: Briefcase },
  { to: '/admin/rules', label: 'Rules', end: false, Icon: SlidersHorizontal },
  { to: '/admin/alerts', label: 'Alerts', end: false, Icon: AlertTriangle },
  { to: '/admin/tips', label: 'Tips', end: false, Icon: MessageSquareLock },
  { to: '/admin/reports', label: 'Reports', end: false, Icon: BarChart3 },
];

export function AdminRoutes() {
  return (
    <AppShell
      portalTitle="District Command Center, Shivamogga"
      roleLabel="SP (Admin)"
      navItems={ADMIN_NAV}
      notificationTo="/admin/alerts"
    >
      <Routes>
        <Route index element={<MapPage />} />
        <Route path="posts" element={<PostsPage />} />
        <Route path="cases" element={<CasesPage />} />
        <Route path="rules" element={<RulesPage />} />
        <Route path="alerts" element={<LookoutBroadcaster />} />
        <Route path="tips" element={<TipsInbox />} />
        <Route path="reports" element={<ReportsPage />} />
      </Routes>
    </AppShell>
  );
}

export default AdminRoutes;
