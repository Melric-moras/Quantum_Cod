import type { CheckpostView, TipStatus } from '@shared/types';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api, resolveAssetUrl } from '../shared/api';

interface TipRow {
  tip_id: string;
  tip_text: string;
  vehicle_no: string | null;
  checkpost_id: string | null;
  photo_id: string | null;
  photo_url: string | null;
  tip_status: TipStatus;
  created_at: string;
}

const utcDayFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  dateStyle: 'medium',
});

function formatUtcDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return utcDayFormatter.format(date);
}

const STATUS_META: Record<TipStatus, { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-[#FDF1D6] text-[#9A6300]' },
  reviewed: { label: 'Reviewed', className: 'bg-[#E4EFF7] text-[#163244]' },
  actioned: { label: 'Actioned', className: 'bg-[#E2F5EA] text-[#146C43]' },
};

const ALL_STATUSES: TipStatus[] = ['new', 'reviewed', 'actioned'];

export function TipsInbox() {
  const [tips, setTips] = useState<TipRow[]>([]);
  const [postNames, setPostNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | TipStatus>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const loadTips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tipRows, posts] = await Promise.all([
        api.get<TipRow[]>('/api/tips'),
        api.get<CheckpostView[]>('/api/checkposts').catch(() => [] as CheckpostView[]),
      ]);
      setTips(tipRows);
      const map: Record<string, string> = {};
      for (const p of posts) {
        map[p.checkpost_id] = p.checkpost_name;
      }
      setPostNames(map);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load anonymous tips');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTips();
  }, [loadTips]);

  useEffect(() => {
    if (!previewUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewUrl]);

  async function updateStatus(tipId: string, tip_status: TipStatus) {
    setUpdatingId(tipId);
    setActionError(null);
    try {
      const updated = await api.patch<TipRow>(`/api/tips/${tipId}`, { tip_status });
      setTips((prev) => prev.map((t) => (t.tip_id === tipId ? updated : t)));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update tip status');
    } finally {
      setUpdatingId(null);
    }
  }

  const counts: Record<'all' | TipStatus, number> = {
    all: tips.length,
    new: tips.filter((t) => t.tip_status === 'new').length,
    reviewed: tips.filter((t) => t.tip_status === 'reviewed').length,
    actioned: tips.filter((t) => t.tip_status === 'actioned').length,
  };

  const filtered = filter === 'all' ? tips : tips.filter((t) => t.tip_status === filter);

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#162B3A]">
            Anonymous Tips Inbox
          </h1>
          <p className="mt-0.5 text-sm text-[#5B7080]">
            Admin-only triage. Sender identity, EXIF metadata, and exact timestamps are not stored
            by the app.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadTips()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div
        className="inline-flex flex-wrap gap-1 rounded-full bg-white p-1 shadow-[0_4px_20px_rgba(15,35,50,0.05)]"
        role="tablist"
        aria-label="Filter tips by status"
      >
        {(['all', 'new', 'reviewed', 'actioned'] as const).map((key) => {
          const active = filter === key;
          const label = key === 'all' ? 'All' : STATUS_META[key].label;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#163244] text-white'
                  : 'text-[#5B7080] hover:text-[#162B3A]'
              }`}
            >
              {label} ({counts[key]})
            </button>
          );
        })}
      </div>

      {actionError && (
        <div
          className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <Card className="p-6 text-center text-sm text-slate-600">Loading anonymous tips...</Card>
      ) : error ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadTips()}>
            Retry
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-medium text-slate-800">
            {tips.length === 0 ? 'No anonymous tips received yet.' : 'No tips match this filter.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((tip) => {
            const meta = STATUS_META[tip.tip_status];
            const isUpdating = updatingId === tip.tip_id;
            const postLabel = tip.checkpost_id
              ? (postNames[tip.checkpost_id] ?? 'Assigned checkpost')
              : null;

            return (
              <Card key={tip.tip_id} className="p-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        UTC day: {formatUtcDay(tip.created_at)}
                      </span>
                      {tip.vehicle_no && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800">
                          {tip.vehicle_no}
                        </span>
                      )}
                      {postLabel && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {postLabel}
                        </span>
                      )}
                    </div>

                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-900">
                      {tip.tip_text}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-xs font-medium text-slate-600">Status:</span>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Update tip status">
                        {ALL_STATUSES.map((status) => {
                          const selected = tip.tip_status === status;
                          return (
                            <button
                              key={status}
                              type="button"
                              disabled={isUpdating || selected}
                              onClick={() => void updateStatus(tip.tip_id, status)}
                              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                                selected
                                  ? 'bg-[#163244] text-white'
                                  : 'bg-[#EEF3F5] text-[#5B7080] hover:bg-[#DCE5E9] disabled:opacity-50'
                              }`}
                            >
                              {STATUS_META[status].label}
                            </button>
                          );
                        })}
                      </div>
                      {isUpdating && <span className="text-xs text-slate-500">Saving...</span>}
                    </div>
                  </div>

                  {tip.photo_url && (
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(resolveAssetUrl(tip.photo_url))}
                      className="group relative h-28 w-full shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-24 sm:w-28"
                      aria-label="Open tip photo preview"
                    >
                      <img
                        src={resolveAssetUrl(tip.photo_url) ?? undefined}
                        alt="Submitted tip attachment (EXIF stripped)"
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Tip photo preview"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewUrl(null);
          }}
        >
          <div className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl bg-white p-2 shadow-[0_12px_40px_rgba(15,35,50,0.3)]">
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-slate-900/80 p-1.5 text-white hover:bg-slate-900"
              aria-label="Close photo preview"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewUrl}
              alt="Full-size tip attachment"
              className="max-h-[82vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default TipsInbox;
