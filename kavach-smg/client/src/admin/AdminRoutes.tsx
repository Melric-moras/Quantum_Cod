import { Link, Route, Routes } from 'react-router-dom';
import TipsInbox from '../extras/TipsInbox';
import CasesPage from './CasesPage';
import LookoutBroadcaster from './LookoutBroadcaster';
import MapPage from './MapPage';
import PostsPage from './PostsPage';
import ReportsPage from './ReportsPage';
import RulesPage from './RulesPage';

export function AdminRoutes() {
  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="flex flex-wrap gap-4 border-b border-slate-200 bg-white px-4 py-3 text-sm font-medium">
        <Link to="/admin">Map</Link>
        <Link to="/admin/posts">Posts</Link>
        <Link to="/admin/cases">Cases</Link>
        <Link to="/admin/rules">Rules</Link>
        <Link to="/admin/alerts">Alerts</Link>
        <Link to="/admin/tips">Tips</Link>
        <Link to="/admin/reports">Reports</Link>
      </nav>
      <Routes>
        <Route index element={<MapPage />} />
        <Route path="posts" element={<PostsPage />} />
        <Route path="cases" element={<CasesPage />} />
        <Route path="rules" element={<RulesPage />} />
        <Route path="alerts" element={<LookoutBroadcaster />} />
        <Route path="tips" element={<TipsInbox />} />
        <Route path="reports" element={<ReportsPage />} />
      </Routes>
    </div>
  );
}

export default AdminRoutes;
