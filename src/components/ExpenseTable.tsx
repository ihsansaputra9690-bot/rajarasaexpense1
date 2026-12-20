import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  CheckCircle2,
  ExternalLink,
  Eye,
  MoreHorizontal,
  PauseCircle,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload
} from 'lucide-react';
import type { BatchDisburseProofMap, Expense, FinanceSlaSettings, UploadedProofData, UserAccount } from '../types/expense';
import {
  buildWhatsAppReminderUrl,
  calculateExpenseTotals,
  canUserApproveLayer,
  canUserDisburse,
  evaluateFinanceSla,
  formatDateID,
  formatIDR,
  getEffectiveLpjStatus,
  getExpenseItemNumbers,
  getLocalTodayDateStr,
  getPartialProgress,
  isEligibleForBatchDisburse,
  isFixedSupplierUnit,
  isMultiBatchUnit,
  isUnitLpjRequired,
  normalizeFinanceSlaSettings,
  requiresLpjSubmission,
  type FinanceSlaStatus
} from '../utils/expenseLogic';
import { processUploadedFile } from '../utils/mediaUtils';
import { useResizableTableColumns, type ResizableColumnDef } from '../hooks/useResizableTableColumns';
import { EmptyState } from './ui';
import { MobileFilterSheet } from './MobileFilterSheet';

export const ResizableTh: React.FC<{
  colId: string;
  colIndex: number;
  className?: string;
  align?: 'left' | 'center' | 'right';
  onStartResize: (colId: string, edge: 'left' | 'right', e: React.MouseEvent<HTMLElement>) => void;
  onDoubleClickEdge: (colId: string, edge: 'left' | 'right', e: React.MouseEvent<HTMLElement>) => void;
  children: React.ReactNode;
}> = ({ colId, colIndex, className = '', align = 'left', onStartResize, onDoubleClickEdge, children }) => {
  const alignCls = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  return (
    <th
      data-col-id={colId}
      className={`relative select-none py-3 px-2.5 whitespace-nowrap overflow-hidden text-ellipsis ${alignCls} ${className}`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Ubah lebar batas kiri kolom ${colId}`}
        title="Seret garis untuk ubah lebar · Klik 2x untuk reset"
        data-resize-edge="left"
        data-resize-col={colId}
        data-col-index={colIndex}
        onMouseDown={(e) => onStartResize(colId, 'left', e)}
        onDoubleClick={(e) => onDoubleClickEdge(colId, 'left', e)}
        className="group/resizer absolute top-0 left-0 bottom-0 w-2 -translate-x-1/2 cursor-col-resize z-10 flex items-center justify-center"
      >
        <span className={colIndex > 0 ? 'w-[1px] h-4 bg-line group-hover/resizer:w-[2px] group-hover/resizer:h-6 group-hover/resizer:bg-brand transition-all' : 'w-[1px] h-4 bg-transparent group-hover/resizer:w-[2px] group-hover/resizer:h-6 group-hover/resizer:bg-brand transition-all'} />
      </div>
      <div className="truncate">{children}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Ubah lebar batas kanan kolom ${colId}`}
        title="Seret garis untuk ubah lebar · Klik 2x untuk reset"
        data-resize-edge="right"
        data-resize-col={colId}
        data-col-index={colIndex}
        onMouseDown={(e) => onStartResize(colId, 'right', e)}
        onDoubleClick={(e) => onDoubleClickEdge(colId, 'right', e)}
        className="group/resizer absolute top-0 right-0 bottom-0 w-2 translate-x-1/2 cursor-col-resize z-10 flex items-center justify-center"
      >
        <span className="w-[1px] h-4 bg-line group-hover/resizer:w-[2px] group-hover/resizer:h-6 group-hover/resizer:bg-brand transition-all" />
      </div>
    </th>
  );
};

export function getSlaBadgeClasses(status: FinanceSlaStatus): string {
  switch (status) {
    case 'completed_ontime':
      return 'bg-success-bg text-success-text border-success-border';
    case 'on_track':
      return 'bg-info-bg text-info-text border-info-border';
    case 'due_today':
    case 'paused':
      return 'bg-warning-bg text-warning-text border-warning-border';
    case 'overdue':
    case 'completed_late':
      return 'bg-danger-bg text-danger-text border-danger-border';
    default:
      return 'bg-surface-hover text-ink-muted border-line';
  }
}

export function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'Menunggu Approval':
    case 'Hold Finance':
      return 'bg-warning-bg text-warning-text border border-warning-border';
    case 'Siap Dicairkan':
    case 'Dicairkan Parsial':
      return 'bg-info-bg text-info-text border border-info-border';
    case 'Dicairkan':
      return 'bg-success-bg text-success-text border border-success-border';
    case 'Ditolak':
      return 'bg-danger-bg text-danger-text border border-danger-border';
    default:
      return 'bg-surface-hover text-ink-muted border border-line';
  }
}

interface ExpenseTableProps {
  title: string;
  subtitle?: string;
  expenses: Expense[];
  activeUser: UserAccount;
  allUsers: UserAccount[];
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
  showBatchSelect?: boolean;
  showBatchDisburse?: boolean;
  selectedBatchIds: Set<string>;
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
  onExecuteBatchApprove: (note: string) => void;
  onExecuteBatchDisburse?: (
    date: string,
    proof?: UploadedProofData,
    proofsById?: BatchDisburseProofMap
  ) => void;
  onExecuteBatchHold?: (reason: string) => void;
  onOpenDetail: (id: string) => void;
  onExportPDF: (id: string) => void;
  headerRightExtra?: React.ReactNode;
  showToolbar?: boolean;
  financeSlaSettings?: Partial<FinanceSlaSettings>;
  emptyMessage?: string;
  variant?: 'default' | 'dashboard';
}

export const ExpenseTable: React.FC<ExpenseTableProps> = ({
  title,
  subtitle,
  expenses,
  activeUser,
  allUsers,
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
  showBatchSelect = false,
  showBatchDisburse = false,
  selectedBatchIds,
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
  onExecuteBatchApprove,
  onExecuteBatchDisburse,
  onExecuteBatchHold,
  onOpenDetail,
  onExportPDF,
  headerRightExtra,
  showToolbar = true,
  financeSlaSettings,
  emptyMessage,
  variant = 'default'
}) => {
  const [batchNote, setBatchNote] = useState('');
  const [batchDisburseDate, setBatchDisburseDate] = useState(getLocalTodayDateStr());
  const [batchDisburseProofsById, setBatchDisburseProofsById] = useState<BatchDisburseProofMap>({});
  const [uploadingProofRowId, setUploadingProofRowId] = useState<string | null>(null);
  const [batchDisburseBusy, setBatchDisburseBusy] = useState(false);
  const [showBatchHoldBar, setShowBatchHoldBar] = useState(false);
  const [batchHoldReason, setBatchHoldReason] = useState('');
  const [openMenuState, setOpenMenuState] = useState<{
    expense: Expense;
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showDashboardFilterPopover, setShowDashboardFilterPopover] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const menuPopoverRef = useRef<HTMLDivElement | null>(null);
  const dashboardFilterPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedBatchIds.size === 0 && Object.keys(batchDisburseProofsById).length > 0) {
      setBatchDisburseProofsById({});
    }
  }, [selectedBatchIds, batchDisburseProofsById]);

  useEffect(() => {
    if (!openMenuState) return;
    const closeMenu = (ev: MouseEvent) => {
      if (menuPopoverRef.current && menuPopoverRef.current.contains(ev.target as Node)) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-row-action-trigger="true"]')) return;
      setOpenMenuState(null);
    };
    const closeOnScrollOrEsc = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
      setOpenMenuState(null);
    };
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('keydown', closeOnScrollOrEsc);
    window.addEventListener('resize', closeOnScrollOrEsc);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('keydown', closeOnScrollOrEsc);
      window.removeEventListener('resize', closeOnScrollOrEsc);
    };
  }, [openMenuState]);

  useEffect(() => {
    if (!showDashboardFilterPopover) return;
    const onOutside = (ev: MouseEvent) => {
      if (dashboardFilterPopoverRef.current && dashboardFilterPopoverRef.current.contains(ev.target as Node)) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-dashboard-filter-btn="true"]')) return;
      setShowDashboardFilterPopover(false);
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setShowDashboardFilterPopover(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showDashboardFilterPopover]);

  const isRowBatchEligible = (e: Expense) => {
    if (showBatchDisburse) {
      return canUserDisburse(activeUser) && isEligibleForBatchDisburse(e);
    }
    if (showBatchSelect) {
      if (e.status !== 'Menunggu Approval') return false;
      const pLayer = (e.approvalChain || []).find((l) => l.status === 'Pending');
      return Boolean(pLayer && canUserApproveLayer(activeUser, e, pLayer.role, pLayer, allUsers));
    }
    return false;
  };

  const eligibleForUser = expenses.filter(isRowBatchEligible);

  const hasBatchEligible = (showBatchSelect || showBatchDisburse) && eligibleForUser.length > 0;
  const normalizedSlaCfg = useMemo(() => normalizeFinanceSlaSettings(financeSlaSettings), [financeSlaSettings]);
  const isDashboard = variant === 'dashboard';

  const tableColumns: ResizableColumnDef[] = useMemo(() => {
    const cols: ResizableColumnDef[] = [];
    if (hasBatchEligible) {
      cols.push({ id: 'select', defaultWidth: 44, minWidth: 38, maxWidth: 80 });
    }
    cols.push(
      { id: 'formNumber', defaultWidth: isDashboard ? 138 : 148, minWidth: 110, maxWidth: 280 },
      { id: 'dateTime', defaultWidth: isDashboard ? 138 : 160, minWidth: 110, maxWidth: 260 },
      { id: 'purpose', defaultWidth: isDashboard ? 182 : 176, minWidth: 140, maxWidth: 460 },
      { id: 'department', defaultWidth: isDashboard ? 116 : 116, minWidth: 95, maxWidth: 280 },
      { id: 'payment', defaultWidth: isDashboard ? 124 : 124, minWidth: 105, maxWidth: 300 },
      { id: 'total', defaultWidth: isDashboard ? 122 : 126, minWidth: 95, maxWidth: 240 },
      { id: 'status', defaultWidth: isDashboard ? 148 : 148, minWidth: 105, maxWidth: 280 },
      { id: 'actions', defaultWidth: isDashboard ? 110 : 56, minWidth: isDashboard ? 104 : 44, maxWidth: isDashboard ? 160 : 90 }
    );
    return cols;
  }, [hasBatchEligible, isDashboard]);

  const {
    widths: colWidths,
    totalWidth: tableTotalWidth,
    startResize,
    handleEdgeDoubleClick
  } = useResizableTableColumns(isDashboard ? 'expense_dashboard_table' : 'expense_main_table', tableColumns);

  const handleToggleRowMenu = (exp: Expense, btnEl: HTMLButtonElement) => {
    setOpenMenuState((prev) => {
      if (prev && prev.expense.id === exp.id) return null;
      const rect = btnEl.getBoundingClientRect();
      const menuW = 192;
      const estimatedH = 128;
      const openUp = rect.bottom + estimatedH + 12 > window.innerHeight;
      const left = Math.max(12, Math.min(window.innerWidth - menuW - 12, rect.right - menuW));
      const top = openUp ? Math.max(12, rect.top - estimatedH - 6) : rect.bottom + 6;
      return { expense: exp, top, left, openUp };
    });
  };
  const selectedItems = eligibleForUser.filter((e) => selectedBatchIds.has(e.id));
  const selectedTotalNominal = selectedItems.reduce((sum, e) => sum + calculateExpenseTotals(e).net, 0);
  const allEligibleChecked = eligibleForUser.length > 0 && selectedItems.length === eligibleForUser.length;
  const uploadedSelectedProofCount = selectedItems.filter((it) => Boolean(batchDisburseProofsById[it.id])).length;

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
    if (batchDisburseBusy || selectedItems.length === 0 || !onExecuteBatchDisburse) return;
    const scopedProofs: BatchDisburseProofMap = {};
    selectedItems.forEach((it) => {
      if (batchDisburseProofsById[it.id]) {
        scopedProofs[it.id] = batchDisburseProofsById[it.id];
      }
    });
    onExecuteBatchDisburse(batchDisburseDate, undefined, scopedProofs);
  };

  const availableSubDivFilterList =
    filterDept !== 'ALL'
      ? subDivisions[filterDept] || []
      : Array.from(new Set(Object.values(subDivisions).flat().filter(Boolean)));

  const advancedFilterActiveCount =
    (filterDateFrom || filterDateTo ? 1 : 0) +
    (filterTimeMode !== 'ALL' || filterTimeFrom || filterTimeTo ? 1 : 0) +
    (!hideCancelled ? 1 : 0);

  const hasActiveFilter =
    activeUnit !== 'ALL' ||
    Boolean(searchQuery) ||
    filterDept !== 'ALL' ||
    filterSubDivision !== 'ALL' ||
    filterStatus !== 'ALL' ||
    Boolean(filterDateFrom) ||
    Boolean(filterDateTo) ||
    filterTimeMode !== 'ALL' ||
    Boolean(filterTimeFrom) ||
    Boolean(filterTimeTo);

  const dashboardFilterActiveCount =
    (filterDept !== 'ALL' ? 1 : 0) +
    (filterSubDivision !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0) +
    advancedFilterActiveCount;

  const mobileFilterActiveCount =
    (activeUnit !== 'ALL' ? 1 : 0) +
    (filterDept !== 'ALL' ? 1 : 0) +
    (filterSubDivision !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0) +
    advancedFilterActiveCount;

  const statuses = ['Menunggu Approval', 'Siap Dicairkan', 'Dicairkan Parsial', 'Hold Finance', 'Dicairkan', 'Ditolak', 'Dibatalkan'];
  const mobileStatusShortcuts: Array<{ value: string; label: string }> = [
    { value: 'ALL', label: 'Semua' },
    { value: 'Menunggu Approval', label: 'Menunggu' },
    { value: 'Siap Dicairkan', label: 'Siap Cair' },
    { value: 'Dicairkan', label: 'Dicairkan' },
    { value: 'Ditolak', label: 'Ditolak' }
  ];

  return (
    <div className="bg-surface rounded-[var(--radius-card)] border border-line transition-colors">
      <div className="p-4 sm:p-6 space-y-3 sm:space-y-3.5 border-b border-line">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className={`${isDashboard ? 'block' : 'hidden sm:block'} text-base font-bold text-ink`}>{title}</h2>
              <span className="text-xs font-medium text-ink-muted tabular-nums">
                <span className={isDashboard ? 'inline' : 'hidden sm:inline'}>· </span>
                {expenses.length} dokumen
              </span>
            </div>
            {subtitle && <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          {headerRightExtra}
        </div>

        {showToolbar && isDashboard && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Cari pengajuan"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Cari form, judul, pemohon..."
                className="w-full h-10 pl-9 pr-3.5 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs text-ink placeholder:text-ink-muted/75 outline-none focus:border-info focus:ring-2 focus:ring-info/20 transition-colors"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0 relative">
              <select
                aria-label="Filter Unit"
                value={activeUnit}
                onChange={(e) => onChangeUnit(e.target.value)}
                className="h-10 px-3 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs font-semibold text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 max-w-[190px]"
              >
                <option value="ALL">Semua unit ({allowedUnits.length})</option>
                {allowedUnits.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-dashboard-filter-btn="true"
                aria-expanded={showDashboardFilterPopover}
                onClick={() => setShowDashboardFilterPopover((v) => !v)}
                className={`h-10 px-3.5 rounded-[var(--radius-control)] border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  showDashboardFilterPopover || dashboardFilterActiveCount > 0
                    ? 'border-info-border bg-info-bg text-info-text'
                    : 'border-line bg-surface text-ink hover:bg-surface-hover'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filter</span>
                {dashboardFilterActiveCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-info text-white text-xs font-bold leading-none tabular-nums">
                    {dashboardFilterActiveCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {showDashboardFilterPopover && (
                  <motion.div
                    ref={dashboardFilterPopoverRef}
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-12 w-72 sm:w-80 bg-surface rounded-[var(--radius-modal)] border border-line shadow-lg z-40 p-4 space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">Filter Antrian</span>
                      {hasActiveFilter && (
                        <button
                          type="button"
                          onClick={onResetFilters}
                          className="text-xs font-semibold text-danger-text hover:underline cursor-pointer"
                        >
                          Reset semua
                        </button>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">
                          Departemen
                        </label>
                        <select
                          aria-label="Filter Departemen"
                          value={filterDept}
                          onChange={(e) => {
                            onChangeDept(e.target.value);
                            onChangeSubDivision?.('ALL');
                          }}
                          className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                        >
                          <option value="ALL">Semua Departemen</option>
                          {departments.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>

                      {onChangeSubDivision && availableSubDivFilterList.length > 0 && (
                        <div>
                          <label className="block text-xs font-semibold text-ink-muted mb-1">
                            Sub-divisi
                          </label>
                          <select
                            aria-label="Filter Sub-Divisi"
                            value={filterSubDivision}
                            onChange={(e) => onChangeSubDivision(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                          >
                            <option value="ALL">Semua Sub-Divisi</option>
                            {availableSubDivFilterList.map((sd) => (
                              <option key={sd} value={sd}>
                                {sd}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">
                          Status
                        </label>
                        <select
                          aria-label="Filter Status"
                          value={filterStatus}
                          onChange={(e) => onChangeStatus(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                        >
                          <option value="ALL">Semua Status</option>
                          {statuses.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-ink-muted mb-1">
                            Dari tanggal
                          </label>
                          <input
                            type="date"
                            aria-label="Tanggal Dari"
                            value={filterDateFrom}
                            onChange={(e) => onChangeDateFrom(e.target.value)}
                            className="w-full h-9 px-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink-muted mb-1">
                            Sampai tanggal
                          </label>
                          <input
                            type="date"
                            aria-label="Tanggal Sampai"
                            value={filterDateTo}
                            onChange={(e) => onChangeDateTo(e.target.value)}
                            className="w-full h-9 px-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1">
                          Jam cut-off ({normalizedSlaCfg.cutoffTime} WIB)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onChangeTimeMode(filterTimeMode === 'BEFORE_14' ? 'ALL' : 'BEFORE_14')}
                            className={`flex-1 h-9 rounded-[var(--radius-control)] border text-xs font-semibold cursor-pointer transition-colors ${
                              filterTimeMode === 'BEFORE_14'
                                ? 'bg-info border-info text-white'
                                : 'bg-surface border-line text-ink hover:bg-surface-hover'
                            }`}
                          >
                            ≤ {normalizedSlaCfg.cutoffTime}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeTimeMode(filterTimeMode === 'AFTER_14' ? 'ALL' : 'AFTER_14')}
                            className={`flex-1 h-9 rounded-[var(--radius-control)] border text-xs font-semibold cursor-pointer transition-colors ${
                              filterTimeMode === 'AFTER_14'
                                ? 'bg-warning border-warning text-white'
                                : 'bg-surface border-line text-ink hover:bg-surface-hover'
                            }`}
                          >
                            &gt; {normalizedSlaCfg.cutoffTime}
                          </button>
                        </div>
                      </div>

                      <label className="flex items-center gap-2 pt-1 text-xs font-medium text-ink-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hideCancelled}
                          onChange={(e) => onChangeHideCancelled(e.target.checked)}
                          className="rounded accent-info"
                        />
                        <span>Sembunyikan dokumen dibatalkan</span>
                      </label>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}

        {showToolbar && !isDashboard && (
          <div className="space-y-2.5">
            {/* Mobile (<640px) Compact Search + Filter Sheet Trigger + Status Shortcuts */}
            <div className="sm:hidden space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Cari pengajuan"
                    value={searchQuery}
                    onChange={(e) => onChangeSearch(e.target.value)}
                    placeholder="Cari form, judul..."
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-[var(--radius-control)] border border-line bg-surface text-base text-ink placeholder:text-ink-muted/75 outline-none focus:border-info focus:ring-2 focus:ring-info/20 transition-colors"
                  />
                </div>
                <button
                  type="button"
                  data-mobile-filter-btn="true"
                  aria-expanded={showMobileFilterSheet}
                  onClick={() => setShowMobileFilterSheet(true)}
                  className={`min-h-[44px] px-3.5 rounded-[var(--radius-control)] border text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    mobileFilterActiveCount > 0
                      ? 'border-brand/40 bg-brand-soft text-brand-text'
                      : 'border-line bg-surface text-ink hover:bg-surface-hover'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  <span>
                    {mobileFilterActiveCount > 0
                      ? `Filter · ${mobileFilterActiveCount}`
                      : 'Filter'}
                  </span>
                </button>
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto -mx-4 px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="tablist"
                aria-label="Filter cepat status"
              >
                {mobileStatusShortcuts.map((st) => {
                  const isActive = filterStatus === st.value;
                  return (
                    <button
                      key={st.value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => onChangeStatus(st.value)}
                      className={`min-h-[44px] px-3.5 rounded-[var(--radius-control)] border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isActive
                          ? 'border-brand bg-brand-soft text-brand-text'
                          : 'border-line bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tablet & Desktop (>=640px) Primary Filter Bar — unchanged */}
            <div className="hidden sm:block space-y-2.5">
            <div className="flex flex-col xl:flex-row xl:items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Cari pengajuan"
                  value={searchQuery}
                  onChange={(e) => onChangeSearch(e.target.value)}
                  placeholder="Cari form, judul, pemohon..."
                  className="w-full h-10 pl-9 pr-3.5 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs text-ink placeholder:text-ink-muted/75 outline-none focus:border-info focus:ring-2 focus:ring-info/20 transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap xl:flex-nowrap items-center gap-2">
                <select
                  aria-label="Filter Unit"
                  value={activeUnit}
                  onChange={(e) => onChangeUnit(e.target.value)}
                  className="h-10 px-3 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs font-semibold text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 min-w-0 sm:max-w-[175px]"
                >
                  <option value="ALL">Semua Unit ({allowedUnits.length})</option>
                  {allowedUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter Departemen"
                  value={filterDept}
                  onChange={(e) => {
                    onChangeDept(e.target.value);
                    onChangeSubDivision?.('ALL');
                  }}
                  className="h-10 px-3 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs font-medium text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 min-w-0 sm:max-w-[165px]"
                >
                  <option value="ALL">Semua Departemen</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                {onChangeSubDivision && availableSubDivFilterList.length > 0 && (
                  <select
                    aria-label="Filter Sub-Divisi"
                    value={filterSubDivision}
                    onChange={(e) => onChangeSubDivision(e.target.value)}
                    className="h-10 px-3 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs font-medium text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 min-w-0 sm:max-w-[155px]"
                  >
                    <option value="ALL">Semua Sub-Divisi</option>
                    {availableSubDivFilterList.map((sd) => (
                      <option key={sd} value={sd}>
                        {sd}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter Status"
                  value={filterStatus}
                  onChange={(e) => onChangeStatus(e.target.value)}
                  className="h-10 px-3 rounded-[var(--radius-control)] border border-line hover:border-line-strong bg-surface text-xs font-medium text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 min-w-0 sm:max-w-[155px]"
                >
                  <option value="ALL">Semua Status</option>
                  {statuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((v) => !v)}
                  className={`h-10 px-3.5 rounded-[var(--radius-control)] border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    showAdvancedFilters || advancedFilterActiveCount > 0
                      ? 'border-info-border bg-info-bg text-info-text'
                      : 'border-line bg-surface text-ink hover:bg-surface-hover'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Tgl &amp; Jam</span>
                  {advancedFilterActiveCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-info text-white text-xs font-bold leading-none tabular-nums">
                      {advancedFilterActiveCount}
                    </span>
                  )}
                </button>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    title="Reset semua filter aktif"
                    className="h-10 inline-flex items-center gap-1.5 px-3 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text text-xs font-semibold hover:bg-danger-bg cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* Expandable Clean Secondary Filter Strip (Date, Cut-Off Time, Hide Cancel) */}
            <AnimatePresence initial={false}>
              {showAdvancedFilters && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-hidden"
                >
                  <div className="pt-0.5">
                    <div className="rounded-[var(--radius-control)] bg-surface-muted border border-line px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-muted font-semibold">Tanggal:</span>
                        <input
                          type="date"
                          aria-label="Tanggal Dari"
                          value={filterDateFrom}
                          onChange={(e) => onChangeDateFrom(e.target.value)}
                          className="h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                        />
                        <span className="text-ink-muted">s/d</span>
                        <input
                          type="date"
                          aria-label="Tanggal Sampai"
                          value={filterDateTo}
                          onChange={(e) => onChangeDateTo(e.target.value)}
                          className="h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-ink-muted font-semibold mr-0.5">Jam Cut-Off:</span>
                        <button
                          type="button"
                          onClick={() => onChangeTimeMode(filterTimeMode === 'BEFORE_14' ? 'ALL' : 'BEFORE_14')}
                          className={`h-9 px-2.5 rounded-[var(--radius-control)] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                            filterTimeMode === 'BEFORE_14'
                              ? 'bg-info border-info text-white'
                              : 'bg-surface border-line text-ink hover:bg-surface-hover'
                          }`}
                        >
                          ≤ {normalizedSlaCfg.cutoffTime}
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeTimeMode(filterTimeMode === 'AFTER_14' ? 'ALL' : 'AFTER_14')}
                          className={`h-9 px-2.5 rounded-[var(--radius-control)] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                            filterTimeMode === 'AFTER_14'
                              ? 'bg-warning border-warning text-white'
                              : 'bg-surface border-line text-ink hover:bg-surface-hover'
                          }`}
                        >
                          &gt; {normalizedSlaCfg.cutoffTime}
                        </button>
                        <input
                          type="time"
                          aria-label="Dari Jam"
                          value={filterTimeFrom}
                          onChange={(e) => onChangeTimeFrom(e.target.value)}
                          className="h-9 bg-surface border border-line rounded-[var(--radius-control)] px-2 text-xs text-ink outline-none focus:border-info"
                        />
                        <span className="text-ink-muted">-</span>
                        <input
                          type="time"
                          aria-label="Sampai Jam"
                          value={filterTimeTo}
                          onChange={(e) => onChangeTimeTo(e.target.value)}
                          className="h-9 bg-surface border border-line rounded-[var(--radius-control)] px-2 text-xs text-ink outline-none focus:border-info"
                        />
                      </div>

                      <label className="flex items-center gap-2 h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-medium text-ink cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={hideCancelled}
                          onChange={(e) => onChangeHideCancelled(e.target.checked)}
                          className="rounded accent-info"
                        />
                        <span>Sembunyikan Cancel</span>
                      </label>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </div>
        )}

        {/* Batch Approval Toolbar */}
        {hasBatchEligible && showBatchSelect && !showBatchDisburse && (
          <div className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 font-bold cursor-pointer text-ink">
                <input
                  type="checkbox"
                  checked={allEligibleChecked}
                  onChange={(e) =>
                    onToggleSelectAllBatch(
                      e.target.checked,
                      eligibleForUser.map((x) => x.id)
                    )
                  }
                  className="w-4 h-4 rounded cursor-pointer accent-info"
                />
                <span>
                  {isDashboard
                    ? `Pilih semua (${eligibleForUser.length})`
                    : `Pilih Semua Wewenang Saya (${eligibleForUser.length} Dokumen)`}
                </span>
              </label>
              {selectedItems.length > 0 && (
                <span className="font-semibold text-success-text tabular-nums">
                  {selectedItems.length} terpilih · {formatIDR(selectedTotalNominal)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={batchNote}
                onChange={(e) => setBatchNote(e.target.value)}
                placeholder="Catatan batch approval (opsional)"
                className="px-3 h-9 rounded-[var(--radius-control)] border border-line focus:border-info bg-surface text-xs text-ink placeholder:text-ink-muted/75 w-56 outline-none"
              />
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={selectedItems.length === 0}
                onClick={() => {
                  onExecuteBatchApprove(batchNote);
                  setBatchNote('');
                }}
                className="h-9 px-4 rounded-[var(--radius-control)] text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap bg-success hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white"
              >
                {isDashboard ? `Setujui terpilih (${selectedItems.length})` : `Setujui Terpilih (${selectedItems.length})`}
              </motion.button>
            </div>
          </div>
        )}

        {/* Batch Finance Disbursement & Hold Toolbar */}
        {hasBatchEligible && showBatchDisburse && (
          <div className="p-4 rounded-[var(--radius-control)] bg-success-bg/60 border border-success-border space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-2 font-bold text-ink cursor-pointer">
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
                  <span>Pilih Semua Siap Cair ({eligibleForUser.length} Dokumen)</span>
                </label>
                {selectedItems.length > 0 && (
                  <span className="font-semibold text-success-text tabular-nums">
                    {selectedItems.length} terpilih · {formatIDR(selectedTotalNominal)}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="Tanggal Cair Batch"
                  value={batchDisburseDate}
                  onChange={(e) => setBatchDisburseDate(e.target.value)}
                  className="h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                />
                {selectedItems.length > 0 && (
                  <label className="h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer hover:bg-surface-hover transition-colors">
                    <Upload className="w-3.5 h-3.5 text-success-text shrink-0" />
                    <span className="truncate">Isi Semua yang Kosong (1 File)</span>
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
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={selectedItems.length === 0 || batchDisburseBusy || uploadingProofRowId !== null}
                  onClick={handleBatchDisburseTrigger}
                  className="h-9 px-4 rounded-[var(--radius-control)] bg-success hover:opacity-90 disabled:bg-surface-hover disabled:text-ink-muted text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <Banknote className="w-3.5 h-3.5" />
                  <span>{batchDisburseBusy ? 'Memproses...' : `Cairkan Terpilih (${selectedItems.length})`}</span>
                </motion.button>
                {onExecuteBatchHold && (
                  <button
                    type="button"
                    disabled={selectedItems.length === 0}
                    onClick={() => setShowBatchHoldBar((v) => !v)}
                    className="h-9 px-3.5 rounded-[var(--radius-control)] border border-warning-border bg-surface hover:bg-warning-bg disabled:opacity-50 text-warning-text text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap transition-colors"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Hold Terpilih</span>
                  </button>
                )}
              </div>
            </div>

            {selectedItems.length > 0 && (
              <div className="pt-2.5 border-t border-success-border space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">
                    Bukti Transfer / Pencairan per Pengajuan Terpilih ({uploadedSelectedProofCount}/{selectedItems.length} terunggah)
                  </span>
                  <span className="text-ink-muted">
                    Unggah bukti transfer masing-masing pengajuan sesuai rekening tujuannya.
                  </span>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {selectedItems.map((item) => {
                    const itemTotal = calculateExpenseTotals(item).net;
                    const itemProof = batchDisburseProofsById[item.id];
                    const isUploadingRow = uploadingProofRowId === item.id;
                    const destText =
                      item.disburseMethod === 'Cash'
                        ? `Cash · ${item.cashLocation || 'Kas Pusat'}`
                        : `${item.bank || 'Bank'}${item.accountNumber ? ` · ${item.accountNumber}` : ''}${item.accountName ? ` a.n. ${item.accountName}` : ''}`;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] bg-surface border border-line text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-xs text-ink">
                              {item.formNumber}
                            </span>
                            <span className="font-semibold text-ink truncate max-w-[260px]">
                              {item.title}
                            </span>
                          </div>
                          <div className="text-xs text-ink-muted truncate mt-0.5 tabular-nums">
                            {destText} · <b className="text-ink">{formatIDR(itemTotal)}</b>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {itemProof ? (
                            <>
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-bg border border-success-border text-success-text text-xs font-semibold max-w-[180px]">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{itemProof.fileName}</span>
                              </span>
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
                                className="p-1 text-danger-text hover:opacity-80 cursor-pointer"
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
                    className={`px-3 py-1.5 rounded-[var(--radius-control)] text-xs font-semibold border cursor-pointer transition-colors ${
                      batchHoldReason === preset
                        ? 'bg-warning border-warning text-white'
                        : 'bg-surface border-warning-border text-warning-text hover:bg-warning-bg'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  type="text"
                  value={batchHoldReason}
                  onChange={(e) => setBatchHoldReason(e.target.value)}
                  placeholder="Alasan hold untuk dokumen terpilih..."
                  className="flex-1 min-w-[180px] h-9 px-3 rounded-[var(--radius-control)] border border-warning-border bg-surface text-xs text-ink outline-none focus:border-warning"
                />
                <button
                  type="button"
                  disabled={selectedItems.length === 0 || !batchHoldReason.trim()}
                  onClick={() => {
                    onExecuteBatchHold(batchHoldReason.trim());
                    setBatchHoldReason('');
                    setShowBatchHoldBar(false);
                  }}
                  className="h-9 px-3.5 rounded-[var(--radius-control)] bg-warning hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  Konfirmasi Hold ({selectedItems.length})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-line">
        {expenses.length === 0 ? (
          <EmptyState
            title="Belum ada pengajuan"
            description={emptyMessage || 'Tidak ada dokumen pengajuan yang sesuai dengan filter saat ini.'}
            actionLabel={hasActiveFilter && showToolbar ? 'Reset Filter' : undefined}
            onAction={hasActiveFilter && showToolbar ? onResetFilters : undefined}
          />
        ) : (
          expenses.map((exp) => {
            const totals = calculateExpenseTotals(exp);
            const isPartial = isMultiBatchUnit(exp.type);
            const prog = isPartial ? getPartialProgress(exp) : null;
            const canBatch = hasBatchEligible && isRowBatchEligible(exp);
            const isChecked = selectedBatchIds.has(exp.id);
            const sla = evaluateFinanceSla(exp, financeSlaSettings);
            const showSlaPill = sla.status !== 'not_applicable' && sla.status !== 'waiting_approval';

            return (
              <div
                key={exp.id}
                className={`p-4 space-y-2.5 transition-colors ${isChecked ? 'bg-success-bg/40' : ''}`}
              >
                {/* Mobile (<640px) crisp stacked card layout */}
                <div className="sm:hidden space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {canBatch && (
                        <label className="min-w-[44px] min-h-[44px] -ml-2 -my-2 flex items-center justify-center shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${exp.formNumber}`}
                            checked={isChecked}
                            onChange={(e) => onToggleBatchSelect(exp.id, e.target.checked)}
                            className="w-5 h-5 rounded accent-info cursor-pointer shrink-0"
                          />
                        </label>
                      )}
                      <span className="text-xs font-mono text-ink-muted truncate">
                        {exp.formNumber}
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 ${getStatusBadgeClasses(exp.status)}`}>
                      {exp.status}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => onOpenDetail(exp.id)}
                      className="w-full min-h-[44px] inline-flex items-center text-left text-sm font-semibold text-ink hover:text-brand-text py-0.5 leading-snug cursor-pointer"
                    >
                      {exp.title}
                    </button>
                    {(exp.isReimburse || exp.isUrgent || showSlaPill) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
                        {exp.isReimburse && <span className="text-success-text font-semibold">Reimburse</span>}
                        {exp.isUrgent && <span className="text-danger-text font-semibold">Urgent</span>}
                        {showSlaPill && (
                          <span
                            title={sla.detailLabel}
                            className={`font-semibold tabular-nums ${
                              sla.status === 'completed_ontime'
                                ? 'text-success-text'
                                : sla.status === 'on_track'
                                  ? 'text-info-text'
                                  : sla.status === 'due_today' || sla.status === 'paused'
                                    ? 'text-warning-text'
                                    : 'text-danger-text'
                            }`}
                          >
                            {sla.badgeLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-ink-muted leading-relaxed">
                    <span className="font-semibold text-ink">{exp.requester}</span> · {exp.division}
                    {exp.subDivision ? ` (${exp.subDivision})` : ''} · {formatDateID(exp.date)} {exp.time || ''}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line">
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatIDR(totals.net)}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums leading-tight mt-0.5">
                        {exp.type}
                        {prog ? ` (${prog.disbursedItems}/${prog.totalItems} item)` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={buildWhatsAppReminderUrl(exp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Kirim WA ${exp.formNumber}`}
                        title="Kirim Reminder WA"
                        className="min-w-[44px] min-h-[44px] rounded-[var(--radius-control)] border border-success-border bg-success-bg hover:opacity-90 text-success-text inline-flex items-center justify-center transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onExportPDF(exp.id)}
                        aria-label={`Export PDF ${exp.formNumber}`}
                        title="Export PDF"
                        className="min-w-[44px] min-h-[44px] rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink inline-flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(exp.id)}
                        className="min-h-[44px] px-3.5 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                      >
                        Detail
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tablet (640px–767px) card layout — unchanged */}
                <div className="hidden sm:block space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {canBatch && (
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${exp.formNumber}`}
                          checked={isChecked}
                          onChange={(e) => onToggleBatchSelect(exp.id, e.target.checked)}
                          className="mt-1 w-4 h-4 rounded accent-info cursor-pointer shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-ink-muted">
                          <span>{exp.formNumber}</span>
                          {exp.isReimburse && <span className="font-sans text-success-text font-semibold">· Reimburse</span>}
                          {exp.isUrgent && <span className="font-sans text-danger-text font-semibold">· Urgent</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDetail(exp.id)}
                          className="text-left text-sm font-semibold text-ink hover:text-brand-text hover:underline mt-0.5 leading-snug cursor-pointer"
                        >
                          {exp.title}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClasses(exp.status)}`}>
                        {exp.status}
                      </span>
                      {showSlaPill && (
                        <span
                          title={sla.detailLabel}
                          className={`px-2 py-0.5 rounded-full border text-xs font-semibold tabular-nums ${getSlaBadgeClasses(sla.status)}`}
                        >
                          {sla.badgeLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-ink-muted">
                    <span className="font-semibold text-ink">{exp.requester}</span> · {exp.division}
                    {exp.subDivision ? ` (${exp.subDivision})` : ''} ·{' '}
                    {formatDateID(exp.date)} {exp.time || ''}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-line">
                    <div>
                      <div className="text-sm font-bold text-ink tabular-nums">
                        {formatIDR(totals.net)}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums">
                        {exp.type}
                        {prog ? ` (${prog.disbursedItems}/${prog.totalItems} item)` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={buildWhatsAppReminderUrl(exp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Kirim WA ${exp.formNumber}`}
                        title="Kirim Reminder WA"
                        className="w-8 h-8 rounded-[var(--radius-control)] border border-success-border bg-success-bg hover:opacity-90 text-success-text inline-flex items-center justify-center transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onExportPDF(exp.id)}
                        aria-label={`Export PDF ${exp.formNumber}`}
                        title="Export PDF"
                        className="w-8 h-8 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink inline-flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(exp.id)}
                        className="h-8 px-3.5 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Detail
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Data Table (table-layout: fixed, uniform 62px rows, resizable columns, sticky header) */}
      <div className="hidden md:block overflow-x-auto max-h-[70vh] overflow-y-auto rounded-b-[var(--radius-card)]">
        <table
          className="w-full text-left border-collapse table-fixed"
          style={{ width: `${tableTotalWidth}px`, minWidth: '100%' }}
        >
          <colgroup>
            {tableColumns.map((col) => (
              <col key={col.id} style={{ width: `${colWidths[col.id] ?? col.defaultWidth}px` }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20 bg-surface-muted border-b border-line text-xs font-semibold text-ink-muted">
            <tr>
              {tableColumns.map((col, idx) => {
                if (col.id === 'select') {
                  return (
                    <ResizableTh
                      key={col.id}
                      colId={col.id}
                      colIndex={idx}
                      align="center"
                      onStartResize={startResize}
                      onDoubleClickEdge={handleEdgeDoubleClick}
                    >
                      Pilih
                    </ResizableTh>
                  );
                }
                const labelMap: Record<string, { label: string; align?: 'left' | 'center' | 'right' }> = {
                  formNumber: { label: 'No. Form', align: 'left' },
                  dateTime: { label: 'Tanggal & Jam', align: 'left' },
                  purpose: { label: 'Keperluan & Unit', align: 'left' },
                  department: { label: 'Departemen', align: 'left' },
                  payment: { label: 'Pembayaran', align: 'left' },
                  total: { label: 'Total Bersih', align: 'right' },
                  status: { label: 'Status', align: 'left' },
                  actions: { label: 'Aksi', align: 'center' }
                };
                const meta = labelMap[col.id] || { label: col.id, align: 'left' };
                return (
                  <ResizableTh
                    key={col.id}
                    colId={col.id}
                    colIndex={idx}
                    align={meta.align}
                    onStartResize={startResize}
                    onDoubleClickEdge={handleEdgeDoubleClick}
                  >
                    {meta.label}
                  </ResizableTh>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line text-sm">
            {expenses.length === 0 ? (
              <tr>
                <td colSpan={tableColumns.length} className="p-0">
                  <EmptyState
                    title="Belum ada pengajuan"
                    description={emptyMessage || 'Tidak ada dokumen pengajuan yang sesuai dengan filter saat ini.'}
                    actionLabel={hasActiveFilter && showToolbar ? 'Reset Filter' : undefined}
                    onAction={hasActiveFilter && showToolbar ? onResetFilters : undefined}
                  />
                </td>
              </tr>
            ) : (
              expenses.map((exp) => {
                const totals = calculateExpenseTotals(exp);
                const isPartial = isMultiBatchUnit(exp.type);
                const prog = isPartial ? getPartialProgress(exp) : null;
                const canBatch = hasBatchEligible && isRowBatchEligible(exp);
                const isChecked = selectedBatchIds.has(exp.id);
                const lpjSt = getEffectiveLpjStatus(exp);
                const showLpjMeta = !exp.isReimburse && (exp.status === 'Dicairkan' || exp.status === 'Dicairkan Parsial');
                const sla = evaluateFinanceSla(exp, financeSlaSettings);
                const timeStr = (exp.time || '09:00').slice(0, 5);
                const isAfterCutoff = timeStr > normalizedSlaCfg.cutoffTime;
                const hasUnrealizedNoNominal =
                  totals.net === 0 &&
                  (exp.items || []).some((it) => it.noNominalFinance && !getExpenseItemNumbers(it).hasRealizedNominal);

                const noNominalCount = (exp.items || []).filter((it) => it.noNominalFinance).length;
                const noteParts: string[] = [exp.type, exp.requester];
                if (exp.beneficiaryName) noteParts.push(`Untuk: ${exp.beneficiaryName}`);
                if (noNominalCount > 0) noteParts.push(`${noNominalCount} item tanpa nominal`);
                if (exp.isReimburse && exp.reimburseSourceFormNumber) noteParts.push(`Dari LPJ ${exp.reimburseSourceFormNumber}`);
                if (isFixedSupplierUnit(exp.type)) {
                  if (exp.supplierPoNumber) noteParts.push(`PO: ${exp.supplierPoNumber}`);
                  if (totals.isPercentageMode && totals.paymentPercentage < 100) {
                    noteParts.push(`${exp.supplierPaymentType} ${totals.paymentPercentage}%`);
                  }
                  if (exp.supplierPaymentType === 'Pembayaran Dimuka (CBD)' && exp.supplierCbdEstimatedDeliveryDate) {
                    noteParts.push(`Est. Kirim ${formatDateID(exp.supplierCbdEstimatedDeliveryDate)}`);
                  }
                }
                if (exp.status === 'Hold Finance' && exp.holdReason) noteParts.push(`Hold: ${exp.holdReason}`);
                const requiresLpj = requiresLpjSubmission(exp);
                const hideLpjMarker = !isUnitLpjRequired(exp.type) && !requiresLpj;
                if (showLpjMeta && !hideLpjMarker) {
                  if (!requiresLpj) {
                    noteParts.push('Tidak perlu LPJ');
                  } else {
                    let lpjNote = `LPJ: ${lpjSt}`;
                    if (exp.lpjDeficitAmount && exp.lpjDeficitAmount > 0) {
                      lpjNote += ` · Defisit ${formatIDR(exp.lpjDeficitAmount)}`;
                    } else if (exp.lpjRefundAmount && exp.lpjRefundAmount > 0) {
                      lpjNote += ` · Refund ${formatIDR(exp.lpjRefundAmount)}`;
                    }
                    noteParts.push(lpjNote);
                  }
                }
                const purposeLine2 = noteParts.join(' · ');
                const purposeTooltip = `${exp.title}\n${purposeLine2}`;

                const deptSubLine =
                  exp.subDivision ||
                  (exp.regional && !exp.regional.toLowerCase().includes('pusat') ? exp.regional : '');
                const deptTooltip = `Unit: ${exp.type} · Departemen: ${exp.division}${
                  exp.subDivision ? ` · Sub-Divisi: ${exp.subDivision}` : ''
                }${exp.regional ? ` · Regional: ${exp.regional}` : ''}`;

                const paymentLine1 =
                  exp.disburseMethod === 'Cash' ? 'Cash' : `Transfer ${exp.bank || 'Bank'}`;
                const paymentLine2 =
                  exp.disburseMethod === 'Cash'
                    ? exp.cashLocation || 'Kas Pusat'
                    : exp.accountNumber
                      ? exp.accountName
                        ? `${exp.accountNumber} · ${exp.accountName}`
                        : exp.accountNumber
                      : exp.accountName || '(Multi-Vendor)';
                const paymentTooltip = `${paymentLine1} · ${paymentLine2}`;

                const isPrepareRow = showBatchSelect && exp.status === 'Menunggu Approval' && !isRowBatchEligible(exp);
                const pendingApprovalLayer = (exp.approvalChain || []).find((l) => l.status === 'Pending');
                const approvedLayerCount = (exp.approvalChain || []).filter((l) => l.status === 'Approved').length;
                const totalLayerCount = (exp.approvalChain || []).length;

                const compactSlaText = (() => {
                  if (isPrepareRow && pendingApprovalLayer) {
                    const who = pendingApprovalLayer.assignedUserName || pendingApprovalLayer.role;
                    return `Menunggu L${pendingApprovalLayer.layer}: ${who} (${approvedLayerCount}/${totalLayerCount})`;
                  }
                  if (sla.status === 'waiting_approval') {
                    return pendingApprovalLayer ? `Menunggu L${pendingApprovalLayer.layer}` : 'Menunggu Approval';
                  }
                  if (sla.status === 'on_track') return `Sisa ${sla.remainingWorkdays}h (${formatDateID(sla.deadlineDate)})`;
                  if (sla.status === 'due_today') return 'Jatuh tempo hari ini';
                  if (sla.status === 'overdue') return `Lewat SLA +${sla.overdueWorkdays}h`;
                  if (sla.status === 'paused') return 'SLA dijeda (Hold)';
                  if (sla.status === 'completed_ontime') return 'Tepat SLA';
                  if (sla.status === 'completed_late') return `Cair +${sla.overdueWorkdays}h lewat SLA`;
                  return '';
                })();
                const statusSubParts = [
                  prog ? `${prog.disbursedItems}/${prog.totalItems} item` : '',
                  compactSlaText
                ].filter(Boolean);
                const statusSubLine = statusSubParts.join(' · ');

                const statusBadgeTone =
                  isPrepareRow
                    ? 'bg-warning-bg text-warning-text border border-warning-border'
                    : exp.status === 'Ditolak' || (exp.isUrgent && exp.status === 'Menunggu Approval')
                      ? 'bg-danger-bg text-danger-text border border-danger-border'
                      : getStatusBadgeClasses(exp.status);

                return (
                  <tr
                    key={exp.id}
                    className={`${isDashboard ? 'h-[66px]' : 'h-[62px]'} hover:bg-surface-muted transition-colors ${
                      isChecked ? 'bg-success-bg/40' : ''
                    }`}
                  >
                    {hasBatchEligible && (
                      <td className="py-1.5 px-2 align-middle text-center overflow-hidden">
                        {canBatch ? (
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${exp.formNumber}`}
                            checked={isChecked}
                            onChange={(e) => onToggleBatchSelect(exp.id, e.target.checked)}
                            className="w-4 h-4 rounded accent-info cursor-pointer"
                          />
                        ) : (
                          <span className="text-xs text-line-strong">—</span>
                        )}
                      </td>
                    )}

                    {/* 1. No. Form */}
                    <td className="py-1.5 px-2.5 align-middle overflow-hidden" title={exp.formNumber}>
                      <div className="text-xs font-mono font-semibold text-ink truncate">
                        {exp.formNumber}
                      </div>
                      {(exp.isUrgent || exp.isReimburse) && (
                        <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-xs font-semibold">
                          {exp.isUrgent && (
                            <span className="text-danger-text shrink-0 whitespace-nowrap">
                              Urgent
                            </span>
                          )}
                          {exp.isUrgent && exp.isReimburse && <span className="text-ink-muted">·</span>}
                          {exp.isReimburse && (
                            <span className="text-success-text shrink-0 whitespace-nowrap">
                              Reimburse
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 2. Tanggal & Jam */}
                    <td
                      className="py-1.5 px-2.5 align-middle overflow-hidden"
                      title={`${formatDateID(exp.date)} · ${timeStr} WIB${isAfterCutoff ? ` · lewat cut-off (${normalizedSlaCfg.cutoffTime})` : ''}`}
                    >
                      <div className="text-xs font-semibold text-ink truncate">
                        {formatDateID(exp.date)}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums mt-0.5 truncate">
                        {timeStr} WIB
                        {isAfterCutoff && (
                          <span className="font-semibold text-warning-text"> · lewat cut-off</span>
                        )}
                      </div>
                    </td>

                    {/* 3. Keperluan & Unit */}
                    <td className="py-1.5 px-2.5 align-middle overflow-hidden" title={purposeTooltip}>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(exp.id)}
                        className="block w-full text-left text-sm font-semibold text-ink hover:text-brand-text leading-5 cursor-pointer truncate transition-colors"
                      >
                        {exp.title}
                      </button>
                      <div className="text-xs text-ink-muted leading-4 mt-0.5 truncate">
                        {purposeLine2}
                      </div>
                    </td>

                    {/* 4. Departemen */}
                    <td className="py-1.5 px-2.5 align-middle overflow-hidden" title={deptTooltip}>
                      <div className="text-xs font-semibold text-ink truncate">
                        {exp.division}
                      </div>
                      {deptSubLine && (
                        <div className="text-xs text-ink-muted mt-0.5 truncate">
                          {deptSubLine}
                        </div>
                      )}
                    </td>

                    {/* 5. Pembayaran (tanpa progress item 0/3) */}
                    <td className="py-1.5 px-2.5 align-middle overflow-hidden" title={paymentTooltip}>
                      <div className="text-xs font-semibold text-ink truncate">
                        {paymentLine1}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums mt-0.5 truncate">
                        {paymentLine2}
                      </div>
                    </td>

                    {/* 6. Total Bersih */}
                    <td
                      className="py-1.5 px-2.5 align-middle text-right overflow-hidden"
                      title={
                        hasUnrealizedNoNominal
                          ? 'Menunggu nominal realisasi dari Finance'
                          : totals.isPercentageMode && totals.paymentPercentage < 100
                            ? `${formatIDR(totals.net)} (${totals.paymentPercentage}% dari ${formatIDR(totals.contractTotal)})`
                            : formatIDR(totals.net)
                      }
                    >
                      {hasUnrealizedNoNominal ? (
                        <div className="text-xs font-semibold italic text-info-text truncate">
                          Menunggu nominal
                        </div>
                      ) : (
                        <div className="text-sm font-bold text-ink tabular-nums truncate">
                          {formatIDR(totals.net)}
                        </div>
                      )}
                      {totals.isPercentageMode && totals.paymentPercentage < 100 && !hasUnrealizedNoNominal && (
                        <div className="text-xs text-info-text font-semibold tabular-nums mt-0.5 truncate">
                          {totals.paymentPercentage}% dr {formatIDR(totals.contractTotal)}
                        </div>
                      )}
                    </td>

                    {/* 7. Status */}
                    <td
                      className="py-1.5 px-2.5 align-middle overflow-hidden"
                      title={
                        isPrepareRow && pendingApprovalLayer
                          ? `Dalam Proses Approval · Menunggu L${pendingApprovalLayer.layer}: ${pendingApprovalLayer.role}${
                              pendingApprovalLayer.assignedUserName ? ` (${pendingApprovalLayer.assignedUserName})` : ''
                            }`
                          : sla.detailLabel
                            ? `${exp.status} · ${sla.detailLabel}`
                            : exp.status
                      }
                    >
                      <div className="truncate">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold truncate max-w-full ${statusBadgeTone}`}
                        >
                          {isPrepareRow ? 'Dalam Proses Approval' : exp.status}
                        </span>
                      </div>
                      {statusSubLine && (
                        <div className="text-xs text-ink-muted mt-0.5 truncate tabular-nums">
                          {statusSubLine}
                        </div>
                      )}
                    </td>

                    {/* 8. Aksi */}
                    <td className="py-1.5 px-2 align-middle text-center overflow-hidden">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        {isDashboard && (
                          <button
                            type="button"
                            onClick={() => onOpenDetail(exp.id)}
                            className="h-8 px-3 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer transition-colors whitespace-nowrap"
                          >
                            Tinjau
                          </button>
                        )}
                        <button
                          type="button"
                          data-row-action-trigger="true"
                          aria-label={`Aksi untuk ${exp.formNumber}`}
                          aria-expanded={openMenuState?.expense.id === exp.id}
                          title="Aksi lainnya"
                          onClick={(e) => handleToggleRowMenu(exp, e.currentTarget)}
                          className="w-8 h-8 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Fixed-position Action Dropdown Menu so rows are never clipped by scroll/overflow */}
      <AnimatePresence>
        {openMenuState && (
          <motion.div
            ref={menuPopoverRef}
            role="menu"
            initial={{ opacity: 0, y: openMenuState.openUp ? 4 : -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: openMenuState.openUp ? 4 : -4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            style={{ top: openMenuState.top, left: openMenuState.left }}
            className="fixed w-48 bg-surface border border-line rounded-[var(--radius-modal)] shadow-md z-50 py-1.5 text-left"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetId = openMenuState.expense.id;
                setOpenMenuState(null);
                onOpenDetail(targetId);
              }}
              className="w-full px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-ink-muted" />
              <span>Lihat Detail</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetId = openMenuState.expense.id;
                setOpenMenuState(null);
                onExportPDF(targetId);
              }}
              className="w-full px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-ink-muted" />
              <span>Export PDF</span>
            </button>
            <a
              href={buildWhatsAppReminderUrl(openMenuState.expense)}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={() => setOpenMenuState(null)}
              className="w-full px-3.5 py-2 text-xs font-medium text-success-text hover:bg-surface-hover flex items-center gap-2 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Kirim Reminder WA</span>
            </a>
          </motion.div>
        )}
      </AnimatePresence>

      {showToolbar && !isDashboard && (
        <MobileFilterSheet
          open={showMobileFilterSheet}
          onClose={() => setShowMobileFilterSheet(false)}
          allowedUnits={allowedUnits}
          activeUnit={activeUnit}
          departments={departments}
          filterDept={filterDept}
          availableSubDivFilterList={availableSubDivFilterList}
          filterSubDivision={filterSubDivision}
          statuses={statuses}
          filterStatus={filterStatus}
          filterDateFrom={filterDateFrom}
          filterDateTo={filterDateTo}
          filterTimeMode={filterTimeMode}
          filterTimeFrom={filterTimeFrom}
          filterTimeTo={filterTimeTo}
          cutoffTime={normalizedSlaCfg.cutoffTime}
          hideCancelled={hideCancelled}
          activeCount={mobileFilterActiveCount}
          hasAnyFilter={hasActiveFilter || !hideCancelled}
          resultCount={expenses.length}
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
      )}
    </div>
  );
};
