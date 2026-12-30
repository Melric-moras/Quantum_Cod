import { AlertTriangle, CheckCircle2, Mic, MicOff, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '../../components/ui/button';
import { parseInspection, type VoiceParseResult } from './parseInspection';
import { useSpeech } from './useSpeech';

const FIELD_LABELS: Record<string, string> = {
  vehicle_no: 'Vehicle No.',
  vehicle_type: 'Vehicle Type',
  movement: 'Movement',
  source: 'Source',
  destination: 'Destination',
  result: 'Result',
  driver_name: 'Driver Name',
  driver_phone: 'Driver Phone',
  licence_no: 'Licence No.',
  passenger_count: 'Passenger Count',
  passengers: 'Passengers',
  purpose: 'Purpose',
  remarks: 'Remarks',
  documents: 'Documents',
  cash_amount: 'Cash Amount',
  goods_value: 'Goods Value',
  goods_type: 'Goods Type',
  quantity: 'Quantity',
  owner_name: 'Owner Name',
  proof_status: 'Proof Status',
  reason: 'Reason',
  case_no: 'Case #',
};

export interface VoicePanelProps {
  disabled: boolean;
  disabledReason?: string | null;
  missingRequired: string[];
  resetSignal: number;
  onParsed: (result: VoiceParseResult, transcript: string) => void;
}

export function VoicePanel({
  disabled,
  disabledReason,
  missingRequired,
  resetSignal,
  onParsed,
}: VoicePanelProps) {
  const {
    supported,
    listening,
    stopping,
    error,
    hint,
    audioLevel,
    micLabel,
    zeroAudioWarning,
    startListening,
    stopListening,
    clearError,
  } = useSpeech();

  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<VoiceParseResult>(() => parseInspection(''));
  const capturedPointerIdRef = useRef<number | null>(null);

  // Stop listening immediately & clear transcript when parent resets, saves, or closes
  useEffect(() => {
    if (resetSignal === 0) return;
    stopListening(0);
    setTranscript('');
    const empty = parseInspection('');
    setParsed(empty);
    clearError();
  }, [resetSignal, stopListening, clearError]);

  const applyTranscript = (next: string) => {
    setTranscript(next);
    const result = parseInspection(next);
    setParsed(result);
    onParsed(result, next);
  };

  const micDisabled = disabled || !supported;
  const unavailableReason = disabled
    ? (disabledReason ?? 'Check in to your active shift first.')
    : !supported
      ? (error ?? 'Speech recognition is not supported in this browser.')
      : error;

  const handleHoldDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (micDisabled) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
      capturedPointerIdRef.current = e.pointerId;
    } catch {
      capturedPointerIdRef.current = null;
    }
    startListening(transcript, applyTranscript);
  };

  const handleHoldRelease = (e: PointerEvent<HTMLButtonElement>) => {
    if (capturedPointerIdRef.current === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      capturedPointerIdRef.current = null;
    }
    if (listening) {
      // 400ms grace delay so Chrome flushes the last spoken words before stopping
      stopListening(400);
    }
  };

  const handleClearText = () => {
    stopListening(0);
    setTranscript('');
    const empty = parseInspection('');
    setParsed(empty);
    // Notify parent with empty transcript so it resets voice-tracking refs WITHOUT erasing form values
    onParsed(empty, '');
    clearError();
  };

  const resolvedMicName = micLabel || 'Default microphone';

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-900">
          {listening ? (
            <Mic className="h-4 w-4 animate-pulse text-red-600" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4 text-slate-700" aria-hidden="true" />
          )}
          <span>Voice Entry (en-IN) — Never auto-saves</span>
        </div>
        {transcript && (
          <Button
            type="button"
            variant="secondary"
            onClick={handleClearText}
            className="px-2 py-1 text-[11px]"
          >
            <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
            Clear text
          </Button>
        )}
      </div>

      {/* Single full-width Hold to talk button */}
      <div className="space-y-2">
        <button
          type="button"
          disabled={micDisabled}
          onPointerDown={handleHoldDown}
          onPointerUp={handleHoldRelease}
          onPointerCancel={handleHoldRelease}
          onContextMenu={(e) => e.preventDefault()}
          className={`flex min-h-[54px] w-full select-none items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
            micDisabled
              ? 'cursor-not-allowed border border-slate-300 bg-slate-200 text-slate-500'
              : listening
                ? 'bg-red-600 text-white'
                : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
          style={{ WebkitTouchCallout: 'none', touchAction: 'none' }}
        >
          {micDisabled ? (
            <MicOff className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Mic className="h-5 w-5" aria-hidden="true" />
          )}
          <span>
            {listening
              ? stopping
                ? 'Finishing...'
                : 'Listening... Release to finish'
              : 'HOLD TO TALK'}
          </span>
        </button>

        {/* Live animated green mic volume bar & device name */}
        {listening && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold text-slate-700">
                Mic: <span className="font-mono text-slate-900">{resolvedMicName}</span>
              </span>
              <span className="shrink-0 font-mono font-bold text-emerald-700">{audioLevel}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-600 transition-[width] duration-75"
                style={{ width: `${audioLevel}%` }}
                aria-label="Live microphone audio level"
              />
            </div>
            {zeroAudioWarning && (
              <p
                role="alert"
                className="flex items-start gap-1 text-[11px] font-semibold text-red-700"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Mic connected ({resolvedMicName}) but 0 audio level — check Windows Sound Input /
                  unmute headset.
                </span>
              </p>
            )}
          </div>
        )}

        {unavailableReason && (
          <p className="flex items-start gap-1 text-[11px] font-medium text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{unavailableReason}</span>
          </p>
        )}

        {!unavailableReason && hint && (
          <p className="text-[11px] font-medium text-slate-700">{hint}</p>
        )}
      </div>

      {/* Editable live transcript box (always usable for typing/pasting) */}
      <label className="block">
        <span className="text-[11px] font-semibold text-slate-800">
          Transcript (editable — type or paste anytime)
        </span>
        <textarea
          rows={3}
          value={transcript}
          onChange={(e) => applyTranscript(e.target.value)}
          placeholder='e.g. Vehicle number KA 14 CD 5678 Truck Exit Emergency Driver name Ramesh Kumar Coming from Thirthahalli Going to Shivamogga Reason Cash Cash amount 2,50,000'
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
        />
      </label>

      {/* Warnings (incomplete plate / Verify ID) */}
      {parsed.warnings.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-amber-400 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-950"
        >
          {parsed.warnings.map((w) => (
            <p key={w} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Status lists: Filled by voice, Unmatched, Missing required */}
      <div className="space-y-2 text-[11px]">
        {parsed.filled.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Filled by voice:
            </span>
            {parsed.filled.map((key) => (
              <span
                key={key}
                className="rounded-full border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-950"
              >
                {FIELD_LABELS[key] ?? key}
              </span>
            ))}
            {parsed.has_id_number && (
              <span className="rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 font-bold text-amber-950">
                Verify ID
              </span>
            )}
          </div>
        )}

        {parsed.unmatched.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-700">Unmatched:</span>
            {parsed.unmatched.map((chunk, idx) => (
              <span
                key={`${chunk}-${idx}`}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700"
              >
                {chunk}
              </span>
            ))}
          </div>
        )}

        {missingRequired.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-red-900">Missing required:</span>
            {missingRequired.map((label) => (
              <span
                key={label}
                className="rounded-full border border-red-300 bg-red-50 px-2 py-0.5 font-semibold text-red-900"
              >
                {label}
              </span>
            ))}
          </div>
        )}
      </div>

      <p className="text-[10px] text-slate-500">
        Transcripts are never logged or saved. Photo capture and Save check always require manual
        confirmation.
      </p>
    </div>
  );
}

export default VoicePanel;
