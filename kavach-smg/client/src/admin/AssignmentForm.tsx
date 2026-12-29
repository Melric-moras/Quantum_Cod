import type { CheckpostView } from '@shared/types';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import type { StaffAssignment, StaffUser } from './PostDrawer';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface AssignmentFormProps {
  posts: CheckpostView[];
  users: StaffUser[];
  onAssigned: (assignment: StaffAssignment) => void;
}

export function AssignmentForm({ posts, users, onAssigned }: AssignmentFormProps) {
  const assignableUsers = users.filter((u) => u.is_active && u.role !== 'admin');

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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!userId || !checkpostId) {
      setError('Select both an officer and a checkpost.');
      return;
    }

    const startDate = new Date(shiftStart);
    const endDate = new Date(shiftEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setError('Provide valid shift start and end times.');
      return;
    }
    if (startDate >= endDate) {
      setError('Shift end must be after shift start.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.post<StaffAssignment>('/api/assignments', {
        user_id: userId,
        checkpost_id: checkpostId,
        shift_start: startDate.toISOString(),
        shift_end: endDate.toISOString(),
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
    <Card className="p-4">
      <h3 className="text-sm font-bold text-slate-900">Assign Officer Shift</h3>
      <p className="mt-0.5 text-xs text-slate-500">
        Field officers cannot hold overlapping shifts. Checking officers may cover multiple posts.
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        {error && (
          <div
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}
        {success && (
          <div
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            role="status"
          >
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Officer</span>
            <select
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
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
            <span className="text-xs font-semibold text-slate-700">Checkpost</span>
            <select
              required
              value={checkpostId}
              onChange={(e) => setCheckpostId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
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
            <span className="text-xs font-semibold text-slate-700">Shift start</span>
            <Input
              required
              type="datetime-local"
              value={shiftStart}
              onChange={(e) => setShiftStart(e.target.value)}
              className="mt-1 text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Shift end</span>
            <Input
              required
              type="datetime-local"
              value={shiftEnd}
              onChange={(e) => setShiftEnd(e.target.value)}
              className="mt-1 text-xs"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isIncharge}
              onChange={(e) => setIsIncharge(e.target.checked)}
              className="rounded border-slate-300"
            />
            Post in-charge
          </label>
          <Button type="submit" disabled={submitting} className="text-xs">
            {submitting ? 'Assigning...' : 'Assign Shift'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default AssignmentForm;
