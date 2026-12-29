import type { CheckpostView } from '@shared/types';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import type { AlertRow } from './InactiveFeed';

const CATEGORIES = [
  'Poor network',
  'Unmanned',
  'Device problem',
  'No traffic',
  'Other',
] as const;

type ReasonCategory = (typeof CATEGORIES)[number];

export function InactiveReason() {
  const { alert_id } = useParams<{ alert_id: string }>();
  const navigate = useNavigate();
  const [alert, setAlert] = useState<AlertRow | null>(null);
  const [postName, setPostName] = useState<string>('Checkpost');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<ReasonCategory>('Poor network');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const loadAlert = useCallback(async () => {
    if (!alert_id) {
      setError('Missing alert ID');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [alerts, posts] = await Promise.all([
        api.get<AlertRow[]>('/api/alerts?kind=alert'),
        api.get<CheckpostView[]>('/api/checkposts').catch(() => [] as CheckpostView[]),
      ]);
      const found = alerts.find((a) => a.alert_id === alert_id) ?? null;
      if (!found) {
        setError('Inactive alert not found or not assigned to you.');
        setAlert(null);
      } else {
        setAlert(found);
        const match = found.checkpost_id
          ? posts.find((p) => p.checkpost_id === found.checkpost_id)
          : undefined;
        setPostName(match?.checkpost_name ?? 'Checkpost');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load alert details');
    } finally {
      setLoading(false);
    }
  }, [alert_id]);

  useEffect(() => {
    void loadAlert();
  }, [loadAlert]);

  const trimmedDetails = details.trim();
  const composedNote = trimmedDetails ? `${category}: ${trimmedDetails}` : category;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!alert_id) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const updated = await api.patch<AlertRow>(`/api/alerts/${alert_id}`, {
        seen: true,
        resolved: true,
        resolution_note: composedNote,
      });
      setAlert(updated);
      setSaved(true);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Failed to save resolution note');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <Link
        to="/checking"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Posts &amp; Alerts
      </Link>

      {loading ? (
        <Card className="p-6 text-center text-sm text-slate-600">Loading alert details...</Card>
      ) : error || !alert ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error ?? 'Alert not found'}</p>
          <Button variant="secondary" onClick={() => navigate('/checking')}>
            Return to Posts &amp; Alerts
          </Button>
        </Card>
      ) : saved ? (
        <Card className="space-y-3 border-emerald-300 bg-emerald-50 p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" aria-hidden="true" />
          <h1 className="text-lg font-bold text-slate-900">Alert updated</h1>
          <p className="text-sm text-slate-700">{postName} — reason saved:</p>
          <p className="rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-slate-900">
            {alert.resolution_note ?? composedNote}
          </p>
          <Button onClick={() => navigate('/checking')} className="min-h-[44px] w-full">
            Back to Posts &amp; Alerts
          </Button>
        </Card>
      ) : (
        <Card className="p-4">
          <div className="border-b border-slate-100 pb-3">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-lg font-bold text-slate-900">{postName}</h1>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  alert.resolved_at
                    ? 'border-sky-300 bg-sky-50 text-sky-900'
                    : 'border-amber-400 bg-amber-50 text-amber-950'
                }`}
              >
                {alert.resolved_at ? 'Auto-resolved' : 'Unresolved'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Raised: {formatIST(alert.created_at)}
              {alert.resolved_at ? ` · Resolved: ${formatIST(alert.resolved_at)}` : ''}
            </p>
            {alert.resolution_note && (
              <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                Current note: <strong>{alert.resolution_note}</strong>
              </p>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {submitError && (
              <div
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                role="alert"
              >
                {submitError}
              </div>
            )}

            <fieldset>
              <legend className="text-sm font-semibold text-slate-900">
                Reason category <span className="text-red-600">*</span>
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-2">
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`flex min-h-[44px] items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className={`text-xs ${active ? 'text-slate-200' : 'text-slate-400'}`}>
                        {active ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="block">
              <span className="text-sm font-semibold text-slate-900">
                Additional details (optional)
              </span>
              <textarea
                rows={3}
                maxLength={900}
                placeholder="Briefly describe observations or action taken..."
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </label>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Submitted note: <strong className="text-slate-900">{composedNote}</strong>
            </div>

            <Button type="submit" disabled={submitting} className="min-h-[46px] w-full text-sm font-semibold">
              {submitting ? 'Saving...' : 'Save Reason & Resolve Alert'}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}

export default InactiveReason;
