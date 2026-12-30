import type { CashGoods, Movement, Reason, Result, VehicleType } from '@shared/types';
import { AlertTriangle, CheckCircle2, Clock, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { formatIST } from '../shared/formatIST';

export interface ReceiptData {
  inspection_id: string;
  case_no: number | null;
  checkpost_name: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  movement: Movement;
  result: Result;
  reason?: Reason | null;
  inspected_at: string;
  items?: CashGoods[];
  warnings?: string[];
  is_offline?: boolean;
}

const WARNING_LABELS: Record<string, string> = {
  no_entry_record: 'No entry record in last 24 h (advisory)',
  destination_mismatch: 'Destination differs from latest 24 h record (advisory)',
  route_deviation: 'Route deviation detected compared to earlier entry declaration (advisory)',
  over_cash_limit: 'Cash exceeds configured rule limit (advisory)',
  over_goods_limit: 'Goods value exceeds configured rule limit (advisory)',
};

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export interface ReceiptProps {
  receipt: ReceiptData;
  onNewCheck: () => void;
}

export function Receipt({ receipt, onNewCheck }: ReceiptProps) {
  const resultColor =
    receipt.result === 'seized'
      ? 'border-red-400 bg-red-50 text-red-900'
      : receipt.result === 'emergency' || receipt.result === 'hold'
        ? 'border-amber-400 bg-amber-50 text-amber-950'
        : 'border-emerald-400 bg-emerald-50 text-emerald-950';

  const items = (receipt.items ?? []).filter(
    (item) => item.cash_amount != null || Boolean(item.goods_type) || item.goods_value != null
  );

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            CheckMitra · Inspection Receipt
          </p>
          <h2 className="mt-0.5 text-lg font-bold text-slate-900">
            {receipt.case_no !== null ? `Case #${receipt.case_no}` : 'Check Recorded'}
          </h2>
          <p className="text-xs text-slate-600">{receipt.checkpost_name}</p>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${resultColor}`}
          >
            {receipt.result}
          </span>
          {receipt.is_offline && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Pending sync
            </span>
          )}
          {!receipt.is_offline && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Saved
            </span>
          )}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
        <div>
          <dt className="text-slate-500">Vehicle No.</dt>
          <dd className="font-mono text-base font-bold text-slate-900">{receipt.vehicle_no}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Time (IST)</dt>
          <dd className="font-medium text-slate-900">{formatIST(receipt.inspected_at)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Vehicle Type</dt>
          <dd className="font-medium capitalize text-slate-900">
            {receipt.vehicle_type.replace('_', ' ')}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Movement</dt>
          <dd className="font-medium capitalize text-slate-900">{receipt.movement}</dd>
        </div>
        {receipt.reason && (
          <div className="col-span-2">
            <dt className="text-slate-500">Reason</dt>
            <dd className="font-semibold capitalize text-slate-900">
              {receipt.reason.replace('_', ' ')}
            </dd>
          </div>
        )}
        <div className="col-span-2">
          <dt className="text-slate-500">Inspection ID</dt>
          <dd className="break-all font-mono text-[11px] text-slate-800">
            {receipt.inspection_id}
          </dd>
        </div>
      </dl>

      {items.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <p className="font-semibold text-slate-800">Recorded Items</p>
          <ul className="mt-1.5 space-y-1">
            {items.map((item, idx) => (
              <li key={idx} className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                <span>
                  {item.goods_type ? `${item.goods_type}${item.quantity ? ` (${item.quantity})` : ''}` : 'Cash'}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {[
                    item.cash_amount != null ? `Cash ₹${inr.format(item.cash_amount)}` : null,
                    item.goods_value != null ? `Value ₹${inr.format(item.goods_value)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {receipt.warnings &&
        (receipt.warnings.includes('route_deviation') ||
          receipt.warnings.includes('destination_mismatch')) && (
          <div
            role="alert"
            className="mt-4 rounded-lg border-2 border-red-500 bg-red-50 p-3.5 text-xs text-red-950"
          >
            <p className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-red-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              Suspicious Route Deviation
            </p>
            <p className="mt-1 leading-relaxed text-red-900">
              This vehicle&apos;s declared route conflicts with its earlier checkpost entry record
              in the last 24 hours. Recommend quick officer investigation and verification of
              travel purpose.
            </p>
          </div>
        )}

      {receipt.warnings && receipt.warnings.length > 0 && (
        <div className="mt-4 space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          <p className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            Advisory Warnings
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {receipt.warnings.map((w) => (
              <li key={w}>{WARNING_LABELS[w] ?? w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-col items-center rounded-lg border border-slate-200 bg-white p-4">
        <QRCodeSVG value={receipt.inspection_id} size={136} level="M" />
        <p className="mt-2 text-[11px] text-slate-500">
          Reference QR (no personal ID numbers printed)
        </p>
      </div>

      <div className="no-print mt-5 flex gap-2.5">
        <Button variant="secondary" onClick={() => window.print()} className="min-h-[46px] flex-1">
          <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Print Receipt
        </Button>
        <Button onClick={onNewCheck} className="min-h-[46px] flex-1">
          New Check
        </Button>
      </div>
    </Card>
  );
}

export default Receipt;
