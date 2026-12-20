import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  MoreVertical,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  Wallet
} from 'lucide-react';
import {
  UNIT_TYPES,
  type Expense,
  type FinanceSlaSettings,
  type NavTabId
} from '../types/expense';
import {
  calculateExpenseTotals,
  formatIDR,
  getEffectiveLpjStatus,
  getLocalTodayDateStr,
  getPartialProgress,
  isMultiBatchUnit,
  normalizeFinanceSlaSettings,
  requiresLpjSubmission
} from '../utils/expenseLogic';
import { AnimatedNumber } from './AnimatedNumber';
import { MobileBottomSheet, SegmentedControl } from './MobilePrimitives';

interface AnalyticsModuleViewProps {
  unitExpenses: Expense[];
  allowedUnits?: string[];
  financeSlaSettings?: FinanceSlaSettings;
  exportedExpenses?: Expense[];
  activeFilterSummary?: string;
  onExportExcel?: (scopedExpenses?: Expense[], scopeSummary?: string) => void;
  onExportPackage?: (scopedExpenses?: Expense[], scopeSummary?: string) => void;
  isExporting?: boolean;
  onFilterDepartment: (dept: string) => void;
  onFilterUnit?: (unit: string) => void;
  onFilterStatus: (status: string) => void;
  onFilterTimeMode: (mode: 'ALL' | 'BEFORE_14' | 'AFTER_14') => void;
  onNavigateTab: (tab: NavTabId) => void;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

const COMPACT_UNIT_NAMES: Record<string, string> = {
  'Pengajuan Dana': 'Pengajuan Dana',
  'Pengajuan Pengadaan Barang': 'Pengadaan Barang',
  'Pembayaran Supplier': 'Pembayaran Supplier',
  'Pengajuan Perjalanan Dinas': 'Perjalanan Dinas',
  'Pengajuan Snack Meeting': 'Snack Meeting'
};

function formatPeriodLabel(ym: string): string {
  if (ym === 'ALL') return 'Semua periode';
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${MONTH_NAMES_ID[idx] || m} ${y}`;
}

export const AnalyticsModuleView: React.FC<AnalyticsModuleViewProps> = ({
  unitExpenses,
  allowedUnits = [...UNIT_TYPES],
  financeSlaSettings,
  onExportExcel,
  onExportPackage,
  isExporting = false,
  onFilterDepartment,
  onFilterUnit,
  onFilterStatus,
  onFilterTimeMode,
  onNavigateTab
}) => {
  const slaCfg = normalizeFinanceSlaSettings(financeSlaSettings);
  const currentMonthPrefix = getLocalTodayDateStr().slice(0, 7);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([currentMonthPrefix]);
    unitExpenses.forEach((e) => {
      if (e.date && /^\d{4}-\d{2}/.test(e.date)) {
        set.add(e.date.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [unitExpenses, currentMonthPrefix]);

  const [selectedPeriod, setSelectedPeriod] = useState<string>(currentMonthPrefix);
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL');
  const [chartMetric, setChartMetric] = useState<'nominal' | 'count'>('nominal');
  const [exportOpen, setExportOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen && !mobileMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (mobileMenuOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [exportOpen, mobileMenuOpen]);

  const scopedExpenses = useMemo(() => {
    return unitExpenses.filter((e) => {
      if (selectedPeriod !== 'ALL' && !(e.date || '').startsWith(selectedPeriod)) return false;
      if (selectedUnit !== 'ALL' && e.type !== selectedUnit) return false;
      return true;
    });
  }, [unitExpenses, selectedPeriod, selectedUnit]);

  const scopeSummary = useMemo(() => {
    return `Periode: ${formatPeriodLabel(selectedPeriod)} | Unit: ${selectedUnit === 'ALL' ? 'Semua unit' : selectedUnit}`;
  }, [selectedPeriod, selectedUnit]);

  const metrics = useMemo(() => {
    const activeExps = scopedExpenses.filter((e) => e.status !== 'Dibatalkan' && e.status !== 'Ditolak');
    const totalActive = activeExps.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);
    const totalActiveQty = activeExps.reduce(
      (s, e) => s + (e.items || []).reduce((qs, it) => qs + (Number(it.qty) || 0), 0),
      0
    );

    const pendingExps = activeExps.filter((e) => e.status === 'Menunggu Approval');
    const pendingTotal = pendingExps.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);

    let readySisa = 0;
    let readyCount = 0;
    activeExps.forEach((e) => {
      if (e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial') {
        readyCount++;
        readySisa += isMultiBatchUnit(e.type) ? getPartialProgress(e).remainingNet : calculateExpenseTotals(e).net;
      }
    });

    let disbursedTotal = 0;
    let disbursedCount = 0;
    activeExps.forEach((e) => {
      if (e.status === 'Dicairkan') {
        disbursedCount++;
        disbursedTotal += isMultiBatchUnit(e.type) ? getPartialProgress(e).actualLogged : calculateExpenseTotals(e).net;
      } else if (e.status === 'Dicairkan Parsial') {
        disbursedTotal += getPartialProgress(e).actualLogged;
      }
    });

    const avgNominalPerExp = activeExps.length > 0 ? Math.round(totalActive / activeExps.length) : 0;
    const avgQtyPerExp =
      activeExps.length > 0 ? (totalActiveQty / activeExps.length).toFixed(1).replace('.', ',') : '0';

    const cutoff = slaCfg.cutoffTime || '14:00';
    const beforeCutoffCount = activeExps.filter((e) => (e.time || '09:00').slice(0, 5) <= cutoff).length;
    const afterCutoffCount = activeExps.filter((e) => (e.time || '09:00').slice(0, 5) > cutoff).length;
    const lpjPendingCount = activeExps.filter(
      (e) =>
        requiresLpjSubmission(e) &&
        (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
        getEffectiveLpjStatus(e) !== 'Disetujui Accounting'
    ).length;

    const deptMap: Record<string, { dept: string; nominal: number; count: number }> = {};
    const unitMap: Record<string, { unit: string; nominal: number; count: number }> = {};
    activeExps.forEach((e) => {
      const deptKey = e.division || 'Lainnya';
      const unitKey = e.type || 'Lainnya';
      const net = calculateExpenseTotals(e).net;
      if (!deptMap[deptKey]) deptMap[deptKey] = { dept: deptKey, nominal: 0, count: 0 };
      deptMap[deptKey].nominal += net;
      deptMap[deptKey].count += 1;

      if (!unitMap[unitKey]) unitMap[unitKey] = { unit: unitKey, nominal: 0, count: 0 };
      unitMap[unitKey].nominal += net;
      unitMap[unitKey].count += 1;
    });

    const deptBreakdown = Object.values(deptMap).sort((a, b) =>
      chartMetric === 'nominal' ? b.nominal - a.nominal : b.count - a.count
    );
    const unitBreakdown = Object.values(unitMap).sort((a, b) =>
      chartMetric === 'nominal' ? b.nominal - a.nominal : b.count - a.count
    );

    const statusBuckets = [
      { key: 'Menunggu Approval', label: 'Menunggu approval', color: '#EAB308', count: pendingExps.length, nominal: pendingTotal, icon: 'pending' as const },
      { key: 'Siap Dicairkan', label: 'Siap dicairkan', color: '#2563EB', count: readyCount, nominal: readySisa, icon: 'ready' as const },
      { key: 'Dicairkan', label: 'Sudah dicairkan', color: '#16A34A', count: disbursedCount, nominal: disbursedTotal, icon: 'done' as const }
    ];
    const totalPipelineCount = statusBuckets.reduce((s, b) => s + b.count, 0);

    return {
      activeExps,
      totalActive,
      totalActiveQty,
      avgNominalPerExp,
      avgQtyPerExp,
      beforeCutoffCount,
      afterCutoffCount,
      lpjPendingCount,
      cutoff,
      deptBreakdown,
      unitBreakdown,
      statusBuckets,
      totalPipelineCount
    };
  }, [scopedExpenses, slaCfg.cutoffTime, chartMetric]);

  const maxDeptVal = Math.max(
    1,
    ...metrics.deptBreakdown.map((d) => (chartMetric === 'nominal' ? d.nominal : d.count))
  );
  const maxUnitVal = Math.max(
    1,
    ...metrics.unitBreakdown.map((u) => (chartMetric === 'nominal' ? u.nominal : u.count))
  );

  const periodShort =
    selectedPeriod === 'ALL'
      ? 'Semua periode'
      : (() => {
          const [y, m] = selectedPeriod.split('-');
          const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
          return `${shortMonths[parseInt(m, 10) - 1] || m} ${y}`;
        })();

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;
  let mobileCumulativeOffset = 0;

  const activeMobileFilterCount =
    (selectedPeriod !== currentMonthPrefix ? 1 : 0) + (selectedUnit !== 'ALL' ? 1 : 0);

  const renderStatusIcon = (kind: 'pending' | 'ready' | 'done') => {
    if (kind === 'pending') return <Clock className="w-4 h-4 text-warning-text shrink-0" aria-hidden="true" />;
    if (kind === 'ready') return <Wallet className="w-4 h-4 text-info-text shrink-0" aria-hidden="true" />;
    return <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" aria-hidden="true" />;
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Page Header & Unified Toolbar */}
      <div className="space-y-3 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Analitik &amp; Laporan
          </h1>

          {/* Mobile (<640px) Export action inside ⋮ menu */}
          {(onExportExcel || onExportPackage) && (
            <div ref={mobileMenuRef} className="relative sm:hidden">
              <button
                type="button"
                aria-label="Menu lainnya Analitik"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink cursor-pointer"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              {mobileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-64 rounded-[var(--radius-modal)] bg-surface border border-line shadow-lg p-2 z-30 space-y-1">
                  <div className="px-3 py-2 border-b border-line">
                    <div className="text-xs font-bold text-ink">
                      {scopedExpenses.length} dokumen sesuai filter
                    </div>
                    <div className="text-xs text-ink-muted truncate mt-0.5">
                      {formatPeriodLabel(selectedPeriod)} · {selectedUnit === 'ALL' ? 'Semua unit' : selectedUnit}
                    </div>
                  </div>
                  {onExportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onExportExcel(scopedExpenses, scopeSummary);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[var(--radius-control)] text-left text-sm font-semibold text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-success-text shrink-0" />
                      <span>Export Excel (.xlsx)</span>
                    </button>
                  )}
                  {onExportPackage && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onExportPackage(scopedExpenses, scopeSummary);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-[var(--radius-control)] text-left text-sm font-semibold text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                    >
                      <Archive className="w-4 h-4 text-info-text shrink-0" />
                      <span>Export Paket ZIP</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mobile (<640px) compact Filter + Segmented row */}
        <div className="sm:hidden space-y-2.5">
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-sm font-semibold text-ink flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-ink-muted shrink-0" />
              <span className="truncate">
                Filter{activeMobileFilterCount > 0 ? ` · ${activeMobileFilterCount}` : ''}
              </span>
            </span>
            <span className="text-xs font-medium text-ink-muted truncate">
              {periodShort} · {selectedUnit === 'ALL' ? 'Semua unit' : (COMPACT_UNIT_NAMES[selectedUnit] || selectedUnit)}
            </span>
          </button>

          <SegmentedControl
            ariaLabel="Metrik grafik analitik"
            value={chartMetric}
            onChange={setChartMetric}
            className="w-full"
            options={[
              { id: 'nominal', label: 'Nominal' },
              { id: 'count', label: 'Jumlah form' }
            ]}
          />
        </div>

        {/* Tablet & Desktop (>=640px) inline toolbar */}
        <div className="hidden sm:flex flex-wrap items-center gap-2.5">
          {/* Periode Dropdown */}
          <div className="inline-flex items-center h-9 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-medium text-ink-muted">
            <span className="mr-1">Periode:</span>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              aria-label="Filter periode analitik"
              className="bg-transparent font-semibold text-ink outline-none cursor-pointer pr-1"
            >
              {availablePeriods.map((ym) => (
                <option key={ym} value={ym}>
                  {formatPeriodLabel(ym)}
                </option>
              ))}
              <option value="ALL">Semua periode</option>
            </select>
          </div>

          {/* Unit Dropdown */}
          <div className="inline-flex items-center h-9 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-medium text-ink-muted">
            <span className="mr-1">Unit:</span>
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              aria-label="Filter unit analitik"
              className="bg-transparent font-semibold text-ink outline-none cursor-pointer pr-1"
            >
              <option value="ALL">Semua unit</option>
              {allowedUnits.map((u) => (
                <option key={u} value={u}>
                  {COMPACT_UNIT_NAMES[u] || u}
                </option>
              ))}
            </select>
          </div>

          {/* Metric Segmented Control */}
          <div className="inline-flex items-center h-9 p-1 rounded-[var(--radius-control)] border border-line bg-surface-hover text-xs">
            <button
              type="button"
              onClick={() => setChartMetric('nominal')}
              className={`px-3 py-1 rounded-[calc(var(--radius-control)-2px)] font-semibold transition-colors cursor-pointer ${
                chartMetric === 'nominal'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Nominal
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('count')}
              className={`px-3 py-1 rounded-[calc(var(--radius-control)-2px)] font-semibold transition-colors cursor-pointer ${
                chartMetric === 'count'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Jumlah form
            </button>
          </div>

          {/* Export Dropdown */}
          {(onExportExcel || onExportPackage) && (
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((o) => !o)}
                disabled={isExporting}
                className="h-9 px-3.5 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
              >
                <span>{isExporting ? 'Menyiapkan file…' : 'Ekspor'}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-ink-muted transition-transform ${exportOpen ? 'rotate-180' : ''}`} />
              </button>

              {exportOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-[var(--radius-modal)] bg-surface border border-line shadow-lg p-2 z-30 space-y-1">
                  <div className="px-3 py-2 border-b border-line">
                    <div className="text-xs font-bold text-ink">
                      {scopedExpenses.length} dokumen sesuai filter
                    </div>
                    <div className="text-xs text-ink-muted truncate mt-0.5">
                      {formatPeriodLabel(selectedPeriod)} · {selectedUnit === 'ALL' ? 'Semua unit' : selectedUnit}
                    </div>
                  </div>
                  {onExportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExportExcel(scopedExpenses, scopeSummary);
                      }}
                      className="w-full px-3 py-2 rounded-[var(--radius-control)] text-left text-xs font-semibold text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-success-text shrink-0" />
                      <span>Export Excel (.xlsx)</span>
                    </button>
                  )}
                  {onExportPackage && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => {
                        setExportOpen(false);
                        onExportPackage(scopedExpenses, scopeSummary);
                      }}
                      className="w-full px-3 py-2 rounded-[var(--radius-control)] text-left text-xs font-semibold text-ink hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                    >
                      <Archive className="w-4 h-4 text-info-text shrink-0" />
                      <span>Export Paket ZIP (+Lampiran)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4 Equal KPI Summary Cards (2x2 on mobile) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-surface p-3.5 sm:p-5 rounded-[var(--radius-card)] border border-line flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-ink-muted leading-snug">
              Total · {periodShort}
            </span>
            <span className="w-7 h-7 rounded-[var(--radius-control)] bg-info-bg text-info-text flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-2xl font-bold text-ink tracking-tight tabular-nums leading-tight break-words">
            <AnimatedNumber value={metrics.totalActive} />
          </div>
          <p className="text-[11px] sm:text-xs text-ink-muted tabular-nums leading-snug">
            {metrics.activeExps.length} dok · {metrics.totalActiveQty.toLocaleString('id-ID')} item
          </p>
        </div>

        <div className="bg-surface p-3.5 sm:p-5 rounded-[var(--radius-card)] border border-line flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-ink-muted leading-snug">
              Rata-rata nilai
            </span>
            <span className="w-7 h-7 rounded-[var(--radius-control)] bg-surface-hover text-ink-muted flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-2xl font-bold text-ink tracking-tight tabular-nums leading-tight break-words">
            <AnimatedNumber value={metrics.avgNominalPerExp} />
          </div>
          <p className="text-[11px] sm:text-xs text-ink-muted tabular-nums leading-snug">
            {metrics.avgQtyPerExp} item/form · {metrics.activeExps.length} aktif
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onFilterTimeMode('AFTER_14');
            onNavigateTab('all');
          }}
          className="text-left bg-surface p-3.5 sm:p-5 rounded-[var(--radius-card)] border border-line hover:border-warning-border transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0"
        >
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-ink-muted leading-snug">Lewat cut-off</span>
            <span className="w-7 h-7 rounded-[var(--radius-control)] bg-warning-bg text-warning-text flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5 rotate-45" />
            </span>
          </div>
          <div className="text-base sm:text-2xl font-bold text-ink tracking-tight tabular-nums leading-tight">
            {metrics.afterCutoffCount} form
          </div>
          <p className="text-[11px] sm:text-xs text-ink-muted tabular-nums leading-snug">
            {metrics.beforeCutoffCount} sebelum {metrics.cutoff}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('lpj-monitor')}
          className="text-left bg-surface p-3.5 sm:p-5 rounded-[var(--radius-card)] border border-line hover:border-warning-border transition-colors cursor-pointer flex flex-col justify-between gap-2 min-w-0"
        >
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <span className="text-xs font-medium text-ink-muted leading-snug">Gantung LPJ</span>
            <span className="w-7 h-7 rounded-[var(--radius-control)] bg-warning-bg text-warning-text flex items-center justify-center shrink-0">
              <AlertCircle className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-base sm:text-2xl font-bold text-ink tracking-tight tabular-nums leading-tight">
            {metrics.lpjPendingCount} form
          </div>
          <p className="text-[11px] sm:text-xs text-ink-muted leading-snug">LPJ belum selesai</p>
        </button>
      </div>

      {/* 2 Side-by-Side (stacked on mobile) Bar Chart Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        <div className="xl:col-span-6 bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Realisasi per departemen
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Klik bar untuk membuka daftar pengajuan departemen tersebut.
            </p>
          </div>

          {metrics.deptBreakdown.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              Belum ada data pengajuan pada periode &amp; unit terpilih.
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {metrics.deptBreakdown.map((item) => {
                const val = chartMetric === 'nominal' ? item.nominal : item.count;
                const pct = Math.max(3, Math.round((val / maxDeptVal) * 100));
                return (
                  <button
                    key={item.dept}
                    type="button"
                    onClick={() => onFilterDepartment(item.dept)}
                    className="w-full min-h-[44px] text-left group cursor-pointer space-y-1.5 py-0.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2 text-xs">
                      <span className="font-semibold text-ink group-hover:text-info-text transition-colors inline-flex items-center justify-between sm:justify-start gap-1 min-w-0">
                        <span className="truncate">{item.dept}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                      <span className="tabular-nums shrink-0 flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-ink whitespace-nowrap">
                          {chartMetric === 'nominal' ? formatIDR(item.nominal) : `${item.count} form`}
                        </span>
                        <span className="text-xs text-ink-muted whitespace-nowrap">
                          · {chartMetric === 'nominal' ? `${item.count} dok` : formatIDR(item.nominal)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 sm:h-2 w-full rounded-full bg-surface-hover overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                        style={{ width: `${pct}%`, transformOrigin: 'left' }}
                        className="h-full rounded-full bg-info group-hover:opacity-90 transition-opacity"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-6 bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Realisasi per unit
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Klik bar untuk membuka daftar pengajuan unit tersebut.
            </p>
          </div>

          {metrics.unitBreakdown.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              Belum ada data pengajuan pada periode &amp; unit terpilih.
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {metrics.unitBreakdown.map((item) => {
                const val = chartMetric === 'nominal' ? item.nominal : item.count;
                const pct = Math.max(3, Math.round((val / maxUnitVal) * 100));
                return (
                  <button
                    key={item.unit}
                    type="button"
                    onClick={() => {
                      if (onFilterUnit) onFilterUnit(item.unit);
                      else onNavigateTab('all');
                    }}
                    className="w-full min-h-[44px] text-left group cursor-pointer space-y-1.5 py-0.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2 text-xs">
                      <span className="font-semibold text-ink group-hover:text-info-text transition-colors inline-flex items-center justify-between sm:justify-start gap-1 min-w-0">
                        <span className="truncate">{COMPACT_UNIT_NAMES[item.unit] || item.unit}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </span>
                      <span className="tabular-nums shrink-0 flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-ink whitespace-nowrap">
                          {chartMetric === 'nominal' ? formatIDR(item.nominal) : `${item.count} form`}
                        </span>
                        <span className="text-xs text-ink-muted whitespace-nowrap">
                          · {chartMetric === 'nominal' ? `${item.count} dok` : formatIDR(item.nominal)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 sm:h-2 w-full rounded-full bg-surface-hover overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                        style={{ width: `${pct}%`, transformOrigin: 'left' }}
                        className="h-full rounded-full bg-info group-hover:opacity-90 transition-opacity"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Full-width Status Distribution Card */}
      <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-ink">Distribusi status</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Ketuk status untuk menyaring transaksi.
          </p>
        </div>

        {/* Mobile (<640px) compact donut + status list (replaces table) */}
        <div className="sm:hidden space-y-4">
          <div className="flex justify-center">
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <svg
                viewBox="0 0 140 140"
                className="w-24 h-24 -rotate-90"
                role="img"
                aria-label={`Distribusi ${metrics.totalPipelineCount} dokumen berdasarkan status`}
              >
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="18"
                  className="text-surface-hover"
                />
                {metrics.totalPipelineCount > 0 &&
                  metrics.statusBuckets.map((bucket) => {
                    const fraction = bucket.count / metrics.totalPipelineCount;
                    const dashLength = fraction * circumference;
                    const offset = mobileCumulativeOffset;
                    mobileCumulativeOffset += dashLength;
                    if (bucket.count === 0) return null;
                    return (
                      <circle
                        key={bucket.key}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke={bucket.color}
                        strokeWidth="18"
                        strokeDasharray={`${dashLength} ${circumference}`}
                        strokeDashoffset={-offset}
                        onClick={() => onFilterStatus(bucket.key)}
                      />
                    );
                  })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-lg font-bold text-ink tabular-nums leading-none">
                  {metrics.totalPipelineCount}
                </span>
                <span className="text-[11px] font-medium text-ink-muted mt-0.5">dok</span>
              </div>
            </div>
          </div>

          <div className="divide-y divide-line border border-line rounded-[var(--radius-control)] overflow-hidden">
            {metrics.statusBuckets.map((bucket) => {
              const pct =
                metrics.totalPipelineCount > 0
                  ? Math.round((bucket.count / metrics.totalPipelineCount) * 100)
                  : 0;
              return (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() => onFilterStatus(bucket.key)}
                  className="w-full min-h-[56px] px-3.5 py-3 bg-surface hover:bg-surface-hover text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {renderStatusIcon(bucket.icon)}
                      <span className="text-sm font-semibold text-ink truncate">
                        {bucket.label}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums flex flex-wrap items-center gap-1.5 pl-6">
                      <span>{bucket.count} dok</span>
                      <span>·</span>
                      <span>{pct}%</span>
                      <span>·</span>
                      <span className="font-bold text-ink whitespace-nowrap">
                        {formatIDR(bucket.nominal)}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Tablet & Desktop (>=640px) donut + status table */}
        <div className="hidden sm:flex flex-col md:flex-row items-center gap-6">
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 140 140" className="w-32 h-32 -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                className="text-surface-hover"
              />
              {metrics.totalPipelineCount > 0 &&
                metrics.statusBuckets.map((bucket) => {
                  const fraction = bucket.count / metrics.totalPipelineCount;
                  const dashLength = fraction * circumference;
                  const offset = cumulativeOffset;
                  cumulativeOffset += dashLength;
                  if (bucket.count === 0) return null;
                  const active = hoveredStatus === bucket.key;
                  return (
                    <circle
                      key={bucket.key}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={bucket.color}
                      strokeWidth={active ? '19' : '16'}
                      strokeDasharray={`${dashLength} ${circumference}`}
                      strokeDashoffset={-offset}
                      className="cursor-pointer transition-all duration-150"
                      onMouseEnter={() => setHoveredStatus(bucket.key)}
                      onMouseLeave={() => setHoveredStatus(null)}
                      onClick={() => onFilterStatus(bucket.key)}
                    />
                  );
                })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-xl font-bold text-ink tabular-nums">
                {metrics.totalPipelineCount}
              </span>
              <span className="text-xs font-medium text-ink-muted">dokumen</span>
            </div>
          </div>

          <div className="flex-1 w-full overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-ink-muted">
                  <th className="py-2 pr-4 text-left font-medium">Status</th>
                  <th className="py-2 px-4 text-right font-medium">Dokumen</th>
                  <th className="py-2 px-4 text-right font-medium">Nominal</th>
                  <th className="py-2 pl-4 text-right font-medium">Porsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {metrics.statusBuckets.map((bucket) => {
                  const pct =
                    metrics.totalPipelineCount > 0
                      ? Math.round((bucket.count / metrics.totalPipelineCount) * 100)
                      : 0;
                  return (
                    <tr
                      key={bucket.key}
                      onMouseEnter={() => setHoveredStatus(bucket.key)}
                      onMouseLeave={() => setHoveredStatus(null)}
                      onClick={() => onFilterStatus(bucket.key)}
                      className="hover:bg-surface-hover transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pr-4 font-medium text-ink">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: bucket.color }}
                          />
                          <span>{bucket.label}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-ink tabular-nums">
                        {bucket.count} dok
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-ink tabular-nums">
                        {formatIDR(bucket.nominal)}
                      </td>
                      <td className="py-2.5 pl-4 text-right text-ink-muted tabular-nums">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Mobile (<640px) Combined Periode + Unit Filter Bottom Sheet */}
      <MobileBottomSheet
        open={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        title="Filter Analitik"
        subtitle={`${scopedExpenses.length} dokumen cocok`}
        footer={
          <>
            <button
              type="button"
              disabled={activeMobileFilterCount === 0}
              onClick={() => {
                setSelectedPeriod(currentMonthPrefix);
                setSelectedUnit('ALL');
              }}
              className="min-h-[44px] px-4 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-danger-bg disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="min-h-[44px] flex-1 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer tabular-nums"
            >
              Terapkan ({scopedExpenses.length})
            </button>
          </>
        }
      >
        <div>
          <label
            htmlFor="mobile-analytics-period"
            className="block text-xs font-semibold text-ink-muted mb-1.5"
          >
            Periode
          </label>
          <select
            id="mobile-analytics-period"
            aria-label="Filter Periode Analitik Mobile"
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20"
          >
            {availablePeriods.map((ym) => (
              <option key={ym} value={ym}>
                {formatPeriodLabel(ym)}
              </option>
            ))}
            <option value="ALL">Semua periode</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="mobile-analytics-unit"
            className="block text-xs font-semibold text-ink-muted mb-1.5"
          >
            Unit pengajuan
          </label>
          <select
            id="mobile-analytics-unit"
            aria-label="Filter Unit Analitik Mobile"
            value={selectedUnit}
            onChange={(e) => setSelectedUnit(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20"
          >
            <option value="ALL">Semua unit</option>
            {allowedUnits.map((u) => (
              <option key={u} value={u}>
                {COMPACT_UNIT_NAMES[u] || u}
              </option>
            ))}
          </select>
        </div>
      </MobileBottomSheet>
    </div>
  );
};
