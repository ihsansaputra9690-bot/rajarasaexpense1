import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Printer
} from 'lucide-react';
import type { Expense, FinanceSlaSettings, LpjStatus, UserAccount } from '../types/expense';
import {
  buildWhatsAppReminderUrl,
  calculateExpenseTotals,
  canUserSubmitLpjForExpense,
  evaluateFinanceSla,
  formatDateID,
  formatIDR,
  getEffectiveLpjStatus,
  getLpjBaseAmount,
  getPerdinExemptAllowanceTotal,
  isProcurementGoodsUnit,
  isStaffAccountingUser,
  needsLpjRefundSubmission,
  requiresLpjSubmission
} from '../utils/expenseLogic';
import {
  QueueListView,
  QueueRowMenuButton,
  QueueRowMenuPortal,
  useQueueRowMenu,
  type QueueColumnDef,
  type QueueSecondaryAction
} from './QueueListView';
import {
  Badge,
  Button,
  Input,
  TableCell,
  TableRow,
  type BadgeVariant
} from './ui';

export { UsersManagementView, type UserBatchPatch } from './UsersManagementView';
export { MatrixPolicyView } from './MatrixPolicyView';
export { PerdinPolicyView } from './PerdinPolicyView';

export type LpjFilterMode =
  | 'ALL'
  | 'GANTUNG'
  | 'BELUM_KIRIM'
  | 'MENUNGGU_VERIF'
  | 'MENUNGGU_REFUND'
  | 'REVISI'
  | 'SELESAI';

const LPJ_BADGE_MAP: Record<LpjStatus, { label: string; variant: BadgeVariant }> = {
  'Belum Dikirim': { label: 'Belum kirim', variant: 'warning' },
  'Menunggu Verifikasi Accounting': { label: 'Siap verifikasi', variant: 'info' },
  'Menunggu Pengembalian Sisa': { label: 'Menunggu refund', variant: 'warning' },
  'Perlu Revisi': { label: 'Perlu revisi', variant: 'danger' },
  'Disetujui Accounting': { label: 'Selesai', variant: 'success' }
};

function getSlaSecondaryText(exp: Expense, financeSlaSettings?: FinanceSlaSettings): string {
  const sla = evaluateFinanceSla(exp, financeSlaSettings);
  if (sla.status === 'on_track') return `Sisa ${sla.remainingWorkdays}h (${formatDateID(sla.deadlineDate)})`;
  if (sla.status === 'due_today') return 'Jatuh tempo hari ini';
  if (sla.status === 'overdue') return `Lewat SLA +${sla.overdueWorkdays}h`;
  if (sla.status === 'paused') return 'SLA dijeda';
  if (sla.status === 'completed_ontime') return 'Tepat SLA';
  if (sla.status === 'completed_late') return `Cair +${sla.overdueWorkdays}h lewat SLA`;
  return '';
}

/* =================== 1. LPJ MONITOR VIEW =================== */
export const LpjMonitorView: React.FC<{
  unitExpenses: Expense[];
  activeUser: UserAccount;
  allUsers: UserAccount[];
  departments: string[];
  subDivisions?: Record<string, string[]>;
  allowedUnits: string[];
  activeUnit: string;
  searchQuery: string;
  filterLpjMode: LpjFilterMode;
  financeSlaSettings?: FinanceSlaSettings;
  onChangeLpjMode: (m: LpjFilterMode) => void;
  onChangeSearch: (q: string) => void;
  onOpenDetail: (id: string) => void;
  onExportPDF: (id: string) => void;
}> = ({
  unitExpenses,
  activeUser,
  searchQuery,
  filterLpjMode,
  financeSlaSettings,
  onChangeLpjMode,
  onChangeSearch,
  onOpenDetail,
  onExportPDF
}) => {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const canVerify = isStaffAccountingUser(activeUser);
  const { openMenu, menuRef, toggleMenu, closeMenu } = useQueueRowMenu<Expense>((e) => e.id);

  const allDisbursed = unitExpenses.filter(
    (e) => requiresLpjSubmission(e) && (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial')
  );
  const belumKirimList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) === 'Belum Dikirim');
  const menungguVerifList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) === 'Menunggu Verifikasi Accounting');
  const menungguRefundList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) === 'Menunggu Pengembalian Sisa');
  const perluRevisiList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) === 'Perlu Revisi');
  const selesaiList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) === 'Disetujui Accounting');
  const gantungList = allDisbursed.filter((e) => getEffectiveLpjStatus(e) !== 'Disetujui Accounting');
  const gantungNominal = gantungList.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);

  let displayed = allDisbursed;
  if (filterLpjMode === 'GANTUNG') displayed = gantungList;
  else if (filterLpjMode === 'BELUM_KIRIM') displayed = belumKirimList;
  else if (filterLpjMode === 'MENUNGGU_VERIF') displayed = menungguVerifList;
  else if (filterLpjMode === 'MENUNGGU_REFUND') displayed = menungguRefundList;
  else if (filterLpjMode === 'REVISI') displayed = perluRevisiList;
  else if (filterLpjMode === 'SELESAI') displayed = selesaiList;

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    displayed = displayed.filter((e) =>
      `${e.formNumber || ''} ${e.title || ''} ${e.requester || ''} ${e.division || ''} ${e.subDivision || ''}`
        .toLowerCase()
        .includes(q)
    );
  }

  const tabs: { id: LpjFilterMode; label: string; count: number; dividerAfter?: boolean }[] = [
    { id: 'ALL', label: 'Semua', count: allDisbursed.length },
    { id: 'GANTUNG', label: 'Masih Gantung LPJ', count: gantungList.length, dividerAfter: true },
    { id: 'BELUM_KIRIM', label: 'Belum Kirim', count: belumKirimList.length },
    { id: 'MENUNGGU_VERIF', label: 'Siap Verifikasi', count: menungguVerifList.length },
    { id: 'MENUNGGU_REFUND', label: 'Menunggu Refund', count: menungguRefundList.length },
    { id: 'REVISI', label: 'Perlu Revisi', count: perluRevisiList.length },
    { id: 'SELESAI', label: 'Selesai', count: selesaiList.length }
  ];

  const columns: QueueColumnDef[] = useMemo(
    () => [
      { id: 'formPurpose', label: 'No. Form + Keperluan', align: 'left', className: 'w-[31%]' },
      { id: 'totalNet', label: 'Total bersih', align: 'right', className: 'w-[13%]' },
      { id: 'lpjBase', label: 'Dasar wajib LPJ', align: 'right', className: 'w-[21%] pr-6' },
      { id: 'lpjStatus', label: 'Status LPJ', align: 'left', className: 'w-[17%] pl-6' },
      { id: 'actions', label: 'Aksi', align: 'right', className: 'w-[18%]' }
    ],
    []
  );

  const handleOpenDetailOnce = (id: string) => {
    if (openingId === id) return;
    setOpeningId(id);
    onOpenDetail(id);
    window.setTimeout(() => {
      setOpeningId((curr) => (curr === id ? null : curr));
    }, 350);
  };

  const getRowAction = (exp: Expense): { label: string; variant: 'primary' | 'secondary' } | null => {
    const lpjSt = getEffectiveLpjStatus(exp);
    const waitingRefund = needsLpjRefundSubmission(exp);
    const isProcGoods = isProcurementGoodsUnit(exp.type);
    const hasProcBatches = isProcGoods && (exp.procurementLpjBatches || []).length > 0;
    const hasWaitingProcBatch =
      hasProcBatches &&
      (exp.procurementLpjBatches || []).some((b) => b.status === 'Menunggu Verifikasi Accounting');

    const canVerifyRow =
      requiresLpjSubmission(exp) &&
      canVerify &&
      (hasProcBatches ? hasWaitingProcBatch : lpjSt === 'Menunggu Verifikasi Accounting');
    if (canVerifyRow) {
      return { label: 'Verifikasi', variant: 'primary' };
    }

    const canSubmitRow =
      requiresLpjSubmission(exp) &&
      !waitingRefund &&
      canUserSubmitLpjForExpense(activeUser, exp) &&
      (isProcGoods ? lpjSt !== 'Disetujui Accounting' : lpjSt === 'Belum Dikirim' || lpjSt === 'Perlu Revisi');
    if (canSubmitRow) {
      return { label: 'Unggah LPJ', variant: 'primary' };
    }

    return null;
  };

  const getSecondaryActions = (exp: Expense): QueueSecondaryAction[] => [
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

  const summaryNode =
    gantungList.length > 0 ? (
      <button
        type="button"
        onClick={() => onChangeLpjMode('GANTUNG')}
        className="text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer text-left tabular-nums"
      >
        Masih gantung:{' '}
        <span className="font-semibold text-ink">{gantungList.length} dokumen</span>
        {' · '}
        Total bersih{' '}
        <span className="font-semibold text-ink">{formatIDR(gantungNominal)}</span>
      </button>
    ) : (
      <span className="text-xs text-success-text font-medium">
        Semua dokumen LPJ sudah selesai diverifikasi
      </span>
    );

  const hasSearch = q.length > 0;
  const isFilteredTab = filterLpjMode !== 'ALL';

  return (
    <>
      <QueueListView<Expense, LpjFilterMode>
        count={displayed.length}
        summary={summaryNode}
        tabs={tabs}
        activeTab={filterLpjMode}
        onTabChange={onChangeLpjMode}
        tabsAriaLabel="Filter status antrian LPJ"
        toolbar={
          <Input
            type="text"
            isSearch
            aria-label="Cari dokumen LPJ"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Cari form / pemohon..."
            containerClassName="w-full sm:w-64"
            className="min-h-[44px] text-base sm:min-h-0 sm:h-9 sm:text-xs"
          />
        }
        items={displayed}
        getItemKey={(exp) => exp.id}
        columns={columns}
        minWidthClassName="min-w-[900px]"
        emptyState={{
          title: 'Tidak ada dokumen LPJ',
          description: hasSearch
            ? 'Tidak ada dokumen yang cocok dengan pencarian saat ini.'
            : 'Tidak ada dokumen wajib LPJ pada status ini.',
          actionLabel: hasSearch
            ? 'Hapus Pencarian'
            : isFilteredTab
              ? 'Lihat Semua'
              : undefined,
          onAction: hasSearch
            ? () => onChangeSearch('')
            : isFilteredTab
              ? () => onChangeLpjMode('ALL')
              : undefined
        }}
        renderDesktopRow={(exp) => {
          const totals = calculateExpenseTotals(exp);
          const lpjBaseAmount = getLpjBaseAmount(exp);
          const exemptAllowance = getPerdinExemptAllowanceTotal(exp);
          const lpjSt = getEffectiveLpjStatus(exp);
          const badgeMeta = LPJ_BADGE_MAP[lpjSt] || { label: lpjSt, variant: 'neutral' as BadgeVariant };
          const slaText = getSlaSecondaryText(exp, financeSlaSettings);
          const statusSecondary = [exp.status, slaText].filter(Boolean).join(' · ');
          const settlementNote =
            exp.lpjDeficitAmount && exp.lpjDeficitAmount > 0
              ? `Defisit ${formatIDR(exp.lpjDeficitAmount)}`
              : exp.lpjRefundAmount && exp.lpjRefundAmount > 0
                ? `Refund ${formatIDR(exp.lpjRefundAmount)}`
                : '';
          const primaryAction = getRowAction(exp);

          return (
            <TableRow>
              {/* 1. No. Form + Keperluan */}
              <TableCell className="py-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-ink-muted shrink-0">
                      {exp.formNumber}
                    </span>
                    <span className="text-xs text-ink-muted truncate">
                      {exp.requester} · {exp.division}
                    </span>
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
                    {statusSecondary}
                  </div>
                </div>
              </TableCell>

              {/* 2. Total bersih */}
              <TableCell align="right" numeric className="py-3">
                <div className="text-sm font-bold text-ink tabular-nums">
                  {formatIDR(totals.net)}
                </div>
              </TableCell>

              {/* 3. Dasar wajib LPJ */}
              <TableCell align="right" numeric className="py-3 pr-6">
                <div className="text-sm font-semibold text-ink tabular-nums">
                  {formatIDR(lpjBaseAmount)}
                </div>
                {exemptAllowance > 0 && (
                  <div className="text-xs text-ink-muted font-normal mt-0.5">
                    Bebas saku/makan {formatIDR(exemptAllowance)}
                  </div>
                )}
              </TableCell>

              {/* 4. Status LPJ */}
              <TableCell className="py-3 pl-6">
                <div className="space-y-1">
                  <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
                  {settlementNote && (
                    <div className="text-xs text-ink-muted tabular-nums truncate">
                      {settlementNote}
                    </div>
                  )}
                </div>
              </TableCell>

              {/* 5. Aksi */}
              <TableCell align="right" className="py-3">
                <div className="inline-flex items-center justify-end gap-2">
                  <Button
                    variant={primaryAction ? primaryAction.variant : 'secondary'}
                    size="sm"
                    disabled={openingId === exp.id}
                    onClick={() => handleOpenDetailOnce(exp.id)}
                    className="h-10 px-3.5"
                  >
                    {primaryAction ? primaryAction.label : 'Lihat Detail'}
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
          const lpjBaseAmount = getLpjBaseAmount(exp);
          const lpjSt = getEffectiveLpjStatus(exp);
          const badgeMeta = LPJ_BADGE_MAP[lpjSt] || { label: lpjSt, variant: 'neutral' as BadgeVariant };
          const slaText = getSlaSecondaryText(exp, financeSlaSettings);
          const statusSecondary = [exp.status, slaText].filter(Boolean).join(' · ');
          const primaryAction = getRowAction(exp);
          const showSeparateBase = lpjBaseAmount !== totals.net;
          const settlementNote =
            exp.lpjDeficitAmount && exp.lpjDeficitAmount > 0
              ? `Defisit ${formatIDR(exp.lpjDeficitAmount)}`
              : exp.lpjRefundAmount && exp.lpjRefundAmount > 0
                ? `Refund ${formatIDR(exp.lpjRefundAmount)}`
                : '';

          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <span className="font-mono text-xs font-semibold text-ink-muted whitespace-nowrap">
                  {exp.formNumber}
                </span>
                <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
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
                <div className="text-xs text-ink-muted tabular-nums">
                  {statusSecondary}
                  {settlementNote ? ` · ${settlementNote}` : ''}
                </div>
              </div>

              <div className="pt-2.5 border-t border-line space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs text-ink-muted shrink-0">Total bersih</span>
                  <span className="text-base font-bold text-ink tabular-nums text-right">
                    {formatIDR(totals.net)}
                  </span>
                </div>
                {showSeparateBase && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-xs text-ink-muted shrink-0">Dasar wajib LPJ</span>
                    <span className="text-xs font-semibold text-ink tabular-nums text-right">
                      {formatIDR(lpjBaseAmount)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant={primaryAction ? primaryAction.variant : 'secondary'}
                  size="md"
                  disabled={openingId === exp.id}
                  onClick={() => handleOpenDetailOnce(exp.id)}
                  className="flex-1 min-h-[44px]"
                >
                  {primaryAction ? primaryAction.label : 'Lihat Detail'}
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
    </>
  );
};

