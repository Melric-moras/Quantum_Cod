import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function mapSpeechError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Allow mic access in browser settings or type below.';
    case 'network':
      return 'Speech recognition network error. Check connectivity or type/paste below.';
    case 'audio-capture':
      return 'No microphone detected. Connect a mic or type/paste below.';
    case 'aborted':
      return '';
    default:
      return `Speech recognition unavailable (${code}). You can type or paste below.`;
  }
}

export interface StartListeningOptions {
  autoStopAfterSilenceMs?: number;
}

export interface UseSpeechResult {
  supported: boolean;
  listening: boolean;
  stopping: boolean;
  error: string | null;
  hint: string | null;
  audioLevel: number;
  micLabel: string | null;
  zeroAudioWarning: boolean;
  startListening: (
    baseText: string,
    onTranscript: (nextText: string) => void,
    options?: StartListeningOptions
  ) => void;
  stopListening: (graceDelayMs?: number) => void;
  clearError: () => void;
}

export function useSpeech(): UseSpeechResult {
  const ctor = getSpeechRecognitionCtor();
  const supported = ctor !== null;

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const peakLevelRef = useRef(0);
  const startedAtRef = useRef(0);
  const lastActivityAtRef = useRef(0);
  const activeRef = useRef(false);
  const sessionIdRef = useRef(0);

  const [listening, setListening] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [micLabel, setMicLabel] = useState<string | null>(null);
  const [zeroAudioWarning, setZeroAudioWarning] = useState(false);
  const [error, setError] = useState<string | null>(
    supported
      ? null
      : 'Speech recognition is not supported in this browser (use Chrome/Edge), or type/paste below.'
  );

  const cleanupAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => {
        // Ignore close errors
      });
    }
    setAudioLevel(0);
  }, []);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current !== null) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const finalizeStop = useCallback(
    (abortMode = false) => {
      clearStopTimer();
      activeRef.current = false;
      setStopping(false);
      setListening(false);
      setHint(null);
      cleanupAudio();

      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        try {
          if (abortMode) rec.abort();
          else rec.stop();
        } catch {
          // Ignore already-stopped errors
        }
      }
    },
    [clearStopTimer, cleanupAudio]
  );

  const stopListening = useCallback(
    (graceDelayMs = 0) => {
      clearStopTimer();
      if (!recognitionRef.current && !activeRef.current) {
        setListening(false);
        setStopping(false);
        cleanupAudio();
        return;
      }

      if (graceDelayMs > 0) {
        setStopping(true);
        setHint('Finishing last spoken words...');
        stopTimerRef.current = setTimeout(() => {
          stopTimerRef.current = null;
          finalizeStop(false);
        }, graceDelayMs);
      } else {
        finalizeStop(true);
      }
    },
    [clearStopTimer, cleanupAudio, finalizeStop]
  );

  const clearError = useCallback(() => {
    if (supported) setError(null);
    setHint(null);
    setZeroAudioWarning(false);
  }, [supported]);

  const startAudioMeter = useCallback(
    async (sessionId: number, autoStopAfterSilenceMs?: number) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        return;
      }
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) return;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (sessionId !== sessionIdRef.current || !activeRef.current) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const track = stream.getAudioTracks()[0];
        setMicLabel(track?.label || 'Default microphone');

        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let lastUiUpdate = 0;

        const tick = (nowMs: number) => {
          if (sessionId !== sessionIdRef.current || !activeRef.current) return;

          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          let maxDev = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const dev = Math.abs(dataArray[i] - 128);
            if (dev > maxDev) maxDev = dev;
            sumSq += dev * dev;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          // Scale RMS gently to 0-100 so normal laptop speech fills the bar clearly
          const level = maxDev === 0 ? 0 : Math.min(100, Math.round(rms * 3.2));

          if (level > peakLevelRef.current) {
            peakLevelRef.current = level;
          }
          if (level > 3) {
            lastActivityAtRef.current = Date.now();
            setZeroAudioWarning(false);
          }

          if (nowMs - lastUiUpdate >= 60) {
            lastUiUpdate = nowMs;
            setAudioLevel(level);

            const elapsed = Date.now() - startedAtRef.current;
            if (elapsed >= 1500 && peakLevelRef.current === 0) {
              setZeroAudioWarning(true);
            }
          }

          if (
            autoStopAfterSilenceMs &&
            autoStopAfterSilenceMs > 0 &&
            Date.now() - lastActivityAtRef.current >= autoStopAfterSilenceMs
          ) {
            setHint('Stopped automatically after 4 seconds of silence.');
            finalizeStop(false);
            return;
          }

          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Meter unavailable or permission denied — let SpeechRecognition report mic errors clearly
      }
    },
    [finalizeStop]
  );

  const startListening = useCallback(
    (
      baseText: string,
      onTranscript: (nextText: string) => void,
      options?: StartListeningOptions
    ) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError(
          'Speech recognition is not supported in this browser (use Chrome/Edge), or type/paste below.'
        );
        return;
      }

      // Cancel any pending 400ms release timer or previous session cleanly
      finalizeStop(true);

      const sessionId = sessionIdRef.current + 1;
      sessionIdRef.current = sessionId;
      activeRef.current = true;
      peakLevelRef.current = 0;
      startedAtRef.current = Date.now();
      lastActivityAtRef.current = Date.now();
      setError(null);
      setHint('Listening... speak clearly into your microphone.');
      setZeroAudioWarning(false);
      setMicLabel(null);
      setStopping(false);

      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = true;

      let committed = baseText.trim();

      rec.onresult = (event) => {
        if (sessionId !== sessionIdRef.current) return;
        lastActivityAtRef.current = Date.now();
        setHint(null);

        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const chunk = result[0]?.transcript ?? '';
          if (result.isFinal) {
            committed = committed ? `${committed} ${chunk.trim()}` : chunk.trim();
          } else {
            interim += chunk;
          }
        }
        const combined = interim.trim()
          ? committed
            ? `${committed} ${interim.trim()}`
            : interim.trim()
          : committed;
        onTranscript(combined);
      };

      rec.onerror = (event) => {
        if (sessionId !== sessionIdRef.current) return;
        // Ignore transient no-speech while continuous mode is active
        if (event.error === 'no-speech' && rec.continuous) {
          setHint('Listening — waiting for speech (you can also type or paste below).');
          return;
        }
        const msg = mapSpeechError(event.error);
        if (msg) setError(msg);
        if (event.error !== 'no-speech') {
          activeRef.current = false;
          setListening(false);
          setStopping(false);
          cleanupAudio();
        }
      };

      rec.onend = () => {
        if (sessionId !== sessionIdRef.current) return;
        recognitionRef.current = null;
        activeRef.current = false;
        setListening(false);
        setStopping(false);
        clearStopTimer();
        cleanupAudio();
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setListening(true);
        void startAudioMeter(sessionId, options?.autoStopAfterSilenceMs);
      } catch {
        recognitionRef.current = null;
        activeRef.current = false;
        setListening(false);
        setStopping(false);
        cleanupAudio();
        setError('Could not start microphone. Try again or type/paste below.');
      }
    },
    [cleanupAudio, clearStopTimer, finalizeStop, startAudioMeter]
  );

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      finalizeStop(true);
    };
  }, [finalizeStop]);

  return {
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
  };
}
