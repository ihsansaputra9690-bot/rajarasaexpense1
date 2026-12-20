import React from 'react';
import { Inbox } from 'lucide-react';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionVariant?: 'primary' | 'secondary';
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  actionVariant = 'secondary',
  className = ''
}) => (
  <div
    className={`flex flex-col items-center justify-center text-center px-6 py-12 ${className}`}
  >
    <div className="w-11 h-11 rounded-[var(--radius-control)] bg-surface-muted border border-line text-ink-muted flex items-center justify-center mb-3">
      {icon || <Inbox className="w-5 h-5" />}
    </div>
    <h3 className="text-sm font-bold text-ink">{title}</h3>
    {description && (
      <p className="text-xs text-ink-muted mt-1 max-w-sm leading-relaxed">{description}</p>
    )}
    {actionLabel && onAction && (
      <Button
        variant={actionVariant}
        size="sm"
        onClick={onAction}
        className="mt-4"
      >
        {actionLabel}
      </Button>
    )}
  </div>
);
