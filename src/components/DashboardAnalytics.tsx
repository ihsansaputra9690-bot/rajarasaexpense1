import React, { useMemo } from 'react';
import { Banknote, CheckCircle2, Clock, FileText } from 'lucide-react';
import type { Expense } from '../types/expense';
import {
  calculateExpenseTotals,
  formatIDR,
  getPartialProgress,
  isMultiBatchUnit
} from '../utils/expenseLogic';
import {
  computeActiveBreakdownSegments,
  computeReadyToDisburseAmount,
  type DashboardActiveSegment,
  type DashboardKpiKey
} from '../utils/dashboardLogic';
import { Badge } from './ui';

interface DashboardAnalyticsProps {
  unitExpenses: Expense[];
  pendingForMeCount?: number;
  showPendingForMe?: boolean;
  primaryKpiKey?: DashboardKpiKey;
  scopeLabel?: string;
  onFilterStatus?: (status: string) => void;
}

const SEGMENT_COLOR_CLASS: Record<DashboardActiveSegment['key'], string> = {
  pending: 'bg-amber-500',
  ready: 'bg-info',
  disbursed: 'bg-success',
  other: 'bg-ink-muted/50'
};

const PRIMARY_BORDER_CLASS: Record<DashboardKpiKey, string> = {
  active: 'border-line-strong',
  pending: 'border-warning-border',
  ready: 'border-info-border',
  disbursed: 'border-success-border'
};

const CARD_META: Record<
  DashboardKpiKey,
  {
    label: string;
    filterStatus: string;
    dotClass: string;
    hoverBorderClass: string;
    icon: React.ReactNode;
  }
> = {
  active: {
    label: 'Pengajuan aktif',
    filterStatus: 'ALL',
    dotClass: 'bg-ink-muted/60',
    hoverBorderClass: 'hover:border-line-strong',
    icon: <FileText className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
  },
  pending: {
    label: 'Menunggu approval',
    filterStatus: 'Menunggu Approval',
    dotClass: 'bg-amber-500',
    hoverBorderClass: 'hover:border-warning-border',
    icon: <Clock className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
  },
  ready: {
    label: 'Siap dicairkan',
    filterStatus: 'Siap Dicairkan',
    dotClass: 'bg-info',
    hoverBorderClass: 'hover:border-info-border',
    icon: <Banknote className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
  },
  disbursed: {
    label: 'Sudah dicairkan',
    filterStatus: 'Dicairkan',
    dotClass: 'bg-success',
    hoverBorderClass: 'hover:border-success-border',
    icon: <CheckCircle2 className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
  }
};

export const DashboardAnalytics: React.FC<DashboardAnalyticsProps> = ({
  unitExpenses,
  pendingForMeCount = 0,
  showPendingForMe = false,
  primaryKpiKey = 'active',
  scopeLabel = 'Semua unit · Semua divisi',
  onFilterStatus
}) => {
  const metrics = useMemo(() => {
    const activeExps = unitExpenses.filter((e) => e.status !== 'Dibatalkan' && e.status !== 'Ditolak');
    const totalActive = activeExps.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);
    const pendingExps = activeExps.filter((e) => e.status === 'Menunggu Approval');
    const pendingTotal = pendingExps.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);

    const readyExps = activeExps.filter(
      (e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial'
    );
    const readyCount = readyExps.length;
    const readySisa = computeReadyToDisburseAmount(readyExps);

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

    const segments = computeActiveBreakdownSegments({
      totalActive,
      pendingTotal,
      readySisa,
      disbursedTotal
    });

    return {
      activeCount: activeExps.length,
      totalActive,
      pendingCount: pendingExps.length,
      pendingTotal,
      readySisa,
      readyCount,
      disbursedTotal,
      disbursedCount,
      segments
    };
  }, [unitExpenses]);

  const cardOrder: DashboardKpiKey[] = ['active', 'pending', 'ready', 'disbursed'];

  const renderCardBody = (key: DashboardKpiKey, isPrimary: boolean) => {
    const value =
      key === 'active'
        ? metrics.totalActive
        : key === 'pending'
          ? metrics.pendingTotal
          : key === 'ready'
            ? metrics.readySisa
            : metrics.disbursedTotal;

    const valueClass = isPrimary
      ? 'text-xl sm:text-2xl font-extrabold text-ink tracking-tight tabular-nums leading-tight break-words sm:truncate'
      : 'text-base sm:text-lg font-bold text-ink tracking-tight tabular-nums leading-tight break-words sm:truncate';

    if (key === 'pending') {
      return (
        <>
          <div className={valueClass}>{formatIDR(value)}</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs text-ink-muted tabular-nums leading-snug">
              {metrics.pendingCount} dokumen · semua layer
            </span>
            {showPendingForMe && (
              pendingForMeCount > 0 ? (
                <Badge variant="action-count">{pendingForMeCount} menunggu Anda</Badge>
              ) : (
                <span className="text-xs text-ink-muted tabular-nums">0 menunggu Anda</span>
              )
            )}
          </div>
        </>
      );
    }

    if (key === 'active') {
      const visibleSegments = metrics.segments.filter((seg) => seg.amount > 0);
      return (
        <>
          <div className={valueClass}>{formatIDR(value)}</div>
          <span className="text-xs text-ink-muted tabular-nums leading-snug sm:truncate">
            {metrics.activeCount} dokumen
          </span>
          {metrics.totalActive > 0 && visibleSegments.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-line/70 space-y-1.5 w-full">
              <div
                role="img"
                aria-label={visibleSegments.map((s) => `${s.label} ${s.percent}%`).join(', ')}
                className="h-1.5 w-full rounded-full overflow-hidden flex bg-line/60"
              >
                {visibleSegments.map(
                  (seg) =>
                    seg.widthPercent > 0 && (
                      <div
                        key={seg.key}
                        title={`${seg.label}: ${formatIDR(seg.amount)} (${seg.percent}%)`}
                        style={{ width: `${seg.widthPercent}%` }}
                        className={`h-full ${SEGMENT_COLOR_CLASS[seg.key]}`}
                      />
                    )
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {visibleSegments.map((seg) => (
                  <span
                    key={seg.key}
                    title={`${seg.label}: ${formatIDR(seg.amount)}`}
                    className="inline-flex items-center gap-1 text-[11px] leading-tight text-ink-muted tabular-nums"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${SEGMENT_COLOR_CLASS[seg.key]}`}
                    />
                    <span>{seg.label}</span>
                    <span className="font-semibold text-ink">{seg.percent}%</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      );
    }

    const docCount = key === 'ready' ? metrics.readyCount : metrics.disbursedCount;
    return (
      <>
        <div className={valueClass}>{formatIDR(value)}</div>
        <span className="text-xs text-ink-muted tabular-nums leading-snug sm:truncate">
          {docCount} dokumen
        </span>
      </>
    );
  };

  return (
    <section aria-label="Ringkasan KPI" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-semibold text-ink-muted">
          Ringkasan · <span className="text-ink">{scopeLabel}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))]">
        {cardOrder.map((key) => {
          const meta = CARD_META[key];
          const isPrimary = key === primaryKpiKey;
          const isWideOnMobile = isPrimary || (key === 'active' && metrics.totalActive > 0);

          const layoutClass = isPrimary
            ? 'col-span-2 sm:col-span-2 xl:col-span-1 order-first'
            : isWideOnMobile
              ? 'col-span-2 sm:col-span-1'
              : 'col-span-1';

          const surfaceClass = isPrimary
            ? `bg-surface border ${PRIMARY_BORDER_CLASS[key]}`
            : `bg-surface-muted border border-line ${meta.hoverBorderClass}`;

          return (
            <button
              key={key}
              type="button"
              onClick={() => onFilterStatus?.(meta.filterStatus)}
              className={`${layoutClass} ${surfaceClass} p-3 sm:p-4 rounded-[var(--radius-card)] transition-colors cursor-pointer flex flex-col items-start justify-start text-left gap-1 min-w-0`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                  />
                  <span
                    className={`text-xs leading-snug truncate ${
                      isPrimary ? 'font-semibold text-ink' : 'font-medium text-ink-muted'
                    }`}
                  >
                    {meta.label}
                  </span>
                </span>
                {meta.icon}
              </div>
              {renderCardBody(key, isPrimary)}
            </button>
          );
        })}
      </div>
    </section>
  );
};
