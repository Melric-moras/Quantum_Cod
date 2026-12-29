import { HeartPulse, Lock, LogOut, QrCode, Wifi, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import { formatIST } from '../shared/formatIST';
import { getQueuedInspections, subscribeQueueChange } from './offline/queue';
import {
  startOfflineSyncLoop,
  subscribeSyncStatus,
  type SyncStatus,
} from './offline/sync';
import QrModal from './QrModal';

export interface StickyBarProps {
  queueCount?: number;
  onOpenTip?: () => void;
}

export function StickyBar({ queueCount: queueCountProp, onOpenTip }: StickyBarProps) {
  const { user, assignment, logout } = useAuth();
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueFailed, setQueueFailed] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    syncing: false,
    authRequired: false,
    message: null,
  });
  const [qrOpen, setQrOpen] = useState(false);
  const [beating, setBeating] = useState(false);
  const [beatStatus, setBeatStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshQueueCount = useCallback(async () => {
    if (!user?.user_id) {
      setQueueTotal(0);
      setQueueFailed(0);
      return;
    }
    try {
      const items = await getQueuedInspections(user.user_id);
      setQueueTotal(items.length);
      setQueueFailed(items.filter((i) => i.status === 'failed').length);
    } catch {
      // IndexedDB unavailable in restricted mode
    }
  }, [user?.user_id]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    void refreshQueueCount();
    const offQueue = subscribeQueueChange(() => {
      void refreshQueueCount();
    });
    const offStatus = subscribeSyncStatus((status) => {
      setSyncStatus(status);
    });
    const stopLoop = user?.user_id ? startOfflineSyncLoop(user.user_id) : () => {};

    return () => {
      offQueue();
      offStatus();
      stopLoop();
    };
  }, [user?.user_id, refreshQueueCount]);

  const queueCount = queueCountProp ?? queueTotal;

  async function sendHeartbeat() {
    if (!assignment?.checkpost_id) return;
    if (!online) {
      setBeatStatus({ ok: false, text: 'Offline — heartbeat needs network' });
      return;
    }

    setBeating(true);
    setBeatStatus(null);
    try {
      const gps = await new Promise<{ latitude?: number; longitude?: number }>((resolve) => {
        if (!navigator.geolocation) {
          resolve({});
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve({}),
          { timeout: 5000, maximumAge: 30000 }
        );
      });
      const res = await api.post<{ checkpost_id: string; status: string; last_update_at: string }>(
        `/api/checkposts/${assignment.checkpost_id}/heartbeat`,
        gps
      );
      setBeatStatus({ ok: true, text: `Active · ${formatIST(res.last_update_at)}` });
    } catch (err) {
      setBeatStatus({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Heartbeat failed',
      });
    } finally {
      setBeating(false);
    }
  }

  const canAct = Boolean(assignment?.checkpost_id && assignment?.checkin_at);

  return (
    <>
      <header className="no-print sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-md">
        <div className="mx-auto max-w-lg space-y-2 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    online ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/25 text-amber-300'
                  }`}
                >
                  {online ? (
                    <Wifi className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                  )}
                  {online ? 'Online' : 'Offline'}
                </span>
                <span className="truncate text-[11px] text-slate-400">
                  {user?.full_name ?? 'Field Officer'}
                </span>
              </div>
              <p className="truncate text-sm font-bold text-white">
                {assignment?.checkpost_name ?? 'No shift checked in'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`rounded-md border px-2 py-1 text-[11px] font-bold tabular-nums ${
                  queueFailed > 0
                    ? 'border-red-400 bg-red-600/30 text-red-100'
                    : queueCount > 0
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                Offline queue: {queueCount}
                {queueFailed > 0 ? ` (${queueFailed} failed)` : ''}
              </span>
              <button
                type="button"
                onClick={logout}
                className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                aria-label="Logout"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!canAct || beating || !online}
              onClick={() => void sendHeartbeat()}
              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <HeartPulse className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{beating ? 'Sending...' : 'No vehicles, post active'}</span>
            </button>

            <button
              type="button"
              disabled={!canAct}
              onClick={() => setQrOpen(true)}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Show QR
            </button>

            {onOpenTip && (
              <button
                type="button"
                disabled={!online}
                onClick={onOpenTip}
                title={online ? 'Submit anonymous tip' : 'Disabled while offline'}
                className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Report privately</span>
              </button>
            )}
          </div>

          {beatStatus && (
            <p
              role="status"
              className={`rounded px-2 py-1 text-[11px] font-medium ${
                beatStatus.ok
                  ? 'bg-emerald-900/70 text-emerald-200'
                  : 'bg-red-900/70 text-red-200'
              }`}
            >
              {beatStatus.text}
            </p>
          )}

          {(syncStatus.syncing || syncStatus.message) && (
            <p
              role="status"
              className={`rounded px-2 py-1 text-[11px] font-medium ${
                syncStatus.authRequired
                  ? 'bg-red-900/80 text-red-100'
                  : 'bg-sky-900/70 text-sky-100'
              }`}
            >
              {syncStatus.syncing ? 'Syncing offline queue...' : syncStatus.message}
            </p>
          )}
        </div>
      </header>

      {qrOpen && assignment?.checkpost_id && (
        <QrModal
          checkpost_id={assignment.checkpost_id}
          checkpost_name={assignment.checkpost_name}
          onClose={() => setQrOpen(false)}
        />
      )}
    </>
  );
}

export default StickyBar;
