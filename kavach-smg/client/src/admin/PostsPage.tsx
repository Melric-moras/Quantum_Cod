import type { CheckpostView, Role } from '@shared/types';
import { Plus, RefreshCw, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import AssignmentForm from './AssignmentForm';
import { getTaluk } from './MapPage';
import type { StaffAssignment, StaffUser } from './PostDrawer';
import PostForm from './PostForm';

const STATUS_BADGE: Record<CheckpostView['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  inactive: {
    label: 'No signal / Inactive',
    className: 'border-amber-400 bg-amber-50 text-amber-950',
  },
  closed: { label: 'Closed', className: 'border-slate-300 bg-slate-100 text-slate-700' },
};

export function PostsPage() {
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [assignments, setAssignments] = useState<StaffAssignment[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [editingPost, setEditingPost] = useState<CheckpostView | null>(null);
  const [showPostForm, setShowPostForm] = useState(false);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [showUserForm, setShowUserForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newLoginId, setNewLoginId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('field');
  const [newBadgeNo, setNewBadgeNo] = useState('');
  const [newRank, setNewRank] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newStation, setNewStation] = useState('');
  const [userSubmitting, setUserSubmitting] = useState(false);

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
    if (newPassword.length < 8) {
      setActionError('Password must be at least 8 characters.');
      return;
    }

    setUserSubmitting(true);
    try {
      const created = await api.post<StaffUser>('/api/users', {
        full_name: newFullName.trim(),
        login_id: newLoginId.trim(),
        password: newPassword,
        role: newRole,
        ...(newBadgeNo.trim() ? { badge_no: newBadgeNo.trim() } : {}),
        ...(newRank.trim() ? { rank: newRank.trim() } : {}),
        ...(newPhone.trim() ? { phone: newPhone.trim() } : {}),
        ...(newStation.trim() ? { station_name: newStation.trim() } : {}),
      });
      setUsers((prev) => [created, ...prev]);
      setNewFullName('');
      setNewLoginId('');
      setNewPassword('');
      setNewBadgeNo('');
      setNewRank('');
      setNewPhone('');
      setNewStation('');
      setShowUserForm(false);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to create officer account');
    } finally {
      setUserSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Checkposts, Officers &amp; Shifts</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Configure district checkposts, manage officer accounts, and assign shift duties.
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
            />
            {assignments.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-600">
                No shift assignments recorded yet.
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Officer</th>
                        <th className="px-4 py-2.5">Checkpost</th>
                        <th className="px-4 py-2.5">Shift Window (IST)</th>
                        <th className="px-4 py-2.5">Check-in</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {assignments.map((a) => {
                        const officer = usersById[a.user_id];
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
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  a.checkin_at
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    : 'border-slate-300 bg-slate-50 text-slate-600'
                                }`}
                              >
                                {a.checkin_at ? formatIST(a.checkin_at) : 'Pending check-in'}
                              </span>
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
                <form onSubmit={handleCreateUser} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Full name *</span>
                      <Input
                        required
                        value={newFullName}
                        onChange={(e) => setNewFullName(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Login ID *</span>
                      <Input
                        required
                        value={newLoginId}
                        onChange={(e) => setNewLoginId(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">
                        Password (8+ chars) *
                      </span>
                      <Input
                        required
                        type="password"
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Role *</span>
                      <select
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
                      <span className="text-xs font-semibold text-slate-700">Rank</span>
                      <Input
                        placeholder="e.g. PSI"
                        value={newRank}
                        onChange={(e) => setNewRank(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Badge No.</span>
                      <Input
                        placeholder="e.g. T-105"
                        value={newBadgeNo}
                        onChange={(e) => setNewBadgeNo(e.target.value)}
                        className="mt-1 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Station</span>
                      <Input
                        placeholder="e.g. Kumsi PS"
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
                      {userSubmitting ? 'Creating...' : 'Create Account'}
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
                        <th className="px-4 py-2.5">Login ID</th>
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
                              <p className="text-[11px] text-slate-500">
                                {[u.rank, u.badge_no].filter(Boolean).join(' · ') || '—'}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-700">{u.login_id}</td>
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
          </section>
        </>
      )}

      {showPostForm && (
        <PostForm
          initialPost={editingPost}
          onClose={() => {
            setShowPostForm(false);
            setEditingPost(null);
          }}
          onSaved={(saved) => {
            setPosts((prev) => {
              const exists = prev.some((p) => p.checkpost_id === saved.checkpost_id);
              return exists
                ? prev.map((p) => (p.checkpost_id === saved.checkpost_id ? saved : p))
                : [saved, ...prev];
            });
            setShowPostForm(false);
            setEditingPost(null);
          }}
        />
      )}
    </div>
  );
}

export default PostsPage;
