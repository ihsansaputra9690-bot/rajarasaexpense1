import React from 'react';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'action-count';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** For actionable counters (e.g. "Menunggu Anda"), hides badge automatically when count <= 0. */
  count?: number;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-hover text-ink-muted border-line',
  info: 'bg-info-bg text-info-text border-info-border',
  success: 'bg-success-bg text-success-text border-success-border',
  warning: 'bg-warning-bg text-warning-text border-warning-border',
  // Matches "Ditolak" spec: light red background + #B91C1C text (light mode) / #F87171 text (dark mode)
  danger: 'bg-danger-bg text-danger-text border-danger-border',
  'action-count': 'bg-warning-bg text-warning-text border-warning-border tabular-nums'
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  count,
  className = '',
  children,
  ...rest
}) => {
  if (typeof count === 'number' && count <= 0) return null;

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 leading-5 ${BADGE_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
};
