import { MapPin, Navigation, RefreshCw } from 'lucide-react';
import { Button } from '../components/ui/button';

export interface GpsCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function getCurrentPosition(): Promise<GpsCoords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS geolocation is not supported on this device/browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission denied. Enable GPS/location access in browser settings.'));
        } else if (err.code === err.TIMEOUT) {
          reject(new Error('Timed out waiting for a GPS fix. Move to open sky and retry.'));
        } else {
          reject(new Error('Unable to determine your current GPS position.'));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  });
}

export interface GpsCheckProps {
  coords?: GpsCoords | null;
  loading?: boolean;
  error?: string | null;
  targetLat?: number;
  targetLon?: number;
  maxDistanceMeters?: number;
  onRefresh?: () => void;
}

export function GpsCheck({
  coords = null,
  loading = false,
  error = null,
  targetLat,
  targetLon,
  maxDistanceMeters = 150,
  onRefresh,
}: GpsCheckProps) {
  const distance =
    coords && targetLat !== undefined && targetLon !== undefined
      ? haversineMeters(coords.latitude, coords.longitude, targetLat, targetLon)
      : null;
  const withinFence = distance !== null && distance <= maxDistanceMeters;

  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              error
                ? 'bg-red-100 text-red-700'
                : coords
                  ? withinFence === false && distance !== null
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {coords ? (
              <Navigation className="h-4 w-4" aria-hidden="true" />
            ) : (
              <MapPin className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {loading
                ? 'Acquiring GPS location...'
                : error
                  ? 'GPS unavailable'
                  : coords
                    ? 'GPS fix locked'
                    : 'GPS not captured yet'}
            </p>
            {error && <p className="mt-0.5 text-xs text-red-700">{error}</p>}
            {coords && (
              <p className="mt-0.5 font-mono text-xs text-slate-600">
                {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)} (±
                {Math.round(coords.accuracy)} m)
              </p>
            )}
            {distance !== null && (
              <span
                className={`mt-1.5 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  withinFence
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                {formatDistance(distance)} from post ·{' '}
                {withinFence ? `Within ${maxDistanceMeters}m geofence` : `Outside ${maxDistanceMeters}m geofence`}
              </span>
            )}
          </div>
        </div>

        {onRefresh && (
          <Button variant="secondary" onClick={onRefresh} disabled={loading} className="shrink-0 px-2.5 py-1.5 text-xs">
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {coords ? 'Refresh' : 'Retry'}
          </Button>
        )}
      </div>
    </div>
  );
}

export default GpsCheck;
