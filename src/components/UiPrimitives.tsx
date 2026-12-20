import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';

export interface RpInputProps {
  value: number;
  onChange: (nextVal: number) => void;
  disabled?: boolean;
  dirty?: boolean;
  error?: boolean;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  autoFocus?: boolean;
  mobileComfort?: boolean;
}

export const RpInput: React.FC<RpInputProps> = ({
  value,
  onChange,
  disabled = false,
  dirty = false,
  error = false,
  placeholder = '0',
  className = '',
  inputClassName = '',
  ariaLabel,
  onKeyDown,
  onBlur,
  autoFocus = false,
  mobileComfort = false
}) => {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState(() => String(Math.max(0, Math.round(Number(value) || 0))));

  useEffect(() => {
    if (!focused) {
      setRawText(String(Math.max(0, Math.round(Number(value) || 0))));
    }
  }, [value, focused]);

  const displayVal = focused
    ? rawText
    : Number.isFinite(Number(value))
      ? Math.max(0, Math.round(Number(value))).toLocaleString('id-ID')
      : '0';

  const borderStyle = error
    ? 'border-danger-border ring-2 ring-danger-bg bg-danger-bg/40'
    : dirty
      ? 'border-warning-border ring-2 ring-warning-bg bg-warning-bg/40'
      : 'border-line bg-surface focus-within:border-info focus-within:ring-2 focus-within:ring-info-bg';

  return (
    <div
      className={`inline-flex items-stretch ${mobileComfort ? 'min-h-[44px] sm:min-h-0 h-10' : 'h-10'} rounded-[var(--radius-control)] border overflow-hidden transition-all ${borderStyle} ${
        disabled ? 'opacity-60 cursor-not-allowed bg-surface-muted' : ''
      } ${className}`}
    >
      <span className={`inline-flex items-center px-3 ${mobileComfort ? 'text-sm sm:text-xs' : 'text-xs'} font-medium text-ink-muted bg-surface-muted border-r border-line select-none`}>
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        disabled={disabled}
        autoFocus={autoFocus}
        value={displayVal}
        placeholder={placeholder}
        onFocus={(e) => {
          setFocused(true);
          const clean = String(Math.max(0, Math.round(Number(value) || 0)));
          setRawText(clean === '0' ? '' : clean);
          window.requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '');
          setRawText(digits);
          const parsed = digits === '' ? 0 : Math.min(999999999999, Math.max(0, parseInt(digits, 10) || 0));
          onChange(parsed);
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        onKeyDown={onKeyDown}
        className={`w-full min-w-0 px-3 ${mobileComfort ? 'text-base sm:text-sm' : 'text-sm'} font-semibold text-ink bg-transparent outline-none tabular-nums ${inputClassName}`}
      />
    </div>
  );
};

export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
}> = ({ checked, onChange, disabled = false, ariaLabel, id }) => {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-info ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      } ${checked ? 'bg-info' : 'bg-line-strong'}`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
};

export interface ChainChipItem {
  label: string;
  subLabel?: string;
  variant?: 'default' | 'gm' | 'warning';
}

export const ApprovalChainChips: React.FC<{
  items: ChainChipItem[];
  compact?: boolean;
}> = ({ items, compact = false }) => {
  if (!items.length) {
    return <span className="text-xs text-ink-muted">Belum ada rute layer aktif</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((item, idx) => {
        const toneCls =
          item.variant === 'gm'
            ? 'bg-info-bg border-info-border text-info-text'
            : item.variant === 'warning'
              ? 'bg-warning-bg border-warning-border text-warning-text'
              : 'bg-surface border-line text-ink';
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && (
              <span className="text-xs text-ink-muted select-none" aria-hidden="true">
                →
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border text-xs ${
                compact ? 'px-2.5 py-0.5' : 'px-3 py-1'
              } font-semibold ${toneCls}`}
            >
              <span>{item.label}</span>
              {item.subLabel && (
                <span className="font-normal opacity-80">· {item.subLabel}</span>
              )}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const SettingsSaveBar: React.FC<{
  dirtyCount?: number;
  isDirty?: boolean;
  cleanLabel?: string;
  dirtyLabel?: string;
  saveLabel?: string;
  cancelLabel?: string;
  disabled?: boolean;
  onCancel?: () => void;
  onSave: () => void;
}> = ({
  dirtyCount,
  isDirty = false,
  cleanLabel = 'Belum ada perubahan',
  dirtyLabel,
  saveLabel = 'Simpan perubahan',
  cancelLabel = 'Batal',
  disabled = false,
  onCancel,
  onSave
}) => {
  const dirty = isDirty || (typeof dirtyCount === 'number' && dirtyCount > 0);
  const resolvedDirtyText =
    dirtyLabel ||
    (typeof dirtyCount === 'number' && dirtyCount > 0
      ? `${dirtyCount} perubahan belum disimpan`
      : 'Ada perubahan belum disimpan');

  return (
    <div className="pt-4 mt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
      <div>
        {dirty ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-bg border border-warning-border text-xs font-semibold text-warning-text">
            <span className="w-1.5 h-1.5 rounded-full bg-warning" />
            {resolvedDirtyText}
          </span>
        ) : (
          <span className="text-xs font-medium text-ink-muted">{cleanLabel}</span>
        )}
      </div>
      <div className="flex items-center gap-2.5">
        {onCancel && (
          <button
            type="button"
            disabled={!dirty}
            onClick={onCancel}
            className={`px-4 py-2 rounded-[var(--radius-control)] border border-line text-xs sm:text-sm font-semibold transition-colors ${
              dirty
                ? 'bg-surface text-ink hover:bg-surface-hover cursor-pointer'
                : 'bg-surface text-ink-muted opacity-50 cursor-not-allowed'
            }`}
          >
            {cancelLabel}
          </button>
        )}
        <button
          type="button"
          disabled={!dirty || disabled}
          onClick={onSave}
          className={`px-4 py-2 rounded-[var(--radius-control)] text-xs sm:text-sm font-semibold transition-colors ${
            dirty && !disabled
              ? 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
              : 'bg-surface-hover text-ink-muted opacity-60 cursor-not-allowed'
          }`}
        >
          {saveLabel}
        </button>
      </div>
    </div>
  );
};

export const InlineDiscardDialog: React.FC<{
  open: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  title = 'Ada perubahan yang belum disimpan',
  description = 'Perubahan yang belum disimpan akan hilang jika Anda meninggalkan tampilan ini. Lanjutkan keluar tanpa menyimpan?',
  confirmLabel = 'Keluar tanpa menyimpan',
  cancelLabel = 'Tetap di sini',
  onCancel,
  onConfirm
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
          className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.16 }}
            className="w-full max-w-md bg-surface rounded-[var(--radius-modal)] border border-line shadow-lg p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-[var(--radius-control)] bg-warning-bg text-warning-text flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-ink">{title}</h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">{description}</p>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-hover cursor-pointer"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="px-4 py-2 rounded-[var(--radius-control)] bg-danger hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
