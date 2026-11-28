import React from 'react';
import { motion, HTMLMotionProps } from 'framer-motion';



export function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(' ');
}

export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost', isLoading?: boolean }>(
  ({ className, variant = 'primary', isLoading, children, disabled, ...props }, ref) => {
    const variants = {
      primary: 'bg-orange-600 text-white hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500',
      secondary: 'bg-elevated text-ink hover:bg-borderc',
      danger: 'bg-red-600 text-white hover:bg-red-700',
      ghost: 'bg-transparent text-ink hover:bg-elevated',
    };
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn('px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2', variants[variant], className)}
        {...props}
      >
        {isLoading && <span className="animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export const Card = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('bg-surface border border-borderc rounded-xl p-6 shadow-sm', className)} {...props}>
    {children}
  </div>
);

export const Badge = ({ className, variant = 'default', children }: { className?: string, variant?: 'default' | 'success' | 'warning' | 'danger', children: React.ReactNode }) => {
  const variants = {
    default: 'bg-elevated text-ink',
    success: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    warning: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
    danger: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  };
  return <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-semibold', variants[variant], className)}>{children}</span>;
};

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn('w-full px-3 py-2 bg-surface border border-borderc rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500', className)} {...props} />
  )
);
Input.displayName = 'Input';

export const Toggle = ({ checked, onChange }: { checked: boolean, onChange: (v: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn('relative inline-flex h-6 w-11 items-center rounded-full transition-colors', checked ? 'bg-orange-600' : 'bg-gray-300 dark:bg-gray-700')}>
    <span className={cn('inline-block h-4 w-4 transform rounded-full bg-white transition-transform', checked ? 'translate-x-6' : 'translate-x-1')} />
  </button>
);

export const Stepper = ({ steps, current }: { steps: string[], current: number }) => (
  <div className="flex items-center space-x-2">
    {steps.map((step, i) => (
      <div key={i} className="flex items-center">
        <div className={cn('h-8 w-8 rounded-full flex items-center justify-center font-bold text-sm', i <= current ? 'bg-orange-600 text-white' : 'bg-elevated text-muted')}>
          {i + 1}
        </div>
        {i < steps.length - 1 && <div className={cn('h-1 w-8 mx-2 rounded', i < current ? 'bg-orange-600' : 'bg-elevated')} />}
      </div>
    ))}
  </div>
);

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn('animate-pulse bg-elevated rounded', className)} />
);
