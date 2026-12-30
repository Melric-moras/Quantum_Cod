import type { CheckpostView, PinState } from '@shared/types';
import L from 'leaflet';
import { AlertTriangle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { ApiError, api } from '../shared/api';
import { onSocketReconnect, socket } from '../shared/socket';
import { bypassRoutes } from './bypassRoutes';
import PostDrawer, { type StaffAssignment, type StaffUser } from './PostDrawer';
import StatsBar, { type DashboardData } from './StatsBar';

const MAP_CENTER: [number, number] = [13.93, 75.57];
const MAP_ZOOM = 9;

export const STATION_TO_TALUK: Record<string, string> = {
  'Thirthahalli PS': 'Thirthahalli',
  'Kumsi PS': 'Shivamogga',
  'Soraba PS': 'Soraba',
  'Sagara Rural PS': 'Sagara',
  'Shikaripura PS': 'Shikaripura',
  'Bhadravathi Old Town PS': 'Bhadravathi',
  'Tunga Nagar PS': 'Shivamogga',
  'Hosanagara PS': 'Hosanagara',
};

export function getTaluk(stationName: string | null | undefined): string {
  if (!stationName) return 'Other';
  return STATION_TO_TALUK[stationName] ?? 'Other';
}

const PIN_STYLE_CSS = `
@keyframes checkmitra-pulse-ring {
  0% { transform: translate(-50%, -50%) scale(0.85); opacity: 0.9; }
  70% { transform: translate(-50%, -50%) scale(1.65); opacity: 0; }
  100% { transform: translate(-50%, -50%) scale(1.65); opacity: 0; }
}
.checkmitra-pin-wrap { position: relative; width: 28px; height: 28px; }
.checkmitra-pin-ring {
  position: absolute; top: 50%; left: 50%; width: 28px; height: 28px;
  border-radius: 9999px; border: 3px solid #dc2626;
  transform: translate(-50%, -50%);
  animation: checkmitra-pulse-ring 1.6s ease-out infinite;
  pointer-events: none;
}
.checkmitra-pin-dot {
  position: absolute; top: 50%; left: 50%; width: 18px; height: 18px;
  border-radius: 9999px; border: 2.5px solid #ffffff;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.45);
  transform: translate(-50%, -50%);
}
.checkmitra-pin-badge {
  position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%);
  white-space: nowrap; border-radius: 9999px;
  border: 1px solid #d97706; background: #fef3c7; color: #78350f;
  padding: 1px 7px; font-size: 10px; font-weight: 700;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .checkmitra-pin-ring { animation: none; opacity: 0.85; transform: translate(-50%, -50%) scale(1.18); }
}
`;

const PIN_COLOR: Record<PinState, string> = {
  active: '#16a34a',
  inactive: '#d97706',
  closed: '#64748b',
};

function makeCheckpostIcon(status: PinState, hasOpenCase: boolean): L.DivIcon {
  const color = PIN_COLOR[status];
  const ring = hasOpenCase ? '<span class="checkmitra-pin-ring"></span>' : '';
  const badge =
    status === 'inactive' ? '<span class="checkmitra-pin-badge">No signal / Inactive</span>' : '';
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div class="checkmitra-pin-wrap">${ring}<span class="checkmitra-pin-dot" style="background:${color};"></span>${badge}</div>`,
  });
}

interface SeizureToast {
  id: string;
  case_no: number;
  vehicle_no: string;
  reason: string;
  result: string;
}

export function MapPage() {
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [assignments, setAssignments] = useState<StaffAssignment[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);

  const [postsLoading, setPostsLoading] = useState(true);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [dashLoading, setDashLoading] = useState(true);
  const [dashError, setDashError] = useState<string | null>(null);

  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [stationFilter, setStationFilter] = useState<string>('all');
  const [talukFilter, setTalukFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PinState>('all');
  const [showBypass, setShowBypass] = useState(true);
  const [toasts, setToasts] = useState<SeizureToast[]>([]);

  const loadPosts = useCallback(async () => {
    setPostsLoading(true);
    setPostsError(null);
    try {
      const data = await api.get<CheckpostView[]>('/api/checkposts');
      setPosts(data);
    } catch (err) {
      setPostsError(err instanceof ApiError ? err.message : 'Failed to load checkposts');
    } finally {
      setPostsLoading(false);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    setDashError(null);
    try {
      const [dash, staffAssignments, userList] = await Promise.all([
        api.get<DashboardData>('/api/dashboard'),
        api.get<StaffAssignment[]>('/api/assignments').catch(() => [] as StaffAssignment[]),
        api.get<StaffUser[]>('/api/users').catch(() => [] as StaffUser[]),
      ]);
      setDashboard(dash);
      setAssignments(staffAssignments);
      setUsers(userList);
    } catch (err) {
      setDashError(err instanceof ApiError ? err.message : 'Failed to load dashboard');
    } finally {
      setDashLoading(false);
    }
  }, []);

  const refreshAll = useCallback(() => {
    void loadPosts();
    void loadDashboard();
  }, [loadPosts, loadDashboard]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const handleSeizure = (payload: {
      case_no: number;
      inspection_id: string;
      checkpost_id: string;
      vehicle_no: string;
      reason: string;
      result: string;
    }) => {
      const id = `${payload.inspection_id}-${Date.now()}`;
      setToasts((prev) => [
        {
          id,
          case_no: payload.case_no,
          vehicle_no: payload.vehicle_no,
          reason: payload.reason,
          result: payload.result,
        },
        ...prev.slice(0, 3),
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 10000);
      refreshAll();
    };

    const handleInactive = (payload: { checkpost_id: string; last_update_at: string }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.checkpost_id === payload.checkpost_id
            ? { ...p, status: 'inactive', last_update_at: payload.last_update_at }
            : p
        )
      );
      void loadDashboard();
    };

    const handleActive = (payload: { checkpost_id: string; last_update_at: string }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.checkpost_id === payload.checkpost_id
            ? { ...p, status: 'active', last_update_at: payload.last_update_at }
            : p
        )
      );
      void loadDashboard();
    };

    const handleVisit = () => {
      void loadDashboard();
    };

    socket.on('seizure:new', handleSeizure);
    socket.on('checkpost:inactive', handleInactive);
    socket.on('checkpost:active', handleActive);
    socket.on('visit:verified', handleVisit);
    const offReconnect = onSocketReconnect(() => {
      refreshAll();
    });

    return () => {
      socket.off('seizure:new', handleSeizure);
      socket.off('checkpost:inactive', handleInactive);
      socket.off('checkpost:active', handleActive);
      socket.off('visit:verified', handleVisit);
      offReconnect();
    };
  }, [loadDashboard, refreshAll]);

  const stations = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      if (p.station_name) set.add(p.station_name);
    }
    return Array.from(set).sort();
  }, [posts]);

  const taluks = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      set.add(getTaluk(p.station_name));
    }
    return Array.from(set).sort();
  }, [posts]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (stationFilter !== 'all' && p.station_name !== stationFilter) return false;
      if (talukFilter !== 'all' && getTaluk(p.station_name) !== talukFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [posts, stationFilter, talukFilter, statusFilter]);

  const usersById = useMemo(() => {
    const map: Record<string, StaffUser> = {};
    for (const u of users) map[u.user_id] = u;
    return map;
  }, [users]);

  const selectedPost = useMemo(
    () => posts.find((p) => p.checkpost_id === selectedPostId) ?? null,
    [posts, selectedPostId]
  );

  const selectedStats = useMemo(() => {
    if (!selectedPost || !dashboard) return null;
    return (
      dashboard.by_checkpost.find((b) => b.checkpost_id === selectedPost.checkpost_id) ?? null
    );
  }, [selectedPost, dashboard]);

  const selectedAssignments = useMemo(() => {
    if (!selectedPost) return [];
    const nowMs = Date.now();
    return assignments.filter(
      (a) =>
        a.checkpost_id === selectedPost.checkpost_id &&
        new Date(a.shift_end).getTime() >= nowMs
    );
  }, [selectedPost, assignments]);

  const selectedLastVisit = useMemo(() => {
    if (!selectedPost || !dashboard) return null;
    return (
      dashboard.recent_visits.find((v) => v.checkpost_id === selectedPost.checkpost_id) ?? null
    );
  }, [selectedPost, dashboard]);

  const icons = useMemo(
    () => ({
      active_false: makeCheckpostIcon('active', false),
      active_true: makeCheckpostIcon('active', true),
      inactive_false: makeCheckpostIcon('inactive', false),
      inactive_true: makeCheckpostIcon('inactive', true),
      closed_false: makeCheckpostIcon('closed', false),
      closed_true: makeCheckpostIcon('closed', true),
    }),
    []
  );

  return (
    <div className="flex h-[calc(100vh-100px)] min-h-[540px] flex-col">
      <style>{PIN_STYLE_CSS}</style>

      <StatsBar
        data={dashboard}
        loading={dashLoading}
        error={dashError}
        onRefresh={() => void loadDashboard()}
      />

      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
        <label className="flex items-center gap-1.5 font-medium text-slate-700">
          Taluk:
          <select
            value={talukFilter}
            onChange={(e) => setTalukFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
          >
            <option value="all">All taluks</option>
            {taluks.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 font-medium text-slate-700">
          Station:
          <select
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
          >
            <option value="all">All stations</option>
            {stations.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 font-medium text-slate-700">
          Status:
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PinState)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">No signal / Inactive</option>
            <option value="closed">Closed</option>
          </select>
        </label>

        <label className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={showBypass}
            onChange={(e) => setShowBypass(e.target.checked)}
            className="rounded border-slate-300"
          />
          Show illustrative bypass routes
        </label>

        <span className="ml-auto text-slate-500">
          Showing <strong className="text-slate-900">{filteredPosts.length}</strong> of{' '}
          {posts.length} checkposts
        </span>
      </div>

      <div className="relative flex-1">
        {postsError && (
          <div className="absolute left-1/2 top-4 z-[900] flex -translate-x-1/2 items-center gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-xs text-red-900 shadow-lg">
            <span>{postsError}</span>
            <button
              type="button"
              onClick={() => void loadPosts()}
              className="rounded border border-red-300 bg-white px-2 py-0.5 font-semibold hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {!postsLoading && !postsError && filteredPosts.length === 0 && (
          <div className="absolute left-1/2 top-4 z-[900] -translate-x-1/2 rounded-lg border border-slate-300 bg-white/95 px-4 py-2 text-xs font-medium text-slate-700 shadow-md">
            {posts.length === 0
              ? 'No checkposts configured yet.'
              : 'No checkposts match the selected filters.'}
          </div>
        )}

        {toasts.length > 0 && (
          <div className="fixed right-4 top-28 z-[1100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
            {toasts.map((t) => (
              <div
                key={t.id}
                role="alert"
                className="flex items-start justify-between gap-2 rounded-lg border border-red-400 bg-red-700 p-3 text-white shadow-xl"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="text-xs">
                    <p className="font-bold uppercase tracking-wide">
                      New {t.result} · Case #{t.case_no}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-red-100">
                      {t.vehicle_no} · {t.reason}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  className="rounded p-0.5 text-red-100 hover:bg-red-800 hover:text-white"
                  aria-label="Dismiss alert"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <MapContainer
          center={MAP_CENTER}
          zoom={MAP_ZOOM}
          className="h-full w-full"
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {showBypass &&
            bypassRoutes.map((route) => (
              <Polyline
                key={route.name}
                positions={route.points}
                pathOptions={{
                  color: '#b45309',
                  weight: 3,
                  dashArray: '8 8',
                  opacity: 0.85,
                }}
              >
                <Tooltip sticky>
                  {route.name} (Illustrative, not surveyed)
                </Tooltip>
              </Polyline>
            ))}

          {filteredPosts.map((post) => {
            const iconKey = `${post.status}_${post.has_open_case}` as keyof typeof icons;
            return (
              <Marker
                key={post.checkpost_id}
                position={[post.latitude, post.longitude]}
                icon={icons[iconKey]}
                eventHandlers={{
                  click: () => setSelectedPostId(post.checkpost_id),
                }}
              >
                <Tooltip direction="bottom" offset={[0, 10]}>
                  {post.checkpost_name} ·{' '}
                  {post.status === 'inactive'
                    ? 'No signal / Inactive'
                    : post.status === 'closed'
                      ? 'Closed'
                      : 'Active'}
                  {post.has_open_case ? ' · Open case' : ''}
                </Tooltip>
              </Marker>
            );
          })}
        </MapContainer>

        <div className="pointer-events-auto absolute bottom-4 left-4 z-[800] rounded-lg border border-slate-200 bg-white/95 p-3 text-[11px] text-slate-700 shadow-lg backdrop-blur-sm">
          <p className="font-bold uppercase tracking-wider text-slate-500">Map Legend</p>
          <ul className="mt-1.5 space-y-1">
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-emerald-600" aria-hidden="true" />
              Active checkpost
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-amber-500" aria-hidden="true" />
              No signal / Inactive
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-slate-500" aria-hidden="true" />
              Closed
            </li>
            <li className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded-full border-2 border-red-600" aria-hidden="true" />
              Open case (pulsing ring)
            </li>
            <li className="flex items-center gap-2 border-t border-slate-200 pt-1">
              <span
                className="inline-block w-4 border-t-2 border-dashed border-amber-700"
                aria-hidden="true"
              />
              <span>
                Bypass routes — <strong>Illustrative, not surveyed</strong>
              </span>
            </li>
          </ul>
        </div>
      </div>

      <PostDrawer
        post={selectedPost}
        taluk={selectedPost ? getTaluk(selectedPost.station_name) : 'Other'}
        stats={selectedStats}
        assignments={selectedAssignments}
        usersById={usersById}
        lastVisit={selectedLastVisit}
        onClose={() => setSelectedPostId(null)}
      />
    </div>
  );
}

export default MapPage;
