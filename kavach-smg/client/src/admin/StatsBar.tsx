import { AlertTriangle, IndianRupee, RefreshCw } from 'lucide-react';

export interface DashboardByCheckpost {
  checkpost_id: string;
  checkpost_name: string;
  entries: number;
  exits: number;
  seized_cash: number;
  open_cases: number;
}

export interface DashboardVisit {
  visit_id: string;
  checkpost_id: string;
  checkpost_name: string;
  officer_id: string;
  officer_name: string;
  visit_at: string;
  distance_meters: number;
  location_verified: boolean;
  checklist: Record<string, boolean>;
  visit_remarks: string | null;
}

export interface DashboardData {
  active_posts: number;
  inactive_posts: number;
  closed_posts: number;
  vehicles_today: number;
  open_cases: number;
  seized_cash: number;
  by_checkpost: DashboardByCheckpost[];
  by_vehicle_type: {
    car: number;
    truck: number;
    two_wheeler: number;
    bus: number;
    other: number;
  };
  recent_visits: DashboardVisit[];
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export function formatINR(amount: number): string {
  return `₹${inrFormatter.format(amount)}`;
}

export interface StatsBarProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function StatsBar({ data, loading, error, onRefresh }: StatsBarProps) {
  if (error) {
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800"
        role="alert"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Dashboard metrics unavailable: {error}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-100"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
          <span className="text-slate-600">Active posts:</span>
          <strong className="tabular-nums text-slate-900">
            {loading && !data ? '—' : (data?.active_posts ?? 0)}
          </strong>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
          <span className="text-slate-600">Inactive posts:</span>
          <strong
            className={`tabular-nums ${
              (data?.inactive_posts ?? 0) > 0 ? 'text-amber-800' : 'text-slate-900'
            }`}
          >
            {loading && !data ? '—' : (data?.inactive_posts ?? 0)}
          </strong>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" aria-hidden="true" />
          <span className="text-slate-600">Closed:</span>
          <strong className="tabular-nums text-slate-900">
            {loading && !data ? '—' : (data?.closed_posts ?? 0)}
          </strong>
        </div>

        <div className="h-4 w-px bg-slate-200" aria-hidden="true" />

        <div>
          <span className="text-slate-600">Vehicles today (IST): </span>
          <strong className="tabular-nums text-slate-900">
            {loading && !data ? '—' : (data?.vehicles_today ?? 0)}
          </strong>
        </div>

        <div
          className={`rounded-full border px-2.5 py-0.5 ${
            (data?.open_cases ?? 0) > 0
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          Open cases:{' '}
          <strong className="tabular-nums">{loading && !data ? '—' : (data?.open_cases ?? 0)}</strong>
        </div>

        <div className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-emerald-950">
          <IndianRupee className="h-3 w-3" aria-hidden="true" />
          <span>Seized cash:</span>
          <strong className="tabular-nums">
            {loading && !data ? '—' : formatINR(data?.seized_cash ?? 0)}
          </strong>
        </div>
      </div>

      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        Refresh
      </button>
    </div>
  );
}

export default StatsBar;
