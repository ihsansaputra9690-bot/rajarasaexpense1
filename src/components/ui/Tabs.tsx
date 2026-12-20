import React from 'react';

export interface TabOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  disabled?: boolean;
  dividerAfter?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabOption<T>[];
  value: T;
  onChange: (nextValue: T) => void;
  variant?: 'underline' | 'segmented';
  ariaLabel?: string;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  variant = 'underline',
  ariaLabel = 'Navigasi Tab',
  className = ''
}: TabsProps<T>) {
  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`inline-flex items-center gap-1 p-1 rounded-[var(--radius-control)] bg-surface-hover border border-line ${className}`}
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-[calc(var(--radius-control)-2px)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 ${
                active
                  ? 'bg-surface text-ink shadow-xs border border-line'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              } ${item.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="text-xs font-medium text-ink-muted tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 border-b border-line overflow-x-auto overflow-y-hidden no-scrollbar ${className}`}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <React.Fragment key={item.value}>
            <button
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 ${
                active
                  ? 'border-brand text-brand-text'
                  : 'border-transparent text-ink-muted hover:text-ink hover:border-line-strong'
              } ${item.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`text-xs font-medium tabular-nums ${
                    active ? 'text-brand-text' : 'text-ink-muted'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
            {item.dividerAfter && (
              <span
                aria-hidden="true"
                className="h-5 w-px bg-line-strong mx-1.5 shrink-0 self-center"
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
