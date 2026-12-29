import type { CheckpostType, CheckpostView, Priority } from '@shared/types';
import L from 'leaflet';
import { Crosshair, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { STATION_TO_TALUK } from './MapPage';

const DEFAULT_CENTER: [number, number] = [13.93, 75.57];

const pickerIcon = L.divIcon({
  className: '',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
  html: '<div style="width:22px;height:22px;border-radius:9999px;background:#0f172a;border:3px solid #10b981;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>',
});

function MapClickPicker({
  onPick,
}: {
  onPick: (lat: number, lng: number) => void;
}) {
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

export interface PostFormProps {
  initialPost?: CheckpostView | null;
  onSaved: (post: CheckpostView) => void;
  onClose: () => void;
}

export function PostForm({ initialPost = null, onSaved, onClose }: PostFormProps) {
  const isEdit = Boolean(initialPost);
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
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save checkpost');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="post-form-title" className="text-base font-bold text-slate-900">
              {isEdit ? 'Edit Checkpost' : 'Add Checkpost'}
            </h2>
            <p className="text-xs text-slate-500">
              Click on the map or use GPS to set exact checkpost coordinates.
            </p>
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              role="alert"
            >
              {error}
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-slate-300">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
              <span className="font-medium text-slate-700">Click anywhere on the map to pin location</span>
              <Button
                variant="secondary"
                onClick={handleUseMyLocation}
                disabled={locating}
                className="px-2.5 py-1 text-xs"
              >
                <Crosshair className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                {locating ? 'Locating...' : 'Use my location'}
              </Button>
            </div>
            <div className="h-56 w-full">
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

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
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
