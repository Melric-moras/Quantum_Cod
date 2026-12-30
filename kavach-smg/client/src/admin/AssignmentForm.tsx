import type { AutoScheduleResult, CheckpostView } from '@shared/types';
import { CalendarClock, CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import type { StaffAssignment, StaffUser } from './PostDrawer';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getTodayIstDateInput(): string {
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface AssignmentFormProps {
  posts: CheckpostView[];
  users: StaffUser[];
  onAssigned: (assignment: StaffAssignment) => void;
  onRosterGenerated?: () => void;
}

export function AssignmentForm({
  posts,
  users,
  onAssigned,
  onRosterGenerated,
}: AssignmentFormProps) {
  const assignableUsers = users.filter((u) => u.is_active && u.role !== 'admin');

  // Auto-Generate Weekly Roster state
  const [shiftHours, setShiftHours] = useState<4 | 6 | 8 | 12>(8);
  const [startDate, setStartDate] = useState<string>(() => getTodayIstDateInput());
  const [weekNumber, setWeekNumber] = useState<number>(1);
  const [generating, setGenerating] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [rosterBanner, setRosterBanner] = useState<string | null>(null);

  // Single manual assignment state
  const [userId, setUserId] = useState('');
  const [checkpostId, setCheckpostId] = useState('');
  const [shiftStart, setShiftStart] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() - 5 * 60 * 1000))
  );
  const [shiftEnd, setShiftEnd] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 12 * 60 * 60 * 1000))
  );
  const [isIncharge, setIsIncharge] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleGenerateRoster(e: FormEvent) {
    e.preventDefault();
    setRosterError(null);
    setRosterBanner(null);
    if (!startDate) {
      setRosterError('Select a start date.');
      return;
    }

    setGenerating(true);
    try {
      const res = await api.post<AutoScheduleResult>('/api/assignments/auto-schedule', {
        shift_hours: shiftHours,
        start_date: startDate,
        week_number: weekNumber,
        replace_auto: true,
      });
      const { min_shifts, max_shifts, officers_scheduled } = res.fairness_summary;
      setRosterBanner(
        `Created ${res.created_count} shifts (${res.shift_hours}h each) • Equal load: ${min_shifts}–${max_shifts} shifts/officer (${officers_scheduled} officers) • Weekly post rotation (Week ${res.week_number}) applied`
      );
      onRosterGenerated?.();
    } catch (err) {
      setRosterError(err instanceof ApiError ? err.message : 'Failed to generate weekly roster');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!userId || !checkpostId) {
      setError('Select both an officer and a checkpost.');
      return;
    }

    const startDateVal = new Date(shiftStart);
    const endDateVal = new Date(shiftEnd);
    if (Number.isNaN(startDateVal.getTime()) || Number.isNaN(endDateVal.getTime())) {
      setError('Provide valid shift start and end times.');
      return;
    }
    if (startDateVal >= endDateVal) {
      setError('Shift end must be after shift start.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.post<StaffAssignment>('/api/assignments', {
        user_id: userId,
        checkpost_id: checkpostId,
        shift_start: startDateVal.toISOString(),
        shift_end: endDateVal.toISOString(),
        is_incharge: isIncharge,
      });
      setSuccess(`Assigned to ${created.checkpost_name}.`);
      onAssigned(created);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          'Shift overlap: this field officer already has an overlapping shift. (Checking officers may hold multiple posts.)'
        );
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to create assignment');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#163244] text-[#E8C56E]">
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-[#162B3A]">Auto-Generate Weekly Roster</h3>
            <p className="mt-0.5 text-xs text-[#5B7080]">
              Deterministic weekly post rotation with greedy equal workload and strict no
              back-to-back shifts. Locked manual shifts are preserved and never overwritten.
            </p>
          </div>
        </div>

        <form onSubmit={handleGenerateRoster} className="mt-4 space-y-3 border-t border-dashed border-[#DCE5E9] pt-4">
          {rosterError && (
            <div
              className="rounded-xl bg-[#FCE6E6] px-3.5 py-2.5 text-xs text-[#A12323]"
              role="alert"
            >
              {rosterError}
            </div>
          )}

          {rosterBanner && (
            <div
              className="flex items-start gap-2 rounded-xl bg-[#E2F5EA] px-3.5 py-2.5 text-xs font-semibold text-[#146C43]"
              role="status"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#146C43]" aria-hidden="true" />
              <span>{rosterBanner}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Shift Duration</span>
              <select
                value={shiftHours}
                onChange={(e) => setShiftHours(Number(e.target.value) as 4 | 6 | 8 | 12)}
                className="mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
              >
                <option value={4}>4 hrs</option>
                <option value={6}>6 hrs</option>
                <option value={8}>8 hrs (Default)</option>
                <option value={12}>12 hrs</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Start Date (IST)</span>
              <Input
                required
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Week Cycle #</span>
              <select
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                className="mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
              >
                <option value={1}>Week 1</option>
                <option value={2}>Week 2</option>
                <option value={3}>Week 3</option>
                <option value={4}>Week 4</option>
              </select>
            </label>

            <div className="flex items-end">
              <Button
                type="submit"
                disabled={generating}
                variant="navy"
                className="w-full text-xs"
              >
                {generating ? 'Generating...' : 'Generate Weekly Roster'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-[#162B3A]">Assign Single Shift (Manual)</h3>
        <p className="mt-0.5 text-xs text-[#5B7080]">
          Manually assigned shifts are locked (Manual) so auto-repair never overwrites them.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-dashed border-[#DCE5E9] pt-4">
          {error && (
            <div
              className="rounded-xl bg-[#FCE6E6] px-3.5 py-2.5 text-xs text-[#A12323]"
              role="alert"
            >
              {error}
            </div>
          )}
          {success && (
            <div
              className="rounded-xl bg-[#E2F5EA] px-3.5 py-2.5 text-xs text-[#146C43]"
              role="status"
            >
              {success}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Officer</span>
              <select
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
              >
                <option value="">Select officer...</option>
                {assignableUsers.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.full_name} ({u.role})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Checkpost</span>
              <select
                required
                value={checkpostId}
                onChange={(e) => setCheckpostId(e.target.value)}
                className="mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
              >
                <option value="">Select checkpost...</option>
                {posts.map((p) => (
                  <option key={p.checkpost_id} value={p.checkpost_id}>
                    {p.checkpost_name} ({p.status})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Shift start</span>
              <Input
                required
                type="datetime-local"
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                className="mt-1.5 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#5B7080]">Shift end</span>
              <Input
                required
                type="datetime-local"
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                className="mt-1.5 text-xs"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#5B7080]">
              <input
                type="checkbox"
                checked={isIncharge}
                onChange={(e) => setIsIncharge(e.target.checked)}
                className="rounded accent-[#C99A2E]"
              />
              Post in-charge
            </label>
            <Button type="submit" disabled={submitting} className="text-xs">
              {submitting ? 'Assigning...' : 'Assign Shift'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export default AssignmentForm;
