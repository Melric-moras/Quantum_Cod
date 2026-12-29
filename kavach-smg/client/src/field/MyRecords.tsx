import type { Movement, Result, VehicleType } from '@shared/types';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import { formatIST } from '../shared/formatIST';

interface MyInspectionRow {
  inspection_id: string;
  checkpost_name: string;
  officer_name: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  movement: Movement;
  result: Result;
  inspected_at: string;
  is_offline: boolean;
  cases: Array<{ case_no: number; reason: string }>;
}

const RESULT_BADGE: Record<Result, string> = {
  clear: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  hold: 'border-amber-400 bg-amber-50 text-amber-950',
  seized: 'border-red-400 bg-red-50 text-red-900',
};

export function MyRecords() {
  const { assignment } = useAuth();
  const [rows, setRows] = useState<MyInspectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = assignment?.checkpost_id
        ? `?checkpost_id=${encodeURIComponent(assignment.checkpost_id)}`
        : '';
      const data = await api.get<MyInspectionRow[]>(`/api/inspections${qs}`);
      setRows(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load inspection records');
    } finally {
      setLoading(false);
    }
  }, [assignment?.checkpost_id]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-bold text-slate-900">Recent Checkpost Records</h1>
          <p className="text-xs text-slate-600">
            {assignment?.checkpost_name ?? 'All assigned posts'}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadRecords()}
          disabled={loading}
          className="px-2.5 py-1.5 text-xs"
        >
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {loading ? (
        <Card className="p-6 text-center text-sm text-slate-600">Loading inspections...</Card>
      ) : error ? (
        <Card className="space-y-2.5 border-red-200 bg-red-50 p-5 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadRecords()} className="text-xs">
            Retry
          </Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-slate-600">
          No inspections recorded at this checkpost yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => (
            <Card key={r.inspection_id} className="p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-base font-bold text-slate-900">{r.vehicle_no}</p>
                  <p className="text-xs capitalize text-slate-600">
                    {r.vehicle_type.replace('_', ' ')} · {r.movement}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${RESULT_BADGE[r.result]}`}
                  >
                    {r.result}
                  </span>
                  {r.cases[0] && (
                    <span className="text-[11px] font-semibold text-slate-700">
                      Case #{r.cases[0].case_no} ({r.cases[0].reason.replace('_', ' ')})
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>{formatIST(r.inspected_at)}</span>
                <span>
                  {r.officer_name}
                  {r.is_offline ? ' · Offline synced' : ''}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default MyRecords;
