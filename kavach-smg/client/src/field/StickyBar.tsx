import type { CustomRule, CustomRuleCategory } from '@shared/types';
import {
  BookOpen,
  CalendarClock,
  Clock,
  HeartPulse,
  Lock,
  LogOut,
  QrCode,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../shared/api';
import { useAuth, type ActiveAssignment } from '../shared/auth';
import { formatIST } from '../shared/formatIST';
import { getQueuedInspections, subscribeQueueChange } from './offline/queue';
import {
  startOfflineSyncLoop,
  subscribeSyncStatus,
  type SyncStatus,
} from './offline/sync';
import QrModal from './QrModal';

interface OfficerAssignmentRow extends ActiveAssignment {
  is_manual?: boolean;
  is_active?: boolean;
}

const istDateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
});

function formatIstDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return istDateOnlyFormatter.format(date);
}

function formatShiftCountdown(
  shiftStartIso: string,
  shiftEndIso: string,
  nowMs: number
): { label: string; badgeClass: string } | null {
  const startMs = new Date(shiftStartIso).getTime();
  const endMs = new Date(shiftEndIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return null;

  const formatHm = (ms: number) => {
    const totalMinutes = Math.max(0, Math.ceil(ms / 60_000));
    const h = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const m = String(totalMinutes % 60).padStart(2, '0');
    return `${h}h ${m}m`;
  };

  if (nowMs < startMs) {
    return {
      label: `Shift starts in ${formatHm(startMs - nowMs)}`,
      badgeClass: 'border-sky-400/60 bg-sky-500/20 text-sky-200',
    };
  }
  const remainingMs = endMs - nowMs;
  if (remainingMs <= 0) {
    return {
      label: 'Shift ended',
      badgeClass: 'border-red-400 bg-red-600/35 text-red-100',
    };
  }
  if (remainingMs < 30 * 60_000) {
    return {
      label: `Shift ends in ${formatHm(remainingMs)}`,
      badgeClass: 'border-amber-400 bg-amber-500/30 text-amber-100',
    };
  }
  return {
    label: `Shift ends in ${formatHm(remainingMs)}`,
    badgeClass: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
  };
}

interface FieldRulesSnapshot {
  cash_limit: number;
  goods_limit: number;
  photo_required: boolean;
  inactive_minutes: number;
  custom_rules?: CustomRule[];
}

const RULE_CATEGORY_LABEL: Record<CustomRuleCategory, { label: string; className: string }> = {
  prohibited_goods: {
    label: 'Prohibited Goods',
    className: 'border-red-300 bg-red-50 text-red-900',
  },
  item_limit: {
    label: 'Item Max Limit',
    className: 'border-amber-300 bg-amber-50 text-amber-950',
  },
  general_rule: {
    label: 'General Rule',
    className: 'border-sky-300 bg-sky-50 text-sky-900',
  },
};

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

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
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesSnapshot, setRulesSnapshot] = useState<FieldRulesSnapshot | null>(null);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleRows, setScheduleRows] = useState<OfficerAssignmentRow[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [beating, setBeating] = useState(false);
  const [beatStatus, setBeatStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true);
    setScheduleError(null);
    try {
      const list = await api.get<OfficerAssignmentRow[]>('/api/assignments');
      const active = list
        .filter((s) => s.is_active !== false)
        .sort((a, b) => new Date(a.shift_start).getTime() - new Date(b.shift_start).getTime());
      setScheduleRows(active);
    } catch (err) {
      setScheduleError(
        err instanceof ApiError ? err.message : 'Unable to load upcoming schedule right now'
      );
    } finally {
      setScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!scheduleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScheduleOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scheduleOpen]);

  const countdown = assignment
    ? formatShiftCountdown(assignment.shift_start, assignment.shift_end, nowMs)
    : null;

  const upcomingShifts = scheduleRows.filter((s) => new Date(s.shift_end).getTime() >= nowMs);
  const nextDailyShift =
    upcomingShifts.find((s) => new Date(s.shift_start).getTime() > nowMs) ??
    upcomingShifts[0] ??
    null;
  const referencePostId = assignment?.checkpost_id ?? upcomingShifts[0]?.checkpost_id ?? null;
  const nextRotationShift = referencePostId
    ? (upcomingShifts.find(
        (s) => s.checkpost_id !== referencePostId && new Date(s.shift_start).getTime() > nowMs
      ) ?? null)
    : null;

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    setRulesError(null);
    try {
      const data = await api.get<FieldRulesSnapshot>('/api/rules');
      setRulesSnapshot(data);
    } catch (err) {
      setRulesError(err instanceof ApiError ? err.message : 'Unable to load rules right now');
    } finally {
      setRulesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  useEffect(() => {
    if (!rulesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRulesOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rulesOpen]);

  const activeCustomRules = (rulesSnapshot?.custom_rules ?? []).filter((r) => r.active);
  const prohibitedRules = activeCustomRules.filter((r) => r.category === 'prohibited_goods');
  const itemLimitRules = activeCustomRules.filter((r) => r.category === 'item_limit');
  const generalRules = activeCustomRules.filter((r) => r.category === 'general_rule');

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
              {countdown && (
                <span
                  className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${countdown.badgeClass}`}
                >
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {countdown.label}
                </span>
              )}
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

            <button
              type="button"
              onClick={() => {
                setRulesOpen(true);
                if (online) void loadRules();
              }}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Rules</span>
              <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-slate-950 tabular-nums">
                {activeCustomRules.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScheduleOpen(true);
                setNowMs(Date.now());
                if (online) void loadSchedule();
              }}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>My Schedule</span>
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

      {rulesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="active-rules-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRulesOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h2 id="active-rules-title" className="text-base font-bold text-slate-900">
                  Active Checkpost Rules
                </h2>
                <p className="text-xs text-slate-600">
                  Advisory thresholds &amp; enforcement guidelines from Admin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                aria-label="Close rules drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {rulesLoading && !rulesSnapshot ? (
                <p className="py-6 text-center text-slate-600">Loading active rules...</p>
              ) : rulesError && !rulesSnapshot ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-center text-red-800">
                  {rulesError}
                </div>
              ) : rulesSnapshot ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-500">Cash limit</p>
                      <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                        ₹{inr.format(rulesSnapshot.cash_limit)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-500">Goods limit</p>
                      <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                        ₹{inr.format(rulesSnapshot.goods_limit)}
                      </p>
                    </div>
                    <div className="col-span-2 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <span className="text-slate-600">Photo required for clear checks</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rulesSnapshot.photo_required
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {rulesSnapshot.photo_required ? 'ON' : 'OFF'}
                      </span>
                    </div>
                  </div>

                  {activeCustomRules.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-slate-600">
                      No custom prohibited goods, item limits, or general rules are active right
                      now.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {[
                        { key: 'prohibited_goods' as const, items: prohibitedRules },
                        { key: 'item_limit' as const, items: itemLimitRules },
                        { key: 'general_rule' as const, items: generalRules },
                      ]
                        .filter((g) => g.items.length > 0)
                        .map((group) => {
                          const meta = RULE_CATEGORY_LABEL[group.key];
                          return (
                            <section key={group.key} className="space-y-2">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${meta.className}`}
                              >
                                {meta.label} ({group.items.length})
                              </span>
                              <ul className="space-y-2">
                                {group.items.map((rule) => (
                                  <li
                                    key={rule.id}
                                    className="rounded-lg border border-slate-200 bg-white p-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="font-bold text-slate-900">{rule.title}</p>
                                      {rule.max_limit && (
                                        <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-950">
                                          Max: {rule.max_limit}
                                        </span>
                                      )}
                                    </div>
                                    {rule.description && (
                                      <p className="mt-1 leading-relaxed text-slate-600">
                                        {rule.description}
                                      </p>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </section>
                          );
                        })}
                    </div>
                  )}

                  <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-950">
                    Thresholds are advisory guidance. Confirm every hold or seizure based on
                    verified facts on the ground.
                  </p>
                </>
              ) : null}
            </div>

            <div className="border-t border-slate-200 bg-slate-50 p-3">
              <button
                type="button"
                onClick={() => setRulesOpen(false)}
                className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Close Rules
              </button>
            </div>
          </div>
        </div>
      )}

      {scheduleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-schedule-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setScheduleOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h2 id="my-schedule-title" className="text-base font-bold text-slate-900">
                  My Schedule &amp; Advance Notice
                </h2>
                <p className="text-xs text-slate-600">
                  All times shown in IST (Asia/Kolkata)
                </p>
              </div>
              <div className="flex items-center gap-1">
                {online && (
                  <button
                    type="button"
                    disabled={scheduleLoading}
                    onClick={() => void loadSchedule()}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50"
                    aria-label="Refresh schedule"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${scheduleLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScheduleOpen(false)}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                  aria-label="Close schedule modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {scheduleLoading && scheduleRows.length === 0 ? (
                <p className="py-6 text-center text-slate-600">Loading your upcoming shifts...</p>
              ) : scheduleError && scheduleRows.length === 0 ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-center text-red-800">
                  {scheduleError}
                </div>
              ) : (
                <>
                  {/* Card 1: Next Daily Shift */}
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                      Next Daily Shift
                    </p>
                    {nextDailyShift ? (
                      <div className="mt-1 space-y-0.5">
                        <p className="text-sm font-bold text-slate-900">
                          {nextDailyShift.checkpost_name}
                        </p>
                        <p className="font-medium text-slate-700">
                          {formatIST(nextDailyShift.shift_start)} —{' '}
                          {formatIST(nextDailyShift.shift_end)}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 text-slate-600">No upcoming shift scheduled yet.</p>
                    )}
                  </div>

                  {/* Card 2: Next Week's Checkpost Rotation */}
                  <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                      Next Week&apos;s Checkpost Rotation
                    </p>
                    {nextRotationShift ? (
                      <p className="mt-1 text-xs font-semibold text-slate-900">
                        Next Week Rotation: Moves to{' '}
                        <span className="font-bold text-amber-950">
                          {nextRotationShift.checkpost_name}
                        </span>{' '}
                        on {formatIstDateOnly(nextRotationShift.shift_start)}
                      </p>
                    ) : (
                      <p className="mt-1 text-slate-700">
                        No checkpost rotation scheduled yet beyond your current post.
                      </p>
                    )}
                  </div>

                  <section className="space-y-2">
                    <p className="font-bold text-slate-900">
                      All Upcoming Shifts ({upcomingShifts.length})
                    </p>
                    {upcomingShifts.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-slate-600">
                        No upcoming active shifts assigned.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {upcomingShifts.map((s) => (
                          <li
                            key={s.assignment_id}
                            className="rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">{s.checkpost_name}</span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  s.is_manual
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                                    : 'border-slate-300 bg-slate-100 text-slate-700'
                                }`}
                              >
                                {s.is_manual ? 'Manual' : 'Auto'}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600">
                              {formatIST(s.shift_start)} — {formatIST(s.shift_end)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </div>

            <div className="border-t border-slate-200 bg-slate-50 p-3">
              <button
                type="button"
                onClick={() => setScheduleOpen(false)}
                className="w-full rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Close Schedule
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default StickyBar;
