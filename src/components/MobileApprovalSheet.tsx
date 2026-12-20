import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { formatIDR } from '../utils/expenseLogic';

interface MobileApprovalSheetProps {
  mode: 'approve' | 'reject' | null;
  formNumber: string;
  title: string;
  requester: string;
  division: string;
  layer: number;
  role: string;
  totalNet: number;
  isWaitingTotalNominal?: boolean;
  defaultNote?: string;
  onClose: () => void;
  onConfirm: (decision: 'Approved' | 'Rejected', note: string) => void;
}

export const MobileApprovalSheet: React.FC<MobileApprovalSheetProps> = ({
  mode,
  formNumber,
  title,
  requester,
  division,
  layer,
  role,
  totalNet,
  isWaitingTotalNominal = false,
  defaultNote = '',
  onClose,
  onConfirm
}) => {
  const [note, setNote] = useState(defaultNote);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (mode) {
      setNote(defaultNote);
      setTouched(false);
    }
  }, [mode, defaultNote]);

  const isReject = mode === 'reject';
  const trimmedNote = note.trim();
  const rejectMissingReason = isReject && trimmedNote.length === 0;
  const nominalText = isWaitingTotalNominal ? 'Menunggu nominal' : formatIDR(totalNet);

  const handleSubmit = () => {
    if (!mode) return;
    if (rejectMissingReason) {
      setTouched(true);
      return;
    }
    onConfirm(isReject ? 'Rejected' : 'Approved', trimmedNote);
    onClose();
  };

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label={isReject ? `Tolak Pengajuan ${formNumber}` : `Setujui Pengajuan ${formNumber}`}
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
                <h3 className="text-base font-bold text-ink leading-tight">
                  {isReject
                    ? `Tolak Pengajuan Layer ${layer}`
                    : `Konfirmasi Setujui Layer ${layer}`}
                </h3>
                <p className="text-xs text-ink-muted mt-0.5 truncate">{role}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Konfirmasi"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-4 space-y-4">
              <div className="rounded-[var(--radius-control)] border border-line bg-surface-muted p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3 text-xs">
                  <span className="text-ink-muted shrink-0">No. Form</span>
                  <span className="font-mono font-semibold text-ink text-right break-all">
                    {formNumber}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3 text-xs">
                  <span className="text-ink-muted shrink-0">
                    {isReject ? 'Keperluan' : 'Pemohon'}
                  </span>
                  <span className="font-semibold text-ink text-right">
                    {isReject ? title : `${requester} (${division})`}
                  </span>
                </div>
                <div className="pt-2.5 border-t border-line flex items-baseline justify-between gap-3">
                  <span className="text-xs font-semibold text-ink-muted shrink-0">Nominal</span>
                  <span
                    className={`text-lg font-extrabold tabular-nums text-right whitespace-nowrap ${
                      isReject ? 'text-danger-text' : 'text-ink'
                    }`}
                  >
                    {nominalText}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="mobile-approval-note"
                  className="block text-xs font-semibold text-ink mb-1.5"
                >
                  {isReject ? (
                    <span>
                      Alasan Penolakan <span className="text-danger-text">*</span>
                    </span>
                  ) : (
                    'Catatan Persetujuan (Opsional)'
                  )}
                </label>
                <textarea
                  id="mobile-approval-note"
                  rows={3}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    if (!touched) setTouched(true);
                  }}
                  placeholder={
                    isReject
                      ? 'Wajib jelaskan alasan penolakan dokumen...'
                      : 'Tambahkan catatan approval bila perlu...'
                  }
                  className={`w-full min-h-[96px] p-3 rounded-[var(--radius-control)] border bg-surface text-base text-ink placeholder:text-ink-muted/75 outline-none transition-colors ${
                    touched && rejectMissingReason
                      ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                      : 'border-line focus:border-info focus:ring-2 focus:ring-info/20'
                  }`}
                />
                {touched && rejectMissingReason && (
                  <p className="mt-1.5 text-xs font-medium text-danger-text">
                    Alasan penolakan wajib diisi sebelum menolak pengajuan.
                  </p>
                )}
              </div>
            </div>

            <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-line bg-surface-muted flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-[var(--radius-control)] bg-surface border border-line text-ink text-sm font-semibold hover:bg-surface-hover cursor-pointer transition-colors shrink-0"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={rejectMissingReason}
                onClick={handleSubmit}
                className={`min-h-[44px] flex-1 px-4 rounded-[var(--radius-control)] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isReject
                    ? 'bg-danger hover:opacity-90'
                    : 'bg-success hover:opacity-90'
                }`}
              >
                {isReject ? (
                  <>
                    <X className="w-4 h-4 shrink-0" />
                    <span>Ya, Tolak</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Ya, Setujui</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
