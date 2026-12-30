import type { CheckpostView, Result } from '@shared/types';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CarFront,
  Clock,
  Download,
  IndianRupee,
  LayoutGrid,
  MapPin,
  Printer,
  RefreshCw,
  Search,
  Table as TableIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import type { CaseRow } from './CaseDrawer';
import { formatINR } from './StatsBar';
import CheckpostReportDrawer from './reports/CheckpostReportDrawer';
import { HorizontalMixBars, ResultBadge, StackedTrafficChart } from './reports/ReportCharts';
import {
  buildTimeBuckets,
  computeCheckpostRollups,
  computeReasonMix,
  computeVehicleMix,
  exportCasesCsv,
  exportInspectionsCsv,
  getInspectionCash,
  getIstTodayKey,
  getRangeSummaryLabel,
  matchesShiftWindow,
  sanitizeCsvCell,
  shiftDateKey,
  shouldUseHourlyBuckets,
  sortCheckpostRollups,
  toIstDateKey,
  type DatePreset,
  type ReportInspectionRow,
  type ShiftWindow,
  type SortOption,
} from './reports/reportUtils';

export { sanitizeCsvCell };

const DATE_PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'last_24h', label: 'Last 24h' },
  { key: 'last_7d', label: 'Last 7 Days' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

const SHIFT_WINDOWS: Array<{ key: ShiftWindow; label: string }> = [
  { key: 'all', label: 'All Hours' },
  { key: 'morning', label: 'Morning (06:00–14:00)' },
  { key: 'evening', label: 'Evening (14:00–22:00)' },
  { key: 'night', label: 'Night (22:00–06:00)' },
];

const RESULT_FILTERS: Array<{ key: 'all' | Result; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'clear', label: 'Clear' },
  { key: 'emergency', label: 'Emergency' },
  { key: 'seized', label: 'Seized' },
];

const PRINT_STYLES = `
@media print {
  @page { size: A4 landscape; margin: 12mm; }
  body { background: #ffffff !important; color: #000000 !important; }
  .print-only { display: block !important; }
  .print-show-block { display: block !important; }
  .print-break-avoid { break-inside: avoid; page-break-inside: avoid; }
  thead { display: table-header-group; }
  table { border-collapse: collapse !important; width: 100% !important; }
  th, td { border: 1px solid #cbd5e1 !important; padding: 4px 6px !important; font-size: 10px !important; }
}
`;

export function ReportsPage() {
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [inspections, setInspections] = useState<ReportInspectionRow[]>([]);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [shiftWindow, setShiftWindow] = useState<ShiftWindow>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [postFilter, setPostFilter] = useState('all');
  const [stationFilter, setStationFilter] = useState('all');

  // Checkpost overview controls
  const [postSearch, setPostSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('violations');
  const [postView, setPostView] = useState<'cards' | 'table'>('cards');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  // Bottom district logs controls
  const [logTab, setLogTab] = useState<'cases' | 'inspections'>('cases');
  const [logSearch, setLogSearch] = useState('');
  const [logResult, setLogResult] = useState<'all' | Result>('all');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [postList, inspList, caseList] = await Promise.all([
        api.get<CheckpostView[]>('/api/checkposts'),
        api.get<ReportInspectionRow[]>('/api/inspections'),
        api.get<CaseRow[]>('/api/cases'),
      ]);
      setPosts(postList);
      setInspections(inspList);
      setCases(caseList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const today = getIstTodayKey();
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'last_24h') {
      setFromDate(shiftDateKey(today, -1));
      setToDate(today);
    } else if (preset === 'last_7d') {
      setFromDate(shiftDateKey(today, -6));
      setToDate(today);
    } else if (preset === 'all') {
      setFromDate('');
      setToDate('');
    }
  };

  const stationByPostId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of posts) map[p.checkpost_id] = p.station_name ?? 'Unknown';
    return map;
  }, [posts]);

  const stations = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      if (p.station_name) set.add(p.station_name);
    }
    return Array.from(set).sort();
  }, [posts]);

  const cutoff24hMs = useMemo(() => {
    if (datePreset !== 'last_24h') return null;
    return Date.now() - 24 * 60 * 60 * 1000;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datePreset, inspections]);

  const matchesFilters = useCallback(
    (checkpostId: string, isoTimestamp: string) => {
      if (postFilter !== 'all' && checkpostId !== postFilter) return false;
      if (stationFilter !== 'all' && stationByPostId[checkpostId] !== stationFilter) return false;
      if (!matchesShiftWindow(isoTimestamp, shiftWindow)) return false;

      if (cutoff24hMs !== null) {
        const t = new Date(isoTimestamp).getTime();
        if (Number.isNaN(t) || t < cutoff24hMs) return false;
      } else if (fromDate || toDate) {
        const day = toIstDateKey(isoTimestamp);
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
      }
      return true;
    },
    [postFilter, stationFilter, shiftWindow, cutoff24hMs, fromDate, toDate, stationByPostId]
  );

  const filteredInspections = useMemo(
    () => inspections.filter((i) => matchesFilters(i.checkpost_id, i.inspected_at)),
    [inspections, matchesFilters]
  );

  const filteredCases = useMemo(
    () => cases.filter((c) => matchesFilters(c.inspection.checkpost_id, c.inspection.inspected_at)),
    [cases, matchesFilters]
  );

  const scopedPosts = useMemo(
    () =>
      posts.filter((p) => {
        if (postFilter !== 'all' && p.checkpost_id !== postFilter) return false;
        if (stationFilter !== 'all' && (p.station_name ?? 'Unknown') !== stationFilter) return false;
        return true;
      }),
    [posts, postFilter, stationFilter]
  );

  const summary = useMemo(() => {
    let entries = 0;
    let exits = 0;
    let clearCount = 0;
    let emergencyCount = 0;
    let legacyHoldCount = 0;
    let seizedCount = 0;
    let seizedCash = 0;

    for (const i of filteredInspections) {
      if (i.movement === 'entry') entries += 1;
      else if (i.movement === 'exit') exits += 1;

      if (i.result === 'clear') clearCount += 1;
      else if (i.result === 'emergency') emergencyCount += 1;
      else if (i.result === 'hold') legacyHoldCount += 1;
      else if (i.result === 'seized') {
        seizedCount += 1;
        const rejected = i.cases.some((c) => c.approval_status === 'rejected');
        if (!rejected) {
          seizedCash += getInspectionCash(i);
        }
      }
    }

    const total = filteredInspections.length;
    const violations = seizedCount + emergencyCount + legacyHoldCount;
    const flagRate = total > 0 ? Math.round((violations / total) * 100) : 0;
    const cashCases = filteredCases.filter((c) => {
      if (c.approval_status === 'rejected') return false;
      if (c.reason === 'cash') return true;
      return c.inspection.cash_goods.some((cg) => (cg.cash_amount ?? 0) > 0);
    }).length;
    const pendingApprovals = filteredCases.filter((c) => c.approval_status === 'pending').length;

    return {
      total,
      entries,
      exits,
      clearCount,
      emergencyCount,
      legacyHoldCount,
      seizedCount,
      violations,
      flagRate,
      seizedCash,
      cashCases,
      pendingApprovals,
    };
  }, [filteredInspections, filteredCases]);

  const allRollups = useMemo(
    () => computeCheckpostRollups(scopedPosts, filteredInspections, filteredCases),
    [scopedPosts, filteredInspections, filteredCases]
  );

  const reportingPostsCount = useMemo(
    () => allRollups.filter((r) => r.total > 0).length,
    [allRollups]
  );

  const visibleRollups = useMemo(() => {
    const q = postSearch.trim().toLowerCase();
    const matched = q
      ? allRollups.filter((r) => {
        const hay = `${r.checkpost_name} ${r.station_name ?? ''} ${r.taluk}`.toLowerCase();
        return hay.includes(q);
      })
      : allRollups;
    return sortCheckpostRollups(matched, sortBy);
  }, [allRollups, postSearch, sortBy]);

  const useHourly = useMemo(
    () => shouldUseHourlyBuckets(datePreset, fromDate, toDate, filteredInspections),
    [datePreset, fromDate, toDate, filteredInspections]
  );

  const timeBuckets = useMemo(
    () => buildTimeBuckets(filteredInspections, useHourly, fromDate, toDate),
    [filteredInspections, useHourly, fromDate, toDate]
  );

  const vehicleMix = useMemo(() => computeVehicleMix(filteredInspections), [filteredInspections]);
  const reasonMix = useMemo(() => computeReasonMix(filteredCases), [filteredCases]);

  const rangeLabel = useMemo(
    () => getRangeSummaryLabel(datePreset, fromDate, toDate, shiftWindow),
    [datePreset, fromDate, toDate, shiftWindow]
  );

  // Selected checkpost drawer data
  const selectedRollup = useMemo(
    () => (selectedPostId ? allRollups.find((r) => r.checkpost_id === selectedPostId) ?? null : null),
    [allRollups, selectedPostId]
  );
  const selectedPostInspections = useMemo(
    () =>
      selectedPostId ? filteredInspections.filter((i) => i.checkpost_id === selectedPostId) : [],
    [filteredInspections, selectedPostId]
  );
  const selectedPostCases = useMemo(
    () =>
      selectedPostId
        ? filteredCases.filter((c) => c.inspection.checkpost_id === selectedPostId)
        : [],
    [filteredCases, selectedPostId]
  );

  // Bottom district logs filtered by tab inline toolbar
  const tableCases = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return filteredCases.filter((c) => {
      if (logResult !== 'all') {
        if (logResult === 'emergency') {
          if (c.inspection.result !== 'emergency' && c.inspection.result !== 'hold') return false;
        } else if (c.inspection.result !== logResult) {
          return false;
        }
      }
      if (q) {
        const hay = `${c.case_no} ${c.vehicle_no} ${c.checkpost_name} ${c.inspection.officer_name} ${c.reason} ${c.inspection.source ?? ''} ${c.inspection.destination ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filteredCases, logSearch, logResult]);

  const tableInspections = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return filteredInspections.filter((i) => {
      if (logResult !== 'all') {
        if (logResult === 'emergency') {
          if (i.result !== 'emergency' && i.result !== 'hold') return false;
        } else if (i.result !== logResult) {
          return false;
        }
      }
      if (q) {
        const hay = `${i.vehicle_no} ${i.checkpost_name} ${i.officer_name} ${i.source ?? ''} ${i.destination ?? ''} ${i.vehicle_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filteredInspections, logSearch, logResult]);

  function handleExportInspections() {
    const today = getIstTodayKey();
    exportInspectionsCsv(
      `checkmitra-inspections-${today}.csv`,
      filteredInspections,
      stationByPostId
    );
  }

  function handleExportCases() {
    const today = getIstTodayKey();
    exportCasesCsv(`checkmitra-cases-${today}.csv`, filteredCases, stationByPostId);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4">
      <style>{PRINT_STYLES}</style>

      {/* Print-only executive header */}
      <div className="print-only hidden border-b border-slate-400 pb-3">
        <h1 className="text-lg font-bold text-black">
          CheckMitra — District Analytics &amp; Election Checkpost Report
        </h1>
        <p className="text-xs text-slate-700">
          Generated (IST): {formatIST(new Date())} · Window: {rangeLabel} · Station:{' '}
          {stationFilter === 'all' ? 'All stations' : stationFilter} · Checkpost:{' '}
          {postFilter === 'all'
            ? 'All checkposts'
            : (posts.find((p) => p.checkpost_id === postFilter)?.checkpost_name ?? postFilter)}
        </p>
      </div>

      {/* 1. Compact Command Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">District Analytics &amp; Reports</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Checkpost-wise traffic, violation analysis, and official exports (IST).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw
              className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            variant="secondary"
            disabled={loading || filteredInspections.length === 0}
            onClick={handleExportInspections}
          >
            <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Inspections CSV
          </Button>
          <Button
            variant="secondary"
            disabled={loading || filteredCases.length === 0}
            onClick={handleExportCases}
          >
            <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Cases CSV
          </Button>
          <Button
            disabled={loading}
            onClick={() => window.print()}
            className="bg-slate-900 text-white hover:bg-slate-800"
          >
            <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Quick Time-Interval Filter Bar */}
      <Card className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick IST Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="IST date presets">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Range:
            </span>
            {DATE_PRESETS.map((p) => {
              const active = datePreset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyDatePreset(p.key)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Shift / Time-of-Day Window */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Shift window filter">
            <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <select
              value={shiftWindow}
              onChange={(e) => setShiftWindow(e.target.value as ShiftWindow)}
              aria-label="Filter by time-of-day shift window"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              {SHIFT_WINDOWS.map((sw) => (
                <option key={sw.key} value={sw.key}>
                  {sw.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">From Date (IST)</span>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setDatePreset('custom');
              }}
              className="mt-1 text-xs"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">To Date (IST)</span>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setDatePreset('custom');
              }}
              className="mt-1 text-xs"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Checkpost</span>
            <select
              value={postFilter}
              onChange={(e) => setPostFilter(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
            >
              <option value="all">All checkposts</option>
              {posts.map((p) => (
                <option key={p.checkpost_id} value={p.checkpost_id}>
                  {p.checkpost_name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Police Station</span>
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
            >
              <option value="all">All stations</option>
              {stations.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      {/* 2. Executive KPI Summary Strip (5 Cards) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="print-break-avoid rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">Total Vehicles Checked</p>
            <CarFront className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{summary.total}</p>
          <p className="mt-1 flex items-center gap-2 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-0.5 text-emerald-700">
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              {summary.entries} Entry
            </span>
            <span aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-0.5">
              <ArrowDownLeft className="h-3 w-3" aria-hidden="true" />
              {summary.exits} Exit
            </span>
          </p>
        </Card>

        <Card className="print-break-avoid rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">Violations / Flagged</p>
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-rose-700">{summary.violations}</p>
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-rose-800">
              {summary.flagRate}% flag rate
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium text-slate-600">
            {summary.seizedCount} Seized • {summary.emergencyCount} Emergency
            {summary.legacyHoldCount > 0 ? ` (+${summary.legacyHoldCount} hold)` : ''}
          </p>
        </Card>

        <Card className="print-break-avoid rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">Total Seized Cash</p>
            <IndianRupee className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {formatINR(summary.seizedCash)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-600">
            {summary.cashCases} cash case{summary.cashCases === 1 ? '' : 's'} (non-rejected)
          </p>
        </Card>

        <Card className="print-break-avoid rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">Checkposts Reporting</p>
            <MapPin className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {reportingPostsCount} <span className="text-base font-semibold text-slate-400">/ {scopedPosts.length}</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-600">
            posts active in selected window
          </p>
        </Card>

        <Card
          className={`print-break-avoid rounded-xl border p-4 ${summary.pendingApprovals > 0
            ? 'border-amber-300 bg-amber-50/70'
            : 'border-slate-200 bg-white'
            }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p
              className={`text-xs font-semibold ${summary.pendingApprovals > 0 ? 'text-amber-900' : 'text-slate-600'
                }`}
            >
              Pending Approvals
            </p>
            <Clock
              className={`h-4 w-4 shrink-0 ${summary.pendingApprovals > 0 ? 'text-amber-700' : 'text-slate-500'
                }`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${summary.pendingApprovals > 0 ? 'text-amber-950' : 'text-slate-900'
              }`}
          >
            {summary.pendingApprovals}
          </p>
          <p
            className={`mt-1 text-[11px] font-medium ${summary.pendingApprovals > 0 ? 'text-amber-900' : 'text-slate-600'
              }`}
          >
            {summary.pendingApprovals > 0 ? 'Awaiting SP / DEO decision' : 'All cases reviewed'}
          </p>
        </Card>
      </div>

      {loading ? (
        <Card className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          Loading district analytics and checkpost records...
        </Card>
      ) : error ? (
        <Card className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          {/* 3. Front-Page Hero: Checkpost-Wise Performance Overview */}
          <section className="space-y-3" aria-labelledby="checkpost-performance-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="checkpost-performance-heading" className="text-base font-bold text-slate-900">
                  Checkpost-Wise Performance
                </h2>
                <p className="text-xs text-slate-500">
                  {rangeLabel} · Click any checkpost for hourly traffic, routes, and officer logs.
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    value={postSearch}
                    onChange={(e) => setPostSearch(e.target.value)}
                    placeholder="Filter checkpost or station..."
                    className="h-8 w-52 pl-8 text-xs"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort checkposts"
                  className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                >
                  <option value="violations">Most Violations</option>
                  <option value="vehicles">Most Vehicles</option>
                  <option value="seized_cash">Highest Seized Cash</option>
                  <option value="name">Name (A–Z)</option>
                </select>

                <div className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() => setPostView('cards')}
                    className={`inline-flex h-8 items-center gap-1 px-2.5 text-xs font-semibold ${postView === 'cards'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    aria-pressed={postView === 'cards'}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostView('table')}
                    className={`inline-flex h-8 items-center gap-1 border-l border-slate-300 px-2.5 text-xs font-semibold ${postView === 'table'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    aria-pressed={postView === 'table'}
                  >
                    <TableIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Table
                  </button>
                </div>
              </div>
            </div>

            {visibleRollups.length === 0 ? (
              <Card className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No checkposts match your search filter.
              </Card>
            ) : postView === 'cards' ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {visibleRollups.map((r) => {
                  const clearPct = r.total > 0 ? Math.round((r.clear_count / r.total) * 100) : 0;
                  const emergCount = r.emergency_count + r.legacy_hold_count;
                  const emergPct = r.total > 0 ? Math.round((emergCount / r.total) * 100) : 0;
                  const seizedPct = r.total > 0 ? Math.max(0, 100 - clearPct - emergPct) : 0;

                  const activityBadge =
                    r.seized_count > 0
                      ? { label: 'Seizures', cls: 'border-rose-200 bg-rose-50 text-rose-800' }
                      : r.total > 0
                        ? { label: 'Active', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' }
                        : { label: '0 Checks', cls: 'border-slate-200 bg-slate-100 text-slate-600' };

                  return (
                    <button
                      key={r.checkpost_id}
                      type="button"
                      onClick={() => setSelectedPostId(r.checkpost_id)}
                      className="print-break-avoid group flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-all hover:border-slate-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-slate-900 group-hover:text-slate-950">
                              {r.checkpost_name}
                            </h3>
                            <p className="truncate text-[11px] text-slate-500">
                              {r.station_name ?? 'No station'} · {r.taluk} Taluk
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${activityBadge.cls}`}
                          >
                            {activityBadge.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 border-y border-slate-100 py-2.5 text-xs">
                          <div>
                            <p className="text-[11px] text-slate-500">Vehicles Passed</p>
                            <p className="text-lg font-bold tabular-nums text-slate-900">
                              {r.total}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              ↑ {r.entries} in · ↓ {r.exits} out
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Seized Cash</p>
                            <p className="text-lg font-bold tabular-nums text-slate-900">
                              {formatINR(r.seized_cash)}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {r.open_cases} open case{r.open_cases === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>

                        {/* Violation pills */}
                        <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                          <span
                            className={`rounded-full border px-2 py-0.5 ${r.seized_count > 0
                              ? 'border-rose-300 bg-rose-50 text-rose-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                              }`}
                          >
                            Seized ({r.seized_count})
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 ${emergCount > 0
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                              }`}
                          >
                            Emergency ({emergCount})
                          </span>
                          {r.route_deviations !== null && (
                            <span
                              className={`rounded-full border px-2 py-0.5 ${r.route_deviations > 0
                                ? 'border-orange-300 bg-orange-50 text-orange-900'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                                }`}
                            >
                              Route Deviations ({r.route_deviations})
                            </span>
                          )}
                        </div>

                        {/* Clear vs Flagged thin stacked progress bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-500">
                            <span>Clear vs. Flagged</span>
                            <span className="tabular-nums font-semibold text-slate-700">
                              {r.total > 0 ? `${clearPct}% clear` : 'No data'}
                            </span>
                          </div>
                          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            {r.total > 0 && (
                              <>
                                <div className="h-full bg-emerald-500" style={{ width: `${clearPct}%` }} />
                                <div className="h-full bg-amber-500" style={{ width: `${emergPct}%` }} />
                                <div className="h-full bg-rose-600" style={{ width: `${seizedPct}%` }} />
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                        <span className="truncate text-slate-500">
                          Last: {r.last_check_at ? formatIST(r.last_check_at) : '—'}
                        </span>
                        <span className="no-print inline-flex shrink-0 items-center gap-0.5 font-semibold text-slate-900 group-hover:translate-x-0.5 transition-transform">
                          Click for full breakdown
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Checkpost</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Vehicles</th>
                        <th className="px-3 py-2.5">Violations</th>
                        <th className="px-3 py-2.5">Clear Ratio</th>
                        <th className="px-3 py-2.5">Seized Cash</th>
                        <th className="px-3 py-2.5">Last Check (IST)</th>
                        <th className="no-print px-3 py-2.5 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {visibleRollups.map((r) => {
                        const clearPct = r.total > 0 ? Math.round((r.clear_count / r.total) * 100) : 0;
                        const emergCount = r.emergency_count + r.legacy_hold_count;
                        return (
                          <tr
                            key={r.checkpost_id}
                            onClick={() => setSelectedPostId(r.checkpost_id)}
                            className="cursor-pointer hover:bg-slate-50"
                          >
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-900">{r.checkpost_name}</p>
                              <p className="text-[11px] text-slate-500">
                                {r.station_name ?? 'No station'} · {r.taluk}
                              </p>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${r.seized_count > 0
                                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                                  : r.total > 0
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-slate-100 text-slate-600'
                                  }`}
                              >
                                {r.seized_count > 0
                                  ? 'Seizures'
                                  : r.total > 0
                                    ? 'Active'
                                    : '0 Checks'}
                              </span>
                            </td>
                            <td className="px-3 py-3 tabular-nums">
                              <strong className="text-slate-900">{r.total}</strong>
                              <p className="text-[10px] text-slate-500">
                                {r.entries} in / {r.exits} out
                              </p>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-800">
                                  S: {r.seized_count}
                                </span>
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900">
                                  E: {emergCount}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="w-24 space-y-1">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                  {r.total > 0 && (
                                    <div
                                      className="h-full bg-emerald-500"
                                      style={{ width: `${clearPct}%` }}
                                    />
                                  )}
                                </div>
                                <span className="text-[10px] tabular-nums text-slate-600">
                                  {r.total > 0 ? `${clearPct}% clear` : '—'}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                              {formatINR(r.seized_cash)}
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {r.last_check_at ? formatIST(r.last_check_at) : '—'}
                            </td>
                            <td className="no-print px-3 py-3 text-right">
                              <span className="text-[11px] font-semibold text-slate-900">
                                View →
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </section>

          {/* 4. District Visual Insights Row (2-Column Grid) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="print-break-avoid rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Traffic &amp; Violations Over Time
                  </h2>
                  <p className="text-xs text-slate-500">
                    {useHourly
                      ? 'Bucketed by IST hour (00:00–23:00)'
                      : 'Bucketed by IST calendar date'}
                  </p>
                </div>
              </div>
              <StackedTrafficChart buckets={timeBuckets} useHourly={useHourly} />
            </Card>

            <Card className="print-break-avoid space-y-5 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Vehicle Mix &amp; Seizure Reasons
                </h2>
                <p className="text-xs text-slate-500">
                  Breakdown across {filteredInspections.length} inspection(s) and{' '}
                  {filteredCases.length} case(s).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Vehicle Types
                  </h3>
                  <HorizontalMixBars items={vehicleMix} emptyText="No vehicles in range." />
                </div>

                <div className="space-y-2.5 sm:border-l sm:border-slate-100 sm:pl-5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Violation / Case Reasons
                  </h3>
                  <HorizontalMixBars items={reasonMix} emptyText="No cases in range." />
                </div>
              </div>
            </Card>
          </div>

          {/* 6. Clean Tabbed District Logs (Bottom Section) */}
          <Card className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setLogTab('cases')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${logTab === 'cases'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200'
                    }`}
                >
                  Cases ({tableCases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLogTab('inspections')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${logTab === 'inspections'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200'
                    }`}
                >
                  All Inspections ({tableInspections.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Filter log result">
                  {RESULT_FILTERS.map((rf) => {
                    const active = logResult === rf.key;
                    return (
                      <button
                        key={rf.key}
                        type="button"
                        onClick={() => setLogResult(rf.key)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                      >
                        {rf.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search vehicle, post, officer, route..."
                    className="h-8 w-56 pl-8 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Cases table (always shown on print, tabbed on screen) */}
            <div className={logTab === 'cases' ? 'block' : 'hidden print-show-block'}>
              <div className="print-only hidden border-b border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-black">
                Cases ({tableCases.length})
              </div>
              {tableCases.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  No cases match the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Case #</th>
                        <th className="px-3 py-2.5">Date (IST)</th>
                        <th className="px-3 py-2.5">Checkpost</th>
                        <th className="px-3 py-2.5">Vehicle</th>
                        <th className="px-3 py-2.5">Result</th>
                        <th className="px-3 py-2.5">Reason</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Approval</th>
                        <th className="px-3 py-2.5">Cash (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {tableCases.map((c) => {
                        const cashSum = c.inspection.cash_goods.reduce(
                          (sum, cg) => sum + (cg.cash_amount ?? 0),
                          0
                        );
                        return (
                          <tr key={c.case_no} className="print-break-avoid hover:bg-slate-50">
                            <td className="px-3 py-2.5 font-bold text-slate-900">#{c.case_no}</td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {formatIST(c.inspection.inspected_at)}
                            </td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                onClick={() => setSelectedPostId(c.inspection.checkpost_id)}
                                className="font-medium text-slate-900 hover:underline"
                              >
                                {c.checkpost_name}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                              {c.vehicle_no}
                            </td>
                            <td className="px-3 py-2.5">
                              <ResultBadge result={c.inspection.result} />
                            </td>
                            <td className="px-3 py-2.5 capitalize text-slate-700">
                              {c.reason.replace('_', ' ')}
                            </td>
                            <td className="px-3 py-2.5 capitalize text-slate-700">
                              {c.case_status}
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${c.approval_status === 'approved'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : c.approval_status === 'rejected'
                                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                                    : 'border-amber-300 bg-amber-50 text-amber-900'
                                  }`}
                              >
                                {c.approval_status}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-900">
                              {cashSum > 0 ? formatINR(cashSum) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Inspections table (always shown on print, tabbed on screen) */}
            <div className={logTab === 'inspections' ? 'block' : 'hidden print-show-block'}>
              <div className="print-only hidden border-y border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-black">
                All Inspections ({tableInspections.length})
              </div>
              {tableInspections.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  No inspections match the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Date (IST)</th>
                        <th className="px-3 py-2.5">Checkpost</th>
                        <th className="px-3 py-2.5">Officer</th>
                        <th className="px-3 py-2.5">Vehicle</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Move</th>
                        <th className="px-3 py-2.5">Result</th>
                        <th className="px-3 py-2.5">Route</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {tableInspections.map((i) => (
                        <tr key={i.inspection_id} className="print-break-avoid hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-slate-600">
                            {formatIST(i.inspected_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => setSelectedPostId(i.checkpost_id)}
                              className="font-medium text-slate-900 hover:underline"
                            >
                              {i.checkpost_name}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{i.officer_name}</td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                            {i.vehicle_no}
                          </td>
                          <td className="px-3 py-2.5 capitalize text-slate-700">
                            {i.vehicle_type.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-2.5 capitalize text-slate-700">{i.movement}</td>
                          <td className="px-3 py-2.5">
                            <ResultBadge result={i.result} />
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {i.source || i.destination
                              ? `${i.source ?? '—'} → ${i.destination ?? '—'}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Card>
        </>
      )}

      {/* 5. Checkpost Drill-Down Slide-Over Drawer */}
      <CheckpostReportDrawer
        rollup={selectedRollup}
        inspections={selectedPostInspections}
        cases={selectedPostCases}
        rangeLabel={rangeLabel}
        useHourly={useHourly}
        fromDate={fromDate}
        toDate={toDate}
        stationByPostId={stationByPostId}
        onClose={() => setSelectedPostId(null)}
      />
    </div>
  );
}

export default ReportsPage;
