import { CheckCircle2, MapPin, RefreshCw } from 'lucide-react';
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

export function StartDuty() {
  const { user, assignment, setAssignment } = useAuth();
  const [assignments, setAssignments] = useState<ActiveAssignment[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [changingShift, setChangingShift] = useState(false);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.get<ActiveAssignment[]>('/api/assignments');
      setAssignments(list);
      if (list.length > 0) {
        const currentMatch = assignment
          ? list.find((a) => a.assignment_id === assignment.assignment_id)
          : undefined;
        setSelectedId((prev) => prev || currentMatch?.assignment_id || list[0].assignment_id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shift assignments');
    } finally {
      setLoading(false);
    }
  }, [assignment]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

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
      setAssignments((prev) =>
        prev.map((a) => (a.assignment_id === updated.assignment_id ? updated : a))
      );
      setChangingShift(false);
    } catch (err) {
      setCheckinError(err instanceof ApiError ? err.message : 'Check-in failed. Retry when online.');
    } finally {
      setCheckingIn(false);
    }
  }

  const activeIsValid =
    assignment && assignment.user_id === user?.user_id && Boolean(assignment.checkin_at);

  if (activeIsValid && !changingShift) {
    const verified = assignment.location_verified === true;
    return (
      <Card className="border-emerald-300 bg-emerald-50/70 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                On Duty
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  verified
                    ? 'border-emerald-400 bg-emerald-100 text-emerald-950'
                    : 'border-amber-400 bg-amber-100 text-amber-950'
                }`}
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {verified ? 'Location verified' : 'Not verified'}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-slate-900">{assignment.checkpost_name}</p>
            <p className="text-[11px] text-slate-600">
              Checked in: {formatIST(assignment.checkin_at)} · Ends:{' '}
              {formatIST(assignment.shift_end)}
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => setChangingShift(true)}
            className="px-2.5 py-1.5 text-xs"
          >
            Switch Shift
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Start Duty — Check In</h2>
          <p className="text-xs text-slate-600">
            Select your assigned shift and check in with GPS before recording vehicle checks.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadAssignments()}
          disabled={loading}
          className="px-2 py-1.5 text-xs"
          aria-label="Refresh assignments"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </Button>
      </div>

      {checkinError && (
        <div
          className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          role="alert"
        >
          {checkinError}
        </div>
      )}

      {loading ? (
        <p className="py-5 text-center text-sm text-slate-600">Loading your shift assignments...</p>
      ) : error ? (
        <div className="mt-3 space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-center">
          <p className="text-xs font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAssignments()} className="text-xs">
            Retry
          </Button>
        </div>
      ) : assignments.length === 0 ? (
        <div className="py-5 text-center">
          <p className="text-sm font-medium text-slate-800">No shift assignments found.</p>
          <p className="mt-1 text-xs text-slate-500">
            Ask Admin to assign you to a checkpost shift, then tap Refresh.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="space-y-2" role="radiogroup" aria-label="Select assigned shift">
            {assignments.map((a) => {
              const selected = selectedId === a.assignment_id;
              return (
                <button
                  key={a.assignment_id}
                  type="button"
                  onClick={() => setSelectedId(a.assignment_id)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold">{a.checkpost_name}</p>
                    {a.is_incharge && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          selected ? 'bg-emerald-500 text-slate-950' : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        In-charge
                      </span>
                    )}
                  </div>
                  <p className={`mt-0.5 text-xs ${selected ? 'text-slate-200' : 'text-slate-600'}`}>
                    {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                  </p>
                  {a.checkin_at && (
                    <p className={`mt-1 text-[11px] ${selected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      Previously checked in at {formatIST(a.checkin_at)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            {activeIsValid && (
              <Button variant="secondary" onClick={() => setChangingShift(false)} className="flex-1">
                Cancel
              </Button>
            )}
            <Button
              disabled={checkingIn || !selectedId}
              onClick={() => void handleCheckIn(selectedId)}
              className="min-h-[48px] flex-1 text-sm font-semibold"
            >
              <MapPin className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {checkingIn ? 'Checking in (GPS)...' : 'Check in with GPS'}
            </Button>
          </div>
          <p className="text-center text-[11px] text-slate-500">
            Missing or distant GPS will NOT block check-in; it is flagged as &ldquo;Not
            verified&rdquo; and audited for Admin review.
          </p>
        </div>
      )}
    </Card>
  );
}

export default StartDuty;
