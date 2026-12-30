import type { CheckpostView, Checklist } from '@shared/types';
import { ClipboardCheck, MapPin, QrCode } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppShell, type ShellNavItem } from '../shared/AppShell';
import ChecklistForm from './ChecklistForm';
import InactiveFeed from './InactiveFeed';
import InactiveReason from './InactiveReason';
import PostList from './PostList';
import QrScanner from './QrScanner';

const CHECKING_NAV: ShellNavItem[] = [
  { to: '/checking', label: 'Posts & Alerts', end: true, Icon: MapPin },
  { to: '/checking/visit', label: '1. Checklist', end: false, Icon: ClipboardCheck },
  { to: '/checking/scan', label: '2. Scan QR', end: false, Icon: QrCode },
];

export function CheckingRoutes() {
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
    <AppShell
      portalTitle="Supervisory Checking Portal"
      roleLabel="Checking Officer"
      navItems={CHECKING_NAV}
      notificationTo="/checking"
    >
      <div className="mx-auto max-w-2xl pb-8">
        <Routes>
          <Route
            index
            element={
              <div className="space-y-5 p-3 sm:p-4">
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
      </div>
    </AppShell>
  );
}

export default CheckingRoutes;
