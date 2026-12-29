import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import TipModal from '../extras/TipModal';
import Inbox from './Inbox';
import MyRecords from './MyRecords';
import StartDuty from './StartDuty';
import StickyBar from './StickyBar';
import VehicleForm from './VehicleForm';

export function FieldRoutes() {
  const [tipOpen, setTipOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50">
      <StickyBar />
      <nav className="flex gap-4 border-b border-slate-200 bg-white px-4 py-2 text-sm">
        <Link to="/field">Inspect</Link>
        <Link to="/field/records">My Records</Link>
        <Link to="/field/inbox">Inbox</Link>
        <button type="button" onClick={() => setTipOpen(true)} className="ml-auto text-xs text-slate-600 underline">
          Report privately
        </button>
      </nav>
      <Routes>
        <Route
          index
          element={
            <div className="space-y-4 p-4">
              <StartDuty />
              <VehicleForm />
            </div>
          }
        />
        <Route path="records" element={<MyRecords />} />
        <Route path="inbox" element={<Inbox />} />
      </Routes>
      {tipOpen && <TipModal onClose={() => setTipOpen(false)} />}
    </div>
  );
}

export default FieldRoutes;
