import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { formatIST } from '../../shared/formatIST';
import type { CaseRow } from '../CaseDrawer';
import { formatINR } from '../StatsBar';
import { HorizontalMixBars, ResultBadge, StackedTrafficChart } from './ReportCharts';
import {
  buildTimeBuckets,
  computeOfficerCounts,
  computeTopRoutes,
  computeVehicleMix,
  exportInspectionsCsv,
  toIstDateKey,
  type CheckpostRollup,
  type ReportInspectionRow,
} from './reportUtils';

export interface CheckpostReportDrawerProps {
  rollup: CheckpostRollup | null;
  inspections: ReportInspectionRow[];
  cases: CaseRow[];
  rangeLabel: string;
  useHourly: boolean;
  fromDate: string;
  toDate: string;
  stationByPostId: Record<string, string>;
  onClose: () => void;
}

export function CheckpostReportDrawer({
  rollup,
  inspections,
  cases,
  rangeLabel,
  useHourly,
  fromDate,
  toDate,
  stationByPostId,
  onClose,
}: CheckpostReportDrawerProps) {
  const [activeTab, setActiveTab] = useState<'cases' | 'inspections'>('cases');
  const [inspSearch, setInspSearch] = useState('');

  useEffect(() => {
    if (!rollup) return;
    setActiveTab(cases.length > 0 ? 'cases' : 'inspections');
    setInspSearch('');
  }, [rollup, cases.length]);

  useEffect(() => {
    if (!rollup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rollup, onClose]);

  const buckets = useMemo(
    () => (rollup ? buildTimeBuckets(inspections, useHourly, fromDate, toDate) : []),
    [rollup, inspections, useHourly, fromDate, toDate]
  );

  const vehicleMix = useMemo(() => computeVehicleMix(inspections), [inspections]);
  const topRoutes = useMemo(() => computeTopRoutes(inspections, 5), [inspections]);
  const officers = useMemo(() => computeOfficerCounts(inspections), [inspections]);

  const filteredInspections = useMemo(() => {
    const q = inspSearch.trim().toLowerCase();
    if (!q) return inspections;
    return inspections.filter((i) => {
      const hay = `${i.vehicle_no} ${i.officer_name} ${i.vehicle_type} ${i.source ?? ''} ${i.destination ?? ''} ${i.result}`.toLowerCase();
      return hay.includes(q);
    });
  }, [inspections, inspSearch]);

  if (!rollup) return null;

  function handleExportPostCsv() {
    if (!rollup) return;
    const safeSlug = rollup.checkpost_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const today = toIstDateKey(new Date().toISOString());
    exportInspectionsCsv(
      `checkmitra-${safeSlug || 'checkpost'}-${today}.csv`,
      inspections,
      stationByPostId
    );
  }

  return (
    <div className="no-print">
      <div
        className="fixed inset-0 z-[990] bg-slate-950/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="fixed inset-y-0 right-0 z-[1000] flex w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={`${rollup.checkpost_name} analytics breakdown`}
      >
        {/* Sticky header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <h2 className="truncate text-lg font-bold">{rollup.checkpost_name}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>
                {rollup.station_name ?? 'No station'} · {rollup.taluk} Taluk
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                {rangeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              disabled={inspections.length === 0}
              onClick={handleExportPostCsv}
              className="border-slate-700 bg-slate-800 text-xs text-white hover:bg-slate-700"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Export Checkpost CSV
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
              aria-label="Close checkpost drawer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 4 Mini KPI tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-medium text-slate-500">Vehicles Checked</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{rollup.total}</p>
              <p className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-600">
                <span className="inline-flex items-center gap-0.5">
                  <ArrowUpRight className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  {rollup.entries} in
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <ArrowDownLeft className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  {rollup.exits} out
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <p className="text-[11px] font-medium text-emerald-800">Clear</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-900">
                {rollup.clear_count}
              </p>
              <p className="mt-0.5 text-[10px] text-emerald-800">
                {rollup.total > 0 ? Math.round((rollup.clear_count / rollup.total) * 100) : 0}% of
                traffic
              </p>
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
              <p className="text-[11px] font-medium text-rose-800">Seized / Emergency</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-rose-900">
                {rollup.violations}
              </p>
              <p className="mt-0.5 text-[10px] text-rose-800">
                {rollup.seized_count} seized · {rollup.emergency_count + rollup.legacy_hold_count}{' '}
                emerg.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Seized Cash</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {formatINR(rollup.seized_cash)}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {rollup.open_cases} open case{rollup.open_cases === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {/* Mini Time-Interval Chart */}
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              {useHourly ? 'Hourly Traffic Distribution (IST)' : 'Daily Traffic Distribution (IST)'}
            </h3>
            <StackedTrafficChart buckets={buckets} useHourly={useHourly} compact />
          </section>

          {/* Operational Snapshot (2 side-by-side compact cards) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Vehicle Type Breakdown</h3>
              <HorizontalMixBars items={vehicleMix} />
            </section>

            <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <h3 className="mb-2 text-sm font-bold text-slate-900">Top Declared Routes</h3>
                {topRoutes.length === 0 ? (
                  <p className="text-xs text-slate-500">— No route records in range.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {topRoutes.map((r) => (
                      <li
                        key={r.route}
                        className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5"
                      >
                        <span className="truncate font-medium text-slate-800">{r.route}</span>
                        <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-800">
                          {r.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Users className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  Active Officers on Duty
                </h3>
                {officers.length === 0 ? (
                  <p className="text-xs text-slate-500">No officer checks in range.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {officers.map((o) => (
                      <span
                        key={o.officer_name}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-800"
                      >
                        <strong className="font-semibold">{o.officer_name}</strong>
                        <span className="tabular-nums text-slate-500">({o.count})</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Drawer Tabbed Logs */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('cases')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${activeTab === 'cases'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  Cases ({cases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('inspections')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${activeTab === 'inspections'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  Inspections ({inspections.length})
                </button>
              </div>

              {activeTab === 'inspections' && (
                <div className="relative w-full sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    value={inspSearch}
                    onChange={(e) => setInspSearch(e.target.value)}
                    placeholder="Search plate, officer, route..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              )}
            </div>

            {activeTab === 'cases' ? (
              cases.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  No cases recorded at this checkpost in the selected window.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Case #</th>
                        <th className="px-3 py-2">Date (IST)</th>
                        <th className="px-3 py-2">Vehicle</th>
                        <th className="px-3 py-2">Result</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Approval</th>
                        <th className="px-3 py-2">Cash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {cases.map((c) => {
                        const cashSum = c.inspection.cash_goods.reduce(
                          (sum, cg) => sum + (cg.cash_amount ?? 0),
                          0
                        );
                        return (
                          <tr key={c.case_no}>
                            <td className="px-3 py-2 font-bold text-slate-900">#{c.case_no}</td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatIST(c.inspection.inspected_at)}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                              {c.vehicle_no}
                            </td>
                            <td className="px-3 py-2">
                              <ResultBadge result={c.inspection.result} />
                            </td>
                            <td className="px-3 py-2 capitalize text-slate-700">
                              {c.reason.replace('_', ' ')}
                            </td>
                            <td className="px-3 py-2 capitalize font-medium text-slate-700">
                              {c.approval_status}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-900">
                              {cashSum > 0 ? formatINR(cashSum) : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : filteredInspections.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No inspections match the current search.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Time (IST)</th>
                      <th className="px-3 py-2">Vehicle</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Move</th>
                      <th className="px-3 py-2">Officer</th>
                      <th className="px-3 py-2">Route</th>
                      <th className="px-3 py-2">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredInspections.map((i) => (
                      <tr key={i.inspection_id}>
                        <td className="px-3 py-2 text-slate-600">{formatIST(i.inspected_at)}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                          {i.vehicle_no}
                        </td>
                        <td className="px-3 py-2 capitalize text-slate-700">
                          {i.vehicle_type.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-2 capitalize text-slate-700">{i.movement}</td>
                        <td className="px-3 py-2 text-slate-700">{i.officer_name}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {i.source || i.destination
                            ? `${i.source ?? '—'} → ${i.destination ?? '—'}`
                            : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <ResultBadge result={i.result} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

export default CheckpostReportDrawer;
