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
  closed: { label: 'Closed', className: 'border-transparent bg-[#EEF3F5] text-[#5B7080]' },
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
      className="fixed inset-y-0 right-0 z-[1000] flex w-full max-w-md flex-col bg-[#EBF1F3] shadow-[0_8px_40px_rgba(15,35,50,0.2)]"
      role="dialog"
      aria-modal="false"
      aria-label={`Checkpost details: ${post.checkpost_name}`}
    >
      <div className="flex items-start justify-between gap-3 bg-[#163244] px-5 py-4 text-white">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
            >
              {badge.label}
            </span>
            {post.has_open_case && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FCE6E6] px-2.5 py-0.5 text-xs font-semibold text-[#A12323]">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Open case
              </span>
            )}
          </div>
          <h2 className="mt-2 text-lg font-semibold text-white">{post.checkpost_name}</h2>
          <p className="text-xs text-white/70">
            {[post.road_name, post.station_name, `${taluk} taluk`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1.5 text-white/75 hover:bg-[#1F4258] hover:text-white"
          aria-label="Close checkpost details"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
            <p className="text-xs text-[#7C909E]">Entries today</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#162B3A]">
              {stats?.entries ?? 0}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
            <p className="text-xs text-[#7C909E]">Exits today</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#162B3A]">
              {stats?.exits ?? 0}
            </p>
          </div>
          <div className="rounded-2xl bg-[#E2F5EA] p-4">
            <p className="text-xs font-medium text-[#146C43]">Seized cash</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-[#146C43]">
              {formatINR(stats?.seized_cash ?? 0)}
            </p>
          </div>
          <div
            className={`rounded-2xl p-4 ${
              (stats?.open_cases ?? 0) > 0
                ? 'bg-[#FCE6E6]'
                : 'bg-white shadow-[0_4px_20px_rgba(15,35,50,0.05)]'
            }`}
          >
            <p className="text-xs font-medium text-[#5B7080]">Open cases</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#162B3A]">
              {stats?.open_cases ?? 0}
            </p>
          </div>
        </div>

        <section className="space-y-1.5 rounded-2xl bg-white p-4 text-xs shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
          <div className="flex items-center gap-1.5 text-[#5B7080]">
            <MapPin className="h-3.5 w-3.5 text-[#C99A2E]" aria-hidden="true" />
            <span className="font-semibold text-[#162B3A]">Post Details</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-y-2 border-t border-dashed border-[#DCE5E9] pt-2.5">
            <dt className="text-[#7C909E]">Type</dt>
            <dd className="font-medium capitalize text-[#162B3A]">{post.checkpost_type}</dd>
            <dt className="text-[#7C909E]">Priority</dt>
            <dd className="font-medium capitalize text-[#162B3A]">{post.priority}</dd>
            <dt className="text-[#7C909E]">Police Station</dt>
            <dd className="font-medium text-[#162B3A]">{post.station_name ?? '—'}</dd>
            <dt className="text-[#7C909E]">Taluk</dt>
            <dd className="font-medium text-[#162B3A]">{taluk}</dd>
            <dt className="text-[#7C909E]">Coordinates</dt>
            <dd className="font-mono tabular-nums text-[#162B3A]">
              {post.latitude.toFixed(4)}, {post.longitude.toFixed(4)}
            </dd>
            <dt className="text-[#7C909E]">Last update (IST)</dt>
            <dd className="font-medium tabular-nums text-[#162B3A]">{formatIST(post.last_update_at)}</dd>
          </dl>
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-[#C99A2E]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#162B3A]">
              Assigned Staff ({assignments.length})
            </h3>
          </div>
          {assignments.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-xs text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
              No active staff shifts assigned to this checkpost.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {assignments.map((a) => {
                const officer = usersById[a.user_id];
                return (
                  <li
                    key={a.assignment_id}
                    className="rounded-2xl bg-white p-3.5 text-xs shadow-[0_4px_20px_rgba(15,35,50,0.05)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#162B3A]">
                          {officer?.full_name ?? 'Officer'}
                          {officer?.rank ? ` (${officer.rank})` : ''}
                        </p>
                        <p className="mt-0.5 capitalize text-[#5B7080]">
                          Role: {officer?.role ?? '—'}
                          {a.is_incharge ? ' · In-charge' : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          a.checkin_at
                            ? 'bg-[#E2F5EA] text-[#146C43]'
                            : 'bg-[#EEF3F5] text-[#5B7080]'
                        }`}
                      >
                        {a.checkin_at ? 'Checked in' : 'Not checked in'}
                      </span>
                    </div>
                    <p className="mt-2 border-t border-dashed border-[#DCE5E9] pt-2 text-[11px] tabular-nums text-[#7C909E]">
                      Shift: {formatIST(a.shift_start)} — {formatIST(a.shift_end)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <ClipboardCheck className="h-4 w-4 text-[#C99A2E]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#162B3A]">Last Supervisory Visit</h3>
          </div>
          {!lastVisit ? (
            <p className="rounded-2xl bg-white p-4 text-xs text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
              No recent checking officer visit recorded for this post.
            </p>
          ) : (
            <div className="rounded-2xl bg-white p-4 text-xs shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#162B3A]">{lastVisit.officer_name}</p>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E2F5EA] px-2.5 py-0.5 font-semibold text-[#146C43]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {lastVisit.distance_meters} m verified
                </span>
              </div>
              <p className="mt-1 tabular-nums text-[#5B7080]">Visited: {formatIST(lastVisit.visit_at)}</p>
              {checklistValues.length > 0 && (
                <p className="mt-1 text-[#162B3A]">
                  Checklist: <strong>{checklistYes}/{checklistValues.length}</strong> Yes
                </p>
              )}
              {lastVisit.visit_remarks && (
                <p className="mt-2 rounded-xl bg-[#EEF3F5] px-3 py-2 text-[#162B3A]">
                  {lastVisit.visit_remarks}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="flex gap-2.5 bg-white p-4 shadow-[0_-4px_16px_rgba(15,35,50,0.04)]">
        <Link
          to="/admin/posts"
          className="inline-flex flex-1 items-center justify-center rounded-full bg-[#C99A2E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#B38620]"
        >
          Manage Post &amp; Shifts
        </Link>
        <Link
          to="/admin/cases"
          className="inline-flex flex-1 items-center justify-center rounded-full bg-[#EEF3F5] px-4 py-2.5 text-xs font-semibold text-[#163244] transition-colors hover:bg-[#DCE5E9]"
        >
          View Cases
        </Link>
      </div>
    </aside>
  );
}

export default PostDrawer;
