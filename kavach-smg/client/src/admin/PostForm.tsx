import type { CheckpostType, CheckpostView, Priority } from '@shared/types';
import L from 'leaflet';
import { ArrowLeft, Crosshair, Maximize2, Minimize2, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { STATION_TO_TALUK } from './MapPage';
import type { StaffAssignment, StaffUser } from './PostDrawer';

const DEFAULT_CENTER: [number, number] = [13.93, 75.57];
const DEFAULT_SHIFT_HOURS = 12;

export const OFFICER_RANKS = [
  'Excise Officer',
  'Revenue Inspector (RI)',
  'Sub Inspector (SI)',
  'Assistant Sub Inspector (ASI)',
  'Head Constable',
  'Women Constable',
  'Communication Officer',
  'Police Sub Inspector (PSI)',
  'DySP',
  'SP / Admin',
] as const;

const pickerIcon = L.divIcon({
  className: '',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  html: '<div style="width:22px;height:22px;border-radius:9999px;background:#0f172a;border:3px solid #10b981;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>',
});

function MapClickPicker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

function MapRecenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      map.setView([lat, lng], map.getZoom());
    }
  }, [lat, lng, map]);
  return null;
}

function MapSizeSync({ enlarged }: { enlarged: boolean }) {
  const map = useMap();
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [enlarged, map]);
  return null;
}

export interface PostSaveSummary {
  post: CheckpostView;
  assignedCount: number;
  skippedNames: string[];
  failedNames: string[];
}

export interface PostFormProps {
  initialPost?: CheckpostView | null;
  users?: StaffUser[];
  assignments?: StaffAssignment[];
  onSaved: (post: CheckpostView, summary?: PostSaveSummary) => void;
  onClose: () => void;
}

export function PostForm({
  initialPost = null,
  users: usersProp,
  assignments: assignmentsProp,
  onSaved,
  onClose,
}: PostFormProps) {
  const isEdit = Boolean(initialPost);
  const [enlarged, setEnlarged] = useState(false);

  const [name, setName] = useState(initialPost?.checkpost_name ?? '');
  const [latitude, setLatitude] = useState<string>(
    initialPost ? String(initialPost.latitude) : String(DEFAULT_CENTER[0])
  );
  const [longitude, setLongitude] = useState<string>(
    initialPost ? String(initialPost.longitude) : String(DEFAULT_CENTER[1])
  );
  const [roadName, setRoadName] = useState(initialPost?.road_name ?? '');
  const [checkpostType, setCheckpostType] = useState<CheckpostType>(
    initialPost?.checkpost_type ?? 'highway'
  );
  const [priority, setPriority] = useState<Priority>(initialPost?.priority ?? 'medium');
  const [stationName, setStationName] = useState(initialPost?.station_name ?? '');

  // Upgrade 4: Existing officers list & selection
  const [loadedUsers, setLoadedUsers] = useState<StaffUser[]>(usersProp ?? []);
  const [loadedAssignments, setLoadedAssignments] = useState<StaffAssignment[]>(
    assignmentsProp ?? []
  );
  const [officersLoading, setOfficersLoading] = useState(!usersProp);

  useEffect(() => {
    if (usersProp) {
      setLoadedUsers(usersProp);
      setOfficersLoading(false);
    } else {
      setOfficersLoading(true);
      api
        .get<StaffUser[]>('/api/users')
        .then((list) => setLoadedUsers(list))
        .catch(() => setLoadedUsers([]))
        .finally(() => setOfficersLoading(false));
    }
  }, [usersProp]);

  useEffect(() => {
    if (assignmentsProp) {
      setLoadedAssignments(assignmentsProp);
    } else if (initialPost) {
      api
        .get<StaffAssignment[]>('/api/assignments')
        .then((list) => setLoadedAssignments(list))
        .catch(() => setLoadedAssignments([]));
    }
  }, [assignmentsProp, initialPost]);

  const alreadyAssignedIds = useMemo(() => {
    const set = new Set<string>();
    if (!initialPost) return set;
    const nowMs = Date.now();
    for (const a of loadedAssignments) {
      if (
        a.checkpost_id === initialPost.checkpost_id &&
        new Date(a.shift_end).getTime() >= nowMs
      ) {
        set.add(a.user_id);
      }
    }
    return set;
  }, [initialPost, loadedAssignments]);

  const [selectedOfficerIds, setSelectedOfficerIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (alreadyAssignedIds.size > 0) {
      setSelectedOfficerIds((prev) => {
        const next = new Set(prev);
        for (const id of alreadyAssignedIds) next.add(id);
        return next;
      });
    }
  }, [alreadyAssignedIds]);

  const groupedOfficers = useMemo(() => {
    const assignable = loadedUsers.filter((u) => u.is_active && u.role !== 'admin');
    const byRank = new Map<string, StaffUser[]>();

    for (const officer of assignable) {
      const rankKey = officer.rank?.trim() || 'Other';
      const bucket = byRank.get(rankKey) ?? [];
      bucket.push(officer);
      byRank.set(rankKey, bucket);
    }

    const orderedGroups: Array<{ rank: string; officers: StaffUser[] }> = [];
    for (const rank of OFFICER_RANKS) {
      const bucket = byRank.get(rank);
      if (bucket?.length) {
        orderedGroups.push({ rank, officers: bucket });
        byRank.delete(rank);
      }
    }
    for (const [rank, bucket] of Array.from(byRank.entries()).sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      if (bucket.length) {
        orderedGroups.push({ rank, officers: bucket });
      }
    }
    return orderedGroups;
  }, [loadedUsers]);

  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const latNum = Number(latitude);
  const lngNum = Number(longitude);
  const validCoords =
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180;

  function toggleOfficer(userId: string) {
    setSelectedOfficerIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function handleUseMyLocation() {
    setError(null);
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Click on the map or enter coordinates manually.'
            : 'Unable to acquire GPS location. Click on the map or enter coordinates manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Checkpost name is required.');
      return;
    }
    if (!validCoords) {
      setError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }

    const payload = {
      checkpost_name: name.trim(),
      latitude: latNum,
      longitude: lngNum,
      ...(roadName.trim() ? { road_name: roadName.trim() } : {}),
      checkpost_type: checkpostType,
      priority,
      ...(stationName.trim() ? { station_name: stationName.trim() } : {}),
    };

    setSubmitting(true);
    try {
      const saved = isEdit
        ? await api.patch<CheckpostView>(`/api/checkposts/${initialPost!.checkpost_id}`, payload)
        : await api.post<CheckpostView>('/api/checkposts', payload);

      // Upgrade 4: Assign newly checked existing officers (default 12-hour shift starting now)
      const newlySelected = Array.from(selectedOfficerIds).filter(
        (id) => !alreadyAssignedIds.has(id)
      );
      let assignedCount = 0;
      const skippedNames: string[] = [];
      const failedNames: string[] = [];

      if (newlySelected.length > 0) {
        const now = new Date();
        const shift_start = now.toISOString();
        const shift_end = new Date(now.getTime() + DEFAULT_SHIFT_HOURS * 3600_000).toISOString();

        for (const officerId of newlySelected) {
          const officer = loadedUsers.find((u) => u.user_id === officerId);
          const label = officer?.full_name ?? officerId;
          try {
            await api.post('/api/assignments', {
              user_id: officerId,
              checkpost_id: saved.checkpost_id,
              shift_start,
              shift_end,
              is_incharge: false,
            });
            assignedCount += 1;
          } catch (assignErr) {
            if (assignErr instanceof ApiError && assignErr.status === 409) {
              skippedNames.push(label);
            } else {
              failedNames.push(label);
            }
          }
        }
      }

      onSaved(saved, { post: saved, assignedCount, skippedNames, failedNames });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save checkpost');
    } finally {
      setSubmitting(false);
    }
  }

  const mapSection = (
    <div
      className={`overflow-hidden rounded-lg border border-slate-300 bg-white ${
        enlarged ? 'flex h-full flex-col' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
        <span className="font-medium text-slate-700">
          Click anywhere on the map to pin location
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="px-2.5 py-1 text-xs"
          >
            <Crosshair className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            {locating ? 'Locating...' : 'Use my location'}
          </Button>
          <button
            type="button"
            onClick={() => setEnlarged((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            aria-label={enlarged ? 'Minimize map' : 'Enlarge map'}
            title={enlarged ? 'Minimize map' : 'Enlarge map'}
          >
            {enlarged ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <div className={enlarged ? 'min-h-[360px] flex-1 w-full' : 'h-56 w-full'}>
        <MapContainer
          center={validCoords ? [latNum, lngNum] : DEFAULT_CENTER}
          zoom={isEdit ? 13 : 10}
          className="h-full w-full"
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapSizeSync enlarged={enlarged} />
          <MapClickPicker
            onPick={(lat, lng) => {
              setLatitude(String(lat));
              setLongitude(String(lng));
            }}
          />
          {validCoords && (
            <>
              <MapRecenter lat={latNum} lng={lngNum} />
              <Marker position={[latNum, lngNum]} icon={pickerIcon} />
            </>
          )}
        </MapContainer>
      </div>
    </div>
  );

  const detailsAndOfficers = (
    <div className="space-y-4">
      {error && (
        <div
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-xs font-semibold text-slate-700">
            Checkpost name <span className="text-red-600">*</span>
          </span>
          <Input
            required
            placeholder="e.g. Sahyadri College Venue Gate"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">
            Latitude <span className="text-red-600">*</span>
          </span>
          <Input
            required
            type="number"
            step="any"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            className="mt-1 font-mono"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">
            Longitude <span className="text-red-600">*</span>
          </span>
          <Input
            required
            type="number"
            step="any"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            className="mt-1 font-mono"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Road name</span>
          <Input
            placeholder="e.g. NH-69"
            value={roadName}
            onChange={(e) => setRoadName(e.target.value)}
            className="mt-1"
          />
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Police station</span>
          <Input
            list="smg-stations"
            placeholder="e.g. Kumsi PS"
            value={stationName}
            onChange={(e) => setStationName(e.target.value)}
            className="mt-1"
          />
          <datalist id="smg-stations">
            {Object.keys(STATION_TO_TALUK).map((station) => (
              <option key={station} value={station} />
            ))}
          </datalist>
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Checkpost type</span>
          <select
            value={checkpostType}
            onChange={(e) => setCheckpostType(e.target.value as CheckpostType)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          >
            <option value="border">Border</option>
            <option value="highway">Highway</option>
            <option value="internal">Internal</option>
          </select>
        </label>

        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Priority</span>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>

      {/* Upgrade 4: Assign Existing Officers to Checkpost */}
      <section className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              Assign Existing Officers to Checkpost
            </h3>
          </div>
          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-800 tabular-nums">
            {selectedOfficerIds.size} selected
          </span>
        </div>
        <p className="text-[11px] text-slate-600">
          Newly checked officers receive a 12-hour shift starting now. Field officers with an
          overlapping shift elsewhere are skipped gracefully.
        </p>

        {officersLoading ? (
          <p className="py-3 text-center text-xs text-slate-500">Loading existing officers...</p>
        ) : groupedOfficers.length === 0 ? (
          <p className="rounded border border-dashed border-slate-300 bg-white p-3 text-center text-xs text-slate-500">
            No active non-admin officers available yet.
          </p>
        ) : (
          <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
            {groupedOfficers.map(({ rank, officers }) => (
              <div key={rank} className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {rank} ({officers.length})
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {officers.map((officer) => {
                    const checked = selectedOfficerIds.has(officer.user_id);
                    const wasAssigned = alreadyAssignedIds.has(officer.user_id);
                    return (
                      <label
                        key={officer.user_id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-emerald-400 bg-emerald-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={wasAssigned}
                            onChange={() => toggleOfficer(officer.user_id)}
                            className="rounded border-slate-300"
                          />
                          <span className="truncate font-semibold text-slate-900">
                            {officer.full_name}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                            {officer.badge_no ?? officer.login_id}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold uppercase text-slate-500">
                          {wasAssigned ? 'Assigned' : officer.role}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl transition-all ${
          enlarged ? 'h-[92vh] w-[96vw] max-w-none' : 'max-h-[92vh] w-full max-w-2xl'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex items-center gap-3">
            {enlarged && (
              <Button
                variant="secondary"
                onClick={() => setEnlarged(false)}
                className="px-2.5 py-1.5 text-xs"
              >
                <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Back / Minimize
              </Button>
            )}
            <div>
              <h2 id="post-form-title" className="text-base font-bold text-slate-900">
                {isEdit ? 'Edit Checkpost' : 'Add Checkpost'}
              </h2>
              <p className="text-xs text-slate-500">
                Click on the map or use GPS to set coordinates, then assign existing officers.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close form"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className={`flex min-h-0 flex-1 flex-col ${enlarged ? 'overflow-hidden' : 'overflow-y-auto'}`}
        >
          <div
            className={
              enlarged
                ? 'grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-[65%_35%]'
                : 'flex flex-1 flex-col gap-4 overflow-y-auto p-5'
            }
          >
            <div className={enlarged ? 'h-full min-h-0' : 'shrink-0'}>{mapSection}</div>
            <div className={enlarged ? 'min-h-0 overflow-y-auto pr-1' : 'shrink-0'}>
              {detailsAndOfficers}
            </div>
          </div>

          <div className="flex shrink-0 justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Checkpost'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default PostForm;
