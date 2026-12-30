import type { AssignmentOverrideResult, CheckpostView, Role } from '@shared/types';
import { ArrowLeftRight, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import { formatIST } from '../shared/formatIST';
import AssignmentForm from './AssignmentForm';
import { getTaluk } from './MapPage';
import type { StaffAssignment, StaffUser } from './PostDrawer';
import PostForm from './PostForm';

const STATUS_BADGE: Record<CheckpostView['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  inactive: {
    label: 'Inactive',
    className: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  closed: { label: 'Closed', className: 'border-slate-200 bg-slate-100 text-slate-600' },
};

export function PostsPage() {
  const { user: currentUser } = useAuth();
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [assignments, setAssignments] = useState<StaffAssignment[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [editingPost, setEditingPost] = useState<CheckpostView | null>(null);
  const [showPostForm, setShowPostForm] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // District Officials Directory filters
  const [officialSearch, setOfficialSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Swap / Leave manual override modal state
  const [overrideTarget, setOverrideTarget] = useState<StaffAssignment | null>(null);
  const [overrideNewUserId, setOverrideNewUserId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [postList, userList, assignmentList] = await Promise.all([
        api.get<CheckpostView[]>('/api/checkposts'),
        api.get<StaffUser[]>('/api/users'),
        api.get<StaffAssignment[]>('/api/assignments'),
      ]);
      setPosts(postList);
      setUsers(userList);
      setAssignments(assignmentList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load checkposts and staff');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const usersById = useMemo(() => {
    const map: Record<string, StaffUser> = {};
    for (const u of users) map[u.user_id] = u;
    return map;
  }, [users]);

  const activeCountsByPost = useMemo(() => {
    const map: Record<string, number> = {};
    const nowMs = Date.now();
    for (const a of assignments) {
      if (new Date(a.shift_end).getTime() >= nowMs) {
        map[a.checkpost_id] = (map[a.checkpost_id] ?? 0) + 1;
      }
    }
    return map;
  }, [assignments]);

  const activeOfficialsCount = useMemo(
    () => users.filter((u) => u.is_active).length,
    [users]
  );
  const inactiveOfficialsCount = users.length - activeOfficialsCount;

  const filteredOfficials = useMemo(() => {
    const q = officialSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (q) {
        const hay = `${u.full_name} ${u.email ?? ''} ${u.badge_no ?? ''} ${u.login_id} ${u.rank ?? ''} ${u.station_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, officialSearch, roleFilter, statusFilter]);

  async function togglePostStatus(post: CheckpostView) {
    const nextStatus: 'active' | 'closed' = post.status === 'closed' ? 'active' : 'closed';
    setBusyPostId(post.checkpost_id);
    setActionError(null);
    setActionNotice(null);
    try {
      const updated = await api.patch<CheckpostView>(`/api/checkposts/${post.checkpost_id}`, {
        status: nextStatus,
      });
      setPosts((prev) => prev.map((p) => (p.checkpost_id === updated.checkpost_id ? updated : p)));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update checkpost status');
    } finally {
      setBusyPostId(null);
    }
  }

  async function toggleUserActive(u: StaffUser) {
    setBusyUserId(u.user_id);
    setActionError(null);
    setActionNotice(null);
    try {
      const nextActive = !u.is_active;
      const updated = await api.patch<StaffUser>(`/api/users/${u.user_id}/status`, {
        is_active: nextActive,
      });
      setUsers((prev) => prev.map((row) => (row.user_id === updated.user_id ? updated : row)));
      setActionNotice(
        `${updated.full_name} (${updated.email ?? updated.badge_no ?? updated.login_id}) is now ${updated.is_active ? 'Active' : 'Inactive'}.`
      );
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update official status');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleOverrideSubmit(e: FormEvent) {
    e.preventDefault();
    if (!overrideTarget || !overrideNewUserId) {
      setOverrideError('Select a replacement officer.');
      return;
    }
    setOverrideSubmitting(true);
    setOverrideError(null);
    setActionNotice(null);
    setActionError(null);

    try {
      const res = await api.post<AssignmentOverrideResult>('/api/assignments/override', {
        assignment_id: overrideTarget.assignment_id,
        new_user_id: overrideNewUserId,
        ...(overrideReason.trim() ? { reason: overrideReason.trim() } : {}),
      });
      const updatedAssignments = await api.get<StaffAssignment[]>('/api/assignments');
      setAssignments(updatedAssignments);
      setOverrideTarget(null);
      setOverrideNewUserId('');
      setOverrideReason('');
      setActionNotice(
        `Shift updated. ${res.repaired_count} conflicting shift(s) auto-repaired, ${res.untouched_count} untouched.${res.warning ? ` Warning: ${res.warning}` : ''}`
      );
    } catch (err) {
      setOverrideError(err instanceof ApiError ? err.message : 'Failed to override shift');
    } finally {
      setOverrideSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Checkposts, Officials &amp; Shifts</h1>
          <p className="text-xs text-slate-600">
            Manage district checkposts, shift rosters, and official account activation.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setShowPostForm(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-900 bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Checkpost
          </button>
        </div>
      </div>

      {actionError && (
        <div
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          role="alert"
        >
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
          role="status"
        >
          {actionNotice}
        </div>
      )}

      {loading ? (
        <div className="rounded-md border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
          Loading checkposts, officials, and shifts...
        </div>
      ) : error ? (
        <div className="space-y-2 rounded-md border border-red-200 bg-red-50 p-5 text-center">
          <p className="text-xs font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Checkposts Table */}
          <section className="overflow-hidden rounded-md border border-slate-200 bg-white" aria-labelledby="posts-heading">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2">
              <h2 id="posts-heading" className="text-xs font-bold uppercase tracking-wide text-slate-900">
                Checkposts ({posts.length})
              </h2>
            </div>
            {posts.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-600">No checkposts configured.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Checkpost</th>
                      <th className="px-3 py-2">Station / Taluk</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Assigned</th>
                      <th className="px-3 py-2">Last Update (IST)</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {posts.map((post) => {
                      const badge = STATUS_BADGE[post.status];
                      const busy = busyPostId === post.checkpost_id;
                      return (
                        <tr key={post.checkpost_id} className="hover:bg-slate-50">
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-900">{post.checkpost_name}</p>
                            <p className="text-[11px] text-slate-500">
                              {post.road_name ?? post.checkpost_type} |{' '}
                              <span className="capitalize">{post.priority}</span>
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <p className="text-slate-800">{post.station_name ?? '—'}</p>
                            <p className="text-[11px] text-slate-500">
                              {getTaluk(post.station_name)}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                            {activeCountsByPost[post.checkpost_id] ?? 0}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-600">
                            {formatIST(post.last_update_at)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPost(post);
                                  setShowPostForm(true);
                                }}
                                className="h-7 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void togglePostStatus(post)}
                                className="h-7 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {post.status === 'closed' ? 'Reopen' : 'Close'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Shift Assignments & Auto-Scheduler */}
          <section className="space-y-3" aria-labelledby="shifts-heading">
            <h2 id="shifts-heading" className="text-xs font-bold uppercase tracking-wide text-slate-900">
              Shift Assignments ({assignments.length})
            </h2>
            <AssignmentForm
              posts={posts}
              users={users}
              onAssigned={(created) => setAssignments((prev) => [created, ...prev])}
              onRosterGenerated={() => {
                void api
                  .get<StaffAssignment[]>('/api/assignments')
                  .then((list) => setAssignments(list))
                  .catch(() => {});
              }}
            />
            {assignments.length === 0 ? (
              <div className="rounded-md border border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
                No active shift assignments.
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Officer</th>
                        <th className="px-3 py-2">Checkpost</th>
                        <th className="px-3 py-2">Shift Window (IST)</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Check-in</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {assignments.map((a) => {
                        const officer = usersById[a.user_id];
                        const isManual = a.is_manual === true;
                        const isActiveShift = a.is_active !== false;
                        return (
                          <tr key={a.assignment_id} className="hover:bg-slate-50">
                            <td className="px-3 py-2">
                              <p className="font-semibold text-slate-900">
                                {officer?.full_name ?? 'Officer'}
                              </p>
                              <p className="text-[11px] capitalize text-slate-500">
                                {officer?.role ?? '—'}
                                {a.is_incharge ? ' | In-charge' : ''}
                              </p>
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800">
                              {a.checkpost_name}
                            </td>
                            <td className="px-3 py-2 tabular-nums text-slate-600">
                              {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-block rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  isManual
                                    ? 'border-slate-400 bg-slate-100 text-slate-900'
                                    : 'border-slate-200 bg-white text-slate-600'
                                }`}
                              >
                                {isManual ? 'Manual' : 'Auto'}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-block rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  a.checkin_at
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
                              >
                                {a.checkin_at ? formatIST(a.checkin_at) : 'Pending'}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right">
                              {isActiveShift && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOverrideTarget(a);
                                    setOverrideNewUserId('');
                                    setOverrideReason('');
                                    setOverrideError(null);
                                  }}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                                >
                                  <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                                  Swap / Leave
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* District Officials Directory (Replaces Create Officer & Credentials Receipt) */}
          <section className="overflow-hidden rounded-md border border-slate-200 bg-white" aria-labelledby="officials-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 id="officials-heading" className="text-xs font-bold uppercase tracking-wide text-slate-900">
                  District Officials Directory
                </h2>
                <span className="text-[11px] tabular-nums text-slate-600">
                  {activeOfficialsCount} Active / {inactiveOfficialsCount} Inactive
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    value={officialSearch}
                    onChange={(e) => setOfficialSearch(e.target.value)}
                    placeholder="Name, email, or badge"
                    className="h-7 w-48 pl-7 text-xs"
                  />
                </div>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
                  aria-label="Filter officials by role"
                  className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
                >
                  <option value="all">Role: All</option>
                  <option value="admin">Admin</option>
                  <option value="checking">Checking</option>
                  <option value="field">Field</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                  }
                  aria-label="Filter officials by status"
                  className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800"
                >
                  <option value="all">Status: All</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            {filteredOfficials.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No officials match the current filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Officer</th>
                      <th className="px-3 py-2">Official Email</th>
                      <th className="px-3 py-2">Rank</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredOfficials.map((u) => {
                      const isSelf = currentUser?.user_id === u.user_id;
                      const busy = busyUserId === u.user_id;
                      return (
                        <tr key={u.user_id} className="hover:bg-slate-50">
                          <td className="px-3 py-2">
                            <p className="font-semibold text-slate-900">{u.full_name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {u.badge_no ?? u.login_id}
                            </p>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                            {u.email ?? '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-700">{u.rank ?? '—'}</td>
                          <td className="px-3 py-2 capitalize text-slate-700">{u.role}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-block rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                u.is_active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-red-200 bg-red-50 text-red-800'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            {isSelf ? (
                              <span className="inline-block rounded-sm border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-500">
                                Current User
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void toggleUserActive(u)}
                                className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                                  u.is_active
                                    ? 'border-red-300 bg-white text-red-800 hover:bg-red-50'
                                    : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                                }`}
                              >
                                {busy
                                  ? 'Updating...'
                                  : u.is_active
                                    ? 'Deactivate'
                                    : 'Activate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {showPostForm && (
        <PostForm
          initialPost={editingPost}
          users={users}
          assignments={assignments}
          onClose={() => {
            setShowPostForm(false);
            setEditingPost(null);
          }}
          onSaved={(saved, summary) => {
            setPosts((prev) => {
              const exists = prev.some((p) => p.checkpost_id === saved.checkpost_id);
              return exists
                ? prev.map((p) => (p.checkpost_id === saved.checkpost_id ? saved : p))
                : [saved, ...prev];
            });
            setShowPostForm(false);
            setEditingPost(null);

            if (summary) {
              const parts: string[] = [`Saved checkpost "${saved.checkpost_name}".`];
              if (summary.assignedCount > 0) {
                parts.push(`Assigned ${summary.assignedCount} officer(s) for a 12-hour shift.`);
              }
              if (summary.skippedNames.length > 0) {
                parts.push(
                  `Skipped (active shift elsewhere): ${summary.skippedNames.join(', ')}.`
                );
              }
              if (summary.failedNames.length > 0) {
                parts.push(`Failed to assign: ${summary.failedNames.join(', ')}.`);
              }
              setActionNotice(parts.join(' '));
              if (summary.assignedCount > 0) {
                void api
                  .get<StaffAssignment[]>('/api/assignments')
                  .then((list) => setAssignments(list))
                  .catch(() => {});
              }
            }
          }}
        />
      )}

      {overrideTarget && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 id="override-modal-title" className="text-sm font-bold text-slate-900">
                  Swap / Leave Override
                </h2>
                <p className="text-[11px] tabular-nums text-slate-600">
                  {overrideTarget.checkpost_name} | {formatIST(overrideTarget.shift_start)} —{' '}
                  {formatIST(overrideTarget.shift_end)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close override dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleOverrideSubmit} className="space-y-3 p-4">
              {overrideError && (
                <div
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                  role="alert"
                >
                  {overrideError}
                </div>
              )}

              <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                Current officer:{' '}
                <strong>{usersById[overrideTarget.user_id]?.full_name ?? 'Officer'}</strong>. Slot
                will be locked as Manual. Conflicting non-manual shifts for the replacement officer
                will be auto-repaired.
              </p>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Replacement Officer</span>
                <select
                  required
                  value={overrideNewUserId}
                  onChange={(e) => setOverrideNewUserId(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900"
                >
                  <option value="">Select replacement officer...</option>
                  {users
                    .filter(
                      (u) =>
                        u.is_active &&
                        u.role !== 'admin' &&
                        u.user_id !== overrideTarget.user_id
                    )
                    .map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.full_name} ({u.badge_no ?? u.login_id} | {u.role})
                      </option>
                    ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Reason (optional)</span>
                <Input
                  placeholder="e.g. Officer on leave"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="mt-1 h-8 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="secondary" onClick={() => setOverrideTarget(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={overrideSubmitting || !overrideNewUserId}
                  className="bg-slate-900 hover:bg-slate-800"
                >
                  {overrideSubmitting ? 'Updating...' : 'Apply Override'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default PostsPage;
