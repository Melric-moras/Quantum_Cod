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
        className="mx-4 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FCE6E6] px-4 py-2.5 text-xs text-[#A12323] shadow-[0_4px_20px_rgba(15,35,50,0.05)]"
        role="alert"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Dashboard metrics unavailable: {error}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-full bg-white px-3 py-1 font-semibold text-[#A12323] shadow-xs hover:bg-[#FCE6E6]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="mx-4 mt-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-5 py-3 shadow-[0_4px_20px_rgba(15,35,50,0.05)] sm:mx-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#146C43]" aria-hidden="true" />
          <span className="text-[#5B7080]">Active posts:</span>
          <strong className="tabular-nums text-[#162B3A]">
            {loading && !data ? '—' : (data?.active_posts ?? 0)}
          </strong>
        </div>

        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C99A2E]" aria-hidden="true" />
          <span className="text-[#5B7080]">Inactive posts:</span>
          <strong
            className={`tabular-nums ${
              (data?.inactive_posts ?? 0) > 0 ? 'text-[#9A6300]' : 'text-[#162B3A]'
            }`}
          >
            {loading && !data ? '—' : (data?.inactive_posts ?? 0)}
          </strong>
        </div>

        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#7C909E]" aria-hidden="true" />
          <span className="text-[#5B7080]">Closed:</span>
          <strong className="tabular-nums text-[#162B3A]">
            {loading && !data ? '—' : (data?.closed_posts ?? 0)}
          </strong>
        </div>

        <div className="h-4 w-px bg-[#DCE5E9]" aria-hidden="true" />

        <div>
          <span className="text-[#5B7080]">Vehicles today (IST): </span>
          <strong className="tabular-nums text-[#162B3A]">
            {loading && !data ? '—' : (data?.vehicles_today ?? 0)}
          </strong>
        </div>

        <div
          className={`rounded-full px-3 py-1 font-medium ${
            (data?.open_cases ?? 0) > 0
              ? 'bg-[#FCE6E6] text-[#A12323]'
              : 'bg-[#EEF3F5] text-[#5B7080]'
          }`}
        >
          Open cases:{' '}
          <strong className="tabular-nums">{loading && !data ? '—' : (data?.open_cases ?? 0)}</strong>
        </div>

        <div className="inline-flex items-center gap-1 rounded-full bg-[#E2F5EA] px-3 py-1 font-medium text-[#146C43]">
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
        className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3F5] px-3.5 py-1.5 text-xs font-medium text-[#163244] transition-colors hover:bg-[#DCE5E9]/70 disabled:opacity-50"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        Refresh
      </button>
    </div>
  );
}

export default StatsBar;
