import { CheckCircle2, Lock, Upload, WifiOff, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { ApiError, api } from '../shared/api';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export interface TipModalProps {
  checkpost_id?: string;
  onClose: () => void;
}

export function TipModal({ checkpost_id, onClose }: TipModalProps) {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [tipText, setTipText] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const trimmedLength = tipText.trim().length;
  const textValid = trimmedLength >= 10 && trimmedLength <= 1000;

  function handlePhotoChange(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setPhoto(null);
      return;
    }
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      setError('Only JPEG or PNG images are supported.');
      e.target.value = '';
      setPhoto(null);
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('Photo must be 5 MB or smaller.');
      e.target.value = '';
      setPhoto(null);
      return;
    }
    setPhoto(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!online) {
      setError('You are offline. Private reports require an active network connection and are never queued locally.');
      return;
    }
    if (!textValid) {
      setError('Please enter between 10 and 1000 characters.');
      return;
    }

    const formData = new FormData();
    formData.append('tip_text', tipText.trim());
    const normalisedVehicle = vehicleNo.toUpperCase().replace(/[\s-]+/g, '');
    if (normalisedVehicle) {
      formData.append('vehicle_no', normalisedVehicle);
    }
    if (checkpost_id) {
      formData.append('checkpost_id', checkpost_id);
    }
    if (photo) {
      formData.append('photo', photo);
    }

    setSubmitting(true);
    try {
      await api.post<{ received: boolean }>('/api/tips', formData);
      setSubmitted(true);
      setTipText('');
      setVehicleNo('');
      setPhoto(null);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to submit report. Please check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tip-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="tip-modal-title" className="text-base font-semibold text-slate-900">
                Report Privately
              </h2>
              <p className="text-xs text-slate-500">Anonymous tip to District Control</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">Tip received</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Your report has been delivered without storing your user ID, auth header, IP headers,
              or exact submission time in the app.
            </p>
            <Button onClick={onClose} className="mt-5 w-full">
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            {!online && (
              <div
                className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                role="status"
              >
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  You are currently offline. Private reports are never stored in the offline queue
                  and require a live connection to submit.
                </span>
              </div>
            )}

            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
              <strong className="font-semibold text-slate-800">Privacy notice:</strong> This app
              drops your user ID, authorization, and proxy IP headers before saving, rounds the
              date to UTC midnight (no exact timestamp), strips photo EXIF metadata, and writes no
              audit log or live alert.{' '}
              <span className="font-medium text-slate-700">
                Limit: network, hosting, or database administrators may still infer a sender. This
                is not absolute anonymity.
              </span>
            </div>

            {error && (
              <div
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                role="alert"
              >
                {error}
              </div>
            )}

            <label className="block">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-medium text-slate-800">
                  Tip details <span className="text-red-600">*</span>
                </span>
                <span
                  className={`text-xs tabular-nums ${
                    trimmedLength > 0 && !textValid ? 'font-medium text-red-600' : 'text-slate-500'
                  }`}
                >
                  {trimmedLength}/1000
                </span>
              </div>
              <textarea
                required
                minLength={10}
                maxLength={1000}
                rows={4}
                placeholder="Describe what you observed (minimum 10 characters)..."
                value={tipText}
                onChange={(e) => setTipText(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-800">Vehicle number (optional)</span>
              <input
                type="text"
                placeholder="e.g. KA14MA4821"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase().replace(/[\s-]+/g, ''))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </label>

            <div>
              <span className="block text-sm font-medium text-slate-800">Photo (optional)</span>
              <label className="mt-1 flex cursor-pointer items-center justify-between gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100">
                <span className="flex items-center gap-2 truncate">
                  <Upload className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span className="truncate">
                    {photo ? photo.name : 'Attach JPEG or PNG (max 5 MB, EXIF stripped)'}
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </label>
              {photo && (
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  className="mt-1 text-xs font-medium text-red-700 hover:underline"
                >
                  Remove photo
                </button>
              )}
            </div>

            {checkpost_id && (
              <p className="text-xs text-slate-500">
                Context: this report will be tagged to your current checkpost.
              </p>
            )}

            <div className="flex gap-2.5 pt-1">
              <Button variant="secondary" onClick={onClose} className="flex-1">
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!online || submitting || !textValid}
                className="flex-1"
              >
                {submitting ? 'Submitting...' : 'Submit Tip'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default TipModal;
