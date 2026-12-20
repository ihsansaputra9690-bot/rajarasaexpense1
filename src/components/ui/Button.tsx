import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'danger-solid';

export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  // Brand primary: solid #DC2626 in both light & dark mode with white text
  primary:
    'bg-brand hover:bg-brand-hover text-white border border-transparent focus-visible:ring-brand/40',
  secondary:
    'bg-surface hover:bg-surface-hover text-ink border border-line hover:border-line-strong focus-visible:ring-info/30',
  ghost:
    'bg-transparent hover:bg-surface-hover text-ink-muted hover:text-ink border border-transparent focus-visible:ring-info/30',
  // Danger on regular pages: secondary style (white surface, red border & red text)
  danger:
    'bg-surface hover:bg-danger-bg text-danger-text border border-danger-border focus-visible:ring-danger/30',
  // Reserved strictly for delete confirmation modals
  'danger-solid':
    'bg-danger hover:bg-brand-hover text-white border border-transparent focus-visible:ring-danger/40'
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2'
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      loading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      type = 'button',
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={`inline-flex items-center justify-center rounded-[var(--radius-control)] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${
          isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
        } ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
        {...rest}
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : leftIcon}
        {children}
        {!loading && rightIcon}
      </button>
    );
  }
);

Button.displayName = 'Button';
