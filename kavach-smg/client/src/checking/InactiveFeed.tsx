import type { CheckpostView } from '@shared/types';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import { onSocketReconnect, socket } from '../shared/socket';

export interface AlertRow {
  alert_id: string;
  alert_type: 'lookout' | 'inactive';
  vehicle_no: string | null;
  reason: string | null;
  checkpost_id: string | null;
  created_at: string;
  expires_at: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  target_posts: string[];
  seen_at: string | null;
}

export interface InactiveFeedProps {
  posts?: CheckpostView[];
}

export function InactiveFeed({ posts }: InactiveFeedProps) {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [postNames, setPostNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!posts?.length) return;
    setPostNames((prev) => {
      const next = { ...prev };
      for (const p of posts) next[p.checkpost_id] = p.checkpost_name;
      return next;
    });
  }, [posts]);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [alertRows, checkposts] = await Promise.all([
        api.get<AlertRow[]>('/api/alerts?kind=alert'),
        posts?.length
          ? Promise.resolve(posts)
          : api.get<CheckpostView[]>('/api/checkposts').catch(() => [] as CheckpostView[]),
      ]);
      setAlerts(alertRows.filter((a) => a.alert_type === 'inactive'));
      setPostNames((prev) => {
        const next = { ...prev };
        for (const p of checkposts) next[p.checkpost_id] = p.checkpost_name;
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load inactive alerts');
    } finally {
      setLoading(false);
    }
  }, [posts]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    const handleInactive = (payload: {
      alert_id: string;
      checkpost_id: string;
      checkpost_name: string;
      last_update_at: string;
    }) => {
      setPostNames((prev) => ({ ...prev, [payload.checkpost_id]: payload.checkpost_name }));
      setAlerts((prev) => {
        if (prev.some((a) => a.alert_id === payload.alert_id)) return prev;
        return [
          {
            alert_id: payload.alert_id,
            alert_type: 'inactive',
            vehicle_no: null,
            reason: null,
            checkpost_id: payload.checkpost_id,
            created_at: new Date().toISOString(),
            expires_at: null,
            resolved_at: null,
            resolution_note: null,
            target_posts: [],
            seen_at: null,
          },
          ...prev,
        ];
      });
    };

    const handleActive = () => {
      void loadAlerts();
    };

    socket.on('checkpost:inactive', handleInactive);
    socket.on('checkpost:active', handleActive);
    const offReconnect = onSocketReconnect(() => {
      void loadAlerts();
    });

    return () => {
      socket.off('checkpost:inactive', handleInactive);
      socket.off('checkpost:active', handleActive);
      offReconnect();
    };
  }, [loadAlerts]);

  const openAlerts = alerts.filter((a) => !a.resolved_at);
  const resolvedWithoutNote = alerts.filter((a) => a.resolved_at && !a.resolution_note);
  const completedAlerts = alerts.filter((a) => a.resolved_at && a.resolution_note).slice(0, 5);

  return (
    <section className="space-y-3" aria-labelledby="inactive-feed-heading">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="inactive-feed-heading" className="text-base font-bold text-slate-900">
            Inactive Post Alerts
          </h2>
          <p className="text-xs text-slate-600">Live updates when assigned posts miss heartbeats</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadAlerts()}
          disabled={loading}
          className="px-2.5 py-1.5 text-xs"
        >
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {loading ? (
        <Card className="p-5 text-center text-sm text-slate-600">Loading inactive alerts...</Card>
      ) : error ? (
        <Card className="space-y-2.5 border-red-200 bg-red-50 p-5 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAlerts()}>
            Retry
          </Button>
        </Card>
      ) : alerts.length === 0 ? (
        <Card className="p-6 text-center text-sm text-slate-600">
          No inactive checkpost alerts. All assigned posts are reporting normally.
        </Card>
      ) : (
        <div className="space-y-3">
          {openAlerts.map((alert) => {
            const name = alert.checkpost_id
              ? (postNames[alert.checkpost_id] ?? 'Checkpost')
              : 'Checkpost';
            return (
              <Card key={alert.alert_id} className="border-amber-400 bg-amber-50/70 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">{name}</p>
                      <p className="mt-0.5 text-xs text-slate-700">
                        Alert raised: {formatIST(alert.created_at)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                    Unresolved
                  </span>
                </div>
                <Link
                  to={`/checking/alerts/${alert.alert_id}`}
                  className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center rounded-md bg-amber-700 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-800"
                >
                  Log Reason &amp; Resolve
                </Link>
              </Card>
            );
          })}

          {resolvedWithoutNote.map((alert) => {
            const name = alert.checkpost_id
              ? (postNames[alert.checkpost_id] ?? 'Checkpost')
              : 'Checkpost';
            return (
              <Card key={alert.alert_id} className="border-slate-300 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{name}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Auto-resolved: {formatIST(alert.resolved_at)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-900">
                    Reason pending
                  </span>
                </div>
                <Link
                  to={`/checking/alerts/${alert.alert_id}`}
                  className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Add Resolution Note
                </Link>
              </Card>
            );
          })}

          {completedAlerts.map((alert) => {
            const name = alert.checkpost_id
              ? (postNames[alert.checkpost_id] ?? 'Checkpost')
              : 'Checkpost';
            return (
              <Card key={alert.alert_id} className="bg-slate-50 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{name}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{alert.resolution_note}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Resolved: {formatIST(alert.resolved_at)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    Resolved
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default InactiveFeed;
