import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options?: SelectOption[];
  placeholderOption?: string;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      hint,
      error,
      options,
      placeholderOption,
      id,
      className = '',
      containerClassName = '',
      disabled,
      required,
      children,
      ...rest
    },
    ref
  ) => {
    const autoId = React.useId();
    const selectId = id || autoId;
    const errorId = `${selectId}-error`;
    const hintId = `${selectId}-hint`;

    return (
      <div className={`w-full space-y-1.5 ${containerClassName}`}>
        {label && (
          <label htmlFor={selectId} className="block text-xs font-semibold text-ink">
            {label}
            {required && <span className="text-brand-text ml-0.5">*</span>}
          </label>
        )}

        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : hint ? hintId : undefined}
            className={`w-full h-10 pl-3 pr-9 appearance-none rounded-[var(--radius-control)] border bg-surface text-sm text-ink outline-none transition-colors duration-150 ${
              error
                ? 'border-danger focus-visible:ring-2 focus-visible:ring-danger/25'
                : 'border-line hover:border-line-strong focus-visible:border-info focus-visible:ring-2 focus-visible:ring-info/20'
            } ${disabled ? 'bg-surface-muted opacity-60 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
            {...rest}
          >
            {placeholderOption && (
              <option value="" disabled={required}>
                {placeholderOption}
              </option>
            )}
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2"
          />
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

Select.displayName = 'Select';
