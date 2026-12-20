import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

export interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  durationMs?: number;
}

interface ToastNotificationsProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

const TOAST_STYLES: Record<
  ToastItem['type'],
  {
    label: string;
    icon: React.ReactNode;
    iconWrap: string;
    cardBorder: string;
    labelColor: string;
    progressBar: string;
  }
> = {
  success: {
    label: 'Berhasil',
    icon: <CheckCircle2 className="w-4 h-4 text-success-text" />,
    iconWrap: 'bg-success-bg border-success-border',
    cardBorder: 'border-success-border',
    labelColor: 'text-success-text',
    progressBar: 'bg-success'
  },
  error: {
    label: 'Gagal',
    icon: <ShieldAlert className="w-4 h-4 text-danger-text" />,
    iconWrap: 'bg-danger-bg border-danger-border',
    cardBorder: 'border-danger-border',
    labelColor: 'text-danger-text',
    progressBar: 'bg-danger'
  },
  warning: {
    label: 'Perhatian',
    icon: <AlertTriangle className="w-4 h-4 text-warning-text" />,
    iconWrap: 'bg-warning-bg border-warning-border',
    cardBorder: 'border-warning-border',
    labelColor: 'text-warning-text',
    progressBar: 'bg-warning'
  },
  info: {
    label: 'Informasi',
    icon: <Info className="w-4 h-4 text-info-text" />,
    iconWrap: 'bg-info-bg border-info-border',
    cardBorder: 'border-line',
    labelColor: 'text-info-text',
    progressBar: 'bg-info'
  }
};

export const ToastNotifications: React.FC<ToastNotificationsProps> = ({ toasts, onDismiss }) => {
  const visibleToasts = toasts.slice(-1);

  return (
    <div
      aria-live="polite"
      aria-label="Pemberitahuan Sistem"
      className="fixed top-[calc(4rem+env(safe-area-inset-top,0px)+0.5rem)] inset-x-4 w-auto sm:top-4 sm:bottom-auto sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md z-[120] flex flex-col items-center pointer-events-none"
    >
      <AnimatePresence mode="wait" initial={false}>
        {visibleToasts.map((t) => {
          const cfg = TOAST_STYLES[t.type];
          const isError = t.type === 'error';
          const defaultDuration = isError ? 6000 : t.type === 'warning' ? 4000 : 3500;
          const durationSec = (t.durationMs || defaultDuration) / 1000;
          return (
            <motion.div
              key={t.id}
              role="status"
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.12, ease: 'easeOut' } }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto relative w-full rounded-[var(--radius-card)] bg-surface/95 backdrop-blur-sm border ${cfg.cardBorder} shadow-lg overflow-hidden`}
            >
              <div className="px-3 py-2 sm:px-3.5 sm:py-3 flex items-center gap-2.5 sm:gap-3">
                <div
                  className={`w-7 h-7 sm:w-9 sm:h-9 rounded-[var(--radius-control)] border flex items-center justify-center shrink-0 ${cfg.iconWrap}`}
                >
                  {cfg.icon}
                </div>

                <div className="min-w-0 flex-1">
                  <div className={`text-[11px] sm:text-xs font-semibold leading-none mb-0.5 sm:mb-1 ${cfg.labelColor}`}>
                    {cfg.label}
                  </div>
                  <div className="text-xs sm:text-[13px] font-medium text-ink leading-snug break-words">
                    {t.message}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(t.id)}
                  aria-label="Tutup pemberitahuan"
                  className={`rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                    isError ? 'min-w-[44px] min-h-[44px] -mr-1.5 -my-1' : 'p-1.5'
                  }`}
                >
                  <X className={isError ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                </button>
              </div>

              <div className="h-[2px] sm:h-[2.5px] w-full bg-surface-hover">
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: durationSec, ease: 'linear' }}
                  className={`h-full w-full origin-left ${cfg.progressBar}`}
                />
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
