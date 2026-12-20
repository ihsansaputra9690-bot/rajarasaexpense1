import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  PauseCircle,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  BatchDisburseProofMap,
  Expense,
  FinanceSlaSettings,
  UploadedProofData,
  UserAccount
} from '../types/expense';
import {
  buildWhatsAppReminderUrl,
  calculateExpenseTotals,
  canUserDisburse,
  evaluateFinanceSla,
  formatDateID,
  formatIDR,
  getExpenseItemNumbers,
  getLocalTodayDateStr,
  getPartialProgress,
  isEligibleForBatchDisburse,
  isFixedSupplierUnit,
  isMultiBatchUnit,
  normalizeFinanceSlaSettings
} from '../utils/expenseLogic';
import { processUploadedFile } from '../utils/mediaUtils';
import {
  QueueListView,
  QueueRowMenuButton,
  QueueRowMenuPortal,
  useQueueRowMenu,
  type QueueColumnDef,
  type QueueSecondaryAction
} from './QueueListView';
import { MobileBottomSheet } from './MobilePrimitives';
import { MobileFilterSheet } from './MobileFilterSheet';
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
  TableCell,
  TableRow,
  type BadgeVariant
} from './ui';

export type DisbursementQueueTabId = 'ALL' | 'READY' | 'PARTIAL' | 'HOLD';

export interface DisbursementQueueViewProps {
  expenses: Expense[];
  activeUser: UserAccount;
  departments: string[];
  subDivisions?: Record<string, string[]>;
  allowedUnits: string[];
  activeUnit: string;
  searchQuery: string;
  filterDept: string;
  filterSubDivision?: string;
  filterStatus: string;
  filterDateFrom: string;
  filterDateTo: string;
  filterTimeMode: 'ALL' | 'BEFORE_14' | 'AFTER_14';
  filterTimeFrom: string;
  filterTimeTo: string;
  hideCancelled: boolean;
  selectedBatchIds: Set<string>;
  financeSlaSettings?: FinanceSlaSettings;
  onChangeUnit: (u: string) => void;
  onChangeSearch: (q: string) => void;
  onChangeDept: (d: string) => void;
  onChangeSubDivision?: (sd: string) => void;
  onChangeStatus: (s: string) => void;
  onChangeDateFrom: (v: string) => void;
  onChangeDateTo: (v: string) => void;
  onChangeTimeMode: (m: 'ALL' | 'BEFORE_14' | 'AFTER_14') => void;
  onChangeTimeFrom: (v: string) => void;
  onChangeTimeTo: (v: string) => void;
  onChangeHideCancelled: (v: boolean) => void;
  onResetFilters: () => void;
  onToggleBatchSelect: (id: string, checked: boolean) => void;
  onToggleSelectAllBatch: (checked: boolean, eligibleIds: string[]) => void;
  onExecuteSingleDisburse: (
    expId: string,
    date: string,
    ref: string,
    proof?: UploadedProofData
  ) => void;
  onExecuteBatchDisburse: (
    date: string,
    proof?: UploadedProofData,
    proofsById?: BatchDisburseProofMap
  ) => void;
  onExecuteBatchHold?: (reason: string) => void;
  onOpenDetail: (id: string) => void;
  onExportPDF: (id: string) => void;
}

const DISBURSEMENT_STATUS_OPTIONS = [
  'Siap Dicairkan',
  'Dicairkan Parsial',
  'Hold Finance'
];

const STATUS_BADGE_MAP: Record<string, BadgeVariant> = {
  'Siap Dicairkan': 'info',
  'Dicairkan Parsial': 'info',
  'Hold Finance': 'warning'
};

function getSlaShortText(exp: Expense, financeSlaSettings?: FinanceSlaSettings): string {
  const sla = evaluateFinanceSla(exp, financeSlaSettings);
  if (sla.status === 'on_track') return `Sisa ${sla.remainingWorkdays}h (${formatDateID(sla.deadlineDate)})`;
  if (sla.status === 'due_today') return 'Jatuh tempo hari ini';
  if (sla.status === 'overdue') return `Lewat SLA +${sla.overdueWorkdays}h`;
  if (sla.status === 'paused') return 'SLA dijeda (Hold)';
  return '';
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return isMobile;
}

export const DisbursementQueueView: React.FC<DisbursementQueueViewProps> = ({
  expenses,
  activeUser,
  departments,
  subDivisions = {},
  allowedUnits,
  activeUnit,
  searchQuery,
  filterDept,
  filterSubDivision = 'ALL',
  filterStatus,
  filterDateFrom,
  filterDateTo,
  filterTimeMode,
  filterTimeFrom,
  filterTimeTo,
  hideCancelled,
  selectedBatchIds,
  financeSlaSettings,
  onChangeUnit,
  onChangeSearch,
  onChangeDept,
  onChangeSubDivision,
  onChangeStatus,
  onChangeDateFrom,
  onChangeDateTo,
  onChangeTimeMode,
  onChangeTimeFrom,
  onChangeTimeTo,
  onChangeHideCancelled,
  onResetFilters,
  onToggleBatchSelect,
  onToggleSelectAllBatch,
  onExecuteSingleDisburse,
  onExecuteBatchDisburse,
  onExecuteBatchHold,
  onOpenDetail,
  onExportPDF
}) => {
  const isMobile = useIsMobileViewport();
  const canDisburse = canUserDisburse(activeUser);
  const [activeTab, setActiveTab] = useState<DisbursementQueueTabId>('ALL');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [showDesktopFilters, setShowDesktopFilters] = useState(false);

  // Batch disburse & hold state (matching ExpenseTable)
  const [batchDisburseDate, setBatchDisburseDate] = useState(() => getLocalTodayDateStr());
  const [batchDisburseBusy, setBatchDisburseBusy] = useState(false);
  const [batchDisburseProofsById, setBatchDisburseProofsById] = useState<BatchDisburseProofMap>({});
  const [uploadingProofRowId, setUploadingProofRowId] = useState<string | null>(null);
  const [showBatchHoldBar, setShowBatchHoldBar] = useState(false);
  const [batchHoldReason, setBatchHoldReason] = useState('');

  // Single-row "Cairkan" confirmation sheet/modal state
  const [confirmExpense, setConfirmExpense] = useState<Expense | null>(null);
  const [singleDate, setSingleDate] = useState(() => getLocalTodayDateStr());
  const [singleRef, setSingleRef] = useState('');
  const [singleProof, setSingleProof] = useState<UploadedProofData | null>(null);
  const [singleProofUploading, setSingleProofUploading] = useState(false);
  const [singleSubmitting, setSingleSubmitting] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);

  const { openMenu, menuRef, toggleMenu, closeMenu } = useQueueRowMenu<Expense>((e) => e.id);

  const normalizedSlaCfg = useMemo(
    () => normalizeFinanceSlaSettings(financeSlaSettings),
    [financeSlaSettings]
  );

  const readyRows = useMemo(
    () => expenses.filter((e) => e.status === 'Siap Dicairkan'),
    [expenses]
  );
  const partialRows = useMemo(
    () => expenses.filter((e) => e.status === 'Dicairkan Parsial'),
    [expenses]
  );
  const holdRows = useMemo(
    () => expenses.filter((e) => e.status === 'Hold Finance'),
    [expenses]
  );

  const displayed = useMemo(() => {
    if (activeTab === 'READY') return readyRows;
    if (activeTab === 'PARTIAL') return partialRows;
    if (activeTab === 'HOLD') return holdRows;
    return expenses;
  }, [activeTab, expenses, readyRows, partialRows, holdRows]);

  const isRowBatchEligible = (e: Expense) =>
    canDisburse && isEligibleForBatchDisburse(e);

  const eligibleForUser = displayed.filter(isRowBatchEligible);
  const hasBatchEligible = eligibleForUser.length > 0;
  const selectedItems = eligibleForUser.filter((e) => selectedBatchIds.has(e.id));
  const allEligibleChecked =
    hasBatchEligible && eligibleForUser.every((e) => selectedBatchIds.has(e.id));
  const selectedTotalNominal = selectedItems.reduce(
    (s, e) => s + calculateExpenseTotals(e).net,
    0
  );
  const uploadedSelectedProofCount = selectedItems.filter((it) =>
    Boolean(batchDisburseProofsById[it.id])
  ).length;

  const tabs: { id: DisbursementQueueTabId; label: string; count: number }[] = [
    { id: 'ALL', label: 'Semua', count: expenses.length },
    { id: 'READY', label: 'Siap Dicairkan', count: readyRows.length },
    { id: 'PARTIAL', label: 'Dicairkan Parsial', count: partialRows.length },
    { id: 'HOLD', label: 'Hold Finance', count: holdRows.length }
  ];

  const hasActiveFilter = Boolean(
    activeUnit !== 'ALL' ||
      searchQuery.trim() !== '' ||
      filterDept !== 'ALL' ||
      filterSubDivision !== 'ALL' ||
      filterStatus !== 'ALL' ||
      filterDateFrom !== '' ||
      filterDateTo !== '' ||
      filterTimeMode !== 'ALL' ||
      filterTimeFrom !== '' ||
      filterTimeTo !== ''
  );

  const activeFilterCount = [
    activeUnit !== 'ALL',
    filterDept !== 'ALL',
    filterSubDivision !== 'ALL',
    filterStatus !== 'ALL',
    filterDateFrom !== '' || filterDateTo !== '',
    filterTimeMode !== 'ALL' || filterTimeFrom !== '' || filterTimeTo !== '',
    !hideCancelled
  ].filter(Boolean).length;

  const availableSubDivFilterList = useMemo(
    () =>
      filterDept !== 'ALL'
        ? subDivisions[filterDept] || []
        : Array.from(new Set(Object.values(subDivisions).flat().filter(Boolean))),
    [filterDept, subDivisions]
  );

  const readyTotalNominal = useMemo(
    () => readyRows.reduce((s, e) => s + calculateExpenseTotals(e).net, 0),
    [readyRows]
  );

  const columns: QueueColumnDef[] = useMemo(() => {
    if (hasBatchEligible) {
      return [
        {
          id: 'select',
          label: (
            <input
              type="checkbox"
              aria-label="Pilih semua siap cair"
              checked={allEligibleChecked}
              onChange={(e) =>
                onToggleSelectAllBatch(
                  e.target.checked,
                  eligibleForUser.map((x) => x.id)
                )
              }
              className="w-4 h-4 rounded accent-success cursor-pointer align-middle"
            />
          ),
          align: 'center',
          className: 'w-[5%] !px-2 overflow-visible text-clip'
        },
        { id: 'formPurpose', label: 'No. Form + Keperluan', align: 'left', className: 'w-[25%]' },
        { id: 'payment', label: 'Rekening / Metode', align: 'left', className: 'w-[20%]' },
        { id: 'total', label: 'Total bersih', align: 'right', className: 'w-[13%] pr-5' },
        { id: 'status', label: 'Status', align: 'left', className: 'w-[21%] pl-5' },
        { id: 'actions', label: 'Aksi', align: 'right', className: 'w-[16%]' }
      ];
    }
    return [
      { id: 'formPurpose', label: 'No. Form + Keperluan', align: 'left', className: 'w-[28%]' },
      { id: 'payment', label: 'Rekening / Metode', align: 'left', className: 'w-[21%]' },
      { id: 'total', label: 'Total bersih', align: 'right', className: 'w-[13%] pr-5' },
      { id: 'status', label: 'Status', align: 'left', className: 'w-[22%] pl-5' },
      { id: 'actions', label: 'Aksi', align: 'right', className: 'w-[16%]' }
    ];
  }, [hasBatchEligible, allEligibleChecked, eligibleForUser, onToggleSelectAllBatch]);

  const handleOpenDetailOnce = (id: string) => {
    if (openingId === id) return;
    setOpeningId(id);
    onOpenDetail(id);
    window.setTimeout(() => {
      setOpeningId((curr) => (curr === id ? null : curr));
    }, 350);
  };

  const canQuickDisburseRow = (exp: Expense) =>
    canDisburse && isEligibleForBatchDisburse(exp);

  const canOpenDisburseFlow = (exp: Expense) =>
    canDisburse && (exp.status === 'Siap Dicairkan' || exp.status === 'Dicairkan Parsial');

  const handleRowPrimaryAction = (exp: Expense) => {
    if (canQuickDisburseRow(exp)) {
      setConfirmExpense(exp);
      setSingleDate(getLocalTodayDateStr());
      setSingleRef('');
      setSingleProof(null);
      setCopiedAccount(false);
      setSingleSubmitting(false);
      return;
    }
    handleOpenDetailOnce(exp.id);
  };

  const handleCloseSingleSheet = () => {
    if (singleSubmitting) return;
    setConfirmExpense(null);
    setSingleProof(null);
    setSingleRef('');
    setCopiedAccount(false);
  };

  const handleSingleProofUpload = async (file?: File | null) => {
    if (!file) return;
    setSingleProofUploading(true);
    try {
      const p = await processUploadedFile(file, 4);
      setSingleProof({ fileName: p.fileName, dataUrl: p.dataUrl, pages: p.pages });
    } finally {
      setSingleProofUploading(false);
    }
  };

  const handleCopyAccountNumber = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 1800);
    }
  };

  const handleConfirmSingleDisburse = () => {
    if (!confirmExpense || singleSubmitting || singleProofUploading) return;
    setSingleSubmitting(true);
    const targetId = confirmExpense.id;
    const dateVal = singleDate || getLocalTodayDateStr();
    const refVal = singleRef.trim();
    const proofVal = singleProof || undefined;
    setConfirmExpense(null);
    setSingleProof(null);
    setSingleRef('');
    setCopiedAccount(false);
    onExecuteSingleDisburse(targetId, dateVal, refVal, proofVal);
    window.setTimeout(() => setSingleSubmitting(false), 400);
  };

  const handleRowBatchProofUpload = async (expenseId: string, file?: File | null) => {
    if (!file) return;
    setUploadingProofRowId(expenseId);
    try {
      const p = await processUploadedFile(file, 4);
      setBatchDisburseProofsById((prev) => ({
        ...prev,
        [expenseId]: { fileName: p.fileName, dataUrl: p.dataUrl, pages: p.pages }
      }));
    } finally {
      setUploadingProofRowId((curr) => (curr === expenseId ? null : curr));
    }
  };

  const handleFillMissingBatchProofs = async (file?: File | null) => {
    if (!file || selectedItems.length === 0) return;
    setBatchDisburseBusy(true);
    try {
      const p = await processUploadedFile(file, 4);
      const proofData: UploadedProofData = { fileName: p.fileName, dataUrl: p.dataUrl, pages: p.pages };
      setBatchDisburseProofsById((prev) => {
        const next = { ...prev };
        selectedItems.forEach((it) => {
          if (!next[it.id]) next[it.id] = proofData;
        });
        return next;
      });
    } finally {
      setBatchDisburseBusy(false);
    }
  };

  const handleBatchDisburseTrigger = () => {
    if (batchDisburseBusy || selectedItems.length === 0) return;
    const scopedProofs: BatchDisburseProofMap = {};
    selectedItems.forEach((it) => {
      if (batchDisburseProofsById[it.id]) {
        scopedProofs[it.id] = batchDisburseProofsById[it.id];
      }
    });
    setBatchDisburseBusy(true);
    onExecuteBatchDisburse(batchDisburseDate, undefined, scopedProofs);
    window.setTimeout(() => setBatchDisburseBusy(false), 400);
  };

  const getSecondaryActions = (exp: Expense): QueueSecondaryAction[] => {
    const showDetailInMenu = canOpenDisburseFlow(exp);
    const items: QueueSecondaryAction[] = [];
    if (showDetailInMenu) {
      items.push({
        id: 'detail',
        label: 'Lihat Detail',
        icon: <Eye className="w-3.5 h-3.5 text-ink-muted shrink-0" />,
        onClick: () => handleOpenDetailOnce(exp.id)
      });
    }
    items.push(
      {
        id: 'pdf',
        label: 'Export PDF',
        icon: <Printer className="w-3.5 h-3.5 text-ink-muted shrink-0" />,
        onClick: () => onExportPDF(exp.id)
      },
      {
        id: 'wa',
        label: 'Kirim Reminder WA',
        icon: <ExternalLink className="w-3.5 h-3.5 shrink-0" />,
        href: buildWhatsAppReminderUrl(exp),
        external: true,
        tone: 'success'
      }
    );
    return items;
  };

  const summaryNode =
    readyRows.length > 0 ? (
      <button
        type="button"
        onClick={() => setActiveTab('READY')}
        className="text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer text-left tabular-nums"
      >
        Siap cair:{' '}
        <span className="font-semibold text-ink">{readyRows.length} dokumen</span>
        {' · '}
        Total bersih{' '}
        <span className="font-semibold text-ink">{formatIDR(readyTotalNominal)}</span>
      </button>
    ) : undefined;

  const toolbarNode = (
    <div className="flex items-center gap-2 w-full sm:w-auto">
      <Input
        type="text"
        isSearch
        aria-label="Cari dokumen pencairan"
        value={searchQuery}
        onChange={(e) => onChangeSearch(e.target.value)}
        placeholder="Cari form / pemohon..."
        containerClassName="flex-1 sm:w-64"
        className="min-h-[44px] text-base sm:min-h-0 sm:h-9 sm:text-xs"
      />
      <div className="sm:hidden shrink-0">
        <Button
          variant="secondary"
          size="md"
          onClick={() => setShowMobileFilterSheet(true)}
          leftIcon={<SlidersHorizontal className="w-4 h-4" />}
          className={`min-h-[44px] px-3.5 ${
            activeFilterCount > 0 ? 'border-brand/40 bg-brand-soft text-brand-text' : ''
          }`}
        >
          {activeFilterCount > 0 ? `Filter · ${activeFilterCount}` : 'Filter'}
        </Button>
      </div>
      <div className="hidden sm:block shrink-0">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setShowDesktopFilters((v) => !v)}
          leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
          aria-expanded={showDesktopFilters}
          className={
            activeFilterCount > 0 ? 'border-brand/40 bg-brand-soft text-brand-text' : ''
          }
        >
          {activeFilterCount > 0 ? `Filter (${activeFilterCount})` : 'Filter'}
        </Button>
      </div>
    </div>
  );

  const desktopFilterBar = showDesktopFilters ? (
    <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line">
      <Select
        aria-label="Filter unit"
        value={activeUnit}
        onChange={(e) => onChangeUnit(e.target.value)}
        className="h-9 text-xs"
      >
        <option value="ALL">Semua Unit</option>
        {allowedUnits.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Filter departemen"
        value={filterDept}
        onChange={(e) => onChangeDept(e.target.value)}
        className="h-9 text-xs"
      >
        <option value="ALL">Semua Departemen</option>
        {departments.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
      {onChangeSubDivision && availableSubDivFilterList.length > 0 && (
        <Select
          aria-label="Filter sub-divisi"
          value={filterSubDivision}
          onChange={(e) => onChangeSubDivision(e.target.value)}
          className="h-9 text-xs"
        >
          <option value="ALL">Semua Sub-Divisi</option>
          {availableSubDivFilterList.map((sd) => (
            <option key={sd} value={sd}>
              {sd}
            </option>
          ))}
        </Select>
      )}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          onClick={onResetFilters}
          disabled={!hasActiveFilter}
        >
          Reset Filter
        </Button>
      </div>
    </div>
  ) : null;

  const batchDisburseBar = hasBatchEligible ? (
    <div className="p-3.5 sm:p-4 rounded-[var(--radius-control)] bg-success-bg/60 border border-success-border space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 font-semibold text-ink cursor-pointer min-h-[36px] sm:min-h-0">
            <input
              type="checkbox"
              checked={allEligibleChecked}
              onChange={(e) =>
                onToggleSelectAllBatch(
                  e.target.checked,
                  eligibleForUser.map((x) => x.id)
                )
              }
              className="w-4 h-4 rounded accent-success cursor-pointer"
            />
            <span>Pilih Semua Siap Cair ({eligibleForUser.length} dokumen)</span>
          </label>
          {selectedItems.length > 0 && (
            <span className="font-semibold text-success-text tabular-nums">
              {selectedItems.length} terpilih · {formatIDR(selectedTotalNominal)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="date"
            aria-label="Tanggal Cair Batch"
            value={batchDisburseDate}
            onChange={(e) => setBatchDisburseDate(e.target.value)}
            className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
          />
          {selectedItems.length > 0 && (
            <label className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer hover:bg-surface-hover transition-colors">
              <Upload className="w-3.5 h-3.5 text-success-text shrink-0" />
              <span>Isi Kosong (1 File)</span>
              <input
                type="file"
                aria-label="Isi Bukti Transfer Batch untuk yang Kosong"
                accept=".pdf,image/*"
                onChange={(e) => {
                  void handleFillMissingBatchProofs(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={selectedItems.length === 0 || batchDisburseBusy || uploadingProofRowId !== null}
            onClick={handleBatchDisburseTrigger}
            leftIcon={<Banknote className="w-3.5 h-3.5" />}
            className="min-h-[44px] sm:min-h-0 sm:h-9 bg-success hover:opacity-90 text-white"
          >
            {batchDisburseBusy ? 'Memproses...' : `Cairkan Terpilih (${selectedItems.length})`}
          </Button>
          {onExecuteBatchHold && (
            <Button
              variant="secondary"
              size="sm"
              disabled={selectedItems.length === 0}
              onClick={() => setShowBatchHoldBar((v) => !v)}
              leftIcon={<PauseCircle className="w-3.5 h-3.5" />}
              className="min-h-[44px] sm:min-h-0 sm:h-9 border-warning-border text-warning-text hover:bg-warning-bg"
            >
              Hold Terpilih
            </Button>
          )}
        </div>
      </div>

      {selectedItems.length > 0 && (
        <div className="pt-2.5 border-t border-success-border space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              Bukti Transfer per Pengajuan Terpilih ({uploadedSelectedProofCount}/{selectedItems.length} terunggah)
            </span>
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {selectedItems.map((item) => {
              const itemTotal = calculateExpenseTotals(item).net;
              const itemProof = batchDisburseProofsById[item.id];
              const isUploadingRow = uploadingProofRowId === item.id;
              const destText =
                item.disburseMethod === 'Cash'
                  ? `Cash · ${item.cashLocation || 'Kas Pusat'}`
                  : `${item.bank || 'Bank'}${item.accountNumber ? ` · ${item.accountNumber}` : ''}${
                      item.accountName ? ` a.n. ${item.accountName}` : ''
                    }`;

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] bg-surface border border-line text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-ink whitespace-nowrap">
                        {item.formNumber}
                      </span>
                      <span className="font-semibold text-ink truncate max-w-[260px]">
                        {item.title}
                      </span>
                    </div>
                    <div className="text-ink-muted truncate mt-0.5 tabular-nums">
                      {destText} · <span className="font-semibold text-ink">{formatIDR(itemTotal)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {itemProof ? (
                      <>
                        <Badge variant="success" className="max-w-[180px] gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{itemProof.fileName}</span>
                        </Badge>
                        <label className="px-2.5 py-1 rounded-[var(--radius-control)] border border-line text-xs font-semibold text-ink-muted hover:bg-surface-hover cursor-pointer transition-colors">
                          <span>Ganti</span>
                          <input
                            type="file"
                            aria-label={`Ganti Bukti Transfer ${item.formNumber}`}
                            accept=".pdf,image/*"
                            onChange={(e) => {
                              void handleRowBatchProofUpload(item.id, e.target.files?.[0] || null);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          aria-label={`Hapus Bukti Transfer ${item.formNumber}`}
                          onClick={() =>
                            setBatchDisburseProofsById((prev) => {
                              const next = { ...prev };
                              delete next[item.id];
                              return next;
                            })
                          }
                          className="p-1.5 text-danger-text hover:opacity-80 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <label className="h-8 px-3 rounded-[var(--radius-control)] border border-success-border bg-success-bg hover:opacity-90 text-success-text text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>{isUploadingRow ? 'Memproses...' : 'Upload Bukti TF'}</span>
                        <input
                          type="file"
                          aria-label={`Bukti Transfer ${item.formNumber}`}
                          accept=".pdf,image/*"
                          onChange={(e) => {
                            void handleRowBatchProofUpload(item.id, e.target.files?.[0] || null);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showBatchHoldBar && onExecuteBatchHold && (
        <div className="pt-2.5 border-t border-success-border flex flex-wrap items-center gap-2">
          {['Kurang dokumen / invoice', 'Data rekening belum lengkap'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setBatchHoldReason(preset)}
              className={`min-h-[36px] px-3 py-1.5 rounded-[var(--radius-control)] text-xs font-semibold border cursor-pointer transition-colors ${
                batchHoldReason === preset
                  ? 'bg-warning border-warning text-white'
                  : 'bg-surface border-warning-border text-warning-text hover:bg-warning-bg'
              }`}
            >
              {preset}
            </button>
          ))}
          <Input
            type="text"
            aria-label="Alasan hold terpilih"
            value={batchHoldReason}
            onChange={(e) => setBatchHoldReason(e.target.value)}
            placeholder="Alasan hold untuk dokumen terpilih..."
            containerClassName="flex-1 min-w-[180px]"
            className="min-h-[44px] sm:min-h-0 sm:h-9 text-base sm:text-xs border-warning-border"
          />
          <Button
            variant="primary"
            size="sm"
            disabled={selectedItems.length === 0 || !batchHoldReason.trim()}
            onClick={() => {
              onExecuteBatchHold(batchHoldReason.trim());
              setBatchHoldReason('');
              setShowBatchHoldBar(false);
            }}
            className="min-h-[44px] sm:min-h-0 sm:h-9 bg-warning hover:opacity-90 text-white"
          >
            Konfirmasi Hold ({selectedItems.length})
          </Button>
        </div>
      )}
    </div>
  ) : null;

  const combinedBatchBar =
    desktopFilterBar || batchDisburseBar ? (
      <div className="space-y-2.5">
        {desktopFilterBar}
        {batchDisburseBar}
      </div>
    ) : undefined;

  const renderConfirmContent = (exp: Expense) => {
    const totals = calculateExpenseTotals(exp);
    const isCash = exp.disburseMethod === 'Cash';
    const hasAccountNumber = Boolean(exp.accountNumber);

    return (
      <div className="space-y-4">
        <div className="rounded-[var(--radius-control)] border border-line bg-surface-muted p-3.5 space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-ink-muted shrink-0">No. Form</span>
            <span className="font-mono font-semibold text-ink text-right whitespace-nowrap">
              {exp.formNumber}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-ink-muted shrink-0">Keperluan</span>
            <span className="font-semibold text-ink text-right">{exp.title}</span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-ink-muted shrink-0">Pemohon</span>
            <span className="font-medium text-ink text-right">
              {exp.requester} ({exp.division})
            </span>
          </div>
          <div className="pt-2.5 border-t border-line flex items-baseline justify-between gap-3">
            <span className="text-xs font-semibold text-ink-muted shrink-0">Nominal Pencairan</span>
            <span className="text-lg font-bold text-ink tabular-nums text-right whitespace-nowrap">
              {formatIDR(totals.net)}
            </span>
          </div>
        </div>

        <div className="rounded-[var(--radius-control)] border border-line bg-surface p-3.5 space-y-2 text-xs">
          <div className="text-ink-muted font-medium">
            {isCash ? 'Lokasi Pengambilan Kas' : 'Rekening Tujuan'}
          </div>
          {isCash ? (
            <div className="text-sm font-semibold text-ink">
              Cash · {exp.cashLocation || 'Kas Pusat'}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-semibold text-ink">{exp.bank || 'Bank'}</div>
                {hasAccountNumber ? (
                  <div className="font-mono text-sm font-bold text-ink break-all">
                    {exp.accountNumber}
                  </div>
                ) : (
                  <div className="text-xs text-ink-muted">(Multi-Vendor / Lihat Detail)</div>
                )}
                {exp.accountName && (
                  <div className="text-xs text-ink-muted">a.n. {exp.accountName}</div>
                )}
              </div>
              {hasAccountNumber && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopyAccountNumber(exp.accountNumber || '')}
                  leftIcon={
                    copiedAccount ? (
                      <Check className="w-3.5 h-3.5 text-success-text" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )
                  }
                  className="min-h-[44px] sm:min-h-0 sm:h-9 shrink-0"
                >
                  {copiedAccount ? 'Tersalin' : 'Salin'}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="single-disburse-date"
              className="block text-xs font-semibold text-ink mb-1.5"
            >
              Tanggal Pencairan
            </label>
            <input
              id="single-disburse-date"
              type="date"
              value={singleDate}
              onChange={(e) => setSingleDate(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20"
            />
          </div>
          <div>
            <label
              htmlFor="single-disburse-ref"
              className="block text-xs font-semibold text-ink mb-1.5"
            >
              No. Referensi (Opsional)
            </label>
            <input
              id="single-disburse-ref"
              type="text"
              value={singleRef}
              onChange={(e) => setSingleRef(e.target.value)}
              placeholder="Contoh: TRF-00123"
              className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20"
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-ink mb-1.5">
            Bukti Transfer (Opsional)
          </span>
          {singleProof ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[var(--radius-control)] border border-success-border bg-success-bg text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />
                <span className="font-semibold text-success-text truncate">
                  {singleProof.fileName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSingleProof(null)}
                aria-label="Hapus bukti transfer"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-[var(--radius-control)] text-danger-text hover:bg-surface/60 cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <label className="w-full min-h-[44px] px-4 py-2.5 rounded-[var(--radius-control)] border border-dashed border-line-strong bg-surface-muted hover:bg-surface-hover text-xs font-semibold text-ink flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-ink-muted shrink-0" />
              <span>
                {singleProofUploading ? 'Memproses file...' : 'Unggah Bukti Transfer (PDF / Gambar)'}
              </span>
              <input
                type="file"
                aria-label="Unggah Bukti Transfer"
                accept=".pdf,image/*"
                onChange={(e) => {
                  void handleSingleProofUpload(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <QueueListView<Expense, DisbursementQueueTabId>
        count={displayed.length}
        summary={summaryNode}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        tabsAriaLabel="Filter status pencairan"
        toolbar={toolbarNode}
        batchBar={combinedBatchBar}
        items={displayed}
        getItemKey={(exp) => exp.id}
        columns={columns}
        minWidthClassName="min-w-[940px]"
        emptyState={{
          title: 'Tidak ada dokumen pencairan',
          description: 'Tidak ada dokumen siap dicairkan, parsial, atau hold pada filter saat ini.',
          actionLabel: hasActiveFilter
            ? 'Reset Filter'
            : activeTab !== 'ALL'
              ? 'Lihat Semua'
              : undefined,
          onAction: hasActiveFilter
            ? onResetFilters
            : activeTab !== 'ALL'
              ? () => setActiveTab('ALL')
              : undefined
        }}
        mobileCardClassName={(exp) =>
          selectedBatchIds.has(exp.id) ? 'border-success bg-success-bg/25' : ''
        }
        renderDesktopRow={(exp) => {
          const totals = calculateExpenseTotals(exp);
          const isChecked = selectedBatchIds.has(exp.id);
          const canBatch = hasBatchEligible && isRowBatchEligible(exp);
          const isPartial = isMultiBatchUnit(exp.type);
          const prog = isPartial ? getPartialProgress(exp) : null;
          const slaText = getSlaShortText(exp, financeSlaSettings);
          const hasUnrealizedNoNominal =
            totals.net === 0 &&
            (exp.items || []).some(
              (it) => it.noNominalFinance && !getExpenseItemNumbers(it).hasRealizedNominal
            );
          const showCairkan = canOpenDisburseFlow(exp);
          const badgeVariant = STATUS_BADGE_MAP[exp.status] || 'neutral';
          const isSupplierPo = isFixedSupplierUnit(exp.type) && Boolean(exp.supplierPoNumber);
          const secondaryLine = [
            `${exp.requester} · ${exp.division}`,
            exp.status === 'Hold Finance' && exp.holdReason ? `Hold: ${exp.holdReason}` : ''
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <TableRow className={isChecked ? 'bg-success-bg/25' : ''}>
              {hasBatchEligible && (
                <TableCell align="center" className="py-3 !px-2">
                  {canBatch ? (
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${exp.formNumber}`}
                      checked={isChecked}
                      onChange={(e) => onToggleBatchSelect(exp.id, e.target.checked)}
                      className="w-4 h-4 rounded accent-success cursor-pointer"
                    />
                  ) : (
                    <span className="text-xs text-line-strong">—</span>
                  )}
                </TableCell>
              )}

              {/* No. Form + Keperluan */}
              <TableCell className="py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-xs font-semibold text-ink-muted whitespace-nowrap">
                      {exp.formNumber}
                    </span>
                    {isSupplierPo && (
                      <span className="font-mono text-xs text-ink-muted whitespace-nowrap">
                        PO: {exp.supplierPoNumber}
                      </span>
                    )}
                    {exp.isUrgent && (
                      <span className="text-xs font-semibold text-danger-text">Urgent</span>
                    )}
                    {exp.isReimburse && (
                      <span className="text-xs font-semibold text-success-text">Reimburse</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenDetailOnce(exp.id)}
                    className="block w-full text-left text-sm font-semibold text-ink hover:text-brand-text truncate cursor-pointer transition-colors"
                    title={exp.title}
                  >
                    {exp.title}
                  </button>
                  <div className="text-xs text-ink-muted truncate">{secondaryLine}</div>
                </div>
              </TableCell>

              {/* Rekening / Metode */}
              <TableCell className="py-3">
                {exp.disburseMethod === 'Cash' ? (
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-ink">Cash</div>
                    <div className="text-xs text-ink-muted truncate">
                      {exp.cashLocation || 'Kas Pusat'}
                    </div>
                  </div>
                ) : (
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-ink truncate">
                      Transfer {exp.bank || 'Bank'}
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      {exp.accountNumber ? (
                        <span className="font-mono">{exp.accountNumber}</span>
                      ) : (
                        '(Multi-Vendor)'
                      )}
                      {exp.accountName ? ` · ${exp.accountName}` : ''}
                    </div>
                  </div>
                )}
              </TableCell>

              {/* Total bersih */}
              <TableCell align="right" numeric className="py-3 pr-5">
                {hasUnrealizedNoNominal ? (
                  <span className="text-xs font-semibold italic text-info-text">
                    Menunggu nominal
                  </span>
                ) : (
                  <div className="text-sm font-bold text-ink tabular-nums">
                    {formatIDR(totals.net)}
                  </div>
                )}
              </TableCell>

              {/* Status */}
              <TableCell className="py-3 pl-5">
                <div className="space-y-1">
                  <Badge variant={badgeVariant}>{exp.status}</Badge>
                  {(prog || slaText) && (
                    <div className="text-xs text-ink-muted tabular-nums leading-snug">
                      {[prog ? `${prog.disbursedItems}/${prog.totalItems} item` : '', slaText]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              </TableCell>

              {/* Aksi */}
              <TableCell align="right" className="py-3">
                <div className="inline-flex items-center justify-end gap-2">
                  <Button
                    variant={showCairkan ? 'primary' : 'secondary'}
                    size="sm"
                    disabled={openingId === exp.id || singleSubmitting}
                    onClick={() => handleRowPrimaryAction(exp)}
                    className="h-10 px-3.5"
                  >
                    {showCairkan ? 'Cairkan' : 'Lihat Detail'}
                  </Button>
                  <QueueRowMenuButton
                    size="md"
                    ariaLabel={`Aksi lainnya untuk ${exp.formNumber}`}
                    expanded={openMenu?.itemKey === exp.id}
                    onClick={(e) => toggleMenu(exp, e.currentTarget)}
                  />
                </div>
              </TableCell>
            </TableRow>
          );
        }}
        renderMobileCard={(exp) => {
          const totals = calculateExpenseTotals(exp);
          const isChecked = selectedBatchIds.has(exp.id);
          const canBatch = hasBatchEligible && isRowBatchEligible(exp);
          const isPartial = isMultiBatchUnit(exp.type);
          const prog = isPartial ? getPartialProgress(exp) : null;
          const slaText = getSlaShortText(exp, financeSlaSettings);
          const hasUnrealizedNoNominal =
            totals.net === 0 &&
            (exp.items || []).some(
              (it) => it.noNominalFinance && !getExpenseItemNumbers(it).hasRealizedNominal
            );
          const showCairkan = canOpenDisburseFlow(exp);
          const badgeVariant = STATUS_BADGE_MAP[exp.status] || 'neutral';

          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <div className="flex items-center gap-1 min-w-0">
                  {canBatch && (
                    <label className="min-w-[44px] min-h-[44px] -ml-2 -my-2 flex items-center justify-center shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${exp.formNumber}`}
                        checked={isChecked}
                        onChange={(e) => onToggleBatchSelect(exp.id, e.target.checked)}
                        className="w-5 h-5 rounded accent-success cursor-pointer"
                      />
                    </label>
                  )}
                  <span className="font-mono text-xs font-semibold text-ink-muted whitespace-nowrap">
                    {exp.formNumber}
                  </span>
                </div>
                <Badge variant={badgeVariant}>{exp.status}</Badge>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => handleOpenDetailOnce(exp.id)}
                  className="block w-full text-left text-sm font-semibold text-ink leading-snug line-clamp-2 cursor-pointer"
                >
                  {exp.title}
                </button>
                <div className="text-xs text-ink-muted leading-relaxed">
                  {exp.requester} · {exp.division}
                </div>
                <div className="text-xs text-ink-muted leading-relaxed">
                  {exp.disburseMethod === 'Cash' ? (
                    `Cash · ${exp.cashLocation || 'Kas Pusat'}`
                  ) : (
                    <>
                      Transfer {exp.bank || 'Bank'}
                      {exp.accountNumber ? (
                        <>
                          {' · '}
                          <span className="font-mono font-medium text-ink">
                            {exp.accountNumber}
                          </span>
                        </>
                      ) : (
                        ' · (Multi-Vendor)'
                      )}
                      {exp.accountName ? ` a.n. ${exp.accountName}` : ''}
                    </>
                  )}
                </div>
                {(prog || slaText || (exp.status === 'Hold Finance' && exp.holdReason)) && (
                  <div className="text-xs text-ink-muted tabular-nums">
                    {[
                      prog ? `${prog.disbursedItems}/${prog.totalItems} item` : '',
                      slaText,
                      exp.status === 'Hold Finance' && exp.holdReason
                        ? `Hold: ${exp.holdReason}`
                        : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-line flex items-baseline justify-between gap-3">
                <span className="text-xs text-ink-muted shrink-0">Total bersih</span>
                {hasUnrealizedNoNominal ? (
                  <span className="text-sm font-semibold italic text-info-text text-right">
                    Menunggu nominal
                  </span>
                ) : (
                  <span className="text-base font-bold text-ink tabular-nums text-right">
                    {formatIDR(totals.net)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant={showCairkan ? 'primary' : 'secondary'}
                  size="md"
                  disabled={openingId === exp.id || singleSubmitting}
                  onClick={() => handleRowPrimaryAction(exp)}
                  className="flex-1 min-h-[44px]"
                >
                  {showCairkan ? 'Cairkan' : 'Lihat Detail'}
                </Button>
                <QueueRowMenuButton
                  ariaLabel={`Aksi lainnya untuk ${exp.formNumber}`}
                  expanded={openMenu?.itemKey === exp.id}
                  onClick={(e) => toggleMenu(exp, e.currentTarget)}
                  className="w-11 h-11 min-w-[44px] min-h-[44px]"
                />
              </div>
            </div>
          );
        }}
      />

      <QueueRowMenuPortal
        openMenu={openMenu}
        menuRef={menuRef}
        actions={openMenu ? getSecondaryActions(openMenu.item) : []}
        onClose={closeMenu}
      />

      <MobileFilterSheet
        open={showMobileFilterSheet}
        onClose={() => setShowMobileFilterSheet(false)}
        allowedUnits={allowedUnits}
        activeUnit={activeUnit}
        departments={departments}
        filterDept={filterDept}
        availableSubDivFilterList={availableSubDivFilterList}
        filterSubDivision={filterSubDivision}
        statuses={DISBURSEMENT_STATUS_OPTIONS}
        filterStatus={filterStatus}
        filterDateFrom={filterDateFrom}
        filterDateTo={filterDateTo}
        filterTimeMode={filterTimeMode}
        filterTimeFrom={filterTimeFrom}
        filterTimeTo={filterTimeTo}
        cutoffTime={normalizedSlaCfg.cutoffTime}
        hideCancelled={hideCancelled}
        activeCount={activeFilterCount}
        hasAnyFilter={hasActiveFilter || !hideCancelled}
        resultCount={displayed.length}
        onChangeUnit={onChangeUnit}
        onChangeDept={onChangeDept}
        onChangeSubDivision={onChangeSubDivision}
        onChangeStatus={onChangeStatus}
        onChangeDateFrom={onChangeDateFrom}
        onChangeDateTo={onChangeDateTo}
        onChangeTimeMode={onChangeTimeMode}
        onChangeTimeFrom={onChangeTimeFrom}
        onChangeTimeTo={onChangeTimeTo}
        onChangeHideCancelled={onChangeHideCancelled}
        onResetFilters={onResetFilters}
      />

      {/* Mobile Confirmation Bottom Sheet (< 640px) */}
      {isMobile && (
        <MobileBottomSheet
          open={Boolean(confirmExpense)}
          onClose={handleCloseSingleSheet}
          title="Konfirmasi Pencairan"
          subtitle={confirmExpense ? confirmExpense.formNumber : undefined}
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={handleCloseSingleSheet}
                disabled={singleSubmitting}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={singleSubmitting || singleProofUploading}
                onClick={handleConfirmSingleDisburse}
                className="flex-1 min-h-[44px] bg-success hover:opacity-90 text-white"
              >
                {singleSubmitting ? 'Memproses...' : 'Konfirmasi Cairkan'}
              </Button>
            </>
          }
        >
          {confirmExpense && renderConfirmContent(confirmExpense)}
        </MobileBottomSheet>
      )}

      {/* Desktop Confirmation Modal (>= 640px) */}
      {!isMobile && (
        <Modal
          open={Boolean(confirmExpense)}
          onClose={handleCloseSingleSheet}
          title="Konfirmasi Pencairan"
          description={confirmExpense ? `No. Form ${confirmExpense.formNumber}` : undefined}
          size="md"
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={handleCloseSingleSheet}
                disabled={singleSubmitting}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={singleSubmitting || singleProofUploading}
                onClick={handleConfirmSingleDisburse}
                className="bg-success hover:opacity-90 text-white"
              >
                {singleSubmitting ? 'Memproses...' : 'Konfirmasi Cairkan'}
              </Button>
            </>
          }
        >
          {confirmExpense && renderConfirmContent(confirmExpense)}
        </Modal>
      )}
    </>
  );
};
