import type {
  CashGoods,
  DocumentOcrResult,
  DocumentRow,
  EvidenceFields,
  InspectionBody,
  Movement,
  Passenger,
  Reason,
  Result,
  VehicleType,
} from '@shared/types';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileScan,
  Mic,
  Plus,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import CameraModal from './CameraModal';
import MatchBanner, { type VehicleHistory } from './MatchBanner';
import { enqueueInspection } from './offline/queue';
import Receipt, { type ReceiptData } from './Receipt';
import type { VoiceParseResult } from './voice/parseInspection';
import VoicePanel from './voice/VoicePanel';

const VEHICLE_TYPES: Array<{ value: VehicleType; label: string }> = [
  { value: 'two_wheeler', label: 'Two Wheeler' },
  { value: 'car', label: 'Car' },
  { value: 'bus', label: 'Bus' },
  { value: 'truck', label: 'Truck' },
  { value: 'other', label: 'Other' },
];

const MOVEMENTS: Array<{ value: Movement; label: string }> = [
  { value: 'entry', label: 'Entry' },
  { value: 'exit', label: 'Exit' },
];

const RESULTS: Array<{ value: Result; label: string; activeClass: string }> = [
  { value: 'clear', label: 'Clear', activeClass: 'bg-[#146C43] text-white shadow-xs' },
  { value: 'emergency', label: 'Emergency', activeClass: 'bg-[#C99A2E] text-white shadow-xs' },
  { value: 'seized', label: 'Seized', activeClass: 'bg-[#B42318] text-white shadow-xs' },
];

const REASONS: Array<{ value: Reason; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'goods', label: 'Goods' },
  { value: 'liquor', label: 'Liquor' },
  { value: 'document', label: 'Document' },
  { value: 'suspicious_activity', label: 'Suspicious activity' },
  { value: 'other', label: 'Other' },
];

const DOC_TYPES: Array<DocumentRow['doc_type']> = [
  'rc',
  'insurance',
  'pollution',
  'permit',
  'licence',
  'aadhaar',
];
const DOC_STATUSES: Array<DocumentRow['doc_status']> = ['valid', 'expired', 'missing', 'mismatch'];

type AccordionKey = 'driver' | 'travel' | 'documents' | 'cash_goods' | 'seizure';
type CameraTarget =
  | null
  | { mode: 'plate' }
  | { mode: 'document' }
  | { mode: 'evidence'; replaceIndex: number | null };

interface CapturedPhoto {
  id: string;
  photo_id?: string;
  previewUrl: string;
  gps_missing_flag?: boolean;
  blob?: Blob;
  fields?: EvidenceFields;
  uploading?: boolean;
}

interface RulesSummary {
  photo_required: boolean;
  cash_limit: number;
  goods_limit: number;
}

interface InspectionSaveResponse {
  inspection_id: string;
  vehicle_no: string;
  result: Result;
  inspected_at: string;
  case_no: number | null;
  warnings: string[];
}

function normaliseVehicle(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '');
}

function readOptionalGps(): Promise<{ latitude?: number; longitude?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({});
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 }
    );
  });
}

function mapFieldsToAccordions(fields: string[] | undefined): AccordionKey[] {
  if (!fields?.length) return [];
  const open = new Set<AccordionKey>();
  for (const field of fields) {
    const f = field.toLowerCase();
    if (f.includes('driver') || f.includes('licence') || f.includes('passenger')) open.add('driver');
    if (f.includes('purpose') || f.includes('remark')) open.add('travel');
    if (f.includes('document')) open.add('documents');
    if (f.includes('cash') || f.includes('goods')) open.add('cash_goods');
    if (f.includes('reason') || f.includes('case_no') || f.includes('photo')) open.add('seizure');
  }
  return Array.from(open);
}

export function VehicleForm() {
  const { user, assignment } = useAuth();
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [cameraTarget, setCameraTarget] = useState<CameraTarget>(null);

  const [rules, setRules] = useState<RulesSummary>({
    photo_required: false,
    cash_limit: 50000,
    goods_limit: 10000,
  });

  // Fast-Lane primary controls
  const [vehicleNo, setVehicleNo] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [vehicleTypeTouched, setVehicleTypeTouched] = useState(false);
  const [movement, setMovement] = useState<Movement>('entry');
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [result, setResult] = useState<Result>('clear');

  // Plate OCR state
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [plateAiExtracted, setPlateAiExtracted] = useState(false);

  // Document OCR state
  const [docOcrLoading, setDocOcrLoading] = useState(false);
  const [docOcrNotice, setDocOcrNotice] = useState<string | null>(null);
  const [docAiExtracted, setDocAiExtracted] = useState(false);

  // History match & pre-fill state
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [history, setHistory] = useState<VehicleHistory | null>(null);
  const [prefillNote, setPrefillNote] = useState<string | null>(null);

  // Multi-photo evidence state (no remove/delete action allowed)
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const photosRef = useRef<CapturedPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Accordion open state
  const [openSections, setOpenSections] = useState<Record<AccordionKey, boolean>>({
    driver: false,
    travel: false,
    documents: false,
    cash_goods: false,
    seizure: false,
  });

  // Accordion 1: Driver & passengers
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [licenceNo, setLicenceNo] = useState('');
  const [passengerCount, setPassengerCount] = useState('');
  const [passengers, setPassengers] = useState<Passenger[]>([]);

  // Accordion 2: Travel (ONLY Purpose and Remarks)
  const [purpose, setPurpose] = useState('');
  const [remarks, setRemarks] = useState('');

  // Accordion 3: Documents
  const [documents, setDocuments] = useState<DocumentRow[]>([]);

  // Accordion 4: Cash & goods
  const [cashGoods, setCashGoods] = useState<CashGoods[]>([]);

  // Accordion 5: Seizure
  const [reason, setReason] = useState<Reason | ''>('');
  const [caseNo, setCaseNo] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [clearToast, setClearToast] = useState<string | null>(null);
  const clearToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Voice mode (off by default, preference persisted in localStorage; transcripts NEVER stored)
  const [voiceMode, setVoiceMode] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('checkmitra_voice_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [voiceFilledFields, setVoiceFilledFields] = useState<Set<string>>(() => new Set());
  const [voiceResetSignal, setVoiceResetSignal] = useState(0);
  const lastAppliedVoiceRef = useRef<Record<string, string>>({});
  const lastAppliedClearedRef = useRef<Set<string>>(new Set());
  const voicePlateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleVoiceMode = useCallback(() => {
    setVoiceMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('checkmitra_voice_mode', String(next));
      } catch {
        // Ignore storage restrictions
      }
      if (!next) {
        lastAppliedVoiceRef.current = {};
        lastAppliedClearedRef.current.clear();
        setVoiceFilledFields(new Set());
        setVoiceResetSignal((n) => n + 1);
      }
      return next;
    });
  }, []);

  const clearVoiceHighlight = useCallback((fieldKey: string) => {
    setVoiceFilledFields((prev) => {
      if (!prev.has(fieldKey)) return prev;
      const next = new Set(prev);
      next.delete(fieldKey);
      return next;
    });
  }, []);

  const voiceRing = (fieldKey: string) =>
    voiceFilledFields.has(fieldKey) ? 'ring-2 ring-[#C99A2E]/55 bg-[#FAF3E1]' : '';

  const showClearedToast = useCallback((clearedVehicleNo: string) => {
    if (clearToastTimerRef.current) {
      clearTimeout(clearToastTimerRef.current);
    }
    setClearToast(`Vehicle ${clearedVehicleNo} Cleared ✓`);
    clearToastTimerRef.current = setTimeout(() => {
      setClearToast(null);
      clearToastTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    api
      .get<RulesSummary>('/api/rules')
      .then((r) => setRules(r))
      .catch(() => {
        // Keep defaults if offline
      });
  }, []);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    if (result !== 'clear') {
      setOpenSections((prev) => ({ ...prev, seizure: true }));
    }
  }, [result]);

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
      if (clearToastTimerRef.current) {
        clearTimeout(clearToastTimerRef.current);
      }
      if (voicePlateTimerRef.current) {
        clearTimeout(voicePlateTimerRef.current);
      }
    };
  }, []);

  const toggleSection = (key: AccordionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resetForm = useCallback(() => {
    setVehicleNo('');
    setVehicleType('car');
    setVehicleTypeTouched(false);
    setMovement('entry');
    setSource('');
    setDestination('');
    setResult('clear');
    setOcrNotice(null);
    setPlateAiExtracted(false);
    setDocOcrNotice(null);
    setDocAiExtracted(false);
    setHistory(null);
    setHistoryUnavailable(false);
    setPrefillNote(null);
    for (const p of photosRef.current) {
      URL.revokeObjectURL(p.previewUrl);
    }
    setPhotos([]);
    setPhotoError(null);
    setDriverName('');
    setDriverPhone('');
    setLicenceNo('');
    setPassengerCount('');
    setPassengers([]);
    setPurpose('');
    setRemarks('');
    setDocuments([]);
    setCashGoods([]);
    setReason('');
    setCaseNo('');
    setSaveError(null);
    setOpenSections({
      driver: false,
      travel: false,
      documents: false,
      cash_goods: false,
      seizure: false,
    });
    lastAppliedVoiceRef.current = {};
    lastAppliedClearedRef.current.clear();
    setVoiceFilledFields(new Set());
    setVoiceResetSignal((n) => n + 1);
  }, []);

  function handleVoiceParsed(parsed: VoiceParseResult, transcript: string) {
    // Clearing the transcript or silence must NEVER erase form values
    if (!transcript.trim()) {
      lastAppliedVoiceRef.current = {};
      lastAppliedClearedRef.current.clear();
      setVoiceFilledFields(new Set());
      return;
    }

    const prevMap = lastAppliedVoiceRef.current;
    const prevCleared = lastAppliedClearedRef.current;
    const newlyHighlighted = new Set<string>();
    const accordionsToOpen = new Set<AccordionKey>();

    // Handle explicit "clear X" voice commands once per command appearance
    for (const key of parsed.cleared) {
      if (prevCleared.has(key)) continue;
      prevCleared.add(key);
      delete prevMap[key];
      if (key === 'vehicle_no') setVehicleNo('');
      else if (key === 'vehicle_type') {
        setVehicleType('car');
        setVehicleTypeTouched(false);
      } else if (key === 'movement') setMovement('entry');
      else if (key === 'source') setSource('');
      else if (key === 'destination') setDestination('');
      else if (key === 'result') setResult('clear');
      else if (key === 'driver_name') setDriverName('');
      else if (key === 'driver_phone') setDriverPhone('');
      else if (key === 'licence_no') setLicenceNo('');
      else if (key === 'passenger_count') setPassengerCount('');
      else if (key === 'passengers') setPassengers([]);
      else if (key === 'purpose') setPurpose('');
      else if (key === 'remarks') setRemarks('');
      else if (key === 'documents') setDocuments([]);
      else if (key === 'cash_goods') setCashGoods([]);
      else if (key === 'reason') setReason('');
      else if (key === 'case_no') setCaseNo('');
      else if (key === 'cash_amount') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, cash_amount: undefined } : row))
        );
      } else if (key === 'goods_value') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, goods_value: undefined } : row))
        );
      } else if (key === 'goods_type') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, goods_type: undefined } : row))
        );
      } else if (key === 'quantity') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, quantity: undefined } : row))
        );
      } else if (key === 'owner_name') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, owner_name: undefined } : row))
        );
      } else if (key === 'proof_status') {
        setCashGoods((prev) =>
          prev.map((row, idx) => (idx === 0 ? { ...row, proof_status: undefined } : row))
        );
      }
      clearVoiceHighlight(key);
    }

    const applyIfChanged = (key: string, value: unknown, apply: () => void, acc?: AccordionKey) => {
      if (value === undefined) return;
      const serial = JSON.stringify(value);
      if (prevMap[key] === serial) return;
      prevMap[key] = serial;
      prevCleared.delete(key);
      apply();
      newlyHighlighted.add(key);
      if (acc) accordionsToOpen.add(acc);
    };

    const f = parsed.fields;
    applyIfChanged('vehicle_no', f.vehicle_no, () => {
      const nextPlate = f.vehicle_no!;
      setVehicleNo(nextPlate);
      setPlateAiExtracted(false);
      if (voicePlateTimerRef.current) clearTimeout(voicePlateTimerRef.current);
      if (/^[A-Z0-9]{4,12}$/.test(nextPlate)) {
        voicePlateTimerRef.current = setTimeout(() => {
          void checkVehicleHistory(nextPlate);
        }, 400);
      }
    });
    applyIfChanged('vehicle_type', f.vehicle_type, () => {
      setVehicleType(f.vehicle_type!);
      setVehicleTypeTouched(true);
    });
    applyIfChanged('movement', f.movement, () => setMovement(f.movement!));
    applyIfChanged('source', f.source, () => setSource(f.source!));
    applyIfChanged('destination', f.destination, () => setDestination(f.destination!));
    applyIfChanged('result', f.result, () => setResult(f.result!));
    applyIfChanged('driver_name', f.driver_name, () => setDriverName(f.driver_name!), 'driver');
    applyIfChanged('driver_phone', f.driver_phone, () => setDriverPhone(f.driver_phone!), 'driver');
    applyIfChanged('licence_no', f.licence_no, () => setLicenceNo(f.licence_no!), 'driver');
    applyIfChanged(
      'passenger_count',
      f.passenger_count,
      () => setPassengerCount(String(f.passenger_count!)),
      'driver'
    );
    applyIfChanged(
      'passengers',
      f.passengers,
      () =>
        setPassengers(
          f.passengers!.map((p) => ({
            passenger_name: p.passenger_name ?? '',
            id_type: p.id_type ?? '',
            id_number: p.id_number ?? '',
          }))
        ),
      'driver'
    );
    applyIfChanged('purpose', f.purpose, () => setPurpose(f.purpose!), 'travel');
    applyIfChanged('remarks', f.remarks, () => setRemarks(f.remarks!), 'travel');
    applyIfChanged(
      'documents',
      f.documents,
      () =>
        setDocuments(
          f.documents!.map((d) => ({
            doc_type: d.doc_type,
            doc_number: d.doc_number ?? '',
            expiry_date: d.expiry_date ?? '',
            doc_status: d.doc_status,
          }))
        ),
      'documents'
    );
    applyIfChanged(
      'cash_goods',
      f.cash_goods,
      () => setCashGoods(f.cash_goods!.map((cg) => ({ ...cg }))),
      'cash_goods'
    );
    applyIfChanged('reason', f.reason, () => setReason(f.reason!), 'seizure');
    applyIfChanged('case_no', f.case_no, () => setCaseNo(String(f.case_no!)), 'seizure');

    if (newlyHighlighted.size > 0) {
      setVoiceFilledFields((prev) => {
        const next = new Set(prev);
        for (const k of newlyHighlighted) next.add(k);
        return next;
      });
    }
    if (accordionsToOpen.size > 0) {
      setOpenSections((prev) => {
        const next = { ...prev };
        for (const acc of accordionsToOpen) next[acc] = true;
        return next;
      });
    }
  }

  async function checkVehicleHistory(rawPlate: string) {
    const plate = normaliseVehicle(rawPlate);
    if (!/^[A-Z0-9]{4,12}$/.test(plate)) {
      setHistory(null);
      setHistoryUnavailable(false);
      setPrefillNote(null);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setHistory(null);
      setHistoryUnavailable(true);
      setPrefillNote(null);
      return;
    }

    setHistoryLoading(true);
    setHistoryUnavailable(false);
    setPrefillNote(null);
    try {
      const data = await api.get<VehicleHistory>(
        `/api/vehicles/${encodeURIComponent(plate)}/history`
      );
      setHistory(data);

      const prefill = data.latest_prefill;
      if (prefill) {
        let appliedAny = false;
        if (!vehicleTypeTouched && prefill.vehicle_type) {
          setVehicleType(prefill.vehicle_type);
          appliedAny = true;
        }
        if (!source.trim() && prefill.source) {
          setSource(prefill.source);
          appliedAny = true;
        }
        if (!destination.trim() && prefill.destination) {
          setDestination(prefill.destination);
          appliedAny = true;
        }
        if (!driverName.trim() && prefill.driver_name) {
          setDriverName(prefill.driver_name);
          appliedAny = true;
        }
        if (appliedAny) {
          setPrefillNote(`Auto-filled from ${prefill.last_checkpost_name}`);
        }
      }
    } catch {
      setHistory(null);
      setHistoryUnavailable(true);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function processPlateOcr(file: File) {
    setOcrLoading(true);
    setOcrNotice(null);
    setPlateAiExtracted(false);
    try {
      const formData = new FormData();
      formData.append('photo', file);
      const res = await api.post<{
        vehicle_no: string | null;
        vehicle_type: VehicleType | null;
        colour: string | null;
      }>('/api/ocr/plate', formData);

      const applied: string[] = [];
      if (res.vehicle_no) {
        const norm = normaliseVehicle(res.vehicle_no);
        setVehicleNo(norm);
        applied.push(`plate ${norm}`);
        void checkVehicleHistory(norm);
      }
      if (res.vehicle_type) {
        setVehicleType(res.vehicle_type);
        applied.push(`type ${res.vehicle_type.replace('_', ' ')}`);
      }
      if (applied.length > 0) {
        setPlateAiExtracted(true);
        setOcrNotice(`Auto-filled ${applied.join(' & ')}.`);
      } else {
        setOcrNotice('Could not read plate clearly. Please type manually.');
      }
    } catch {
      setOcrNotice('Plate scan unavailable. Please type manually.');
    } finally {
      setOcrLoading(false);
    }
  }

  async function processDocumentOcr(file: File) {
    setDocOcrLoading(true);
    setDocOcrNotice(null);
    setDocAiExtracted(false);
    try {
      const formData = new FormData();
      formData.append('photo', file);
      const res = await api.post<DocumentOcrResult>('/api/ocr/document', formData);

      const filled: string[] = [];
      const hasDocData = Boolean(res.doc_type || res.doc_number || res.expiry_date);
      if (hasDocData) {
        const nextRow: DocumentRow = {
          doc_type: res.doc_type ?? 'rc',
          doc_number: res.doc_number ?? '',
          expiry_date: res.expiry_date ?? '',
          doc_status: 'valid',
        };
        setDocuments((prev) => {
          const emptyIdx = prev.findIndex(
            (d) => !d.doc_number?.trim() && !d.expiry_date?.trim()
          );
          if (emptyIdx >= 0) {
            return prev.map((row, idx) => (idx === emptyIdx ? nextRow : row));
          }
          return [...prev, nextRow];
        });
        filled.push(nextRow.doc_type.toUpperCase());
      }
      if (res.driver_name) {
        setDriverName(res.driver_name);
        filled.push('driver name');
      }
      if (res.licence_no) {
        setLicenceNo(res.licence_no);
        filled.push('licence no.');
      }
      if (res.vehicle_no && !vehicleNo.trim()) {
        const norm = normaliseVehicle(res.vehicle_no);
        setVehicleNo(norm);
        filled.push(`vehicle ${norm}`);
        void checkVehicleHistory(norm);
      }

      if (filled.length > 0) {
        setDocAiExtracted(true);
        setDocOcrNotice(`Extracted ${filled.join(', ')} — verify before saving.`);
      } else {
        setDocOcrNotice('Could not read document clearly. Please enter details manually.');
      }
    } catch {
      setDocOcrNotice('Document OCR unavailable. Please enter details manually.');
    } finally {
      setDocOcrLoading(false);
    }
  }

  async function processEvidenceCapture(file: File, replaceIndex: number | null) {
    if (!assignment?.checkpost_id) {
      setPhotoError('Check in to an active shift before capturing evidence.');
      return;
    }

    setPhotoError(null);
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo must be 5 MB or smaller.');
      return;
    }
    if (replaceIndex === null && photosRef.current.length >= 11) {
      setPhotoError('Maximum of 11 evidence photos per inspection.');
      return;
    }

    const localId = crypto.randomUUID();
    const previewUrl = URL.createObjectURL(file);
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    const nextEntry: CapturedPhoto = {
      id: localId,
      previewUrl,
      blob: file,
      uploading: isOnline,
    };

    setPhotos((prev) => {
      if (replaceIndex !== null && replaceIndex >= 0 && replaceIndex < prev.length) {
        URL.revokeObjectURL(prev[replaceIndex].previewUrl);
        return prev.map((item, idx) => (idx === replaceIndex ? nextEntry : item));
      }
      return [...prev, nextEntry];
    });

    const gps = await readOptionalGps();
    const capturedAt = new Date().toISOString();
    const evFields: EvidenceFields = {
      checkpost_id: assignment.checkpost_id,
      ...(gps.latitude !== undefined && gps.longitude !== undefined
        ? { latitude: gps.latitude, longitude: gps.longitude }
        : {}),
      captured_at: capturedAt,
    };
    const missingGps = gps.latitude === undefined || gps.longitude === undefined;

    setPhotos((prev) =>
      prev.map((item) =>
        item.id === localId ? { ...item, fields: evFields, gps_missing_flag: missingGps } : item
      )
    );

    if (!isOnline) {
      setPhotoError(null);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('photo', file);
      formData.append('checkpost_id', evFields.checkpost_id);
      if (evFields.latitude !== undefined && evFields.longitude !== undefined) {
        formData.append('latitude', String(evFields.latitude));
        formData.append('longitude', String(evFields.longitude));
      }
      formData.append('captured_at', capturedAt);

      const res = await api.post<{
        photo_id: string;
        file_hash: string;
        gps_missing_flag: boolean;
      }>('/api/evidence', formData);

      setPhotos((prev) =>
        prev.map((item) =>
          item.id === localId
            ? {
                ...item,
                photo_id: res.photo_id,
                gps_missing_flag: res.gps_missing_flag,
                uploading: false,
              }
            : item
        )
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setPhotoError(err.message);
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === localId
              ? { ...item, blob: undefined, fields: undefined, uploading: false }
              : item
          )
        );
      } else {
        // Network error: keep local Blob + fields for offline sync upload
        setPhotoError(null);
        setPhotos((prev) =>
          prev.map((item) => (item.id === localId ? { ...item, uploading: false } : item))
        );
      }
    }
  }

  function handleCameraCapture(file: File) {
    const target = cameraTarget;
    setCameraTarget(null);
    if (!target) return;
    if (target.mode === 'plate') void processPlateOcr(file);
    else if (target.mode === 'document') void processDocumentOcr(file);
    else if (target.mode === 'evidence') void processEvidenceCapture(file, target.replaceIndex);
  }

  const canInspect = Boolean(assignment?.checkpost_id && assignment?.checkin_at);
  const plateNormalised = normaliseVehicle(vehicleNo);
  const plateValid = /^[A-Z0-9]{4,12}$/.test(plateNormalised);
  const sourceTrimmed = source.trim();
  const destTrimmed = destination.trim();
  const routeValid = sourceTrimmed.length >= 2 && destTrimmed.length >= 2;
  const photoRequiredNow = rules.photo_required || result !== 'clear';
  const photoUploading = photos.some((p) => p.uploading);
  const hasPhoto = photos.length > 0;

  let saveDisabledReason: string | null = null;
  if (!canInspect) {
    saveDisabledReason = 'Check in to your active shift first';
  } else if (photoUploading) {
    saveDisabledReason = 'Wait for evidence photo upload to finish';
  } else if (!plateValid) {
    saveDisabledReason = 'Enter Vehicle Number (4–12 letters or digits)';
  } else if (!routeValid) {
    saveDisabledReason = 'Enter Source & Destination';
  } else if (photoRequiredNow && !hasPhoto) {
    saveDisabledReason = 'Capture evidence photo (required)';
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);

    if (saveDisabledReason) {
      setSaveError(saveDisabledReason);
      return;
    }

    if (!assignment?.checkpost_id) return;

    const cleanPassengers = passengers.filter(
      (p) => p.passenger_name?.trim() || p.id_type?.trim() || p.id_number?.trim()
    );
    const cleanCashGoods = cashGoods.filter(
      (cg) =>
        cg.cash_amount !== undefined ||
        cg.goods_value !== undefined ||
        Boolean(cg.goods_type?.trim())
    );

    const primaryPhoto = photos[0];
    const extraPhotosList = photos.slice(1);
    const uploadedExtraIds = extraPhotosList
      .map((p) => p.photo_id)
      .filter((id): id is string => Boolean(id));

    const body: InspectionBody = {
      checkpost_id: assignment.checkpost_id,
      vehicle_no: plateNormalised,
      vehicle_type: vehicleType,
      movement,
      result,
      source: sourceTrimmed,
      destination: destTrimmed,
      ...(driverName.trim() ? { driver_name: driverName.trim() } : {}),
      ...(driverPhone.trim() ? { driver_phone: driverPhone.trim() } : {}),
      ...(licenceNo.trim() ? { licence_no: licenceNo.trim() } : {}),
      ...(passengerCount.trim() ? { passenger_count: Number(passengerCount) } : {}),
      ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
      ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
      ...(primaryPhoto?.photo_id ? { photo_id: primaryPhoto.photo_id } : {}),
      ...(uploadedExtraIds.length > 0 ? { extra_photo_ids: uploadedExtraIds } : {}),
      ...(result !== 'clear' && reason ? { reason } : {}),
      ...(result !== 'clear' && caseNo.trim() ? { case_no: Number(caseNo) } : {}),
      ...(cleanPassengers.length ? { passengers: cleanPassengers } : {}),
      ...(documents.length ? { documents } : {}),
      ...(cleanCashGoods.length ? { cash_goods: cleanCashGoods } : {}),
    };

    const saveToOfflineQueue = async () => {
      if (!user?.user_id) {
        setSaveError('Please sign in again before saving offline.');
        return;
      }
      const client_ref = crypto.randomUUID();
      const device_time = new Date().toISOString();
      const offlineBody: InspectionBody = {
        ...body,
        client_ref,
        device_time,
        is_offline: true,
      };
      const queuedExtras = extraPhotosList
        .filter((p): p is CapturedPhoto & { blob: Blob } => Boolean(p.blob && !p.photo_id))
        .map((p) => ({
          photo: p.blob,
          photo_fields: p.fields ?? {
            checkpost_id: assignment.checkpost_id,
            captured_at: device_time,
          },
        }));

      await enqueueInspection({
        client_ref,
        user_id: user.user_id,
        body: offlineBody,
        ...(primaryPhoto?.blob && !primaryPhoto.photo_id
          ? {
              photo: primaryPhoto.blob,
              photo_fields: primaryPhoto.fields ?? {
                checkpost_id: assignment.checkpost_id,
                captured_at: device_time,
              },
            }
          : {}),
        ...(primaryPhoto?.photo_id ? { photo_id: primaryPhoto.photo_id } : {}),
        ...(queuedExtras.length > 0 ? { extra_photos: queuedExtras } : {}),
        status: 'pending',
      });
      if (result === 'clear') {
        resetForm();
        showClearedToast(plateNormalised);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setReceipt({
          inspection_id: client_ref,
          case_no: null,
          checkpost_name: assignment.checkpost_name,
          vehicle_no: plateNormalised,
          vehicle_type: vehicleType,
          movement,
          result,
          reason: reason || null,
          inspected_at: device_time,
          items: cleanCashGoods,
          warnings: [],
          is_offline: true,
        });
        setVoiceResetSignal((n) => n + 1);
      }
    };

    setSaving(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await saveToOfflineQueue();
        return;
      }

      const resolvedIds: string[] = [];
      for (const item of photos) {
        if (item.photo_id) {
          resolvedIds.push(item.photo_id);
          continue;
        }
        if (!item.blob) continue;
        try {
          const evForm = new FormData();
          evForm.append(
            'photo',
            item.blob,
            item.blob.type === 'image/png' ? 'evidence.png' : 'evidence.jpg'
          );
          evForm.append('checkpost_id', item.fields?.checkpost_id ?? assignment.checkpost_id);
          if (item.fields?.latitude !== undefined && item.fields?.longitude !== undefined) {
            evForm.append('latitude', String(item.fields.latitude));
            evForm.append('longitude', String(item.fields.longitude));
          }
          if (item.fields?.captured_at) evForm.append('captured_at', item.fields.captured_at);
          const up = await api.post<{ photo_id: string }>('/api/evidence', evForm);
          resolvedIds.push(up.photo_id);
          setPhotos((prev) =>
            prev.map((p) => (p.id === item.id ? { ...p, photo_id: up.photo_id } : p))
          );
        } catch (upErr) {
          if (upErr instanceof ApiError) {
            setSaveError(upErr.message);
            return;
          }
          await saveToOfflineQueue();
          return;
        }
      }

      if (resolvedIds.length > 0) {
        body.photo_id = resolvedIds[0];
        if (resolvedIds.length > 1) {
          body.extra_photo_ids = resolvedIds.slice(1);
        } else {
          delete body.extra_photo_ids;
        }
      }

      const saved = await api.post<InspectionSaveResponse>('/api/inspections', body);
      if (saved.result === 'clear') {
        resetForm();
        showClearedToast(saved.vehicle_no);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setReceipt({
          inspection_id: saved.inspection_id,
          case_no: saved.case_no,
          checkpost_name: assignment.checkpost_name,
          vehicle_no: saved.vehicle_no,
          vehicle_type: vehicleType,
          movement,
          result: saved.result,
          reason: reason || null,
          inspected_at: saved.inspected_at,
          items: cleanCashGoods,
          warnings: saved.warnings,
        });
        setVoiceResetSignal((n) => n + 1);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveError(err.message);
        const toOpen = mapFieldsToAccordions(err.fields);
        if (toOpen.length > 0) {
          setOpenSections((prev) => {
            const next = { ...prev };
            for (const key of toOpen) next[key] = true;
            return next;
          });
        }
      } else {
        try {
          await saveToOfflineQueue();
        } catch {
          setSaveError('Network error and offline storage failed. Keep this screen open and retry.');
        }
      }
    } finally {
      setSaving(false);
    }
  }

  if (receipt) {
    return (
      <Receipt
        receipt={receipt}
        onNewCheck={() => {
          setReceipt(null);
          resetForm();
        }}
      />
    );
  }

  const photoSectionTitle =
    result === 'emergency'
      ? 'Emergency Pass Details & Compulsory Photo'
      : result === 'seized'
        ? 'Seizure Details & Compulsory Photo'
        : 'Evidence Capture Photos';

  const photoCaptureBlock = (
    <div className="space-y-2.5 rounded-2xl bg-[#F4F8F9] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">
          {rules.photo_required ? 'Evidence Capture Photos' : 'Evidence Photos'}
          {photoRequiredNow && <span className="ml-1 text-red-600">* Required</span>}
        </span>
        {photos.length > 0 && (
          <span className="text-[11px] font-semibold text-slate-600">
            {photos.length} photo{photos.length === 1 ? '' : 's'} captured
          </span>
        )}
      </div>

      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2"
            >
              <img
                src={photo.previewUrl}
                alt={`Captured evidence photo ${idx + 1}`}
                className="h-24 w-full rounded border border-slate-200 object-cover"
              />
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase text-slate-600">
                  {idx === 0 ? 'Primary' : `Extra #${idx}`}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
                    photo.uploading
                      ? 'border-sky-300 bg-sky-50 text-sky-900'
                      : photo.gps_missing_flag
                        ? 'border-amber-400 bg-amber-100 text-amber-950'
                        : 'border-emerald-300 bg-emerald-100 text-emerald-900'
                  }`}
                >
                  {photo.uploading ? (
                    'Uploading...'
                  ) : photo.gps_missing_flag ? (
                    <>
                      <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                      No GPS
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      {photo.photo_id ? 'Saved' : 'Queued'}
                    </>
                  )}
                </span>
              </div>
              <Button
                variant="secondary"
                disabled={!canInspect || Boolean(photo.uploading)}
                onClick={() => setCameraTarget({ mode: 'evidence', replaceIndex: idx })}
                className="w-full px-2 py-1 text-[11px] font-semibold"
              >
                <Camera className="mr-1 h-3 w-3" aria-hidden="true" />
                Retake
              </Button>
            </div>
          ))}
        </div>
      )}

      <Button
        variant="secondary"
        disabled={!canInspect || photoUploading || photos.length >= 11}
        onClick={() => setCameraTarget({ mode: 'evidence', replaceIndex: null })}
        className="min-h-[44px] w-full bg-white text-xs font-semibold text-[#163244] hover:bg-[#EEF3F5]"
      >
        {photos.length === 0 ? (
          <>
            <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
            Capture photo
          </>
        ) : (
          <>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Add Photo
          </>
        )}
      </Button>

      {photoError && <p className="text-xs font-medium text-red-700">{photoError}</p>}
    </div>
  );

  const missingRequired: string[] = [];
  if (!plateValid) missingRequired.push('Vehicle No.');
  if (sourceTrimmed.length < 2) missingRequired.push('Source');
  if (destTrimmed.length < 2) missingRequired.push('Destination');
  if (result !== 'clear' && !driverName.trim()) missingRequired.push('Driver Name');
  if (result !== 'clear' && !reason) missingRequired.push('Reason');
  if (photoRequiredNow && !hasPhoto) missingRequired.push('Evidence Photo');

  return (
    <>
      {clearToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-4 z-[1200] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-emerald-600 bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{clearToast}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-3.5">
        <Card className="space-y-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Fast-Lane Vehicle Check</h2>
              <p className="text-[11px] text-slate-500">
                Record route &amp; plate. Verify AI-extracted values before saving.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-700">Voice</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={voiceMode}
                  aria-label="Toggle voice entry mode"
                  onClick={toggleVoiceMode}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/50 focus:ring-offset-1 ${
                    voiceMode ? 'bg-[#163244]' : 'bg-[#DCE5E9]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      voiceMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
              <Button
                variant="secondary"
                disabled={ocrLoading}
                onClick={() => setCameraTarget({ mode: 'plate' })}
                className="min-h-[40px] shrink-0 bg-[#EEF3F5] px-3.5 text-xs font-semibold text-[#163244] shadow-none hover:bg-[#DCE5E9]"
              >
                <ScanLine className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {ocrLoading ? 'Scanning...' : 'Scan plate'}
              </Button>
            </div>
          </div>

          {voiceMode && (
            <VoicePanel
              disabled={!canInspect}
              disabledReason={!canInspect ? 'Check in to your active shift first.' : null}
              missingRequired={missingRequired}
              resetSignal={voiceResetSignal}
              onParsed={handleVoiceParsed}
            />
          )}

          {(plateAiExtracted || ocrNotice) && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              {plateAiExtracted && (
                <span className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-semibold text-[#1E40AF]">
                  OCR Extracted — Verify
                </span>
              )}
              {ocrNotice && <span>{ocrNotice}</span>}
            </div>
          )}

          {/* Vehicle number */}
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Vehicle Number *
            </span>
            <Input
              required
              type="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. KA14MA4821"
              value={vehicleNo}
              onChange={(e) => {
                const norm = normaliseVehicle(e.target.value);
                setVehicleNo(norm);
                setPlateAiExtracted(false);
                clearVoiceHighlight('vehicle_no');
                if (norm.length < 4) {
                  setHistory(null);
                  setHistoryUnavailable(false);
                  setPrefillNote(null);
                }
              }}
              onBlur={() => void checkVehicleHistory(vehicleNo)}
              className={`mt-1 min-h-[50px] font-mono text-xl font-bold uppercase tracking-wider ${voiceRing('vehicle_no')}`}
            />
          </label>

          <MatchBanner
            loading={historyLoading}
            unavailable={historyUnavailable}
            history={history}
          />

          {prefillNote && (
            <p className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] bg-[#DBEAFE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E40AF]">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {prefillNote}
            </p>
          )}

          {/* Vehicle type */}
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Vehicle Type *
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {VEHICLE_TYPES.map((vt) => {
                const active = vehicleType === vt.value;
                return (
                  <button
                    key={vt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setVehicleType(vt.value);
                      setVehicleTypeTouched(true);
                      clearVoiceHighlight('vehicle_type');
                    }}
                    className={`min-h-[44px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#163244] text-white'
                        : 'bg-[#EEF3F5] text-[#162B3A] hover:bg-[#DCE5E9]'
                    } ${active && voiceFilledFields.has('vehicle_type') ? 'ring-2 ring-[#C99A2E]/60 ring-offset-1' : ''}`}
                  >
                    {vt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Movement */}
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Movement *
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {MOVEMENTS.map((mv) => {
                const active = movement === mv.value;
                return (
                  <button
                    key={mv.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMovement(mv.value);
                      clearVoiceHighlight('movement');
                    }}
                    className={`min-h-[46px] rounded-full text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#163244] text-white'
                        : 'bg-[#EEF3F5] text-[#162B3A] hover:bg-[#DCE5E9]'
                    } ${active && voiceFilledFields.has('movement') ? 'ring-2 ring-[#C99A2E]/60 ring-offset-1' : ''}`}
                  >
                    {mv.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mandatory Source & Destination right in the Fast-Lane card */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Source *
              </span>
              <Input
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Agumbe / Udupi"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  clearVoiceHighlight('source');
                }}
                className={`mt-1 min-h-[44px] text-sm ${voiceRing('source')}`}
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Destination *
              </span>
              <Input
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Shivamogga"
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  clearVoiceHighlight('destination');
                }}
                className={`mt-1 min-h-[44px] text-sm ${voiceRing('destination')}`}
              />
            </label>
          </div>

          {/* Result */}
          <div>
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Result *
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {RESULTS.map((resOpt) => {
                const active = result === resOpt.value;
                return (
                  <button
                    key={resOpt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setResult(resOpt.value);
                      clearVoiceHighlight('result');
                    }}
                    className={`min-h-[48px] rounded-full text-sm font-bold uppercase transition-colors ${
                      active
                        ? resOpt.activeClass
                        : 'bg-[#EEF3F5] text-[#162B3A] hover:bg-[#DCE5E9]'
                    } ${active && voiceFilledFields.has('result') ? 'ring-2 ring-[#C99A2E]/60 ring-offset-1' : ''}`}
                  >
                    {resOpt.label}
                  </button>
                );
              })}
            </div>
            {result === 'emergency' && (
              <p className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-950">
                Emergency Pass — Record details &amp; photo, let vehicle pass for later
                verification.
              </p>
            )}
          </div>

          {/* Photo outside accordions when rules.photo_required === true */}
          {rules.photo_required && photoCaptureBlock}

          {saveError && (
            <div
              className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Button
              type="submit"
              disabled={saving || Boolean(saveDisabledReason)}
              className="min-h-[52px] w-full text-base font-bold"
            >
              {saving ? 'Saving check...' : 'Save check'}
            </Button>
            {saveDisabledReason && (
              <p className="text-center text-[11px] font-medium text-slate-600">
                {saveDisabledReason}
              </p>
            )}
          </div>
        </Card>

        {/* 5 Collapsible Accordions */}
        <div className="space-y-2">
          {/* Accordion 1: Driver and passengers */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('driver')}
              aria-expanded={openSections.driver}
              className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
            >
              <span>
                Driver and passengers
                {result !== 'clear' && (
                  <span className="ml-1.5 text-xs text-red-600">(driver required)</span>
                )}
              </span>
              {openSections.driver ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {openSections.driver && (
              <div className="space-y-3 border-t border-slate-100 p-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Driver name</span>
                    <Input
                      value={driverName}
                      onChange={(e) => {
                        setDriverName(e.target.value);
                        clearVoiceHighlight('driver_name');
                      }}
                      className={`mt-1 text-xs ${voiceRing('driver_name')}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Driver phone</span>
                    <Input
                      type="tel"
                      value={driverPhone}
                      onChange={(e) => {
                        setDriverPhone(e.target.value);
                        clearVoiceHighlight('driver_phone');
                      }}
                      className={`mt-1 text-xs ${voiceRing('driver_phone')}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Licence no.</span>
                    <Input
                      value={licenceNo}
                      onChange={(e) => {
                        setLicenceNo(e.target.value);
                        clearVoiceHighlight('licence_no');
                      }}
                      className={`mt-1 font-mono text-xs ${voiceRing('licence_no')}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Passenger count</span>
                    <Input
                      type="number"
                      min={0}
                      max={200}
                      value={passengerCount}
                      onChange={(e) => {
                        setPassengerCount(e.target.value);
                        clearVoiceHighlight('passenger_count');
                      }}
                      className={`mt-1 text-xs ${voiceRing('passenger_count')}`}
                    />
                  </label>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Passengers ({passengers.length})</span>
                    <Button
                      variant="secondary"
                      className="px-2 py-1 text-xs"
                      onClick={() =>
                        setPassengers((prev) => [...prev, { passenger_name: '', id_type: '', id_number: '' }])
                      }
                    >
                      <Plus className="mr-1 h-3 w-3" aria-hidden="true" />
                      Add passenger
                    </Button>
                  </div>
                  {passengers.map((p, idx) => (
                    <div
                      key={idx}
                      className={`grid grid-cols-1 gap-2 rounded border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_1fr_auto] ${voiceRing('passengers')}`}
                    >
                      <Input
                        placeholder="Name"
                        value={p.passenger_name ?? ''}
                        onChange={(e) =>
                          setPassengers((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, passenger_name: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <Input
                        placeholder="ID type (e.g. Aadhaar)"
                        value={p.id_type ?? ''}
                        onChange={(e) =>
                          setPassengers((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, id_type: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <Input
                        placeholder="ID number"
                        value={p.id_number ?? ''}
                        onChange={(e) =>
                          setPassengers((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, id_number: e.target.value } : row))
                          )
                        }
                        className="font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setPassengers((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-2 text-red-700 hover:bg-red-50"
                        aria-label="Remove passenger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Accordion 2: Travel (ONLY Purpose & Remarks) */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('travel')}
              aria-expanded={openSections.travel}
              className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
            >
              <span>Travel notes</span>
              {openSections.travel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {openSections.travel && (
              <div className="space-y-3 border-t border-slate-100 p-4 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">Purpose</span>
                  <Input
                    placeholder="e.g. Commercial delivery / Personal travel"
                    value={purpose}
                    onChange={(e) => {
                      setPurpose(e.target.value);
                      clearVoiceHighlight('purpose');
                    }}
                    className={`mt-1 text-xs ${voiceRing('purpose')}`}
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Remarks</span>
                  <textarea
                    rows={2}
                    placeholder="Additional observation notes..."
                    value={remarks}
                    onChange={(e) => {
                      setRemarks(e.target.value);
                      clearVoiceHighlight('remarks');
                    }}
                    className={`mt-1.5 w-full rounded-2xl border border-transparent bg-[#EEF3F5] px-4 py-2.5 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none ${voiceRing('remarks')}`}
                  />
                </label>
              </div>
            )}
          </Card>

          {/* Accordion 3: Documents (Manual + Live Document OCR) */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('documents')}
              aria-expanded={openSections.documents}
              className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
            >
              <span>Documents ({documents.length})</span>
              {openSections.documents ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {openSections.documents && (
              <div className="space-y-2.5 border-t border-slate-100 p-4 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={docOcrLoading}
                    onClick={() => setCameraTarget({ mode: 'document' })}
                    className="border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-950 hover:bg-sky-100"
                  >
                    <FileScan className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {docOcrLoading ? 'Reading document...' : 'Scan Document (OCR)'}
                  </Button>
                  <Button
                    variant="secondary"
                    className="px-2.5 py-1.5 text-xs"
                    onClick={() =>
                      setDocuments((prev) => [
                        ...prev,
                        { doc_type: 'rc', doc_number: '', expiry_date: '', doc_status: 'valid' },
                      ])
                    }
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Add document
                  </Button>
                </div>

                {(docAiExtracted || docOcrNotice) && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E40AF]">
                    {docAiExtracted && (
                      <span className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-semibold text-[#1E40AF]">
                        OCR Extracted — Verify
                      </span>
                    )}
                    {docOcrNotice && <span>{docOcrNotice}</span>}
                  </div>
                )}

                {documents.map((d, idx) => (
                  <div
                    key={idx}
                    className={`grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-2.5 ${voiceRing('documents')}`}
                  >
                    <select
                      value={d.doc_type}
                      onChange={(e) =>
                        setDocuments((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, doc_type: e.target.value as DocumentRow['doc_type'] } : row
                          )
                        )
                      }
                      className="rounded-full border border-transparent bg-[#EEF3F5] px-3 py-1.5 text-xs uppercase text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                    >
                      {DOC_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t === 'aadhaar' ? 'AADHAAR' : t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={d.doc_status}
                      onChange={(e) =>
                        setDocuments((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, doc_status: e.target.value as DocumentRow['doc_status'] }
                              : row
                          )
                        )
                      }
                      className="rounded-full border border-transparent bg-[#EEF3F5] px-3 py-1.5 text-xs capitalize text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                    >
                      {DOC_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <Input
                      placeholder="Document number"
                      value={d.doc_number ?? ''}
                      onChange={(e) =>
                        setDocuments((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, doc_number: e.target.value } : row))
                        )
                      }
                      className="font-mono text-xs"
                    />
                    <div className="flex gap-1">
                      <Input
                        type="date"
                        value={d.expiry_date ?? ''}
                        onChange={(e) =>
                          setDocuments((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, expiry_date: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setDocuments((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1.5 text-red-700 hover:bg-red-50"
                        aria-label="Remove document"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Accordion 4: Cash and goods */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('cash_goods')}
              aria-expanded={openSections.cash_goods}
              className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
            >
              <span>Cash and goods ({cashGoods.length})</span>
              {openSections.cash_goods ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {openSections.cash_goods && (
              <div className="space-y-2.5 border-t border-slate-100 p-4 text-xs">
                <p className="text-[11px] text-slate-500">
                  Advisory limits: Cash ₹{rules.cash_limit.toLocaleString('en-IN')} · Goods ₹
                  {rules.goods_limit.toLocaleString('en-IN')}
                </p>
                <Button
                  variant="secondary"
                  className="px-2.5 py-1.5 text-xs"
                  onClick={() => setCashGoods((prev) => [...prev, {}])}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Add cash / goods item
                </Button>
                {cashGoods.map((cg, idx) => (
                  <div
                    key={idx}
                    className={`space-y-2 rounded border border-slate-200 bg-slate-50 p-2.5 ${voiceRing('cash_goods')}`}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min={0}
                        placeholder="Cash amount (₹)"
                        value={cg.cash_amount ?? ''}
                        onChange={(e) =>
                          setCashGoods((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    cash_amount: e.target.value === '' ? undefined : Number(e.target.value),
                                  }
                                : row
                            )
                          )
                        }
                        className="font-mono text-xs"
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder="Goods value (₹)"
                        value={cg.goods_value ?? ''}
                        onChange={(e) =>
                          setCashGoods((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    goods_value: e.target.value === '' ? undefined : Number(e.target.value),
                                  }
                                : row
                            )
                          )
                        }
                        className="font-mono text-xs"
                      />
                      <Input
                        placeholder="Goods type (e.g. Liquor)"
                        value={cg.goods_type ?? ''}
                        onChange={(e) =>
                          setCashGoods((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, goods_type: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <Input
                        placeholder="Quantity"
                        value={cg.quantity ?? ''}
                        onChange={(e) =>
                          setCashGoods((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <Input
                        placeholder="Owner name"
                        value={cg.owner_name ?? ''}
                        onChange={(e) =>
                          setCashGoods((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, owner_name: e.target.value } : row))
                          )
                        }
                        className="text-xs"
                      />
                      <div className="flex gap-1">
                        <select
                          value={cg.proof_status ?? ''}
                          onChange={(e) =>
                            setCashGoods((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      proof_status:
                                        e.target.value === ''
                                          ? undefined
                                          : (e.target.value as 'shown' | 'not_shown'),
                                    }
                                  : row
                              )
                            )
                          }
                          className="flex-1 rounded-full border border-transparent bg-[#EEF3F5] px-3 py-1.5 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                        >
                          <option value="">Proof...</option>
                          <option value="shown">Shown</option>
                          <option value="not_shown">Not shown</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setCashGoods((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1.5 text-red-700 hover:bg-red-50"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Accordion 5: Dynamic Emergency Pass / Seizure Details & Compulsory Photo */}
          <Card className={`overflow-hidden ${result !== 'clear' ? 'border-amber-400' : ''}`}>
            <button
              type="button"
              onClick={() => toggleSection('seizure')}
              aria-expanded={openSections.seizure}
              className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
            >
              <span>
                {result !== 'clear' ? photoSectionTitle : 'Emergency Pass / Seizure Details'}
                {result !== 'clear' && <span className="ml-1.5 text-xs text-red-600">(required)</span>}
              </span>
              {openSections.seizure ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {openSections.seizure && (
              <div className="space-y-3 border-t border-slate-100 p-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Reason</span>
                    <select
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value as Reason | '');
                        clearVoiceHighlight('reason');
                      }}
                      className={`mt-1.5 w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none ${voiceRing('reason')}`}
                    >
                      <option value="">Select reason...</option>
                      {REASONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-semibold text-slate-700">Link existing Case # (optional)</span>
                    <Input
                      type="number"
                      min={1}
                      placeholder="Leave blank to create new"
                      value={caseNo}
                      onChange={(e) => {
                        setCaseNo(e.target.value);
                        clearVoiceHighlight('case_no');
                      }}
                      className={`mt-1 text-xs ${voiceRing('case_no')}`}
                    />
                  </label>
                </div>

                {!rules.photo_required && photoCaptureBlock}
              </div>
            )}
          </Card>
        </div>
      </form>

      <CameraModal
        open={cameraTarget !== null}
        title={
          cameraTarget?.mode === 'plate'
            ? 'Scan Vehicle Number Plate'
            : cameraTarget?.mode === 'document'
              ? 'Scan Document (OCR)'
              : cameraTarget?.replaceIndex !== null && cameraTarget?.replaceIndex !== undefined
                ? `Retake Evidence Photo #${cameraTarget.replaceIndex + 1}`
                : 'Capture Evidence Photo'
        }
        subtitle={
          cameraTarget?.mode === 'plate'
            ? 'Frame the plate clearly in good light — AI extracts vehicle number & type.'
            : cameraTarget?.mode === 'document'
              ? 'RC, Driving Licence, Aadhaar, Insurance, PUC, or Permit — extracts fields automatically.'
              : 'Captures photo with GPS metadata for tamper-evident verification.'
        }
        onCapture={handleCameraCapture}
        onClose={() => setCameraTarget(null)}
      />
    </>
  );
}

export default VehicleForm;
