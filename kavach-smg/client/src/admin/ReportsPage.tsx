import type { CheckpostView, Movement, Result, VehicleType } from '@shared/types';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import type { CaseRow } from './CaseDrawer';
import { formatINR } from './StatsBar';

interface ReportInspectionRow {
  inspection_id: string;
  checkpost_id: string;
  checkpost_name: string;
  officer_name: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  movement: Movement;
  result: Result;
  driver_name: string | null;
  source: string | null;
  destination: string | null;
  inspected_at: string;
  remarks: string | null;
  cash_goods: Array<{ cash_amount: number | null; goods_value: number | null; goods_type: string | null }>;
  cases: Array<{ case_no: number; reason: string; approval_status: string }>;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function toIstDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Neutralise CSV formula injection (docs/5_UI_PANELS_AND_GIS.md)
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const PRINT_STYLES = `
@media print {
  @page { size: A4 landscape; margin: 12mm; }
  body { background: #ffffff !important; color: #000000 !important; }
  .print-only { display: block !important; }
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

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [postFilter, setPostFilter] = useState('all');
  const [stationFilter, setStationFilter] = useState('all');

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

  const matchesFilters = useCallback(
    (checkpostId: string, isoTimestamp: string) => {
      if (postFilter !== 'all' && checkpostId !== postFilter) return false;
      if (stationFilter !== 'all' && stationByPostId[checkpostId] !== stationFilter) return false;
      if (fromDate || toDate) {
        const day = toIstDateKey(isoTimestamp);
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
      }
      return true;
    },
    [postFilter, stationFilter, fromDate, toDate, stationByPostId]
  );

  const filteredInspections = useMemo(
    () => inspections.filter((i) => matchesFilters(i.checkpost_id, i.inspected_at)),
    [inspections, matchesFilters]
  );

  const filteredCases = useMemo(
    () => cases.filter((c) => matchesFilters(c.inspection.checkpost_id, c.inspection.inspected_at)),
    [cases, matchesFilters]
  );

  const summary = useMemo(() => {
    let clearCount = 0;
    let emergencyCount = 0;
    let legacyHoldCount = 0;
    let seizedCount = 0;
    let seizedCash = 0;

    for (const i of filteredInspections) {
      if (i.result === 'clear') clearCount += 1;
      else if (i.result === 'emergency') emergencyCount += 1;
      else if (i.result === 'hold') legacyHoldCount += 1;
      else if (i.result === 'seized') {
        seizedCount += 1;
        const rejected = i.cases.some((c) => c.approval_status === 'rejected');
        if (!rejected) {
          for (const cg of i.cash_goods) {
            if (cg.cash_amount !== null) seizedCash += cg.cash_amount;
          }
        }
      }
    }
    return { clearCount, emergencyCount, legacyHoldCount, seizedCount, seizedCash };
  }, [filteredInspections]);

  function handleExportInspections() {
    const today = toIstDateKey(new Date().toISOString());
    downloadCsv(
      `kavach-smg-inspections-${today}.csv`,
      [
        'Inspected At (IST)',
        'Checkpost',
        'Police Station',
        'Officer',
        'Vehicle No',
        'Vehicle Type',
        'Movement',
        'Result',
        'Driver Name',
        'Source',
        'Destination',
        'Cash Amount (INR)',
        'Goods Value (INR)',
        'Case No',
        'Remarks',
      ],
      filteredInspections.map((i) => {
        const cashSum = i.cash_goods.reduce((sum, cg) => sum + (cg.cash_amount ?? 0), 0);
        const goodsSum = i.cash_goods.reduce((sum, cg) => sum + (cg.goods_value ?? 0), 0);
        return [
          formatIST(i.inspected_at),
          i.checkpost_name,
          stationByPostId[i.checkpost_id] ?? '',
          i.officer_name,
          i.vehicle_no,
          i.vehicle_type,
          i.movement,
          i.result,
          i.driver_name ?? '',
          i.source ?? '',
          i.destination ?? '',
          cashSum || '',
          goodsSum || '',
          i.cases[0]?.case_no ?? '',
          i.remarks ?? '',
        ];
      })
    );
  }

  function handleExportCases() {
    const today = toIstDateKey(new Date().toISOString());
    downloadCsv(
      `kavach-smg-cases-${today}.csv`,
      [
        'Case No',
        'Inspected At (IST)',
        'Checkpost',
        'Police Station',
        'Vehicle No',
        'Result',
        'Reason',
        'Case Status',
        'Approval Status',
        'Assigned Officer',
        'Cash Amount (INR)',
        'Action Notes',
      ],
      filteredCases.map((c) => {
        const cashSum = c.inspection.cash_goods.reduce(
          (sum, cg) => sum + (cg.cash_amount ?? 0),
          0
        );
        return [
          c.case_no,
          formatIST(c.inspection.inspected_at),
          c.checkpost_name,
          stationByPostId[c.inspection.checkpost_id] ?? '',
          c.vehicle_no,
          c.inspection.result,
          c.reason,
          c.case_status,
          c.approval_status,
          c.assigned_to_name ?? 'Unassigned',
          cashSum || '',
          c.action_note ?? '',
        ];
      })
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4">
      <style>{PRINT_STYLES}</style>

      {/* Print-only header */}
      <div className="print-only hidden border-b border-slate-400 pb-3">
        <h1 className="text-lg font-bold text-black">
          KAVACH-SMG — Shivamogga District Election Checkpost Report
        </h1>
        <p className="text-xs text-slate-700">
          Generated (IST): {formatIST(new Date())} · Range: {fromDate || 'All'} to{' '}
          {toDate || 'All'} · Station: {stationFilter === 'all' ? 'All stations' : stationFilter} ·
          Checkpost:{' '}
          {postFilter === 'all'
            ? 'All checkposts'
            : (posts.find((p) => p.checkpost_id === postFilter)?.checkpost_name ?? postFilter)}
        </p>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Reports &amp; Exports</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Filter inspections and cases by IST date range, checkpost, or police station. Export
            formula-safe CSV or print PDF.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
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
          <Button disabled={loading} onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Print / Save PDF
          </Button>
        </div>
      </div>

      <Card className="no-print p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">From date (IST)</span>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 text-xs"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">To date (IST)</span>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Card className="print-break-avoid p-3">
          <p className="text-xs text-slate-500">Inspections</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
            {filteredInspections.length}
          </p>
        </Card>
        <Card className="print-break-avoid p-3">
          <p className="text-xs text-slate-500">Clear</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-700">
            {summary.clearCount}
          </p>
        </Card>
        <Card className="print-break-avoid p-3">
          <p className="text-xs text-slate-500">Emergency</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-amber-700">
            {summary.emergencyCount}
          </p>
          {summary.legacyHoldCount > 0 && (
            <p className="text-[10px] text-amber-800">+{summary.legacyHoldCount} legacy hold</p>
          )}
        </Card>
        <Card className="print-break-avoid p-3">
          <p className="text-xs text-slate-500">Seized</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-red-700">
            {summary.seizedCount}
          </p>
        </Card>
        <Card className="print-break-avoid p-3">
          <p className="text-xs text-slate-500">Seized Cash</p>
          <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
            {formatINR(summary.seizedCash)}
          </p>
        </Card>
      </div>

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-600">Loading report records...</Card>
      ) : error ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              Cases ({filteredCases.length})
            </h2>
            {filteredCases.length === 0 ? (
              <Card className="p-5 text-center text-sm text-slate-600">
                No cases match the selected filters.
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Case #</th>
                        <th className="px-3 py-2">Date (IST)</th>
                        <th className="px-3 py-2">Checkpost</th>
                        <th className="px-3 py-2">Vehicle</th>
                        <th className="px-3 py-2">Result</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Approval</th>
                        <th className="px-3 py-2">Cash (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredCases.map((c) => {
                        const cashSum = c.inspection.cash_goods.reduce(
                          (sum, cg) => sum + (cg.cash_amount ?? 0),
                          0
                        );
                        return (
                          <tr key={c.case_no} className="print-break-avoid">
                            <td className="px-3 py-2 font-bold text-slate-900">#{c.case_no}</td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatIST(c.inspection.inspected_at)}
                            </td>
                            <td className="px-3 py-2 text-slate-800">{c.checkpost_name}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                              {c.vehicle_no}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  c.inspection.result === 'seized'
                                    ? 'border-red-300 bg-red-50 text-red-900'
                                    : c.inspection.result === 'emergency' ||
                                        c.inspection.result === 'hold'
                                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                }`}
                              >
                                {c.inspection.result}
                              </span>
                            </td>
                            <td className="px-3 py-2 capitalize text-slate-700">
                              {c.reason.replace('_', ' ')}
                            </td>
                            <td className="px-3 py-2 capitalize text-slate-700">{c.case_status}</td>
                            <td className="px-3 py-2 capitalize font-semibold text-slate-800">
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
              </Card>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              Inspections ({filteredInspections.length})
            </h2>
            {filteredInspections.length === 0 ? (
              <Card className="p-5 text-center text-sm text-slate-600">
                No inspections match the selected filters.
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Date (IST)</th>
                        <th className="px-3 py-2">Checkpost</th>
                        <th className="px-3 py-2">Officer</th>
                        <th className="px-3 py-2">Vehicle</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Move</th>
                        <th className="px-3 py-2">Result</th>
                        <th className="px-3 py-2">Route</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredInspections.map((i) => (
                        <tr key={i.inspection_id} className="print-break-avoid">
                          <td className="px-3 py-2 text-slate-600">{formatIST(i.inspected_at)}</td>
                          <td className="px-3 py-2 text-slate-800">{i.checkpost_name}</td>
                          <td className="px-3 py-2 text-slate-700">{i.officer_name}</td>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            {i.vehicle_no}
                          </td>
                          <td className="px-3 py-2 capitalize text-slate-700">
                            {i.vehicle_type.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-2 capitalize text-slate-700">{i.movement}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                i.result === 'seized'
                                  ? 'border-red-300 bg-red-50 text-red-900'
                                  : i.result === 'emergency' || i.result === 'hold'
                                    ? 'border-amber-400 bg-amber-50 text-amber-950'
                                    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              }`}
                            >
                              {i.result}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {i.source || i.destination
                              ? `${i.source ?? '—'} → ${i.destination ?? '—'}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default ReportsPage;
