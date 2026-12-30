import { useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import TipModal from '../extras/TipModal';
import { useAuth } from '../shared/auth';
import Inbox from './Inbox';
import MyRecords from './MyRecords';
import StartDuty from './StartDuty';
import StickyBar from './StickyBar';
import VehicleForm from './VehicleForm';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex-1 border-b-2 px-2 py-2.5 text-center text-xs font-semibold transition-colors ${
    isActive
      ? 'border-slate-900 text-slate-900'
      : 'border-transparent text-slate-500 hover:text-slate-800'
  }`;

export function FieldRoutes() {
  const { assignment } = useAuth();
  const [tipOpen, setTipOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-100">
      <StickyBar onOpenTip={() => setTipOpen(true)} />

      <nav
        className="no-print border-b border-slate-200 bg-white shadow-sm"
        aria-label="Field navigation"
      >
        <div className="mx-auto flex max-w-lg">
          <NavLink to="/field" end className={navClass}>
            Inspect
          </NavLink>
          <NavLink to="/field/records" className={navClass}>
            My Records
          </NavLink>
          <NavLink to="/field/inbox" className={navClass}>
            Inbox
          </NavLink>
        </div>
      </nav>

      <main className="mx-auto max-w-lg pb-8">
        <Routes>
          <Route
            index
            element={
              <div className="flex flex-col gap-3 p-3">
                <StartDuty />
                <VehicleForm />
              </div>
            }
          />
          <Route path="records" element={<MyRecords />} />
          <Route path="inbox" element={<Inbox />} />
        </Routes>
      </main>

      {tipOpen && (
        <TipModal
          checkpost_id={assignment?.checkpost_id}
          onClose={() => setTipOpen(false)}
        />
      )}
    </div>
  );
}

export default FieldRoutes;
