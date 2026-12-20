import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

/**
 * Detects whether a mobile software keyboard is likely open so sticky bars
 * never cover focused form inputs.
 */
export function useIsMobileKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isMobileWidth = () => window.innerWidth < 640;
    const isTextInput = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === 'textarea' || tag === 'select') return true;
      if (tag === 'input') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type);
      }
      return (el as HTMLElement).isContentEditable;
    };

    let baseHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;

    const evaluate = () => {
      if (!isMobileWidth()) {
        setKeyboardOpen(false);
        return;
      }
      const vv = window.visualViewport;
      const activeIsInput = isTextInput(document.activeElement);
      if (vv) {
        if (vv.height > baseHeight) {
          baseHeight = vv.height;
        }
        const shrunk = vv.height < baseHeight * 0.78;
        setKeyboardOpen(shrunk || (activeIsInput && window.matchMedia('(pointer: coarse)').matches));
      } else {
        setKeyboardOpen(activeIsInput && window.matchMedia('(pointer: coarse)').matches);
      }
    };

    const onFocusOut = () => {
      window.setTimeout(evaluate, 120);
    };

    window.addEventListener('focusin', evaluate);
    window.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', evaluate);
    window.visualViewport?.addEventListener('resize', evaluate);

    return () => {
      window.removeEventListener('focusin', evaluate);
      window.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('resize', evaluate);
      window.visualViewport?.removeEventListener('resize', evaluate);
    };
  }, []);

  return keyboardOpen;
}

export interface ScrollableTabOption<T extends string> {
  id: T;
  label: string;
  badge?: number | string;
}

export function ScrollableTabs<T extends string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  className = ''
}: {
  tabs: ScrollableTabOption<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const activeEl = btnRefs.current[activeId];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    }
  }, [activeId]);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-line pb-px ${className}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative shrink-0 min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              active
                ? 'border-brand text-brand-text'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-xs font-bold tabular-nums leading-none ${
                  active ? 'bg-brand-soft text-brand-text' : 'bg-surface-hover text-ink-muted'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = ''
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-grid p-1 rounded-[var(--radius-control)] border border-line bg-surface-hover ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`min-h-[44px] sm:min-h-0 sm:py-1 px-3 rounded-[calc(var(--radius-control)-2px)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? 'bg-surface text-ink shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const DataCard: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
}> = ({ children, onClick, className = '', ariaLabel }) => {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={`w-full text-left bg-surface rounded-[var(--radius-card)] border border-line p-4 hover:border-line-strong active:scale-[0.99] transition-all cursor-pointer ${className}`}
      >
        {children}
      </button>
    );
  }
  return (
    <div className={`bg-surface rounded-[var(--radius-card)] border border-line p-4 ${className}`}>
      {children}
    </div>
  );
};

export const StickySaveBar: React.FC<{
  visible?: boolean;
  isDirty: boolean;
  dirtyLabel?: string;
  cleanLabel?: string;
  saveLabel?: string;
  cancelLabel?: string;
  disabled?: boolean;
  formId?: string;
  onCancel?: () => void;
  onSave?: () => void;
}> = ({
  visible = true,
  isDirty,
  dirtyLabel = 'Ada perubahan belum disimpan',
  cleanLabel = 'Belum ada perubahan',
  saveLabel = 'Simpan',
  cancelLabel = 'Batal',
  disabled = false,
  formId,
  onCancel,
  onSave
}) => {
  const keyboardOpen = useIsMobileKeyboardOpen();

  if (!visible) return null;

  // When mobile software keyboard is open, keep the bar in normal flow
  // (non-fixed) so it never floats over the focused input field.
  const positionCls = keyboardOpen
    ? 'sm:hidden mt-3 rounded-[var(--radius-card)] border border-line bg-surface p-3 shadow-sm'
    : 'sm:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-line px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(15,23,42,0.08)]';

  return (
    <div className={positionCls}>
      <div className="flex flex-col gap-2">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isDirty ? 'bg-warning' : 'bg-line-strong'
            }`}
            aria-hidden="true"
          />
          <span className={isDirty ? 'text-warning-text' : 'text-ink-muted'}>
            {isDirty ? dirtyLabel : cleanLabel}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          {onCancel && (
            <button
              type="button"
              disabled={!isDirty}
              onClick={onCancel}
              className="min-h-[44px] px-4 rounded-[var(--radius-control)] border border-line bg-surface text-sm font-semibold text-ink hover:bg-surface-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type={formId ? 'submit' : 'button'}
            form={formId}
            disabled={!isDirty || disabled}
            onClick={formId ? undefined : onSave}
            className={`min-h-[44px] flex-1 px-4 rounded-[var(--radius-control)] text-sm font-bold transition-colors ${
              isDirty && !disabled
                ? 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
                : 'bg-surface-hover text-ink-muted opacity-60 cursor-not-allowed'
            }`}
          >
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const MobileBottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
}> = ({ open, onClose, title, subtitle, footer, children, ariaLabel }) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel || title}
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[88dvh] rounded-t-[var(--radius-modal)] bg-surface border-t border-line flex flex-col overflow-hidden"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-line-strong" />
            </div>

            <div className="px-4 py-2.5 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink leading-tight">{title}</h3>
                {subtitle && (
                  <p className="text-xs text-ink-muted tabular-nums mt-0.5">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Tutup ${title}`}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-4 space-y-4">
              {children}
            </div>

            {footer && (
              <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-line bg-surface-muted flex items-center gap-2.5 shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
