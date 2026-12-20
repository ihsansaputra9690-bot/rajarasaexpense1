import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

export type ConfirmDialogVariant = 'danger' | 'warning' | 'success' | 'info';

export interface ConfirmSummaryItem {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface InteractiveConfirmState {
  open: boolean;
  variant?: ConfirmDialogVariant;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  summaryItems?: ConfirmSummaryItem[];
  warnings?: string[];
  requireNote?: boolean;
  noteLabel?: string;
  notePlaceholder?: string;
  defaultNote?: string;
  requireAcknowledge?: boolean;
  acknowledgeText?: string;
  onConfirm: (note: string) => void;
  onCancelAction?: () => void;
}

interface InteractiveConfirmModalProps {
  state: InteractiveConfirmState;
  onCancel: () => void;
}

const VARIANT_CONFIG: Record<
  ConfirmDialogVariant,
  {
    icon: React.ReactNode;
    iconBg: string;
    btnClass: string;
    borderAccent: string;
  }
> = {
  danger: {
    icon: <ShieldAlert className="w-6 h-6 text-danger-text" />,
    iconBg: 'bg-danger-bg border border-danger-border',
    btnClass: 'bg-danger hover:bg-brand-hover text-white shadow-sm',
    borderAccent: 'border-danger-border'
  },
  warning: {
    icon: <AlertTriangle className="w-6 h-6 text-warning-text" />,
    iconBg: 'bg-warning-bg border border-warning-border',
    btnClass: 'bg-warning hover:opacity-90 text-white shadow-sm',
    borderAccent: 'border-warning-border'
  },
  success: {
    icon: <CheckCircle2 className="w-6 h-6 text-success-text" />,
    iconBg: 'bg-success-bg border border-success-border',
    btnClass: 'bg-success hover:opacity-90 text-white shadow-sm',
    borderAccent: 'border-success-border'
  },
  info: {
    icon: <Info className="w-6 h-6 text-info-text" />,
    iconBg: 'bg-info-bg border border-info-border',
    btnClass: 'bg-brand hover:bg-brand-hover text-white shadow-sm',
    borderAccent: 'border-line'
  }
};

export const InteractiveConfirmModal: React.FC<InteractiveConfirmModalProps> = ({ state, onCancel }) => {
  const [note, setNote] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (state.open) {
      setNote(state.defaultNote || '');
      setAcknowledged(false);
      setValidationError('');
    }
  }, [state.open, state.defaultNote]);

  useEffect(() => {
    if (!state.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.open, onCancel]);

  const variant = state.variant || 'danger';
  const cfg = VARIANT_CONFIG[variant];

  const handleConfirmClick = () => {
    if (state.requireNote && !note.trim()) {
      setValidationError('Harap isi alasan / catatan terlebih dahulu sebelum melanjutkan.');
      return;
    }
    if (state.requireAcknowledge && !acknowledged) {
      setValidationError('Harap centang kotak persetujuan konfirmasi di atas.');
      return;
    }
    setValidationError('');
    state.onConfirm(note.trim());
  };

  return (
    <AnimatePresence>
      {state.open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={state.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
          className="fixed inset-0 z-[100] bg-slate-950/70 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className={`bg-surface rounded-[var(--radius-modal)] shadow-lg border ${cfg.borderAccent} w-full max-w-md overflow-hidden`}
          >
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <motion.div
                    initial={{ scale: 0.6, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 22 }}
                    className={`w-11 h-11 rounded-[var(--radius-control)] flex items-center justify-center shrink-0 ${cfg.iconBg}`}
                  >
                    {cfg.icon}
                  </motion.div>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-ink leading-snug">
                      {state.title}
                    </h3>
                    <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                      {state.description}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Tutup Pop-up"
                  className="p-1.5 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {state.summaryItems && state.summaryItems.length > 0 && (
                <div className="rounded-[var(--radius-control)] bg-surface-muted border border-line p-3.5 space-y-2 text-xs">
                  {state.summaryItems.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3">
                      <span className="text-ink-muted">{item.label}</span>
                      <span
                        className={`text-right tabular-nums ${
                          item.highlight
                            ? 'font-bold text-ink'
                            : 'font-semibold text-ink'
                        }`}
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {state.warnings && state.warnings.length > 0 && (
                <div className="rounded-[var(--radius-control)] bg-warning-bg border border-warning-border p-3.5 space-y-1.5">
                  <div className="text-xs font-bold text-warning-text flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Peringatan Sistem</span>
                  </div>
                  <ul className="space-y-1 text-xs text-warning-text list-disc pl-4">
                    {state.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {state.noteLabel !== undefined && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-ink">
                    {state.noteLabel} {state.requireNote && <span className="text-danger-text">*</span>}
                  </label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      if (validationError) setValidationError('');
                    }}
                    placeholder={state.notePlaceholder || 'Tuliskan catatan atau alasan...'}
                    className="w-full px-3.5 py-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink placeholder:text-ink-muted/70 outline-none focus:border-brand"
                  />
                </div>
              )}

              {state.requireAcknowledge && (
                <label className="flex items-start gap-2.5 p-3 rounded-[var(--radius-control)] bg-danger-bg border border-danger-border cursor-pointer text-xs text-danger-text font-medium">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => {
                      setAcknowledged(e.target.checked);
                      if (validationError) setValidationError('');
                    }}
                    className="mt-0.5 w-4 h-4 rounded accent-brand cursor-pointer shrink-0"
                  />
                  <span>{state.acknowledgeText || 'Saya memahami dan menyetujui tindakan ini.'}</span>
                </label>
              )}

              {validationError && (
                <motion.div
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: [0, -4, 4, -2, 2, 0] }}
                  transition={{ duration: 0.25 }}
                  className="text-xs font-semibold text-danger-text"
                >
                  {validationError}
                </motion.div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer transition-colors"
                >
                  {state.cancelLabel || 'Batal'}
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={handleConfirmClick}
                  className={`px-4 py-2 rounded-[var(--radius-control)] text-xs font-semibold cursor-pointer transition-colors ${cfg.btnClass}`}
                >
                  {state.confirmLabel}
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
