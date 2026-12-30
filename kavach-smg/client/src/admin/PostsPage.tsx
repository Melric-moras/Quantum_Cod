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
  active: { label: 'Active', className: 'bg-[#E2F5EA] text-[#146C43]' },
  inactive: {
    label: 'Inactive',
    className: 'bg-[#FDF1D6] text-[#9A6300]',
  },
  closed: { label: 'Closed', className: 'bg-[#EEF3F5] text-[#5B7080]' },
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
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#162B3A]">
            Checkposts, Officials &amp; Shifts
          </h1>
          <p className="mt-0.5 text-xs text-[#5B7080]">
            Manage district checkposts, shift rosters, and official account activation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            onClick={() => {
              setEditingPost(null);
              setShowPostForm(true);
            }}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Add Checkpost
          </Button>
        </div>
      </div>

      {actionError && (
        <div
          className="rounded-2xl bg-[#FCE6E6] px-4 py-3 text-xs font-medium text-[#A12323]"
          role="alert"
        >
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div
          className="rounded-2xl bg-[#E2F5EA] px-4 py-3 text-xs font-medium text-[#146C43]"
          role="status"
        >
          {actionNotice}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-white p-10 text-center text-xs text-[#5B7080] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
          Loading checkposts, officials, and shifts...
        </div>
      ) : error ? (
        <div className="space-y-2 rounded-2xl bg-[#FCE6E6] p-6 text-center">
          <p className="text-xs font-medium text-[#A12323]">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {/* Checkposts Table */}
          <section
            className="overflow-hidden rounded-2xl bg-white shadow-[0_4px_20px_rgba(15,35,50,0.05)]"
            aria-labelledby="posts-heading"
          >
            <div className="bg-[#163244] px-5 py-3 text-white">
              <h2 id="posts-heading" className="text-xs font-semibold uppercase tracking-wide">
                Checkposts ({posts.length})
              </h2>
            </div>
            {posts.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#5B7080]">No checkposts configured.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-[#F4F8F9] text-[11px] font-semibold uppercase tracking-wide text-[#5B7080]">
                    <tr>
                      <th className="px-4 py-3">Checkpost</th>
                      <th className="px-4 py-3">Station / Taluk</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Assigned</th>
                      <th className="px-4 py-3">Last Update (IST)</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3F5] bg-white">
                    {posts.map((post) => {
                      const badge = STATUS_BADGE[post.status];
                      const busy = busyPostId === post.checkpost_id;
                      return (
                        <tr key={post.checkpost_id} className="hover:bg-[#F4F8F9]/60">
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-[#162B3A]">{post.checkpost_name}</p>
                            <p className="text-[11px] text-[#7C909E]">
                              {post.road_name ?? post.checkpost_type} |{' '}
                              <span className="capitalize">{post.priority}</span>
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-[#162B3A]">{post.station_name ?? '—'}</p>
                            <p className="text-[11px] text-[#7C909E]">
                              {getTaluk(post.station_name)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-[#162B3A]">
                            {activeCountsByPost[post.checkpost_id] ?? 0}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums text-[#5B7080]">
                            {formatIST(post.last_update_at)}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPost(post);
                                  setShowPostForm(true);
                                }}
                                className="h-7 rounded-full bg-[#EEF3F5] px-3 text-xs font-medium text-[#163244] hover:bg-[#DCE5E9]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void togglePostStatus(post)}
                                className="h-7 rounded-full bg-[#EEF3F5] px-3 text-xs font-medium text-[#163244] hover:bg-[#DCE5E9] disabled:opacity-50"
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
          <section className="space-y-4" aria-labelledby="shifts-heading">
            <h2 id="shifts-heading" className="text-sm font-semibold text-[#162B3A]">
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
              <div className="rounded-2xl bg-white p-8 text-center text-xs text-[#5B7080] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No active shift assignments.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl bg-white shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-[#F4F8F9] text-[11px] font-semibold uppercase tracking-wide text-[#5B7080]">
                      <tr>
                        <th className="px-4 py-3">Officer</th>
                        <th className="px-4 py-3">Checkpost</th>
                        <th className="px-4 py-3">Shift Window (IST)</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Check-in</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF3F5] bg-white">
                      {assignments.map((a) => {
                        const officer = usersById[a.user_id];
                        const isManual = a.is_manual === true;
                        const isActiveShift = a.is_active !== false;
                        return (
                          <tr key={a.assignment_id} className="hover:bg-[#F4F8F9]/60">
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-[#162B3A]">
                                {officer?.full_name ?? 'Officer'}
                              </p>
                              <p className="text-[11px] capitalize text-[#7C909E]">
                                {officer?.role ?? '—'}
                                {a.is_incharge ? ' | In-charge' : ''}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-[#162B3A]">
                              {a.checkpost_name}
                            </td>
                            <td className="px-4 py-3.5 tabular-nums text-[#5B7080]">
                              {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  isManual
                                    ? 'bg-[#E4EFF7] text-[#163244]'
                                    : 'bg-[#EEF3F5] text-[#5B7080]'
                                }`}
                              >
                                {isManual ? 'Manual' : 'Auto'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  a.checkin_at
                                    ? 'bg-[#E2F5EA] text-[#146C43]'
                                    : 'bg-[#EEF3F5] text-[#5B7080]'
                                }`}
                              >
                                {a.checkin_at ? formatIST(a.checkin_at) : 'Pending'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              {isActiveShift && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOverrideTarget(a);
                                    setOverrideNewUserId('');
                                    setOverrideReason('');
                                    setOverrideError(null);
                                  }}
                                  className="inline-flex h-7 items-center gap-1 rounded-full bg-[#EEF3F5] px-3 text-xs font-medium text-[#163244] hover:bg-[#DCE5E9]"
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

          {/* District Officials Directory */}
          <section
            className="overflow-hidden rounded-2xl bg-white shadow-[0_4px_20px_rgba(15,35,50,0.05)]"
            aria-labelledby="officials-heading"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#163244] px-5 py-3 text-white">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 id="officials-heading" className="text-xs font-semibold uppercase tracking-wide">
                  District Officials Directory
                </h2>
                <span className="text-[11px] tabular-nums text-white/70">
                  {activeOfficialsCount} Active / {inactiveOfficialsCount} Inactive
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[#7C909E]"
                    aria-hidden="true"
                  />
                  <Input
                    value={officialSearch}
                    onChange={(e) => setOfficialSearch(e.target.value)}
                    placeholder="Name, email, or badge"
                    className="h-8 w-48 bg-white pl-8 text-xs"
                  />
                </div>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)}
                  aria-label="Filter officials by role"
                  className="h-8 rounded-full border border-transparent bg-white px-3 text-xs text-[#162B3A]"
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
                  className="h-8 rounded-full border border-transparent bg-white px-3 text-xs text-[#162B3A]"
                >
                  <option value="all">Status: All</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            {filteredOfficials.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#7C909E]">
                No officials match the current filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="bg-[#F4F8F9] text-[11px] font-semibold uppercase tracking-wide text-[#5B7080]">
                    <tr>
                      <th className="px-4 py-3">Officer</th>
                      <th className="px-4 py-3">Official Email</th>
                      <th className="px-4 py-3">Rank</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3F5] bg-white">
                    {filteredOfficials.map((u) => {
                      const isSelf = currentUser?.user_id === u.user_id;
                      const busy = busyUserId === u.user_id;
                      return (
                        <tr key={u.user_id} className="hover:bg-[#F4F8F9]/60">
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-[#162B3A]">{u.full_name}</p>
                            <p className="font-mono text-[11px] text-[#7C909E]">
                              {u.badge_no ?? u.login_id}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[11px] text-[#5B7080]">
                            {u.email ?? '—'}
                          </td>
                          <td className="px-4 py-3.5 text-[#5B7080]">{u.rank ?? '—'}</td>
                          <td className="px-4 py-3.5 capitalize text-[#5B7080]">{u.role}</td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                u.is_active
                                  ? 'bg-[#E2F5EA] text-[#146C43]'
                                  : 'bg-[#FCE6E6] text-[#A12323]'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            {isSelf ? (
                              <span className="inline-block rounded-full bg-[#EEF3F5] px-3 py-1 text-[11px] font-medium text-[#5B7080]">
                                Current User
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void toggleUserActive(u)}
                                className={`h-7 rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                                  u.is_active
                                    ? 'bg-[#FCE6E6] text-[#A12323] hover:bg-[#F9D0D0]'
                                    : 'bg-[#E2F5EA] text-[#146C43] hover:bg-[#CCEAD8]'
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
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-[0_12px_40px_rgba(15,35,50,0.22)]">
            <div className="flex items-start justify-between gap-2 bg-[#163244] px-5 py-4 text-white">
              <div>
                <h2 id="override-modal-title" className="text-sm font-semibold text-white">
                  Swap / Leave Override
                </h2>
                <p className="text-[11px] tabular-nums text-white/70">
                  {overrideTarget.checkpost_name} | {formatIST(overrideTarget.shift_start)} —{' '}
                  {formatIST(overrideTarget.shift_end)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="rounded-full p-1 text-white/75 hover:bg-[#1F4258] hover:text-white"
                aria-label="Close override dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleOverrideSubmit} className="space-y-3 p-5">
              {overrideError && (
                <div
                  className="rounded-xl bg-[#FCE6E6] px-3 py-2 text-xs text-[#A12323]"
                  role="alert"
                >
                  {overrideError}
                </div>
              )}

              <p className="rounded-xl bg-[#EEF3F5] px-3.5 py-2.5 text-xs text-[#5B7080]">
                Current officer:{' '}
                <strong className="text-[#162B3A]">
                  {usersById[overrideTarget.user_id]?.full_name ?? 'Officer'}
                </strong>
                . Slot will be locked as Manual. Conflicting non-manual shifts for the replacement
                officer will be auto-repaired.
              </p>

              <label className="block">
                <span className="text-xs font-semibold text-[#5B7080]">Replacement Officer</span>
                <select
                  required
                  value={overrideNewUserId}
                  onChange={(e) => setOverrideNewUserId(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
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
                <span className="text-xs font-semibold text-[#5B7080]">Reason (optional)</span>
                <Input
                  placeholder="e.g. Officer on leave"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="mt-1.5 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setOverrideTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={overrideSubmitting || !overrideNewUserId}>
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
