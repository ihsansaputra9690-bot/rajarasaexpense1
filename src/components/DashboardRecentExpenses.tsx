import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { Expense, FinanceSlaSettings } from '../types/expense';
import {
  calculateExpenseTotals,
  formatDateID,
  formatIDR,
  normalizeFinanceSlaSettings
} from '../utils/expenseLogic';
import { sortExpensesNewestFirst } from '../utils/dashboardLogic';
import { DataCard } from './MobilePrimitives';
import { MobileFilterSheet } from './MobileFilterSheet';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type BadgeVariant
} from './ui';

export interface DashboardRecentExpensesProps {
  totalUnitCount: number;
  filteredExpenses: Expense[];
  departments: string[];
  subDivisions?: Record<string, string[]>;
  allowedUnits: string[];
  activeUnit: string;
  searchQuery: string;
  filterDept: string;
  filterSubDivision: string;
  filterStatus: string;
  filterDateFrom: string;
  filterDateTo: string;
  filterTimeMode: 'ALL' | 'BEFORE_14' | 'AFTER_14';
  filterTimeFrom: string;
  filterTimeTo: string;
  hideCancelled: boolean;
  financeSlaSettings?: FinanceSlaSettings;
  onChangeUnit: (u: string) => void;
  onChangeSearch: (q: string) => void;
  onChangeDept: (d: string) => void;
  onChangeSubDivision: (sd: string) => void;
  onChangeStatus: (s: string) => void;
  onChangeDateFrom: (v: string) => void;
  onChangeDateTo: (v: string) => void;
  onChangeTimeMode: (m: 'ALL' | 'BEFORE_14' | 'AFTER_14') => void;
  onChangeTimeFrom: (v: string) => void;
  onChangeTimeTo: (v: string) => void;
  onChangeHideCancelled: (v: boolean) => void;
  onResetFilters: () => void;
  onOpenDetail: (id: string) => void;
  onViewAll: () => void;
  onCreateExpense: () => void;
  canViewAll?: boolean;
}

const STATUS_BADGE_MAP: Record<string, BadgeVariant> = {
  'Menunggu Approval': 'warning',
  'Siap Dicairkan': 'info',
  'Dicairkan Parsial': 'info',
  'Hold Finance': 'warning',
  Dicairkan: 'success',
  Ditolak: 'danger',
  Dibatalkan: 'neutral'
};

const ALL_STATUS_OPTIONS = [
  'Menunggu Approval',
  'Siap Dicairkan',
  'Dicairkan Parsial',
  'Hold Finance',
  'Dicairkan',
  'Ditolak',
  'Dibatalkan'
];

export const DashboardRecentExpenses: React.FC<DashboardRecentExpensesProps> = ({
  totalUnitCount,
  filteredExpenses,
  departments,
  subDivisions = {},
  allowedUnits,
  activeUnit,
  searchQuery,
  filterDept,
  filterSubDivision,
  filterStatus,
  filterDateFrom,
  filterDateTo,
  filterTimeMode,
  filterTimeFrom,
  filterTimeTo,
  hideCancelled,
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
  onOpenDetail,
  onViewAll,
  onCreateExpense,
  canViewAll = true
}) => {
  const [showDesktopFilters, setShowDesktopFilters] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);

  const recentRows = useMemo(
    () => sortExpensesNewestFirst(filteredExpenses).slice(0, 5),
    [filteredExpenses]
  );

  const availableSubDivFilterList = useMemo(() => {
    const raw =
      filterDept !== 'ALL'
        ? subDivisions[filterDept] || []
        : Object.values(subDivisions).flat();
    return Array.from(new Set(raw)).sort();
  }, [subDivisions, filterDept]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (activeUnit !== 'ALL') n++;
    if (filterDept !== 'ALL') n++;
    if (filterSubDivision !== 'ALL') n++;
    if (filterStatus !== 'ALL') n++;
    if (filterDateFrom || filterDateTo) n++;
    if (filterTimeMode !== 'ALL' || filterTimeFrom || filterTimeTo) n++;
    return n;
  }, [
    activeUnit,
    filterDept,
    filterSubDivision,
    filterStatus,
    filterDateFrom,
    filterDateTo,
    filterTimeMode,
    filterTimeFrom,
    filterTimeTo
  ]);

  const hasActiveFilter = activeFilterCount > 0 || searchQuery.trim().length > 0;

  // User has no data at all in unitExpenses
  if (totalUnitCount === 0) {
    return (
      <Card title="Pengajuan terbaru" noPadding headerClassName="px-4 py-3.5 sm:px-6 sm:py-4">
        <EmptyState
          title="Buat pengajuan pertama"
          description="Belum ada pengajuan pada unit akses Anda. Mulai buat pengajuan pertama untuk memantau status dan persetujuannya di sini."
          actionLabel="Buat Pengajuan"
          actionVariant="primary"
          onAction={onCreateExpense}
          icon={<Plus className="w-5 h-5" />}
        />
      </Card>
    );
  }

  return (
    <>
      <Card
        title="Pengajuan terbaru"
        subtitle={
          filteredExpenses.length > 0
            ? `Menampilkan ${recentRows.length} dari ${filteredExpenses.length} dokumen`
            : '0 dokumen cocok dengan filter saat ini'
        }
        action={
          canViewAll ? (
            <Button
              variant="ghost"
              size="sm"
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              onClick={onViewAll}
              className="text-info-text"
            >
              Lihat semua
            </Button>
          ) : undefined
        }
        noPadding
        headerClassName="px-4 py-3.5 sm:px-6 sm:py-4"
      >
        {/* Filter & Search bar scoped strictly to Pengajuan terbaru */}
        <div className="px-4 py-3 sm:px-6 border-b border-line space-y-2.5 bg-surface">
          <div className="flex items-center gap-2">
            <Input
              type="text"
              isSearch
              aria-label="Cari pengajuan terbaru"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Cari form, keperluan, atau pemohon..."
              containerClassName="flex-1 sm:max-w-xs"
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

          {showDesktopFilters && (
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line">
              <Select
                aria-label="Filter status pengajuan"
                value={filterStatus}
                onChange={(e) => onChangeStatus(e.target.value)}
                className="h-9 text-xs"
              >
                <option value="ALL">Semua Status</option>
                {ALL_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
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
              {availableSubDivFilterList.length > 0 && (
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
          )}
        </div>

        {/* Empty filtered result: NO table headers */}
        {recentRows.length === 0 ? (
          <EmptyState
            title="Tidak ada pengajuan yang cocok"
            description="Ubah kata kunci pencarian atau reset filter untuk melihat pengajuan terbaru."
            actionLabel={hasActiveFilter ? 'Reset Filter' : undefined}
            onAction={hasActiveFilter ? onResetFilters : undefined}
          />
        ) : (
          <>
            {/* Mobile < 640px: DataCard list */}
            <div className="sm:hidden p-4 space-y-3">
              {recentRows.map((exp) => {
                const totals = calculateExpenseTotals(exp);
                const badgeVariant = STATUS_BADGE_MAP[exp.status] || 'neutral';
                return (
                  <DataCard
                    key={exp.id}
                    onClick={() => onOpenDetail(exp.id)}
                    className="cursor-pointer active:bg-surface-hover transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="space-y-1.5">
                        <div className="font-mono text-xs font-semibold text-ink-muted">
                          {exp.formNumber}
                        </div>
                        <Badge variant={badgeVariant}>{exp.status}</Badge>
                      </div>
                      <div className="text-sm font-semibold text-ink line-clamp-2 leading-snug">
                        {exp.title}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {exp.requester} · {exp.division}
                      </div>
                      <div className="pt-2 border-t border-line flex items-center justify-between gap-2">
                        <span className="text-xs text-ink-muted tabular-nums">
                          {formatDateID(exp.date)}
                        </span>
                        <span className="text-sm font-bold text-ink tabular-nums">
                          {formatIDR(totals.net)}
                        </span>
                      </div>
                    </div>
                  </DataCard>
                );
              })}
            </div>

            {/* Desktop >= 640px: Table */}
            <div className="hidden sm:block">
              <Table minWidthClassName="min-w-[740px]">
                <TableHead>
                  <TableRow className="h-auto hover:bg-surface-muted">
                    <TableHeaderCell className="w-[34%]">No. Form + Keperluan</TableHeaderCell>
                    <TableHeaderCell className="w-[22%]">Pemohon &amp; Divisi</TableHeaderCell>
                    <TableHeaderCell align="right" className="w-[16%]">
                      Total bersih
                    </TableHeaderCell>
                    <TableHeaderCell className="w-[16%]">Status</TableHeaderCell>
                    <TableHeaderCell align="right" className="w-[12%]">
                      Tanggal
                    </TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {recentRows.map((exp) => {
                    const totals = calculateExpenseTotals(exp);
                    const badgeVariant = STATUS_BADGE_MAP[exp.status] || 'neutral';
                    return (
                      <TableRow
                        key={exp.id}
                        interactive
                        onClick={() => onOpenDetail(exp.id)}
                      >
                        <TableCell className="py-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-mono text-xs font-semibold text-ink-muted truncate">
                              {exp.formNumber}
                            </div>
                            <div className="text-sm font-semibold text-ink truncate" title={exp.title}>
                              {exp.title}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-semibold text-ink truncate">
                              {exp.requester}
                            </div>
                            <div className="text-xs text-ink-muted truncate">{exp.division}</div>
                          </div>
                        </TableCell>
                        <TableCell align="right" numeric className="py-3">
                          <span className="text-sm font-bold text-ink tabular-nums">
                            {formatIDR(totals.net)}
                          </span>
                        </TableCell>
                        <TableCell className="py-3">
                          <Badge variant={badgeVariant}>{exp.status}</Badge>
                        </TableCell>
                        <TableCell align="right" className="py-3 text-xs text-ink-muted tabular-nums whitespace-nowrap">
                          {formatDateID(exp.date)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>

      <MobileFilterSheet
        open={showMobileFilterSheet}
        onClose={() => setShowMobileFilterSheet(false)}
        allowedUnits={allowedUnits}
        activeUnit={activeUnit}
        departments={departments}
        availableSubDivFilterList={availableSubDivFilterList}
        filterDept={filterDept}
        filterSubDivision={filterSubDivision}
        filterStatus={filterStatus}
        filterDateFrom={filterDateFrom}
        filterDateTo={filterDateTo}
        filterTimeMode={filterTimeMode}
        filterTimeFrom={filterTimeFrom}
        filterTimeTo={filterTimeTo}
        hideCancelled={hideCancelled}
        statuses={ALL_STATUS_OPTIONS}
        cutoffTime={normalizeFinanceSlaSettings(financeSlaSettings).cutoffTime}
        activeCount={activeFilterCount}
        hasAnyFilter={hasActiveFilter}
        resultCount={filteredExpenses.length}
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
