import type { HTMLAttributes } from 'react';
import { cn } from './utils';

export type BadgeTone = 'active' | 'warning' | 'critical' | 'info' | 'neutral';

const toneClasses: Record<BadgeTone, string> = {
  active: 'bg-[#E2F5EA] text-[#146C43]',
  warning: 'bg-[#FDF1D6] text-[#9A6300]',
  critical: 'bg-[#FCE6E6] text-[#A12323]',
  info: 'bg-[#E4EFF7] text-[#163244]',
  neutral: 'bg-[#EEF3F5] text-[#5B7080]',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-tight tracking-wide',
        toneClasses[tone],
        className
      )}
      {...props}
    />
  );
}
