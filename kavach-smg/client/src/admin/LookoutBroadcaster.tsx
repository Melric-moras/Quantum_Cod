import type { CheckpostView, Reason, Result } from '@shared/types';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import { onSocketReconnect, socket } from '../shared/socket';
import MessageForm from './MessageForm';
import type { StaffUser } from './PostDrawer';

interface AlertTarget {
  checkpost_id: string | null;
  user_id: string | null;
  seen_at: string | null;
}

interface AdminAlertRow {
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
  targets?: AlertTarget[];
}

interface AdminMessageRow {
  message_id: string;
  message_text: string;
  created_at: string;
  target_posts: string[];
  targets?: AlertTarget[];
}

interface InspectionSummary {
  inspection_id: string;
  checkpost_id: string;
  checkpost_name: string;
  vehicle_no: string;
  result: Result;
  inspected_at: string;
  cases: Array<{ case_no: number; reason: Reason }>;
}

function defaultExpiryInput(): string {
  const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function LookoutBroadcaster() {
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [inspections, setInspections] = useState<InspectionSummary[]>([]);
  const [alerts, setAlerts] = useState<AdminAlertRow[]>([]);
  const [messages, setMessages] = useState<AdminMessageRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inspectionId, setInspectionId] = useState('');
  const [targetPosts, setTargetPosts] = useState<string[]>([]);
  const [expiresAt, setExpiresAt] = useState(() => defaultExpiryInput());
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [postList, userList, inspList, alertList, msgList] = await Promise.all([
        api.get<CheckpostView[]>('/api/checkposts'),
        api.get<StaffUser[]>('/api/users').catch(() => [] as StaffUser[]),
        api.get<InspectionSummary[]>('/api/inspections'),
        api.get<AdminAlertRow[]>('/api/alerts?kind=alert'),
        api.get<AdminMessageRow[]>('/api/alerts?kind=message'),
      ]);
      setPosts(postList);
      setUsers(userList);
      setInspections(
        inspList.filter(
          (i) => i.result === 'emergency' || i.result === 'seized' || i.result === 'hold'
        )
      );
      setAlerts(alertList);
      setMessages(msgList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load alerts and messages');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const refresh = () => {
      void loadAll();
    };
    socket.on('alert:lookout', refresh);
    socket.on('checkpost:inactive', refresh);
    socket.on('checkpost:active', refresh);
    const offReconnect = onSocketReconnect(refresh);
    return () => {
      socket.off('alert:lookout', refresh);
      socket.off('checkpost:inactive', refresh);
      socket.off('checkpost:active', refresh);
      offReconnect();
    };
  }, [loadAll]);

  const postNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of posts) map[p.checkpost_id] = p.checkpost_name;
    return map;
  }, [posts]);

  const userNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of users) map[u.user_id] = u.full_name;
    return map;
  }, [users]);

  function toggleTarget(id: string) {
    setTargetPosts((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleBroadcast(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!inspectionId) {
      setFormError('Select an emergency or seized inspection.');
      return;
    }
    if (targetPosts.length === 0) {
      setFormError('Select at least one target checkpost.');
      return;
    }
    const expDate = new Date(expiresAt);
    if (Number.isNaN(expDate.getTime()) || expDate <= new Date()) {
      setFormError('Expiry time must be in the future.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/api/alerts', {
        kind: 'alert',
        alert_type: 'lookout',
        inspection_id: inspectionId,
        target_posts: targetPosts,
        expires_at: expDate.toISOString(),
      });
      setInspectionId('');
      setTargetPosts([]);
      setExpiresAt(defaultExpiryInput());
      setFormSuccess('BOLO lookout alert broadcast live to target checkposts.');
      await loadAll();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to broadcast lookout alert');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#162B3A]">
            Lookout Alerts &amp; Messages
          </h1>
          <p className="mt-0.5 text-sm text-[#5B7080]">
            Broadcast BOLO lookouts for emergency/seized vehicles, send operational advisories, and
            track per-post acknowledgement.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-600">
          Loading alerts, messages, and inspections...
        </Card>
      ) : error ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="border-b border-dashed border-[#DCE5E9] pb-3">
                <h2 className="text-base font-semibold text-[#162B3A]">
                  Broadcast Lookout (BOLO) Alert
                </h2>
                <p className="text-xs text-[#5B7080]">
                  Copies vehicle number and reason from the selected emergency/seized inspection.
                  Emits instantly over Socket.IO.
                </p>
              </div>

              <form onSubmit={handleBroadcast} className="mt-4 space-y-3">
                {formError && (
                  <div
                    className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                    role="alert"
                  >
                    {formError}
                  </div>
                )}
                {formSuccess && (
                  <div
                    className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
                    role="status"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {formSuccess}
                  </div>
                )}

                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">
                    Emergency or Seized Inspection *
                  </span>
                  <select
                    required
                    value={inspectionId}
                    onChange={(e) => setInspectionId(e.target.value)}
                    className="mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                  >
                    <option value="">Select inspection...</option>
                    {inspections.map((i) => (
                      <option key={i.inspection_id} value={i.inspection_id}>
                        {i.vehicle_no} · {i.result.toUpperCase()}
                        {i.cases[0]?.reason ? ` (${i.cases[0].reason})` : ''} · {i.checkpost_name} ·{' '}
                        {formatIST(i.inspected_at)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Expires at *</span>
                  <Input
                    required
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="mt-1 text-xs"
                  />
                </label>

                <fieldset>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <legend className="text-xs font-semibold text-slate-700">
                      Target checkposts ({targetPosts.length}) *
                    </legend>
                    <div className="flex gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setTargetPosts(
                            posts.filter((p) => p.status === 'active').map((p) => p.checkpost_id)
                          )
                        }
                        className="font-semibold text-slate-700 hover:underline"
                      >
                        Active only
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetPosts(posts.map((p) => p.checkpost_id))}
                        className="font-semibold text-slate-700 hover:underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetPosts([])}
                        className="font-semibold text-slate-500 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl bg-[#F4F8F9] p-2.5 sm:grid-cols-2">
                    {posts.map((p) => (
                      <label
                        key={p.checkpost_id}
                        className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs text-[#162B3A] shadow-xs"
                      >
                        <input
                          type="checkbox"
                          checked={targetPosts.includes(p.checkpost_id)}
                          onChange={() => toggleTarget(p.checkpost_id)}
                          className="rounded border-slate-300"
                        />
                        <span className="truncate font-medium">{p.checkpost_name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <Button
                  type="submit"
                  variant="danger"
                  disabled={submitting || !inspectionId || targetPosts.length === 0}
                  className="w-full text-xs"
                >
                  <AlertTriangle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {submitting ? 'Broadcasting...' : 'Broadcast Lookout Alert'}
                </Button>
              </form>
            </Card>

            <MessageForm posts={posts} onSent={() => void loadAll()} />
          </div>

          {/* Sent alerts */}
          <section className="space-y-3" aria-labelledby="alerts-history-heading">
            <h2 id="alerts-history-heading" className="text-base font-bold text-slate-900">
              Lookout &amp; Inactive Alerts ({alerts.length})
            </h2>
            {alerts.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-600">No alerts created yet.</Card>
            ) : (
              <div className="space-y-3">
                {alerts.map((alert) => {
                  const expired =
                    alert.expires_at !== null &&
                    new Date(alert.expires_at).getTime() <= Date.now();
                  const originName = alert.checkpost_id
                    ? (postNames[alert.checkpost_id] ?? 'Checkpost')
                    : null;
                  const targetRows = alert.targets ?? [];

                  return (
                    <Card key={alert.alert_id} className="space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                alert.alert_type === 'lookout'
                                  ? 'border-red-300 bg-red-50 text-red-900'
                                  : 'border-amber-400 bg-amber-50 text-amber-950'
                              }`}
                            >
                              {alert.alert_type}
                            </span>
                            {alert.vehicle_no && (
                              <span className="font-mono text-sm font-bold text-slate-900">
                                {alert.vehicle_no}
                              </span>
                            )}
                            {alert.reason && (
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs capitalize text-slate-700">
                                {alert.reason.replace('_', ' ')}
                              </span>
                            )}
                            {originName && (
                              <span className="text-xs text-slate-600">From: {originName}</span>
                            )}
                            {expired && (
                              <span className="rounded-full bg-[#EEF3F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B7080]">
                                Expired
                              </span>
                            )}
                            {alert.resolved_at && (
                              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                Resolved
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Created: {formatIST(alert.created_at)}
                            {alert.expires_at ? ` · Expires: ${formatIST(alert.expires_at)}` : ''}
                            {alert.resolved_at
                              ? ` · Resolved: ${formatIST(alert.resolved_at)}`
                              : ''}
                          </p>
                          {alert.resolution_note && (
                            <p className="mt-1 text-xs text-slate-800">
                              Resolution note: <strong>{alert.resolution_note}</strong>
                            </p>
                          )}
                        </div>
                      </div>

                      {targetRows.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {targetRows.map((t, idx) => {
                            const label = t.checkpost_id
                              ? (postNames[t.checkpost_id] ?? 'Checkpost')
                              : t.user_id
                                ? (userNames[t.user_id] ?? 'Checking officer')
                                : 'Target';
                            return (
                              <span
                                key={`${t.checkpost_id ?? ''}-${t.user_id ?? ''}-${idx}`}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                                  t.seen_at
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    : 'border-slate-300 bg-slate-50 text-slate-600'
                                }`}
                              >
                                <strong className="font-semibold">{label}:</strong>
                                {t.seen_at ? `Seen ${formatIST(t.seen_at)}` : 'Pending'}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sent messages */}
          <section className="space-y-3" aria-labelledby="messages-history-heading">
            <h2 id="messages-history-heading" className="text-base font-bold text-slate-900">
              Sent Operational Messages ({messages.length})
            </h2>
            {messages.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-600">
                No operational messages sent yet.
              </Card>
            ) : (
              <div className="space-y-3">
                {messages.map((m) => (
                  <Card key={m.message_id} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="whitespace-pre-wrap text-sm font-medium text-slate-900">
                        {m.message_text}
                      </p>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {formatIST(m.created_at)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(m.targets ?? []).map((t, idx) => {
                        const label = t.checkpost_id
                          ? (postNames[t.checkpost_id] ?? 'Checkpost')
                          : 'Checkpost';
                        return (
                          <span
                            key={`${t.checkpost_id ?? ''}-${idx}`}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                              t.seen_at
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                : 'border-slate-300 bg-slate-50 text-slate-600'
                            }`}
                          >
                            <strong className="font-semibold">{label}:</strong>
                            {t.seen_at ? `Seen ${formatIST(t.seen_at)}` : 'Pending'}
                          </span>
                        );
                      })}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default LookoutBroadcaster;
