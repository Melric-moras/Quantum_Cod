import { CheckCircle2, Info, RefreshCw, Zap } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import type { StaffUser } from './PostDrawer';

interface RulesRow {
  rule_id: number;
  cash_limit: number;
  goods_limit: number;
  photo_required: boolean;
  inactive_minutes: number;
  changed_by: string | null;
  changed_at: string;
}

export function RulesPage() {
  const [rules, setRules] = useState<RulesRow | null>(null);
  const [usersById, setUsersById] = useState<Record<string, StaffUser>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cashLimit, setCashLimit] = useState('50000');
  const [goodsLimit, setGoodsLimit] = useState('10000');
  const [photoRequired, setPhotoRequired] = useState(false);
  const [inactiveMinutes, setInactiveMinutes] = useState('30');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const applyRule = useCallback((r: RulesRow) => {
    setRules(r);
    setCashLimit(String(r.cash_limit));
    setGoodsLimit(String(r.goods_limit));
    setPhotoRequired(r.photo_required);
    setInactiveMinutes(String(r.inactive_minutes));
  }, []);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ruleData, userList] = await Promise.all([
        api.get<RulesRow>('/api/rules'),
        api.get<StaffUser[]>('/api/users').catch(() => [] as StaffUser[]),
      ]);
      applyRule(ruleData);
      const map: Record<string, StaffUser> = {};
      for (const u of userList) map[u.user_id] = u;
      setUsersById(map);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load rules');
    } finally {
      setLoading(false);
    }
  }, [applyRule]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  async function patchRules(payload: Partial<Pick<RulesRow, 'cash_limit' | 'goods_limit' | 'photo_required' | 'inactive_minutes'>>, notice: string) {
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const updated = await api.patch<RulesRow>('/api/rules', payload);
      applyRule(updated);
      setSaveNotice(notice);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Failed to update rules');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cash = Number(cashLimit);
    const goods = Number(goodsLimit);
    const inactive = Number(inactiveMinutes);

    if (!Number.isFinite(cash) || cash < 0) {
      setSaveError('Cash limit must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(goods) || goods < 0) {
      setSaveError('Goods limit must be 0 or greater.');
      return;
    }
    if (!Number.isInteger(inactive) || inactive < 1 || inactive > 240) {
      setSaveError('Inactive minutes must be an integer between 1 and 240.');
      return;
    }

    await patchRules(
      {
        cash_limit: cash,
        goods_limit: goods,
        photo_required: photoRequired,
        inactive_minutes: inactive,
      },
      'Rules saved and audited.'
    );
  }

  const changedByLabel = rules?.changed_by
    ? (usersById[rules.changed_by]?.full_name ?? 'Admin')
    : 'System default';

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Dynamic Monitoring Rules</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Adjust alert thresholds, mandatory clear-check photos, and heartbeat inactivity timers.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadRules()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
        <p>
          <strong>Advisory thresholds only:</strong> Cash and goods limits raise warning flags for
          review. An authorised officer confirms every hold, seizure, or violation.
        </p>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-600">Loading rules...</Card>
      ) : error ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadRules()}>
            Retry
          </Button>
        </Card>
      ) : (
        <Card className="p-5">
          <form onSubmit={handleSubmit} className="space-y-5">
            {saveError && (
              <div
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                role="alert"
              >
                {saveError}
              </div>
            )}

            {saveNotice && (
              <div
                className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{saveNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-semibold text-slate-800">Cash limit (₹)</span>
                <p className="text-xs text-slate-500">Default: ₹50,000. Raises over_cash_limit flag.</p>
                <Input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={cashLimit}
                  onChange={(e) => setCashLimit(e.target.value)}
                  className="mt-1.5 font-mono"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-800">Goods limit (₹)</span>
                <p className="text-xs text-slate-500">Default: ₹10,000. Raises over_goods_limit flag.</p>
                <Input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={goodsLimit}
                  onChange={(e) => setGoodsLimit(e.target.value)}
                  className="mt-1.5 font-mono"
                />
              </label>
            </div>

            <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <label htmlFor="inactive-minutes-input" className="text-sm font-semibold text-slate-900">
                    Inactive alert timeout (minutes)
                  </label>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Range 1–240 min (default 30). Active posts silent past this threshold turn amber
                    and alert assigned checking officers.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void patchRules(
                        { inactive_minutes: 1 },
                        'Inactive timeout set to 1 minute (demo mode).'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-amber-600 bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                    1 (demo)
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void patchRules(
                        { inactive_minutes: 30 },
                        'Inactive timeout reset to 30 minutes (default).'
                      )
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    30 (default)
                  </button>
                </div>
              </div>
              <Input
                id="inactive-minutes-input"
                required
                type="number"
                min={1}
                max={240}
                step={1}
                value={inactiveMinutes}
                onChange={(e) => setInactiveMinutes(e.target.value)}
                className="mt-3 max-w-[180px] bg-white font-mono"
              />
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Require photo for &ldquo;clear&rdquo; checks
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Hold and seized inspections always require a photo. When ON, clear checks also
                  require photo_id.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={photoRequired}
                onClick={() => setPhotoRequired((prev) => !prev)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  photoRequired
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {photoRequired ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Last changed: <strong className="text-slate-700">{formatIST(rules?.changed_at)}</strong>{' '}
                by <strong className="text-slate-700">{changedByLabel}</strong>
              </p>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Rules'}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

export default RulesPage;
