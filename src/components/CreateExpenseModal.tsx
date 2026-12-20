import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { InteractiveConfirmState } from './InteractiveConfirmModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import {
  DEFAULT_BANKS,
  DEFAULT_REGIONALS,
  LOCK_REQUESTER_TO_LOGIN_USER,
  PERDIN_FINANCE_BOOKING_CATEGORIES,
  SUPPLIER_PAYMENT_TYPES,
  type ApprovalMatrixLayer,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type Expense,
  type ExpenseItem,
  type PerdinGradePolicy,
  type SnackParticipant,
  type SupplierChargeItem,
  type UploadedFileEntry,
  type UserAccount
} from '../types/expense';
import {
  applyExpenseEditAndResetApproval,
  buildApprovalChainForRequest,
  buildDuplicateExpenseDraft,
  buildPerdinAllowanceItems,
  calculateExpenseTotals,
  calculatePerdinSopSummary,
  evaluatePerdinSopCompliance,
  formatIDR,
  generateNextFormNumber,
  getLocalTodayDateStr,
  terbilang
} from '../utils/expenseLogic';
import {
  buildPreviewDocumentFromUploadedEntry,
  formatFileSize,
  processMultipleUploadedFiles,
  type PreviewDocumentItem
} from '../utils/mediaUtils';
import {
  CREATE_EXPENSE_METADATA_ERROR_KEYS,
  formatMobileMetadataSummary,
  getCreateExpenseErrorTargets,
  getCreateExpenseMissingCounts,
  getSectionStatusLabel,
  type CreateExpenseSectionKey
} from '../utils/createExpenseHelpers';

interface CreateExpenseModalProps {
  open: boolean;
  mode?: 'create' | 'duplicate' | 'edit';
  sourceExpense?: Expense | null;
  onClose: () => void;
  onSubmitExpense: (exp: Expense) => void;
  onUpdateExpense?: (exp: Expense) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onRequestConfirm?: (opts: Omit<InteractiveConfirmState, 'open'>) => void;
  activeUser: UserAccount;
  users: UserAccount[];
  allowedUnits: string[];
  activeUnit: string;
  departments: string[];
  subDivisions: Record<string, string[]>;
  regionals: string[];
  bankOptions: string[];
  onAddBankOption: (bankName: string) => void;
  existingExpenses: Expense[];
  approvalMatrix: ApprovalMatrixLayer[];
  divisionApprovalRules: DivisionApprovalRule[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures: Record<string, DivisionStructureConfig>;
  perdinPolicy: PerdinGradePolicy[];
}

const INPUT_BASE =
  'w-full min-h-[44px] sm:min-h-0 sm:h-[42px] px-3 rounded-[var(--radius-control)] border bg-surface text-base sm:text-xs text-ink outline-none transition-colors';
const INPUT_NORMAL =
  'border-line-strong focus:border-info focus:ring-2 focus:ring-info/20';
const INPUT_ERROR =
  'border-danger ring-2 ring-danger/20 focus:border-danger';

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

function useKeyboardInset(enabled: boolean): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) {
      setInset(0);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const next = Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height)));
      setInset(next > 60 ? next : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [enabled]);

  return inset;
}

export const CreateExpenseModal: React.FC<CreateExpenseModalProps> = ({
  open,
  mode = 'create',
  sourceExpense = null,
  onClose,
  onSubmitExpense,
  onUpdateExpense,
  onShowToast,
  onRequestConfirm,
  activeUser,
  users,
  allowedUnits,
  activeUnit,
  departments,
  subDivisions,
  regionals,
  bankOptions,
  onAddBankOption,
  existingExpenses,
  approvalMatrix,
  divisionApprovalRules,
  divisionStructure,
  subDivisionStructures,
  perdinPolicy
}) => {
  const effectiveBankList = useMemo(() => (bankOptions.length ? bankOptions : DEFAULT_BANKS), [bankOptions]);
  const [unitType, setUnitType] = useState<string>(allowedUnits[0] || 'Pengajuan Dana');
  const [requester, setRequester] = useState<string>(activeUser.name);
  const [beneficiaryId, setBeneficiaryId] = useState<string>('');
  const [date, setDate] = useState<string>(getLocalTodayDateStr());
  const [time, setTime] = useState<string>(new Date().toTimeString().slice(0, 5));
  const [division, setDivision] = useState<string>(activeUser.department || departments[0] || '');
  const [subDivision, setSubDivision] = useState<string>(activeUser.subDivision || '');
  const [regional, setRegional] = useState<string>(regionals[0] || DEFAULT_REGIONALS[0]);
  const [title, setTitle] = useState<string>('');
  const [isUrgent, setIsUrgent] = useState<boolean>(false);
  const [isTaxBorneByCompany, setIsTaxBorneByCompany] = useState<boolean>(false);

  // Items
  const [items, setItems] = useState<ExpenseItem[]>([
    { desc: '', qty: 1, price: 0, isTaxablePph: true, disbursed: false }
  ]);

  // Perdin Calculator State
  const [perdinDest, setPerdinDest] = useState<string>('');
  const [perdinCategory, setPerdinCategory] = useState<string>('60_100_no');
  const [perdinDays, setPerdinDays] = useState<number>(1);
  const [perdinNights, setPerdinNights] = useState<number>(0);
  const [perdinPeople, setPerdinPeople] = useState<{ name: string; gradeIdx: number }[]>([
    { name: activeUser.name, gradeIdx: 0 }
  ]);
  const [perdinBookingCategory, setPerdinBookingCategory] = useState<string>(
    PERDIN_FINANCE_BOOKING_CATEGORIES[0]
  );
  const [perdinBookingDesc, setPerdinBookingDesc] = useState<string>('');

  // Snack Meeting State
  const [snackTotal, setSnackTotal] = useState<number>(0);
  const [snackNotes, setSnackNotes] = useState<string>('');
  const [snackParticipants, setSnackParticipants] = useState<SnackParticipant[]>([
    { name: activeUser.name, division: activeUser.department || '', signature: 'Hadir' }
  ]);

  // Payment & Taxes
  const [disburseMethod, setDisburseMethod] = useState<'Transfer' | 'Cash'>('Transfer');
  const [bank, setBank] = useState<string>(effectiveBankList[0] || 'BCA');
  const [addingCustomBank, setAddingCustomBank] = useState<boolean>(false);
  const [customBankName, setCustomBankName] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>(activeUser.name);
  const [cashLocation, setCashLocation] = useState<string>('Kas Besar Kantor Pusat');
  const [cashReceiver, setCashReceiver] = useState<string>(activeUser.name);
  const [hasPpn, setHasPpn] = useState<boolean>(false);
  const [pphRate, setPphRate] = useState<number>(0);

  // Supplier Options
  const [supplierName, setSupplierName] = useState<string>('');
  const [supplierPoNumber, setSupplierPoNumber] = useState<string>('');
  const [supplierPaymentType, setSupplierPaymentType] = useState<string>(SUPPLIER_PAYMENT_TYPES[0]);
  const [supplierPaymentMode, setSupplierPaymentMode] = useState<'full' | 'percentage'>('full');
  const [supplierPaymentPercentage, setSupplierPaymentPercentage] = useState<number>(30);
  const [supplierCbdEstimatedDeliveryDate, setSupplierCbdEstimatedDeliveryDate] = useState<string>('');
  const [supplierCbdDeliveryNote, setSupplierCbdDeliveryNote] = useState<string>('');
  const [supplierAdditionalFees, setSupplierAdditionalFees] = useState<SupplierChargeItem[]>([]);
  const [supplierDeductions, setSupplierDeductions] = useState<SupplierChargeItem[]>([]);

  // Attachment (> 5 files supported) + Drag & Drop
  const [attachmentFiles, setAttachmentFiles] = useState<UploadedFileEntry[]>([]);
  const [attachmentLoading, setAttachmentLoading] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [previewState, setPreviewState] = useState<{ open: boolean; index: number }>({ open: false, index: 0 });

  // Validation errors & field refs for smooth scroll-to-error
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});

  // Mobile (<640px) accordion, bottom sheets, keyboard inset & submit lock
  const isMobile = useIsMobileViewport();
  const keyboardInset = useKeyboardInset(open && isMobile);
  const [openSections, setOpenSections] = useState<Record<CreateExpenseSectionKey, boolean>>({
    info: true,
    items: false,
    disbursement: false
  });
  const [metaSheetOpen, setMetaSheetOpen] = useState(false);
  const [summarySheetOpen, setSummarySheetOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitTimerRef = useRef<number | null>(null);
  const [resetSeq, setResetSeq] = useState(0);
  const [baselineSnapshot, setBaselineSnapshot] = useState('');

  const registerFieldRef = (key: string) => (el: HTMLElement | null) => {
    fieldRefs.current[key] = el;
  };

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const attachmentPreviewDocs = useMemo(
    () =>
      attachmentFiles
        .map((f, idx) => buildPreviewDocumentFromUploadedEntry(f, 'Lampiran User', idx))
        .filter((d): d is PreviewDocumentItem => Boolean(d)),
    [attachmentFiles]
  );

  const isEditMode = mode === 'edit' && Boolean(sourceExpense);
  const isDuplicateMode = mode === 'duplicate' && Boolean(sourceExpense);

  const availableSubDivisions = useMemo(() => {
    const list = subDivisions[division] || [];
    if (subDivision && !list.includes(subDivision)) {
      return [...list, subDivision];
    }
    return list;
  }, [subDivisions, division, subDivision]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setIsDragOver(false);
    setOpenSections({ info: true, items: false, disbursement: false });
    setMetaSheetOpen(false);
    setSummarySheetOpen(false);
    setIsSubmitting(false);
    if (submitTimerRef.current) {
      window.clearTimeout(submitTimerRef.current);
      submitTimerRef.current = null;
    }

    if (mode === 'edit' && sourceExpense) {
      setUnitType(sourceExpense.type);
      setRequester(sourceExpense.requester);
      setBeneficiaryId(sourceExpense.beneficiaryId || '');
      setDate(sourceExpense.date || getLocalTodayDateStr());
      setTime(sourceExpense.time || new Date().toTimeString().slice(0, 5));
      setDivision(sourceExpense.division || activeUser.department || departments[0] || '');
      setSubDivision(sourceExpense.subDivision || '');
      setRegional(sourceExpense.regional || regionals[0] || DEFAULT_REGIONALS[0]);
      setTitle(sourceExpense.title || '');
      setIsUrgent(Boolean(sourceExpense.isUrgent));
      setIsTaxBorneByCompany(Boolean(sourceExpense.isTaxBorneByCompany));
      setItems(
        sourceExpense.items && sourceExpense.items.length > 0
          ? sourceExpense.items.map((it) => ({ ...it, disbursed: false }))
          : [{ desc: '', qty: 1, price: 0, isTaxablePph: true, disbursed: false }]
      );
      if (sourceExpense.type === 'Pengajuan Snack Meeting') {
        const snackVal = calculateExpenseTotals(sourceExpense).net;
        setSnackTotal(snackVal);
        setSnackNotes(sourceExpense.items?.[0]?.desc || '');
        setSnackParticipants(
          sourceExpense.snackParticipants && sourceExpense.snackParticipants.length > 0
            ? sourceExpense.snackParticipants.map((p) => ({ ...p }))
            : [{ name: sourceExpense.requester, division: sourceExpense.division || '', signature: 'Hadir' }]
        );
      } else {
        setSnackTotal(0);
        setSnackNotes('');
        setSnackParticipants([{ name: activeUser.name, division: activeUser.department || '', signature: 'Hadir' }]);
      }
      setDisburseMethod(sourceExpense.disburseMethod === 'Cash' ? 'Cash' : 'Transfer');
      setBank(sourceExpense.bank || effectiveBankList[0] || 'BCA');
      setAddingCustomBank(false);
      setCustomBankName('');
      setAccountNumber(sourceExpense.accountNumber || '');
      setAccountName(sourceExpense.accountName || sourceExpense.requester || '');
      setCashLocation(sourceExpense.cashLocation || 'Kas Besar Kantor Pusat');
      setCashReceiver(sourceExpense.cashReceiver || sourceExpense.requester || '');
      setHasPpn(Boolean(sourceExpense.hasPpn));
      setPphRate(Number(sourceExpense.pphRate) || 0);
      setSupplierName(sourceExpense.supplierName || '');
      setSupplierPoNumber(sourceExpense.supplierPoNumber || '');
      setSupplierPaymentType(sourceExpense.supplierPaymentType || SUPPLIER_PAYMENT_TYPES[1]);
      setSupplierPaymentMode(sourceExpense.supplierPaymentMode === 'percentage' ? 'percentage' : 'full');
      setSupplierPaymentPercentage(sourceExpense.supplierPaymentPercentage ?? 100);
      setSupplierCbdEstimatedDeliveryDate(sourceExpense.supplierCbdEstimatedDeliveryDate || '');
      setSupplierCbdDeliveryNote(sourceExpense.supplierCbdDeliveryNote || '');
      setSupplierAdditionalFees((sourceExpense.supplierAdditionalFees || []).map((f) => ({ ...f })));
      setSupplierDeductions((sourceExpense.supplierDeductions || []).map((d) => ({ ...d })));
      if (Array.isArray(sourceExpense.attachmentFiles) && sourceExpense.attachmentFiles.length > 0) {
        setAttachmentFiles(sourceExpense.attachmentFiles.map((f) => ({ ...f })));
      } else if (sourceExpense.attachment) {
        setAttachmentFiles([
          {
            id: 'ATT-LEGACY-0',
            fileName: sourceExpense.attachment,
            fileType: sourceExpense.attachmentType || '',
            dataUrl: sourceExpense.attachmentDataUrl || '',
            pages: sourceExpense.attachmentPages || (sourceExpense.attachmentDataUrl ? [sourceExpense.attachmentDataUrl] : [])
          }
        ]);
      } else {
        setAttachmentFiles([]);
      }
      setPerdinBookingDesc('');
      setResetSeq((n) => n + 1);
      return;
    }

    if (mode === 'duplicate' && sourceExpense) {
      const draft = buildDuplicateExpenseDraft(sourceExpense);
      setUnitType(draft.type || allowedUnits[0] || 'Pengajuan Dana');
      setRequester(activeUser.name);
      setBeneficiaryId(draft.beneficiaryId || '');
      setDate(draft.date || getLocalTodayDateStr());
      setTime(draft.time || new Date().toTimeString().slice(0, 5));
      setDivision(draft.division || activeUser.department || departments[0] || '');
      setSubDivision(draft.subDivision || '');
      setRegional(draft.regional || regionals[0] || DEFAULT_REGIONALS[0]);
      setTitle(draft.title || '');
      setIsUrgent(Boolean(draft.isUrgent));
      setIsTaxBorneByCompany(Boolean(draft.isTaxBorneByCompany));
      setItems(
        draft.items && draft.items.length > 0
          ? draft.items
          : [{ desc: '', qty: 1, price: 0, isTaxablePph: true, disbursed: false }]
      );
      if (draft.type === 'Pengajuan Snack Meeting') {
        const snackVal = calculateExpenseTotals(sourceExpense).net;
        setSnackTotal(snackVal);
        setSnackNotes(sourceExpense.items?.[0]?.desc || '');
        setSnackParticipants(
          draft.snackParticipants && draft.snackParticipants.length > 0
            ? draft.snackParticipants
            : [{ name: activeUser.name, division: draft.division || '', signature: 'Hadir' }]
        );
      } else {
        setSnackTotal(0);
        setSnackNotes('');
        setSnackParticipants([{ name: activeUser.name, division: activeUser.department || '', signature: 'Hadir' }]);
      }
      setDisburseMethod(draft.disburseMethod === 'Cash' ? 'Cash' : 'Transfer');
      setBank(draft.bank || effectiveBankList[0] || 'BCA');
      setAddingCustomBank(false);
      setCustomBankName('');
      setAccountNumber(draft.accountNumber || '');
      setAccountName(draft.accountName || activeUser.name);
      setCashLocation(draft.cashLocation || 'Kas Besar Kantor Pusat');
      setCashReceiver(draft.cashReceiver || activeUser.name);
      setHasPpn(Boolean(draft.hasPpn));
      setPphRate(Number(draft.pphRate) || 0);
      setSupplierName(draft.supplierName || '');
      setSupplierPoNumber(draft.supplierPoNumber || '');
      setSupplierPaymentType(draft.supplierPaymentType || SUPPLIER_PAYMENT_TYPES[1]);
      setSupplierPaymentMode(draft.supplierPaymentMode === 'percentage' ? 'percentage' : 'full');
      setSupplierPaymentPercentage(draft.supplierPaymentPercentage ?? 100);
      setSupplierCbdEstimatedDeliveryDate(draft.supplierCbdEstimatedDeliveryDate || '');
      setSupplierCbdDeliveryNote(draft.supplierCbdDeliveryNote || '');
      setSupplierAdditionalFees((draft.supplierAdditionalFees || []).map((f) => ({ ...f })));
      setSupplierDeductions((draft.supplierDeductions || []).map((d) => ({ ...d })));
      setAttachmentFiles([]);
      setPerdinBookingDesc('');
      setResetSeq((n) => n + 1);
      return;
    }

    const defaultUnit = activeUnit !== 'ALL' && allowedUnits.includes(activeUnit) ? activeUnit : allowedUnits[0] || 'Pengajuan Dana';
    const defaultDept = activeUser.department || departments[0] || '';
    const defaultSubs = subDivisions[defaultDept] || [];
    const defaultSub =
      activeUser.subDivision && defaultSubs.includes(activeUser.subDivision)
        ? activeUser.subDivision
        : defaultSubs[0] || '';
    setUnitType(defaultUnit);
    setRequester(activeUser.name);
    setBeneficiaryId('');
    setDate(getLocalTodayDateStr());
    setTime(new Date().toTimeString().slice(0, 5));
    setDivision(defaultDept);
    setSubDivision(defaultSub);
    setRegional(regionals[0] || DEFAULT_REGIONALS[0]);
    setTitle('');
    setIsUrgent(false);
    setIsTaxBorneByCompany(false);
    setItems([{ desc: '', qty: 1, price: 0, isTaxablePph: true, disbursed: false }]);
    setPerdinDest('');
    setPerdinCategory('60_100_no');
    setPerdinDays(1);
    setPerdinNights(0);
    setPerdinPeople([{ name: activeUser.name, gradeIdx: 0 }]);
    setPerdinBookingDesc('');
    setSnackTotal(0);
    setSnackNotes('');
    setSnackParticipants([{ name: activeUser.name, division: activeUser.department || '', signature: 'Hadir' }]);
    setDisburseMethod('Transfer');
    setBank(effectiveBankList[0] || 'BCA');
    setAddingCustomBank(false);
    setCustomBankName('');
    setAccountNumber('');
    setAccountName(activeUser.name);
    setCashLocation('Kas Besar Kantor Pusat');
    setCashReceiver(activeUser.name);
    setHasPpn(false);
    setPphRate(0);
    setSupplierName('');
    setSupplierPoNumber('');
    setSupplierPaymentType(SUPPLIER_PAYMENT_TYPES[0]);
    setSupplierPaymentMode('full');
    setSupplierPaymentPercentage(30);
    setSupplierCbdEstimatedDeliveryDate('');
    setSupplierCbdDeliveryNote('');
    setSupplierAdditionalFees([]);
    setSupplierDeductions([]);
    setAttachmentFiles([]);
    setResetSeq((n) => n + 1);
  }, [open, mode, sourceExpense?.id, activeUser, activeUnit, allowedUnits, departments, regionals]);

  useEffect(() => {
    return () => {
      if (submitTimerRef.current) {
        window.clearTimeout(submitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isMobile || (!metaSheetOpen && !summarySheetOpen)) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isMobile, metaSheetOpen, summarySheetOpen]);

  const formNumberPreview = useMemo(
    () =>
      isEditMode && sourceExpense
        ? sourceExpense.formNumber
        : generateNextFormNumber(unitType, division, regional, existingExpenses),
    [isEditMode, sourceExpense, unitType, division, regional, existingExpenses]
  );

  const perdinSummary = useMemo(
    () =>
      calculatePerdinSopSummary({
        people: perdinPeople,
        policy: perdinPolicy,
        category: perdinCategory,
        days: perdinDays,
        nights: perdinNights
      }),
    [perdinPeople, perdinPolicy, perdinCategory, perdinDays, perdinNights]
  );

  const isSnack = unitType === 'Pengajuan Snack Meeting';
  const isPerdin = unitType === 'Pengajuan Perjalanan Dinas';
  const isDana = unitType === 'Pengajuan Dana';
  const isSup = unitType === 'Pembayaran Supplier';
  const isProc = unitType === 'Pengajuan Pengadaan Barang';

  const isCbdPayment = isSup && supplierPaymentType === 'Pembayaran Dimuka (CBD)';
  const canUsePercentagePayment =
    isSup && (supplierPaymentType === 'Uang Muka (DP)' || supplierPaymentType === 'Pelunasan');
  const showPphColumn = isDana || isProc || isSup;

  const totals = useMemo(() => {
    if (isSnack) {
      const dpp = Math.max(0, snackTotal);
      return {
        dpp,
        taxablePphDpp: dpp,
        ppn: 0,
        pph: 0,
        additionalFeesTotal: 0,
        deductionsTotal: 0,
        contractTotal: dpp,
        paymentPercentage: 100,
        isPercentageMode: false,
        net: dpp
      };
    }
    return calculateExpenseTotals({
      items,
      hasPpn,
      pphRate,
      supplierPaymentType: isSup ? supplierPaymentType : undefined,
      supplierPaymentMode: canUsePercentagePayment ? supplierPaymentMode : 'full',
      supplierPaymentPercentage: canUsePercentagePayment ? supplierPaymentPercentage : 100,
      supplierAdditionalFees: isSup ? supplierAdditionalFees : [],
      supplierDeductions: isSup ? supplierDeductions : []
    });
  }, [
    isSnack,
    isSup,
    canUsePercentagePayment,
    snackTotal,
    items,
    hasPpn,
    pphRate,
    supplierPaymentType,
    supplierPaymentMode,
    supplierPaymentPercentage,
    supplierAdditionalFees,
    supplierDeductions
  ]);

  const perdinSopCompliance = useMemo(
    () => evaluatePerdinSopCompliance(items, perdinSummary),
    [items, perdinSummary]
  );
  const perdinOverLimit = isPerdin && perdinSopCompliance.isOverLimit;
  const highestPerdinGradeIdx = useMemo(
    () => perdinPeople.reduce((m, p) => Math.max(m, p.gradeIdx), -1),
    [perdinPeople]
  );

  const previewChain = useMemo(
    () =>
      buildApprovalChainForRequest({
        unitType,
        netAmount: totals.net,
        isUrgent,
        pphRate: isSnack ? 0 : pphRate,
        isOverLimit: perdinOverLimit,
        division,
        subDivision,
        isTaxBorneByCompany,
        requesterName: requester,
        beneficiaryId,
        highestPerdinGradeIdx,
        users,
        activeUser,
        approvalMatrix,
        divisionApprovalRules,
        divisionStructure,
        subDivisionStructures
      }),
    [
      unitType,
      totals.net,
      isUrgent,
      isSnack,
      pphRate,
      perdinOverLimit,
      division,
      subDivision,
      isTaxBorneByCompany,
      requester,
      beneficiaryId,
      highestPerdinGradeIdx,
      users,
      activeUser,
      approvalMatrix,
      divisionApprovalRules,
      divisionStructure,
      subDivisionStructures
    ]
  );

  const handleDivisionChange = (nextDiv: string) => {
    setDivision(nextDiv);
    clearError('division');
    const nextSubs = subDivisions[nextDiv] || [];
    setSubDivision(nextSubs[0] || '');
  };

  const handleBeneficiaryChange = (id: string) => {
    setBeneficiaryId(id);
    const benUser = id ? users.find((u) => u.id === id) : null;
    if (benUser) {
      if (benUser.department && departments.includes(benUser.department)) {
        setDivision(benUser.department);
        const deptSubs = subDivisions[benUser.department] || [];
        if (benUser.subDivision && deptSubs.includes(benUser.subDivision)) {
          setSubDivision(benUser.subDivision);
        } else {
          setSubDivision(deptSubs[0] || '');
        }
      }
      setAccountName(benUser.name);
      setCashReceiver(benUser.name);
    } else {
      setAccountName(activeUser.name);
      setCashReceiver(activeUser.name);
    }
  };

  const ingestAttachmentFiles = async (selectedFiles: FileList | File[]) => {
    if (!selectedFiles || selectedFiles.length === 0) return;
    setAttachmentLoading(true);
    try {
      const processedList = await processMultipleUploadedFiles(selectedFiles, 6);
      setAttachmentFiles((prev) => [...prev, ...processedList]);
      const totalPages = processedList.reduce((s, f) => s + (f.pages?.length || 0), 0);
      onShowToast(`${processedList.length} file lampiran ditambahkan (${totalPages} halaman).`, 'success');
    } catch {
      onShowToast('Sebagian file hanya tersimpan sebagai referensi nama file.', 'info');
    } finally {
      setAttachmentLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;
    await ingestAttachmentFiles(selectedFiles);
    e.target.value = '';
  };

  const handleDropFiles = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      await ingestAttachmentFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveAttachmentFile = (idx: number) => {
    setAttachmentFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyPerdinToItems = () => {
    const nextItems = buildPerdinAllowanceItems({
      destination: perdinDest,
      people: perdinPeople,
      policy: perdinPolicy,
      category: perdinCategory,
      days: perdinDays,
      nights: perdinNights
    });
    if (nextItems.length === 0) {
      onShowToast('Isi minimal 1 Hari Tugas atau 1 Malam Menginap untuk menerapkan plafon Perdin.', 'warning');
      return;
    }
    const preservedExtras = items.filter(
      (it) =>
        it.desc.trim() &&
        !/uang\s*saku|uang\s*makan/i.test(it.desc)
    );
    setItems([...nextItems, ...preservedExtras]);
    clearError('items');
    onShowToast('Perhitungan plafon Perdin diterapkan ke item pengajuan.', 'success');
  };

  const handleAddPerdinFinanceBookingItem = (categoryOverride?: string) => {
    const cat = categoryOverride || perdinBookingCategory;
    const detailText = perdinBookingDesc.trim();
    const destHint = perdinDest.trim();
    const label = detailText
      ? `${cat}: ${detailText}`
      : destHint
        ? `${cat} (${destHint})`
        : `${cat} — Diproses Tim Finance`;
    const newRow: ExpenseItem = {
      desc: label,
      qty: 1,
      price: 0,
      isTaxablePph: false,
      noNominalFinance: true,
      financeBookingCategory: cat,
      disbursed: false
    };
    setItems((prev) => {
      const cleaned = prev.filter((x) => x.desc.trim() || Number(x.price) > 0 || x.noNominalFinance);
      return [...cleaned, newRow];
    });
    clearError('items');
    setPerdinBookingDesc('');
    onShowToast(`Kebutuhan "${cat}" (tanpa nominal, diproses Finance) ditambahkan ke rincian item.`, 'success');
  };

  const pphLabelMap: Record<string, string> = {
    '0': 'Tanpa Potongan PPh',
    '0.025': 'Potongan PPh 21 — NPWP (2,5%)',
    '0.03': 'Potongan PPh 21 — Non-NPWP (3%)',
    '0.02': 'Potongan PPh 23 — Jasa (2%)',
    '0.1': 'Potongan PPh 4(2) — Sewa (10%)'
  };

  const handleSaveCustomBank = () => {
    const clean = customBankName.trim();
    if (!clean) {
      onShowToast('Masukkan nama bank tujuan terlebih dahulu.', 'warning');
      return;
    }
    const existingMatch = effectiveBankList.find((b) => b.toLowerCase() === clean.toLowerCase());
    if (existingMatch) {
      setBank(existingMatch);
      setAddingCustomBank(false);
      setCustomBankName('');
      onShowToast(`Bank "${existingMatch}" sudah ada dan dipilih.`, 'info');
      return;
    }
    onAddBankOption(clean);
    setBank(clean);
    setAddingCustomBank(false);
    setCustomBankName('');
  };

  const formSnapshot = useMemo(
    () =>
      JSON.stringify({
        unitType,
        requester,
        beneficiaryId,
        date,
        time,
        division,
        subDivision,
        regional,
        title,
        isUrgent,
        isTaxBorneByCompany,
        items,
        snackTotal,
        snackNotes,
        snackParticipants,
        disburseMethod,
        bank,
        accountNumber,
        accountName,
        cashLocation,
        cashReceiver,
        hasPpn,
        pphRate,
        supplierName,
        supplierPoNumber,
        supplierPaymentType,
        supplierPaymentMode,
        supplierPaymentPercentage,
        supplierCbdEstimatedDeliveryDate,
        supplierCbdDeliveryNote,
        supplierAdditionalFees,
        supplierDeductions,
        attachmentNames: attachmentFiles.map((f) => f.fileName)
      }),
    [
      unitType,
      requester,
      beneficiaryId,
      date,
      time,
      division,
      subDivision,
      regional,
      title,
      isUrgent,
      isTaxBorneByCompany,
      items,
      snackTotal,
      snackNotes,
      snackParticipants,
      disburseMethod,
      bank,
      accountNumber,
      accountName,
      cashLocation,
      cashReceiver,
      hasPpn,
      pphRate,
      supplierName,
      supplierPoNumber,
      supplierPaymentType,
      supplierPaymentMode,
      supplierPaymentPercentage,
      supplierCbdEstimatedDeliveryDate,
      supplierCbdDeliveryNote,
      supplierAdditionalFees,
      supplierDeductions,
      attachmentFiles
    ]
  );

  useEffect(() => {
    if (!open || resetSeq === 0) return;
    setBaselineSnapshot(formSnapshot);
    // Capture snapshot only immediately after form initialization/reset
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resetSeq]);

  const isDirty = Boolean(baselineSnapshot && formSnapshot !== baselineSnapshot);

  const missingCounts = useMemo(
    () =>
      getCreateExpenseMissingCounts({
        requester,
        division,
        regional,
        date,
        time,
        title,
        unitType,
        isSup,
        supplierName,
        isCbdPayment,
        supplierCbdEstimatedDeliveryDate,
        canUsePercentagePayment,
        supplierPaymentMode,
        supplierPaymentPercentage,
        isSnack,
        snackTotal,
        items,
        isPerdin
      }),
    [
      requester,
      division,
      regional,
      date,
      time,
      title,
      unitType,
      isSup,
      supplierName,
      isCbdPayment,
      supplierCbdEstimatedDeliveryDate,
      canUsePercentagePayment,
      supplierPaymentMode,
      supplierPaymentPercentage,
      isSnack,
      snackTotal,
      items,
      isPerdin
    ]
  );

  const metadataSummaryText = useMemo(
    () =>
      formatMobileMetadataSummary({
        requester,
        division,
        subDivision,
        regional,
        date,
        time
      }),
    [requester, division, subDivision, regional, date, time]
  );

  const metaErrorMessages = useMemo(
    () =>
      CREATE_EXPENSE_METADATA_ERROR_KEYS.map((k) => errors[k]).filter(Boolean),
    [errors]
  );

  const toggleSection = (key: CreateExpenseSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const lockSubmitBriefly = (ms: number) => {
    setIsSubmitting(true);
    if (submitTimerRef.current) {
      window.clearTimeout(submitTimerRef.current);
    }
    submitTimerRef.current = window.setTimeout(() => {
      setIsSubmitting(false);
      submitTimerRef.current = null;
    }, ms);
  };

  const handleBackClick = () => {
    if (isMobile && isDirty && onRequestConfirm) {
      onRequestConfirm({
        variant: 'warning',
        title: 'Tinggalkan Perubahan?',
        description: 'Form pengajuan sudah berisi perubahan yang belum dikirim. Yakin ingin kembali?',
        confirmLabel: 'Ya, Kembali',
        onConfirm: onClose
      });
      return;
    }
    onClose();
  };

  const scrollToFirstError = (nextErrors: Record<string, string>) => {
    if (isMobile) {
      const targetPlan = getCreateExpenseErrorTargets(nextErrors);
      setOpenSections((prev) => ({
        info: prev.info || targetPlan.openSections.info,
        items: prev.items || targetPlan.openSections.items,
        disbursement: prev.disbursement || targetPlan.openSections.disbursement
      }));
      if (targetPlan.openMetaSheet) {
        setMetaSheetOpen(true);
      }
      if (!targetPlan.firstErrorKey) return;
      const key = targetPlan.firstErrorKey;
      window.setTimeout(() => {
        const target = fieldRefs.current[key];
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          window.setTimeout(() => {
            if ('focus' in target && typeof target.focus === 'function') {
              target.focus({ preventScroll: true });
            }
          }, 160);
        }
      }, 180);
      return;
    }

    const order = [
      'title',
      'unitType',
      'requester',
      'division',
      'regional',
      'date',
      'time',
      'supplierName',
      'supplierPct',
      'cbdEta',
      'snackTotal',
      'items'
    ];
    const firstKey = order.find((k) => Boolean(nextErrors[k])) || Object.keys(nextErrors)[0];
    if (!firstKey) return;
    const target = fieldRefs.current[firstKey];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => {
        if ('focus' in target && typeof target.focus === 'function') {
          target.focus({ preventScroll: true });
        }
      }, 200);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const nextErrors: Record<string, string> = {};

    if (!title.trim()) {
      nextErrors.title = 'Judul pengajuan wajib diisi.';
    }
    if (!unitType) {
      nextErrors.unitType = 'Pilih unit pengajuan.';
    }
    if (!requester.trim()) {
      nextErrors.requester = 'Nama penginput wajib diisi.';
    }
    if (!division) {
      nextErrors.division = 'Pilih departemen.';
    }
    if (!regional) {
      nextErrors.regional = 'Pilih regional.';
    }
    if (!date) {
      nextErrors.date = 'Tanggal wajib diisi.';
    }
    if (!time) {
      nextErrors.time = 'Jam wajib diisi.';
    }

    if (isSup && !supplierName.trim()) {
      nextErrors.supplierName = 'Nama pemasok / vendor wajib diisi.';
    }
    if (isCbdPayment && !supplierCbdEstimatedDeliveryDate) {
      nextErrors.cbdEta = 'Estimasi tanggal kirim barang (CBD) wajib diisi.';
    }
    if (canUsePercentagePayment && supplierPaymentMode === 'percentage') {
      const pct = Number(supplierPaymentPercentage) || 0;
      if (pct <= 0 || pct > 100) {
        nextErrors.supplierPct = 'Persentase harus berada di antara 1% – 100%.';
      }
    }

    let finalItems: ExpenseItem[] = [];
    let finalSnackParticipants: SnackParticipant[] = [];

    if (isSnack) {
      if (snackTotal <= 0) {
        nextErrors.snackTotal = 'Masukkan total biaya snack meeting lebih dari Rp 0.';
      }
    } else {
      finalItems = items
        .filter((it) => it.desc.trim() && (Number(it.price) > 0 || (isPerdin && Boolean(it.noNominalFinance))))
        .map((it) => ({
          ...it,
          desc: it.desc.trim(),
          qty: Math.max(1, Number(it.qty) || 1),
          price: isPerdin && it.noNominalFinance ? 0 : Math.max(0, Number(it.price) || 0),
          isTaxablePph: isPerdin && it.noNominalFinance ? false : it.isTaxablePph,
          noNominalFinance: isPerdin ? Boolean(it.noNominalFinance) : false,
          disbursed: false
        }));
      if (finalItems.length === 0) {
        nextErrors.items = isPerdin
          ? 'Isi minimal 1 item rincian dengan nominal > 0 atau item Tanpa Nominal (Finance).'
          : 'Isi minimal 1 item rincian dengan deskripsi dan harga satuan > 0.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      scrollToFirstError(nextErrors);
      onShowToast('Lengkapi field wajib yang ditandai merah terlebih dahulu.', 'error');
      return;
    }

    setErrors({});

    const cleanAdditionalFees = isSup
      ? supplierAdditionalFees
          .filter((f) => f.label.trim() && Number(f.amount) > 0)
          .map((f) => ({ label: f.label.trim(), amount: Math.max(0, Math.round(Number(f.amount) || 0)) }))
      : [];
    const cleanDeductions = isSup
      ? supplierDeductions
          .filter((d) => d.label.trim() && Number(d.amount) > 0)
          .map((d) => ({ label: d.label.trim(), amount: Math.max(0, Math.round(Number(d.amount) || 0)) }))
      : [];

    const mergedAttachmentName = attachmentFiles.map((f) => f.fileName).filter(Boolean).join(', ');
    const mergedAttachmentPages = attachmentFiles.flatMap((f) =>
      f.pages && f.pages.length > 0 ? f.pages : f.dataUrl ? [f.dataUrl] : []
    );
    const firstAttachment = attachmentFiles[0];

    if (isSnack) {
      finalItems = [
        {
          desc: `Biaya Konsumsi Snack Meeting (${snackNotes.trim() || title.trim()})`,
          qty: 1,
          price: snackTotal,
          isTaxablePph: false,
          disbursed: false
        }
      ];
      finalSnackParticipants = snackParticipants
        .filter((p) => p.name.trim())
        .map((p) => ({
          name: p.name.trim(),
          division: p.division.trim() || division,
          signature: p.signature.trim() || 'Hadir'
        }));
    }

    const benUser = beneficiaryId ? users.find((u) => u.id === beneficiaryId) : undefined;
    const effectiveRequester =
      isEditMode && sourceExpense
        ? sourceExpense.requester
        : LOCK_REQUESTER_TO_LOGIN_USER
          ? activeUser.name
          : requester.trim();

    if (isEditMode && sourceExpense && onUpdateExpense) {
      const updatedExpense = applyExpenseEditAndResetApproval({
        original: sourceExpense,
        updates: {
          type: unitType,
          date,
          time,
          requester: effectiveRequester,
          beneficiaryId: benUser?.id || '',
          beneficiaryName: benUser?.name || '',
          beneficiaryPosition: benUser?.position || '',
          division,
          subDivision,
          regional,
          title: title.trim(),
          isUrgent,
          isTaxBorneByCompany,
          disburseMethod,
          bank: disburseMethod === 'Transfer' ? bank : '',
          accountNumber: disburseMethod === 'Transfer' ? accountNumber.trim() : '',
          accountName: disburseMethod === 'Transfer' ? accountName.trim() : '',
          cashLocation: disburseMethod === 'Cash' ? cashLocation : '',
          cashReceiver: disburseMethod === 'Cash' ? cashReceiver.trim() : '',
          hasPpn: !isSnack && hasPpn,
          pphRate: isSnack ? 0 : pphRate,
          pphLabel: isSnack ? 'Tanpa Potongan PPh' : pphLabelMap[String(pphRate)] || 'Tanpa Potongan PPh',
          supplierName: isSup ? supplierName.trim() : '',
          supplierPoNumber: isSup ? supplierPoNumber.trim() : '',
          supplierPaymentType: isSup ? supplierPaymentType : '',
          supplierPaymentMode: canUsePercentagePayment ? supplierPaymentMode : 'full',
          supplierPaymentPercentage:
            canUsePercentagePayment && supplierPaymentMode === 'percentage'
              ? Math.min(100, Math.max(1, Number(supplierPaymentPercentage) || 100))
              : 100,
          supplierCbdEstimatedDeliveryDate: isCbdPayment ? supplierCbdEstimatedDeliveryDate : '',
          supplierCbdDeliveryNote: isCbdPayment ? supplierCbdDeliveryNote.trim() : '',
          supplierAdditionalFees: cleanAdditionalFees,
          supplierDeductions: cleanDeductions,
          attachment: mergedAttachmentName,
          attachmentDataUrl: firstAttachment?.dataUrl || '',
          attachmentType: firstAttachment?.fileType || '',
          attachmentPages: mergedAttachmentPages,
          attachmentFiles,
          items: finalItems,
          snackParticipants: finalSnackParticipants
        },
        editor: activeUser,
        users,
        activeUser,
        approvalMatrix,
        divisionApprovalRules,
        divisionStructure,
        subDivisionStructures,
        isOverLimit: perdinOverLimit,
        highestPerdinGradeIdx
      });

      const hadApprovalsOrFull =
        sourceExpense.status === 'Siap Dicairkan' ||
        (sourceExpense.approvalChain || []).some((s) => s.status !== 'Pending');
      const editWarnings: string[] = [];
      if (hadApprovalsOrFull) {
        editWarnings.push(
          'Pengajuan ini sudah memiliki persetujuan / Full Approval. Menyimpan editan akan mereset seluruh layer approval kembali ke Pending (Menunggu Approval).'
        );
      }
      if ((time || '09:00').slice(0, 5) > '14:00') {
        editWarnings.push('Jam pengajuan melewati batas cut-off 14:00 WIB.');
      }

      if (onRequestConfirm) {
        lockSubmitBriefly(600);
        onRequestConfirm({
          variant: 'warning',
          title: 'Simpan Edit & Reset Approval ke Pending?',
          description:
            'Perubahan data pengajuan akan disimpan dan alur otorisasi dimulai ulang dari Layer 1 (Pending).',
          confirmLabel: 'Ya, Simpan & Reset Approval',
          summaryItems: [
            { label: 'No. Form', value: sourceExpense.formNumber },
            { label: 'Unit & Divisi', value: `${unitType} · ${division}${subDivision ? ` (${subDivision})` : ''}` },
            { label: 'Alur Approval Baru', value: `${updatedExpense.approvalChain.length} Layer (Reset Pending)` },
            { label: 'Total Bersih', value: formatIDR(totals.net), highlight: true }
          ],
          warnings: editWarnings,
          onConfirm: () => {
            lockSubmitBriefly(1200);
            onUpdateExpense(updatedExpense);
          }
        });
        return;
      }

      lockSubmitBriefly(1200);
      onUpdateExpense(updatedExpense);
      return;
    }

    const newExpense: Expense = {
      id: `EXP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      formNumber: formNumberPreview,
      type: unitType,
      date,
      time,
      requester: effectiveRequester,
      beneficiaryId: benUser?.id || '',
      beneficiaryName: benUser?.name || '',
      beneficiaryPosition: benUser?.position || '',
      division,
      subDivision,
      regional,
      title: title.trim(),
      isUrgent,
      isTaxBorneByCompany,
      status: 'Menunggu Approval',
      disburseMethod,
      bank: disburseMethod === 'Transfer' ? bank : '',
      accountNumber: disburseMethod === 'Transfer' ? accountNumber.trim() : '',
      accountName: disburseMethod === 'Transfer' ? accountName.trim() : '',
      cashLocation: disburseMethod === 'Cash' ? cashLocation : '',
      cashReceiver: disburseMethod === 'Cash' ? cashReceiver.trim() : '',
      hasPpn: !isSnack && hasPpn,
      pphRate: isSnack ? 0 : pphRate,
      pphLabel: isSnack ? 'Tanpa Potongan PPh' : pphLabelMap[String(pphRate)] || 'Tanpa Potongan PPh',
      supplierName: isSup ? supplierName.trim() : '',
      supplierPoNumber: isSup ? supplierPoNumber.trim() : '',
      supplierPaymentType: isSup ? supplierPaymentType : '',
      supplierPaymentMode: canUsePercentagePayment ? supplierPaymentMode : 'full',
      supplierPaymentPercentage:
        canUsePercentagePayment && supplierPaymentMode === 'percentage'
          ? Math.min(100, Math.max(1, Number(supplierPaymentPercentage) || 100))
          : 100,
      supplierCbdEstimatedDeliveryDate: isCbdPayment ? supplierCbdEstimatedDeliveryDate : '',
      supplierCbdDeliveryNote: isCbdPayment ? supplierCbdDeliveryNote.trim() : '',
      supplierAdditionalFees: cleanAdditionalFees,
      supplierDeductions: cleanDeductions,
      attachment: mergedAttachmentName,
      attachmentDataUrl: firstAttachment?.dataUrl || '',
      attachmentType: firstAttachment?.fileType || '',
      attachmentPages: mergedAttachmentPages,
      attachmentFiles,
      items: finalItems,
      snackParticipants: finalSnackParticipants,
      approvalChain: previewChain,
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: []
    };

    const warnings: string[] = [];
    if ((time || '09:00').slice(0, 5) > '14:00') {
      warnings.push('Jam pengajuan melewati batas cut-off 14:00 WIB. Pencairan diproses pada jadwal berikutnya.');
    }
    if (isUrgent) {
      warnings.push('Status URGENT aktif — otorisasi otomatis dieskalasi hingga Layer Direktur.');
    }
    if (isTaxBorneByCompany) {
      warnings.push('Pajak Ditanggung Perusahaan aktif — wajib otorisasi Direktur.');
    }
    if (!isSnack && pphRate === 0 && totals.dpp > 0) {
      warnings.push('Tanpa Potongan PPh dipilih — sistem menambahkan eskalasi otorisasi Direktur.');
    }
    if (perdinOverLimit) {
      warnings.push('Nominal Uang Saku / Uang Makan Perjalanan Dinas melebihi standar plafon SOP Perdin — wajib persetujuan Direktur.');
    }

    if (onRequestConfirm && warnings.length > 0) {
      lockSubmitBriefly(600);
      onRequestConfirm({
        variant: 'warning',
        title: 'Konfirmasi Pengajuan',
        description: 'Periksa rincian khusus berikut sebelum pengajuan dikirim:',
        confirmLabel: 'Ya, Kirim Pengajuan',
        summaryItems: [
          { label: 'No. Form', value: formNumberPreview },
          { label: 'Unit & Divisi', value: `${unitType} · ${division}${subDivision ? ` (${subDivision})` : ''}` },
          { label: 'Alur Approval', value: `${previewChain.length} Layer Otorisasi` },
          { label: 'Total Bersih', value: formatIDR(totals.net), highlight: true }
        ],
        warnings,
        onConfirm: () => {
          lockSubmitBriefly(1200);
          onSubmitExpense(newExpense);
        }
      });
      return;
    }

    lockSubmitBriefly(1200);
    onSubmitExpense(newExpense);
  };

  if (!open) return null;

  const pageHeading = isEditMode ? 'Edit Pengajuan' : isDuplicateMode ? 'Duplikat Pengajuan' : 'Pengajuan Baru';

  const renderRequesterField = () => (
    <div>
      <label htmlFor="f-requester" className="block text-xs font-semibold text-ink mb-1.5">
        Admin / Penginput *
      </label>
      <input
        ref={registerFieldRef('requester')}
        type="text"
        id="f-requester"
        readOnly={LOCK_REQUESTER_TO_LOGIN_USER}
        value={requester}
        onChange={(e) => {
          setRequester(e.target.value);
          clearError('requester');
        }}
        className={`${INPUT_BASE} ${
          LOCK_REQUESTER_TO_LOGIN_USER ? 'bg-surface-muted font-medium' : ''
        } ${errors.requester ? INPUT_ERROR : INPUT_NORMAL}`}
      />
      {errors.requester && (
        <p className="mt-1 text-xs font-medium text-danger-text">{errors.requester}</p>
      )}
    </div>
  );

  const renderDivisionField = () => (
    <div>
      <label htmlFor="f-division" className="block text-xs font-semibold text-ink mb-1.5">
        Departemen *
      </label>
      <select
        ref={registerFieldRef('division')}
        id="f-division"
        value={division}
        onChange={(e) => handleDivisionChange(e.target.value)}
        className={`${INPUT_BASE} ${errors.division ? INPUT_ERROR : INPUT_NORMAL}`}
      >
        {departments.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
      {errors.division && (
        <p className="mt-1 text-xs font-medium text-danger-text">{errors.division}</p>
      )}
    </div>
  );

  const renderSubDivisionField = () => (
    <div>
      <label htmlFor="f-subdivision" className="block text-xs font-semibold text-ink mb-1.5">
        Sub-divisi / Cabang
      </label>
      <select
        id="f-subdivision"
        value={subDivision}
        onChange={(e) => setSubDivision(e.target.value)}
        disabled={availableSubDivisions.length === 0}
        className={`${INPUT_BASE} disabled:opacity-60 ${INPUT_NORMAL}`}
      >
        <option value="">{availableSubDivisions.length ? '-- Pilih Sub-Divisi --' : '-- Tidak Ada --'}</option>
        {availableSubDivisions.map((sd) => (
          <option key={sd} value={sd}>
            {sd}
          </option>
        ))}
      </select>
    </div>
  );

  const renderRegionalField = () => (
    <div>
      <label htmlFor="f-regional" className="block text-xs font-semibold text-ink mb-1.5">
        Regional *
      </label>
      <select
        ref={registerFieldRef('regional')}
        id="f-regional"
        value={regional}
        onChange={(e) => {
          setRegional(e.target.value);
          clearError('regional');
        }}
        className={`${INPUT_BASE} ${errors.regional ? INPUT_ERROR : INPUT_NORMAL}`}
      >
        {(regionals.length ? regionals : DEFAULT_REGIONALS).map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      {errors.regional && (
        <p className="mt-1 text-xs font-medium text-danger-text">{errors.regional}</p>
      )}
    </div>
  );

  const renderDateField = () => (
    <div>
      <label htmlFor="f-date" className="block text-xs font-semibold text-ink mb-1.5">
        Tanggal *
      </label>
      <input
        ref={registerFieldRef('date')}
        type="date"
        id="f-date"
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          clearError('date');
        }}
        className={`${INPUT_BASE} tabular-nums ${errors.date ? INPUT_ERROR : INPUT_NORMAL}`}
      />
      {errors.date && (
        <p className="mt-1 text-xs font-medium text-danger-text">{errors.date}</p>
      )}
    </div>
  );

  const renderTimeField = () => (
    <div>
      <label htmlFor="f-time" className="block text-xs font-semibold text-ink mb-1.5">
        Jam (WIB) *
      </label>
      <input
        ref={registerFieldRef('time')}
        type="time"
        id="f-time"
        value={time}
        onChange={(e) => {
          setTime(e.target.value);
          clearError('time');
        }}
        className={`${INPUT_BASE} tabular-nums ${errors.time ? INPUT_ERROR : INPUT_NORMAL}`}
      />
      {errors.time && (
        <p className="mt-1 text-xs font-medium text-danger-text">{errors.time}</p>
      )}
    </div>
  );

  const renderTaxControls = () =>
    !isSnack ? (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="min-h-[44px] -my-2 sm:min-h-0 sm:my-0 inline-flex items-center gap-2 font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={hasPpn}
              onChange={(e) => setHasPpn(e.target.checked)}
              className="w-4 h-4 rounded accent-info"
            />
            <span>PPN 11%</span>
          </label>
          <span className="font-semibold text-success-text tabular-nums">
            + {formatIDR(totals.ppn)}
          </span>
        </div>

        <div>
          <label htmlFor="f-pph-rate" className="block text-xs font-semibold text-ink-muted mb-1">
            Potongan PPh
          </label>
          <select
            id="f-pph-rate"
            aria-label="Tarif Potongan PPh"
            value={String(pphRate)}
            onChange={(e) => setPphRate(Number(e.target.value) || 0)}
            className={`${INPUT_BASE} ${INPUT_NORMAL}`}
          >
            <option value="0">Tanpa Potongan PPh</option>
            <option value="0.025">PPh 21 — NPWP (2,5%)</option>
            <option value="0.03">PPh 21 — Non-NPWP (3%)</option>
            <option value="0.02">PPh 23 — Jasa (2%)</option>
            <option value="0.1">PPh 4(2) — Sewa (10%)</option>
          </select>
        </div>
      </div>
    ) : null;

  const renderBreakdownAndApproval = () => (
    <>
      <div className="space-y-2 text-xs tabular-nums">
        <div className="flex items-center justify-between text-ink-muted">
          <span>Subtotal DPP</span>
          <span className="font-bold text-ink tabular-nums">{formatIDR(totals.dpp)}</span>
        </div>

        {totals.additionalFeesTotal > 0 && (
          <div className="flex items-center justify-between text-info-text">
            <span>Biaya lainnya</span>
            <span className="font-bold tabular-nums">+ {formatIDR(totals.additionalFeesTotal)}</span>
          </div>
        )}

        {totals.deductionsTotal > 0 && (
          <div className="flex items-center justify-between text-warning-text">
            <span>Potongan</span>
            <span className="font-bold tabular-nums">- {formatIDR(totals.deductionsTotal)}</span>
          </div>
        )}

        {!isSnack && (
          <>
            <div className="flex items-center justify-between text-ink-muted">
              <span>PPN 11%</span>
              <span className="font-semibold text-success-text">
                + {formatIDR(totals.ppn)}
              </span>
            </div>
            <div className="flex items-center justify-between text-ink-muted">
              <span>Potongan PPh</span>
              <span className="font-semibold text-danger-text">
                - {formatIDR(totals.pph)}
              </span>
            </div>
          </>
        )}

        {totals.isPercentageMode && totals.paymentPercentage < 100 && (
          <>
            <div className="flex items-center justify-between pt-2 border-t border-line text-ink-muted">
              <span>Kontrak penuh (100%)</span>
              <span className="font-bold tabular-nums">{formatIDR(totals.contractTotal)}</span>
            </div>
            <div className="flex items-center justify-between text-info-text">
              <span>Termin ({supplierPaymentType})</span>
              <span className="font-bold tabular-nums">{totals.paymentPercentage}%</span>
            </div>
          </>
        )}

        <div className="pt-3 border-t border-line space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Total bersih</span>
            <span className="text-xl font-extrabold text-ink tabular-nums tracking-tight">
              {formatIDR(totals.net)}
            </span>
          </div>
          <p className="text-xs italic text-ink-muted leading-relaxed">
            {terbilang(totals.net)}
          </p>
        </div>
      </div>

      <div className="pt-3.5 border-t border-line space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-ink">Alur approval</span>
          <span className="text-xs font-semibold text-ink-muted tabular-nums">
            {previewChain.length} layer
          </span>
        </div>
        <ol className="space-y-2">
          {previewChain.map((c, idx) => (
            <li key={`${c.layer}-${c.role}-${idx}`} className="flex items-start gap-2.5 text-xs">
              <span className="w-5 h-5 rounded-full bg-info-bg border border-info-border text-info-text text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                {c.layer}
              </span>
              <div className="min-w-0 leading-snug">
                <div className="font-bold text-ink">{c.role}</div>
                {c.assignedUserName && (
                  <div className="text-xs text-ink-muted truncate">
                    {c.assignedUserName}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </>
  );

  const renderSectionBadge = (missingCount: number, hasError: boolean) => {
    const label = getSectionStatusLabel(missingCount);
    const toneClass =
      missingCount === 0
        ? 'text-success-text'
        : hasError
          ? 'text-danger-text'
          : 'text-warning-text';
    return (
      <span className={`text-xs font-semibold tabular-nums shrink-0 ${toneClass}`}>
        {label}
      </span>
    );
  };

  const hasInfoError = Boolean(
    errors.title || errors.unitType || errors.supplierName || errors.supplierPct || errors.cbdEta
  );
  const hasItemsError = Boolean(errors.items || errors.snackTotal);

  return (
    <div className="w-full space-y-3.5 sm:space-y-5">
      {/* Compact Header (aligned with Detail View) */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBackClick}
            aria-label="Kembali"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-10 sm:h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-ink tracking-tight truncate">
              {pageHeading}
            </h1>
            <div className="font-mono text-xs font-semibold text-ink-muted mt-0.5 truncate tabular-nums">
              {formNumberPreview}
            </div>
          </div>
        </div>
      </header>

      {isDuplicateMode && sourceExpense && (
        <div className="p-3.5 rounded-[var(--radius-card)] border border-info-border bg-surface text-xs text-ink flex items-center gap-2.5">
          <Copy className="w-4 h-4 shrink-0 text-info-text" />
          <span>
            <b>Duplikat dari {sourceExpense.formNumber}:</b> Item, departemen, dan rekening telah disalin. Sesuaikan detail &amp; lampiran baru bila perlu.
          </span>
        </div>
      )}

      {isEditMode && sourceExpense && (
        <div className="p-3.5 rounded-[var(--radius-card)] border border-warning-border bg-surface text-xs text-ink flex items-center gap-2.5">
          <Pencil className="w-4 h-4 shrink-0 text-warning-text" />
          <span>
            <b>Mode Edit ({sourceExpense.formNumber}):</b> Menyimpan perubahan otomatis mereset seluruh layer approval kembali ke <b>Pending</b>.
          </span>
        </div>
      )}

      {/* Responsive 2-Column Workspace: Left Form Cards | Right Sticky 390px Summary (desktop) */}
      <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-4 sm:gap-5 items-start">
        {/* LEFT COLUMN: 3 White Cards (Accordion on mobile <640px) */}
        <div className="min-w-0 space-y-3 sm:space-y-5">
          {/* Mobile (<640px) single-line summary for auto-filled metadata + Ubah button */}
          {isMobile && (
            <div
              className={`rounded-[var(--radius-card)] bg-surface border px-3.5 py-2.5 ${
                metaErrorMessages.length > 0 || missingCounts.metadata > 0
                  ? metaErrorMessages.length > 0
                    ? 'border-danger ring-2 ring-danger/15'
                    : 'border-warning-border'
                  : 'border-line'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <p className="min-w-0 flex-1 text-xs font-medium text-ink leading-snug line-clamp-2">
                  {metadataSummaryText || 'Lengkapi data penginput & waktu'}
                </p>
                <button
                  type="button"
                  onClick={() => setMetaSheetOpen(true)}
                  className="min-h-[44px] px-3 -my-1.5 -mr-1.5 rounded-[var(--radius-control)] text-xs font-bold text-info-text hover:bg-info-bg inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  Ubah
                </button>
              </div>
              {metaErrorMessages.length > 0 && (
                <p className="mt-1.5 text-xs font-medium text-danger-text">
                  {metaErrorMessages[0]}
                  {metaErrorMessages.length > 1 ? ` (+${metaErrorMessages.length - 1} lainnya)` : ''}
                </p>
              )}
            </div>
          )}

          {/* CARD 1: Informasi pengajuan */}
          <section className="bg-surface rounded-[var(--radius-card)] border border-line overflow-hidden">
            {isMobile ? (
              <button
                type="button"
                aria-expanded={openSections.info}
                onClick={() => toggleSection('info')}
                className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="text-sm font-extrabold text-ink truncate">Informasi pengajuan</span>
                <span className="inline-flex items-center gap-2 shrink-0">
                  {renderSectionBadge(missingCounts.info, hasInfoError)}
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted transition-transform ${openSections.info ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            ) : (
              <div className="px-6 pt-6">
                <h2 className="text-sm font-extrabold text-ink">Informasi pengajuan</h2>
              </div>
            )}

            {(!isMobile || openSections.info) && (
              <div className={`${isMobile ? 'px-4 pb-4 pt-1 border-t border-line' : 'px-6 pb-6 pt-4'} space-y-4`}>

            {/* Full-width Title at top */}
            <div>
              <label htmlFor="f-title" className="block text-xs font-semibold text-ink mb-1.5">
                Judul pengajuan *
              </label>
              <input
                ref={registerFieldRef('title')}
                type="text"
                id="f-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  clearError('title');
                }}
                placeholder="Contoh: Pembelian Bahan Baku / Perjalanan Dinas / Pelunasan Invoice"
                className={`${INPUT_BASE} ${errors.title ? INPUT_ERROR : INPUT_NORMAL}`}
              />
              {errors.title && (
                <p className="mt-1 text-xs font-medium text-danger-text">{errors.title}</p>
              )}
            </div>

            {/* Aligned 3-Column Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="f-type" className="block text-xs font-semibold text-ink mb-1.5">
                  Unit pengajuan *
                </label>
                <select
                  ref={registerFieldRef('unitType')}
                  id="f-type"
                  value={unitType}
                  onChange={(e) => {
                    setUnitType(e.target.value);
                    clearError('unitType');
                    clearError('items');
                    clearError('snackTotal');
                    clearError('supplierName');
                    clearError('cbdEta');
                  }}
                  className={`${INPUT_BASE} font-semibold ${errors.unitType ? INPUT_ERROR : INPUT_NORMAL}`}
                >
                  {allowedUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                {errors.unitType && (
                  <p className="mt-1 text-xs font-medium text-danger-text">{errors.unitType}</p>
                )}
              </div>

              {!isMobile && renderRequesterField()}

              <div>
                <label htmlFor="f-beneficiary" className="block text-xs font-semibold text-ink mb-1.5">
                  Untuk keperluan pejabat <span className="font-normal text-ink-muted">(Opsional)</span>
                </label>
                <select
                  id="f-beneficiary"
                  value={beneficiaryId}
                  onChange={(e) => handleBeneficiaryChange(e.target.value)}
                  className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                >
                  <option value="">Diri sendiri</option>
                  {users
                    .filter((u) => u.id !== activeUser.id)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.position})
                      </option>
                    ))}
                </select>
              </div>

              {!isMobile && renderDivisionField()}
              {!isMobile && renderSubDivisionField()}
              {!isMobile && renderRegionalField()}
              {!isMobile && renderDateField()}
              {!isMobile && renderTimeField()}

              {isSup && (
                <div>
                  <label htmlFor="f-supplier-po" className="block text-xs font-semibold text-ink mb-1.5">
                    No. Purchase Order (PO)
                  </label>
                  <input
                    id="f-supplier-po"
                    type="text"
                    value={supplierPoNumber}
                    onChange={(e) => setSupplierPoNumber(e.target.value)}
                    placeholder="Contoh: PO/RRK/2026/0145"
                    className={`${INPUT_BASE} font-mono font-semibold ${INPUT_NORMAL}`}
                  />
                </div>
              )}
            </div>

            {/* Supplier Core Metadata inside Card 1 */}
            {isSup && (
              <div className="pt-3 border-t border-line space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label htmlFor="f-supplier-name" className="block text-xs font-semibold text-ink mb-1.5">
                      Nama pemasok / vendor *
                    </label>
                    <input
                      ref={registerFieldRef('supplierName')}
                      id="f-supplier-name"
                      type="text"
                      value={supplierName}
                      onChange={(e) => {
                        setSupplierName(e.target.value);
                        clearError('supplierName');
                      }}
                      placeholder="Contoh: PT Sumber Unggas Makmur"
                      className={`${INPUT_BASE} font-semibold ${errors.supplierName ? INPUT_ERROR : INPUT_NORMAL}`}
                    />
                    {errors.supplierName && (
                      <p className="mt-1 text-xs font-medium text-danger-text">{errors.supplierName}</p>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <span className="block text-xs font-semibold text-ink mb-1.5">
                      Jenis pembayaran supplier *
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {SUPPLIER_PAYMENT_TYPES.map((payType) => (
                        <button
                          key={payType}
                          type="button"
                          onClick={() => {
                            setSupplierPaymentType(payType);
                            clearError('cbdEta');
                            if (payType === 'Pembayaran Dimuka (CBD)') {
                              setSupplierPaymentMode('full');
                              setSupplierPaymentPercentage(100);
                            } else if (payType === 'Uang Muka (DP)' && supplierPaymentPercentage === 100) {
                              setSupplierPaymentPercentage(30);
                            } else if (payType === 'Pelunasan' && supplierPaymentPercentage === 30 && supplierPaymentMode === 'full') {
                              setSupplierPaymentPercentage(70);
                            }
                          }}
                          className={`flex-1 min-w-fit min-h-[44px] sm:min-h-0 sm:h-[42px] px-3 rounded-[var(--radius-control)] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            supplierPaymentType === payType
                              ? 'bg-info border-info text-white'
                              : 'bg-surface border-line-strong text-ink hover:bg-surface-muted'
                          }`}
                        >
                          {payType}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {canUsePercentagePayment && (
                  <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        Skema termin {supplierPaymentType}
                      </span>
                      <div className="inline-flex rounded-[var(--radius-control)] bg-surface-hover border border-line p-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setSupplierPaymentMode('full');
                            clearError('supplierPct');
                          }}
                          className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                            supplierPaymentMode === 'full'
                              ? 'bg-surface text-ink shadow-xs'
                              : 'text-ink-muted'
                          }`}
                        >
                          Penuh (100%)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSupplierPaymentMode('percentage');
                            if (supplierPaymentPercentage <= 0 || supplierPaymentPercentage > 100) {
                              setSupplierPaymentPercentage(supplierPaymentType === 'Uang Muka (DP)' ? 30 : 70);
                            }
                          }}
                          className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                            supplierPaymentMode === 'percentage'
                              ? 'bg-surface text-ink shadow-xs'
                              : 'text-ink-muted'
                          }`}
                        >
                          Persentase (%)
                        </button>
                      </div>
                    </div>

                    {supplierPaymentMode === 'percentage' && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[20, 30, 50, 70, 80].map((pctPreset) => (
                              <button
                                key={pctPreset}
                                type="button"
                                onClick={() => {
                                  setSupplierPaymentPercentage(pctPreset);
                                  clearError('supplierPct');
                                }}
                                className={`min-h-[44px] px-3 sm:min-h-0 sm:h-9 sm:px-2.5 rounded-lg text-xs font-bold border cursor-pointer tabular-nums ${
                                  supplierPaymentPercentage === pctPreset
                                    ? 'bg-info border-info text-white'
                                    : 'bg-surface border-line-strong text-ink'
                                }`}
                              >
                                {pctPreset}%
                              </button>
                            ))}
                            <div className="inline-flex items-center gap-1 ml-1">
                              <input
                                ref={registerFieldRef('supplierPct')}
                                type="number"
                                inputMode="decimal"
                                min={1}
                                max={100}
                                step={0.5}
                                aria-label="Persentase Pembayaran Supplier"
                                value={supplierPaymentPercentage}
                                onChange={(e) => {
                                  setSupplierPaymentPercentage(Number(e.target.value) || 0);
                                  clearError('supplierPct');
                                }}
                                className={`w-20 min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-lg border bg-surface text-right font-bold tabular-nums text-base sm:text-xs outline-none ${
                                  errors.supplierPct ? INPUT_ERROR : 'border-line-strong'
                                }`}
                              />
                              <span className="font-bold text-ink-muted">%</span>
                            </div>
                          </div>
                          <div className="text-xs font-semibold text-ink tabular-nums">
                            Kontrak <b>{formatIDR(totals.contractTotal)}</b> × {totals.paymentPercentage}% ={' '}
                            <b className="text-info-text tabular-nums">{formatIDR(totals.net)}</b>
                          </div>
                        </div>
                        {errors.supplierPct && (
                          <p className="text-xs font-medium text-danger-text">{errors.supplierPct}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {isCbdPayment && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 p-3.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border">
                    <div>
                      <label htmlFor="f-cbd-eta" className="block text-xs font-semibold text-ink mb-1.5">
                        Estimasi tgl kirim barang (CBD) *
                      </label>
                      <input
                        ref={registerFieldRef('cbdEta')}
                        id="f-cbd-eta"
                        type="date"
                        value={supplierCbdEstimatedDeliveryDate}
                        onChange={(e) => {
                          setSupplierCbdEstimatedDeliveryDate(e.target.value);
                          clearError('cbdEta');
                        }}
                        className={`${INPUT_BASE} tabular-nums ${errors.cbdEta ? INPUT_ERROR : INPUT_NORMAL}`}
                      />
                      {errors.cbdEta && (
                        <p className="mt-1 text-xs font-medium text-danger-text">{errors.cbdEta}</p>
                      )}
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor="f-cbd-note" className="block text-xs font-semibold text-ink mb-1.5">
                        Catatan pengiriman / ekspedisi (Opsional)
                      </label>
                      <input
                        id="f-cbd-note"
                        type="text"
                        value={supplierCbdDeliveryNote}
                        onChange={(e) => setSupplierCbdDeliveryNote(e.target.value)}
                        placeholder="Mis. Dikirim armada supplier H+1 setelah transfer"
                        className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Neutral Toggle Switches for Urgent & Pajak Ditanggung Perusahaan */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-line">
              <button
                type="button"
                role="switch"
                aria-checked={isUrgent}
                onClick={() => setIsUrgent((v) => !v)}
                className={`h-[46px] px-3.5 rounded-[var(--radius-control)] border flex items-center justify-between gap-3 cursor-pointer transition-colors text-left ${
                  isUrgent
                    ? 'border-danger-border bg-danger-bg'
                    : 'border-line bg-surface-muted hover:bg-surface-hover'
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`text-xs font-bold truncate ${
                      isUrgent ? 'text-danger-text' : 'text-ink'
                    }`}
                  >
                    Urgent
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {isUrgent ? 'Prioritas cepat · Wajib Direktur' : 'Prioritas normal'}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    isUrgent ? 'bg-brand' : 'bg-line-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      isUrgent ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={isTaxBorneByCompany}
                onClick={() => setIsTaxBorneByCompany((v) => !v)}
                className={`h-[46px] px-3.5 rounded-[var(--radius-control)] border flex items-center justify-between gap-3 cursor-pointer transition-colors text-left ${
                  isTaxBorneByCompany
                    ? 'border-info-border bg-info-bg'
                    : 'border-line bg-surface-muted hover:bg-surface-hover'
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`text-xs font-bold truncate ${
                      isTaxBorneByCompany ? 'text-info-text' : 'text-ink'
                    }`}
                  >
                    Pajak Ditanggung Perusahaan
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {isTaxBorneByCompany ? 'Gross-up PT · Wajib Direktur' : 'Potong dari tagihan'}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    isTaxBorneByCompany ? 'bg-info' : 'bg-line-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      isTaxBorneByCompany ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
            </div>
            )}
          </section>

          {/* CARD 2: Rincian item / RAB */}
          <section
            ref={!isSnack ? registerFieldRef('items') : undefined}
            tabIndex={-1}
            className="bg-surface rounded-[var(--radius-card)] border border-line overflow-hidden outline-none"
          >
            {isMobile ? (
              <button
                type="button"
                aria-expanded={openSections.items}
                onClick={() => toggleSection('items')}
                className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="text-sm font-extrabold text-ink truncate">
                  Rincian item / RAB
                  {!isSnack && (
                    <span className="ml-1.5 text-xs font-semibold text-ink-muted tabular-nums">
                      ({items.length})
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-2 shrink-0">
                  {renderSectionBadge(missingCounts.items, hasItemsError)}
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted transition-transform ${openSections.items ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-6">
                <h2 className="text-sm font-extrabold text-ink">Rincian item / RAB</h2>
                {!isSnack && (
                  <span className="text-xs font-semibold text-ink-muted tabular-nums">
                    {items.length} baris
                  </span>
                )}
              </div>
            )}

            {(!isMobile || openSections.items) && (
              <div className={`${isMobile ? 'px-4 pb-4 pt-3 border-t border-line' : 'px-6 pb-6 pt-4'} space-y-4`}>

            {/* PERDIN SOP CALCULATOR & NO-NOMINAL BOOKING */}
            {isPerdin && (
              <div className="p-3.5 sm:p-4 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-ink">Kalkulator SOP Perdin</h3>
                    <p className="text-xs text-ink-muted">
                      Hitung uang saku &amp; makan sesuai grade jabatan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applyPerdinToItems}
                    className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Terapkan ke Item
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Kota Tujuan</label>
                    <input
                      type="text"
                      value={perdinDest}
                      onChange={(e) => setPerdinDest(e.target.value)}
                      placeholder="Contoh: Bandung"
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">Kategori Jarak</label>
                    <select
                      value={perdinCategory}
                      onChange={(e) => setPerdinCategory(e.target.value)}
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    >
                      <option value="60_100_no">60 - 100 KM (Tidak Menginap)</option>
                      <option value="gt100_no">&gt; 100 KM (Pulang Pergi / PP)</option>
                      <option value="gt100_stay_a">&gt; 100 KM (Menginap Klaster A)</option>
                      <option value="gt100_stay_b">&gt; 100 KM (Menginap Klaster B)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="f-perdin-days" className="block text-xs font-semibold text-ink mb-1">
                      Hari Tugas
                    </label>
                    <input
                      id="f-perdin-days"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={perdinDays}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setPerdinDays(0);
                          return;
                        }
                        const parsed = Math.floor(Number(raw));
                        setPerdinDays(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                      }}
                      className={`${INPUT_BASE} tabular-nums ${INPUT_NORMAL}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="f-perdin-nights" className="block text-xs font-semibold text-ink mb-1">
                      Malam Menginap
                    </label>
                    <input
                      id="f-perdin-nights"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={perdinNights}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setPerdinNights(0);
                          return;
                        }
                        const parsed = Math.floor(Number(raw));
                        setPerdinNights(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                      }}
                      className={`${INPUT_BASE} tabular-nums ${INPUT_NORMAL}`}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">Personil Berangkat</span>
                    <button
                      type="button"
                      onClick={() => setPerdinPeople((prev) => [...prev, { name: '', gradeIdx: 0 }])}
                      className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-lg bg-surface border border-line-strong text-ink text-xs font-bold cursor-pointer"
                    >
                      + Tambah Personil
                    </button>
                  </div>
                  {perdinPeople.map((person, pIdx) => (
                    <div key={pIdx} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                      <input
                        type="text"
                        value={person.name}
                        onChange={(e) =>
                          setPerdinPeople((prev) => prev.map((p, i) => (i === pIdx ? { ...p, name: e.target.value } : p)))
                        }
                        placeholder="Nama Personil"
                        className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                      />
                      <select
                        value={person.gradeIdx}
                        onChange={(e) =>
                          setPerdinPeople((prev) =>
                            prev.map((p, i) => (i === pIdx ? { ...p, gradeIdx: Number(e.target.value) } : p))
                          )
                        }
                        className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                      >
                        {perdinPolicy.map((pol, gIdx) => (
                          <option key={pol.id} value={gIdx}>
                            {pol.grade}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-xs font-bold text-info-text tabular-nums">
                          {formatIDR(perdinSummary.rowLimits[pIdx] || 0)}
                        </span>
                        {perdinPeople.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setPerdinPeople((prev) => prev.filter((_, i) => i !== pIdx))}
                            className="min-h-[44px] px-2 sm:min-h-0 sm:px-0 text-danger-text hover:opacity-80 text-xs font-bold cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs tabular-nums">
                  <div className="text-ink-muted">
                    Uang Saku: <b>{formatIDR(perdinSummary.totalPocket)}</b> · Uang Makan: <b>{formatIDR(perdinSummary.totalMeal)}</b>
                  </div>
                  <div className="font-extrabold text-ink">
                    Total Plafon: {formatIDR(perdinSummary.grandLimit)}
                  </div>
                </div>

                {(perdinSopCompliance.allowanceActual > 0 || perdinSopCompliance.otherActual > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
                    <div>
                      Input Saku:{' '}
                      <b className={perdinSopCompliance.isSakuOverLimit ? 'text-danger-text' : 'text-success-text'}>
                        {formatIDR(perdinSopCompliance.sakuActual)}
                      </b>{' '}
                      · Input Makan:{' '}
                      <b className={perdinSopCompliance.isMakanOverLimit ? 'text-danger-text' : 'text-success-text'}>
                        {formatIDR(perdinSopCompliance.makanActual)}
                      </b>
                    </div>
                    {perdinSopCompliance.otherActual > 0 && (
                      <div className="text-ink-muted font-medium">
                        Biaya Tambahan: <b>{formatIDR(perdinSopCompliance.otherActual)}</b>
                      </div>
                    )}
                  </div>
                )}

                {perdinOverLimit && (
                  <div className="p-2.5 rounded-lg bg-danger-bg border border-danger-border text-xs font-bold text-danger-text">
                    Nominal Saku/Makan ({formatIDR(perdinSopCompliance.allowanceActual)}) melebihi plafon SOP ({formatIDR(perdinSummary.grandLimit)}). Approval eskalasi ke Direktur.
                  </div>
                )}

                {/* Booking Transport & Hotel Without Nominal */}
                <div className="pt-3 border-t border-line space-y-2.5">
                  <div className="text-xs font-bold text-ink">
                    Booking Hotel &amp; Transportasi (Tanpa Nominal · Finance)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <select
                      aria-label="Jenis Transportasi / Penginapan Tanpa Nominal"
                      value={perdinBookingCategory}
                      onChange={(e) => setPerdinBookingCategory(e.target.value)}
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    >
                      {PERDIN_FINANCE_BOOKING_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={perdinBookingDesc}
                      onChange={(e) => setPerdinBookingDesc(e.target.value)}
                      placeholder="Rute / hotel / jadwal (mis. KAI Argo)"
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    />
                    <button
                      type="button"
                      onClick={() => handleAddPerdinFinanceBookingItem()}
                      className="min-h-[44px] sm:min-h-0 sm:h-[42px] px-3 rounded-[var(--radius-control)] bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer"
                    >
                      + Tambah Tanpa Nominal
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PERDIN_FINANCE_BOOKING_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleAddPerdinFinanceBookingItem(cat)}
                        className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                      >
                        + {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SNACK MEETING PANEL */}
            {isSnack ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label htmlFor="f-snack-total" className="block text-xs font-semibold text-ink mb-1.5">
                      Total Biaya Snack (Rp) *
                    </label>
                    <input
                      ref={registerFieldRef('snackTotal')}
                      id="f-snack-total"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={snackTotal}
                      onChange={(e) => {
                        setSnackTotal(Math.max(0, Number(e.target.value) || 0));
                        clearError('snackTotal');
                      }}
                      className={`${INPUT_BASE} font-bold tabular-nums ${errors.snackTotal ? INPUT_ERROR : INPUT_NORMAL}`}
                    />
                    {errors.snackTotal && (
                      <p className="mt-1 text-xs font-medium text-danger-text">{errors.snackTotal}</p>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <label htmlFor="f-snack-notes" className="block text-xs font-semibold text-ink mb-1.5">
                      Agenda / Keterangan Rapat
                    </label>
                    <input
                      id="f-snack-notes"
                      type="text"
                      value={snackNotes}
                      onChange={(e) => setSnackNotes(e.target.value)}
                      placeholder="Contoh: Rapat Evaluasi Operasional Bulanan"
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    />
                  </div>
                </div>

                {/* Mobile (<640px) vertical stacked participant cards */}
                <div className="sm:hidden space-y-2.5">
                  {snackParticipants.map((p, idx) => (
                    <div
                      key={idx}
                      className="rounded-[var(--radius-control)] border border-line bg-surface-muted/40 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink-muted tabular-nums">
                          Peserta #{idx + 1}
                        </span>
                        <button
                          type="button"
                          aria-label={`Hapus Peserta ${idx + 1}`}
                          disabled={snackParticipants.length <= 1}
                          onClick={() =>
                            setSnackParticipants((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                          }
                          className="min-w-[44px] min-h-[44px] -mr-2 -my-1.5 rounded-lg text-danger-text hover:bg-danger-bg inline-flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        aria-label={`Nama Peserta ${idx + 1}`}
                        value={p.name}
                        onChange={(e) =>
                          setSnackParticipants((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        placeholder="Nama Peserta"
                        className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                      />
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          aria-label={`Divisi Peserta ${idx + 1}`}
                          value={p.division}
                          onChange={(e) =>
                            setSnackParticipants((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, division: e.target.value } : x))
                            )
                          }
                          placeholder="Divisi"
                          className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                        />
                        <input
                          type="text"
                          aria-label={`Kehadiran Peserta ${idx + 1}`}
                          value={p.signature}
                          onChange={(e) =>
                            setSnackParticipants((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, signature: e.target.value } : x))
                            )
                          }
                          placeholder="Hadir / Paraf"
                          className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop (>=640px) participant table */}
                <div className="hidden sm:block border border-line rounded-[var(--radius-control)] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface-muted border-b border-line text-xs font-semibold text-ink-muted">
                        <th className="py-2.5 px-3 w-10">No</th>
                        <th className="py-2.5 px-3">Nama Peserta</th>
                        <th className="py-2.5 px-3">Divisi / Departemen</th>
                        <th className="py-2.5 px-3">Kehadiran / Paraf</th>
                        <th className="py-2.5 px-3 w-12 text-center">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {snackParticipants.map((p, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 text-ink-muted font-semibold tabular-nums">{idx + 1}</td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={p.name}
                              onChange={(e) =>
                                setSnackParticipants((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                                )
                              }
                              placeholder="Nama Peserta"
                              className="w-full h-9 px-2.5 border border-line bg-surface rounded-lg text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={p.division}
                              onChange={(e) =>
                                setSnackParticipants((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, division: e.target.value } : x))
                                )
                              }
                              placeholder="Divisi"
                              className="w-full h-9 px-2.5 border border-line bg-surface rounded-lg text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={p.signature}
                              onChange={(e) =>
                                setSnackParticipants((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, signature: e.target.value } : x))
                                )
                              }
                              placeholder="Hadir / Paraf"
                              className="w-full h-9 px-2.5 border border-line bg-surface rounded-lg text-xs"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              aria-label="Hapus Peserta"
                              disabled={snackParticipants.length <= 1}
                              onClick={() =>
                                setSnackParticipants((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                              }
                              className="p-1.5 rounded-lg text-danger-text hover:bg-danger-bg cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setSnackParticipants((prev) => [...prev, { name: '', division, signature: 'Hadir' }])
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] border border-line-strong bg-surface hover:bg-surface-hover text-ink text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah peserta</span>
                  </button>
                </div>
              </div>
            ) : (
              /* STANDARD ITEMS TABLE FOR NON-SNACK UNITS */
              <div className="space-y-3">
                {/* Mobile (<640px) vertical stacked item cards */}
                <div
                  className={`sm:hidden space-y-2.5 ${
                    errors.items ? 'p-2 rounded-[var(--radius-control)] border border-danger ring-2 ring-danger/20' : ''
                  }`}
                >
                  {items.map((it, idx) => {
                    const sub = (Number(it.qty) || 0) * (Number(it.price) || 0);
                    return (
                      <div
                        key={idx}
                        className="rounded-[var(--radius-control)] border border-line bg-surface-muted/40 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink-muted tabular-nums">
                            Item #{idx + 1}
                          </span>
                          <button
                            type="button"
                            aria-label={`Hapus Item ${idx + 1}`}
                            disabled={items.length <= 1}
                            onClick={() =>
                              setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                            }
                            className="min-w-[44px] min-h-[44px] -mr-2 -my-1.5 rounded-lg text-danger-text hover:bg-danger-bg inline-flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-ink-muted mb-1">
                            Deskripsi item / no. invoice
                          </label>
                          <input
                            type="text"
                            value={it.desc}
                            onChange={(e) => {
                              setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)));
                              clearError('items');
                            }}
                            placeholder="Nama barang / jasa / no. invoice"
                            className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                          />
                        </div>

                        {isPerdin && (
                          <label className="min-h-[44px] flex items-center gap-2 text-xs font-semibold text-info-text cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(it.noNominalFinance)}
                              onChange={(e) => {
                                setItems((prev) =>
                                  prev.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          noNominalFinance: e.target.checked,
                                          price: e.target.checked ? 0 : x.price,
                                          isTaxablePph: e.target.checked ? false : x.isTaxablePph
                                        }
                                      : x
                                  )
                                );
                                clearError('items');
                              }}
                              className="w-4 h-4 accent-info rounded"
                            />
                            <span>Diproses Finance (Tanpa Nominal)</span>
                          </label>
                        )}

                        <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-ink-muted mb-1">
                              Qty
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              aria-label={`Qty Item ${idx + 1}`}
                              value={it.qty}
                              onChange={(e) => {
                                setItems((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x))
                                );
                                clearError('items');
                              }}
                              className={`${INPUT_BASE} text-right tabular-nums ${INPUT_NORMAL}`}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-ink-muted mb-1">
                              Harga satuan (Rp)
                            </label>
                            {isPerdin && it.noNominalFinance ? (
                              <div className="min-h-[44px] px-3 rounded-[var(--radius-control)] border border-info-border bg-info-bg text-xs font-bold text-info-text flex items-center justify-end">
                                Diproses Finance
                              </div>
                            ) : (
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                aria-label={`Harga Satuan Item ${idx + 1}`}
                                value={it.price}
                                onChange={(e) => {
                                  setItems((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x))
                                  );
                                  clearError('items');
                                }}
                                className={`${INPUT_BASE} text-right tabular-nums ${INPUT_NORMAL}`}
                              />
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-line flex items-center justify-between gap-2">
                          {showPphColumn ? (
                            <label className="min-h-[44px] -my-2 inline-flex items-center gap-2 text-xs font-semibold text-ink-muted cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label={`Kena PPh Item ${idx + 1}`}
                                disabled={isPerdin && Boolean(it.noNominalFinance)}
                                checked={isPerdin && it.noNominalFinance ? false : (it.isTaxablePph ?? true)}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, isTaxablePph: e.target.checked } : x))
                                  )
                                }
                                className="w-4 h-4 rounded accent-info cursor-pointer disabled:opacity-40"
                              />
                              <span>Kena PPh</span>
                            </label>
                          ) : (
                            <span className="text-xs font-semibold text-ink-muted">Subtotal</span>
                          )}
                          <span className="text-sm font-extrabold text-ink tabular-nums whitespace-nowrap">
                            {isPerdin && it.noNominalFinance ? (
                              <span className="text-xs font-bold text-info-text">Tanpa nominal</span>
                            ) : (
                              formatIDR(sub)
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Tablet & Desktop (>=640px) items table */}
                <div
                  className={`hidden sm:block border rounded-[var(--radius-control)] overflow-x-auto ${
                    errors.items
                      ? 'border-danger ring-2 ring-danger/20'
                      : 'border-line'
                  }`}
                >
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead>
                      <tr className="bg-surface-muted border-b border-line text-xs font-semibold text-ink-muted">
                        <th className="py-2.5 px-3 min-w-[210px]">Deskripsi Item / No. Invoice</th>
                        <th className="py-2.5 px-3 w-16 text-right">Qty</th>
                        <th className="py-2.5 px-3 w-32 text-right">Harga Satuan (Rp)</th>
                        {showPphColumn && <th className="py-2.5 px-3 w-20 text-center">Kena PPh</th>}
                        <th className="py-2.5 px-3 w-28 text-right">Subtotal</th>
                        <th className="py-2.5 px-3 w-10 text-center" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {items.map((it, idx) => {
                        const sub = (Number(it.qty) || 0) * (Number(it.price) || 0);
                        return (
                          <tr key={idx}>
                            <td className="p-2 space-y-1.5">
                              <input
                                type="text"
                                value={it.desc}
                                onChange={(e) => {
                                  setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)));
                                  clearError('items');
                                }}
                                placeholder="Nama barang / jasa / no. invoice"
                                className="w-full h-9 px-2.5 rounded-lg border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                              />
                              {isPerdin && (
                                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-info-text cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(it.noNominalFinance)}
                                    onChange={(e) => {
                                      setItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? {
                                                ...x,
                                                noNominalFinance: e.target.checked,
                                                price: e.target.checked ? 0 : x.price,
                                                isTaxablePph: e.target.checked ? false : x.isTaxablePph
                                              }
                                            : x
                                        )
                                      );
                                      clearError('items');
                                    }}
                                    className="accent-info rounded"
                                  />
                                  <span>Diproses Finance (Tanpa Nominal)</span>
                                </label>
                              )}
                            </td>
                            <td className="p-2 align-top">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                value={it.qty}
                                onChange={(e) => {
                                  setItems((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x))
                                  );
                                  clearError('items');
                                }}
                                className="w-full h-9 px-2 rounded-lg border border-line bg-surface text-xs text-right text-ink tabular-nums outline-none focus:border-info"
                              />
                            </td>
                            <td className="p-2 align-top">
                              {isPerdin && it.noNominalFinance ? (
                                <div className="h-9 px-2.5 rounded-lg border border-info-border bg-info-bg text-xs font-bold text-info-text flex items-center justify-end">
                                  Diproses Finance
                                </div>
                              ) : (
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  value={it.price}
                                  onChange={(e) => {
                                    setItems((prev) =>
                                      prev.map((x, i) => (i === idx ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x))
                                    );
                                    clearError('items');
                                  }}
                                  className="w-full h-9 px-2 rounded-lg border border-line bg-surface text-xs text-right text-ink tabular-nums outline-none focus:border-info"
                                />
                              )}
                            </td>
                            {showPphColumn && (
                              <td className="p-2 text-center align-top pt-3.5">
                                <input
                                  type="checkbox"
                                  aria-label="Kena PPh"
                                  disabled={isPerdin && Boolean(it.noNominalFinance)}
                                  checked={isPerdin && it.noNominalFinance ? false : (it.isTaxablePph ?? true)}
                                  onChange={(e) =>
                                    setItems((prev) =>
                                      prev.map((x, i) => (i === idx ? { ...x, isTaxablePph: e.target.checked } : x))
                                    )
                                  }
                                  className="w-4 h-4 rounded accent-info cursor-pointer disabled:opacity-40"
                                />
                              </td>
                            )}
                            <td className="p-2 text-right text-xs font-bold text-ink tabular-nums tabular-nums align-top pt-3.5">
                              {isPerdin && it.noNominalFinance ? (
                                <span className="text-info-text font-sans">Tanpa nominal</span>
                              ) : (
                                formatIDR(sub)
                              )}
                            </td>
                            <td className="p-2 text-center align-top pt-2">
                              <button
                                type="button"
                                aria-label="Hapus Baris"
                                disabled={items.length <= 1}
                                title={items.length <= 1 ? 'Minimal tersisa 1 baris' : 'Hapus baris ini'}
                                onClick={() =>
                                  setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                                }
                                className="p-2 rounded-lg text-danger-text hover:bg-danger-bg cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {errors.items && (
                  <p className="text-xs font-medium text-danger-text">{errors.items}</p>
                )}

                {/* + Tambah item button BELOW the table */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        { desc: '', qty: 1, price: 0, isTaxablePph: true, disbursed: false }
                      ])
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] border border-line-strong bg-surface hover:bg-surface-hover text-ink text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah item</span>
                  </button>
                  {isProc && (
                    <span className="text-xs text-ink-muted">
                      Multi-Vendor: Rekening pada pencairan bersifat opsional.
                    </span>
                  )}
                </div>

                {/* Supplier Biaya Lainnya (+) & Potongan (-) inside Card 2 */}
                {isSup && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-3 border-t border-line">
                    {/* Biaya Lainnya (+) */}
                    <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          Biaya Lainnya (+)
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {['Biaya Pengiriman', 'Biaya Packing', 'Biaya Lainnya'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                setSupplierAdditionalFees((prev) => [...prev, { label: preset, amount: 0 }])
                              }
                              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded-lg bg-surface border border-line text-info-text text-xs font-bold hover:bg-info-bg cursor-pointer"
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      {supplierAdditionalFees.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          Opsional: ongkir, packing, atau biaya tambahan lain.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {supplierAdditionalFees.map((fee, fIdx) => (
                            <div key={fIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                              <input
                                type="text"
                                value={fee.label}
                                onChange={(e) =>
                                  setSupplierAdditionalFees((prev) =>
                                    prev.map((x, i) => (i === fIdx ? { ...x, label: e.target.value } : x))
                                  )
                                }
                                placeholder="Nama biaya"
                                className="w-full sm:flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-lg border border-line bg-surface text-base sm:text-xs"
                              />
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                aria-label={`Nominal ${fee.label || 'Biaya Lainnya'}`}
                                value={fee.amount}
                                onChange={(e) =>
                                  setSupplierAdditionalFees((prev) =>
                                    prev.map((x, i) => (i === fIdx ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x))
                                  )
                                }
                                placeholder="Rp"
                                className="flex-1 sm:flex-none sm:w-28 min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-lg border border-line bg-surface text-base sm:text-xs text-right tabular-nums"
                              />
                              <button
                                type="button"
                                aria-label="Hapus Biaya Lainnya"
                                onClick={() => setSupplierAdditionalFees((prev) => prev.filter((_, i) => i !== fIdx))}
                                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center rounded-lg text-danger-text hover:opacity-80 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Potongan (-) */}
                    <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          Potongan Tagihan (-)
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {['Diskon', 'Potongan Uang Muka Sebelumnya', 'Potongan Retur / Lainnya'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                setSupplierDeductions((prev) => [...prev, { label: preset, amount: 0 }])
                              }
                              className="min-h-[44px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded-lg bg-surface border border-line text-warning-text text-xs font-bold hover:bg-warning-bg cursor-pointer"
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      {supplierDeductions.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          Opsional: diskon atau potongan uang muka sebelumnya.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {supplierDeductions.map((ded, dIdx) => (
                            <div key={dIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                              <input
                                type="text"
                                value={ded.label}
                                onChange={(e) =>
                                  setSupplierDeductions((prev) =>
                                    prev.map((x, i) => (i === dIdx ? { ...x, label: e.target.value } : x))
                                  )
                                }
                                placeholder="Nama potongan"
                                className="w-full sm:flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-lg border border-line bg-surface text-base sm:text-xs"
                              />
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                aria-label={`Nominal ${ded.label || 'Potongan'}`}
                                value={ded.amount}
                                onChange={(e) =>
                                  setSupplierDeductions((prev) =>
                                    prev.map((x, i) => (i === dIdx ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x))
                                  )
                                }
                                placeholder="Rp"
                                className="flex-1 sm:flex-none sm:w-28 min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-lg border border-line bg-surface text-base sm:text-xs text-right tabular-nums"
                              />
                              <button
                                type="button"
                                aria-label="Hapus Potongan"
                                onClick={() => setSupplierDeductions((prev) => prev.filter((_, i) => i !== dIdx))}
                                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center rounded-lg text-danger-text hover:opacity-80 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mobile (<640px) Pajak subsection inside Rincian item / RAB */}
            {isMobile && !isSnack && (
              <div className="pt-3 border-t border-line space-y-2.5">
                <h3 className="text-xs font-bold text-ink">Pajak</h3>
                {renderTaxControls()}
              </div>
            )}
            </div>
            )}
          </section>

          {/* CARD 3: Pencairan & lampiran */}
          <section className="bg-surface rounded-[var(--radius-card)] border border-line overflow-hidden">
            {isMobile ? (
              <button
                type="button"
                aria-expanded={openSections.disbursement}
                onClick={() => toggleSection('disbursement')}
                className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="text-sm font-extrabold text-ink truncate">Pencairan &amp; lampiran</span>
                <span className="inline-flex items-center gap-2 shrink-0">
                  {renderSectionBadge(missingCounts.disbursement, false)}
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted transition-transform ${openSections.disbursement ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-6">
                <h2 className="text-sm font-extrabold text-ink">Pencairan &amp; lampiran</h2>
                {/* Segmented control: Transfer / Cash */}
                <div
                  role="tablist"
                  aria-label="Metode Pencairan"
                  className="inline-grid grid-cols-2 p-1 rounded-[var(--radius-control)] bg-surface-hover border border-line"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={disburseMethod === 'Transfer'}
                    onClick={() => setDisburseMethod('Transfer')}
                    className={`min-h-[44px] sm:min-h-0 sm:h-8 px-4 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      disburseMethod === 'Transfer'
                        ? 'bg-surface text-info-text shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Transfer
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={disburseMethod === 'Cash'}
                    onClick={() => setDisburseMethod('Cash')}
                    className={`min-h-[44px] sm:min-h-0 sm:h-8 px-4 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      disburseMethod === 'Cash'
                        ? 'bg-surface text-info-text shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Cash
                  </button>
                </div>
              </div>
            )}

            {(!isMobile || openSections.disbursement) && (
              <div className={`${isMobile ? 'px-4 pb-4 pt-3 border-t border-line' : 'px-6 pb-6 pt-4'} space-y-4`}>
                {isMobile && (
                  <div
                    role="tablist"
                    aria-label="Metode Pencairan"
                    className="grid grid-cols-2 p-1 rounded-[var(--radius-control)] bg-surface-hover border border-line"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={disburseMethod === 'Transfer'}
                      onClick={() => setDisburseMethod('Transfer')}
                      className={`min-h-[44px] px-4 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        disburseMethod === 'Transfer'
                          ? 'bg-surface text-info-text shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Transfer
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={disburseMethod === 'Cash'}
                      onClick={() => setDisburseMethod('Cash')}
                      className={`min-h-[44px] px-4 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        disburseMethod === 'Cash'
                          ? 'bg-surface text-info-text shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      Cash
                    </button>
                  </div>
                )}

            {disburseMethod === 'Transfer' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="f-bank" className="block text-xs font-semibold text-ink">
                        Bank tujuan
                      </label>
                      {!addingCustomBank && (
                        <button
                          type="button"
                          onClick={() => setAddingCustomBank(true)}
                          className="min-h-[44px] -my-2 inline-flex items-center sm:min-h-0 sm:my-0 text-xs font-bold text-info-text hover:underline cursor-pointer"
                        >
                          + Tambah Bank
                        </button>
                      )}
                    </div>
                    <select
                      id="f-bank"
                      value={bank}
                      onChange={(e) => {
                        if (e.target.value === '__ADD_BANK__') {
                          setAddingCustomBank(true);
                        } else {
                          setBank(e.target.value);
                        }
                      }}
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    >
                      {(bank && !effectiveBankList.includes(bank) ? [bank, ...effectiveBankList] : effectiveBankList).map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      <option value="__ADD_BANK__">+ Tambah Bank Baru...</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="f-acc-number" className="block text-xs font-semibold text-ink mb-1.5">
                      No. rekening
                    </label>
                    <input
                      id="f-acc-number"
                      type="text"
                      inputMode="numeric"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder={isProc ? 'Opsional u/ Multi-Vendor' : 'Nomor rekening tujuan'}
                      className={`${INPUT_BASE} font-mono tabular-nums ${INPUT_NORMAL}`}
                    />
                  </div>
                  <div>
                    <label htmlFor="f-acc-name" className="block text-xs font-semibold text-ink mb-1.5">
                      Atas nama
                    </label>
                    <input
                      id="f-acc-name"
                      type="text"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      placeholder="Nama penerima / supplier"
                      className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                    />
                  </div>
                </div>

                {addingCustomBank && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line">
                    <input
                      type="text"
                      aria-label="Nama Bank Baru"
                      value={customBankName}
                      onChange={(e) => setCustomBankName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCustomBank();
                        }
                      }}
                      placeholder="Nama bank baru (mis. CIMB Niaga / SeaBank)"
                      className="flex-1 min-w-[180px] min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-lg border border-line-strong bg-surface text-base sm:text-xs outline-none focus:border-info"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomBank}
                      className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-lg bg-info hover:opacity-90 text-white text-xs font-bold cursor-pointer"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingCustomBank(false);
                        setCustomBankName('');
                      }}
                      className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-lg border border-line-strong text-xs font-semibold text-ink-muted cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="f-cash-loc" className="block text-xs font-semibold text-ink mb-1.5">
                    Lokasi kas pengambilan
                  </label>
                  <select
                    id="f-cash-loc"
                    value={cashLocation}
                    onChange={(e) => setCashLocation(e.target.value)}
                    className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                  >
                    <option value="Kas Besar Kantor Pusat">Kas Besar Kantor Pusat</option>
                    <option value="Kas Kecil Central Kitchen">Kas Kecil Central Kitchen</option>
                    <option value="Kas Kasir Outlet">Kas Kasir Outlet</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-cash-recv" className="block text-xs font-semibold text-ink mb-1.5">
                    Nama penerima cash
                  </label>
                  <input
                    id="f-cash-recv"
                    type="text"
                    value={cashReceiver}
                    onChange={(e) => setCashReceiver(e.target.value)}
                    placeholder="Nama karyawan penerima"
                    className={`${INPUT_BASE} ${INPUT_NORMAL}`}
                  />
                </div>
              </div>
            )}

            {/* Drag-and-Drop Attachments (> 5 files supported) */}
            <div className="pt-2 border-t border-line space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-ink">
                  Lampiran dokumen (PDF / gambar, mendukung &gt; 5 file)
                </label>
                {attachmentFiles.length > 0 && (
                  <span className="text-xs font-semibold text-info-text tabular-nums">
                    {attachmentFiles.length} file
                  </span>
                )}
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragOver(false);
                }}
                onDrop={(e) => void handleDropFiles(e)}
                className={`flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-[var(--radius-control)] border-2 border-dashed text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-info bg-info-bg text-info-text'
                    : 'border-line-strong bg-surface-muted hover:border-info text-ink-muted'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-surface border border-line flex items-center justify-center text-info-text">
                  <Upload className="w-4 h-4" />
                </div>
                <div className="text-xs font-semibold">
                  {attachmentLoading
                    ? 'Memproses dokumen lampiran...'
                    : 'Seret & lepas file ke sini, atau klik untuk memilih file'}
                </div>
                <div className="text-xs text-ink-muted">
                  Format PDF, JPG, PNG · Bisa pilih lebih dari 5 file sekaligus
                </div>
                <input type="file" multiple accept=".pdf,image/*" onChange={handleFileChange} className="hidden" />
              </label>

              {attachmentFiles.length > 0 && (
                <div className="space-y-1.5">
                  {attachmentFiles.map((f, fIdx) => {
                    const previewIdx = attachmentPreviewDocs.findIndex(
                      (d) => d.id === (f.id || `Lampiran User-${fIdx}-${f.fileName}`)
                    );
                    const sizeText = formatFileSize(f.fileSize);
                    const pageCountText = f.pages && f.pages.length > 1 ? `${f.pages.length} hal` : '';
                    return (
                      <div
                        key={f.id || `${f.fileName}-${fIdx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-ink-muted shrink-0" />
                          <button
                            type="button"
                            onClick={() => previewIdx >= 0 && setPreviewState({ open: true, index: previewIdx })}
                            disabled={previewIdx < 0}
                            className="truncate font-semibold text-ink hover:text-info-text text-left cursor-pointer disabled:cursor-default"
                            title={previewIdx >= 0 ? 'Preview dokumen' : undefined}
                          >
                            {f.fileName}
                          </button>
                          {(sizeText || pageCountText) && (
                            <span className="text-xs text-ink-muted shrink-0 tabular-nums">
                              {[sizeText, pageCountText].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                          {previewIdx >= 0 && (
                            <button
                              type="button"
                              onClick={() => setPreviewState({ open: true, index: previewIdx })}
                              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line bg-surface hover:bg-info-bg hover:text-info-text text-xs font-semibold cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Preview</span>
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Hapus ${f.fileName}`}
                            onClick={() => handleRemoveAttachmentFile(fIdx)}
                            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center rounded-lg text-danger-text hover:bg-danger-bg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky White Ringkasan (~390px) — Desktop & Tablet only */}
        {!isMobile && (
          <aside className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto space-y-4">
            <section className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-ink">Ringkasan</h2>

              {!isSnack && (
                <div className="pb-3.5 border-b border-line">
                  {renderTaxControls()}
                </div>
              )}

              {renderBreakdownAndApproval()}

              {/* Kirim & Batal Actions (Desktop) */}
              <div className="pt-3.5 border-t border-line space-y-2">
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>{isEditMode ? 'Simpan Perubahan' : 'Kirim'}</span>
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={onClose}
                  className="w-full h-10 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink text-xs font-semibold cursor-pointer transition-colors"
                >
                  Batal
                </motion.button>
              </div>
            </section>
          </aside>
        )}

        {/* Mobile (<640px) spacer so content scrolls cleanly above sticky bar */}
        {isMobile && <div className="h-24" aria-hidden="true" />}

        {/* Mobile (<640px) Sticky Bottom Total (tappable -> Ringkasan sheet) + Kirim Bar */}
        {isMobile && (
          <div
            style={{ bottom: keyboardInset }}
            className={`fixed inset-x-0 z-40 bg-surface border-t border-line px-4 pt-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] flex items-center justify-between gap-3 ${
              keyboardInset > 0
                ? 'pb-2.5'
                : 'pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            <button
              type="button"
              onClick={() => setSummarySheetOpen(true)}
              aria-label="Lihat ringkasan perhitungan dan alur approval"
              className="min-w-0 min-h-[44px] flex-1 flex flex-col items-start justify-center text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted leading-tight">
                <span>Total bersih</span>
                <ChevronUp className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              </span>
              <span className="text-lg font-extrabold text-ink tabular-nums whitespace-nowrap leading-tight">
                {formatIDR(totals.net)}
              </span>
            </button>
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={isSubmitting}
              className="min-h-[48px] px-5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{isEditMode ? 'Simpan' : 'Kirim'}</span>
            </motion.button>
          </div>
        )}

        {/* Mobile (<640px) Bottom Sheet: Data Penginput & Waktu */}
        <AnimatePresence>
          {isMobile && metaSheetOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMetaSheetOpen(false)}
              className="fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
              role="dialog"
              aria-modal="true"
              aria-label="Ubah Data Penginput dan Waktu"
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[85dvh] rounded-t-[var(--radius-modal)] bg-surface border-t border-line flex flex-col overflow-hidden pb-safe"
              >
                <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
                  <div className="w-10 h-1 rounded-full bg-line-strong" />
                </div>
                <div className="px-4 py-2.5 border-b border-line flex items-center justify-between gap-2 shrink-0">
                  <h3 className="text-sm font-extrabold text-ink">Penginput &amp; Waktu</h3>
                  <button
                    type="button"
                    onClick={() => setMetaSheetOpen(false)}
                    aria-label="Tutup"
                    className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto space-y-3.5">
                  {renderRequesterField()}
                  {renderDivisionField()}
                  {renderSubDivisionField()}
                  {renderRegionalField()}
                  <div className="grid grid-cols-2 gap-3">
                    {renderDateField()}
                    {renderTimeField()}
                  </div>
                </div>
                <div className="p-4 pt-2 border-t border-line shrink-0">
                  <button
                    type="button"
                    onClick={() => setMetaSheetOpen(false)}
                    className="w-full min-h-[44px] rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm font-bold cursor-pointer"
                  >
                    Selesai
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile (<640px) Bottom Sheet: Ringkasan */}
        <AnimatePresence>
          {isMobile && summarySheetOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setSummarySheetOpen(false)}
              className="fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
              role="dialog"
              aria-modal="true"
              aria-label="Ringkasan Pengajuan"
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[85dvh] rounded-t-[var(--radius-modal)] bg-surface border-t border-line flex flex-col overflow-hidden pb-safe"
              >
                <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
                  <div className="w-10 h-1 rounded-full bg-line-strong" />
                </div>
                <div className="px-4 py-2.5 border-b border-line flex items-center justify-between gap-2 shrink-0">
                  <h3 className="text-sm font-extrabold text-ink">Ringkasan</h3>
                  <button
                    type="button"
                    onClick={() => setSummarySheetOpen(false)}
                    aria-label="Tutup Ringkasan"
                    className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto space-y-4">
                  {renderBreakdownAndApproval()}
                </div>
                <div className="p-4 pt-2 border-t border-line shrink-0">
                  <button
                    type="button"
                    onClick={() => setSummarySheetOpen(false)}
                    className="w-full min-h-[44px] rounded-[var(--radius-control)] border border-line-strong bg-surface hover:bg-surface-hover text-ink text-sm font-semibold cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>

      <DocumentPreviewModal
        open={previewState.open}
        documents={attachmentPreviewDocs}
        initialIndex={previewState.index}
        onClose={() => setPreviewState((p) => ({ ...p, open: false }))}
      />
    </div>
  );
};
