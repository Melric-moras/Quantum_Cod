import type { Result } from '@shared/types';
import { AlertTriangle, WifiOff } from 'lucide-react';
import { formatIST } from '../shared/formatIST';

export interface VehicleHistoryRecord {
  inspected_at: string;
  checkpost_name: string;
  photo_url: string | null;
  result: Result;
  reason: string | null;
}

export interface VehicleHistory {
  vehicle_no: string;
  lookout: boolean;
  records: VehicleHistoryRecord[];
}

export interface MatchBannerProps {
  loading: boolean;
  unavailable: boolean;
  history: VehicleHistory | null;
}

export function MatchBanner({ loading, unavailable, history }: MatchBannerProps) {
  if (loading) {
    return (
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Checking vehicle history across checkposts...
      </div>
    );
  }

  if (unavailable) {
    return (
      <div
        className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
        role="status"
      >
        <WifiOff className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <span>Match check unavailable</span>
      </div>
    );
  }

  if (!history) return null;

  const flaggedRecords = history.records.filter((r) => r.result === 'hold' || r.result === 'seized');
  if (!history.lookout && flaggedRecords.length === 0) return null;

  return (
    <div
      role="alert"
      className={`rounded-lg border-2 p-3.5 ${
        history.lookout
          ? 'border-red-600 bg-red-50 text-red-950'
          : 'border-amber-500 bg-amber-50 text-amber-950'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          className={`mt-0.5 h-5 w-5 shrink-0 ${
            history.lookout ? 'text-red-700' : 'text-amber-700'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-sm font-extrabold uppercase tracking-wide">
              {history.lookout
                ? `Active Lookout Match — ${history.vehicle_no}`
                : `Prior Hold / Seized Record — ${history.vehicle_no}`}
            </p>
            <p className="text-xs">
              {history.lookout
                ? 'This vehicle has an unresolved lookout alert. Verify carefully before clearing.'
                : `${flaggedRecords.length} prior hold/seized record(s) found across district checkposts.`}
            </p>
          </div>

          <ul className="space-y-1.5">
            {history.records.slice(0, 4).map((rec, idx) => (
              <li
                key={`${rec.inspected_at}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-md border border-black/10 bg-white/90 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{rec.checkpost_name}</p>
                  <p className="text-[11px] text-slate-600">{formatIST(rec.inspected_at)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      rec.result === 'seized'
                        ? 'bg-red-100 text-red-900'
                        : rec.result === 'hold'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {rec.result}
                    {rec.reason ? ` · ${rec.reason}` : ''}
                  </span>
                  {rec.photo_url && (
                    <img
                      src={rec.photo_url}
                      alt="Prior inspection photo"
                      className="h-8 w-8 rounded border border-slate-200 object-cover"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-slate-600">
            Cross-post lookup shows no personal details (name, phone, ID, licence, owner, or cash
            amount).
          </p>
        </div>
      </div>
    </div>
  );
}

export default MatchBanner;
