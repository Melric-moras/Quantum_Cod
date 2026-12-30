import { ClipboardList, FileText, Inbox as InboxIcon } from 'lucide-react';
import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import TipModal from '../extras/TipModal';
import { AppShell, type ShellNavItem } from '../shared/AppShell';
import { useAuth } from '../shared/auth';
import Inbox from './Inbox';
import MyRecords from './MyRecords';
import StartDuty from './StartDuty';
import StickyBar from './StickyBar';
import VehicleForm from './VehicleForm';

const FIELD_NAV: ShellNavItem[] = [
  { to: '/field', label: 'Inspect', end: true, Icon: ClipboardList },
  { to: '/field/records', label: 'My Records', end: false, Icon: FileText },
  { to: '/field/inbox', label: 'Inbox', end: false, Icon: InboxIcon },
];

export function FieldRoutes() {
  const { assignment } = useAuth();
  const [tipOpen, setTipOpen] = useState(false);

  return (
    <AppShell
      portalTitle="Check-Post Officer Portal"
      roleLabel="Field Officer"
      navItems={FIELD_NAV}
      notificationTo="/field/inbox"
    >
      <StickyBar onOpenTip={() => setTipOpen(true)} />

      <div className="mx-auto max-w-2xl pb-8">
        <Routes>
          <Route
            index
            element={
              <div className="flex flex-col gap-3 p-3 sm:p-4">
                <StartDuty />
                <VehicleForm />
              </div>
            }
          />
          <Route path="records" element={<MyRecords />} />
          <Route path="inbox" element={<Inbox />} />
        </Routes>
      </div>

      {tipOpen && (
        <TipModal
          checkpost_id={assignment?.checkpost_id}
          onClose={() => setTipOpen(false)}
        />
      )}
    </AppShell>
  );
}

export default FieldRoutes;
