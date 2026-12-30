import type { HTMLAttributes } from 'react';
import { cn } from './utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl bg-white shadow-[0_4px_20px_rgba(15,35,50,0.05)]',
        className
      )}
      {...props}
    />
  );
}
