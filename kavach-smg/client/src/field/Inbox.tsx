import { AlertTriangle, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import { formatIST } from '../shared/formatIST';
import { onSocketReconnect, socket } from '../shared/socket';

interface LookoutAlertRow {
  alert_id: string;
  alert_type: 'lookout' | 'inactive';
  vehicle_no: string | null;
  reason: string | null;
  created_at: string;
  expires_at: string | null;
  seen_at: string | null;
}

interface MessageRow {
  message_id: string;
  message_text: string;
  created_at: string;
  seen_at: string | null;
}

const POLL_MS = 30_000;

export function Inbox() {
  const { assignment } = useAuth();
  const [lookouts, setLookouts] = useState<LookoutAlertRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    try {
      const msgRows = await api.get<MessageRow[]>('/api/alerts?kind=message');
      setMessages(msgRows);
    } catch {
      // Keep existing list on background poll errors
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [alertRows, msgRows] = await Promise.all([
        api.get<LookoutAlertRow[]>('/api/alerts?kind=alert'),
        api.get<MessageRow[]>('/api/alerts?kind=message'),
      ]);
      setLookouts(alertRows.filter((a) => a.alert_type === 'lookout'));
      setMessages(msgRows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load alerts & messages');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const timer = window.setInterval(() => {
      void loadMessages();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [loadAll, loadMessages]);

  useEffect(() => {
    const handleLookout = (payload: {
      alert_id: string;
      vehicle_no: string;
      reason: string | null;
      expires_at: string;
    }) => {
      setLookouts((prev) => {
        if (prev.some((a) => a.alert_id === payload.alert_id)) return prev;
        return [
          {
            alert_id: payload.alert_id,
            alert_type: 'lookout',
            vehicle_no: payload.vehicle_no,
            reason: payload.reason,
            created_at: new Date().toISOString(),
            expires_at: payload.expires_at,
            seen_at: null,
          },
          ...prev,
        ];
      });
    };

    socket.on('alert:lookout', handleLookout);
    const offReconnect = onSocketReconnect(() => {
      void loadAll();
    });

    return () => {
      socket.off('alert:lookout', handleLookout);
      offReconnect();
    };
  }, [loadAll]);

  async function markSeen(kind: 'alert' | 'message', id: string) {
    setMarkingId(id);
    setActionError(null);
    try {
      const body: { kind: 'alert' | 'message'; seen: true; checkpost_id?: string } = {
        kind,
        seen: true,
        ...(assignment?.checkpost_id ? { checkpost_id: assignment.checkpost_id } : {}),
      };
      const updated = await api.patch<{ seen_at: string | null }>(`/api/alerts/${id}`, body);
      if (kind === 'alert') {
        setLookouts((prev) =>
          prev.map((a) => (a.alert_id === id ? { ...a, seen_at: updated.seen_at } : a))
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.message_id === id ? { ...m, seen_at: updated.seen_at } : m))
        );
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not mark item as seen');
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-bold text-slate-900">Alerts &amp; Messages</h1>
          <p className="text-xs text-slate-600">
            Live BOLO lookouts · Messages auto-refresh every 30 s
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadAll()}
          disabled={loading}
          className="px-2.5 py-1.5 text-xs"
        >
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {actionError && (
        <div
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          role="alert"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <Card className="p-6 text-center text-sm text-slate-600">Loading inbox...</Card>
      ) : error ? (
        <Card className="space-y-2.5 border-red-200 bg-red-50 p-5 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()} className="text-xs">
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden="true" />
              Lookout Alerts ({lookouts.length})
            </h2>
            {lookouts.length === 0 ? (
              <Card className="p-5 text-center text-xs text-slate-600">
                No active lookout alerts for your checkpost.
              </Card>
            ) : (
              lookouts.map((a) => (
                <Card
                  key={a.alert_id}
                  className={`p-4 ${a.seen_at ? 'border-slate-200 bg-white' : 'border-red-400 bg-red-50/70'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-base font-extrabold text-slate-900">
                        {a.vehicle_no ?? 'UNKNOWN'}
                      </p>
                      <p className="text-xs capitalize text-slate-700">
                        Reason: {a.reason ? a.reason.replace('_', ' ') : '—'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Issued: {formatIST(a.created_at)}
                        {a.expires_at ? ` · Expires: ${formatIST(a.expires_at)}` : ''}
                      </p>
                    </div>
                    {a.seen_at ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Seen
                      </span>
                    ) : (
                      <Button
                        variant="danger"
                        disabled={markingId === a.alert_id}
                        onClick={() => void markSeen('alert', a.alert_id)}
                        className="min-h-[40px] shrink-0 px-3 text-xs"
                      >
                        {markingId === a.alert_id ? 'Saving...' : 'Mark seen'}
                      </Button>
                    )}
                  </div>
                </Card>
              ))
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Mail className="h-4 w-4 text-slate-700" aria-hidden="true" />
              Operational Messages ({messages.length})
            </h2>
            {messages.length === 0 ? (
              <Card className="p-5 text-center text-xs text-slate-600">
                No operational messages for your checkpost.
              </Card>
            ) : (
              messages.map((m) => (
                <Card
                  key={m.message_id}
                  className={`p-4 ${m.seen_at ? 'border-slate-200 bg-white' : 'border-sky-400 bg-sky-50/70'}`}
                >
                  <p className="whitespace-pre-wrap text-sm font-medium text-slate-900">
                    {m.message_text}
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">{formatIST(m.created_at)}</span>
                    {m.seen_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Seen
                      </span>
                    ) : (
                      <Button
                        disabled={markingId === m.message_id}
                        onClick={() => void markSeen('message', m.message_id)}
                        className="min-h-[38px] px-3 text-xs"
                      >
                        {markingId === m.message_id ? 'Saving...' : 'Mark seen'}
                      </Button>
                    )}
                  </div>
                </Card>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default Inbox;
