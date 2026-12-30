import type { Movement, Result, VehicleType } from '@shared/types';
import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import { formatIST } from '../shared/formatIST';
import {
  getQueuedInspections,
  subscribeQueueChange,
  type QueuedInspection,
} from './offline/queue';
import {
  retryFailedItem,
  subscribeSyncStatus,
  syncOfflineQueue,
  type SyncStatus,
} from './offline/sync';

interface MyInspectionRow {
  inspection_id: string;
  checkpost_name: string;
  officer_name: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  movement: Movement;
  result: Result;
  inspected_at: string;
  is_offline: boolean;
  cases: Array<{ case_no: number; reason: string }>;
}

const RESULT_BADGE: Record<Result, string> = {
  clear: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  hold: 'border-amber-400 bg-amber-50 text-amber-950',
  emergency: 'border-amber-400 bg-amber-50 text-amber-950',
  seized: 'border-red-400 bg-red-50 text-red-900',
};

export function MyRecords() {
  const { user, assignment } = useAuth();
  const [rows, setRows] = useState<MyInspectionRow[]>([]);
  const [queued, setQueued] = useState<QueuedInspection[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    syncing: false,
    authRequired: false,
    message: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    if (!user?.user_id) {
      setQueued([]);
      return;
    }
    try {
      const items = await getQueuedInspections(user.user_id);
      setQueued(items);
    } catch {
      // IndexedDB unavailable
    }
  }, [user?.user_id]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = assignment?.checkpost_id
        ? `?checkpost_id=${encodeURIComponent(assignment.checkpost_id)}`
        : '';
      const data = await api.get<MyInspectionRow[]>(`/api/inspections${qs}`);
      setRows(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load inspection records');
    } finally {
      setLoading(false);
    }
  }, [assignment?.checkpost_id]);

  useEffect(() => {
    void loadQueue();
    void loadRecords();
    const offQueue = subscribeQueueChange(() => {
      void loadQueue();
    });
    const offStatus = subscribeSyncStatus((status) => {
      setSyncStatus(status);
      if (!status.syncing && status.message && status.message.includes('Synced')) {
        void loadRecords();
      }
    });
    return () => {
      offQueue();
      offStatus();
    };
  }, [loadQueue, loadRecords]);

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-bold text-slate-900">Recent Checkpost Records</h1>
          <p className="text-xs text-slate-600">
            {assignment?.checkpost_name ?? 'All assigned posts'}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            void loadQueue();
            void loadRecords();
          }}
          disabled={loading}
          className="px-2.5 py-1.5 text-xs"
        >
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {syncStatus.authRequired && (
        <div
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          role="alert"
        >
          {syncStatus.message ?? 'Session expired. Please log in again — your offline queue is intact.'}
        </div>
      )}

      {queued.length > 0 && (
        <section className="space-y-2" aria-labelledby="offline-queue-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="offline-queue-heading" className="text-sm font-bold text-slate-900">
              Offline Queue ({queued.length})
            </h2>
            {user?.user_id && (
              <Button
                variant="secondary"
                disabled={syncStatus.syncing}
                onClick={() => void syncOfflineQueue(user.user_id, { includeFailed: true })}
                className="px-2.5 py-1 text-xs"
              >
                {syncStatus.syncing ? 'Syncing...' : 'Sync now'}
              </Button>
            )}
          </div>

          {queued.map((item) => {
            const failed = item.status === 'failed';
            return (
              <Card
                key={item.client_ref}
                className={`p-3.5 ${
                  failed ? 'border-red-400 bg-red-50/80' : 'border-amber-400 bg-amber-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {item.body.vehicle_no}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {item.body.result}
                      </span>
                      {item.photo && !item.photo_id && (
                        <span className="text-[10px] font-medium text-slate-600">
                          · Photo queued
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Captured: {formatIST(item.body.device_time)}
                    </p>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      failed
                        ? 'border-red-400 bg-red-100 text-red-900'
                        : 'border-amber-400 bg-amber-100 text-amber-950'
                    }`}
                  >
                    {failed ? (
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3 w-3" aria-hidden="true" />
                    )}
                    {failed ? 'Sync failed' : 'Pending sync'}
                  </span>
                </div>

                {failed && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-red-200 pt-2">
                    <p className="text-xs font-medium text-red-900">
                      {item.error ?? 'Server rejected this record.'}
                    </p>
                    {user?.user_id && (
                      <Button
                        variant="danger"
                        disabled={syncStatus.syncing}
                        onClick={() => void retryFailedItem(user.user_id, item.client_ref)}
                        className="px-2.5 py-1 text-xs"
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </section>
      )}

      {loading ? (
        <Card className="p-6 text-center text-sm text-slate-600">Loading inspections...</Card>
      ) : error ? (
        <Card className="space-y-2.5 border-red-200 bg-red-50 p-5 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadRecords()} className="text-xs">
            Retry
          </Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-slate-600">
          No inspections recorded at this checkpost yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => (
            <Card key={r.inspection_id} className="p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-base font-bold text-slate-900">{r.vehicle_no}</p>
                  <p className="text-xs capitalize text-slate-600">
                    {r.vehicle_type.replace('_', ' ')} · {r.movement}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${RESULT_BADGE[r.result]}`}
                  >
                    {r.result}
                  </span>
                  {r.cases[0] && (
                    <span className="text-[11px] font-semibold text-slate-700">
                      Case #{r.cases[0].case_no} ({r.cases[0].reason.replace('_', ' ')})
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>{formatIST(r.inspected_at)}</span>
                <span>
                  {r.officer_name}
                  {r.is_offline ? ' · Offline synced' : ''}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default MyRecords;
