import type {
  ApprovalStatus,
  CaseStatus,
  Movement,
  Reason,
  Result,
  VehicleType,
} from '@shared/types';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { ApiError, api, resolveAssetUrl } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import type { StaffUser } from './PostDrawer';
import { formatINR } from './StatsBar';

export interface CasePassenger {
  passenger_id: string;
  inspection_id: string;
  passenger_name: string | null;
  id_type: string | null;
  id_number: string | null;
}

export interface CaseDocument {
  document_id: string;
  inspection_id: string;
  doc_type: string;
  doc_number: string | null;
  expiry_date: string | null;
  doc_status: string;
}

export interface CaseCashGoods {
  cash_goods_id: string;
  inspection_id: string;
  cash_amount: number | null;
  goods_type: string | null;
  quantity: string | null;
  goods_value: number | null;
  owner_name: string | null;
  proof_status: string | null;
}

export interface CaseInspectionDetail {
  inspection_id: string;
  checkpost_id: string;
  checkpost_name: string;
  officer_id: string;
  officer_name: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  make_model: string | null;
  colour: string | null;
  movement: Movement;
  driver_name: string | null;
  driver_phone: string | null;
  licence_no: string | null;
  passenger_count: number | null;
  source: string | null;
  destination: string | null;
  purpose: string | null;
  inspected_at: string;
  result: Result;
  remarks: string | null;
  photo_id: string | null;
  photo_url: string | null;
  extra_photo_ids?: string[];
  extra_photo_urls?: string[];
  gps_missing_flag: boolean | null;
  client_ref: string | null;
  device_time: string | null;
  is_offline: boolean;
  passengers: CasePassenger[];
  documents: CaseDocument[];
  cash_goods: CaseCashGoods[];
}

export interface CaseRow {
  case_no: number;
  inspection_id: string;
  reason: Reason;
  case_status: CaseStatus;
  assigned_to: string | null;
  assigned_to_name: string | null;
  approval_status: ApprovalStatus;
  action_note: string | null;
  vehicle_no: string;
  checkpost_name: string;
  inspection: CaseInspectionDetail;
}

const APPROVAL_BADGE: Record<ApprovalStatus, { label: string; className: string }> = {
  pending: { label: 'Pending Review', className: 'border-amber-300 bg-amber-50 text-amber-900' },
  approved: { label: 'Approved', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' },
  rejected: { label: 'Rejected', className: 'border-red-300 bg-red-50 text-red-900' },
};

const CASE_STATUS_OPTIONS: CaseStatus[] = ['reported', 'acknowledged', 'investigating', 'closed'];

function parseNoteEntries(raw: string | null): Array<{ time: string; author: string; text: string }> {
  if (!raw || !raw.trim()) return [];
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(' | ');
      if (parts.length >= 3) {
        return {
          time: parts[0],
          author: parts[1],
          text: parts.slice(2).join(' | '),
        };
      }
      return { time: '', author: 'Note', text: line };
    });
}

export interface CaseDrawerProps {
  caseRow: CaseRow | null;
  officers: StaffUser[];
  onUpdated: (updated: CaseRow) => void;
  onClose: () => void;
}

export function CaseDrawer({ caseRow, officers, onUpdated, onClose }: CaseDrawerProps) {
  const [caseStatus, setCaseStatus] = useState<CaseStatus>('reported');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!caseRow) return;
    setCaseStatus(caseRow.case_status);
    setAssignedTo(caseRow.assigned_to ?? '');
    setNoteText('');
    setError(null);
    setNotice(null);
    setPreviewPhotoUrl(null);
  }, [caseRow]);

  useEffect(() => {
    if (!caseRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewPhotoUrl) setPreviewPhotoUrl(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [caseRow, onClose, previewPhotoUrl]);

  if (!caseRow) return null;

  const insp = caseRow.inspection;
  const primaryPhotoUrl = resolveAssetUrl(insp.photo_url);
  const evidencePhotos: Array<{ label: string; url: string }> = [
    ...(primaryPhotoUrl ? [{ label: 'Primary Photo', url: primaryPhotoUrl }] : []),
    ...(insp.extra_photo_urls ?? [])
      .map((url) => resolveAssetUrl(url))
      .filter((url): url is string => Boolean(url))
      .map((url, idx) => ({
        label: `Additional Photo ${idx + 1}`,
        url,
      })),
  ];
  const approvalMeta = APPROVAL_BADGE[caseRow.approval_status];
  const noteEntries = parseNoteEntries(caseRow.action_note);
  const activeOfficers = officers.filter((u) => u.is_active);

  async function patchCase(
    payload: {
      case_status?: CaseStatus;
      approval_status?: ApprovalStatus;
      assigned_to?: string | null;
      action_note?: string;
    },
    successMessage: string
  ) {
    if (!caseRow) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.patch<CaseRow>(`/api/cases/${caseRow.case_no}`, payload);
      onUpdated(updated);
      setNotice(successMessage);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update case');
    } finally {
      setSaving(false);
    }
  }

  async function handleNoteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    await patchCase({ action_note: noteText.trim() }, 'Action note appended.');
    setNoteText('');
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[990] bg-slate-950/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="fixed inset-y-0 right-0 z-[1000] flex w-full max-w-2xl flex-col bg-[#EBF1F3] shadow-[0_8px_40px_rgba(15,35,50,0.2)]"
        role="dialog"
        aria-modal="true"
        aria-label={`Case #${caseRow.case_no} details`}
      >
        <div className="flex items-start justify-between gap-3 bg-[#163244] px-5 py-4 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#C99A2E] px-2.5 py-0.5 text-xs font-semibold text-white">
                Case #{caseRow.case_no}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${
                  insp.result === 'seized'
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : insp.result === 'emergency' || insp.result === 'hold'
                      ? 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                }`}
              >
                {insp.result}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${approvalMeta.className}`}
              >
                {approvalMeta.label}
              </span>
              <span className="rounded-full bg-[#EEF3F5] px-2.5 py-0.5 text-xs font-medium capitalize text-[#163244]">
                {caseRow.case_status}
              </span>
            </div>
            <h2 className="mt-2 font-mono text-lg font-bold text-white">
              {caseRow.vehicle_no} · <span className="font-sans text-base font-semibold capitalize">{caseRow.reason.replace('_', ' ')}</span>
            </h2>
            <p className="text-xs text-slate-300">
              {insp.checkpost_name} · Recorded by <strong>{insp.officer_name}</strong> ·{' '}
              {formatIST(insp.inspected_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-white/75 hover:bg-[#1F4258] hover:text-white"
            aria-label="Close case drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="flex items-start gap-2 rounded-2xl bg-[#E4EFF7] px-4 py-3 text-[#163244]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#163244]" aria-hidden="true" />
            <p>
              <strong>Advisory notice:</strong> Automated rule thresholds and OCR suggestions only
              raise advisory flags. An authorised officer must review and confirm every hold,
              seizure, or violation decision.
            </p>
          </div>

          {insp.gps_missing_flag === true && (
            <div
              className="flex items-start gap-2.5 rounded-lg border-2 border-red-500 bg-red-50 px-3.5 py-3 text-red-900"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-red-900">GPS Missing on Evidence Photo</p>
                <p className="mt-0.5 text-xs text-red-800">
                  This evidence photo was captured without GPS coordinates (gps_missing_flag =
                  true). Verify location details manually before approving.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700"
              role="alert"
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800"
              role="status"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {notice}
            </div>
          )}

          {/* Decision controls */}
          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
            <h3 className="text-sm font-semibold text-[#162B3A]">Decision &amp; Assignment</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={saving || caseRow.approval_status === 'approved'}
                onClick={() => void patchCase({ approval_status: 'approved' }, 'Case approved.')}
                className="bg-emerald-700 text-xs hover:bg-emerald-800"
              >
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Approve
              </Button>
              <Button
                variant="danger"
                disabled={saving || caseRow.approval_status === 'rejected'}
                onClick={() => void patchCase({ approval_status: 'rejected' }, 'Case rejected.')}
                className="text-xs"
              >
                <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Reject
              </Button>
              {caseRow.approval_status !== 'pending' && (
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() =>
                    void patchCase({ approval_status: 'pending' }, 'Approval reset to pending.')
                  }
                  className="text-xs"
                >
                  Reset to Pending
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="drawer-case-status" className="font-semibold text-slate-700">
                  Case status
                </label>
                <div className="flex gap-2">
                  <select
                    id="drawer-case-status"
                    value={caseStatus}
                    onChange={(e) => setCaseStatus(e.target.value as CaseStatus)}
                    className="flex-1 rounded-full border border-transparent bg-[#EEF3F5] px-3.5 py-1.5 text-xs capitalize text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                  >
                    {CASE_STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    disabled={saving || caseStatus === caseRow.case_status}
                    onClick={() =>
                      void patchCase({ case_status: caseStatus }, `Case status set to ${caseStatus}.`)
                    }
                    className="px-2.5 py-1.5 text-xs"
                  >
                    Save
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="drawer-assign-officer" className="font-semibold text-slate-700">
                  Assigned officer
                </label>
                <div className="flex gap-2">
                  <select
                    id="drawer-assign-officer"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                    className="flex-1 rounded-full border border-transparent bg-[#EEF3F5] px-3.5 py-1.5 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {activeOfficers.map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.full_name} ({u.role})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    disabled={saving || assignedTo === (caseRow.assigned_to ?? '')}
                    onClick={() =>
                      void patchCase(
                        { assigned_to: assignedTo || null },
                        assignedTo ? 'Officer assigned.' : 'Officer unassigned.'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs"
                  >
                    Save
                  </Button>
                </div>
              </div>
            </div>
          </section>

          {/* Evidence photos */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              Evidence Photos ({evidencePhotos.length})
            </h3>
            {evidencePhotos.length > 0 ? (
              <div
                className={
                  evidencePhotos.length === 1
                    ? 'space-y-2'
                    : 'grid grid-cols-2 gap-2.5 sm:grid-cols-3'
                }
              >
                {evidencePhotos.map((photo, idx) => (
                  <button
                    key={`${photo.url}-${idx}`}
                    type="button"
                    onClick={() => setPreviewPhotoUrl(photo.url)}
                    className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-left hover:border-slate-400"
                  >
                    <img
                      src={photo.url}
                      alt={`${photo.label} for ${insp.vehicle_no}`}
                      className={
                        evidencePhotos.length === 1
                          ? 'max-h-64 w-full object-contain'
                          : 'h-36 w-full object-cover'
                      }
                    />
                    <span className="block border-t border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600">
                      {photo.label}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl bg-white p-3.5 text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No evidence photo attached.
              </p>
            )}
          </section>

          {/* Full Inspection Details */}
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-[#162B3A]">Inspection Details</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(15,35,50,0.05)] sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Vehicle No.</dt>
                <dd className="font-mono font-bold text-slate-900">{insp.vehicle_no}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Vehicle Type</dt>
                <dd className="font-medium capitalize text-slate-900">
                  {insp.vehicle_type.replace('_', ' ')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Movement</dt>
                <dd className="font-medium capitalize text-slate-900">{insp.movement}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Make / Model</dt>
                <dd className="font-medium text-slate-900">{insp.make_model ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Colour</dt>
                <dd className="font-medium text-slate-900">{insp.colour ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Checkpost</dt>
                <dd className="font-medium text-slate-900">{insp.checkpost_name}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Recording Officer</dt>
                <dd className="font-medium text-slate-900">{insp.officer_name}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Assigned Officer</dt>
                <dd className="font-medium text-slate-900">{caseRow.assigned_to_name ?? 'Unassigned'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Inspected At (IST)</dt>
                <dd className="font-medium text-slate-900">{formatIST(insp.inspected_at)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Driver Name</dt>
                <dd className="font-medium text-slate-900">{insp.driver_name ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Driver Phone</dt>
                <dd className="font-mono font-medium text-slate-900">{insp.driver_phone ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Licence No.</dt>
                <dd className="font-mono font-medium text-slate-900">{insp.licence_no ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Passenger Count</dt>
                <dd className="font-medium text-slate-900">{insp.passenger_count ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Source</dt>
                <dd className="font-medium text-slate-900">{insp.source ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Destination</dt>
                <dd className="font-medium text-slate-900">{insp.destination ?? '—'}</dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-slate-500">Purpose</dt>
                <dd className="font-medium text-slate-900">{insp.purpose ?? '—'}</dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-slate-500">Officer Remarks</dt>
                <dd className="whitespace-pre-wrap font-medium text-slate-900">
                  {insp.remarks ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Record Mode</dt>
                <dd className="font-medium text-slate-900">
                  {insp.is_offline ? 'Offline synced' : 'Live online'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Device Time (IST)</dt>
                <dd className="font-medium text-slate-900">
                  {insp.device_time ? formatIST(insp.device_time) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Client Ref</dt>
                <dd className="truncate font-mono text-slate-700">{insp.client_ref ?? '—'}</dd>
              </div>
            </dl>
          </section>

          {/* Passengers */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              Passengers ({insp.passengers.length})
            </h3>
            {insp.passengers.length === 0 ? (
              <p className="rounded-2xl bg-white p-3.5 text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No passenger records listed.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">ID Type</th>
                      <th className="px-3 py-2">ID Number</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {insp.passengers.map((p) => (
                      <tr key={p.passenger_id}>
                        <td className="px-3 py-2 text-slate-900">{p.passenger_name ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-700">{p.id_type ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-slate-800">{p.id_number ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Documents */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              Documents ({insp.documents.length})
            </h3>
            {insp.documents.length === 0 ? (
              <p className="rounded-2xl bg-white p-3.5 text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No document checks recorded.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Number</th>
                      <th className="px-3 py-2">Expiry</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {insp.documents.map((d) => (
                      <tr key={d.document_id}>
                        <td className="px-3 py-2 uppercase text-slate-900">{d.doc_type}</td>
                        <td className="px-3 py-2 font-mono text-slate-800">{d.doc_number ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-700">{d.expiry_date ?? '—'}</td>
                        <td className="px-3 py-2 capitalize">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              d.doc_status === 'valid'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                : 'border-amber-300 bg-amber-50 text-amber-900'
                            }`}
                          >
                            {d.doc_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Cash & Goods */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              Cash &amp; Goods ({insp.cash_goods.length})
            </h3>
            {insp.cash_goods.length === 0 ? (
              <p className="rounded-2xl bg-white p-3.5 text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No cash or goods items recorded.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Cash</th>
                      <th className="px-3 py-2">Goods Type</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Goods Value</th>
                      <th className="px-3 py-2">Owner</th>
                      <th className="px-3 py-2">Proof</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {insp.cash_goods.map((cg) => (
                      <tr key={cg.cash_goods_id}>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                          {cg.cash_amount !== null ? formatINR(cg.cash_amount) : '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-800">{cg.goods_type ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-700">{cg.quantity ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-slate-800">
                          {cg.goods_value !== null ? formatINR(cg.goods_value) : '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-800">{cg.owner_name ?? '—'}</td>
                        <td className="px-3 py-2 capitalize text-slate-700">
                          {cg.proof_status ? cg.proof_status.replace('_', ' ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Action Notes History */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">Action Note History</h3>
            {noteEntries.length === 0 ? (
              <p className="rounded-2xl bg-white p-3.5 text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)]">
                No action notes recorded yet.
              </p>
            ) : (
              <ol className="space-y-2">
                {noteEntries.map((entry, idx) => (
                  <li key={`${entry.time}-${idx}`} className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <strong className="text-slate-800">{entry.author}</strong>
                      <span>{entry.time ? formatIST(entry.time) : '—'}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-slate-900">{entry.text}</p>
                  </li>
                ))}
              </ol>
            )}

            <form onSubmit={handleNoteSubmit} className="space-y-2 pt-1">
              <textarea
                rows={2}
                maxLength={1000}
                placeholder="Append chronological action note..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                className="w-full rounded-2xl border border-transparent bg-white px-4 py-2.5 text-xs text-[#162B3A] placeholder:text-[#7C909E] shadow-[0_4px_20px_rgba(15,35,50,0.05)] focus:border-[#C99A2E] focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/30"
              />
              <div className="flex justify-end">
                <Button type="submit" disabled={saving || !noteText.trim()} className="text-xs">
                  {saving ? 'Saving...' : 'Append Note'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      </aside>

      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full-size evidence photo"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewPhotoUrl(null);
          }}
        >
          <div className="relative max-h-[92vh] max-w-4xl rounded-lg border border-[#E2E8F0] bg-white p-2 shadow-sm">
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-slate-900/80 p-1.5 text-white hover:bg-slate-900"
              aria-label="Close photo preview"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewPhotoUrl}
              alt={`Evidence photo for ${insp.vehicle_no}`}
              className="max-h-[85vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}

export default CaseDrawer;
