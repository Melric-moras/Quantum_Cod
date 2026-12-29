import { Link, Route, Routes } from 'react-router-dom';
import ChecklistForm from './ChecklistForm';
import InactiveFeed from './InactiveFeed';
import InactiveReason from './InactiveReason';
import PostList from './PostList';
import QrScanner from './QrScanner';

export function CheckingRoutes() {
  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="flex gap-4 border-b border-slate-200 bg-white px-4 py-3 text-sm font-medium">
        <Link to="/checking">Posts &amp; Alerts</Link>
        <Link to="/checking/visit">Visit Checklist</Link>
        <Link to="/checking/scan">Scan QR</Link>
      </nav>
      <Routes>
        <Route
          index
          element={
            <div className="space-y-4 p-4">
              <PostList />
              <InactiveFeed />
            </div>
          }
        />
        <Route path="visit" element={<ChecklistForm />} />
        <Route path="scan" element={<QrScanner />} />
        <Route path="alerts/:alert_id" element={<InactiveReason />} />
      </Routes>
    </div>
  );
}

export default CheckingRoutes;
