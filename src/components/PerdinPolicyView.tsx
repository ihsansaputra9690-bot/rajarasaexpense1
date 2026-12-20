import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Info } from 'lucide-react';
import type { PerdinGradePolicy } from '../types/expense';
import { InlineDiscardDialog, RpInput, SettingsSaveBar } from './UiPrimitives';
import { DataCard, StickySaveBar } from './MobilePrimitives';

const PERDIN_FIELDS: (keyof Pick<
  PerdinGradePolicy,
  'pocketNight' | 'meal_60_100_no' | 'meal_gt100_no' | 'meal_gt100_stay_a' | 'meal_gt100_stay_b'
>)[] = ['pocketNight', 'meal_60_100_no', 'meal_gt100_no', 'meal_gt100_stay_a', 'meal_gt100_stay_b'];

const PERDIN_FIELD_META: Record<
  (typeof PERDIN_FIELDS)[number],
  { group: string; label: string; hint?: string }
> = {
  pocketNight: { group: 'Uang saku', label: 'Uang saku · Per malam' },
  meal_60_100_no: { group: 'Uang makan', label: '60–100 KM (PP)' },
  meal_gt100_no: { group: 'Uang makan', label: '>100 KM (PP)' },
  meal_gt100_stay_a: {
    group: 'Uang makan',
    label: '>100 KM · Klaster A',
    hint: 'Jabodetabek & kota besar biaya tinggi'
  },
  meal_gt100_stay_b: {
    group: 'Uang makan',
    label: '>100 KM · Klaster B',
    hint: 'Kota regional di luar Klaster A'
  }
};

export const PerdinPolicyView: React.FC<{
  perdinPolicy: PerdinGradePolicy[];
  onUpdatePerdinField: (idx: number, field: keyof PerdinGradePolicy, val: number, onRevert?: () => void) => void;
  onUpdatePerdinFieldsBatch?: (nextPolicy: PerdinGradePolicy[], onComplete?: () => void) => void;
}> = ({ perdinPolicy, onUpdatePerdinField, onUpdatePerdinFieldsBatch }) => {
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [openClusterInfo, setOpenClusterInfo] = useState<'A' | 'B' | null>(null);
  const [mobileClusterOpen, setMobileClusterOpen] = useState(false);
  const [pendingDiscardOpen, setPendingDiscardOpen] = useState(false);

  useEffect(() => {
    // Sync away any draft keys that already match updated props
    setDrafts((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const [key, val] of Object.entries(prev)) {
        const dash = key.indexOf('-');
        if (dash === -1) continue;
        const idx = Number(key.slice(0, dash));
        const field = key.slice(dash + 1) as keyof PerdinGradePolicy;
        const row = perdinPolicy[idx];
        if (row && Number(row[field]) !== val) {
          next[key] = val;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [perdinPolicy]);

  const dirtyKeys = useMemo(
    () =>
      Object.entries(drafts).filter(([key, val]) => {
        const dash = key.indexOf('-');
        if (dash === -1) return false;
        const idx = Number(key.slice(0, dash));
        const field = key.slice(dash + 1) as keyof PerdinGradePolicy;
        const row = perdinPolicy[idx];
        return Boolean(row && Number(row[field]) !== val);
      }),
    [drafts, perdinPolicy]
  );

  const mergedPolicy = useMemo(
    () =>
      perdinPolicy.map((row, idx) => {
        const copy = { ...row };
        for (const field of PERDIN_FIELDS) {
          const dk = `${idx}-${field}`;
          if (drafts[dk] !== undefined) {
            copy[field] = drafts[dk];
          }
        }
        return copy;
      }),
    [perdinPolicy, drafts]
  );

  const hierarchyWarnings = useMemo(() => {
    const warnings: string[] = [];
    for (let i = 1; i < mergedPolicy.length; i++) {
      const prevRow = mergedPolicy[i - 1];
      const curRow = mergedPolicy[i];
      const hasDip = PERDIN_FIELDS.some((f) => Number(curRow[f] || 0) < Number(prevRow[f] || 0));
      if (hasDip) {
        warnings.push(`Nominal ${curRow.grade} lebih kecil dari ${prevRow.grade} pada salah satu kolom.`);
      }
    }
    return warnings;
  }, [mergedPolicy]);

  const commitSingleField = (idx: number, field: keyof PerdinGradePolicy) => {
    const dk = `${idx}-${String(field)}`;
    const draftVal = drafts[dk];
    const row = perdinPolicy[idx];
    if (!row || draftVal === undefined || Number(row[field]) === draftVal) return;

    onUpdatePerdinField(idx, field, draftVal, () => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[dk];
        return next;
      });
    });
  };

  const handleSaveAll = () => {
    if (dirtyKeys.length === 0) return;
    if (dirtyKeys.length === 1) {
      const [key] = dirtyKeys[0];
      const dash = key.indexOf('-');
      commitSingleField(Number(key.slice(0, dash)), key.slice(dash + 1) as keyof PerdinGradePolicy);
      return;
    }
    if (onUpdatePerdinFieldsBatch) {
      onUpdatePerdinFieldsBatch(mergedPolicy, () => {
        setDrafts({});
      });
    } else {
      const [key] = dirtyKeys[0];
      const dash = key.indexOf('-');
      commitSingleField(Number(key.slice(0, dash)), key.slice(dash + 1) as keyof PerdinGradePolicy);
    }
  };

  const isDirty = dirtyKeys.length > 0;

  useEffect(() => {
    if (!isDirty || typeof window === 'undefined') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  return (
    <div className={`max-w-[1180px] bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4 sm:space-y-5 ${isDirty ? 'pb-28 sm:pb-6' : ''}`}>
      <div>
        <h3 className="text-base font-bold text-ink">Limit SOP perjalanan dinas</h3>
        <p className="text-xs text-ink-muted mt-0.5 hidden sm:block">
          Nilai dalam Rupiah. Klik angka untuk mengubah, tekan Enter untuk menyimpan satu nilai, atau simpan semua perubahan sekaligus.
        </p>
        <p className="text-xs text-ink-muted mt-0.5 sm:hidden">
          Nilai dalam Rupiah per grade jabatan.
        </p>
      </div>

      {/* Mobile: Tap-to-expand Klaster A & B legend (replaces hover-only tooltip) */}
      <div className="sm:hidden rounded-[var(--radius-control)] border border-info-border bg-info-bg/50 overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileClusterOpen((v) => !v)}
          aria-expanded={mobileClusterOpen}
          className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-info-text cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>Info Klaster A &amp; Klaster B</span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${mobileClusterOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {mobileClusterOpen && (
          <div className="px-3.5 pb-3 pt-1 space-y-1.5 text-xs text-ink leading-relaxed border-t border-info-border/50">
            <p>
              <span className="font-semibold">Klaster A:</span> Jabodetabek &amp; kota besar biaya tinggi (Jakarta, Bandung, Surabaya, Medan, Bali).
            </p>
            <p>
              <span className="font-semibold">Klaster B:</span> Kota regional &amp; luar area Jabodetabek selain kota Klaster A.
            </p>
          </div>
        )}
      </div>

      {hierarchyWarnings.length > 0 && (
        <div className="px-3.5 sm:px-4 py-2.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs text-warning-text flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{hierarchyWarnings[0]}</div>
        </div>
      )}

      {/* Mobile: Grade Cards */}
      <div className="sm:hidden space-y-3">
        {perdinPolicy.map((p, idx) => {
          const gradeDirty = PERDIN_FIELDS.some((field) => {
            const dk = `${idx}-${field}`;
            return drafts[dk] !== undefined && drafts[dk] !== (Number(p[field]) || 0);
          });
          return (
            <DataCard key={p.id} className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-info-bg text-info-text text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-bold text-ink truncate">
                    {p.grade.replace(/^\d+\.\s*/, '')}
                  </span>
                </div>
                {gradeDirty && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-bg border border-warning-border text-[11px] font-semibold text-warning-text shrink-0">
                    Diubah
                  </span>
                )}
              </div>

              {/* Uang saku */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Uang saku
                </div>
                {(() => {
                  const field = 'pocketNight' as const;
                  const dk = `${idx}-${field}`;
                  const savedVal = Number(p[field]) || 0;
                  const val = drafts[dk] ?? savedVal;
                  const dirty = drafts[dk] !== undefined && drafts[dk] !== savedVal;
                  return (
                    <div>
                      <label className="block text-xs font-medium text-ink-muted mb-1">
                        Per malam
                      </label>
                      <RpInput
                        value={val}
                        dirty={dirty}
                        mobileComfort
                        ariaLabel={`${p.grade} ${field}`}
                        className="w-full"
                        onChange={(nextVal) =>
                          setDrafts((prev) => {
                            if (nextVal === savedVal) {
                              const copy = { ...prev };
                              delete copy[dk];
                              return copy;
                            }
                            return { ...prev, [dk]: nextVal };
                          })
                        }
                      />
                    </div>
                  );
                })()}
              </div>

              {/* Uang makan */}
              <div className="space-y-3 pt-2 border-t border-line">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Uang makan
                </div>
                {PERDIN_FIELDS.slice(1).map((field) => {
                  const meta = PERDIN_FIELD_META[field];
                  const dk = `${idx}-${field}`;
                  const savedVal = Number(p[field]) || 0;
                  const val = drafts[dk] ?? savedVal;
                  const dirty = drafts[dk] !== undefined && drafts[dk] !== savedVal;
                  return (
                    <div key={field}>
                      <label className="block text-xs font-medium text-ink-muted mb-1">
                        {meta.label}
                        {meta.hint && (
                          <span className="block text-[11px] text-ink-subtle font-normal mt-0.5">
                            {meta.hint}
                          </span>
                        )}
                      </label>
                      <RpInput
                        value={val}
                        dirty={dirty}
                        mobileComfort
                        ariaLabel={`${p.grade} ${field}`}
                        className="w-full"
                        onChange={(nextVal) =>
                          setDrafts((prev) => {
                            if (nextVal === savedVal) {
                              const copy = { ...prev };
                              delete copy[dk];
                              return copy;
                            }
                            return { ...prev, [dk]: nextVal };
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </DataCard>
          );
        })}
      </div>

      {/* Desktop: Matrix Table */}
      <div className="hidden sm:block overflow-x-auto rounded-[var(--radius-control)] border border-line">
        <table className="w-full text-left border-collapse text-xs min-w-[920px]">
          <thead>
            <tr className="bg-surface-muted text-xs font-semibold text-ink-muted">
              <th
                rowSpan={2}
                className="py-3 px-4 border-b border-r border-line align-middle text-ink w-[230px]"
              >
                Grade jabatan
              </th>
              <th
                colSpan={1}
                className="py-2.5 px-3 border-b border-r border-line text-center text-ink"
              >
                Uang saku
              </th>
              <th
                colSpan={4}
                className="py-2.5 px-3 border-b border-line text-center text-ink"
              >
                Uang makan
              </th>
            </tr>
            <tr className="bg-surface-muted border-b border-line text-xs font-medium text-ink-muted">
              <th className="py-2.5 px-3 border-r border-line font-medium">Per malam</th>
              <th className="py-2.5 px-3 font-medium">60–100 KM (PP)</th>
              <th className="py-2.5 px-3 font-medium">&gt;100 KM (PP)</th>
              <th className="py-2.5 px-3 font-medium relative">
                <div className="inline-flex items-center gap-1">
                  <span>&gt;100 KM · Klaster A</span>
                  <button
                    type="button"
                    aria-label="Info Klaster A"
                    onClick={() => setOpenClusterInfo((cur) => (cur === 'A' ? null : 'A'))}
                    onMouseEnter={() => setOpenClusterInfo('A')}
                    onMouseLeave={() => setOpenClusterInfo((cur) => (cur === 'A' ? null : cur))}
                    className="text-ink-muted hover:text-info-text cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                {openClusterInfo === 'A' && (
                  <div className="absolute left-2 top-full mt-1 w-60 p-2.5 rounded-[var(--radius-control)] bg-surface border border-line text-ink text-xs font-normal shadow-lg z-20 leading-relaxed">
                    Klaster A: Wilayah Jabodetabek &amp; kota besar biaya tinggi (Jakarta, Bandung, Surabaya, Medan, Bali).
                  </div>
                )}
              </th>
              <th className="py-2.5 px-3 font-medium relative">
                <div className="inline-flex items-center gap-1">
                  <span>&gt;100 KM · Klaster B</span>
                  <button
                    type="button"
                    aria-label="Info Klaster B"
                    onClick={() => setOpenClusterInfo((cur) => (cur === 'B' ? null : 'B'))}
                    onMouseEnter={() => setOpenClusterInfo('B')}
                    onMouseLeave={() => setOpenClusterInfo((cur) => (cur === 'B' ? null : cur))}
                    className="text-ink-muted hover:text-info-text cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                {openClusterInfo === 'B' && (
                  <div className="absolute right-2 top-full mt-1 w-60 p-2.5 rounded-[var(--radius-control)] bg-surface border border-line text-ink text-xs font-normal shadow-lg z-20 leading-relaxed">
                    Klaster B: Kota regional &amp; luar area Jabodetabek selain kota Klaster A.
                  </div>
                )}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {perdinPolicy.map((p, idx) => (
              <tr key={p.id} className="hover:bg-surface-hover/60 transition-colors">
                <td className="py-3.5 px-4 border-r border-line">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-full bg-info-bg text-info-text text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-ink">
                      {p.grade.replace(/^\d+\.\s*/, '')}
                    </span>
                  </div>
                </td>
                {PERDIN_FIELDS.map((field, fIdx) => {
                  const dk = `${idx}-${field}`;
                  const savedVal = Number(p[field]) || 0;
                  const val = drafts[dk] ?? savedVal;
                  const dirty = drafts[dk] !== undefined && drafts[dk] !== savedVal;
                  return (
                    <td
                      key={field}
                      className={`py-3.5 px-3 ${
                        fIdx === 0 ? 'border-r border-line' : ''
                      }`}
                    >
                      <RpInput
                        value={val}
                        dirty={dirty}
                        ariaLabel={`${p.grade} ${field}`}
                        className="w-full min-w-[132px]"
                        inputClassName="text-right"
                        onChange={(nextVal) =>
                          setDrafts((prev) => {
                            if (nextVal === savedVal) {
                              const copy = { ...prev };
                              delete copy[dk];
                              return copy;
                            }
                            return { ...prev, [dk]: nextVal };
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && dirty) {
                            e.preventDefault();
                            commitSingleField(idx, field);
                          }
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sm:hidden pt-3 border-t border-line text-xs font-medium text-ink-muted">
        {isDirty ? `${dirtyKeys.length} perubahan belum disimpan` : 'Belum ada perubahan'}
      </div>

      <div className="hidden sm:block">
        <SettingsSaveBar
          dirtyCount={dirtyKeys.length}
          cancelLabel="Batalkan perubahan"
          saveLabel="Simpan perubahan"
          onCancel={() => setDrafts({})}
          onSave={handleSaveAll}
        />
      </div>

      <StickySaveBar
        visible={isDirty}
        isDirty={isDirty}
        dirtyLabel={`${dirtyKeys.length} perubahan belum disimpan`}
        saveLabel="Simpan perubahan"
        cancelLabel="Batal"
        onCancel={() => setPendingDiscardOpen(true)}
        onSave={handleSaveAll}
      />

      <InlineDiscardDialog
        open={pendingDiscardOpen}
        title="Batalkan perubahan plafon?"
        description="Perubahan nominal SOP Perdin yang belum disimpan akan dikembalikan ke nilai tersimpan sebelumnya."
        confirmLabel="Ya, Batalkan Perubahan"
        cancelLabel="Tetap di Sini"
        onCancel={() => setPendingDiscardOpen(false)}
        onConfirm={() => {
          setPendingDiscardOpen(false);
          setDrafts({});
        }}
      />
    </div>
  );
};
