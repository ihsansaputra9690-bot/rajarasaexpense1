import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Eye,
  Printer,
  RotateCcw,
  SlidersHorizontal
} from 'lucide-react';
import type { Expense, FinanceSlaSettings, UserAccount } from '../types/expense';
import {
  buildWhatsAppReminderUrl,
  calculateExpenseTotals,
  canUserApproveLayer,
  evaluateFinanceSla,
  formatDateID,
  formatIDR,
  getExpenseItemNumbers,
  isExpensePendingApprovalForUser,
  normalizeFinanceSlaSettings
} from '../utils/expenseLogic';
import {
  QueueListView,
  QueueRowMenuButton,
  QueueRowMenuPortal,
  useQueueRowMenu,
  type QueueColumnDef,
  type QueueSecondaryAction
} from './QueueListView';
import { MobileFilterSheet } from './MobileFilterSheet';
import {
  Badge,
  Button,
  Input,
  Select,
  TableCell,
  TableRow
} from './ui';

export type ApprovalQueueTabId = 'ALL' | 'READY' | 'IN_PROGRESS';

export interface ApprovalQueueViewProps {
  expenses: Expense[];
  isFinanceTeam: boolean;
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
  selectedBatchIds: Set<string>;
  financeSlaSettings?: FinanceSlaSettings;
  emptyMessage?: string;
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
  onOpenDetail: (id: string) => void;
  onExportPDF: (id: string) => void;
}

const APPROVAL_STATUS_OPTIONS = [
  'Menunggu Approval',
  'Siap Dicairkan',
  'Dicairkan Parsial',
  'Hold Finance',
  'Dicairkan',
  'Ditolak',
  'Dibatalkan Pemohon'
];

export const ApprovalQueueView: React.FC<ApprovalQueueViewProps> = ({
  expenses,
  isFinanceTeam,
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
  selectedBatchIds,
  financeSlaSettings,
  emptyMessage,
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
  onOpenDetail,
  onExportPDF
}) => {
  const [activeTab, setActiveTab] = useState<ApprovalQueueTabId>('ALL');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [batchNote, setBatchNote] = useState('');
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [showDesktopFilters, setShowDesktopFilters] = useState(false);
  const { openMenu, menuRef, toggleMenu, closeMenu } = useQueueRowMenu<Expense>((e) => e.id);

  const normalizedSlaCfg = useMemo(
    () => normalizeFinanceSlaSettings(financeSlaSettings),
    [financeSlaSettings]
  );

  const readyRows = useMemo(
    () => expenses.filter((e) => isExpensePendingApprovalForUser(e, activeUser, allUsers)),
    [expenses, activeUser, allUsers]
  );
  const prepareRows = useMemo(
    () => expenses.filter((e) => !isExpensePendingApprovalForUser(e, activeUser, allUsers)),
    [expenses, activeUser, allUsers]
  );
  const prepareTotal = useMemo(
    () => prepareRows.reduce((s, e) => s + calculateExpenseTotals(e).net, 0),
    [prepareRows]
  );

  const effectiveTab: ApprovalQueueTabId =
    !isFinanceTeam && activeTab === 'IN_PROGRESS' ? 'ALL' : activeTab;

  const displayed = useMemo(() => {
    if (effectiveTab === 'READY') return readyRows;
    if (effectiveTab === 'IN_PROGRESS') return prepareRows;
    return expenses;
  }, [effectiveTab, expenses, readyRows, prepareRows]);

  const isRowBatchEligible = (e: Expense) => {
    if (e.status !== 'Menunggu Approval') return false;
    const pLayer = (e.approvalChain || []).find((l) => l.status === 'Pending');
    return Boolean(pLayer && canUserApproveLayer(activeUser, e, pLayer.role, pLayer, allUsers));
  };

  const eligibleForUser = displayed.filter(isRowBatchEligible);
  const hasBatchEligible = eligibleForUser.length > 0;
  const selectedItems = eligibleForUser.filter((e) => selectedBatchIds.has(e.id));
  const allEligibleChecked =
    hasBatchEligible && eligibleForUser.every((e) => selectedBatchIds.has(e.id));
  const selectedTotalNominal = selectedItems.reduce(
    (s, e) => s + calculateExpenseTotals(e).net,
    0
  );

  const tabs: { id: ApprovalQueueTabId; label: string; count: number }[] = [
    { id: 'ALL', label: 'Semua', count: expenses.length },
    { id: 'READY', label: 'Menunggu Anda', count: readyRows.length },
    ...(isFinanceTeam
      ? [{ id: 'IN_PROGRESS' as ApprovalQueueTabId, label: 'Dalam Proses', count: prepareRows.length }]
      : [])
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

  const columns: QueueColumnDef[] = useMemo(() => {
    if (hasBatchEligible) {
      return [
        { id: 'select', label: 'Pilih', align: 'center', className: 'w-[5%]' },
        { id: 'formPurpose', label: 'No. Form + Keperluan', align: 'left', className: 'w-[27%]' },
        { id: 'requester', label: 'Pemohon', align: 'left', className: 'w-[15%]' },
        { id: 'layer', label: 'Layer berjalan', align: 'left', className: 'w-[16%]' },
        { id: 'total', label: 'Total bersih', align: 'right', className: 'w-[13%]' },
        { id: 'status', label: 'Status', align: 'left', className: 'w-[12%]' },
        { id: 'actions', label: 'Aksi', align: 'right', className: 'w-[12%]' }
      ];
    }
    return [
      { id: 'formPurpose', label: 'No. Form + Keperluan', align: 'left', className: 'w-[30%]' },
      { id: 'requester', label: 'Pemohon', align: 'left', className: 'w-[16%]' },
      { id: 'layer', label: 'Layer berjalan', align: 'left', className: 'w-[17%]' },
      { id: 'total', label: 'Total bersih', align: 'right', className: 'w-[13%]' },
      { id: 'status', label: 'Status', align: 'left', className: 'w-[12%]' },
      { id: 'actions', label: 'Aksi', align: 'right', className: 'w-[12%]' }
    ];
  }, [hasBatchEligible]);

  const handleOpenDetailOnce = (id: string) => {
    if (openingId === id) return;
    setOpeningId(id);
    onOpenDetail(id);
    window.setTimeout(() => {
      setOpeningId((curr) => (curr === id ? null : curr));
    }, 350);
  };

  const handleBatchApproveClick = () => {
    if (selectedItems.length === 0 || batchSubmitting) return;
    setBatchSubmitting(true);
    onExecuteBatchApprove(batchNote);
    setBatchNote('');
    window.setTimeout(() => setBatchSubmitting(false), 400);
  };

  const getSecondaryActions = (exp: Expense): QueueSecondaryAction[] => [
    {
      id: 'detail',
      label: 'Lihat Detail',
      icon: <Eye className="w-3.5 h-3.5 text-ink-muted shrink-0" />,
      onClick: () => handleOpenDetailOnce(exp.id)
    },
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
  ];

  const getLayerMeta = (exp: Expense) => {
    const chain = exp.approvalChain || [];
    const pendingLayer = chain.find((l) => l.status === 'Pending');
    const approvedCount = chain.filter((l) => l.status === 'Approved').length;
    return {
      pendingLayer,
      approvedCount,
      totalCount: chain.length
    };
  };

  const summaryNode =
    isFinanceTeam && expenses.length > 0 ? (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('READY')}
          className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/40 rounded-full"
        >
          <Badge variant="info" className="tabular-nums">
            Menunggu Anda: {readyRows.length} dokumen
          </Badge>
        </button>
        {prepareRows.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('IN_PROGRESS')}
            className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning/40 rounded-full"
          >
            <Badge variant="warning" className="tabular-nums">
              Dalam Proses Approval: {prepareRows.length} dokumen ({formatIDR(prepareTotal)})
            </Badge>
          </button>
        )}
      </div>
    ) : undefined;

  const toolbarNode = (
    <div className="space-y-2.5 w-full sm:w-auto">
      <div className="flex items-center gap-2 w-full sm:w-auto">
        <Input
          type="text"
          isSearch
          aria-label="Cari dokumen approval"
          value={searchQuery}
          onChange={(e) => onChangeSearch(e.target.value)}
          placeholder="Cari form / pemohon..."
          containerClassName="flex-1 sm:w-64"
          className="min-h-[44px] text-base sm:min-h-0 sm:h-9 sm:text-xs"
        />
        {/* Mobile filter sheet trigger */}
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
        {/* Desktop collapsible filter toggle */}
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

  const batchApprovalBar = hasBatchEligible ? (
    <div className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-2 font-semibold cursor-pointer text-ink min-h-[36px] sm:min-h-0">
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
          <span>Pilih Semua Wewenang Saya ({eligibleForUser.length} dokumen)</span>
        </label>
        {selectedItems.length > 0 && (
          <span className="font-semibold text-success-text tabular-nums">
            {selectedItems.length} terpilih · {formatIDR(selectedTotalNominal)}
          </span>
        )}
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <Input
          type="text"
          aria-label="Catatan batch approval"
          value={batchNote}
          onChange={(e) => setBatchNote(e.target.value)}
          placeholder="Catatan batch approval (opsional)"
          containerClassName="w-full sm:w-56"
          className="min-h-[44px] text-base sm:min-h-0 sm:h-9 sm:text-xs"
        />
        <Button
          variant="primary"
          size="sm"
          disabled={selectedItems.length === 0 || batchSubmitting}
          onClick={handleBatchApproveClick}
          className="min-h-[44px] sm:min-h-0 sm:h-9 bg-success hover:opacity-90 text-white"
        >
          Setujui Terpilih ({selectedItems.length})
        </Button>
      </div>
    </div>
  ) : null;

  const combinedBatchBar =
    desktopFilterBar || batchApprovalBar ? (
      <div className="space-y-2.5">
        {desktopFilterBar}
        {batchApprovalBar}
      </div>
    ) : undefined;

  return (
    <>
      <QueueListView<Expense, ApprovalQueueTabId>
        count={displayed.length}
        summary={summaryNode}
        tabs={tabs}
        activeTab={effectiveTab}
        onTabChange={setActiveTab}
        tabsAriaLabel="Filter status antrian approval"
        toolbar={toolbarNode}
        batchBar={combinedBatchBar}
        items={displayed}
        getItemKey={(exp) => exp.id}
        columns={columns}
        minWidthClassName="min-w-[920px]"
        emptyState={{
          title: 'Tidak ada dokumen approval',
          description:
            emptyMessage ||
            'Tidak ada dokumen yang sedang menunggu otorisasi pada filter saat ini.',
          actionLabel: hasActiveFilter
            ? 'Reset Filter'
            : effectiveTab !== 'ALL'
              ? 'Lihat Semua'
              : undefined,
          onAction: hasActiveFilter
            ? onResetFilters
            : effectiveTab !== 'ALL'
              ? () => setActiveTab('ALL')
              : undefined
        }}
        mobileCardClassName={(exp) =>
          selectedBatchIds.has(exp.id) ? 'border-info bg-info-bg/20' : ''
        }
        renderDesktopRow={(exp) => {
          const totals = calculateExpenseTotals(exp);
          const isChecked = selectedBatchIds.has(exp.id);
          const canBatch = hasBatchEligible && isRowBatchEligible(exp);
          const isReadyRow = isExpensePendingApprovalForUser(exp, activeUser, allUsers);
          const { pendingLayer, approvedCount, totalCount } = getLayerMeta(exp);
          const sla = evaluateFinanceSla(exp, financeSlaSettings);
          const hasUnrealizedNoNominal =
            totals.net === 0 &&
            (exp.items || []).some(
              (it) => it.noNominalFinance && !getExpenseItemNumbers(it).hasRealizedNominal
            );
          const timeStr = (exp.time || '09:00').slice(0, 5);
          const isAfterCutoff = timeStr > normalizedSlaCfg.cutoffTime;
          const badgeVariant =
            exp.isUrgent && isReadyRow ? 'danger' : isReadyRow ? 'info' : 'warning';
          const badgeLabel = isReadyRow ? 'Menunggu Anda' : 'Dalam Proses';

          return (
            <TableRow className={isChecked ? 'bg-info-bg/25' : ''}>
              {hasBatchEligible && (
                <TableCell align="center" className="py-3 px-2">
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
                </TableCell>
              )}

              {/* No. Form + Keperluan */}
              <TableCell className="py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-xs font-semibold text-ink-muted whitespace-nowrap">
                      {exp.formNumber}
                    </span>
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
                  <div className="text-xs text-ink-muted truncate tabular-nums">
                    {formatDateID(exp.date)} · {timeStr} WIB
                    {isAfterCutoff ? ' · lewat cut-off' : ''}
                    {sla.status === 'overdue' ? ` · Lewat SLA +${sla.overdueWorkdays}h` : ''}
                  </div>
                </div>
              </TableCell>

              {/* Pemohon */}
              <TableCell className="py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold text-ink truncate">
                    {exp.requester}
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {exp.division}
                    {exp.subDivision ? ` (${exp.subDivision})` : ''}
                  </div>
                </div>
              </TableCell>

              {/* Layer berjalan */}
              <TableCell className="py-3">
                {pendingLayer ? (
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-ink truncate">
                      L{pendingLayer.layer} · {pendingLayer.role}
                    </div>
                    <div className="text-xs text-ink-muted truncate tabular-nums">
                      {pendingLayer.assignedUserName ? `${pendingLayer.assignedUserName} · ` : ''}
                      {approvedCount}/{totalCount} disetujui
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-ink-muted">{exp.status}</span>
                )}
              </TableCell>

              {/* Total bersih */}
              <TableCell align="right" numeric className="py-3">
                {hasUnrealizedNoNominal ? (
                  <span className="text-xs font-semibold italic text-info-text">
                    Menunggu nominal
                  </span>
                ) : (
                  <div className="text-sm font-bold text-ink tabular-nums">
                    {formatIDR(totals.net)}
                  </div>
                )}
                {totals.isPercentageMode &&
                  totals.paymentPercentage < 100 &&
                  !hasUnrealizedNoNominal && (
                    <div className="text-xs text-info-text font-medium tabular-nums mt-0.5">
                      {totals.paymentPercentage}% dr {formatIDR(totals.contractTotal)}
                    </div>
                  )}
              </TableCell>

              {/* Status */}
              <TableCell className="py-3">
                <Badge variant={badgeVariant}>{badgeLabel}</Badge>
              </TableCell>

              {/* Aksi */}
              <TableCell align="right" className="py-3">
                <div className="inline-flex items-center justify-end gap-1.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={openingId === exp.id}
                    onClick={() => handleOpenDetailOnce(exp.id)}
                  >
                    Tinjau
                  </Button>
                  <QueueRowMenuButton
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
          const isReadyRow = isExpensePendingApprovalForUser(exp, activeUser, allUsers);
          const { pendingLayer, approvedCount, totalCount } = getLayerMeta(exp);
          const hasUnrealizedNoNominal =
            totals.net === 0 &&
            (exp.items || []).some(
              (it) => it.noNominalFinance && !getExpenseItemNumbers(it).hasRealizedNominal
            );
          const badgeVariant =
            exp.isUrgent && isReadyRow ? 'danger' : isReadyRow ? 'info' : 'warning';
          const badgeLabel = isReadyRow ? 'Menunggu Anda' : 'Dalam Proses';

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
                        className="w-5 h-5 rounded accent-info cursor-pointer"
                      />
                    </label>
                  )}
                  <span className="font-mono text-xs font-semibold text-ink-muted whitespace-nowrap">
                    {exp.formNumber}
                  </span>
                </div>
                <Badge variant={badgeVariant}>{badgeLabel}</Badge>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => handleOpenDetailOnce(exp.id)}
                  className="block w-full text-left text-sm font-semibold text-ink leading-snug line-clamp-2 cursor-pointer"
                >
                  {exp.title}
                </button>
                {(exp.isUrgent || exp.isReimburse) && (
                  <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold">
                    {exp.isUrgent && <span className="text-danger-text">Urgent</span>}
                    {exp.isReimburse && <span className="text-success-text">Reimburse</span>}
                  </div>
                )}
                <div className="text-xs text-ink-muted leading-relaxed">
                  Pemohon: <span className="font-semibold text-ink">{exp.requester}</span> · {exp.division}
                  {exp.subDivision ? ` (${exp.subDivision})` : ''}
                </div>
                {pendingLayer && (
                  <div className="text-xs text-ink-muted tabular-nums">
                    Layer {pendingLayer.layer} · {pendingLayer.role} ({approvedCount}/{totalCount} disetujui)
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
                  variant="primary"
                  size="md"
                  disabled={openingId === exp.id}
                  onClick={() => handleOpenDetailOnce(exp.id)}
                  className="flex-1 min-h-[44px]"
                >
                  Tinjau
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
        statuses={APPROVAL_STATUS_OPTIONS}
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
    </>
  );
};
