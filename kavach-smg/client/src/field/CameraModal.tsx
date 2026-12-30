import { AlertTriangle, Camera, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../components/ui/button';

export interface CameraModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export function CameraModal({ open, title, subtitle, onCapture, onClose }: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [starting, setStarting] = useState(false);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track teardown errors
        }
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setReady(false);
  }, []);

  const handleClose = useCallback(() => {
    stopStream();
    onClose();
  }, [onClose, stopStream]);

  useEffect(() => {
    if (!open) {
      stopStream();
      setCameraError(null);
      setStarting(false);
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setReady(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError(
        'Live camera is not available in this browser/device. Use "Upload from Device" below.'
      );
      return;
    }

    setStarting(true);
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      .then(async (stream) => {
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Autoplay fallback handled by muted + playsInline
          }
        }
        if (!cancelled) {
          setReady(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access or use "Upload from Device".'
            : err instanceof Error && err.name === 'NotFoundError'
              ? 'No camera detected on this device. Use "Upload from Device" below.'
              : 'Could not start the camera stream. Use "Upload from Device" below.';
        setCameraError(msg);
      })
      .finally(() => {
        if (!cancelled) setStarting(false);
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, stopStream]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  function handleCaptureClick() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0 || capturing) {
      return;
    }

    setCapturing(true);
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCapturing(false);
      setCameraError('Could not read video frame. Use "Upload from Device" instead.');
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        setCapturing(false);
        if (!blob) {
          setCameraError('Failed to capture image. Please retry or upload from device.');
          return;
        }
        const file = new File([blob], `capture-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        stopStream();
        onCapture(file);
      },
      'image/jpeg',
      0.85
    );
  }

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopStream();
    onCapture(file);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[#163244] text-white shadow-[0_12px_40px_rgba(15,35,50,0.3)]">
        <div className="flex items-start justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 id="camera-modal-title" className="text-base font-bold text-white">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close camera modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex min-h-[260px] items-center justify-center bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`max-h-[60vh] w-full object-contain ${ready && !cameraError ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

          {starting && !cameraError && (
            <p className="px-4 py-12 text-center text-sm text-slate-300">
              Starting camera viewfinder...
            </p>
          )}

          {cameraError && (
            <div className="m-4 flex flex-col items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-950/60 p-5 text-center">
              <AlertTriangle className="h-7 w-7 text-amber-400" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-amber-100">{cameraError}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-white/10 bg-[#163244] p-4 sm:flex-row">
          <Button
            onClick={handleCaptureClick}
            disabled={!ready || capturing || Boolean(cameraError)}
            className="min-h-[46px] flex-1 bg-[#C99A2E] text-sm font-semibold text-white hover:bg-[#B38620]"
          >
            <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
            {capturing ? 'Capturing...' : 'Capture'}
          </Button>

          <label
            className={`inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              cameraError
                ? 'bg-[#C99A2E] text-white hover:bg-[#B38620]'
                : 'bg-[#1F4258] text-white hover:bg-white/15'
            }`}
          >
            <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
            <span>Upload from Device</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export default CameraModal;
