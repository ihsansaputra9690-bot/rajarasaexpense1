import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastProps {
  message: string;
  type: ToastVariant;
  onDismiss?: () => void;
  className?: string;
}

const TOAST_META: Record<
  ToastVariant,
  { label: string; icon: React.ReactNode; border: string; accent: string }
> = {
  success: {
    label: 'Berhasil',
    icon: <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />,
    border: 'border-success-border',
    accent: 'text-success-text'
  },
  error: {
    label: 'Gagal',
    icon: <ShieldAlert className="w-4 h-4 text-danger-text shrink-0" />,
    border: 'border-danger-border',
    accent: 'text-danger-text'
  },
  warning: {
    label: 'Perhatian',
    icon: <AlertTriangle className="w-4 h-4 text-warning-text shrink-0" />,
    border: 'border-warning-border',
    accent: 'text-warning-text'
  },
  info: {
    label: 'Informasi',
    icon: <Info className="w-4 h-4 text-info-text shrink-0" />,
    border: 'border-info-border',
    accent: 'text-info-text'
  }
};

export const Toast: React.FC<ToastProps> = ({ message, type, onDismiss, className = '' }) => {
  const meta = TOAST_META[type];
  return (
    <div
      role="status"
      className={`w-full rounded-[var(--radius-card)] bg-surface border ${meta.border} shadow-md px-4 py-3 flex items-start gap-3 ${className}`}
    >
      <span className="mt-0.5">{meta.icon}</span>
      <div className="min-w-0 flex-1">
        <div className={`text-xs font-semibold leading-none mb-1 ${meta.accent}`}>
          {meta.label}
        </div>
        <div className="text-xs sm:text-sm font-medium text-ink leading-snug break-words">
          {message}
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pemberitahuan"
          className="p-1 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
