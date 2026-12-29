import type { CheckpostView, PinState } from '@shared/types';
import { AlertTriangle, MapPin, Navigation, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import { onSocketReconnect, socket } from '../shared/socket';
import { formatDistance, getCurrentPosition, haversineMeters, type GpsCoords } from './GpsCheck';

const STATUS_STYLE: Record<PinState, { label: string; className: string; dotClass: string }> = {
  active: {
    label: 'Active',
    className: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    dotClass: 'bg-emerald-600',
  },
  inactive: {
    label: 'No signal / Inactive',
    className: 'border-amber-300 bg-amber-50 text-amber-900',
    dotClass: 'bg-amber-500',
  },
  closed: {
    label: 'Closed',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
    dotClass: 'bg-slate-500',
  },
};

export interface PostListProps {
  onStartVisit?: (post: CheckpostView) => void;
  onPostsLoaded?: (posts: CheckpostView[]) => void;
}

export function PostList({ onStartVisit, onPostsLoaded }: PostListProps) {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<CheckpostView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [coords, setCoords] = useState<GpsCoords | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<CheckpostView[]>('/api/checkposts');
      setPosts(data);
      onPostsLoaded?.(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load assigned checkposts');
    } finally {
      setLoading(false);
    }
  }, [onPostsLoaded]);

  const refreshGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'GPS unavailable');
    } finally {
      setGpsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
    void refreshGps();
  }, [loadPosts, refreshGps]);

  useEffect(() => {
    const handleInactive = (payload: { checkpost_id: string; last_update_at: string }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.checkpost_id === payload.checkpost_id
            ? { ...p, status: 'inactive', last_update_at: payload.last_update_at }
            : p
        )
      );
    };
    const handleActive = (payload: { checkpost_id: string; last_update_at: string }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.checkpost_id === payload.checkpost_id
            ? { ...p, status: 'active', last_update_at: payload.last_update_at }
            : p
        )
      );
    };
    const handleVisit = () => {
      void loadPosts();
    };

    socket.on('checkpost:inactive', handleInactive);
    socket.on('checkpost:active', handleActive);
    socket.on('visit:verified', handleVisit);
    const offReconnect = onSocketReconnect(() => {
      void loadPosts();
    });

    return () => {
      socket.off('checkpost:inactive', handleInactive);
      socket.off('checkpost:active', handleActive);
      socket.off('visit:verified', handleVisit);
      offReconnect();
    };
  }, [loadPosts]);

  function handleStartVisit(post: CheckpostView) {
    onStartVisit?.(post);
    navigate('/checking/visit');
  }

  return (
    <section className="space-y-3" aria-labelledby="assigned-posts-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="assigned-posts-heading" className="text-base font-bold text-slate-900">
            Assigned Checkposts
          </h2>
          <p className="text-xs text-slate-600">
            {coords
              ? `Live GPS accuracy ±${Math.round(coords.accuracy)} m`
              : gpsError
                ? `GPS: ${gpsError}`
                : 'Acquiring GPS distance...'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => void refreshGps()}
            disabled={gpsLoading}
            className="px-2.5 py-1.5 text-xs"
          >
            <Navigation className={`mr-1 h-3.5 w-3.5 ${gpsLoading ? 'animate-pulse' : ''}`} aria-hidden="true" />
            GPS
          </Button>
          <Button
            variant="secondary"
            onClick={() => void loadPosts()}
            disabled={loading}
            className="px-2.5 py-1.5 text-xs"
          >
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {loading ? (
        <Card className="p-5 text-center text-sm text-slate-600">Loading assigned checkposts...</Card>
      ) : error ? (
        <Card className="space-y-2.5 border-red-200 bg-red-50 p-5 text-center">
          <p className="text-sm font-medium text-red-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadPosts()}>
            Retry
          </Button>
        </Card>
      ) : posts.length === 0 ? (
        <Card className="p-6 text-center text-sm text-slate-600">
          No active checkposts are currently assigned to your shift.
        </Card>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => {
            const meta = STATUS_STYLE[post.status];
            const dist = coords
              ? haversineMeters(coords.latitude, coords.longitude, post.latitude, post.longitude)
              : null;

            return (
              <Card
                key={post.checkpost_id}
                className={`p-4 ${post.status === 'inactive' ? 'border-amber-300' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{post.checkpost_name}</h3>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {[post.road_name, post.station_name].filter(Boolean).join(' · ') ||
                        post.checkpost_type}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                    {meta.label}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 font-medium text-slate-800">
                    <MapPin className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                    {dist !== null ? `${formatDistance(dist)} away` : 'Distance unavailable'}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-1 capitalize text-slate-700">
                    Priority: {post.priority}
                  </span>
                  {post.has_open_case && (
                    <span className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 font-semibold text-red-800">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Open case
                    </span>
                  )}
                </div>

                <p className="mt-2.5 text-xs text-slate-500">
                  Last update: <span className="font-medium text-slate-700">{formatIST(post.last_update_at)}</span>
                </p>

                <Button
                  onClick={() => handleStartVisit(post)}
                  className="mt-3.5 min-h-[44px] w-full text-sm font-semibold"
                >
                  Start Visit
                </Button>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default PostList;
