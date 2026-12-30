import type { CheckpostView, Checklist } from '@shared/types';
import { Html5Qrcode } from 'html5-qrcode';
import { AlertTriangle, Camera, CheckCircle2, ClipboardCheck, QrCode, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import { GpsCheck, getCurrentPosition, type GpsCoords } from './GpsCheck';

const READER_ELEMENT_ID = 'checkmitra-qr-reader';

interface VisitResponse {
  visit_id: string;
  checkpost_id: string;
  visit_at: string;
  distance_meters: number;
  location_verified: boolean;
}

export interface QrScannerProps {
  selectedPost?: CheckpostView | null;
  checklist?: Checklist | null;
  visitRemarks?: string;
  onVisitComplete?: () => void;
}

function classifyVisitError(err: unknown): { title: string; detail: string } {
  if (err instanceof ApiError) {
    if (err.status === 403) {
      if (err.code === 'QR_INVALID' || /qr|expir/i.test(err.message)) {
        return {
          title: 'QR expired (>1 min) or invalid',
          detail:
            'The checkpost QR token rotates every 60 seconds (with 1-window grace). Ask the field officer to display a fresh QR code and scan again. Your checklist is still saved.',
        };
      }
      if (err.code === 'OUT_OF_RANGE' || /range|distance|150/i.test(err.message)) {
        return {
          title: 'Too far (>150m from checkpost)',
          detail: `${err.message} Move closer to the checkpost geofence, refresh GPS, and scan again.`,
        };
      }
      if (err.code === 'NOT_ASSIGNED' || /assign/i.test(err.message)) {
        return {
          title: 'Not assigned to this checkpost',
          detail: 'You do not hold an active checking assignment for the scanned checkpost.',
        };
      }
      return {
        title: 'Verification refused (403)',
        detail: err.message,
      };
    }
    return { title: 'Could not submit visit', detail: err.message };
  }
  return {
    title: 'Verification failed',
    detail: err instanceof Error ? err.message : 'Unable to reach server. Please retry.',
  };
}

export function QrScanner({
  selectedPost = null,
  checklist = null,
  visitRemarks = '',
  onVisitComplete,
}: QrScannerProps) {
  const navigate = useNavigate();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const submittingRef = useRef(false);

  const [coords, setCoords] = useState<GpsCoords | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [showManual, setShowManual] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<{ title: string; detail: string } | null>(null);
  const [verified, setVerified] = useState<VisitResponse | null>(null);

  const refreshGps = useCallback(async (): Promise<GpsCoords | null> => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
      return pos;
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'GPS unavailable');
      return null;
    } finally {
      setGpsLoading(false);
    }
  }, []);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore teardown errors if stream already ended
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    }
    setCameraActive(false);
  }, []);

  const submitVisit = useCallback(
    async (rawToken: string) => {
      if (!checklist || submittingRef.current) return;
      const qr_token = rawToken.trim();
      if (!qr_token) {
        setFailure({ title: 'Missing QR token', detail: 'Scan a valid QR code or paste the token.' });
        return;
      }

      submittingRef.current = true;
      setSubmitting(true);
      setFailure(null);

      try {
        await stopCamera();
        let activeCoords = coords;
        if (!activeCoords) {
          activeCoords = await refreshGps();
        }
        if (!activeCoords) {
          setFailure({
            title: 'GPS location required',
            detail: 'Allow location access and acquire a GPS fix before submitting the visit.',
          });
          return;
        }

        const payload = {
          qr_token,
          latitude: activeCoords.latitude,
          longitude: activeCoords.longitude,
          checklist,
          ...(visitRemarks ? { visit_remarks: visitRemarks } : {}),
        };

        const result = await api.post<VisitResponse>('/api/visits', payload);
        setVerified(result);
      } catch (err) {
        setFailure(classifyVisitError(err));
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [checklist, coords, refreshGps, stopCamera, visitRemarks]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setFailure(null);
    await stopCamera();

    try {
      const scanner = new Html5Qrcode(READER_ELEMENT_ID);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText: string) => {
          void submitVisit(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      scannerRef.current = null;
      setCameraActive(false);
      setShowManual(true);
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Camera permission denied or camera unavailable.';
      setCameraError(
        `Camera scanner could not start (${message}). Use the manual QR token input below.`
      );
    }
  }, [stopCamera, submitVisit]);

  useEffect(() => {
    if (!checklist) return;
    void refreshGps();
    return () => {
      void stopCamera();
    };
  }, [checklist, refreshGps, stopCamera]);

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    void submitVisit(manualToken);
  }

  function handleDone() {
    onVisitComplete?.();
    navigate('/checking');
  }

  if (!checklist) {
    return (
      <div className="p-4">
        <Card className="space-y-3 border-amber-300 bg-amber-50 p-5 text-center">
          <ClipboardCheck className="mx-auto h-9 w-9 text-amber-700" aria-hidden="true" />
          <h1 className="text-base font-bold text-slate-900">Complete checklist first</h1>
          <p className="text-sm text-slate-700">
            Fill out the 5-point supervisory checklist before scanning the QR code so you can submit
            immediately within the 60-second token window.
          </p>
          <Link
            to="/checking/visit"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Go to Visit Checklist
          </Link>
        </Card>
      </div>
    );
  }

  const yesCount = Object.values(checklist).filter(Boolean).length;

  if (verified) {
    return (
      <div className="p-4">
        <Card className="space-y-4 border-emerald-300 bg-emerald-50 p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Visit Verified</h1>
            <p className="mt-1 text-sm text-emerald-900">
              Location and rotating QR token verified successfully.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-left text-xs">
            <div className="rounded-md border border-emerald-200 bg-white p-2.5">
              <p className="text-slate-500">Verified Distance</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                {verified.distance_meters} m
              </p>
            </div>
            <div className="rounded-md border border-emerald-200 bg-white p-2.5">
              <p className="text-slate-500">Verified At (IST)</p>
              <p className="mt-0.5 text-xs font-semibold text-slate-900">
                {formatIST(verified.visit_at)}
              </p>
            </div>
          </div>
          <p className="font-mono text-[11px] text-slate-600">Visit ID: {verified.visit_id}</p>
          <Button onClick={handleDone} className="min-h-[46px] w-full text-sm font-semibold">
            Back to Posts &amp; Alerts
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
        <span>
          <strong>Step 2 of 2:</strong> Checklist ready ({yesCount}/5 Yes)
          {selectedPost ? ` · ${selectedPost.checkpost_name}` : ''}
        </span>
        <Link to="/checking/visit" className="font-semibold text-emerald-800 underline">
          Edit
        </Link>
      </div>

      <GpsCheck
        coords={coords}
        loading={gpsLoading}
        error={gpsError}
        targetLat={selectedPost?.latitude}
        targetLon={selectedPost?.longitude}
        maxDistanceMeters={150}
        onRefresh={() => void refreshGps()}
      />

      {failure && (
        <Card className="border-red-300 bg-red-50 p-4" role="alert">
          <div className="flex items-start gap-2.5">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-red-900">{failure.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-red-800">{failure.detail}</p>
            </div>
          </div>
        </Card>
      )}

      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-slate-800" aria-hidden="true" />
            <h1 className="text-base font-bold text-slate-900">Scan Checkpost QR</h1>
          </div>
          {cameraActive && (
            <Button variant="secondary" onClick={() => void stopCamera()} className="px-2.5 py-1 text-xs">
              Stop Camera
            </Button>
          )}
        </div>

        <div
          id={READER_ELEMENT_ID}
          className={`overflow-hidden rounded-lg border border-slate-300 bg-slate-950 ${
            cameraActive ? 'min-h-[260px]' : 'min-h-0'
          }`}
        />

        {!cameraActive && (
          <Button
            onClick={() => void startCamera()}
            disabled={submitting}
            className="min-h-[48px] w-full text-sm font-semibold"
          >
            <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
            {submitting ? 'Verifying visit...' : 'Start Camera Scanner'}
          </Button>
        )}

        {cameraError && (
          <div
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            role="status"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{cameraError}</span>
          </div>
        )}
      </Card>

      <Card className="p-4">
        <button
          type="button"
          onClick={() => setShowManual((prev) => !prev)}
          className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-800"
          aria-expanded={showManual}
        >
          <span>Manual QR token fallback</span>
          <span className="text-xs font-medium text-slate-500">
            {showManual ? 'Hide' : 'Show'}
          </span>
        </button>

        {showManual && (
          <form onSubmit={handleManualSubmit} className="mt-3 space-y-3">
            <p className="text-xs text-slate-600">
              If the camera cannot scan or permission is blocked, paste the field officer&apos;s
              rotating QR token here.
            </p>
            <Input
              type="text"
              placeholder="Paste qr_token (payload.signature)"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              className="font-mono text-xs"
            />
            <Button
              type="submit"
              disabled={submitting || !manualToken.trim()}
              className="min-h-[44px] w-full text-sm font-semibold"
            >
              {submitting ? 'Verifying & Submitting...' : 'Verify & Submit Visit'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

export default QrScanner;
