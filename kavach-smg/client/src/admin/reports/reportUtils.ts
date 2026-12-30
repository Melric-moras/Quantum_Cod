import type { CheckpostView, Movement, Result, VehicleType } from '@shared/types';
import { formatIST } from '../../shared/formatIST';
import type { CaseRow } from '../CaseDrawer';

export interface ReportInspectionRow {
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
  route_deviation?: boolean;
  warnings?: string[];
  cash_goods: Array<{
    cash_amount: number | null;
    goods_value: number | null;
    goods_type: string | null;
  }>;
  cases: Array<{ case_no: number; reason: string; approval_status: string }>;
}

export type DatePreset = 'today' | 'last_24h' | 'last_7d' | 'all' | 'custom';
export type ShiftWindow = 'all' | 'morning' | 'evening' | 'night';
export type SortOption = 'violations' | 'vehicles' | 'seized_cash' | 'name';

export interface CheckpostRollup {
  checkpost_id: string;
  checkpost_name: string;
  station_name: string | null;
  taluk: string;
  status: CheckpostView['status'] | 'unknown';
  total: number;
  entries: number;
  exits: number;
  clear_count: number;
  emergency_count: number;
  legacy_hold_count: number;
  seized_count: number;
  violations: number;
  route_deviations: number | null;
  seized_cash: number;
  open_cases: number;
  pending_approvals: number;
  last_check_at: string | null;
}

export interface TimeBucket {
  key: string;
  label: string;
  tooltip_title: string;
  clear: number;
  emergency: number;
  legacy_hold: number;
  seized: number;
  total: number;
}

export interface CountItem {
  key: string;
  label: string;
  count: number;
  pct: number;
  bar_class: string;
}

export interface RouteCount {
  route: string;
  count: number;
}

export interface OfficerCount {
  officer_name: string;
  count: number;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const STATION_TO_TALUK: Record<string, string> = {
  'Thirthahalli PS': 'Thirthahalli',
  'Kumsi PS': 'Shivamogga',
  'Soraba PS': 'Soraba',
  'Sagara Rural PS': 'Sagara',
  'Shikaripura PS': 'Shikaripura',
  'Bhadravathi Old Town PS': 'Bhadravathi',
  'Tunga Nagar PS': 'Shivamogga',
  'Hosanagara PS': 'Hosanagara',
};

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function getTaluk(stationName: string | null): string {
  if (!stationName) return 'Other';
  return STATION_TO_TALUK[stationName] ?? 'Other';
}

export function toIstDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIstTodayKey(): string {
  return toIstDateKey(new Date().toISOString());
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIstHour(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return -1;
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.getUTCHours();
}

export function daysBetweenInclusive(fromKey: string, toKey: string): number {
  const a = new Date(`${fromKey}T00:00:00.000Z`).getTime();
  const b = new Date(`${toKey}T00:00:00.000Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.floor(Math.abs(b - a) / DAY_MS) + 1;
}

export function formatDateKeyShort(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const monthIdx = Number(match[2]) - 1;
  return `${Number(match[3])} ${SHORT_MONTHS[monthIdx] ?? match[2]}`;
}

export function matchesShiftWindow(iso: string, window: ShiftWindow): boolean {
  if (window === 'all') return true;
  const hour = getIstHour(iso);
  if (hour < 0) return false;
  if (window === 'morning') return hour >= 6 && hour < 14;
  if (window === 'evening') return hour >= 14 && hour < 22;
  return hour >= 22 || hour < 6;
}

export function getShiftWindowLabel(window: ShiftWindow): string {
  switch (window) {
    case 'morning':
      return 'Morning (06:00–14:00 IST)';
    case 'evening':
      return 'Evening (14:00–22:00 IST)';
    case 'night':
      return 'Night (22:00–06:00 IST)';
    default:
      return 'All Hours';
  }
}

export function getRangeSummaryLabel(
  preset: DatePreset,
  fromDate: string,
  toDate: string,
  shiftWindow: ShiftWindow
): string {
  let datePart = 'All Time';
  if (preset === 'today') datePart = `Today (${formatDateKeyShort(getIstTodayKey())})`;
  else if (preset === 'last_24h') datePart = 'Last 24 Hours';
  else if (preset === 'last_7d') datePart = 'Last 7 Days';
  else if (fromDate && toDate) {
    datePart =
      fromDate === toDate
        ? formatDateKeyShort(fromDate)
        : `${formatDateKeyShort(fromDate)} – ${formatDateKeyShort(toDate)}`;
  } else if (fromDate) datePart = `From ${formatDateKeyShort(fromDate)}`;
  else if (toDate) datePart = `Until ${formatDateKeyShort(toDate)}`;

  if (shiftWindow === 'all') return datePart;
  return `${datePart} · ${getShiftWindowLabel(shiftWindow)}`;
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

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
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

export function exportInspectionsCsv(
  filename: string,
  inspections: ReportInspectionRow[],
  stationByPostId: Record<string, string>
): void {
  downloadCsv(
    filename,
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
    inspections.map((i) => {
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

export function exportCasesCsv(
  filename: string,
  cases: CaseRow[],
  stationByPostId: Record<string, string>
): void {
  downloadCsv(
    filename,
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
    cases.map((c) => {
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

export function getInspectionCash(row: ReportInspectionRow): number {
  return row.cash_goods.reduce((sum, cg) => sum + (cg.cash_amount ?? 0), 0);
}

export function shouldUseHourlyBuckets(
  preset: DatePreset,
  fromDate: string,
  toDate: string,
  inspections: ReportInspectionRow[]
): boolean {
  if (preset === 'today' || preset === 'last_24h') return true;
  if (fromDate && toDate) {
    return daysBetweenInclusive(fromDate, toDate) <= 2;
  }
  if (inspections.length === 0) return false;
  const days = new Set(inspections.map((i) => toIstDateKey(i.inspected_at)).filter(Boolean));
  return days.size <= 2;
}

export function buildTimeBuckets(
  inspections: ReportInspectionRow[],
  useHourly: boolean,
  fromDate: string,
  toDate: string
): TimeBucket[] {
  if (useHourly) {
    const buckets: TimeBucket[] = Array.from({ length: 24 }, (_, hour) => {
      const h = String(hour).padStart(2, '0');
      return {
        key: h,
        label: h,
        tooltip_title: `${h}:00 – ${h}:59 IST`,
        clear: 0,
        emergency: 0,
        legacy_hold: 0,
        seized: 0,
        total: 0,
      };
    });
    for (const i of inspections) {
      const hour = getIstHour(i.inspected_at);
      if (hour < 0 || hour > 23) continue;
      const b = buckets[hour];
      b.total += 1;
      if (i.result === 'clear') b.clear += 1;
      else if (i.result === 'emergency') b.emergency += 1;
      else if (i.result === 'hold') b.legacy_hold += 1;
      else if (i.result === 'seized') b.seized += 1;
    }
    return buckets;
  }

  const map = new Map<string, TimeBucket>();
  const ensureDay = (key: string) => {
    let b = map.get(key);
    if (!b) {
      b = {
        key,
        label: formatDateKeyShort(key),
        tooltip_title: `${formatDateKeyShort(key)} (IST)`,
        clear: 0,
        emergency: 0,
        legacy_hold: 0,
        seized: 0,
        total: 0,
      };
      map.set(key, b);
    }
    return b;
  };

  if (fromDate && toDate && daysBetweenInclusive(fromDate, toDate) <= 31) {
    let cursor = fromDate;
    while (cursor <= toDate) {
      ensureDay(cursor);
      cursor = shiftDateKey(cursor, 1);
    }
  }

  for (const i of inspections) {
    const key = toIstDateKey(i.inspected_at);
    if (!key) continue;
    const b = ensureDay(key);
    b.total += 1;
    if (i.result === 'clear') b.clear += 1;
    else if (i.result === 'emergency') b.emergency += 1;
    else if (i.result === 'hold') b.legacy_hold += 1;
    else if (i.result === 'seized') b.seized += 1;
  }

  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function computeVehicleMix(inspections: ReportInspectionRow[]): CountItem[] {
  const counts: Record<VehicleType, number> = {
    car: 0,
    truck: 0,
    bus: 0,
    two_wheeler: 0,
    other: 0,
  };
  for (const i of inspections) {
    counts[i.vehicle_type] = (counts[i.vehicle_type] ?? 0) + 1;
  }
  const total = inspections.length || 1;
  const order: Array<{ key: VehicleType; label: string; bar_class: string }> = [
    { key: 'car', label: 'Car', bar_class: 'bg-slate-800' },
    { key: 'truck', label: 'Truck', bar_class: 'bg-slate-600' },
    { key: 'bus', label: 'Bus', bar_class: 'bg-slate-500' },
    { key: 'two_wheeler', label: 'Two Wheeler', bar_class: 'bg-sky-600' },
    { key: 'other', label: 'Other', bar_class: 'bg-slate-400' },
  ];
  return order.map((o) => ({
    key: o.key,
    label: o.label,
    count: counts[o.key],
    pct: inspections.length ? Math.round((counts[o.key] / total) * 100) : 0,
    bar_class: o.bar_class,
  }));
}

export function computeReasonMix(cases: CaseRow[]): CountItem[] {
  const counts: Record<string, number> = {
    cash: 0,
    liquor: 0,
    goods: 0,
    document: 0,
    suspicious_activity: 0,
    other: 0,
  };
  for (const c of cases) {
    counts[c.reason] = (counts[c.reason] ?? 0) + 1;
  }
  const total = cases.length || 1;
  const order: Array<{ key: string; label: string; bar_class: string }> = [
    { key: 'cash', label: 'Cash', bar_class: 'bg-rose-600' },
    { key: 'liquor', label: 'Liquor', bar_class: 'bg-red-700' },
    { key: 'goods', label: 'Goods', bar_class: 'bg-amber-600' },
    { key: 'document', label: 'Document', bar_class: 'bg-slate-700' },
    { key: 'suspicious_activity', label: 'Suspicious', bar_class: 'bg-orange-600' },
    { key: 'other', label: 'Other', bar_class: 'bg-slate-400' },
  ];
  return order.map((o) => ({
    key: o.key,
    label: o.label,
    count: counts[o.key] ?? 0,
    pct: cases.length ? Math.round(((counts[o.key] ?? 0) / total) * 100) : 0,
    bar_class: o.bar_class,
  }));
}

export function computeTopRoutes(inspections: ReportInspectionRow[], limit = 5): RouteCount[] {
  const map = new Map<string, number>();
  for (const i of inspections) {
    const src = i.source?.trim();
    const dest = i.destination?.trim();
    if (!src && !dest) continue;
    const label = `${src || '—'} → ${dest || '—'}`;
    map.set(label, (map.get(label) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count || a.route.localeCompare(b.route))
    .slice(0, limit);
}

export function computeOfficerCounts(inspections: ReportInspectionRow[]): OfficerCount[] {
  const map = new Map<string, number>();
  for (const i of inspections) {
    const name = i.officer_name?.trim() || 'Unknown';
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([officer_name, count]) => ({ officer_name, count }))
    .sort((a, b) => b.count - a.count || a.officer_name.localeCompare(b.officer_name));
}

export function computeCheckpostRollups(
  posts: CheckpostView[],
  inspections: ReportInspectionRow[],
  cases: CaseRow[]
): CheckpostRollup[] {
  const map = new Map<string, CheckpostRollup>();
  const hasDeviationField = inspections.some(
    (i) =>
      typeof i.route_deviation === 'boolean' ||
      (Array.isArray(i.warnings) && i.warnings.includes('route_deviation'))
  );

  for (const p of posts) {
    map.set(p.checkpost_id, {
      checkpost_id: p.checkpost_id,
      checkpost_name: p.checkpost_name,
      station_name: p.station_name,
      taluk: getTaluk(p.station_name),
      status: p.status,
      total: 0,
      entries: 0,
      exits: 0,
      clear_count: 0,
      emergency_count: 0,
      legacy_hold_count: 0,
      seized_count: 0,
      violations: 0,
      route_deviations: hasDeviationField ? 0 : null,
      seized_cash: 0,
      open_cases: 0,
      pending_approvals: 0,
      last_check_at: null,
    });
  }

  for (const i of inspections) {
    let row = map.get(i.checkpost_id);
    if (!row) {
      row = {
        checkpost_id: i.checkpost_id,
        checkpost_name: i.checkpost_name,
        station_name: null,
        taluk: 'Other',
        status: 'unknown',
        total: 0,
        entries: 0,
        exits: 0,
        clear_count: 0,
        emergency_count: 0,
        legacy_hold_count: 0,
        seized_count: 0,
        violations: 0,
        route_deviations: hasDeviationField ? 0 : null,
        seized_cash: 0,
        open_cases: 0,
        pending_approvals: 0,
        last_check_at: null,
      };
      map.set(i.checkpost_id, row);
    }

    row.total += 1;
    if (i.movement === 'entry') row.entries += 1;
    else if (i.movement === 'exit') row.exits += 1;

    if (i.result === 'clear') row.clear_count += 1;
    else if (i.result === 'emergency') {
      row.emergency_count += 1;
      row.violations += 1;
    } else if (i.result === 'hold') {
      row.legacy_hold_count += 1;
      row.violations += 1;
    } else if (i.result === 'seized') {
      row.seized_count += 1;
      row.violations += 1;
      const rejected = i.cases.some((c) => c.approval_status === 'rejected');
      if (!rejected) {
        row.seized_cash += getInspectionCash(i);
      }
    }

    if (
      hasDeviationField &&
      row.route_deviations !== null &&
      (i.route_deviation === true || i.warnings?.includes('route_deviation'))
    ) {
      row.route_deviations += 1;
    }

    if (!row.last_check_at || i.inspected_at > row.last_check_at) {
      row.last_check_at = i.inspected_at;
    }
  }

  for (const c of cases) {
    const row = map.get(c.inspection.checkpost_id);
    if (!row) continue;
    if (c.case_status !== 'closed') row.open_cases += 1;
    if (c.approval_status === 'pending') row.pending_approvals += 1;
  }

  return Array.from(map.values());
}

export function sortCheckpostRollups(
  rollups: CheckpostRollup[],
  sortBy: SortOption
): CheckpostRollup[] {
  const copy = [...rollups];
  copy.sort((a, b) => {
    if (sortBy === 'violations') {
      return (
        b.violations - a.violations ||
        b.seized_count - a.seized_count ||
        b.total - a.total ||
        a.checkpost_name.localeCompare(b.checkpost_name)
      );
    }
    if (sortBy === 'vehicles') {
      return b.total - a.total || b.violations - a.violations || a.checkpost_name.localeCompare(b.checkpost_name);
    }
    if (sortBy === 'seized_cash') {
      return b.seized_cash - a.seized_cash || b.violations - a.violations || a.checkpost_name.localeCompare(b.checkpost_name);
    }
    return a.checkpost_name.localeCompare(b.checkpost_name);
  });
  return copy;
}
