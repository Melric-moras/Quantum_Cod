import type { CheckpostView, Checklist } from '@shared/types';
import { LogOut } from 'lucide-react';
import { useCallback, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { useAuth } from '../shared/auth';
import ChecklistForm from './ChecklistForm';
import InactiveFeed from './InactiveFeed';
import InactiveReason from './InactiveReason';
import PostList from './PostList';
import QrScanner from './QrScanner';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex-1 border-b-2 px-2 py-2.5 text-center text-xs font-semibold transition-colors ${
    isActive
      ? 'border-slate-900 text-slate-900'
      : 'border-transparent text-slate-500 hover:text-slate-800'
  }`;

export function CheckingRoutes() {
  const { user, logout } = useAuth();
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [selectedPost, setSelectedPost] = useState<CheckpostView | null>(null);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [visitRemarks, setVisitRemarks] = useState('');

  const handleStartVisit = useCallback((post: CheckpostView) => {
    setSelectedPost(post);
  }, []);

  const handlePostsLoaded = useCallback((loaded: CheckpostView[]) => {
    setPosts(loaded);
  }, []);

  const handleChecklistComplete = useCallback((next: Checklist, remarks: string) => {
    setChecklist(next);
    setVisitRemarks(remarks);
  }, []);

  const handleVisitComplete = useCallback(() => {
    setChecklist(null);
    setVisitRemarks('');
    setSelectedPost(null);
  }, []);

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              KAVACH-SMG · Checking Officer
            </p>
            <p className="truncate text-sm font-bold text-slate-900">
              {user?.full_name ?? 'Supervisory Officer'}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Logout
          </button>
        </div>

        <nav className="mx-auto flex max-w-lg border-t border-slate-100" aria-label="Checking navigation">
          <NavLink to="/checking" end className={navLinkClass}>
            Posts &amp; Alerts
          </NavLink>
          <NavLink to="/checking/visit" className={navLinkClass}>
            1. Checklist
          </NavLink>
          <NavLink to="/checking/scan" className={navLinkClass}>
            2. Scan QR
          </NavLink>
        </nav>
      </header>

      <main className="mx-auto max-w-lg pb-8">
        <Routes>
          <Route
            index
            element={
              <div className="space-y-6 p-4">
                <PostList onStartVisit={handleStartVisit} onPostsLoaded={handlePostsLoaded} />
                <InactiveFeed posts={posts} />
              </div>
            }
          />
          <Route
            path="visit"
            element={
              <ChecklistForm
                selectedPost={selectedPost}
                initialChecklist={checklist}
                initialRemarks={visitRemarks}
                onComplete={handleChecklistComplete}
              />
            }
          />
          <Route
            path="scan"
            element={
              <QrScanner
                selectedPost={selectedPost}
                checklist={checklist}
                visitRemarks={visitRemarks}
                onVisitComplete={handleVisitComplete}
              />
            }
          />
          <Route path="alerts/:alert_id" element={<InactiveReason />} />
        </Routes>
      </main>
    </div>
  );
}

export default CheckingRoutes;
