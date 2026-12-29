import type { AssignmentOverrideResult, CheckpostView, Role } from '@shared/types';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Plus,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import AssignmentForm from './AssignmentForm';
import { getTaluk } from './MapPage';
import type { StaffAssignment, StaffUser } from './PostDrawer';
import PostForm, { OFFICER_RANKS } from './PostForm';

const STATUS_BADGE: Record<CheckpostView['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  inactive: {
    label: 'No signal / Inactive',
    className: 'border-amber-400 bg-amber-50 text-amber-950',
  },
  closed: { label: 'Closed', className: 'border-slate-300 bg-slate-100 text-slate-700' },
};

interface CreatedCredential {
  full_name: string;
  badge_no: string;
  rank: string;
  generated_password: string;
}

interface CreatedUserResponse extends StaffUser {
  generated_password: string;
}

function buildCredentialsReceipt(items: CreatedCredential[]): string {
  const lines: string[] = [
    'KAVACH-SMG - Officer Login Credentials',
    '======================================',
  ];
  items.forEach((item, index) => {
    lines.push(
      `${index + 1}. Officer Name : ${item.full_name}`,
      `   Badge No.    : ${item.badge_no}`,
      `   Rank         : ${item.rank}`,
      `   Password     : ${item.generated_password}`,
      ''
    );
  });
  lines.push('--------------------------------------');
  lines.push('Login requires: Full Name, Badge No., and Password.');
  return lines.join('\n');
}

export function PostsPage() {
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

  // Upgrade 1: Badge-based officer creation (no manual login_id / password)
  const [showUserForm, setShowUserForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newBadgeNo, setNewBadgeNo] = useState('');
  const [newRole, setNewRole] = useState<Role>('field');
  const [newRank, setNewRank] = useState<string>(OFFICER_RANKS[0]);
  const [newPhone, setNewPhone] = useState('');
  const [newStation, setNewStation] = useState('');
  const [userSubmitting, setUserSubmitting] = useState(false);

  // Session credentials receipt
  const [createdCredentials, setCreatedCredentials] = useState<CreatedCredential[]>([]);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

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
      const updated = await api.patch<StaffUser>(`/api/users/${u.user_id}`, {
        is_active: !u.is_active,
      });
      setUsers((prev) => prev.map((row) => (row.user_id === updated.user_id ? updated : row)));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to update officer status');
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionNotice(null);

    if (!newFullName.trim() || !newBadgeNo.trim() || !newRank.trim()) {
      setActionError('Full Name, Badge No., Role, and Rank are all mandatory.');
      return;
    }

    setUserSubmitting(true);
    try {
      const created = await api.post<CreatedUserResponse>('/api/users', {
        full_name: newFullName.trim(),
        badge_no: newBadgeNo.trim(),
        role: newRole,
        rank: newRank,
        ...(newPhone.trim() ? { phone: newPhone.trim() } : {}),
        ...(newStation.trim() ? { station_name: newStation.trim() } : {}),
      });
      const { generated_password, ...userRow } = created;
      setUsers((prev) => [userRow, ...prev]);
      setCreatedCredentials((prev) => [
        {
          full_name: userRow.full_name,
          badge_no: userRow.badge_no ?? userRow.login_id,
          rank: userRow.rank ?? newRank,
          generated_password,
        },
        ...prev,
      ]);
      setActionNotice(
        `Created ${userRow.full_name} (${userRow.badge_no ?? userRow.login_id}). Temporary 6-char password: ${generated_password} — also added to Credentials Receipt.`
      );
      setNewFullName('');
      setNewBadgeNo('');
      setNewPhone('');
      setNewStation('');
      setNewRank(OFFICER_RANKS[0]);
      setShowUserForm(false);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to create officer account');
    } finally {
      setUserSubmitting(false);
    }
  }

  const receiptText = useMemo(
    () => buildCredentialsReceipt(createdCredentials),
    [createdCredentials]
  );

  async function handleCopyReceipt() {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2500);
    } catch {
      setActionError('Could not access clipboard. Select and copy the receipt text manually.');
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
        `Shift updated • ${res.repaired_count} conflicting shift(s) auto-repaired, ${res.untouched_count} schedules untouched${res.warning ? ` (Warning: ${res.warning})` : ''}`
      );
    } catch (err) {
      setOverrideError(err instanceof ApiError ? err.message : 'Failed to override shift');
    } finally {
      setOverrideSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Checkposts, Officers &amp; Shifts</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Configure district checkposts, create badge-based officer accounts, and assign shift
            duties.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            onClick={() => {
              setEditingPost(null);
              setShowPostForm(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Add Checkpost
          </Button>
        </div>
      </div>

      {actionError && (
        <div
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div
          className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span className="font-medium">{actionNotice}</span>
        </div>
      )}

      {loading ? (
        <Card className="p-8 text-center text-sm text-slate-600">
          Loading checkposts, officers, and shifts...
        </Card>
      ) : error ? (
        <Card className="space-y-3 border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <section className="space-y-3" aria-labelledby="posts-heading">
            <h2 id="posts-heading" className="text-base font-bold text-slate-900">
              Checkposts ({posts.length})
            </h2>
            {posts.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-600">
                No checkposts yet. Click &ldquo;Add Checkpost&rdquo; to create one.
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Checkpost</th>
                        <th className="px-4 py-2.5">Station / Taluk</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Assigned</th>
                        <th className="px-4 py-2.5">Last Update (IST)</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {posts.map((post) => {
                        const badge = STATUS_BADGE[post.status];
                        const busy = busyPostId === post.checkpost_id;
                        return (
                          <tr key={post.checkpost_id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{post.checkpost_name}</p>
                              <p className="text-[11px] text-slate-500">
                                {post.road_name ?? post.checkpost_type} ·{' '}
                                <span className="capitalize">{post.priority} priority</span>
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-slate-800">{post.station_name ?? '—'}</p>
                              <p className="text-[11px] text-slate-500">
                                {getTaluk(post.station_name)}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 tabular-nums text-slate-700">
                              {activeCountsByPost[post.checkpost_id] ?? 0} active
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {formatIST(post.last_update_at)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1.5">
                                <Button
                                  variant="secondary"
                                  onClick={() => {
                                    setEditingPost(post);
                                    setShowPostForm(true);
                                  }}
                                  className="px-2.5 py-1 text-xs"
                                >
                                  Edit
                                </Button>
                                <Button
                                  variant={post.status === 'closed' ? 'primary' : 'secondary'}
                                  disabled={busy}
                                  onClick={() => void togglePostStatus(post)}
                                  className="px-2.5 py-1 text-xs"
                                >
                                  {post.status === 'closed' ? 'Reopen' : 'Close'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </section>

          <section className="space-y-3" aria-labelledby="shifts-heading">
            <h2 id="shifts-heading" className="text-base font-bold text-slate-900">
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
              <Card className="p-6 text-center text-sm text-slate-600">
                No shift assignments recorded yet.
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Officer</th>
                        <th className="px-4 py-2.5">Checkpost</th>
                        <th className="px-4 py-2.5">Shift Window (IST)</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Check-in</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {assignments.map((a) => {
                        const officer = usersById[a.user_id];
                        const isManual = a.is_manual === true;
                        const isActiveShift = a.is_active !== false;
                        return (
                          <tr key={a.assignment_id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">
                                {officer?.full_name ?? 'Officer'}
                              </p>
                              <p className="text-[11px] capitalize text-slate-500">
                                {officer?.role ?? '—'}
                                {a.is_incharge ? ' · In-charge' : ''}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-800">
                              {a.checkpost_name}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">
                              {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  isManual
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                                    : 'border-slate-300 bg-slate-100 text-slate-700'
                                }`}
                              >
                                {isManual ? 'Manual' : 'Auto'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  a.checkin_at
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    : 'border-slate-300 bg-slate-50 text-slate-600'
                                }`}
                              >
                                {a.checkin_at ? formatIST(a.checkin_at) : 'Pending check-in'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {isActiveShift && (
                                <Button
                                  variant="secondary"
                                  onClick={() => {
                                    setOverrideTarget(a);
                                    setOverrideNewUserId('');
                                    setOverrideReason('');
                                    setOverrideError(null);
                                  }}
                                  className="px-2.5 py-1 text-xs"
                                >
                                  <ArrowLeftRight className="mr-1 h-3 w-3" aria-hidden="true" />
                                  Swap / Leave
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </section>

          <section className="space-y-3" aria-labelledby="officers-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="officers-heading" className="text-base font-bold text-slate-900">
                Officer Accounts ({users.length})
              </h2>
              <Button variant="secondary" onClick={() => setShowUserForm((prev) => !prev)}>
                <UserPlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {showUserForm ? 'Hide Form' : 'Add Officer'}
              </Button>
            </div>

            {showUserForm && (
              <Card className="p-4">
                <p className="mb-3 text-xs text-slate-600">
                  Badge No. is automatically used as the login ID. A secure 6-character password
                  is auto-generated by the server and shown once in the Credentials Receipt.
                </p>
                <form onSubmit={handleCreateUser} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Full Name *</span>
                      <Input
                        required
                        placeholder="e.g. Ravi Kumar"
                        value={newFullName}
                        onChange={(e) => setNewFullName(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Badge No. *</span>
                      <Input
                        required
                        placeholder="e.g. SMG-204"
                        value={newBadgeNo}
                        onChange={(e) => setNewBadgeNo(e.target.value)}
                        className="mt-1 font-mono text-xs uppercase"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Role *</span>
                      <select
                        required
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as Role)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        <option value="field">Field</option>
                        <option value="checking">Checking</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Rank *</span>
                      <select
                        required
                        value={newRank}
                        onChange={(e) => setNewRank(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                      >
                        {OFFICER_RANKS.map((rank) => (
                          <option key={rank} value={rank}>
                            {rank}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Station</span>
                      <Input
                        placeholder="Optional (e.g. Kumsi PS)"
                        value={newStation}
                        onChange={(e) => setNewStation(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Phone</span>
                      <Input
                        placeholder="Optional"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={() => setShowUserForm(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={userSubmitting}>
                      {userSubmitting ? 'Creating...' : 'Create Officer & Generate Password'}
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {users.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-600">No users found.</Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Officer</th>
                        <th className="px-4 py-2.5">Badge / Login ID</th>
                        <th className="px-4 py-2.5">Role</th>
                        <th className="px-4 py-2.5">Station</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {users.map((u) => {
                        const busy = busyUserId === u.user_id;
                        return (
                          <tr key={u.user_id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">{u.full_name}</p>
                              <p className="text-[11px] text-slate-500">{u.rank ?? '—'}</p>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-700">
                              {u.badge_no ?? u.login_id}
                            </td>
                            <td className="px-4 py-2.5 capitalize text-slate-700">{u.role}</td>
                            <td className="px-4 py-2.5 text-slate-600">{u.station_name ?? '—'}</td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  u.is_active
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    : 'border-slate-300 bg-slate-100 text-slate-600'
                                }`}
                              >
                                {u.is_active ? 'Active' : 'Disabled'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                variant={u.is_active ? 'secondary' : 'primary'}
                                disabled={busy}
                                onClick={() => void toggleUserActive(u)}
                                className="px-2.5 py-1 text-xs"
                              >
                                {u.is_active ? 'Disable' : 'Re-enable'}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* Upgrade 1: Generate Credentials Receipt button below Officer Accounts */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs text-slate-600">
                Credentials created during this admin session are held in memory only and cleared on
                refresh.
              </p>
              <Button
                variant={createdCredentials.length > 0 ? 'primary' : 'secondary'}
                disabled={createdCredentials.length === 0}
                onClick={() => {
                  setCopiedReceipt(false);
                  setShowReceiptModal(true);
                }}
                className="text-xs"
              >
                <FileText className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Generate Credentials Receipt
                <span className="ml-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
                  {createdCredentials.length}
                </span>
              </Button>
            </div>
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
                  `Skipped (already have active shift elsewhere): ${summary.skippedNames.join(', ')}.`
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

      {showReceiptModal && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="credentials-receipt-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReceiptModal(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="credentials-receipt-title" className="text-base font-bold text-slate-900">
                  Officer Credentials Receipt ({createdCredentials.length})
                </h2>
                <p className="text-xs text-slate-600">
                  Copy and paste cleanly into WhatsApp or Notepad. Passwords are not saved in
                  plaintext on the server.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close credentials receipt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-5">
              <div className="space-y-2.5">
                {createdCredentials.map((cred, idx) => (
                  <div
                    key={`${cred.badge_no}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {idx + 1}. {cred.full_name}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {cred.badge_no}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">Rank: {cred.rank}</p>
                    <p className="mt-1 font-mono text-sm font-bold tracking-wider text-slate-950">
                      Password: {cred.generated_password}
                    </p>
                  </div>
                ))}
              </div>

              <pre className="mt-4 overflow-x-auto whitespace-pre rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-200">
                {receiptText}
              </pre>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <Button variant="secondary" onClick={() => setShowReceiptModal(false)}>
                Close
              </Button>
              <Button onClick={() => void handleCopyReceipt()}>
                {copiedReceipt ? (
                  <>
                    <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Copy Receipt
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {overrideTarget && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="override-modal-title" className="text-base font-bold text-slate-900">
                  Swap / Leave Override
                </h2>
                <p className="text-xs text-slate-600">
                  {overrideTarget.checkpost_name} · {formatIST(overrideTarget.shift_start)} —{' '}
                  {formatIST(overrideTarget.shift_end)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close override dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleOverrideSubmit} className="space-y-4 p-5">
              {overrideError && (
                <div
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  role="alert"
                >
                  {overrideError}
                </div>
              )}

              <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                Current officer:{' '}
                <strong>{usersById[overrideTarget.user_id]?.full_name ?? 'Officer'}</strong>. This
                slot will be locked as <strong>Manual</strong>, and only conflicting non-manual
                shifts for the replacement officer will be auto-repaired.
              </p>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Replacement Officer *</span>
                <select
                  required
                  value={overrideNewUserId}
                  onChange={(e) => setOverrideNewUserId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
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
                        {u.full_name} ({u.badge_no ?? u.login_id} · {u.role})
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
                  className="mt-1 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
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
