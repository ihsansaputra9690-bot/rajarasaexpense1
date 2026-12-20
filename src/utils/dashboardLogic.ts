import type { DivisionVisibilitySettings, Expense, NavTabId, UserAccount } from '../types/expense';
import { DEFAULT_DIVISION_VISIBILITY } from '../types/expense';
import {
  calculateExpenseTotals,
  canUserDisburse,
  canUserEditExpense,
  canUserSubmitLpjForExpense,
  getEffectiveLpjStatus,
  getPartialProgress,
  isExpensePendingApprovalForUser,
  isFinanceAndAccountingDept,
  isMultiBatchUnit,
  isStaffAccountingUser,
  isSuperAdmin,
  requiresLpjSubmission
} from './expenseLogic';

export type DashboardActionGroupId =
  | 'approval'
  | 'disburse_ready'
  | 'disburse_hold'
  | 'lpj_submit'
  | 'lpj_verify'
  | 'revision';

export type DashboardLpjFilterMode =
  | 'ALL'
  | 'GANTUNG'
  | 'BELUM_KIRIM'
  | 'MENUNGGU_VERIF'
  | 'MENUNGGU_REFUND'
  | 'REVISI'
  | 'SELESAI';

export interface DashboardActionGroupTarget {
  tab: NavTabId;
  filterStatus?: string;
  filterLpjMode?: DashboardLpjFilterMode;
}

export interface DashboardActionGroup {
  id: DashboardActionGroupId;
  title: string;
  shortLabel: string;
  subtitle: string;
  buttonLabel: string;
  variant: 'warning' | 'info' | 'danger' | 'neutral';
  relevant: boolean;
  items: Expense[];
  count: number;
  amount?: number;
  target: DashboardActionGroupTarget;
}

export function computeReadyToDisburseAmount(expenses: Expense[]): number {
  return expenses.reduce((sum, e) => {
    if (e.status !== 'Siap Dicairkan' && e.status !== 'Dicairkan Parsial') return sum;
    return sum + (isMultiBatchUnit(e.type) ? getPartialProgress(e).remainingNet : calculateExpenseTotals(e).net);
  }, 0);
}

export function canUserActAsApprover(user: UserAccount | undefined): boolean {
  return Boolean(user) && user?.role === 'approver';
}

export type DashboardKpiKey = 'active' | 'pending' | 'ready' | 'disbursed';

export interface DashboardActiveSegment {
  key: 'pending' | 'ready' | 'disbursed' | 'other';
  label: string;
  amount: number;
  percent: number;
  widthPercent: number;
}

/**
 * Determines the primary emphasized KPI card for the active user:
 * - Admin Finance (canUserDisburse) -> 'ready' ("Siap dicairkan")
 * - Staff Accounting -> 'active' ("Pengajuan aktif")
 * - Users with approval rights -> 'pending' ("Menunggu approval")
 * - Others -> 'active' ("Pengajuan aktif")
 */
export function getPrimaryKpiKey(
  user: UserAccount | undefined,
  _pendingForMeCount: number = 0
): DashboardKpiKey {
  if (!user) return 'active';
  if (canUserDisburse(user)) return 'ready';
  if (isStaffAccountingUser(user)) return 'active';
  if (canUserActAsApprover(user)) return 'pending';
  return 'active';
}

/**
 * Computes thin segmented bar slices strictly from existing KPI nominal totals.
 * `Lainnya` is the non-negative remainder of `totalActive`.
 */
export function computeActiveBreakdownSegments(input: {
  totalActive: number;
  pendingTotal: number;
  readySisa: number;
  disbursedTotal: number;
}): DashboardActiveSegment[] {
  const totalActive = Math.max(0, input.totalActive || 0);
  if (totalActive <= 0) return [];

  const pending = Math.max(0, input.pendingTotal || 0);
  const ready = Math.max(0, input.readySisa || 0);
  const disbursed = Math.max(0, input.disbursedTotal || 0);
  const other = Math.max(0, totalActive - pending - ready - disbursed);

  const rawSum = pending + ready + disbursed + other;
  const widthDenom = rawSum > 0 ? rawSum : totalActive;

  const makeSegment = (
    key: DashboardActiveSegment['key'],
    label: string,
    amount: number
  ): DashboardActiveSegment => ({
    key,
    label,
    amount,
    percent: Math.round((amount / totalActive) * 100),
    widthPercent: (amount / widthDenom) * 100
  });

  return [
    makeSegment('pending', 'Menunggu', pending),
    makeSegment('ready', 'Siap dicairkan', ready),
    makeSegment('disbursed', 'Sudah dicairkan', disbursed),
    makeSegment('other', 'Lainnya', other)
  ];
}

export function getDashboardScopeLabel(activeUnit: string | undefined): string {
  const clean = (activeUnit || '').trim();
  if (!clean || clean === 'ALL') return 'Semua unit akses';
  return clean;
}

export function getDashboardKpiScopeLabel(
  activeUnit: string | undefined,
  activeUser: UserAccount | undefined,
  visibility: Partial<DivisionVisibilitySettings> = DEFAULT_DIVISION_VISIBILITY
): string {
  const settings: DivisionVisibilitySettings = {
    ...DEFAULT_DIVISION_VISIBILITY,
    ...visibility
  };
  const cleanUnit = (activeUnit || '').trim();
  const unitLabel = !cleanUnit || cleanUnit === 'ALL' ? 'Semua unit' : cleanUnit;

  let visLabel = 'Dokumen terlihat';
  if (
    !settings.isolateNonFinanceDivisions ||
    isFinanceAndAccountingDept(activeUser?.department) ||
    (settings.exemptSuperAdmin && isSuperAdmin(activeUser))
  ) {
    visLabel = 'Semua divisi';
  } else if (activeUser?.department) {
    visLabel = `Divisi ${activeUser.department} & terkait`;
  }

  return `${unitLabel} · ${visLabel}`;
}

export function sortExpensesNewestFirst(expenses: Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    const dateA = a.date || '';
    const dateB = b.date || '';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    const timeA = (a.time || '').slice(0, 5);
    const timeB = (b.time || '').slice(0, 5);
    if (timeA !== timeB) return timeB.localeCompare(timeA);
    return (b.formNumber || '').localeCompare(a.formNumber || '');
  });
}

export function canUserAccessNavTab(user: UserAccount | undefined, tab: NavTabId): boolean {
  if (!user) return false;
  if (tab === 'profile') return true;
  if (isSuperAdmin(user)) return true;
  return Array.isArray(user.allowedNavMenus) && user.allowedNavMenus.includes(tab);
}

/**
 * Single source of truth for Dashboard "Perlu tindakan Anda" groups.
 * Every group's `count` is always strictly `items.length`.
 * Uses strictly existing permission/status helpers rather than role names.
 */
export function computeDashboardActionGroups(
  unitExpenses: Expense[],
  activeUser: UserAccount | undefined,
  allUsers: UserAccount[] = []
): DashboardActionGroup[] {
  if (!activeUser) return [];

  const nonCancelled = unitExpenses.filter((e) => e.status !== 'Dibatalkan');
  const canDisburse = canUserDisburse(activeUser);
  const canVerifyLpj = isStaffAccountingUser(activeUser);
  const hasLpjNav =
    Array.isArray(activeUser.allowedNavMenus) && activeUser.allowedNavMenus.includes('lpj-monitor');

  // 1. Approval (strictly active user's own layer; zero-count label shown only for role === 'approver')
  const approvalItems = nonCancelled.filter((e) =>
    isExpensePendingApprovalForUser(e, activeUser, allUsers)
  );
  const approvalRelevant = approvalItems.length > 0 || activeUser.role === 'approver';

  // 2. Pencairan — Siap Dicairkan & Dicairkan Parsial (Hold Finance strictly separate)
  const disburseReadyItems = canDisburse
    ? nonCancelled.filter(
        (e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial'
      )
    : [];
  const hasPartialDisburse = disburseReadyItems.some((e) => e.status === 'Dicairkan Parsial');
  const disburseReadyAmount = computeReadyToDisburseAmount(disburseReadyItems);

  // 3. Pencairan — Hold Finance (separate row)
  const disburseHoldItems = canDisburse
    ? nonCancelled.filter((e) => e.status === 'Hold Finance')
    : [];

  // Disbursed docs requiring LPJ
  const lpjEligibleDocs = nonCancelled.filter(
    (e) =>
      requiresLpjSubmission(e) &&
      (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial')
  );

  // 4. LPJ — Kirim / Refund (strictly docs user can submit LPJ for)
  const lpjSubmitItems = lpjEligibleDocs.filter((e) => {
    if (!canUserSubmitLpjForExpense(activeUser, e)) return false;
    const lpjStatus = getEffectiveLpjStatus(e);
    return lpjStatus === 'Belum Dikirim' || lpjStatus === 'Menunggu Pengembalian Sisa';
  });
  const hasBelumKirim = lpjSubmitItems.some((e) => getEffectiveLpjStatus(e) === 'Belum Dikirim');
  const hasRefund = lpjSubmitItems.some(
    (e) => getEffectiveLpjStatus(e) === 'Menunggu Pengembalian Sisa'
  );
  const lpjSubmitFilterMode: DashboardLpjFilterMode =
    hasBelumKirim && !hasRefund
      ? 'BELUM_KIRIM'
      : !hasBelumKirim && hasRefund
        ? 'MENUNGGU_REFUND'
        : 'GANTUNG';
  const lpjSubmitRelevant = lpjSubmitItems.length > 0 || canDisburse || hasLpjNav;

  // 5. LPJ — Verifikasi Accounting (strictly isStaffAccountingUser)
  const lpjVerifyItems = canVerifyLpj
    ? lpjEligibleDocs.filter(
        (e) => getEffectiveLpjStatus(e) === 'Menunggu Verifikasi Accounting'
      )
    : [];

  // 6. Revisi — strictly docs the user can act on (canUserSubmitLpjForExpense or canUserEditExpense)
  const revisionItems = nonCancelled.filter((e) => {
    const isLpjRevision =
      requiresLpjSubmission(e) &&
      (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
      getEffectiveLpjStatus(e) === 'Perlu Revisi' &&
      canUserSubmitLpjForExpense(activeUser, e);

    const isRejectedOrHeldEditable =
      (e.status === 'Ditolak' || e.status === 'Hold Finance') &&
      canUserEditExpense(activeUser, e);

    return isLpjRevision || isRejectedOrHeldEditable;
  });
  const allRevisionsAreLpj =
    revisionItems.length > 0 &&
    revisionItems.every(
      (e) =>
        (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
        getEffectiveLpjStatus(e) === 'Perlu Revisi'
    );
  const allRevisionsAreDitolak =
    revisionItems.length > 0 && revisionItems.every((e) => e.status === 'Ditolak');
  const allRevisionsAreHold =
    revisionItems.length > 0 && revisionItems.every((e) => e.status === 'Hold Finance');

  const revisionTarget: DashboardActionGroupTarget = allRevisionsAreLpj
    ? { tab: 'lpj-monitor', filterLpjMode: 'REVISI' }
    : allRevisionsAreDitolak
      ? { tab: 'all', filterStatus: 'Ditolak' }
      : allRevisionsAreHold
        ? { tab: 'all', filterStatus: 'Hold Finance' }
        : { tab: 'all', filterStatus: 'ALL' };

  const groups: DashboardActionGroup[] = [
    {
      id: 'approval',
      title: 'Menunggu Anda',
      shortLabel: 'Approval',
      subtitle: 'Pengajuan di layer otorisasi Anda saat ini.',
      buttonLabel: 'Buka Antrian Approval',
      variant: 'warning',
      relevant: approvalRelevant,
      items: approvalItems,
      count: approvalItems.length,
      target: { tab: 'approval', filterStatus: 'ALL' }
    },
    {
      id: 'disburse_ready',
      title: 'Siap Dicairkan',
      shortLabel: 'Siap Dicairkan',
      subtitle: hasPartialDisburse ? 'Termasuk pengajuan berstatus dicairkan parsial.' : '',
      buttonLabel: 'Buka Pencairan',
      variant: 'info',
      relevant: canDisburse,
      items: disburseReadyItems,
      count: disburseReadyItems.length,
      amount: disburseReadyAmount,
      target: { tab: 'disbursement', filterStatus: 'ALL' }
    },
    {
      id: 'disburse_hold',
      title: 'Hold Finance',
      shortLabel: 'Hold Finance',
      subtitle: 'Tertahan sementara dan menunggu tindak lanjut.',
      buttonLabel: 'Lihat Hold Finance',
      variant: 'warning',
      relevant: canDisburse,
      items: disburseHoldItems,
      count: disburseHoldItems.length,
      target: { tab: 'disbursement', filterStatus: 'Hold Finance' }
    },
    {
      id: 'lpj_submit',
      title: 'LPJ Belum Kirim / Refund',
      shortLabel: 'LPJ (Kirim/Refund)',
      subtitle: hasRefund && hasBelumKirim
        ? 'Bukti LPJ belum diunggah atau menunggu bukti pengembalian sisa.'
        : hasRefund
          ? 'Menunggu unggah bukti pengembalian sisa dana.'
          : 'Bukti LPJ yang wajib Anda unggah.',
      buttonLabel: 'Buka Antrian LPJ',
      variant: 'warning',
      relevant: lpjSubmitRelevant,
      items: lpjSubmitItems,
      count: lpjSubmitItems.length,
      target: { tab: 'lpj-monitor', filterLpjMode: lpjSubmitFilterMode }
    },
    {
      id: 'lpj_verify',
      title: 'Verifikasi LPJ',
      shortLabel: 'Verifikasi LPJ',
      subtitle: 'LPJ sudah dikirim dan siap diperiksa Accounting.',
      buttonLabel: 'Verifikasi LPJ',
      variant: 'info',
      relevant: canVerifyLpj,
      items: lpjVerifyItems,
      count: lpjVerifyItems.length,
      target: { tab: 'lpj-monitor', filterLpjMode: 'MENUNGGU_VERIF' }
    },
    {
      id: 'revision',
      title: 'Perlu Revisi',
      shortLabel: 'Revisi',
      subtitle: 'Dokumen perlu diperbaiki atau diunggah ulang oleh Anda.',
      buttonLabel: 'Tinjau Revisi',
      variant: 'danger',
      relevant: revisionItems.length > 0,
      items: revisionItems,
      count: revisionItems.length,
      target: revisionTarget
    }
  ];

  return groups;
}
