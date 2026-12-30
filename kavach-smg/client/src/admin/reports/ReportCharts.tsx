import type { Result } from '@shared/types';
import { useState } from 'react';
import type { CountItem, TimeBucket } from './reportUtils';

export function ResultBadge({ result }: { result: Result }) {
  const style =
    result === 'seized'
      ? 'border-rose-300 bg-rose-50 text-rose-800'
      : result === 'emergency' || result === 'hold'
        ? 'border-amber-300 bg-amber-50 text-amber-900'
        : 'border-emerald-300 bg-emerald-50 text-emerald-800';
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${style}`}
    >
      {result}
    </span>
  );
}

export interface StackedTrafficChartProps {
  buckets: TimeBucket[];
  useHourly: boolean;
  compact?: boolean;
}

export function StackedTrafficChart({
  buckets,
  useHourly,
  compact = false,
}: StackedTrafficChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const totalInChart = buckets.reduce((sum, b) => sum + b.total, 0);
  const maxTotal = Math.max(1, ...buckets.map((b) => b.total));
  const barAreaHeight = compact ? 132 : 176;

  if (buckets.length === 0 || totalInChart === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 ${
          compact ? 'h-36' : 'h-48'
        }`}
      >
        No traffic recorded in this time window.
      </div>
    );
  }

  const hovered = hoveredKey ? buckets.find((b) => b.key === hoveredKey) ?? null : null;

  return (
    <div className="space-y-3">
      {/* Legend + active hover readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" aria-hidden="true" />
            Clear
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
            Emergency
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-600" aria-hidden="true" />
            Seized
          </span>
        </div>

        <div className="min-h-[18px] text-[11px] font-medium text-slate-700">
          {hovered ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 rounded bg-slate-900 px-2 py-0.5 text-white">
              <strong>{hovered.tooltip_title}:</strong>
              <span>{hovered.total} total</span>
              <span className="text-emerald-300">{hovered.clear} clear</span>
              <span className="text-amber-300">
                {hovered.emergency + hovered.legacy_hold} emerg.
              </span>
              <span className="text-rose-300">{hovered.seized} seized</span>
            </span>
          ) : (
            <span className="text-slate-400">Hover a bar for exact counts</span>
          )}
        </div>
      </div>

      {/* Stacked vertical bars */}
      <div className="overflow-x-auto pb-1">
        <div
          className={`flex items-end gap-1 border-b border-slate-200 px-1 pt-2 ${
            useHourly ? 'min-w-[460px]' : buckets.length > 10 ? 'min-w-[520px]' : 'w-full'
          }`}
          style={{ height: `${barAreaHeight + 28}px` }}
        >
          {buckets.map((b) => {
            const totalPx = b.total > 0 ? Math.max(4, Math.round((b.total / maxTotal) * barAreaHeight)) : 0;
            const emergencyCombined = b.emergency + b.legacy_hold;
            const clearH = b.total > 0 ? Math.round((b.clear / b.total) * totalPx) : 0;
            const emergH = b.total > 0 ? Math.round((emergencyCombined / b.total) * totalPx) : 0;
            const seizedH = b.total > 0 ? Math.max(0, totalPx - clearH - emergH) : 0;
            const isHovered = hoveredKey === b.key;

            return (
              <button
                key={b.key}
                type="button"
                onMouseEnter={() => setHoveredKey(b.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onFocus={() => setHoveredKey(b.key)}
                onBlur={() => setHoveredKey(null)}
                aria-label={`${b.tooltip_title}: ${b.total} vehicles (${b.clear} clear, ${emergencyCombined} emergency, ${b.seized} seized)`}
                className={`group flex flex-1 flex-col items-center justify-end rounded-t px-0.5 focus:outline-none ${
                  isHovered ? 'bg-slate-100' : ''
                }`}
                style={{ height: `${barAreaHeight + 20}px` }}
              >
                <div
                  className="flex w-full max-w-[28px] flex-col-reverse overflow-hidden rounded-t-sm transition-opacity"
                  style={{ height: `${barAreaHeight}px` }}
                >
                  {b.total === 0 ? (
                    <div className="h-[2px] w-full bg-slate-100" />
                  ) : (
                    <>
                      {clearH > 0 && (
                        <div className="w-full bg-emerald-500" style={{ height: `${clearH}px` }} />
                      )}
                      {emergH > 0 && (
                        <div className="w-full bg-amber-500" style={{ height: `${emergH}px` }} />
                      )}
                      {seizedH > 0 && (
                        <div className="w-full bg-rose-600" style={{ height: `${seizedH}px` }} />
                      )}
                    </>
                  )}
                </div>
                <span
                  className={`mt-1 truncate text-[10px] tabular-nums ${
                    isHovered ? 'font-bold text-slate-900' : 'text-slate-500'
                  }`}
                >
                  {b.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface HorizontalMixBarsProps {
  items: CountItem[];
  emptyText?: string;
}

export function HorizontalMixBars({
  items,
  emptyText = 'No records in selected range.',
}: HorizontalMixBarsProps) {
  const hasAny = items.some((item) => item.count > 0);
  if (!hasAny) {
    return <p className="py-2 text-xs text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700">{item.label}</span>
            <span className="tabular-nums text-slate-600">
              <strong className="text-slate-900">{item.count}</strong>{' '}
              <span className="text-[11px] text-slate-500">({item.pct}%)</span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${item.bar_class}`}
              style={{ width: `${item.count > 0 ? Math.max(3, item.pct) : 0}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
