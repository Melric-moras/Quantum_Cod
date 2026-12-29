import type {
  CashGoods,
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
  ChevronDown,
  ChevronUp,
  Plus,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { useAuth } from '../shared/auth';
import MatchBanner, { type VehicleHistory } from './MatchBanner';
import { enqueueInspection } from './offline/queue';
import Receipt, { type ReceiptData } from './Receipt';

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
  { value: 'clear', label: 'Clear', activeClass: 'border-emerald-700 bg-emerald-700 text-white' },
  { value: 'hold', label: 'Hold', activeClass: 'border-amber-600 bg-amber-600 text-white' },
  { value: 'seized', label: 'Seized', activeClass: 'border-red-700 bg-red-700 text-white' },
];

const REASONS: Array<{ value: Reason; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'goods', label: 'Goods' },
  { value: 'liquor', label: 'Liquor' },
  { value: 'document', label: 'Document' },
  { value: 'suspicious_activity', label: 'Suspicious activity' },
  { value: 'other', label: 'Other' },
];

const DOC_TYPES: Array<DocumentRow['doc_type']> = ['rc', 'insurance', 'pollution', 'permit', 'licence'];
const DOC_STATUSES: Array<DocumentRow['doc_status']> = ['valid', 'expired', 'missing', 'mismatch'];

type AccordionKey = 'driver' | 'travel' | 'documents' | 'cash_goods' | 'seizure';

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
    if (f.includes('make') || f.includes('colour') || f.includes('source') || f.includes('destination') || f.includes('purpose') || f.includes('remark')) {
      open.add('travel');
    }
    if (f.includes('document')) open.add('documents');
    if (f.includes('cash') || f.includes('goods')) open.add('cash_goods');
    if (f.includes('reason') || f.includes('case_no') || f.includes('photo')) open.add('seizure');
  }
  return Array.from(open);
}

export function VehicleForm() {
  const { user, assignment } = useAuth();
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const [rules, setRules] = useState<RulesSummary>({
    photo_required: false,
    cash_limit: 50000,
    goods_limit: 10000,
  });

  // 4 primary Fast-Lane controls
  const [vehicleNo, setVehicleNo] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [movement, setMovement] = useState<Movement>('entry');
  const [result, setResult] = useState<Result>('clear');

  // OCR state
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);

  // History match state
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [history, setHistory] = useState<VehicleHistory | null>(null);

  // Photo evidence state
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoFields, setPhotoFields] = useState<EvidenceFields | null>(null);
  const [photoGpsMissing, setPhotoGpsMissing] = useState<boolean>(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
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

  // Accordion 2: Travel
  const [makeModel, setMakeModel] = useState('');
  const [colour, setColour] = useState('');
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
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

  useEffect(() => {
    api
      .get<RulesSummary>('/api/rules')
      .then((r) => setRules(r))
      .catch(() => {
        // Keep defaults if offline
      });
  }, []);

  useEffect(() => {
    if (result === 'hold' || result === 'seized') {
      setOpenSections((prev) => ({ ...prev, seizure: true }));
    }
  }, [result]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const toggleSection = (key: AccordionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resetForm = useCallback(() => {
    setVehicleNo('');
    setVehicleType('car');
    setMovement('entry');
    setResult('clear');
    setOcrNotice(null);
    setHistory(null);
    setHistoryUnavailable(false);
    setPhotoId(null);
    setPhotoBlob(null);
    setPhotoFields(null);
    setPhotoGpsMissing(false);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    setPhotoError(null);
    setDriverName('');
    setDriverPhone('');
    setLicenceNo('');
    setPassengerCount('');
    setPassengers([]);
    setMakeModel('');
    setColour('');
    setSource('');
    setDestination('');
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
  }, [photoPreview]);

  async function handleOcrCapture(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setOcrLoading(true);
    setOcrNotice(null);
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
      if (res.colour) {
        setColour(res.colour);
        applied.push(`colour ${res.colour}`);
      }
      setOcrNotice(
        applied.length > 0
          ? `Scanned (${applied.join(', ')}) — please verify before saving.`
          : 'Could not read plate clearly. Please type manually.'
      );
    } catch {
      setOcrNotice('Plate scan unavailable. Please type manually.');
    } finally {
      setOcrLoading(false);
    }
  }

  async function checkVehicleHistory(rawPlate: string) {
    const plate = normaliseVehicle(rawPlate);
    if (!/^[A-Z0-9]{4,12}$/.test(plate)) {
      setHistory(null);
      setHistoryUnavailable(false);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setHistory(null);
      setHistoryUnavailable(true);
      return;
    }

    setHistoryLoading(true);
    setHistoryUnavailable(false);
    try {
      const data = await api.get<VehicleHistory>(
        `/api/vehicles/${encodeURIComponent(plate)}/history`
      );
      setHistory(data);
    } catch {
      setHistory(null);
      setHistoryUnavailable(true);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handlePhotoCapture(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !assignment?.checkpost_id) return;

    setPhotoError(null);
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo must be 5 MB or smaller.');
      return;
    }

    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    setPhotoId(null);
    setPhotoBlob(file);

    const gps = await readOptionalGps();
    const capturedAt = new Date().toISOString();
    const evFields: EvidenceFields = {
      checkpost_id: assignment.checkpost_id,
      ...(gps.latitude !== undefined && gps.longitude !== undefined
        ? { latitude: gps.latitude, longitude: gps.longitude }
        : {}),
      captured_at: capturedAt,
    };
    setPhotoFields(evFields);
    setPhotoGpsMissing(gps.latitude === undefined || gps.longitude === undefined);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPhotoError(null);
      return;
    }

    setPhotoUploading(true);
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
      setPhotoId(res.photo_id);
      setPhotoGpsMissing(res.gps_missing_flag);
    } catch (err) {
      if (err instanceof ApiError) {
        setPhotoError(err.message);
        setPhotoBlob(null);
        setPhotoFields(null);
      } else {
        // Network error: keep local Blob + photoFields for offline sync upload
        setPhotoError(null);
      }
      setPhotoId(null);
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);

    if (!assignment?.checkpost_id || !assignment.checkin_at) {
      setSaveError('Check in to an assigned shift first before saving vehicle checks.');
      return;
    }

    const plate = normaliseVehicle(vehicleNo);
    if (!/^[A-Z0-9]{4,12}$/.test(plate)) {
      setSaveError('Vehicle number must be 4 to 12 letters or digits.');
      return;
    }

    if (photoUploading) {
      setSaveError('Wait for the evidence photo upload to finish.');
      return;
    }

    const cleanPassengers = passengers.filter(
      (p) => p.passenger_name?.trim() || p.id_type?.trim() || p.id_number?.trim()
    );
    const cleanCashGoods = cashGoods.filter(
      (cg) =>
        cg.cash_amount !== undefined ||
        cg.goods_value !== undefined ||
        Boolean(cg.goods_type?.trim())
    );

    const body: InspectionBody = {
      checkpost_id: assignment.checkpost_id,
      vehicle_no: plate,
      vehicle_type: vehicleType,
      movement,
      result,
      ...(makeModel.trim() ? { make_model: makeModel.trim() } : {}),
      ...(colour.trim() ? { colour: colour.trim() } : {}),
      ...(driverName.trim() ? { driver_name: driverName.trim() } : {}),
      ...(driverPhone.trim() ? { driver_phone: driverPhone.trim() } : {}),
      ...(licenceNo.trim() ? { licence_no: licenceNo.trim() } : {}),
      ...(passengerCount.trim() ? { passenger_count: Number(passengerCount) } : {}),
      ...(source.trim() ? { source: source.trim() } : {}),
      ...(destination.trim() ? { destination: destination.trim() } : {}),
      ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
      ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
      ...(photoId ? { photo_id: photoId } : {}),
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
      await enqueueInspection({
        client_ref,
        user_id: user.user_id,
        body: offlineBody,
        ...(photoBlob && !photoId
          ? {
              photo: photoBlob,
              photo_fields: photoFields ?? {
                checkpost_id: assignment.checkpost_id,
                captured_at: device_time,
              },
            }
          : {}),
        ...(photoId ? { photo_id: photoId } : {}),
        status: 'pending',
      });
      setReceipt({
        inspection_id: client_ref,
        case_no: null,
        checkpost_name: assignment.checkpost_name,
        vehicle_no: plate,
        vehicle_type: vehicleType,
        movement,
        result,
        reason: result !== 'clear' && reason ? reason : null,
        inspected_at: device_time,
        items: cleanCashGoods,
        warnings: [],
        is_offline: true,
      });
    };

    setSaving(true);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await saveToOfflineQueue();
        return;
      }

      if (photoBlob && !photoId) {
        // Upload local photo before online POST /api/inspections, or fall back to offline queue
        try {
          const evForm = new FormData();
          evForm.append('photo', photoBlob, photoBlob.type === 'image/png' ? 'evidence.png' : 'evidence.jpg');
          evForm.append('checkpost_id', photoFields?.checkpost_id ?? assignment.checkpost_id);
          if (photoFields?.latitude !== undefined && photoFields?.longitude !== undefined) {
            evForm.append('latitude', String(photoFields.latitude));
            evForm.append('longitude', String(photoFields.longitude));
          }
          if (photoFields?.captured_at) evForm.append('captured_at', photoFields.captured_at);
          const up = await api.post<{ photo_id: string }>('/api/evidence', evForm);
          setPhotoId(up.photo_id);
          body.photo_id = up.photo_id;
        } catch (upErr) {
          if (upErr instanceof ApiError) {
            setSaveError(upErr.message);
            return;
          }
          await saveToOfflineQueue();
          return;
        }
      }

      const saved = await api.post<InspectionSaveResponse>('/api/inspections', body);
      setReceipt({
        inspection_id: saved.inspection_id,
        case_no: saved.case_no,
        checkpost_name: assignment.checkpost_name,
        vehicle_no: saved.vehicle_no,
        vehicle_type: vehicleType,
        movement,
        result: saved.result,
        reason: result !== 'clear' && reason ? reason : null,
        inspected_at: saved.inspected_at,
        items: cleanCashGoods,
        warnings: saved.warnings,
      });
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
        // Network failure -> persist to IndexedDB 'kavach' queue instead of losing record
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

  const canInspect = Boolean(assignment?.checkpost_id && assignment?.checkin_at);

  const photoCaptureBlock = (
    <div className="space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">
          Evidence Photo
          {(rules.photo_required || result !== 'clear') && (
            <span className="ml-1 text-red-600">* Required</span>
          )}
        </span>
        {(photoId || photoBlob) && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              photoId
                ? photoGpsMissing
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-900'
                : 'bg-sky-100 text-sky-900'
            }`}
          >
            {photoId
              ? photoGpsMissing
                ? 'Uploaded (GPS missing)'
                : 'Uploaded (GPS locked)'
              : 'Saved locally (uploads on sync)'}
          </span>
        )}
      </div>

      <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-900 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100">
        <Camera className="h-4 w-4" aria-hidden="true" />
        <span>{photoUploading ? 'Uploading photo...' : photoId ? 'Retake Photo' : 'Capture Photo'}</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={!canInspect || photoUploading}
          onChange={(e) => void handlePhotoCapture(e)}
          className="sr-only"
        />
      </label>

      {photoError && <p className="text-xs font-medium text-red-700">{photoError}</p>}

      {photoPreview && (
        <div className="flex items-center gap-3">
          <img
            src={photoPreview}
            alt="Captured evidence preview"
            className="h-16 w-16 rounded border border-slate-300 object-cover"
          />
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(photoPreview);
              setPhotoPreview(null);
              setPhotoId(null);
              setPhotoBlob(null);
              setPhotoFields(null);
              setPhotoGpsMissing(false);
            }}
            className="text-xs font-semibold text-red-700 underline"
          >
            Remove photo
          </button>
        </div>
      )}
    </div>
  );

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Fast-Lane Vehicle Check</h2>
            <p className="text-[11px] text-slate-500">4 taps for clear vehicles. Verify OCR values.</p>
          </div>
          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-200">
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            <span>{ocrLoading ? 'Scanning...' : 'Scan plate'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleOcrCapture(e)}
              className="sr-only"
            />
          </label>
        </div>

        {ocrNotice && (
          <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            {ocrNotice}
          </p>
        )}

        {/* Control 1: vehicle_no */}
        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
            1. Vehicle Number *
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
              if (norm.length < 4) {
                setHistory(null);
                setHistoryUnavailable(false);
              }
            }}
            onBlur={() => void checkVehicleHistory(vehicleNo)}
            className="mt-1 min-h-[52px] font-mono text-xl font-bold tracking-wider uppercase"
          />
        </label>

        <MatchBanner
          loading={historyLoading}
          unavailable={historyUnavailable}
          history={history}
        />

        {/* Control 2: vehicle_type */}
        <div>
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
            2. Vehicle Type *
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {VEHICLE_TYPES.map((vt) => {
              const active = vehicleType === vt.value;
              return (
                <button
                  key={vt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVehicleType(vt.value)}
                  className={`min-h-[46px] rounded-lg border px-2 text-xs font-bold transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {vt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Control 3: movement */}
        <div>
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
            3. Movement *
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {MOVEMENTS.map((mv) => {
              const active = movement === mv.value;
              return (
                <button
                  key={mv.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMovement(mv.value)}
                  className={`min-h-[48px] rounded-lg border text-sm font-bold transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {mv.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Control 4: result */}
        <div>
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
            4. Result *
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {RESULTS.map((resOpt) => {
              const active = result === resOpt.value;
              return (
                <button
                  key={resOpt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setResult(resOpt.value)}
                  className={`min-h-[50px] rounded-lg border text-sm font-extrabold uppercase transition-colors ${
                    active
                      ? resOpt.activeClass
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {resOpt.label}
                </button>
              );
            })}
          </div>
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

        <Button
          type="submit"
          disabled={!canInspect || saving || photoUploading}
          className="min-h-[52px] w-full text-base font-bold"
        >
          {saving ? 'Saving check...' : 'Save check'}
        </Button>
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
              {result !== 'clear' && <span className="ml-1.5 text-xs text-red-600">(driver required)</span>}
            </span>
            {openSections.driver ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {openSections.driver && (
            <div className="space-y-3 border-t border-slate-100 p-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="font-semibold text-slate-700">Driver name</span>
                  <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} className="mt-1 text-xs" />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Driver phone</span>
                  <Input type="tel" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} className="mt-1 text-xs" />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Licence no.</span>
                  <Input value={licenceNo} onChange={(e) => setLicenceNo(e.target.value)} className="mt-1 font-mono text-xs" />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Passenger count</span>
                  <Input type="number" min={0} max={200} value={passengerCount} onChange={(e) => setPassengerCount(e.target.value)} className="mt-1 text-xs" />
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
                  <div key={idx} className="grid grid-cols-1 gap-2 rounded border border-slate-200 bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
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

        {/* Accordion 2: Travel */}
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('travel')}
            aria-expanded={openSections.travel}
            className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
          >
            <span>Travel</span>
            {openSections.travel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {openSections.travel && (
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 text-xs sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold text-slate-700">Make / model</span>
                <Input value={makeModel} onChange={(e) => setMakeModel(e.target.value)} className="mt-1 text-xs" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Colour</span>
                <Input value={colour} onChange={(e) => setColour(e.target.value)} className="mt-1 text-xs" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Source</span>
                <Input value={source} onChange={(e) => setSource(e.target.value)} className="mt-1 text-xs" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Destination</span>
                <Input value={destination} onChange={(e) => setDestination(e.target.value)} className="mt-1 text-xs" />
              </label>
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Purpose</span>
                <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-1 text-xs" />
              </label>
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Remarks</span>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </label>
            </div>
          )}
        </Card>

        {/* Accordion 3: Documents */}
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
              {documents.map((d, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-2.5">
                  <select
                    value={d.doc_type}
                    onChange={(e) =>
                      setDocuments((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, doc_type: e.target.value as DocumentRow['doc_type'] } : row
                        )
                      )
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs uppercase"
                  >
                    {DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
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
                    className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs capitalize"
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
                <div key={idx} className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2.5">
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
                        className="flex-1 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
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

        {/* Accordion 5: Seizure */}
        <Card className={`overflow-hidden ${result !== 'clear' ? 'border-amber-400' : ''}`}>
          <button
            type="button"
            onClick={() => toggleSection('seizure')}
            aria-expanded={openSections.seizure}
            className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-bold text-slate-900"
          >
            <span>
              Seizure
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
                    onChange={(e) => setReason(e.target.value as Reason | '')}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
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
                    onChange={(e) => setCaseNo(e.target.value)}
                    className="mt-1 text-xs"
                  />
                </label>
              </div>

              {!rules.photo_required && photoCaptureBlock}
            </div>
          )}
        </Card>
      </div>
    </form>
  );
}

export default VehicleForm;
