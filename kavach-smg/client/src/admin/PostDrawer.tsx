import type { CheckpostView, Role } from '@shared/types';
import { AlertTriangle, CheckCircle2, ClipboardCheck, MapPin, Users, X } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { formatIST } from '../shared/formatIST';
import { formatINR, type DashboardByCheckpost, type DashboardVisit } from './StatsBar';

export interface StaffAssignment {
  assignment_id: string;
  user_id: string;
  checkpost_id: string;
  checkpost_name: string;
  shift_start: string;
  shift_end: string;
  is_incharge: boolean;
  is_manual?: boolean;
  is_active?: boolean;
  checkin_at: string | null;
}

export interface StaffUser {
  user_id: string;
  full_name: string;
  email?: string | null;
  badge_no: string | null;
  rank: string | null;
  role: Role;
  phone: string | null;
  login_id: string;
  station_name: string | null;
  is_active: boolean;
}

const STATUS_BADGE: Record<CheckpostView['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  inactive: {
    label: 'No signal / Inactive',
    className: 'border-amber-400 bg-amber-50 text-amber-950',
  },
  closed: { label: 'Closed', className: 'border-slate-300 bg-slate-100 text-slate-700' },
};

export interface PostDrawerProps {
  post: CheckpostView | null;
  taluk: string;
  stats: DashboardByCheckpost | null;
  assignments: StaffAssignment[];
  usersById: Record<string, StaffUser>;
  lastVisit: DashboardVisit | null;
  onClose: () => void;
}

export function PostDrawer({
  post,
  taluk,
  stats,
  assignments,
  usersById,
  lastVisit,
  onClose,
}: PostDrawerProps) {
  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post) return null;

  const badge = STATUS_BADGE[post.status];
  const checklistValues = lastVisit ? Object.values(lastVisit.checklist ?? {}) : [];
  const checklistYes = checklistValues.filter(Boolean).length;

  return (
    <aside
      className="fixed inset-y-0 right-0 z-[1000] flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
      role="dialog"
      aria-modal="false"
      aria-label={`Checkpost details: ${post.checkpost_name}`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
            >
              {badge.label}
            </span>
            {post.has_open_case && (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-900">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Open case
              </span>
            )}
          </div>
          <h2 className="mt-2 text-lg font-bold text-slate-900">{post.checkpost_name}</h2>
          <p className="text-xs text-slate-600">
            {[post.road_name, post.station_name, `${taluk} taluk`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          aria-label="Close checkpost details"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Entries today</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
              {stats?.entries ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Exits today</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
              {stats?.exits ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
            <p className="text-xs text-emerald-800">Seized cash</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-950">
              {formatINR(stats?.seized_cash ?? 0)}
            </p>
          </div>
          <div
            className={`rounded-lg border p-3 ${
              (stats?.open_cases ?? 0) > 0
                ? 'border-red-200 bg-red-50'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <p className="text-xs text-slate-600">Open cases</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
              {stats?.open_cases ?? 0}
            </p>
          </div>
        </div>

        <section className="space-y-1.5 rounded-lg border border-slate-200 p-3.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-700">
            <MapPin className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span className="font-semibold text-slate-900">Post Details</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-y-1.5">
            <dt className="text-slate-500">Type</dt>
            <dd className="font-medium capitalize text-slate-900">{post.checkpost_type}</dd>
            <dt className="text-slate-500">Priority</dt>
            <dd className="font-medium capitalize text-slate-900">{post.priority}</dd>
            <dt className="text-slate-500">Police Station</dt>
            <dd className="font-medium text-slate-900">{post.station_name ?? '—'}</dd>
            <dt className="text-slate-500">Taluk</dt>
            <dd className="font-medium text-slate-900">{taluk}</dd>
            <dt className="text-slate-500">Coordinates</dt>
            <dd className="font-mono text-slate-900">
              {post.latitude.toFixed(4)}, {post.longitude.toFixed(4)}
            </dd>
            <dt className="text-slate-500">Last update (IST)</dt>
            <dd className="font-medium text-slate-900">{formatIST(post.last_update_at)}</dd>
          </dl>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Assigned Staff ({assignments.length})
            </h3>
          </div>
          {assignments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
              No active staff shifts assigned to this checkpost.
            </p>
          ) : (
            <ul className="space-y-2">
              {assignments.map((a) => {
                const officer = usersById[a.user_id];
                return (
                  <li
                    key={a.assignment_id}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {officer?.full_name ?? 'Officer'}
                          {officer?.rank ? ` (${officer.rank})` : ''}
                        </p>
                        <p className="mt-0.5 capitalize text-slate-600">
                          Role: {officer?.role ?? '—'}
                          {a.is_incharge ? ' · In-charge' : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          a.checkin_at
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-300 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {a.checkin_at ? 'Checked in' : 'Not checked in'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Shift: {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-1.5">
            <ClipboardCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">Last Supervisory Visit</h3>
          </div>
          {!lastVisit ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
              No recent checking officer visit recorded for this post.
            </p>
          ) : (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{lastVisit.officer_name}</p>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {lastVisit.distance_meters} m verified
                </span>
              </div>
              <p className="mt-1 text-slate-600">Visited: {formatIST(lastVisit.visit_at)}</p>
              {checklistValues.length > 0 && (
                <p className="mt-1 text-slate-700">
                  Checklist: <strong>{checklistYes}/{checklistValues.length}</strong> Yes
                </p>
              )}
              {lastVisit.visit_remarks && (
                <p className="mt-1.5 rounded bg-white px-2.5 py-1.5 text-slate-700">
                  {lastVisit.visit_remarks}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="flex gap-2 border-t border-slate-200 bg-slate-50 p-4">
        <Link
          to="/admin/posts"
          className="inline-flex flex-1 items-center justify-center rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Manage Post &amp; Shifts
        </Link>
        <Link
          to="/admin/cases"
          className="inline-flex flex-1 items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
        >
          View Cases
        </Link>
      </div>
    </aside>
  );
}

export default PostDrawer;
