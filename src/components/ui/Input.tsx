import React from 'react';
import { Search } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  isSearch?: boolean;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      isSearch = false,
      leftAdornment,
      rightAdornment,
      id,
      className = '',
      containerClassName = '',
      disabled,
      required,
      ...rest
    },
    ref
  ) => {
    const autoId = React.useId();
    const inputId = id || autoId;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;
    const resolvedLeft = leftAdornment ?? (isSearch ? <Search className="w-4 h-4 text-ink-muted shrink-0" /> : null);

    return (
      <div className={`w-full space-y-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={inputId} className="block text-xs font-semibold text-ink">
            {label}
            {required && <span className="text-brand-text ml-0.5">*</span>}
          </label>
        )}

        <div
          className={`flex items-center h-10 rounded-[var(--radius-control)] border bg-surface transition-colors duration-150 ${
            error
              ? 'border-danger focus-within:ring-2 focus-within:ring-danger/25'
              : 'border-line hover:border-line-strong focus-within:border-info focus-within:ring-2 focus-within:ring-info/20'
          } ${disabled ? 'bg-surface-muted opacity-60 cursor-not-allowed' : ''}`}
        >
          {resolvedLeft && <span className="pl-3 flex items-center shrink-0">{resolvedLeft}</span>}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : hint ? hintId : undefined}
            className={`w-full min-w-0 h-full bg-transparent text-sm text-ink placeholder:text-ink-muted/75 outline-none tabular-nums ${
              resolvedLeft ? 'pl-2' : 'pl-3'
            } ${rightAdornment ? 'pr-2' : 'pr-3'} ${className}`}
            {...rest}
          />
          {rightAdornment && <span className="pr-3 flex items-center shrink-0">{rightAdornment}</span>}
        </div>

        {error ? (
          <p id={errorId} className="text-xs font-medium text-danger-text">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-xs text-ink-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
