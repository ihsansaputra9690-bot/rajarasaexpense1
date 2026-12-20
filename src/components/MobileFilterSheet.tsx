import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, X } from 'lucide-react';

interface MobileFilterSheetProps {
  open: boolean;
  onClose: () => void;
  allowedUnits: string[];
  activeUnit: string;
  departments: string[];
  filterDept: string;
  availableSubDivFilterList: string[];
  filterSubDivision: string;
  statuses: string[];
  filterStatus: string;
  filterDateFrom: string;
  filterDateTo: string;
  filterTimeMode: 'ALL' | 'BEFORE_14' | 'AFTER_14';
  filterTimeFrom: string;
  filterTimeTo: string;
  cutoffTime: string;
  hideCancelled: boolean;
  activeCount: number;
  hasAnyFilter: boolean;
  resultCount: number;
  onChangeUnit: (u: string) => void;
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
}

export const MobileFilterSheet: React.FC<MobileFilterSheetProps> = ({
  open,
  onClose,
  allowedUnits,
  activeUnit,
  departments,
  filterDept,
  availableSubDivFilterList,
  filterSubDivision,
  statuses,
  filterStatus,
  filterDateFrom,
  filterDateTo,
  filterTimeMode,
  filterTimeFrom,
  filterTimeTo,
  cutoffTime,
  hideCancelled,
  activeCount,
  hasAnyFilter,
  resultCount,
  onChangeUnit,
  onChangeDept,
  onChangeSubDivision,
  onChangeStatus,
  onChangeDateFrom,
  onChangeDateTo,
  onChangeTimeMode,
  onChangeTimeFrom,
  onChangeTimeTo,
  onChangeHideCancelled,
  onResetFilters
}) => {
  const fieldClass =
    'w-full min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base text-ink outline-none focus:border-info focus:ring-2 focus:ring-info/20 transition-colors min-w-0';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filter Pengajuan"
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
                <h3 className="text-base font-bold text-ink leading-tight">Filter Pengajuan</h3>
                <p className="text-xs text-ink-muted tabular-nums mt-0.5">
                  {activeCount > 0 ? `${activeCount} filter aktif · ` : ''}
                  {resultCount} dokumen cocok
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Filter Pengajuan"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-4 space-y-4">
              <div>
                <label
                  htmlFor="mobile-filter-unit"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  Unit
                </label>
                <select
                  id="mobile-filter-unit"
                  aria-label="Filter Unit"
                  value={activeUnit}
                  onChange={(e) => onChangeUnit(e.target.value)}
                  className={fieldClass}
                >
                  <option value="ALL">Semua Unit ({allowedUnits.length})</option>
                  {allowedUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mobile-filter-dept"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  Departemen
                </label>
                <select
                  id="mobile-filter-dept"
                  aria-label="Filter Departemen"
                  value={filterDept}
                  onChange={(e) => {
                    onChangeDept(e.target.value);
                    onChangeSubDivision?.('ALL');
                  }}
                  className={fieldClass}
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
                  <label
                    htmlFor="mobile-filter-subdiv"
                    className="block text-xs font-semibold text-ink-muted mb-1.5"
                  >
                    Sub-Divisi
                  </label>
                  <select
                    id="mobile-filter-subdiv"
                    aria-label="Filter Sub-Divisi"
                    value={filterSubDivision}
                    onChange={(e) => onChangeSubDivision(e.target.value)}
                    className={fieldClass}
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
                <label
                  htmlFor="mobile-filter-status"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  Status
                </label>
                <select
                  id="mobile-filter-status"
                  aria-label="Filter Status"
                  value={filterStatus}
                  onChange={(e) => onChangeStatus(e.target.value)}
                  className={fieldClass}
                >
                  <option value="ALL">Semua Status</option>
                  {statuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-1 border-t border-line">
                <p className="text-xs font-semibold text-ink-muted mb-2">Tanggal Pengajuan</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label
                      htmlFor="mobile-filter-date-from"
                      className="block text-xs text-ink-muted mb-1"
                    >
                      Dari
                    </label>
                    <input
                      id="mobile-filter-date-from"
                      type="date"
                      aria-label="Tanggal Dari"
                      value={filterDateFrom}
                      onChange={(e) => onChangeDateFrom(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="mobile-filter-date-to"
                      className="block text-xs text-ink-muted mb-1"
                    >
                      Sampai
                    </label>
                    <input
                      id="mobile-filter-date-to"
                      type="date"
                      aria-label="Tanggal Sampai"
                      value={filterDateTo}
                      onChange={(e) => onChangeDateTo(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1 border-t border-line space-y-2.5">
                <p className="text-xs font-semibold text-ink-muted">
                  Jam Cut-Off ({cutoffTime} WIB)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTimeMode(filterTimeMode === 'BEFORE_14' ? 'ALL' : 'BEFORE_14')
                    }
                    className={`min-h-[44px] px-3 rounded-[var(--radius-control)] border text-sm font-semibold transition-colors cursor-pointer tabular-nums ${
                      filterTimeMode === 'BEFORE_14'
                        ? 'bg-info border-info text-white'
                        : 'bg-surface border-line text-ink hover:bg-surface-hover'
                    }`}
                  >
                    ≤ {cutoffTime}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTimeMode(filterTimeMode === 'AFTER_14' ? 'ALL' : 'AFTER_14')
                    }
                    className={`min-h-[44px] px-3 rounded-[var(--radius-control)] border text-sm font-semibold transition-colors cursor-pointer tabular-nums ${
                      filterTimeMode === 'AFTER_14'
                        ? 'bg-warning border-warning text-white'
                        : 'bg-surface border-line text-ink hover:bg-surface-hover'
                    }`}
                  >
                    &gt; {cutoffTime}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label
                      htmlFor="mobile-filter-time-from"
                      className="block text-xs text-ink-muted mb-1"
                    >
                      Dari Jam
                    </label>
                    <input
                      id="mobile-filter-time-from"
                      type="time"
                      aria-label="Dari Jam"
                      value={filterTimeFrom}
                      onChange={(e) => onChangeTimeFrom(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="mobile-filter-time-to"
                      className="block text-xs text-ink-muted mb-1"
                    >
                      Sampai Jam
                    </label>
                    <input
                      id="mobile-filter-time-to"
                      type="time"
                      aria-label="Sampai Jam"
                      value={filterTimeTo}
                      onChange={(e) => onChangeTimeTo(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
              </div>

              <label className="min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface-muted flex items-center gap-3 text-sm font-medium text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideCancelled}
                  onChange={(e) => onChangeHideCancelled(e.target.checked)}
                  className="w-5 h-5 rounded accent-info shrink-0"
                />
                <span>Sembunyikan dokumen dibatalkan</span>
              </label>
            </div>

            <div className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] border-t border-line bg-surface-muted flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={!hasAnyFilter && activeCount === 0}
                onClick={onResetFilters}
                className="min-h-[44px] px-4 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-danger-bg disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] flex-1 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer transition-colors tabular-nums"
              >
                Terapkan ({resultCount})
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
