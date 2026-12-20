import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArrowLeft,
  Camera,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  Info,
  Loader2,
  MoreVertical,
  PauseCircle,
  Pencil,
  PlayCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { Expense, FinanceSlaSettings, LpjStatus, UploadedFileEntry, UserAccount } from '../types/expense';
import type { InteractiveConfirmState } from './InteractiveConfirmModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { MobileApprovalSheet } from './MobileApprovalSheet';
import {
  buildWhatsAppReminderUrl,
  calculateExpenseTotals,
  calculateLpjSettlement,
  canUserApproveLayer,
  canUserDisburse,
  canUserEditExpense,
  canUserSubmitLpjForExpense,
  canUseSimpleDisbursement,
  evaluateFinanceSla,
  formatDateID,
  formatDisbursementDestination,
  formatIDR,
  getDisbursedNetAmount,
  getEffectiveLpjStatus,
  getExpenseItemNumbers,
  getLocalTodayDateStr,
  getLpjBaseAmount,
  getPerdinExemptAllowanceTotal,
  hasLpjRefundProof,
  isFixedSupplierUnit,
  isItemExemptFromLpj,
  isMultiBatchUnit,
  isOriginalRequester,
  isProcurementGoodsUnit,
  isStaffAccountingUser,
  isUnitLpjRequired,
  needsLpjRefundSubmission,
  normalizeFinanceSlaSettings,
  requiresLpjSubmission,
  type PartialDisbursementOptions
} from '../utils/expenseLogic';
import {
  collectPreviewDocuments,
  exportExpensesPackageZip,
  processMultipleUploadedFiles,
  processUploadedFile,
  type PreviewDocumentItem
} from '../utils/mediaUtils';

interface DetailExpenseModalProps {
  expense: Expense | null;
  activeUser: UserAccount;
  allUsers: UserAccount[];
  onClose: () => void;
  onExportPDF: (id: string) => void;
  onDuplicateExpense?: (exp: Expense) => void;
  onEditExpense?: (exp: Expense) => void;
  onProcessApproval: (expId: string, decision: 'Approved' | 'Rejected', note: string) => void;
  onFullDisbursement: (
    expId: string,
    date: string,
    ref: string,
    proof?: { fileName: string; dataUrl: string; pages: string[] },
    realizedItemAmounts?: Record<number, number>
  ) => void;
  onPartialDisbursement: (
    expId: string,
    picks: { idx: number; realized: number }[],
    vendorAcc: string,
    ref: string,
    proof?: { fileName: string; dataUrl: string; pages: string[] },
    options?: PartialDisbursementOptions
  ) => void;
  onHoldFinance?: (expId: string, reason: string) => void;
  onReleaseHoldFinance?: (expId: string) => void;
  onSubmitHoldFollowUp?: (
    expId: string,
    note: string,
    fileData?: { fileName: string; dataUrl: string; pages: string[] }
  ) => void;
  onSubmitLpj: (
    expId: string,
    note: string,
    fileData?: { fileName: string; dataUrl: string; pages: string[]; files?: UploadedFileEntry[] },
    realizedAmount?: number,
    refundData?: {
      refundAmount: number;
      proofFile?: { fileName: string; dataUrl: string; pages: string[] };
      refundRef?: string;
    },
    procurementBatch?: {
      mode: 'Parsial' | 'Bundle';
      batchLabel: string;
      itemIndices: number[];
    }
  ) => void;
  onVerifyLpj: (expId: string, status: LpjStatus, note: string, verifiedRealizedAmount?: number) => void;
  onSubmitLpjRefund?: (
    expId: string,
    proofFile: { fileName: string; dataUrl: string; pages: string[] },
    refundRef: string,
    note: string
  ) => void;
  onProcurementRejectReturn?: (
    expId: string,
    itemIndex: number,
    qtyRejected: number,
    reason: string,
    resolution: 'Beli Ulang' | 'Retur Vendor'
  ) => void;
  onVerifyProcurementLpjBatch?: (
    expId: string,
    batchId: string,
    status: LpjStatus,
    note: string,
    verifiedRealizedAmount?: number
  ) => void;
  onCancelExpense: (expId: string) => void;
  onOpenDetail?: (expId: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onRequestConfirm?: (opts: Omit<InteractiveConfirmState, 'open'>) => void;
  financeSlaSettings?: Partial<FinanceSlaSettings>;
}

interface DropzoneFieldProps {
  id: string;
  label: string;
  file: File | null;
  existingFileName?: string;
  accept?: string;
  hint?: string;
  onSelectFile: (file: File | null) => void;
}

const SingleFileDropzone: React.FC<DropzoneFieldProps> = ({
  id,
  label,
  file,
  existingFileName,
  accept = '.pdf,image/*',
  hint = 'Seret & lepas PDF/gambar di sini, atau klik untuk pilih',
  onSelectFile
}) => {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) onSelectFile(dropped);
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-ink">
        {label}
      </label>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
        }}
        onDrop={handleDrop}
        className={`rounded-[var(--radius-control)] border border-dashed px-3.5 py-3 transition-colors cursor-pointer ${
          dragging
            ? 'border-info bg-info-bg'
            : file
              ? 'border-info-border bg-info-bg/70'
              : 'border-line-strong bg-surface-muted hover:border-info hover:bg-info-bg/50'
        }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          onChange={(e) => {
            onSelectFile(e.target.files?.[0] || null);
            e.target.value = '';
          }}
          className="hidden"
        />
        {file ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-info-text shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-ink truncate">{file.name}</div>
                <div className="text-xs text-ink-muted tabular-nums">
                  {Math.max(1, Math.round(file.size / 1024))} KB · Klik atau seret file baru untuk mengganti
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectFile(null);
              }}
              aria-label="Hapus file"
              className="p-1 rounded-lg text-ink-muted hover:text-danger-text hover:bg-danger-bg shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-xs text-ink-muted">
            <div className="w-8 h-8 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-info-text" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-ink truncate">{hint}</div>
              {existingFileName && (
                <div className="text-xs text-success-text truncate mt-0.5">
                  Tersimpan saat ini: {existingFileName}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

function getDetailStatusPillClasses(status: Expense['status']): string {
  switch (status) {
    case 'Dicairkan':
      return 'bg-success-bg text-success-text border-success-border';
    case 'Ditolak':
    case 'Dibatalkan':
      return 'bg-danger-bg text-danger-text border-danger-border';
    case 'Hold Finance':
      return 'bg-warning-bg text-warning-text border-warning-border';
    case 'Menunggu Approval':
    case 'Siap Dicairkan':
    case 'Dicairkan Parsial':
    default:
      return 'bg-info-bg text-info-text border-info-border';
  }
}

function getCompactSlaSummary(
  expense: Expense,
  slaEval: ReturnType<typeof evaluateFinanceSla>
): { text: string; tone: 'blue' | 'green' | 'red' | 'amber' | 'slate' } {
  const targetStr = slaEval.deadlineDate ? formatDateID(slaEval.deadlineDate) : '-';
  switch (slaEval.status) {
    case 'on_track':
      return { text: `Sisa ${slaEval.remainingWorkdays} hari kerja, target ${targetStr}`, tone: 'blue' };
    case 'due_today':
      return { text: `Jatuh tempo hari ini, target ${targetStr}`, tone: 'amber' };
    case 'overdue':
      return { text: `Lewat ${slaEval.overdueWorkdays} hari kerja, target ${targetStr}`, tone: 'red' };
    case 'paused':
      return { text: `Dijeda (Hold), sisa ${slaEval.remainingWorkdays} hari kerja`, tone: 'amber' };
    case 'waiting_approval':
      return { text: `Menunggu approval, target H+${slaEval.targetDays}`, tone: 'slate' };
    case 'completed_ontime':
      return {
        text: `Selesai tepat SLA (${formatDateID(expense.disbursedDate || expense.date)})`,
        tone: 'green'
      };
    case 'completed_late':
      return {
        text: `Selesai (+${slaEval.overdueWorkdays}h lewat target ${targetStr})`,
        tone: 'amber'
      };
    default:
      return { text: '-', tone: 'slate' };
  }
}

export const DetailExpenseModal: React.FC<DetailExpenseModalProps> = ({
  expense,
  activeUser,
  allUsers,
  onClose,
  onExportPDF,
  onDuplicateExpense,
  onEditExpense,
  onProcessApproval,
  onFullDisbursement,
  onPartialDisbursement,
  onHoldFinance,
  onReleaseHoldFinance,
  onSubmitHoldFollowUp,
  onSubmitLpj,
  onVerifyLpj,
  onSubmitLpjRefund,
  onProcurementRejectReturn,
  onVerifyProcurementLpjBatch,
  onCancelExpense,
  onOpenDetail,
  onShowToast,
  onRequestConfirm,
  financeSlaSettings
}) => {
  const [approvalNote, setApprovalNote] = useState('');
  const [fullDate, setFullDate] = useState(getLocalTodayDateStr());
  const [fullProofFile, setFullProofFile] = useState<File | null>(null);

  const [batchChecked, setBatchChecked] = useState<Record<number, boolean>>({});
  const [batchAmounts, setBatchAmounts] = useState<Record<number, number>>({});
  const [batchVendorAcc, setBatchVendorAcc] = useState('');
  const [batchProofFile, setBatchProofFile] = useState<File | null>(null);

  const [simpleProofFile, setSimpleProofFile] = useState<File | null>(null);
  const [simpleProofPreviewUrl, setSimpleProofPreviewUrl] = useState<string | null>(null);
  const [simpleProofProcessed, setSimpleProofProcessed] = useState<{
    fileName: string;
    dataUrl: string;
    pages: string[];
  } | null>(null);
  const [simpleProofProcessing, setSimpleProofProcessing] = useState(false);
  const [simpleProofDragging, setSimpleProofDragging] = useState(false);
  const [simplePreviewOpen, setSimplePreviewOpen] = useState(false);
  const [simpleNote, setSimpleNote] = useState('');
  const simpleFileInputRef = useRef<HTMLInputElement>(null);
  const simpleCameraInputRef = useRef<HTMLInputElement>(null);
  const simpleHoldSectionRef = useRef<HTMLDivElement>(null);
  const simpleSubmittingRef = useRef(false);
  const simpleProofTokenRef = useRef(0);
  const latestExpenseRef = useRef<Expense | null>(expense);
  latestExpenseRef.current = expense;

  const [showHoldForm, setShowHoldForm] = useState(false);
  const [holdReasonInput, setHoldReasonInput] = useState('');
  const [holdFollowUpNote, setHoldFollowUpNote] = useState('');
  const [holdFollowUpFile, setHoldFollowUpFile] = useState<File | null>(null);

  const [returnItemIdx, setReturnItemIdx] = useState<number | null>(null);
  const [returnQty, setReturnQty] = useState<number>(1);
  const [returnReason, setReturnReason] = useState<string>('');
  const [returnResolution, setReturnResolution] = useState<'Beli Ulang' | 'Retur Vendor'>('Beli Ulang');

  const [lpjSelectedFiles, setLpjSelectedFiles] = useState<File[]>([]);
  const [lpjDragging, setLpjDragging] = useState(false);
  const lpjMultiInputRef = useRef<HTMLInputElement>(null);
  const [lpjRefundFile, setLpjRefundFile] = useState<File | null>(null);
  const [lpjRefundRef, setLpjRefundRef] = useState('');
  const [lpjNote, setLpjNote] = useState('');
  const [postRefundFile, setPostRefundFile] = useState<File | null>(null);
  const [postRefundRef, setPostRefundRef] = useState('');
  const [postRefundNote, setPostRefundNote] = useState('');
  const [lpjRealizedInput, setLpjRealizedInput] = useState<string>('');
  const [procLpjMode, setProcLpjMode] = useState<'Parsial' | 'Bundle'>('Bundle');
  const [procBatchLabel, setProcBatchLabel] = useState<string>('');
  const [procItemChecked, setProcItemChecked] = useState<Record<number, boolean>>({});
  const [batchVerifyRealized, setBatchVerifyRealized] = useState<Record<string, string>>({});
  const [batchVerifyNote, setBatchVerifyNote] = useState<Record<string, string>>({});

  const [accountingNote, setAccountingNote] = useState('');
  const [verifiedRealizedInput, setVerifiedRealizedInput] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [slaHover, setSlaHover] = useState(false);
  const [slaPinned, setSlaPinned] = useState(false);
  const slaTooltipOpen = slaHover || slaPinned;

  const [previewModalState, setPreviewModalState] = useState<{ open: boolean; index: number }>({
    open: false,
    index: 0
  });
  const [mobileTab, setMobileTab] = useState<'rincian' | 'lampiran' | 'lpj' | 'riwayat'>('rincian');
  const [mobileMoreMenuOpen, setMobileMoreMenuOpen] = useState(false);
  const [mobileApprovalSheet, setMobileApprovalSheet] = useState<'approve' | 'reject' | null>(null);
  const mobileMoreMenuRef = useRef<HTMLDivElement | null>(null);

  const disbursedNetForHook = expense ? getDisbursedNetAmount(expense) : 0;
  const lpjBaseForHook = expense ? getLpjBaseAmount(expense) : 0;

  useEffect(() => {
    if (!mobileMoreMenuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (mobileMoreMenuRef.current && mobileMoreMenuRef.current.contains(ev.target as Node)) return;
      setMobileMoreMenuOpen(false);
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMobileMoreMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [mobileMoreMenuOpen]);

  useEffect(() => {
    if (!expense) return;
    setPreviewModalState({ open: false, index: 0 });
    setMobileTab('rincian');
    setMobileMoreMenuOpen(false);
    setMobileApprovalSheet(null);
    setCopiedAccount(false);
    setFullProofFile(null);
    setBatchProofFile(null);
    simpleProofTokenRef.current += 1;
    simpleSubmittingRef.current = false;
    setSimpleProofFile(null);
    setSimpleProofProcessed(null);
    setSimpleProofProcessing(false);
    setSimpleProofDragging(false);
    setSimplePreviewOpen(false);
    setSimpleNote('');
    setLpjRealizedInput(String(expense.lpjRealizedAmount ?? lpjBaseForHook));
    setVerifiedRealizedInput(String(expense.lpjVerifiedRealizedAmount ?? expense.lpjRealizedAmount ?? lpjBaseForHook));
    setLpjRefundRef(expense.lpjRefundRef || '');
    setLpjSelectedFiles([]);
    setLpjRefundFile(null);
    setPostRefundFile(null);
    setPostRefundRef(expense.lpjRefundRef || '');
    setPostRefundNote('');
    setShowHoldForm(false);
    setHoldReasonInput('');
    setHoldFollowUpNote('');
    setHoldFollowUpFile(null);
    setReturnItemIdx(null);
    setReturnReason('');
    setProcBatchLabel('');

    const disbursedItems = (expense.items || []).filter((it) => it.disbursed);
    const hasPartialState = expense.status === 'Dicairkan Parsial' || (expense.procurementLpjBatches || []).length > 0;
    setProcLpjMode(hasPartialState ? 'Parsial' : 'Bundle');
    const initChecks: Record<number, boolean> = {};
    (expense.items || []).forEach((it, idx) => {
      if (it.disbursed) initChecks[idx] = true;
    });
    if (disbursedItems.length === 0) {
      (expense.items || []).forEach((_, idx) => {
        initChecks[idx] = true;
      });
    }
    setProcItemChecked(initChecks);
  }, [expense?.id, expense?.lpjRealizedAmount, expense?.lpjVerifiedRealizedAmount, expense?.lpjRefundRef, lpjBaseForHook]);

  useEffect(() => {
    if (!simpleProofFile) {
      setSimpleProofPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(simpleProofFile);
    setSimpleProofPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [simpleProofFile]);

  const noNominalItems = useMemo(() => {
    if (!expense) return [];
    return (expense.items || [])
      .map((it, idx) => ({ it, idx }))
      .filter(({ it }) => Boolean(it.noNominalFinance));
  }, [expense]);

  const liveTotals = useMemo(() => {
    if (!expense) {
      return calculateExpenseTotals({ items: [] });
    }
    return calculateExpenseTotals(expense);
  }, [expense]);

  if (!expense) return null;

  const totals = calculateExpenseTotals(expense);
  const disbursedNet = disbursedNetForHook;
  const isPartial = isMultiBatchUnit(expense.type);
  const isFixedSup = isFixedSupplierUnit(expense.type);
  const isProcGoods = isProcurementGoodsUnit(expense.type);
  const useSimpleDisbursement = canUseSimpleDisbursement(expense);
  const simpleVendorDestination = formatDisbursementDestination(expense);
  const noNominalFinanceCount = noNominalItems.length;
  const pendingLayer = (expense.approvalChain || []).find((l) => l.status === 'Pending');
  const canApproveNow =
    expense.status === 'Menunggu Approval' &&
    Boolean(pendingLayer && canUserApproveLayer(activeUser, expense, pendingLayer.role, pendingLayer, allUsers));
  const canDisburseNow =
    canUserDisburse(activeUser) && (expense.status === 'Siap Dicairkan' || expense.status === 'Dicairkan Parsial');

  const lpjSt = getEffectiveLpjStatus(expense);
  const waitingRefundSubmission = needsLpjRefundSubmission(expense);
  const refundProofAttached = hasLpjRefundProof(expense);
  const requiresLpj = requiresLpjSubmission(expense);
  const hideLpjCompletely = !isUnitLpjRequired(expense.type) && !requiresLpj;
  const effectiveMobileTab = hideLpjCompletely && mobileTab === 'lpj' ? 'rincian' : mobileTab;
  const exemptAllowanceTotal = getPerdinExemptAllowanceTotal(expense);
  const lpjBaseAmount = lpjBaseForHook;
  const showLpjSection = !expense.isReimburse && !hideLpjCompletely && (expense.status === 'Dicairkan' || expense.status === 'Dicairkan Parsial');
  const isLpjSubmitOwner = canUserSubmitLpjForExpense(activeUser, expense);
  const canSubmitLpj =
    requiresLpj &&
    !waitingRefundSubmission &&
    isLpjSubmitOwner &&
    (isProcGoods ? lpjSt !== 'Disetujui Accounting' : lpjSt === 'Belum Dikirim' || lpjSt === 'Perlu Revisi');
  const hasProcBatches = isProcGoods && (expense.procurementLpjBatches || []).length > 0;
  const canVerifyLpj =
    requiresLpj &&
    isStaffAccountingUser(activeUser) && !hasProcBatches && lpjSt === 'Menunggu Verifikasi Accounting';
  const canCancel = expense.status === 'Menunggu Approval' && isOriginalRequester(activeUser, expense);
  const canEdit = canUserEditExpense(activeUser, expense);

  const parsedLpjRealized = Math.max(0, Math.round(Number(lpjRealizedInput) || 0));
  const submitSettlement = calculateLpjSettlement({
    unitType: expense.type,
    disbursedAmount: lpjBaseAmount,
    realizedAmount: parsedLpjRealized
  });
  const submitDeficitPreview = submitSettlement.deficit;
  const submitRefundPreview = submitSettlement.refundAmount;

  const parsedVerifiedRealized = Math.max(0, Math.round(Number(verifiedRealizedInput) || 0));
  const verifiedSettlement = calculateLpjSettlement({
    unitType: expense.type,
    disbursedAmount: lpjBaseAmount,
    realizedAmount: parsedVerifiedRealized
  });
  const verifiedDeficitPreview = verifiedSettlement.deficit;
  const verifiedRefundPreview = verifiedSettlement.refundAmount;
  const verifiedNeedsRefundProof = verifiedRefundPreview > 0 && !refundProofAttached;

  const hasFullDisburseProof = Boolean(fullProofFile || expense.transferProofFile || expense.transferProofDataUrl);
  const canConfirmFullPay =
    (noNominalFinanceCount > 0 || liveTotals.net > 0) && hasFullDisburseProof;

  const partialSelectedPicks = (expense.items || [])
    .map((it, idx) => {
      if (it.disbursed || !batchChecked[idx]) return null;
      if (it.noNominalFinance) return { idx, realized: 0, noNominal: true };
      const num = getExpenseItemNumbers(it);
      const amount = batchAmounts[idx] !== undefined ? batchAmounts[idx] : num.subtotal;
      return { idx, realized: Math.max(0, Math.round(Number(amount) || 0)), noNominal: false };
    })
    .filter((p): p is { idx: number; realized: number; noNominal: boolean } => p !== null);

  const batchPreviewTotal = partialSelectedPicks.reduce((s, p) => s + p.realized, 0);
  const canConfirmPartialPay =
    partialSelectedPicks.length > 0 &&
    partialSelectedPicks.every((p) => p.noNominal || p.realized > 0) &&
    batchVendorAcc.trim().length > 0 &&
    Boolean(batchProofFile);

  const slaEval = evaluateFinanceSla(expense, financeSlaSettings);
  const slaCfg = normalizeFinanceSlaSettings(financeSlaSettings);
  const compactSla = getCompactSlaSummary(expense, slaEval);

  const showTaxAndAdjustments =
    liveTotals.dpp > 0 ||
    liveTotals.ppn > 0 ||
    liveTotals.pph > 0 ||
    liveTotals.additionalFeesTotal > 0 ||
    liveTotals.deductionsTotal > 0;

  const isWaitingTotalNominal = liveTotals.net === 0 && noNominalFinanceCount > 0;

  const accountCopyTarget =
    expense.disburseMethod === 'Transfer'
      ? expense.accountNumber || `${expense.bank || ''} ${expense.accountName || ''}`.trim()
      : `${expense.cashLocation || ''} (${expense.cashReceiver || ''})`.trim();

  const handleCopyAccount = async () => {
    if (!accountCopyTarget) return;
    try {
      await navigator.clipboard?.writeText(accountCopyTarget);
      setCopiedAccount(true);
      onShowToast('Rekening tujuan berhasil disalin.', 'success');
      window.setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      onShowToast(`Rekening tujuan: ${accountCopyTarget}`, 'info');
    }
  };

  const executeFullPay = async () => {
    setBusy(true);
    try {
      const proof = fullProofFile
        ? (() => {
            return processUploadedFile(fullProofFile, 4).then((p) => ({
              fileName: p.fileName,
              dataUrl: p.dataUrl,
              pages: p.pages
            }));
          })()
        : Promise.resolve(undefined);
      onFullDisbursement(expense.id, fullDate, '', await proof);
    } finally {
      setBusy(false);
    }
  };

  const handleFullPay = () => {
    if (busy || !canConfirmFullPay) return;
    if (onRequestConfirm) {
      onRequestConfirm({
        variant: 'warning',
        title: 'Konfirmasi Pencairan Dana Penuh',
        description: 'Pastikan dana sudah ditransfer / diserahkan sesuai metode berikut sebelum mengunci status cair:',
        confirmLabel: 'Ya, Konfirmasi Cair',
        summaryItems: [
          { label: 'No. Form', value: expense.formNumber },
          { label: 'Metode', value: `${expense.disburseMethod}${expense.bank ? ` (${expense.bank})` : ''}` },
          { label: 'Tanggal Cair', value: formatDateID(fullDate) },
          {
            label: 'Bukti Transfer',
            value: fullProofFile ? fullProofFile.name : expense.transferProofFile || 'Terlampir'
          },
          {
            label: 'Nominal Pencairan',
            value: isWaitingTotalNominal ? 'Diproses Finance' : formatIDR(liveTotals.net),
            highlight: true
          }
        ],
        onConfirm: () => {
          void executeFullPay();
        }
      });
      return;
    }
    void executeFullPay();
  };

  const executePartialPay = async (picks: { idx: number; realized: number }[]) => {
    setBusy(true);
    try {
      let proof;
      if (batchProofFile) {
        const p = await processUploadedFile(batchProofFile, 4);
        proof = { fileName: p.fileName, dataUrl: p.dataUrl, pages: p.pages };
      }
      onPartialDisbursement(expense.id, picks, batchVendorAcc.trim(), '', proof);
    } finally {
      setBusy(false);
    }
  };

  const handlePartialPay = () => {
    if (busy || !canConfirmPartialPay) return;
    const picksPayload = partialSelectedPicks.map(({ idx, realized }) => ({ idx, realized }));
    if (onRequestConfirm) {
      onRequestConfirm({
        variant: 'warning',
        title: 'Konfirmasi Pencairan Parsial Batch',
        description: `Anda akan mencatat pencairan untuk ${picksPayload.length} item terpilih ke rekening tujuan berikut:`,
        confirmLabel: 'Ya, Cairkan Batch',
        summaryItems: [
          { label: 'No. Form', value: expense.formNumber },
          { label: 'Rekening Tujuan', value: batchVendorAcc.trim() },
          { label: 'Bukti Transfer', value: batchProofFile ? batchProofFile.name : '-' },
          { label: 'Total Batch Ini', value: formatIDR(batchPreviewTotal), highlight: true }
        ],
        onConfirm: () => {
          void executePartialPay(picksPayload);
        }
      });
      return;
    }
    void executePartialPay(picksPayload);
  };

  const canConfirmSimplePay = useSimpleDisbursement && Boolean(simpleProofFile) && !simpleProofProcessing;
  const isSimpleProofPdf = Boolean(
    simpleProofFile &&
      (simpleProofFile.type === 'application/pdf' || /\.pdf$/i.test(simpleProofFile.name))
  );
  const isSimpleProofImage = Boolean(
    simpleProofFile &&
      (simpleProofFile.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(simpleProofFile.name))
  );

  const handleSelectSimpleProof = (file: File | null) => {
    if (!file) return;
    const validPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const validImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    if (!validPdf && !validImg) {
      onShowToast('Format bukti transfer harus PDF atau gambar (JPG, PNG, WEBP).', 'error');
      return;
    }
    const token = ++simpleProofTokenRef.current;
    setSimpleProofFile(file);
    setSimpleProofProcessed(null);
    setSimpleProofProcessing(true);
    void processUploadedFile(file, 4)
      .then((processed) => {
        if (simpleProofTokenRef.current !== token) return;
        setSimpleProofProcessed({
          fileName: processed.fileName,
          dataUrl: processed.dataUrl,
          pages: processed.pages
        });
      })
      .catch(() => {
        if (simpleProofTokenRef.current !== token) return;
        setSimpleProofProcessed(null);
        onShowToast('Gagal memproses pratinjau file. Coba pilih file lain.', 'error');
      })
      .finally(() => {
        if (simpleProofTokenRef.current === token) setSimpleProofProcessing(false);
      });
  };

  const handleClearSimpleProof = () => {
    simpleProofTokenRef.current += 1;
    setSimpleProofFile(null);
    setSimpleProofProcessed(null);
    setSimpleProofProcessing(false);
    setSimplePreviewOpen(false);
  };

  const executeSimpleDisburse = async () => {
    if (simpleSubmittingRef.current) return;
    const latest = latestExpenseRef.current;
    if (!latest || !canUseSimpleDisbursement(latest)) {
      onShowToast(
        'Status dokumen sudah berubah (mungkin sudah dicairkan petugas lain). Pencairan tidak dicatat ulang.',
        'error'
      );
      return;
    }
    if (!simpleProofFile) {
      onShowToast('Harap unggah bukti transfer terlebih dahulu.', 'error');
      return;
    }
    simpleSubmittingRef.current = true;
    setBusy(true);
    try {
      let proof = simpleProofProcessed;
      if (!proof) {
        const p = await processUploadedFile(simpleProofFile, 4);
        proof = {
          fileName: p.fileName,
          dataUrl: p.dataUrl,
          pages: p.pages
        };
      }
      const picksPayload = (latest.items || [])
        .map((it, idx) => {
          if (it.disbursed) return null;
          if (it.noNominalFinance) return { idx, realized: 0 };
          return { idx, realized: Math.max(0, Math.round(getExpenseItemNumbers(it).subtotal)) };
        })
        .filter((p): p is { idx: number; realized: number } => p !== null);

      onPartialDisbursement(
        latest.id,
        picksPayload,
        formatDisbursementDestination(latest),
        '',
        proof,
        { note: simpleNote.trim(), useSimpleTotalNet: true }
      );
    } catch {
      onShowToast('Gagal memproses bukti transfer. Silakan coba lagi.', 'error');
    } finally {
      simpleSubmittingRef.current = false;
      setBusy(false);
    }
  };

  const handleSimpleDisburse = () => {
    if (busy || simpleSubmittingRef.current || !canConfirmSimplePay) return;
    const latest = latestExpenseRef.current;
    if (!latest || !canUseSimpleDisbursement(latest)) {
      onShowToast(
        'Status dokumen sudah berubah (mungkin sudah dicairkan petugas lain). Pencairan tidak dicatat ulang.',
        'error'
      );
      return;
    }
    if (onRequestConfirm) {
      onRequestConfirm({
        variant: 'info',
        title: 'Konfirmasi Pencairan',
        description: 'Periksa kembali data berikut sebelum mencatat pencairan:',
        confirmLabel: 'Ya, cairkan',
        summaryItems: [
          { label: 'No. Form', value: latest.formNumber },
          { label: 'Rekening Tujuan', value: formatDisbursementDestination(latest) },
          { label: 'Nominal Ditransfer', value: formatIDR(calculateExpenseTotals(latest).net), highlight: true }
        ],
        onConfirm: () => {
          void executeSimpleDisburse();
        }
      });
      return;
    }
    void executeSimpleDisburse();
  };

  const simpleProofPreviewDocs: PreviewDocumentItem[] = useMemo(() => {
    if (!simpleProofFile) return [];
    const pages =
      simpleProofProcessed?.pages && simpleProofProcessed.pages.length > 0
        ? simpleProofProcessed.pages
        : isSimpleProofImage && simpleProofPreviewUrl
          ? [simpleProofPreviewUrl]
          : [];
    const downloadDataUrl = simpleProofProcessed?.dataUrl || simpleProofPreviewUrl || '';
    if (!downloadDataUrl && pages.length === 0) return [];
    return [
      {
        id: 'simple-draft-proof',
        category: 'Bukti Transfer',
        title: 'Pratinjau Bukti Transfer',
        fileName: simpleProofFile.name,
        pages,
        rawPdfDataUrl: isSimpleProofPdf ? downloadDataUrl : undefined,
        downloadDataUrl,
        isPdf: isSimpleProofPdf,
        meta: `${Math.max(1, Math.round(simpleProofFile.size / 1024))} KB`
      }
    ];
  }, [simpleProofFile, simpleProofProcessed, simpleProofPreviewUrl, isSimpleProofImage, isSimpleProofPdf]);

  const handleToggleHoldFromMobileBar = () => {
    setMobileTab('rincian');
    setShowHoldForm((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          simpleHoldSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      }
      return next;
    });
  };

  const handleHoldSubmit = () => {
    if (!onHoldFinance) return;
    if (!holdReasonInput.trim()) {
      onShowToast('Harap isi atau pilih alasan Hold pengajuan untuk pemohon.', 'error');
      return;
    }
    onHoldFinance(expense.id, holdReasonInput.trim());
    setShowHoldForm(false);
    setHoldReasonInput('');
  };

  const handleHoldFollowUpSend = async () => {
    if (busy || !onSubmitHoldFollowUp) return;
    if (!holdFollowUpNote.trim() && !holdFollowUpFile) {
      onShowToast('Lampirkan dokumen tambahan atau tulis keterangan untuk tim Finance.', 'error');
      return;
    }
    setBusy(true);
    try {
      let fileData;
      if (holdFollowUpFile) {
        const p = await processUploadedFile(holdFollowUpFile, 4);
        fileData = { fileName: p.fileName, dataUrl: p.dataUrl, pages: p.pages };
      }
      onSubmitHoldFollowUp(expense.id, holdFollowUpNote.trim(), fileData);
      setHoldFollowUpNote('');
      setHoldFollowUpFile(null);
    } finally {
      setBusy(false);
    }
  };

  const handleAddLpjFiles = (files: FileList | null) => {
    const picked = Array.from(files || []);
    if (!picked.length) return;
    setLpjSelectedFiles((prev) => [...prev, ...picked]);
  };

  const handleRemoveLpjFile = (idx: number) => {
    setLpjSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleReturnSubmit = () => {
    if (returnItemIdx === null || !onProcurementRejectReturn) return;
    if (!returnReason.trim()) {
      onShowToast('Harap isi atau pilih alasan reject / retur barang.', 'error');
      return;
    }
    onProcurementRejectReturn(expense.id, returnItemIdx, returnQty, returnReason.trim(), returnResolution);
    setReturnItemIdx(null);
    setReturnReason('');
  };

  const handleLpjSend = async () => {
    if (busy) return;
    const selectedProcIndices = isProcGoods
      ? procLpjMode === 'Bundle'
        ? (expense.items || []).map((_, idx) => idx)
        : (expense.items || [])
            .map((_, idx) => (procItemChecked[idx] ? idx : -1))
            .filter((idx) => idx >= 0)
      : [];

    if (isProcGoods && procLpjMode === 'Parsial' && selectedProcIndices.length === 0) {
      onShowToast('Pilih minimal 1 item pengadaan untuk dilaporkan pada LPJ Parsial ini.', 'error');
      return;
    }

    if (!isProcGoods && submitSettlement.requiresRefundProof && !lpjRefundFile && !expense.lpjRefundProofFile) {
      onShowToast(
        `Realisasi LPJ lebih kecil dari dana dicairkan (sisa ${formatIDR(submitRefundPreview)}). Wajib melampirkan bukti transfer pengembalian sisa dana.`,
        'error'
      );
      return;
    }

    setBusy(true);
    try {
      let fileData: { fileName: string; dataUrl: string; pages: string[]; files?: UploadedFileEntry[] } | undefined;
      if (lpjSelectedFiles.length > 0) {
        const processedFiles = await processMultipleUploadedFiles(lpjSelectedFiles, 6);
        const mergedPages = processedFiles.flatMap((f) =>
          f.pages && f.pages.length > 0 ? f.pages : f.dataUrl ? [f.dataUrl] : []
        );
        fileData = {
          fileName: processedFiles.map((f) => f.fileName).join(', '),
          dataUrl: processedFiles[0]?.dataUrl || '',
          pages: mergedPages,
          files: processedFiles
        };
      }
      let refundProofData;
      if (lpjRefundFile) {
        const rp = await processUploadedFile(lpjRefundFile, 4);
        refundProofData = { fileName: rp.fileName, dataUrl: rp.dataUrl, pages: rp.pages };
      }
      onSubmitLpj(
        expense.id,
        lpjNote.trim(),
        fileData,
        parsedLpjRealized,
        submitRefundPreview > 0 || refundProofData
          ? {
              refundAmount: submitRefundPreview,
              proofFile: refundProofData,
              refundRef: lpjRefundRef.trim()
            }
          : undefined,
        isProcGoods
          ? {
              mode: procLpjMode,
              batchLabel: procBatchLabel.trim(),
              itemIndices: selectedProcIndices
            }
          : undefined
      );
      setLpjNote('');
      setLpjSelectedFiles([]);
      setLpjRefundFile(null);
      setProcBatchLabel('');
    } finally {
      setBusy(false);
    }
  };

  const handlePostRefundSend = async () => {
    if (busy || !onSubmitLpjRefund) return;
    if (!postRefundFile) {
      onShowToast('Wajib unggah bukti transfer pengembalian sisa dana terlebih dahulu.', 'error');
      return;
    }
    setBusy(true);
    try {
      const processed = await processUploadedFile(postRefundFile, 4);
      onSubmitLpjRefund(
        expense.id,
        { fileName: processed.fileName, dataUrl: processed.dataUrl, pages: processed.pages },
        postRefundRef.trim(),
        postRefundNote.trim()
      );
      setPostRefundFile(null);
      setPostRefundNote('');
    } finally {
      setBusy(false);
    }
  };

  const hasFullProof = Boolean(expense.transferProofFile || expense.disbursedDate || expense.disburseRef);
  const previewDocuments = collectPreviewDocuments(expense);
  const openPreviewByDocId = (docId: string) => {
    const idx = previewDocuments.findIndex((d) => d.id === docId);
    setPreviewModalState({ open: true, index: idx >= 0 ? idx : 0 });
  };
  const attachmentPreviewDocs = previewDocuments.filter((d) => d.category === 'Lampiran User');
  const lpjPreviewDocs = previewDocuments.filter((d) => d.category === 'Dokumen LPJ');
  const fullTfPreviewDoc = previewDocuments.find((d) => d.id === 'tf-full');
  const refundPreviewDoc = previewDocuments.find((d) => d.id === 'lpj-refund');

  const handleExportSingleZip = async () => {
    if (exportingZip) return;
    setExportingZip(true);
    try {
      const safeNo = (expense.formNumber || expense.id).replace(/[^a-zA-Z0-9_-]+/g, '_');
      const res = await exportExpensesPackageZip(
        [expense],
        expense.division || 'Semua Unit',
        `RajaRasa_${safeNo}_Lengkap.zip`,
        '',
        financeSlaSettings
      );
      onShowToast(`Paket ZIP (${res.fileCount} file lampiran/bukti TF/LPJ) berhasil diunduh.`, 'success');
    } catch {
      onShowToast('Gagal membuat paket ZIP pengajuan.', 'error');
    } finally {
      setExportingZip(false);
    }
  };

  const hasSupplierInfo = Boolean(
    expense.supplierName ||
      expense.supplierPoNumber ||
      expense.supplierPaymentType ||
      expense.supplierCbdEstimatedDeliveryDate ||
      (expense.supplierAdditionalFees || []).length > 0 ||
      (expense.supplierDeductions || []).length > 0
  );

  // Build vertical approval stepper milestones dynamically
  type StepState = 'done' | 'active' | 'error' | 'upcoming';
  interface StepMilestone {
    key: string;
    title: string;
    subtitle: string;
    meta?: string;
    quote?: string;
    state: StepState;
  }

  const milestones: StepMilestone[] = [];
  milestones.push({
    key: 'submitted',
    title: 'Diajukan',
    subtitle: expense.requester,
    meta: `${formatDateID(expense.date)} · ${expense.time || '09:00'} WIB`,
    state: 'done'
  });

  const chain = expense.approvalChain || [];
  let foundFirstPending = false;
  chain.forEach((step) => {
    let state: StepState = 'upcoming';
    if (step.status === 'Approved') {
      state = 'done';
    } else if (step.status === 'Rejected') {
      state = 'error';
    } else if (!foundFirstPending && expense.status === 'Menunggu Approval') {
      state = 'active';
      foundFirstPending = true;
    }
    milestones.push({
      key: `layer-${step.layer}`,
      title: `Layer ${step.layer} · ${step.role}`,
      subtitle:
        step.status === 'Approved' || step.status === 'Rejected'
          ? step.approver || step.assignedUserName || step.role
          : step.assignedUserName
            ? `Menunggu ${step.assignedUserName}`
            : state === 'active'
              ? 'Menunggu persetujuan'
              : 'Menunggu giliran',
      meta: step.timestamp || undefined,
      quote: step.note || undefined,
      state
    });
  });

  const disbursedItemCount = (expense.items || []).filter((it) => it.disbursed).length;
  const totalItemCount = (expense.items || []).length;
  let disburseStepState: StepState = 'upcoming';
  let disburseSubtitle = 'Menunggu persetujuan selesai';
  let disburseMeta: string | undefined;

  if (expense.status === 'Dicairkan') {
    disburseStepState = 'done';
    disburseSubtitle = `Dana dicairkan (${expense.disburseMethod})`;
    disburseMeta = expense.disbursedDate ? formatDateID(expense.disbursedDate) : undefined;
  } else if (expense.status === 'Dicairkan Parsial') {
    disburseStepState = 'active';
    disburseSubtitle = `Pencairan parsial (${disbursedItemCount}/${totalItemCount} item)`;
    disburseMeta = expense.disbursedDate ? formatDateID(expense.disbursedDate) : undefined;
  } else if (expense.status === 'Hold Finance') {
    disburseStepState = 'error';
    disburseSubtitle = `Hold Finance · ${expense.holdReason || 'Menunggu kelengkapan'}`;
    disburseMeta = expense.heldAt || undefined;
  } else if (expense.status === 'Siap Dicairkan') {
    disburseStepState = 'active';
    disburseSubtitle = 'Siap diproses Tim Finance';
  } else if (expense.status === 'Ditolak' || expense.status === 'Dibatalkan') {
    disburseStepState = 'upcoming';
    disburseSubtitle = `Dihentikan (${expense.status})`;
  }

  milestones.push({
    key: 'disbursement',
    title: 'Pencairan',
    subtitle: disburseSubtitle,
    meta: disburseMeta,
    state: disburseStepState
  });

  if (!expense.isReimburse && !hideLpjCompletely) {
    let lpjStepState: StepState = 'upcoming';
    let lpjSubtitle = 'Setelah dana dicairkan';
    let lpjMeta: string | undefined;

    if (!requiresLpj) {
      lpjStepState = expense.status === 'Dicairkan' ? 'done' : 'upcoming';
      lpjSubtitle = 'Tidak perlu LPJ (uang saku & makan)';
    } else if (lpjSt === 'Disetujui Accounting') {
      lpjStepState = 'done';
      lpjSubtitle = 'Disetujui Staff Accounting';
      lpjMeta = expense.lpjSubmittedDate || undefined;
    } else if (lpjSt === 'Menunggu Verifikasi Accounting') {
      lpjStepState = 'active';
      lpjSubtitle = 'Menunggu verifikasi Accounting';
      lpjMeta = expense.lpjSubmittedDate || undefined;
    } else if (lpjSt === 'Menunggu Pengembalian Sisa') {
      lpjStepState = 'error';
      lpjSubtitle = `Wajib kembalikan sisa ${formatIDR(expense.lpjRefundAmount || 0)} & unggah bukti TF`;
      lpjMeta = expense.lpjSubmittedDate || undefined;
    } else if (lpjSt === 'Perlu Revisi') {
      lpjStepState = 'error';
      lpjSubtitle = 'Perlu revisi dokumen LPJ';
      lpjMeta = expense.lpjSubmittedDate || undefined;
    } else if (expense.status === 'Dicairkan' || expense.status === 'Dicairkan Parsial') {
      lpjStepState = 'active';
      lpjSubtitle = isProcGoods ? 'Menunggu LPJ Finance' : 'Menunggu unggah nota LPJ';
    }

    milestones.push({
      key: 'lpj',
      title: 'LPJ',
      subtitle: lpjSubtitle,
      meta: lpjMeta,
      state: lpjStepState
    });
  }

  const slaTooltipDetail = [
    slaCfg.anchorMode === 'full_approval' ? 'Acuan: Setelah Full Approval' : 'Acuan: Saat Pengajuan Dibuat',
    slaEval.anchorDate ? `Mulai hitung: ${formatDateID(slaEval.anchorDate)} ${slaEval.anchorTime} WIB` : 'Mulai hitung: Menunggu approval selesai',
    `Cut-off ${slaCfg.cutoffTime} WIB (<= cut-off H+${slaCfg.normalDays}, > cut-off H+${slaCfg.afterCutoffDays})`,
    `Kalender: ${slaEval.dayModeLabel}`,
    slaEval.pausedWorkdays > 0 ? `Jeda Hold Finance: +${slaEval.pausedWorkdays} hari kerja` : ''
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      aria-label={`Detail Pengajuan ${expense.formNumber}`}
      className="w-full space-y-4 sm:space-y-5"
    >
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Daftar"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-10 sm:h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-extrabold text-ink tracking-tight truncate">
              <span className="sm:hidden">Detail Pengajuan</span>
              <span className="hidden sm:inline">Detail Data Pengajuan</span>
            </h1>
            <div className="font-mono text-xs font-semibold text-ink-muted mt-0.5 truncate tabular-nums">
              {expense.formNumber}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop WA */}
          <a
            href={buildWhatsAppReminderUrl(expense)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Kirim WA"
            title="Kirim Reminder WA"
            className="hidden sm:flex w-10 h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-success-bg hover:border-success-border text-success-text items-center justify-center shrink-0 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          {canEdit && onEditExpense && (
            <button
              type="button"
              onClick={() => onEditExpense(expense)}
              aria-label="Edit Pengajuan"
              title="Edit Pengajuan"
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-10 sm:h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-info-bg hover:border-info-border text-info-text flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}

          {onDuplicateExpense && (
            <button
              type="button"
              onClick={() => onDuplicateExpense(expense)}
              aria-label="Duplikat Form"
              title="Duplikat Form"
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-10 sm:h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-info-bg hover:border-info-border text-info-text flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <Copy className="w-4 h-4" />
            </button>
          )}

          {/* Desktop Cetak & Arsip */}
          <button
            type="button"
            onClick={() => onExportPDF(expense.id)}
            aria-label="Export PDF"
            title="Export PDF"
            className="hidden sm:flex w-10 h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-danger-bg hover:border-danger-border text-danger-text items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={exportingZip}
            onClick={() => void handleExportSingleZip()}
            aria-label={exportingZip ? 'Menyiapkan ZIP + Lampiran' : 'Export ZIP + Lampiran'}
            title={exportingZip ? 'Menyiapkan Paket ZIP + Lampiran...' : 'Export ZIP + Lampiran'}
            className="hidden sm:flex w-10 h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            {exportingZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
          </button>

          {/* Mobile (<640px) Overflow Menu ⋮ — HANYA Cetak, Arsip, dan WA */}
          <div ref={mobileMoreMenuRef} className="relative sm:hidden">
            <button
              type="button"
              data-detail-more-btn="true"
              aria-label="Aksi lainnya"
              aria-expanded={mobileMoreMenuOpen}
              aria-haspopup="menu"
              onClick={() => setMobileMoreMenuOpen((v) => !v)}
              className="min-w-[44px] min-h-[44px] rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            <AnimatePresence>
              {mobileMoreMenuOpen && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: -4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 top-12 w-48 rounded-[var(--radius-modal)] border border-line bg-surface shadow-lg z-50 py-1.5 overflow-hidden"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMoreMenuOpen(false);
                      onExportPDF(expense.id);
                    }}
                    className="w-full min-h-[44px] px-3.5 text-sm font-medium text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Printer className="w-4 h-4 text-danger-text shrink-0" />
                    <span>Cetak</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={exportingZip}
                    onClick={() => {
                      setMobileMoreMenuOpen(false);
                      void handleExportSingleZip();
                    }}
                    className="w-full min-h-[44px] px-3.5 text-sm font-medium text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {exportingZip ? (
                      <Loader2 className="w-4 h-4 animate-spin text-ink-muted shrink-0" />
                    ) : (
                      <Archive className="w-4 h-4 text-ink-muted shrink-0" />
                    )}
                    <span>{exportingZip ? 'Menyiapkan...' : 'Arsip'}</span>
                  </button>
                  <a
                    href={buildWhatsAppReminderUrl(expense)}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setMobileMoreMenuOpen(false)}
                    className="w-full min-h-[44px] px-3.5 text-sm font-medium text-success-text hover:bg-surface-hover flex items-center gap-2.5 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>WA</span>
                  </a>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Mobile (<640px) Compact Summary Hero */}
      <section className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold whitespace-nowrap ${getDetailStatusPillClasses(expense.status)}`}
          >
            {expense.status}
          </span>
          {expense.isUrgent && (
            <span className="px-2.5 py-0.5 rounded-full bg-danger-bg border border-danger-border text-danger-text text-xs font-semibold">
              URGENT
            </span>
          )}
        </div>

        <div>
          <div className="text-xs font-semibold text-ink-muted">
            Total Pengajuan{liveTotals.isPercentageMode && liveTotals.paymentPercentage < 100 ? ` (${liveTotals.paymentPercentage}%)` : ''}
          </div>
          {isWaitingTotalNominal ? (
            <div className="text-xl font-extrabold text-info-text mt-0.5">
              Menunggu nominal
            </div>
          ) : (
            <div className="text-2xl font-extrabold text-ink tabular-nums tracking-tight whitespace-nowrap mt-0.5">
              {formatIDR(liveTotals.net)}
            </div>
          )}
          {liveTotals.isPercentageMode && liveTotals.paymentPercentage < 100 && (
            <div className="text-xs text-ink-muted tabular-nums mt-0.5">
              Kontrak penuh: <b className="tabular-nums">{formatIDR(liveTotals.contractTotal)}</b>
            </div>
          )}
        </div>

        {showTaxAndAdjustments && (
          <div className="pt-2 border-t border-line grid grid-cols-3 gap-2 text-xs tabular-nums">
            <div>
              <span className="text-ink-muted block">DPP</span>
              <span className="font-bold text-ink">{formatIDR(liveTotals.dpp)}</span>
            </div>
            <div>
              <span className="text-ink-muted block">PPN</span>
              <span className="font-bold text-ink">{formatIDR(liveTotals.ppn)}</span>
            </div>
            <div>
              <span className="text-ink-muted block">PPh</span>
              <span className="font-bold text-ink">{formatIDR(liveTotals.pph)}</span>
            </div>
          </div>
        )}

        {slaEval.status !== 'not_applicable' && (
          <div className="pt-2 border-t border-line flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Clock
                className={`w-4 h-4 shrink-0 ${
                  compactSla.tone === 'red'
                    ? 'text-danger-text'
                    : compactSla.tone === 'green'
                      ? 'text-success-text'
                      : compactSla.tone === 'amber'
                        ? 'text-warning-text'
                        : compactSla.tone === 'blue'
                          ? 'text-info-text'
                          : 'text-ink-muted'
                }`}
              />
              <span
                className={`font-semibold tabular-nums leading-snug ${
                  compactSla.tone === 'red'
                    ? 'text-danger-text'
                    : compactSla.tone === 'green'
                      ? 'text-success-text'
                      : compactSla.tone === 'amber'
                        ? 'text-warning-text'
                        : compactSla.tone === 'blue'
                          ? 'text-info-text'
                          : 'text-ink-muted'
                }`}
              >
                {compactSla.text}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Mobile (<640px) Internal Tabs: Rincian, Lampiran, LPJ, Riwayat */}
      <nav
        aria-label="Tab detail pengajuan"
        role="tablist"
        className={`sm:hidden grid ${hideLpjCompletely ? 'grid-cols-3' : 'grid-cols-4'} border-b border-line bg-surface rounded-t-[var(--radius-control)]`}
      >
        {(
          hideLpjCompletely
            ? ([
                { id: 'rincian', label: 'Rincian' },
                { id: 'lampiran', label: 'Lampiran' },
                { id: 'riwayat', label: 'Riwayat' }
              ] as const)
            : ([
                { id: 'rincian', label: 'Rincian' },
                { id: 'lampiran', label: 'Lampiran' },
                { id: 'lpj', label: 'LPJ' },
                { id: 'riwayat', label: 'Riwayat' }
              ] as const)
        ).map((tab) => {
          const isActive = effectiveMobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMobileTab(tab.id)}
              className={`min-h-[44px] px-1 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                isActive
                  ? 'border-brand text-brand-text bg-brand-soft/40'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === 'lampiran' && previewDocuments.length > 0 && (
                <span className="text-[11px] font-bold tabular-nums opacity-80">
                  {previewDocuments.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Responsive 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-4 sm:gap-5 items-start">
        {/* LEFT COLUMN */}
        <div className="min-w-0 space-y-4 sm:space-y-5">
          {/* Card 1: Submission Title, Meta & Rekening Tujuan */}
          <section className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4`}>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-surface-hover text-ink text-xs font-bold">
                  {expense.type}
                </span>
                {expense.isReimburse && (
                  <span className="px-2.5 py-0.5 rounded-md bg-success-bg border border-success-border text-success-text text-xs font-bold">
                    Reimburse Defisit LPJ
                  </span>
                )}
                {expense.isTaxBorneByCompany && (
                  <span className="px-2.5 py-0.5 rounded-md bg-warning-bg border border-warning-border text-warning-text text-xs font-bold">
                    Pajak Ditanggung PT
                  </span>
                )}
                {(expense.editCount || 0) > 0 && (
                  <span className="px-2.5 py-0.5 rounded-md bg-warning-bg text-warning-text text-xs font-semibold">
                    Diedit {expense.editCount}x · {expense.lastEditedBy || '-'} ({expense.lastEditedAt || '-'})
                  </span>
                )}
              </div>

              <h2 className="text-lg sm:text-xl font-extrabold text-ink leading-snug">
                {expense.title}
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-line text-xs">
                <div>
                  <span className="text-xs text-ink-muted block">Penginput</span>
                  <span className="font-semibold text-ink">{expense.requester}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">
                    {expense.beneficiaryName ? 'Penerima / Pemohon' : 'Divisi'}
                  </span>
                  <span className="font-semibold text-ink">
                    {expense.beneficiaryName ? `${expense.beneficiaryName} (${expense.division})` : expense.division}
                    {expense.subDivision ? ` · ${expense.subDivision}` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">Regional</span>
                  <span className="font-semibold text-ink">{expense.regional || 'Pusat'}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">Tanggal Ajuan</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatDateID(expense.date)} · {expense.time || '09:00'} WIB
                  </span>
                </div>
              </div>
            </div>

            {/* Auto-Reimburse Banners when applicable */}
            {expense.isReimburse && expense.reimburseSourceFormNumber && (
              <div className="p-3.5 rounded-[var(--radius-control)] border border-success-border bg-success-bg flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-success-text">
                    Reimburse Otomatis dari Defisit LPJ ({expense.reimburseSourceFormNumber})
                  </div>
                  <p className="text-success-text mt-0.5">
                    Telah diverifikasi Staff Accounting dan masuk langsung ke antrian pencairan Finance.
                  </p>
                </div>
                {expense.reimburseSourceExpenseId && onOpenDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenDetail(expense.reimburseSourceExpenseId!)}
                    className="px-3 py-1.5 rounded-lg bg-success hover:opacity-90 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Lihat LPJ Sumber
                  </button>
                )}
              </div>
            )}

            {expense.autoReimburseFormNumber && expense.autoReimburseExpenseId && (
              <div className="p-3.5 rounded-[var(--radius-control)] border border-info-border bg-info-bg flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-info-text">
                    Reimburse Defisit LPJ Terbit Otomatis: {expense.autoReimburseFormNumber}
                  </div>
                  <p className="text-info-text mt-0.5 tabular-nums">
                    Kekurangan dana pribadi terverifikasi <b>{formatIDR(expense.lpjDeficitAmount || 0)}</b> telah diteruskan ke Finance.
                  </p>
                </div>
                {onOpenDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenDetail(expense.autoReimburseExpenseId!)}
                    className="px-3 py-1.5 rounded-lg bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer shrink-0"
                  >
                    Buka Reimburse
                  </button>
                )}
              </div>
            )}

            {/* Rekening Tujuan / Metode Pencairan with Salin button (ALWAYS beside account number) */}
            <div className="pt-3 border-t border-line flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 text-xs space-y-0.5">
                <div className="text-xs font-semibold text-ink-muted">
                  Rekening Tujuan ({expense.disburseMethod})
                </div>
                {expense.disburseMethod === 'Transfer' ? (
                  <div className="text-sm font-bold text-ink flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{expense.bank || '-'}</span>
                    <span className="text-line-strong hidden sm:inline">·</span>
                    <span className="font-mono tabular-nums break-all sm:break-normal">{expense.accountNumber || '(Multi-Vendor)'}</span>
                    <span className="text-line-strong hidden sm:inline">·</span>
                    <span className="font-semibold text-ink-muted">a.n. {expense.accountName || '-'}</span>
                  </div>
                ) : (
                  <div className="text-sm font-bold text-ink">
                    {expense.cashLocation || '-'} · Penerima: {expense.cashReceiver || '-'}
                  </div>
                )}
              </div>
              {accountCopyTarget && (
                <button
                  type="button"
                  data-copy-account-btn="true"
                  onClick={() => void handleCopyAccount()}
                  className={`min-h-[44px] px-3.5 sm:min-h-0 sm:px-3 sm:py-1.5 rounded-[var(--radius-control)] border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    copiedAccount
                      ? 'border-success-border bg-success-bg text-success-text'
                      : 'border-line bg-surface-hover hover:bg-info-bg hover:border-info-border hover:text-info-text text-ink'
                  }`}
                >
                  {copiedAccount ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAccount ? 'Tersalin' : 'Salin'}</span>
                </button>
              )}
            </div>

            {/* Supplier Info when applicable */}
            {hasSupplierInfo && (
              <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div>
                      <span className="text-ink-muted">Pemasok:</span>{' '}
                      <b className="text-ink">{expense.supplierName || '-'}</b>
                    </div>
                    {expense.supplierPoNumber && (
                      <div>
                        <span className="text-ink-muted">No. PO:</span>{' '}
                        <b className="font-mono text-ink">{expense.supplierPoNumber}</b>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {expense.supplierPaymentType && (
                      <span className="px-2.5 py-0.5 rounded-md bg-info-bg border border-info-border text-info-text text-xs font-bold">
                        {expense.supplierPaymentType}
                        {totals.isPercentageMode ? ` · ${totals.paymentPercentage}%` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {expense.supplierPaymentType === 'Pembayaran Dimuka (CBD)' &&
                  (expense.supplierCbdEstimatedDeliveryDate || expense.supplierCbdDeliveryNote) && (
                    <div className="p-2.5 rounded-lg bg-warning-bg border border-warning-border flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-bold text-warning-text">
                        Estimasi Kirim Barang (CBD):{' '}
                        <span className="font-mono">
                          {expense.supplierCbdEstimatedDeliveryDate
                            ? formatDateID(expense.supplierCbdEstimatedDeliveryDate)
                            : '-'}
                        </span>
                      </div>
                      {expense.supplierCbdDeliveryNote && (
                        <span className="text-warning-text">{expense.supplierCbdDeliveryNote}</span>
                      )}
                    </div>
                  )}

                {((expense.supplierAdditionalFees || []).length > 0 || (expense.supplierDeductions || []).length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(expense.supplierAdditionalFees || []).length > 0 && (
                      <div className="p-2.5 rounded-lg bg-surface border border-line">
                        <div className="text-xs font-bold text-info-text mb-1">Biaya Lainnya (+)</div>
                        {expense.supplierAdditionalFees!.map((f, i) => (
                          <div key={i} className="flex justify-between text-xs tabular-nums">
                            <span>{f.label}</span>
                            <b className="text-info-text tabular-nums">+ {formatIDR(f.amount)}</b>
                          </div>
                        ))}
                      </div>
                    )}
                    {(expense.supplierDeductions || []).length > 0 && (
                      <div className="p-2.5 rounded-lg bg-surface border border-line">
                        <div className="text-xs font-bold text-warning-text mb-1">Potongan Tagihan (-)</div>
                        {expense.supplierDeductions!.map((d, i) => (
                          <div key={i} className="flex justify-between text-xs tabular-nums">
                            <span>{d.label}</span>
                            <b className="text-warning-text tabular-nums">- {formatIDR(d.amount)}</b>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 2: Daftar Item Table (Vertical stacked rows on <640px, Table on sm+) */}
          <section className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line overflow-hidden`}>
            <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-ink">
                Daftar Item Pengajuan
              </h3>
              <span className="text-xs font-semibold text-ink-muted tabular-nums">
                {(expense.items || []).length} item
              </span>
            </div>

            {/* Mobile (<640px) Vertical Item Rows */}
            <div className="sm:hidden divide-y divide-line">
              {(expense.items || []).map((it, idx) => {
                const num = getExpenseItemNumbers(it);
                const hidePriceCells = Boolean(it.noNominalFinance && !num.hasRealizedNominal);
                const isExemptLpj = isItemExemptFromLpj(expense.type, it);
                return (
                  <div key={idx} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-semibold text-ink leading-snug">
                          {it.desc}
                        </div>
                        {(it.noNominalFinance || isExemptLpj || it.hasRejectReturn) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {it.noNominalFinance && (
                              <span className="px-2 py-0.5 rounded-md bg-info-bg border border-info-border text-info-text font-semibold">
                                Tanpa nominal
                              </span>
                            )}
                            {isExemptLpj && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-hover border border-line text-ink-muted font-semibold">
                                Tanpa LPJ
                              </span>
                            )}
                            {it.hasRejectReturn && (
                              <span className="px-2 py-0.5 rounded-md bg-danger-bg border border-danger-border text-danger-text font-semibold">
                                Retur {it.returnCount || 1}x
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {isProcGoods && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 whitespace-nowrap ${
                            it.disbursed
                              ? 'bg-success-bg border border-success-border text-success-text'
                              : it.hasRejectReturn
                                ? 'bg-danger-bg border border-danger-border text-danger-text'
                                : 'bg-surface-hover text-ink-muted'
                          }`}
                        >
                          {it.disbursed ? 'Cair' : it.hasRejectReturn ? 'Beli Ulang' : 'Belum diproses'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-ink-muted tabular-nums">
                        {hidePriceCells
                          ? `${it.qty}x · Diproses Finance`
                          : `${it.qty} × ${formatIDR(num.unitPrice)}`}
                      </span>
                      <span className="text-sm font-bold text-ink tabular-nums whitespace-nowrap shrink-0">
                        {hidePriceCells ? '—' : formatIDR(num.subtotal)}
                      </span>
                    </div>

                    {isProcGoods && canUserDisburse(activeUser) && it.disbursed && onProcurementRejectReturn && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReturnItemIdx(returnItemIdx === idx ? null : idx);
                            setReturnQty(1);
                            setReturnReason('');
                            setReturnResolution('Beli Ulang');
                          }}
                          className="min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-danger-bg border border-danger-border text-danger-text text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Retur</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-muted border-b border-line font-semibold text-ink-muted">
                    <th className="py-2.5 px-4 whitespace-nowrap">Deskripsi Item</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Qty</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Harga</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Subtotal</th>
                    {isProcGoods && (
                      <th className="py-2.5 px-4 text-center whitespace-nowrap">Status</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(expense.items || []).map((it, idx) => {
                    const num = getExpenseItemNumbers(it);
                    const hidePriceCells = Boolean(it.noNominalFinance && !num.hasRealizedNominal);
                    const isExemptLpj = isItemExemptFromLpj(expense.type, it);
                    return (
                      <tr key={idx} className="h-11 hover:bg-surface-muted transition-colors">
                        <td className="py-2 px-4 whitespace-nowrap align-middle">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span
                              className="font-semibold text-ink truncate max-w-[230px] sm:max-w-[300px]"
                              title={it.desc}
                            >
                              {it.desc}
                            </span>
                            {it.noNominalFinance && (
                              <span
                                title={
                                  it.financeBookingCategory
                                    ? `Diproses Finance · ${it.financeBookingCategory}`
                                    : 'Diproses Finance'
                                }
                                className="px-2 py-0.5 rounded-md bg-info-bg border border-info-border text-info-text text-xs font-bold shrink-0 whitespace-nowrap"
                              >
                                Tanpa nominal
                              </span>
                            )}
                            {isExemptLpj && (
                              <span
                                title="Uang saku dan uang makan tidak perlu di-LPJ-kan"
                                className="px-2 py-0.5 rounded-md bg-surface-hover border border-line text-ink-muted text-xs font-semibold shrink-0 whitespace-nowrap"
                              >
                                Tanpa LPJ
                              </span>
                            )}
                            {it.hasRejectReturn && (
                              <span
                                title={it.lastReturnReason || 'Barang reject / perlu beli ulang'}
                                className="px-2 py-0.5 rounded-md bg-danger-bg border border-danger-border text-danger-text text-xs font-bold shrink-0 whitespace-nowrap"
                              >
                                Retur {it.returnCount || 1}x
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap align-middle text-ink">
                          {it.qty}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap align-middle text-ink">
                          {hidePriceCells ? <span className="text-ink-muted font-sans">—</span> : formatIDR(num.unitPrice)}
                        </td>
                        <td className="py-2 px-4 text-right font-bold tabular-nums whitespace-nowrap align-middle text-ink">
                          {hidePriceCells ? <span className="text-ink-muted font-sans font-normal">—</span> : formatIDR(num.subtotal)}
                        </td>
                        {isProcGoods && (
                          <td className="py-2 px-4 text-center whitespace-nowrap align-middle">
                            <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                              {it.disbursed ? (
                                <span className="px-2 py-0.5 rounded-md bg-success-bg border border-success-border text-success-text text-xs font-bold whitespace-nowrap">
                                  Cair
                                </span>
                              ) : it.hasRejectReturn ? (
                                <span className="px-2 py-0.5 rounded-md bg-danger-bg border border-danger-border text-danger-text text-xs font-bold whitespace-nowrap">
                                  Perlu Beli Ulang
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-surface-hover text-ink-muted text-xs font-semibold whitespace-nowrap">
                                  Belum diproses
                                </span>
                              )}
                              {canUserDisburse(activeUser) && it.disbursed && onProcurementRejectReturn && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReturnItemIdx(returnItemIdx === idx ? null : idx);
                                    setReturnQty(1);
                                    setReturnReason('');
                                    setReturnResolution('Beli Ulang');
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-danger-bg border border-danger-border text-danger-text text-xs font-bold inline-flex items-center gap-1 hover:bg-danger-bg cursor-pointer whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Retur</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Procurement Reject / Retur Inline Form & History */}
            {isProcGoods && returnItemIdx !== null && expense.items[returnItemIdx] && (
              <div className="p-4 border-t border-danger-border bg-danger-bg space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-danger-text inline-flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4" />
                    <span>Reject / Retur Barang: {expense.items[returnItemIdx].desc}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReturnItemIdx(null)}
                    className="text-xs font-semibold text-danger-text hover:underline cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Barang rusak / cacat pabrik',
                    'Spesifikasi tidak sesuai PO',
                    'Qty kurang saat penerimaan',
                    'Kualitas tidak layak pakai'
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReturnReason(preset)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                        returnReason === preset
                          ? 'bg-danger-bg border-danger text-danger-text'
                          : 'bg-surface border-danger-border text-danger-text'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-danger-text mb-1">Qty Reject</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Math.max(1, Number(expense.items[returnItemIdx].qty) || 1)}
                      value={returnQty}
                      onChange={(e) => setReturnQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 sm:py-1.5 rounded-lg border border-danger-border bg-surface text-base sm:text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-danger-text mb-1">Tindak Lanjut</label>
                    <select
                      value={returnResolution}
                      onChange={(e) => setReturnResolution(e.target.value === 'Retur Vendor' ? 'Retur Vendor' : 'Beli Ulang')}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 sm:py-1.5 rounded-lg border border-danger-border bg-surface text-base sm:text-xs font-semibold"
                    >
                      <option value="Beli Ulang">Pembelian Ulang (Buka Item lagi)</option>
                      <option value="Retur Vendor">Retur Vendor (Tukar Barang)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-danger-text mb-1">Alasan Reject / Retur *</label>
                    <input
                      type="text"
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      placeholder="Jelaskan kondisi barang reject / alasan beli ulang..."
                      className="w-full min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 sm:py-1.5 rounded-lg border border-danger-border bg-surface text-base sm:text-xs"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReturnSubmit}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-lg bg-surface border border-danger-border text-danger-text hover:bg-danger-bg text-xs font-bold cursor-pointer"
                >
                  Simpan Reject / Retur{returnResolution === 'Beli Ulang' ? ' & Buka Pembelian Ulang' : ''}
                </button>
              </div>
            )}

            {isProcGoods && (expense.procurementReturnLogs || []).length > 0 && (
              <div className="hidden sm:block p-4 border-t border-line bg-danger-bg/60 space-y-1.5 text-xs">
                <div className="font-bold text-danger-text">
                  Riwayat Reject, Retur &amp; Pembelian Ulang ({expense.procurementReturnLogs!.length})
                </div>
                {expense.procurementReturnLogs!.map((lg) => (
                  <div key={lg.id} className="p-2 rounded-lg bg-surface border border-danger-border text-xs flex flex-wrap justify-between gap-2">
                    <span>
                      <b className="text-danger-text">[{lg.resolution}]</b> {lg.itemDesc} ({lg.qtyRejected}x) — {lg.reason}
                    </span>
                    <span className="text-ink-muted">
                      {lg.actor} · {lg.date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Card 3: Lampiran & Bukti Dokumen */}
          <section className={`${mobileTab === 'lampiran' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-ink">
                Lampiran &amp; Pratinjau Dokumen
              </h3>
              {previewDocuments.length > 0 && (
                <span className="text-xs font-medium text-ink-muted">
                  Klik kartu untuk membuka pratinjau PDF/gambar
                </span>
              )}
            </div>

            {previewDocuments.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {previewDocuments.map((doc, idx) => {
                  const firstImg = doc.pages.find((p) => !p.toLowerCase().startsWith('data:application/pdf'));
                  const badgeTone =
                    doc.category === 'Lampiran User'
                      ? 'text-info-text bg-info-bg'
                      : doc.category === 'Bukti Transfer'
                        ? 'text-success-text bg-success-bg'
                        : doc.category === 'Dokumen LPJ'
                          ? 'text-ink bg-surface-hover'
                          : 'text-warning-text bg-warning-bg';
                  const catShort =
                    doc.category === 'Lampiran User'
                      ? 'Lampiran'
                      : doc.category === 'Bukti Transfer'
                        ? 'Bukti TF'
                        : doc.category === 'Dokumen LPJ'
                          ? 'LPJ'
                          : 'Refund';
                  return (
                    <div
                      key={doc.id}
                      className="rounded-[var(--radius-control)] border border-line bg-surface-muted p-3 space-y-2 flex flex-col"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${badgeTone}`}>
                          {catShort}
                        </span>
                        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewModalState({ open: true, index: idx })}
                            className="min-h-[44px] px-2 sm:min-h-0 sm:px-0 text-xs font-bold text-info-text hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                            <span>Preview</span>
                          </button>
                          <a
                            href={doc.downloadDataUrl}
                            download={doc.fileName}
                            className="min-h-[44px] px-2 sm:min-h-0 sm:px-0 text-xs font-semibold text-ink-muted hover:text-ink inline-flex items-center"
                          >
                            Unduh
                          </a>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewModalState({ open: true, index: idx })}
                        className="group relative w-full h-36 rounded-lg bg-surface border border-line overflow-hidden flex items-center justify-center cursor-pointer"
                      >
                        {firstImg ? (
                          <img src={firstImg} alt={doc.title} className="w-full h-full object-contain" />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1 p-3 text-center">
                            <FileText className="w-7 h-7 text-info-text" />
                            <span className="text-xs font-bold text-ink">Dokumen PDF</span>
                            <span className="text-xs text-ink-muted">Klik untuk buka pratinjau</span>
                          </div>
                        )}
                        {doc.pages.length > 1 && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white text-xs font-bold">
                            {doc.pages.length} Hal
                          </span>
                        )}
                      </button>
                      <div className="text-xs font-semibold text-ink truncate" title={doc.title}>
                        {doc.title}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : expense.attachment ? (
              <div className="flex items-center justify-between gap-2 p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-ink-muted shrink-0" />
                  <span className="font-semibold text-ink truncate">{expense.attachment}</span>
                </div>
                {expense.attachmentDataUrl && (
                  <a
                    href={expense.attachmentDataUrl}
                    download={expense.attachment}
                    className="text-info-text font-bold hover:underline shrink-0"
                  >
                    Unduh
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Belum ada dokumen lampiran yang diunggah pada pengajuan ini.
              </p>
            )}

            {/* Disbursement Logs inside Document/History card when present (sm+; mobile shows under Riwayat tab) */}
            {((expense.disbursementLogs && expense.disbursementLogs.length > 0) || hasFullProof) && (
              <div className="hidden sm:block pt-3 border-t border-line space-y-2">
                <div className="text-xs font-bold text-ink">
                  Riwayat Pencairan Dana
                </div>
                {hasFullProof && !(expense.disbursementLogs && expense.disbursementLogs.length > 0) && (
                  <div className="p-3 rounded-[var(--radius-control)] border border-success-border bg-success-bg text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <b>{formatDateID(expense.disbursedDate || expense.date)}</b> · Pencairan Penuh ({expense.disburseMethod})
                      {expense.transferProofFile ? ` · ${expense.transferProofFile}` : ''}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-success-text tabular-nums">
                        {formatIDR(totals.net)}
                      </span>
                      {fullTfPreviewDoc && (
                        <button
                          type="button"
                          onClick={() => openPreviewByDocId('tf-full')}
                          className="text-xs font-bold text-info-text hover:underline cursor-pointer"
                        >
                          Preview
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {(expense.disbursementLogs || []).map((l, idx) => {
                  const batchTfDoc = previewDocuments.find((d) => d.id === `tf-batch-${idx}`);
                  return (
                    <div
                      key={idx}
                      className="p-3 rounded-[var(--radius-control)] border border-success-border bg-success-bg text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div>
                          <b>{formatDateID(l.date)}</b> · {l.itemsSummary}{' '}
                          <span className="text-ink-muted">({l.vendorAccount})</span>
                        </div>
                        {l.note && l.note.trim() && (
                          <div className="text-xs text-ink-muted break-words">
                            Catatan: {l.note.trim()}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-success-text tabular-nums">
                          {formatIDR(l.amount)}
                        </span>
                        {batchTfDoc && (
                          <button
                            type="button"
                            onClick={() => openPreviewByDocId(batchTfDoc.id)}
                            className="text-xs font-bold text-info-text hover:underline cursor-pointer"
                          >
                            Preview
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (~420px sticky) */}
        <aside className="w-full lg:w-[420px] lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto space-y-3.5 pr-0.5">
          {/* Card A: Status, Total, SLA (sm+; mobile uses compact hero above tabs) */}
          <section className="hidden sm:block bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`px-3 py-1 rounded-lg border text-xs font-bold ${getDetailStatusPillClasses(expense.status)}`}
              >
                {expense.status}
              </span>
              {expense.isUrgent && (
                <span className="px-2.5 py-0.5 rounded-full bg-danger-bg border border-danger-border text-danger-text text-xs font-semibold">
                  URGENT
                </span>
              )}
            </div>

            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-ink-muted">
                Total Pengajuan{liveTotals.isPercentageMode && liveTotals.paymentPercentage < 100 ? ` (${liveTotals.paymentPercentage}%)` : ''}
              </div>
              {isWaitingTotalNominal ? (
                <div className="text-xl font-extrabold text-info-text">
                  Menunggu nominal
                </div>
              ) : (
                <div className="text-2xl font-extrabold text-ink tabular-nums tabular-nums tracking-tight">
                  {formatIDR(liveTotals.net)}
                </div>
              )}
              {liveTotals.isPercentageMode && liveTotals.paymentPercentage < 100 && (
                <div className="text-xs text-ink-muted tabular-nums">
                  Kontrak penuh: <b className="tabular-nums">{formatIDR(liveTotals.contractTotal)}</b>
                </div>
              )}
            </div>

            {showTaxAndAdjustments && (
              <div className="pt-2.5 border-t border-line grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div>
                  <span className="text-xs text-ink-muted block">DPP</span>
                  <span className="font-bold text-ink tabular-nums">{formatIDR(liveTotals.dpp)}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">PPN</span>
                  <span className="font-bold text-ink tabular-nums">{formatIDR(liveTotals.ppn)}</span>
                </div>
                <div>
                  <span className="text-xs text-ink-muted block">PPh</span>
                  <span className="font-bold text-ink tabular-nums">{formatIDR(liveTotals.pph)}</span>
                </div>
                {liveTotals.additionalFeesTotal > 0 && (
                  <div className="col-span-3 flex justify-between pt-1 text-xs">
                    <span className="text-ink-muted">Biaya Tambahan</span>
                    <span className="font-bold text-info-text">
                      + {formatIDR(liveTotals.additionalFeesTotal)}
                    </span>
                  </div>
                )}
                {liveTotals.deductionsTotal > 0 && (
                  <div className="col-span-3 flex justify-between text-xs">
                    <span className="text-ink-muted">Potongan</span>
                    <span className="font-bold text-warning-text">
                      - {formatIDR(liveTotals.deductionsTotal)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Compact SLA with Tooltip */}
            {slaEval.status !== 'not_applicable' && (
              <div className="pt-2.5 border-t border-line flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock
                    className={`w-4 h-4 shrink-0 ${
                      compactSla.tone === 'red'
                        ? 'text-danger-text'
                        : compactSla.tone === 'green'
                          ? 'text-success-text'
                          : compactSla.tone === 'amber'
                            ? 'text-warning-text'
                            : compactSla.tone === 'blue'
                              ? 'text-info-text'
                              : 'text-ink-muted'
                    }`}
                  />
                  <span
                    className={`font-semibold truncate tabular-nums ${
                      compactSla.tone === 'red'
                        ? 'text-danger-text'
                        : compactSla.tone === 'green'
                          ? 'text-success-text'
                          : compactSla.tone === 'amber'
                            ? 'text-warning-text'
                            : compactSla.tone === 'blue'
                              ? 'text-info-text'
                              : 'text-ink-muted'
                    }`}
                  >
                    {compactSla.text}
                  </span>
                </div>

                <div
                  className="relative shrink-0"
                  onMouseEnter={() => setSlaHover(true)}
                  onMouseLeave={() => setSlaHover(false)}
                >
                  <button
                    type="button"
                    aria-label="Detail acuan dan cut-off SLA"
                    title={slaTooltipDetail}
                    onBlur={() => setSlaPinned(false)}
                    onClick={() => setSlaPinned((v) => !v)}
                    className="p-1 rounded-lg text-ink-muted hover:text-info-text hover:bg-info-bg cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                  {slaTooltipOpen && (
                    <div
                      role="tooltip"
                      className="absolute right-0 top-full mt-1.5 w-72 p-3 rounded-[var(--radius-control)] bg-surface border border-line text-ink text-xs leading-relaxed shadow-lg z-30"
                    >
                      <div className="font-bold text-white mb-1">Detail Perhitungan SLA Finance</div>
                      <div>{slaCfg.anchorMode === 'full_approval' ? 'Acuan: Setelah Full Approval' : 'Acuan: Saat Pengajuan Dibuat'}</div>
                      <div>
                        Mulai hitung: {slaEval.anchorDate ? `${formatDateID(slaEval.anchorDate)} ${slaEval.anchorTime} WIB` : 'Menunggu full approval'}
                      </div>
                      <div>
                        Cut-off {slaCfg.cutoffTime} WIB (H+{slaCfg.normalDays} / lewat cut-off H+{slaCfg.afterCutoffDays})
                      </div>
                      <div>Hari kerja: {slaEval.dayModeLabel}</div>
                      {slaEval.pausedWorkdays > 0 && <div>Jeda Hold Finance: +{slaEval.pausedWorkdays} hari kerja</div>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Card B: Vertical Approval Stepper + Inline Approve/Reject */}
          <section className={`${mobileTab === 'riwayat' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-3`}>
            <h3 className="text-sm font-extrabold text-ink">Alur Persetujuan</h3>

            <ol className="relative space-y-0">
              {milestones.map((m, idx) => {
                const isLast = idx === milestones.length - 1;
                const dotClass =
                  m.state === 'done'
                    ? 'bg-success border-success text-white'
                    : m.state === 'active'
                      ? 'bg-info border-info text-white ring-4 ring-info/20'
                      : m.state === 'error'
                        ? 'bg-danger-bg border-danger text-danger-text'
                        : 'bg-surface border-line-strong text-ink-muted';

                const lineClass =
                  m.state === 'done'
                    ? 'bg-success-border'
                    : 'bg-surface-hover';

                return (
                  <li key={m.key} className="relative pl-8 pb-3 last:pb-0">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[11px] top-6 bottom-0 w-0.5 ${lineClass}`}
                      />
                    )}
                    <span
                      className={`absolute left-0 top-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center ${dotClass}`}
                    >
                      {m.state === 'done' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : m.state === 'error' ? (
                        <X className="w-3.5 h-3.5" />
                      ) : (
                        <span className={`w-2 h-2 rounded-full ${m.state === 'active' ? 'bg-white' : 'bg-line-strong'}`} />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span
                          className={`text-xs font-bold ${
                            m.state === 'active'
                              ? 'text-info-text'
                              : m.state === 'error'
                                ? 'text-danger-text'
                                : m.state === 'done'
                                  ? 'text-ink'
                                  : 'text-ink-muted'
                          }`}
                        >
                          {m.title}
                        </span>
                        {m.meta && (
                          <span className="text-xs text-ink-muted shrink-0 tabular-nums">{m.meta}</span>
                        )}
                      </div>
                      <div className="text-xs text-ink-muted mt-0.5">{m.subtitle}</div>
                      {m.quote && (
                        <div className="text-xs italic text-ink-muted mt-1">
                          &ldquo;{m.quote}&rdquo;
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Approval Actions when current user can approve active layer (sm+; mobile uses sticky bottom bar + bottom sheets) */}
            {canApproveNow && pendingLayer && (
              <div className="hidden sm:block pt-4 border-t border-line space-y-2.5">
                <div className="text-xs font-bold text-info-text">
                  Otorisasi Layer {pendingLayer.layer} ({pendingLayer.role})
                </div>
                <input
                  type="text"
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  placeholder="Catatan approval / alasan penolakan (opsional)..."
                  className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface-muted text-xs text-ink"
                />
                <div className="grid grid-cols-2 gap-2">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => {
                      if (onRequestConfirm) {
                        onRequestConfirm({
                          variant: 'success',
                          title: `Konfirmasi Persetujuan Layer ${pendingLayer.layer}`,
                          description: 'Dokumen ini akan disetujui atas nama akun Anda dan dilanjutkan ke tahap berikutnya.',
                          confirmLabel: 'Ya, Setujui Dokumen',
                          summaryItems: [
                            { label: 'No. Form', value: expense.formNumber },
                            { label: 'Pemohon', value: `${expense.requester} (${expense.division})` },
                            { label: 'Total Bersih', value: isWaitingTotalNominal ? 'Menunggu nominal' : formatIDR(totals.net), highlight: true }
                          ],
                          noteLabel: 'Catatan Persetujuan (Opsional)',
                          defaultNote: approvalNote,
                          onConfirm: (note) => onProcessApproval(expense.id, 'Approved', note)
                        });
                      } else {
                        onProcessApproval(expense.id, 'Approved', approvalNote);
                      }
                    }}
                    className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer"
                  >
                    Setujui (Approve)
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => {
                      if (onRequestConfirm) {
                        onRequestConfirm({
                          variant: 'danger',
                          title: `Tolak Pengajuan Layer ${pendingLayer.layer}?`,
                          description: 'Dokumen yang ditolak akan menghentikan proses otorisasi. Berikan alasan jelas untuk pemohon.',
                          confirmLabel: 'Ya, Tolak Pengajuan',
                          summaryItems: [
                            { label: 'No. Form', value: expense.formNumber },
                            { label: 'Keperluan', value: expense.title },
                            { label: 'Nominal', value: isWaitingTotalNominal ? 'Menunggu nominal' : formatIDR(totals.net), highlight: true }
                          ],
                          requireNote: true,
                          noteLabel: 'Alasan Penolakan',
                          notePlaceholder: 'Wajib jelaskan alasan penolakan dokumen...',
                          defaultNote: approvalNote,
                          onConfirm: (note) => onProcessApproval(expense.id, 'Rejected', note)
                        });
                      } else {
                        onProcessApproval(expense.id, 'Rejected', approvalNote);
                      }
                    }}
                    className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text hover:bg-danger-bg text-xs font-bold cursor-pointer"
                  >
                    Tolak (Reject)
                  </motion.button>
                </div>
              </div>
            )}
          </section>

          {/* Mobile (<640px) Riwayat Pencairan & Return Logs inside Riwayat Tab */}
          {mobileTab === 'riwayat' && ((expense.disbursementLogs && expense.disbursementLogs.length > 0) || hasFullProof) && (
            <section className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-2.5">
              <h3 className="text-sm font-extrabold text-ink">Riwayat Pencairan Dana</h3>
              {hasFullProof && !(expense.disbursementLogs && expense.disbursementLogs.length > 0) && (
                <div className="p-3 rounded-[var(--radius-control)] border border-success-border bg-success-bg text-xs space-y-1.5">
                  <div className="text-ink">
                    <b>{formatDateID(expense.disbursedDate || expense.date)}</b> · Pencairan Penuh ({expense.disburseMethod})
                    {expense.transferProofFile ? ` · ${expense.transferProofFile}` : ''}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-success-text tabular-nums whitespace-nowrap">
                      {formatIDR(totals.net)}
                    </span>
                    {fullTfPreviewDoc && (
                      <button
                        type="button"
                        onClick={() => openPreviewByDocId('tf-full')}
                        className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-surface border border-success-border text-info-text text-xs font-bold cursor-pointer"
                      >
                        Preview
                      </button>
                    )}
                  </div>
                </div>
              )}
              {(expense.disbursementLogs || []).map((l, idx) => {
                const batchTfDoc = previewDocuments.find((d) => d.id === `tf-batch-${idx}`);
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-[var(--radius-control)] border border-success-border bg-success-bg text-xs space-y-1.5"
                  >
                    <div className="space-y-0.5">
                      <div className="text-ink">
                        <b>{formatDateID(l.date)}</b> · {l.itemsSummary}{' '}
                        <span className="text-ink-muted">({l.vendorAccount})</span>
                      </div>
                      {l.note && l.note.trim() && (
                        <div className="text-xs text-ink-muted break-words">
                          Catatan: {l.note.trim()}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-success-text tabular-nums whitespace-nowrap">
                        {formatIDR(l.amount)}
                      </span>
                      {batchTfDoc && (
                        <button
                          type="button"
                          onClick={() => openPreviewByDocId(batchTfDoc.id)}
                          className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-surface border border-success-border text-info-text text-xs font-bold cursor-pointer"
                        >
                          Preview
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {mobileTab === 'riwayat' && isProcGoods && (expense.procurementReturnLogs || []).length > 0 && (
            <section className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-danger-border p-4 space-y-2">
              <h3 className="text-sm font-extrabold text-danger-text">
                Riwayat Reject &amp; Retur ({expense.procurementReturnLogs!.length})
              </h3>
              {expense.procurementReturnLogs!.map((lg) => (
                <div key={lg.id} className="p-3 rounded-[var(--radius-control)] bg-danger-bg/60 border border-danger-border text-xs space-y-1">
                  <div>
                    <b className="text-danger-text">[{lg.resolution}]</b> {lg.itemDesc} ({lg.qtyRejected}x) — {lg.reason}
                  </div>
                  <div className="text-ink-muted">
                    {lg.actor} · {lg.date}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Card C: Hold Finance Banner & Follow-up (shown only when Hold Finance) */}
          {expense.status === 'Hold Finance' && (
            <section className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-warning-border p-4 sm:p-5 space-y-3`}>
              <div className="flex items-start gap-2.5">
                <PauseCircle className="w-5 h-5 text-warning-text shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="font-extrabold text-warning-text">
                    Pengajuan Di-Hold oleh Finance
                  </div>
                  <p className="font-semibold text-ink">
                    {expense.holdReason || 'Menunggu kelengkapan dokumen dari pemohon'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Oleh {expense.heldBy || 'Finance'}{expense.heldAt ? ` · ${expense.heldAt}` : ''}
                  </p>
                  {expense.holdResponseNote && (
                    <p className="text-xs font-semibold text-success-text">
                      Respon Pemohon: {expense.holdResponseNote}
                    </p>
                  )}
                </div>
              </div>

              {canUserDisburse(activeUser) && onReleaseHoldFinance && (
                <button
                  type="button"
                  onClick={() => onReleaseHoldFinance(expense.id)}
                  className="w-full px-3.5 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>Lepas Hold &rarr; Siap Dicairkan</span>
                </button>
              )}

              {isOriginalRequester(activeUser, expense) && onSubmitHoldFollowUp && (
                <div className="pt-3 border-t border-line space-y-2.5">
                  <div className="text-xs font-bold text-ink">
                    Kirim Kelengkapan Dokumen ke Finance
                  </div>
                  <SingleFileDropzone
                    id="hold-followup-file"
                    label="Dokumen Susulan (PDF / Gambar)"
                    file={holdFollowUpFile}
                    onSelectFile={setHoldFollowUpFile}
                  />
                  <input
                    id="hold-followup-note"
                    type="text"
                    value={holdFollowUpNote}
                    onChange={(e) => setHoldFollowUpNote(e.target.value)}
                    placeholder="Keterangan / klarifikasi ke Finance..."
                    className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface-muted text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHoldFollowUpSend()}
                    className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{busy ? 'Mengirim...' : 'Kirim Kelengkapan & Kembalikan ke Finance'}</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Card D: Proses Finance (shown only when Finance can disburse) */}
          {canDisburseNow && useSimpleDisbursement && (
            <section
              ref={simpleHoldSectionRef}
              aria-label="Panel Pencairan"
              className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-3.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm font-extrabold text-ink">Pencairan</h3>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-xs font-semibold shrink-0 ${getDetailStatusPillClasses(
                      expense.status
                    )}`}
                  >
                    {expense.status}
                  </span>
                </div>
                {onHoldFinance && (
                  <button
                    type="button"
                    aria-pressed={showHoldForm}
                    onClick={() => setShowHoldForm((v) => !v)}
                    className="hidden sm:inline-flex min-h-0 px-2.5 py-1 rounded-[var(--radius-control)] border border-warning-border bg-warning-bg hover:opacity-90 active:opacity-90 text-warning-text text-xs font-bold items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-opacity"
                  >
                    <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{showHoldForm ? 'Tutup Hold' : 'Hold'}</span>
                  </button>
                )}
              </div>

              {showHoldForm && onHoldFinance && (
                <div className="p-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-warning-text">Alasan Hold Pengajuan</div>
                    <button
                      type="button"
                      onClick={() => setShowHoldForm(false)}
                      aria-label="Tutup form Hold"
                      className="sm:hidden min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-lg text-warning-text inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Kurang dokumen / invoice',
                      'Data rekening belum lengkap',
                      'Menunggu konfirmasi vendor',
                      'Nominal perlu klarifikasi'
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setHoldReasonInput(preset)}
                        className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                          holdReasonInput === preset
                            ? 'bg-warning border-warning text-white'
                            : 'bg-surface border-warning-border text-warning-text'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={holdReasonInput}
                    onChange={(e) => setHoldReasonInput(e.target.value)}
                    placeholder="Tulis alasan hold..."
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg border border-warning-border bg-surface text-base sm:text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleHoldSubmit}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg bg-warning hover:opacity-90 text-white text-sm sm:text-xs font-bold cursor-pointer"
                  >
                    Konfirmasi Hold
                  </button>
                </div>
              )}

              {/* Bukti transfer * */}
              <div className="space-y-2">
                <label htmlFor="simple-proof-file" className="block text-xs font-semibold text-ink">
                  Bukti transfer <span className="text-danger-text">*</span>
                </label>

                <input
                  ref={simpleFileInputRef}
                  id="simple-proof-file"
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => {
                    handleSelectSimpleProof(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <input
                  ref={simpleCameraInputRef}
                  id="simple-proof-camera"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    handleSelectSimpleProof(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {!simpleProofFile ? (
                  <>
                    {/* Mobile (<640px): Ambil foto & Pilih file */}
                    <div className="grid grid-cols-2 gap-2.5 sm:hidden">
                      <button
                        type="button"
                        onClick={() => simpleCameraInputRef.current?.click()}
                        className="min-h-[44px] px-3 py-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface-muted hover:bg-info-bg hover:border-info-border text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Camera className="w-4 h-4 text-info-text shrink-0" />
                        <span>Ambil foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => simpleFileInputRef.current?.click()}
                        className="min-h-[44px] px-3 py-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface-muted hover:bg-info-bg hover:border-info-border text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FileUp className="w-4 h-4 text-info-text shrink-0" />
                        <span>Pilih file</span>
                      </button>
                    </div>
                    <p className="text-xs text-ink-muted sm:hidden">Format PDF atau gambar (JPG, PNG, WEBP).</p>

                    {/* Desktop (sm+): Dropzone */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => simpleFileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          simpleFileInputRef.current?.click();
                        }
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSimpleProofDragging(true);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSimpleProofDragging(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSimpleProofDragging(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSimpleProofDragging(false);
                        handleSelectSimpleProof(e.dataTransfer.files?.[0] || null);
                      }}
                      className={`hidden sm:flex items-center gap-3 rounded-[var(--radius-control)] border border-dashed px-3.5 py-3.5 transition-colors cursor-pointer ${
                        simpleProofDragging
                          ? 'border-info bg-info-bg'
                          : 'border-line-strong bg-surface-muted hover:border-info hover:bg-info-bg/50'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0">
                        <Upload className="w-4 h-4 text-info-text" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink">
                          Seret & lepas bukti transfer, atau klik untuk pilih
                        </div>
                        <div className="text-xs text-ink-muted">Format PDF atau gambar</div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-[var(--radius-control)] border border-info-border bg-info-bg/60 p-3 space-y-2.5">
                    {isSimpleProofImage && simpleProofPreviewUrl ? (
                      <button
                        type="button"
                        onClick={() => setSimplePreviewOpen(true)}
                        aria-label="Lihat pratinjau penuh bukti transfer"
                        className="block w-full rounded-lg overflow-hidden border border-line bg-surface cursor-pointer"
                      >
                        <img
                          src={simpleProofPreviewUrl}
                          alt={`Pratinjau ${simpleProofFile.name}`}
                          className="w-full max-h-48 object-contain"
                        />
                      </button>
                    ) : simpleProofProcessed?.pages?.[0] ? (
                      <button
                        type="button"
                        onClick={() => setSimplePreviewOpen(true)}
                        aria-label="Lihat pratinjau penuh PDF bukti transfer"
                        className="block w-full rounded-lg overflow-hidden border border-line bg-surface cursor-pointer"
                      >
                        <img
                          src={simpleProofProcessed.pages[0]}
                          alt={`Pratinjau halaman 1 ${simpleProofFile.name}`}
                          className="w-full max-h-48 object-contain"
                        />
                      </button>
                    ) : null}

                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {simpleProofProcessing ? (
                          <Loader2 className="w-4 h-4 text-info-text animate-spin shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-info-text shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">{simpleProofFile.name}</div>
                          <div className="text-xs text-ink-muted tabular-nums">
                            {Math.max(1, Math.round(simpleProofFile.size / 1024))} KB
                            {isSimpleProofPdf
                              ? simpleProofProcessing
                                ? ' · Menyiapkan pratinjau PDF...'
                                : simpleProofProcessed?.pages?.length
                                  ? ` · PDF (${simpleProofProcessed.pages.length} hal)`
                                  : ' · PDF'
                              : ''}
                          </div>
                        </div>
                      </div>
                      {simpleProofPreviewDocs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSimplePreviewOpen(true)}
                          className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 sm:py-1 rounded-lg bg-surface border border-line text-info-text text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer hover:bg-surface-hover"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => simpleFileInputRef.current?.click()}
                        className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-hover text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Ganti</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSimpleProof}
                        className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg border border-danger-border bg-surface hover:bg-danger-bg text-danger-text text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Catatan (opsional) */}
              <div className="space-y-1.5">
                <label htmlFor="simple-disburse-note" className="block text-xs font-semibold text-ink">
                  Catatan <span className="text-ink-muted font-normal">(opsional)</span>
                </label>
                <textarea
                  id="simple-disburse-note"
                  rows={3}
                  value={simpleNote}
                  onChange={(e) => setSimpleNote(e.target.value)}
                  placeholder="Tambahkan catatan pencairan bila diperlukan..."
                  className="w-full px-3 py-2.5 sm:py-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-base sm:text-xs text-ink placeholder:text-ink-muted resize-y"
                />
              </div>

              {/* Desktop submit & helper text */}
              <div className="hidden sm:block space-y-2 pt-1">
                {!simpleProofFile && (
                  <p className="text-xs text-ink-muted">
                    Unggah bukti transfer untuk mengaktifkan tombol konfirmasi.
                  </p>
                )}
                {simpleProofFile && simpleProofProcessing && (
                  <p className="text-xs text-ink-muted">Menyiapkan file bukti transfer...</p>
                )}
                <button
                  type="button"
                  disabled={busy || !canConfirmSimplePay}
                  onClick={handleSimpleDisburse}
                  className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {busy ? 'Memproses...' : 'Konfirmasi pencairan'}
                </button>
              </div>
            </section>
          )}

          {canDisburseNow && !useSimpleDisbursement && (
            <section className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">Proses Finance</h3>
                {onHoldFinance && (
                  <button
                    type="button"
                    aria-pressed={showHoldForm}
                    onClick={() => setShowHoldForm((v) => !v)}
                    className="min-h-[44px] sm:min-h-0 px-3.5 sm:px-2.5 py-2 sm:py-1 rounded-[var(--radius-control)] border border-warning-border bg-warning-bg hover:opacity-90 active:opacity-90 text-warning-text text-sm sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-opacity"
                  >
                    <PauseCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span>{showHoldForm ? 'Tutup Hold' : 'Hold'}</span>
                  </button>
                )}
              </div>

              {showHoldForm && onHoldFinance && (
                <div className="p-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border space-y-2.5">
                  <div className="text-xs font-bold text-warning-text">Alasan Hold Pengajuan</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Kurang dokumen / invoice',
                      'Data rekening belum lengkap',
                      'Menunggu konfirmasi vendor',
                      'Nominal perlu klarifikasi'
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setHoldReasonInput(preset)}
                        className={`px-2 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                          holdReasonInput === preset
                            ? 'bg-warning border-warning text-white'
                            : 'bg-surface border-warning-border text-warning-text'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={holdReasonInput}
                    onChange={(e) => setHoldReasonInput(e.target.value)}
                    placeholder="Tulis alasan hold..."
                    className="w-full px-3 py-1.5 rounded-lg border border-warning-border bg-surface text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleHoldSubmit}
                    className="w-full px-3 py-2 rounded-lg bg-warning hover:opacity-90 text-white text-xs font-bold cursor-pointer"
                  >
                    Konfirmasi Hold
                  </button>
                </div>
              )}

              {isPartial ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    {(expense.items || []).map((it, idx) => {
                      if (it.disbursed) return null;
                      const num = getExpenseItemNumbers(it);
                      return (
                        <div
                          key={idx}
                          className="p-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2 text-xs"
                        >
                          <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(batchChecked[idx])}
                              onChange={(e) => setBatchChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
                              className="accent-info"
                            />
                            <span className="truncate">
                              {it.desc} ({it.qty}x)
                            </span>
                          </label>
                          {it.noNominalFinance ? (
                            <div className="text-xs text-info-text font-medium">
                              Diproses Finance (tidak perlu isi nominal)
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-ink-muted">Nominal cair:</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                readOnly={isFixedSup}
                                value={batchAmounts[idx] !== undefined ? batchAmounts[idx] : num.subtotal || ''}
                                placeholder="0"
                                onChange={(e) =>
                                  setBatchAmounts((prev) => ({ ...prev, [idx]: Number(e.target.value) || 0 }))
                                }
                                className="w-36 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-base sm:text-xs text-right font-bold tabular-nums"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label htmlFor="partial-vendor-acc" className="block text-xs font-semibold text-ink mb-1">
                      Vendor / Rekening Tujuan *
                    </label>
                    <input
                      id="partial-vendor-acc"
                      type="text"
                      value={batchVendorAcc}
                      onChange={(e) => setBatchVendorAcc(e.target.value)}
                      placeholder="Nama Vendor & No. Rekening..."
                      className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-xs"
                    />
                  </div>

                  <SingleFileDropzone
                    id="partial-proof-file"
                    label="Bukti Transfer Batch *"
                    file={batchProofFile}
                    onSelectFile={setBatchProofFile}
                  />

                  <div className="pt-1 flex items-center justify-between text-xs font-bold text-ink tabular-nums">
                    <span>Total Batch Ini</span>
                    <span className="text-sm font-bold text-ink tabular-nums">{formatIDR(batchPreviewTotal)}</span>
                  </div>

                  <button
                    type="button"
                    disabled={busy || !canConfirmPartialPay}
                    onClick={handlePartialPay}
                    className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {busy ? 'Memproses...' : 'Cairkan Batch Terpilih'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {noNominalItems.length > 0 && (
                    <div className="p-3 rounded-[var(--radius-control)] bg-info-bg border border-info-border/70 space-y-1.5 text-xs">
                      <div className="font-bold text-info-text">
                        Item Diproses Finance
                      </div>
                      <p className="text-xs text-ink-muted">
                        Item berikut diproses langsung oleh Finance tanpa perlu mengisi nominal saat pencairan:
                      </p>
                      <ul className="space-y-0.5 text-xs font-semibold text-ink list-disc pl-4">
                        {noNominalItems.map(({ it, idx }) => (
                          <li key={idx}>
                            {it.desc} ({it.qty}x)
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <label htmlFor="full-disburse-date" className="block text-xs font-semibold text-ink mb-1">
                      Tanggal Pencairan
                    </label>
                    <input
                      id="full-disburse-date"
                      type="date"
                      value={fullDate}
                      onChange={(e) => setFullDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-xs tabular-nums"
                    />
                  </div>

                  <SingleFileDropzone
                    id="full-proof-file"
                    label="Bukti Transfer / Booking *"
                    file={fullProofFile}
                    existingFileName={expense.transferProofFile}
                    onSelectFile={setFullProofFile}
                  />

                  <button
                    type="button"
                    disabled={busy || !canConfirmFullPay}
                    onClick={handleFullPay}
                    className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {busy ? 'Memproses...' : 'Konfirmasi Dana Sudah Dicairkan'}
                  </button>

                  {!canConfirmFullPay && (
                    <p className="text-xs text-ink-muted">
                      Unggah bukti transfer/pencairan untuk mengaktifkan tombol konfirmasi.
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Card E: LPJ Section (shown only when relevant & !isReimburse) */}
          {!hideLpjCompletely && effectiveMobileTab === 'lpj' && !showLpjSection && (
            <section className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line p-5 text-center space-y-1.5">
              <h3 className="text-sm font-extrabold text-ink">Laporan LPJ</h3>
              <p className="text-xs text-ink-muted">
                {expense.isReimburse
                  ? 'Pengajuan Reimburse otomatis tidak memerlukan pelaporan LPJ.'
                  : 'Pelaporan LPJ akan tersedia setelah dana dicairkan.'}
              </p>
            </section>
          )}

          {showLpjSection && !requiresLpj && (
            <section className={`${mobileTab === 'lpj' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-5 space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">
                  Laporan LPJ
                </h3>
                <span className="px-2.5 py-0.5 rounded-md bg-success-bg text-success-text border border-success-border text-xs font-bold">
                  Tidak Perlu LPJ
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Uang saku dan uang makan pada Perjalanan Dinas tidak memerlukan pelaporan LPJ.
              </p>
            </section>
          )}

          {showLpjSection && requiresLpj && (
            <section className={`${mobileTab === 'lpj' ? 'block' : 'hidden sm:block'} bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-5 space-y-3.5`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">
                  Laporan LPJ
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                    lpjSt === 'Disetujui Accounting'
                      ? 'bg-success-bg text-success-text border border-success-border'
                      : lpjSt === 'Menunggu Pengembalian Sisa'
                        ? 'bg-warning-bg text-warning-text border border-warning-border'
                        : lpjSt === 'Perlu Revisi'
                          ? 'bg-danger-bg text-danger-text border border-danger-border'
                          : 'bg-info-bg text-info-text border border-info-border'
                  }`}
                >
                  {lpjSt}
                </span>
              </div>

              {exemptAllowanceTotal > 0 && (
                <div className="p-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs text-ink-muted tabular-nums">
                  Uang saku &amp; uang makan (<b className="tabular-nums">{formatIDR(exemptAllowanceTotal)}</b>) tidak perlu di-LPJ-kan. LPJ hanya untuk item non-uang saku/makan.
                </div>
              )}

              {(expense.lpjRealizedAmount !== undefined || expense.lpjVerifiedRealizedAmount !== undefined) && (
                <div className="p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-ink-muted">
                      {exemptAllowanceTotal > 0 ? 'Dasar Wajib LPJ' : 'Dana Diterima'}
                    </span>
                    <b className="text-ink tabular-nums">{formatIDR(lpjBaseAmount)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-muted">
                      {expense.lpjVerifiedRealizedAmount !== undefined ? 'Terverifikasi' : 'Dilaporkan'}
                    </span>
                    <b className="text-info-text tabular-nums">
                      {formatIDR(expense.lpjVerifiedRealizedAmount ?? expense.lpjRealizedAmount ?? lpjBaseAmount)}
                    </b>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-line">
                    <span className="text-ink-muted">Selisih LPJ</span>
                    {(() => {
                      const shownRealized = expense.lpjVerifiedRealizedAmount ?? expense.lpjRealizedAmount ?? lpjBaseAmount;
                      const settlement = calculateLpjSettlement({
                        unitType: expense.type,
                        disbursedAmount: lpjBaseAmount,
                        realizedAmount: shownRealized
                      });
                      const shownDeficit = expense.lpjDeficitAmount ?? settlement.deficit;
                      const shownRefund = expense.lpjRefundAmount ?? settlement.refundAmount;
                      if (shownDeficit > 0) {
                        return (
                          <b className="text-success-text tabular-nums">
                            Defisit {formatIDR(shownDeficit)}
                          </b>
                        );
                      }
                      if (shownRefund > 0) {
                        return (
                          <b className="text-warning-text tabular-nums">
                            Sisa {formatIDR(shownRefund)}
                          </b>
                        );
                      }
                      return <b className="text-ink-muted">Sesuai (Rp 0)</b>;
                    })()}
                  </div>
                </div>
              )}

              {(expense.lpjFile || lpjPreviewDocs.length > 0) && (
                <div className="space-y-1.5 text-xs">
                  <div className="text-xs font-semibold text-ink-muted">Dokumen LPJ ({expense.lpjSubmittedDate || '-'})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {lpjPreviewDocs.length > 0 ? (
                      lpjPreviewDocs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => openPreviewByDocId(doc.id)}
                          className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg border border-line bg-surface-muted hover:bg-blue-50 text-info-text font-semibold text-xs cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                          <span className="truncate max-w-[220px] sm:max-w-[180px]">{doc.title}</span>
                        </button>
                      ))
                    ) : (
                      <span className="font-semibold text-ink">{expense.lpjFile}</span>
                    )}
                  </div>
                </div>
              )}

              {(expense.lpjRefundProofFile || (expense.lpjRefundAmount || 0) > 0) && (
                <div className="p-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-warning-text block">
                        Wajib Refund Sisa: {formatIDR(expense.lpjRefundAmount || 0)}
                      </span>
                      {expense.lpjRefundProofFile ? (
                        <span className="block text-xs text-success-text truncate mt-0.5">
                          Bukti TF: {expense.lpjRefundProofFile}
                          {expense.lpjRefundRef ? ` · Ref: ${expense.lpjRefundRef}` : ''}
                        </span>
                      ) : (
                        <span className="block text-xs font-semibold text-danger-text mt-0.5">
                          Belum ada bukti transfer pengembalian
                        </span>
                      )}
                    </div>
                    {refundPreviewDoc && (
                      <button
                        type="button"
                        onClick={() => openPreviewByDocId('lpj-refund')}
                        className="px-2.5 py-1 rounded-lg bg-warning hover:opacity-90 text-white text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Preview
                      </button>
                    )}
                  </div>

                  {waitingRefundSubmission && isLpjSubmitOwner && onSubmitLpjRefund && (
                    <div className="pt-2.5 border-t border-warning-border space-y-2.5">
                      <p className="text-xs text-warning-text">
                        Transfer sisa dana sebesar <b>{formatIDR(expense.lpjRefundAmount || 0)}</b> ke rekening perusahaan, lalu unggah bukti transfer di bawah agar Accounting dapat menyelesaikan verifikasi LPJ.
                      </p>
                      <SingleFileDropzone
                        id="lpj-post-refund-proof"
                        label="Bukti Transfer Pengembalian Sisa Dana *"
                        file={postRefundFile}
                        onSelectFile={setPostRefundFile}
                      />
                      <input
                        id="lpj-post-refund-ref"
                        type="text"
                        value={postRefundRef}
                        onChange={(e) => setPostRefundRef(e.target.value)}
                        placeholder="No. Referensi Transfer (opsional)"
                        className="w-full px-3 py-1.5 rounded-lg border border-warning-border bg-surface text-xs"
                      />
                      <input
                        id="lpj-post-refund-note"
                        type="text"
                        value={postRefundNote}
                        onChange={(e) => setPostRefundNote(e.target.value)}
                        placeholder="Catatan pengembalian (opsional)..."
                        className="w-full px-3 py-1.5 rounded-lg border border-warning-border bg-surface text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy || !postRefundFile}
                        onClick={() => void handlePostRefundSend()}
                        className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        {busy ? 'Mengirim...' : 'Kirim Bukti Pengembalian ke Accounting'}
                      </button>
                    </div>
                  )}

                  {waitingRefundSubmission && !isLpjSubmitOwner && (
                    <div className="pt-2 border-t border-warning-border text-xs font-medium text-warning-text">
                      Menunggu pemohon mengembalikan sisa dana dan mengunggah bukti transfer.
                    </div>
                  )}
                </div>
              )}

              {(expense.lpjMessages || []).length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {expense.lpjMessages!.map((m, i) => (
                    <div key={i} className="p-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs">
                      <div className="font-bold text-ink">
                        {m.sender} <span className="font-normal text-ink-muted">· {m.time}</span>
                      </div>
                      <div className="text-ink-muted mt-0.5">{m.text}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Procurement LPJ Batches */}
              {isProcGoods && (expense.procurementLpjBatches || []).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-line">
                  <div className="text-xs font-bold text-ink">
                    Batch LPJ Pengadaan ({expense.procurementLpjBatches!.length})
                  </div>
                  {expense.procurementLpjBatches!.map((b) => {
                    const isBatchWaiting = b.status === 'Menunggu Verifikasi Accounting';
                    const bVerifyVal = batchVerifyRealized[b.id] ?? String(b.verifiedRealizedAmount ?? b.realizedAmount);
                    const bVerifyNoteVal = batchVerifyNote[b.id] ?? '';
                    return (
                      <div
                        key={b.id}
                        className="p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink truncate">
                            [{b.mode}] {b.batchLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${
                              b.status === 'Disetujui Accounting'
                                ? 'bg-success-bg text-success-text border border-success-border'
                                : b.status === 'Perlu Revisi'
                                  ? 'bg-danger-bg text-danger-text border border-danger-border'
                                  : 'bg-info-bg text-info-text border border-info-border'
                            }`}
                          >
                            {b.status}
                          </span>
                        </div>
                        <div className="text-xs text-ink-muted">
                          {b.itemsSummary} · <b className="tabular-nums">{formatIDR(b.realizedAmount)}</b>
                        </div>
                        {b.lpjFile && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {previewDocuments
                              .filter((d) => d.id.startsWith(`proc-lpj-${b.id}-`))
                              .map((doc) => (
                                <button
                                  key={doc.id}
                                  type="button"
                                  onClick={() => openPreviewByDocId(doc.id)}
                                  className="px-2 py-0.5 rounded bg-info hover:opacity-90 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>{doc.title}</span>
                                </button>
                              ))}
                          </div>
                        )}
                        {isStaffAccountingUser(activeUser) && isBatchWaiting && onVerifyProcurementLpjBatch && (
                          <div className="pt-2 border-t border-line space-y-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={bVerifyVal}
                              onChange={(e) => setBatchVerifyRealized((p) => ({ ...p, [b.id]: e.target.value }))}
                              placeholder="Realisasi terverifikasi (Rp)"
                              className="w-full min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-base sm:text-xs font-bold tabular-nums"
                            />
                            <input
                              type="text"
                              value={bVerifyNoteVal}
                              onChange={(e) => setBatchVerifyNote((p) => ({ ...p, [b.id]: e.target.value }))}
                              placeholder="Catatan verifikasi..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-xs"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onVerifyProcurementLpjBatch(
                                    expense.id,
                                    b.id,
                                    'Disetujui Accounting',
                                    bVerifyNoteVal,
                                    Math.max(0, Math.round(Number(bVerifyVal) || 0))
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer"
                              >
                                Setujui Batch
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onVerifyProcurementLpjBatch(
                                    expense.id,
                                    b.id,
                                    'Perlu Revisi',
                                    bVerifyNoteVal || 'Mohon lengkapi bukti LPJ batch ini',
                                    Math.max(0, Math.round(Number(bVerifyVal) || 0))
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-surface border border-danger-border text-danger-text hover:bg-danger-bg text-xs font-bold cursor-pointer"
                              >
                                Revisi Batch
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {isProcGoods && !isLpjSubmitOwner && (
                <div className="p-3 rounded-[var(--radius-control)] bg-info-bg border border-info-border text-xs text-info-text">
                  Pelaporan LPJ unit Pengadaan Barang dilakukan langsung oleh <b>Tim Finance</b> ke Accounting.
                </div>
              )}

              {canSubmitLpj && (
                <div className="pt-2 border-t border-line space-y-3">
                  {isProcGoods && (
                    <div className="p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProcLpjMode('Parsial')}
                          className={`px-2.5 py-1.5 rounded-lg border font-bold text-xs cursor-pointer ${
                            procLpjMode === 'Parsial'
                              ? 'bg-info border-info text-white'
                              : 'bg-surface border-line-strong text-ink'
                          }`}
                        >
                          LPJ Parsial
                        </button>
                        <button
                          type="button"
                          onClick={() => setProcLpjMode('Bundle')}
                          className={`px-2.5 py-1.5 rounded-lg border font-bold text-xs cursor-pointer ${
                            procLpjMode === 'Bundle'
                              ? 'bg-info border-info text-white'
                              : 'bg-surface border-line-strong text-ink'
                          }`}
                        >
                          LPJ Bundle
                        </button>
                      </div>
                      <input
                        type="text"
                        value={procBatchLabel}
                        onChange={(e) => setProcBatchLabel(e.target.value)}
                        placeholder={procLpjMode === 'Bundle' ? 'Nama laporan (opsional)' : 'Nama batch parsial (opsional)'}
                        className="w-full px-3 py-1.5 rounded-lg border border-line bg-surface text-xs"
                      />
                      {procLpjMode === 'Parsial' && (
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {(expense.items || []).map((it, idx) => {
                            const num = getExpenseItemNumbers(it);
                            return (
                              <label
                                key={idx}
                                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-surface border border-line text-xs cursor-pointer"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(procItemChecked[idx])}
                                    onChange={(e) =>
                                      setProcItemChecked((prev) => ({ ...prev, [idx]: e.target.checked }))
                                    }
                                    className="accent-info"
                                  />
                                  <span className="truncate">{it.desc}</span>
                                </span>
                                <span className="font-bold shrink-0 tabular-nums">{formatIDR(num.subtotal)}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label htmlFor="lpj-realized-input" className="block text-xs font-semibold text-ink mb-1">
                      Total Realisasi Aktual (Rp)
                    </label>
                    <input
                      id="lpj-realized-input"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={lpjRealizedInput}
                      onChange={(e) => setLpjRealizedInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-base sm:text-xs font-bold tabular-nums"
                    />
                  </div>

                  {/* Drag and Drop Multi-File Upload (>5 files supported) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="lpj-files-input" className="block text-xs font-semibold text-ink">
                        File Nota LPJ (&gt;5 file didukung)
                      </label>
                      {lpjSelectedFiles.length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-info-bg text-info-text text-xs font-bold">
                          {lpjSelectedFiles.length} file
                        </span>
                      )}
                    </div>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => lpjMultiInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          lpjMultiInputRef.current?.click();
                        }
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLpjDragging(true);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLpjDragging(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLpjDragging(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLpjDragging(false);
                        handleAddLpjFiles(e.dataTransfer.files);
                      }}
                      className={`rounded-[var(--radius-control)] border border-dashed px-3.5 py-2.5 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                        lpjDragging
                          ? 'border-info bg-info-bg'
                          : 'border-line-strong bg-surface-muted hover:border-info'
                      }`}
                    >
                      <Upload className="w-4 h-4 text-info-text shrink-0" />
                      <span className="truncate font-semibold text-ink">
                        {lpjSelectedFiles.length > 0
                          ? `+ Tambah file lagi (${lpjSelectedFiles.length} dipilih)`
                          : 'Seret & lepas atau pilih banyak nota PDF/gambar'}
                      </span>
                      <input
                        ref={lpjMultiInputRef}
                        id="lpj-files-input"
                        type="file"
                        multiple
                        accept=".pdf,image/*"
                        onChange={(e) => {
                          handleAddLpjFiles(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </div>
                    {lpjSelectedFiles.length > 0 && (
                      <div className="max-h-24 overflow-y-auto space-y-1">
                        {lpjSelectedFiles.map((f, idx) => (
                          <div
                            key={`${f.name}-${idx}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-surface-muted border border-line text-xs"
                          >
                            <span className="truncate">{idx + 1}. {f.name}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveLpjFile(idx)}
                              className="text-danger-text font-bold shrink-0 cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {!isProcGoods && submitDeficitPreview > 0 && (
                    <div className="p-2.5 rounded-[var(--radius-control)] bg-success-bg border border-success-border text-xs text-success-text font-semibold tabular-nums">
                      Defisit <b className="tabular-nums">{formatIDR(submitDeficitPreview)}</b> akan otomatis diterbitkan sebagai Reimburse setelah disetujui Accounting.
                    </div>
                  )}

                  {!isProcGoods && submitRefundPreview > 0 && (
                    <div className="p-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border space-y-2.5 text-xs">
                      <div className="text-xs text-warning-text font-bold tabular-nums">
                        Sisa Wajib Dikembalikan: <span className="tabular-nums">{formatIDR(submitRefundPreview)}</span>
                      </div>
                      <SingleFileDropzone
                        id="lpj-refund-proof-input"
                        label="Bukti Transfer Pengembalian Sisa Dana *"
                        file={lpjRefundFile}
                        existingFileName={expense.lpjRefundProofFile}
                        onSelectFile={setLpjRefundFile}
                      />
                      <input
                        id="lpj-refund-ref-input"
                        type="text"
                        value={lpjRefundRef}
                        onChange={(e) => setLpjRefundRef(e.target.value)}
                        placeholder="No. Referensi Transfer (opsional)"
                        className="w-full px-3 py-1.5 rounded-lg border border-warning-border bg-surface text-xs"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={lpjNote}
                    onChange={(e) => setLpjNote(e.target.value)}
                    placeholder="Keterangan realisasi..."
                    className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface-muted text-xs"
                  />

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLpjSend()}
                    className="w-full px-4 py-2.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Mengirim...' : isProcGoods ? `Kirim LPJ ${procLpjMode} ke Accounting` : 'Kirim LPJ ke Accounting'}
                  </button>
                </div>
              )}

              {canVerifyLpj && (
                <div className="pt-3 border-t border-line space-y-2.5">
                  <div className="text-xs font-bold text-ink">
                    Verifikasi Accounting ({activeUser.name})
                  </div>
                  <div>
                    <label htmlFor="acc-verified-realized" className="block text-xs font-semibold text-ink-muted mb-1">
                      Realisasi Terverifikasi (Rp)
                    </label>
                    <input
                      id="acc-verified-realized"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={verifiedRealizedInput}
                      onChange={(e) => setVerifiedRealizedInput(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-base sm:text-xs font-bold tabular-nums"
                    />
                  </div>
                  {verifiedDeficitPreview > 0 && (
                    <div className="p-2.5 rounded-[var(--radius-control)] bg-success-bg border border-success-border text-xs font-semibold text-success-text tabular-nums">
                      Defisit terverifikasi <b className="tabular-nums">{formatIDR(verifiedDeficitPreview)}</b> &rarr; Auto-Reimburse diterbitkan ke Finance.
                    </div>
                  )}
                  {verifiedRefundPreview > 0 && (
                    <div className="p-2.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs font-semibold text-warning-text tabular-nums">
                      Sisa dikembalikan: <b className="tabular-nums">{formatIDR(verifiedRefundPreview)}</b>.{' '}
                      {refundProofAttached
                        ? `Bukti TF (${expense.lpjRefundProofFile}) terlampir.`
                        : 'Belum ada bukti TF — status akan menjadi Menunggu Pengembalian Sisa hingga pemohon mengunggah bukti transfer.'}
                    </div>
                  )}
                  <input
                    type="text"
                    value={accountingNote}
                    onChange={(e) => setAccountingNote(e.target.value)}
                    placeholder="Catatan verifikasi / revisi..."
                    className="w-full px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface-muted text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => {
                        if (onRequestConfirm) {
                          onRequestConfirm({
                            variant: verifiedNeedsRefundProof ? 'warning' : 'success',
                            title: verifiedNeedsRefundProof
                              ? 'Minta Pengembalian Sisa Dana?'
                              : verifiedDeficitPreview > 0
                                ? 'Setujui LPJ & Terbitkan Reimburse?'
                                : 'Setujui LPJ Realisasi?',
                            description: verifiedNeedsRefundProof
                              ? `LPJ belum disetujui penuh karena belum ada bukti transfer pengembalian sisa ${formatIDR(verifiedRefundPreview)}. Pemohon akan diminta mentransfer sisa dan mengunggah bukti TF.`
                              : verifiedDeficitPreview > 0
                                ? 'LPJ akan disetujui dan pengajuan Reimburse otomatis dibuat untuk Finance.'
                                : 'Menyetujui LPJ menandakan bukti pertanggungjawaban dan nota sudah valid.',
                            confirmLabel: verifiedNeedsRefundProof
                              ? 'Ya, Minta Pengembalian Sisa'
                              : verifiedDeficitPreview > 0
                                ? 'Ya, Setujui & Terbitkan Reimburse'
                                : 'Ya, Setujui LPJ',
                            summaryItems: [
                              { label: 'No. Form', value: expense.formNumber },
                              { label: 'Pemohon', value: expense.requester },
                              { label: exemptAllowanceTotal > 0 ? 'Dasar Wajib LPJ' : 'Dana Diterima', value: formatIDR(lpjBaseAmount) },
                              {
                                label: 'Realisasi Terverifikasi',
                                value: formatIDR(parsedVerifiedRealized),
                                highlight: verifiedDeficitPreview === 0 && verifiedRefundPreview === 0
                              },
                              ...(verifiedDeficitPreview > 0
                                ? [{ label: 'Auto-Reimburse ke Finance', value: formatIDR(verifiedDeficitPreview), highlight: true }]
                                : []),
                              ...(verifiedRefundPreview > 0
                                ? [{ label: 'Sisa Wajib Dikembalikan', value: formatIDR(verifiedRefundPreview), highlight: true }]
                                : [])
                            ],
                            noteLabel: verifiedNeedsRefundProof ? 'Instruksi Pengembalian (Opsional)' : 'Catatan Accounting (Opsional)',
                            defaultNote: accountingNote,
                            onConfirm: (note) => onVerifyLpj(expense.id, 'Disetujui Accounting', note, parsedVerifiedRealized)
                          });
                        } else {
                          onVerifyLpj(expense.id, 'Disetujui Accounting', accountingNote, parsedVerifiedRealized);
                        }
                      }}
                      className={`px-3 py-2 rounded-[var(--radius-control)] text-white text-xs font-bold cursor-pointer ${
                        verifiedNeedsRefundProof
                          ? 'bg-warning hover:opacity-90'
                          : 'bg-info hover:opacity-90'
                      }`}
                    >
                      {verifiedNeedsRefundProof ? 'Minta Pengembalian' : 'Setujui LPJ'}
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => {
                        if (onRequestConfirm) {
                          onRequestConfirm({
                            variant: 'warning',
                            title: 'Kembalikan LPJ untuk Revisi?',
                            description: 'Pemohon akan diminta mengunggah ulang atau memperbaiki bukti nota LPJ.',
                            confirmLabel: 'Kembalikan untuk Revisi',
                            requireNote: true,
                            noteLabel: 'Catatan Perbaikan / Revisi',
                            notePlaceholder: 'Sebutkan bagian nota / LPJ yang perlu diperbaiki...',
                            defaultNote: accountingNote,
                            onConfirm: (note) => onVerifyLpj(expense.id, 'Perlu Revisi', note, parsedVerifiedRealized)
                          });
                        } else {
                          onVerifyLpj(expense.id, 'Perlu Revisi', accountingNote, parsedVerifiedRealized);
                        }
                      }}
                      className="px-3 py-2 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text hover:bg-danger-bg text-xs font-bold cursor-pointer"
                    >
                      Revisi LPJ
                    </motion.button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Dangerous Action: Cancel Expense (only when Menunggu Approval & owner) */}
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                if (onRequestConfirm) {
                  onRequestConfirm({
                    variant: 'danger',
                    title: 'Batalkan Pengajuan Dana?',
                    description: 'Pengajuan yang dibatalkan tidak dapat diajukan kembali dengan nomor form ini.',
                    confirmLabel: 'Ya, Batalkan Pengajuan',
                    summaryItems: [
                      { label: 'No. Form', value: expense.formNumber },
                      { label: 'Keperluan', value: expense.title },
                      {
                        label: 'Total Bersih',
                        value: isWaitingTotalNominal ? 'Menunggu nominal' : formatIDR(totals.net),
                        highlight: true
                      }
                    ],
                    onConfirm: () => onCancelExpense(expense.id)
                  });
                } else {
                  onCancelExpense(expense.id);
                }
              }}
              className={`${mobileTab === 'rincian' ? 'block' : 'hidden sm:block'} w-full min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-[var(--radius-card)] border border-danger-border bg-surface hover:bg-danger-bg text-danger-text text-xs font-bold cursor-pointer transition-colors`}
            >
              Batalkan Pengajuan
            </button>
          )}
        </aside>
      </div>

      {/* Mobile (<640px) Sticky Approver Bar — ONLY for active-layer pending approver, NO swipe */}
      {canApproveNow && pendingLayer && (
        <>
          <div className="h-24 sm:hidden" aria-hidden="true" />
          <div
            data-mobile-approver-bar="true"
            className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-line px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
          >
            <div className="text-xs font-semibold text-ink-muted mb-2 truncate">
              Otorisasi Layer {pendingLayer.layer} · <span className="text-ink">{pendingLayer.role}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMobileApprovalSheet('reject')}
                className="min-h-[48px] px-4 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text hover:bg-danger-bg active:bg-danger-bg text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>Tolak</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileApprovalSheet('approve')}
                className="min-h-[48px] px-4 rounded-[var(--radius-control)] bg-success hover:opacity-90 active:opacity-90 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Setujui</span>
              </button>
            </div>
          </div>

          <MobileApprovalSheet
            mode={mobileApprovalSheet}
            formNumber={expense.formNumber}
            title={expense.title}
            requester={expense.requester}
            division={expense.division}
            layer={pendingLayer.layer}
            role={pendingLayer.role}
            totalNet={totals.net}
            isWaitingTotalNominal={isWaitingTotalNominal}
            defaultNote={approvalNote}
            onClose={() => setMobileApprovalSheet(null)}
            onConfirm={(decision, note) => onProcessApproval(expense.id, decision, note)}
          />
        </>
      )}

      {/* Mobile (<640px) Sticky Simple Disbursement Bar — ONLY for eligible Pembayaran Supplier */}
      {canDisburseNow && useSimpleDisbursement && !canApproveNow && (
        <>
          <div className="h-28 sm:hidden" aria-hidden="true" />
          <div
            data-mobile-simple-disburse-bar="true"
            className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-line px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
          >
            {!simpleProofFile && (
              <div className="text-xs text-ink-muted mb-2">
                Unggah bukti transfer untuk mengaktifkan tombol konfirmasi.
              </div>
            )}
            <div className={`grid gap-2.5 ${onHoldFinance ? 'grid-cols-[auto_1fr]' : 'grid-cols-1'}`}>
              {onHoldFinance && (
                <button
                  type="button"
                  aria-pressed={showHoldForm}
                  onClick={handleToggleHoldFromMobileBar}
                  className="min-h-[44px] px-4 rounded-[var(--radius-control)] border border-warning-border bg-warning-bg hover:opacity-90 active:opacity-90 text-warning-text text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-opacity"
                >
                  <PauseCircle className="w-4 h-4 shrink-0" />
                  <span>{showHoldForm ? 'Tutup Hold' : 'Hold'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={busy || !canConfirmSimplePay}
                onClick={handleSimpleDisburse}
                className="min-h-[44px] px-4 rounded-[var(--radius-control)] bg-info hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-sm font-bold inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                {busy ? 'Memproses...' : 'Konfirmasi pencairan'}
              </button>
            </div>
          </div>
        </>
      )}

      <DocumentPreviewModal
        open={previewModalState.open}
        documents={previewDocuments}
        initialIndex={previewModalState.index}
        onClose={() => setPreviewModalState((p) => ({ ...p, open: false }))}
      />
      <DocumentPreviewModal
        open={simplePreviewOpen && simpleProofPreviewDocs.length > 0}
        documents={simpleProofPreviewDocs}
        initialIndex={0}
        onClose={() => setSimplePreviewOpen(false)}
      />
    </div>
  );
};
