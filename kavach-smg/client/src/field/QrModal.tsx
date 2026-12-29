import { Check, Copy, RefreshCw, WifiOff, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { ApiError, api } from '../shared/api';

interface QrTokenResponse {
  qr_token: string;
  expires_at: string;
}

export interface QrModalProps {
  checkpost_id: string;
  checkpost_name: string;
  onClose: () => void;
}

export function QrModal({ checkpost_id, checkpost_name, onClose }: QrModalProps) {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [data, setData] = useState<QrTokenResponse | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchToken = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnline(false);
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<QrTokenResponse>(`/api/checkposts/${checkpost_id}/qr-token`);
      setData(res);
      const remaining = Math.max(
        0,
        Math.ceil((new Date(res.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
    } catch (err) {
      setData(null);
      setError(err instanceof ApiError ? err.message : 'Needs network to generate rotating QR.');
    } finally {
      setLoading(false);
    }
  }, [checkpost_id]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void fetchToken();
    };
    const onOffline = () => {
      setOnline(false);
      setData(null);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [fetchToken]);

  useEffect(() => {
    void fetchToken();
  }, [fetchToken]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!data || !online) return;
    const expiresMs = new Date(data.expires_at).getTime();
    const timer = window.setInterval(() => {
      const left = Math.ceil((expiresMs - Date.now()) / 1000);
      if (left <= 0) {
        window.clearInterval(timer);
        setSecondsLeft(0);
        void fetchToken();
      } else {
        setSecondsLeft(left);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [data, online, fetchToken]);

  async function handleCopy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.qr_token);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable on non-secure contexts
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="qr-modal-title" className="text-base font-bold text-slate-900">
              Checkpost Verification QR
            </h2>
            <p className="text-xs text-slate-600">{checkpost_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close QR modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center">
          {!online ? (
            <div className="flex w-full flex-col items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-6 text-center">
              <WifiOff className="h-8 w-8 text-amber-700" aria-hidden="true" />
              <p className="text-sm font-bold text-amber-950">Needs network</p>
              <p className="text-xs text-amber-800">
                Rotating checkpost QR tokens cannot be generated offline. Reconnect to refresh.
              </p>
            </div>
          ) : loading && !data ? (
            <div className="flex h-60 w-60 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
              Generating QR token...
            </div>
          ) : error || !data ? (
            <div className="w-full space-y-3 rounded-lg border border-red-200 bg-red-50 p-5 text-center">
              <p className="text-sm font-semibold text-red-900">
                {error ?? 'Needs network'}
              </p>
              <Button variant="secondary" onClick={() => void fetchToken()} className="text-xs">
                Retry
              </Button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border-2 border-slate-900 bg-white p-4 shadow-sm">
                <QRCodeSVG value={data.qr_token} size={216} level="M" />
              </div>

              <div className="mt-3 flex items-center gap-2">
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${
                    secondsLeft <= 10
                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  Refreshes in {secondsLeft}s
                </span>
                <Button
                  variant="secondary"
                  onClick={() => void fetchToken()}
                  disabled={loading}
                  className="px-2.5 py-1 text-xs"
                >
                  <RefreshCw className={`mr-1 h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </Button>
              </div>

              <p className="mt-2 text-center text-[11px] text-slate-500">
                Show this screen to the Checking Officer. Auto-refreshes at expiry (60 s rotation,
                1-window grace).
              </p>

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="mt-3 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                    Token copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy token (fallback)
                  </>
                )}
              </button>
            </>
          )}
        </div>

        <Button onClick={onClose} className="mt-5 min-h-[44px] w-full">
          Close
        </Button>
      </div>
    </div>
  );
}

export default QrModal;
