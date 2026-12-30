import { MapPin, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { useAuth, type ActiveAssignment } from '../shared/auth';
import { formatIST } from '../shared/formatIST';

function readOptionalGps(): Promise<{ latitude?: number; longitude?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({});
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  });
}

function isShiftActiveNow(a: ActiveAssignment, nowMs: number): boolean {
  const startMs = new Date(a.shift_start).getTime();
  const endMs = new Date(a.shift_end).getTime();
  return !Number.isNaN(startMs) && !Number.isNaN(endMs) && startMs <= nowMs && nowMs <= endMs;
}

export function StartDuty() {
  const { user, assignment, setAssignment } = useAuth();
  const [activeShift, setActiveShift] = useState<ActiveAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);

  const loadCurrentShift = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.get<ActiveAssignment[]>('/api/assignments');
      const nowMs = Date.now();
      const current = list.find((a) => isShiftActiveNow(a, nowMs)) ?? null;
      setActiveShift(current);

      // Sync already checked-in active shift into local auth state if missing locally
      if (
        current &&
        current.checkin_at &&
        (!assignment || assignment.assignment_id !== current.assignment_id || !assignment.checkin_at)
      ) {
        setAssignment(current);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to check current shift status');
    } finally {
      setLoading(false);
    }
  }, [assignment, setAssignment]);

  useEffect(() => {
    void loadCurrentShift();
  }, [loadCurrentShift]);

  async function handleCheckIn(assignmentId: string) {
    setCheckingIn(true);
    setCheckinError(null);
    try {
      const gps = await readOptionalGps();
      const updated = await api.post<ActiveAssignment>('/api/assignments', {
        action: 'check_in',
        assignment_id: assignmentId,
        ...(gps.latitude !== undefined && gps.longitude !== undefined
          ? { latitude: gps.latitude, longitude: gps.longitude }
          : {}),
      });
      setAssignment(updated);
      setActiveShift(updated);
    } catch (err) {
      setCheckinError(err instanceof ApiError ? err.message : 'Check-in failed. Retry when online.');
    } finally {
      setCheckingIn(false);
    }
  }

  const nowMs = Date.now();
  const isLocallyCheckedIn =
    assignment !== null &&
    assignment.user_id === user?.user_id &&
    Boolean(assignment.checkin_at) &&
    isShiftActiveNow(assignment, nowMs);

  // Collapse completely once checked in so the officer lands directly on VehicleForm
  if (isLocallyCheckedIn || (activeShift && activeShift.checkin_at)) {
    return null;
  }

  if (loading) {
    return (
      <Card className="px-4 py-3 text-xs text-slate-600">
        Checking current shift status...
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="flex items-center justify-between gap-2 border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
        <span>{error}</span>
        <Button variant="secondary" onClick={() => void loadCurrentShift()} className="px-2.5 py-1 text-xs">
          <RefreshCw className="mr-1 h-3 w-3" aria-hidden="true" />
          Retry
        </Button>
      </Card>
    );
  }

  if (!activeShift) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-xs text-[#5B7080] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
        <span>No active shift right now — view upcoming shifts in <strong className="text-[#162B3A]">My Schedule</strong></span>
        <button
          type="button"
          onClick={() => void loadCurrentShift()}
          className="shrink-0 rounded-full p-1.5 text-[#7C909E] hover:bg-[#EEF3F5] hover:text-[#163244]"
          aria-label="Refresh active shift"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <Card className="bg-[#E2F5EA] p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">
            {activeShift.checkpost_name} — Current Shift Active
          </p>
          <p className="text-[11px] text-slate-700">
            Ends at {formatIST(activeShift.shift_end)} · GPS check-in ready
          </p>
        </div>

        <Button
          disabled={checkingIn}
          onClick={() => void handleCheckIn(activeShift.assignment_id)}
          className="min-h-[44px] shrink-0 bg-emerald-700 px-4 text-sm font-bold hover:bg-emerald-800"
        >
          <MapPin className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {checkingIn ? 'Checking in...' : 'Check In Now'}
        </Button>
      </div>

      {checkinError && (
        <p className="mt-2 rounded bg-red-100 px-2.5 py-1.5 text-xs font-medium text-red-800" role="alert">
          {checkinError}
        </p>
      )}
    </Card>
  );
}

export default StartDuty;
