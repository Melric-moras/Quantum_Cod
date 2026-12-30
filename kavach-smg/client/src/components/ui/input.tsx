import type { InputHTMLAttributes } from 'react';
import { cn } from './utils';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-[13px] text-[#162B3A] placeholder:text-[#7C909E] transition-colors focus:border-[#C99A2E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/30',
        className
      )}
      {...props}
    />
  );
}
