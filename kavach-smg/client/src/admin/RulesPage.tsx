import type { CustomRule, CustomRuleCategory } from '@shared/types';
import { CheckCircle2, Info, Plus, RefreshCw, Trash2, Zap } from 'lucide-react';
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
  custom_rules: CustomRule[];
  changed_by: string | null;
  changed_at: string;
}

const CATEGORY_META: Record<CustomRuleCategory, { label: string; badgeClass: string }> = {
  prohibited_goods: {
    label: 'Prohibited Goods',
    badgeClass: 'border-red-300 bg-red-50 text-red-900',
  },
  item_limit: {
    label: 'Item Max Limit',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
  },
  general_rule: {
    label: 'General Checkpost Rule',
    badgeClass: 'border-sky-300 bg-sky-50 text-sky-900',
  },
};

function makeRuleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
  const [customRules, setCustomRules] = useState<CustomRule[]>([]);

  // New custom rule draft
  const [showAddRule, setShowAddRule] = useState(false);
  const [draftCategory, setDraftCategory] = useState<CustomRuleCategory>('prohibited_goods');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftMaxLimit, setDraftMaxLimit] = useState('');
  const [draftDescription, setDraftDescription] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const applyRule = useCallback((r: RulesRow, preserveDraftCustom = false) => {
    setRules(r);
    setCashLimit(String(r.cash_limit));
    setGoodsLimit(String(r.goods_limit));
    setPhotoRequired(r.photo_required);
    setInactiveMinutes(String(r.inactive_minutes));
    if (!preserveDraftCustom) {
      setCustomRules(Array.isArray(r.custom_rules) ? r.custom_rules : []);
    }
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

  async function patchRules(
    payload: Partial<
      Pick<
        RulesRow,
        'cash_limit' | 'goods_limit' | 'photo_required' | 'inactive_minutes' | 'custom_rules'
      >
    >,
    notice: string,
    preserveDraftCustom = false
  ) {
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const updated = await api.patch<RulesRow>('/api/rules', payload);
      applyRule(updated, preserveDraftCustom);
      setSaveNotice(notice);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Failed to update rules');
    } finally {
      setSaving(false);
    }
  }

  function handleAddDraftRule() {
    if (!draftTitle.trim()) {
      setSaveError('Enter a title for the custom rule before adding.');
      return;
    }
    setSaveError(null);
    const nextRule: CustomRule = {
      id: makeRuleId(),
      category: draftCategory,
      title: draftTitle.trim(),
      ...(draftMaxLimit.trim() ? { max_limit: draftMaxLimit.trim() } : {}),
      description: draftDescription.trim(),
      active: true,
    };
    setCustomRules((prev) => [...prev, nextRule]);
    setDraftTitle('');
    setDraftMaxLimit('');
    setDraftDescription('');
    setShowAddRule(false);
    setSaveNotice('Rule added to draft — click "Save Rules" to publish to all checkposts.');
  }

  function toggleCustomRule(id: string) {
    setCustomRules((prev) =>
      prev.map((rule) => (rule.id === id ? { ...rule, active: !rule.active } : rule))
    );
  }

  function removeCustomRule(id: string) {
    setCustomRules((prev) => prev.filter((rule) => rule.id !== id));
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
        custom_rules: customRules,
      },
      'All rules (including custom enforcement rules) saved and published to checkposts.'
    );
  }

  const changedByLabel = rules?.changed_by
    ? (usersById[rules.changed_by]?.full_name ?? 'Admin')
    : 'System default';

  const activeCustomCount = customRules.filter((r) => r.active).length;

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#162B3A]">
            Dynamic Monitoring Rules
          </h1>
          <p className="mt-0.5 text-sm text-[#5B7080]">
            Adjust alert thresholds, mandatory clear-check photos, heartbeat timers, and custom
            enforcement rules reflected on all checkpost officers&apos; screens.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadRules()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl bg-[#E4EFF7] px-4 py-3 text-xs leading-relaxed text-[#163244]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#163244]" aria-hidden="true" />
        <p>
          <strong>Advisory thresholds only:</strong> Cash, goods, and custom item rules raise
          guidance flags for review. An authorised officer confirms every hold, seizure, or
          violation.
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

          <Card className="space-y-5 p-5">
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

            <div className="rounded-2xl bg-[#FDF1D6]/75 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <label htmlFor="inactive-minutes-input" className="text-sm font-semibold text-[#162B3A]">
                    Inactive alert timeout (minutes)
                  </label>
                  <p className="mt-0.5 text-xs text-[#5B7080]">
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
                        'Inactive timeout set to 1 minute (demo mode).',
                        true
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-[#C99A2E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#B38620] disabled:opacity-50"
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
                        'Inactive timeout reset to 30 minutes (default).',
                        true
                      )
                    }
                    className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#163244] shadow-xs hover:bg-[#F4F8F9] disabled:opacity-50"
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

            <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F4F8F9] p-4">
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
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  photoRequired
                    ? 'bg-[#146C43] text-white'
                    : 'bg-white text-[#5B7080] shadow-xs hover:bg-[#EEF3F5]'
                }`}
              >
                {photoRequired ? 'ON' : 'OFF'}
              </button>
            </div>
          </Card>

          {/* Upgrade 3: Custom Enforcement Rules */}
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Custom Enforcement Rules ({activeCustomCount} active / {customRules.length} total)
                </h2>
                <p className="text-xs text-slate-600">
                  Define prohibited goods, maximum item quantities, and general instructions shown
                  to all field officers in the checkpost Rules drawer.
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => setShowAddRule((prev) => !prev)}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {showAddRule ? 'Close Form' : 'Add Rule'}
              </Button>
            </div>

            {showAddRule && (
              <div className="space-y-3 rounded-2xl bg-[#F4F8F9] p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-[#5B7080]">Rule category *</span>
                    <select
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value as CustomRuleCategory)}
                      className="mt-1.5 w-full rounded-full border border-transparent bg-white px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:outline-none"
                    >
                      <option value="prohibited_goods">Prohibited Goods</option>
                      <option value="item_limit">Item Max Limit</option>
                      <option value="general_rule">General Checkpost Rule</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">
                      Max limit {draftCategory === 'item_limit' ? '(e.g. 2 bottles / 5 packets)' : '(optional)'}
                    </span>
                    <Input
                      placeholder={
                        draftCategory === 'item_limit'
                          ? 'e.g. 2 litres / 5 sarees'
                          : 'Optional limit'
                      }
                      value={draftMaxLimit}
                      onChange={(e) => setDraftMaxLimit(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-slate-700">Rule title *</span>
                    <Input
                      placeholder={
                        draftCategory === 'prohibited_goods'
                          ? 'e.g. Unbilled Bulk Liquor / Narcotics / Freebie Sarees'
                          : draftCategory === 'item_limit'
                            ? 'e.g. Indian-Made Foreign Liquor (IMFL)'
                            : 'e.g. Verify billbook for commercial goods vehicles'
                      }
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="mt-1 text-xs"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-slate-700">Description / instruction</span>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="Details officers should check before deciding to hold or seize..."
                      value={draftDescription}
                      onChange={(e) => setDraftDescription(e.target.value)}
                      className="mt-1.5 w-full rounded-2xl border border-transparent bg-white px-4 py-2.5 text-xs text-[#162B3A] placeholder:text-[#7C909E] focus:border-[#C99A2E] focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/30"
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setShowAddRule(false)} className="text-xs">
                    Cancel
                  </Button>
                  <Button type="button" onClick={handleAddDraftRule} className="text-xs">
                    Add to Rules List
                  </Button>
                </div>
              </div>
            )}

            {customRules.length === 0 ? (
              <p className="rounded-2xl bg-[#F4F8F9] p-6 text-center text-xs text-[#5B7080]">
                No custom enforcement rules configured yet. Click &ldquo;+ Add Rule&rdquo; to add
                prohibited goods, item limits, or checkpost guidelines.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {customRules.map((rule) => {
                  const meta = CATEGORY_META[rule.category];
                  return (
                    <li
                      key={rule.id}
                      className={`rounded-2xl bg-[#F4F8F9] p-4 transition-opacity ${
                        rule.active ? '' : 'opacity-60'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-sm font-bold text-slate-900">{rule.title}</span>
                            {rule.max_limit && (
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                                Max: {rule.max_limit}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                rule.active
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {rule.active ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          {rule.description && (
                            <p className="text-xs leading-relaxed text-slate-600">
                              {rule.description}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleCustomRule(rule.id)}
                            className="rounded-full bg-white px-3 py-1 text-xs font-medium text-[#163244] shadow-xs hover:bg-[#EEF3F5]"
                          >
                            {rule.active ? 'Pause' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCustomRule(rule.id)}
                            className="rounded-md border border-red-200 bg-white p-1.5 text-red-700 hover:bg-red-50"
                            aria-label={`Remove rule ${rule.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-5 py-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
            <p className="text-xs text-[#7C909E]">
              Last changed: <strong className="tabular-nums text-[#162B3A]">{formatIST(rules?.changed_at)}</strong>{' '}
              by <strong className="text-[#162B3A]">{changedByLabel}</strong>
            </p>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Rules'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export default RulesPage;
