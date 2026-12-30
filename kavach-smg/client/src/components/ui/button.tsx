import type { ButtonHTMLAttributes } from 'react';
import { cn } from './utils';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'navy' | 'gold';

const variantClasses: Record<Variant, string> = {
  primary: 'bg-[#C99A2E] text-white font-semibold hover:bg-[#B38620] shadow-xs',
  secondary:
    'bg-white text-[#163244] border border-[#DCE5E9]/70 shadow-xs hover:bg-[#F4F8F9]',
  danger: 'bg-[#B42318] text-white hover:bg-[#912018] shadow-xs',
  ghost: 'bg-transparent text-[#5B7080] hover:bg-[#EEF3F5] hover:text-[#163244]',
  navy: 'bg-[#163244] text-white hover:bg-[#1F4258] shadow-xs',
  gold: 'bg-[#C99A2E] text-white font-semibold hover:bg-[#B38620] shadow-xs',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-full px-4 py-2 text-[13px] font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/45 disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}
