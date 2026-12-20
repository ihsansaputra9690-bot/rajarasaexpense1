import test from 'node:test';
import assert from 'node:assert/strict';
import type { Expense, UserAccount } from '../types/expense';
import {
  canUserActAsApprover,
  computeActiveBreakdownSegments,
  computeDashboardActionGroups,
  computeReadyToDisburseAmount,
  getDashboardKpiScopeLabel,
  getDashboardScopeLabel,
  getPrimaryKpiKey,
  sortExpensesNewestFirst
} from './dashboardLogic';

function makeUser(overrides: Partial<UserAccount>): UserAccount {
  return {
    id: 'U-1',
    name: 'Test User',
    email: 'test@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Operator / Staff',
    department: 'Outlet / Restoran',
    role: 'staff',
    allowedUnits: ['Pengajuan Dana', 'Pengajuan Pengadaan Barang'],
    allowedNavMenus: ['dashboard', 'all'],
    allowedPolicyMenus: [],
    ...overrides
  };
}

function makeExpense(overrides: Partial<Expense>): Expense {
  return {
    id: 'EXP-1',
    formNumber: 'RRK/DNA/001',
    type: 'Pengajuan Dana',
    date: '2026-12-10',
    time: '09:00',
    requester: 'Budi',
    division: 'Outlet / Restoran',
    title: 'Operasional',
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Item A', qty: 1, price: 100000 }],
    approvalChain: [
      {
        layer: 1,
        role: 'Supervisor',
        status: 'Pending',
        assignedUserId: 'U-SPV',
        approver: '',
        timestamp: '',
        note: ''
      },
      {
        layer: 2,
        role: 'General Manager',
        status: 'Pending',
        assignedUserId: 'U-GM',
        approver: '',
        timestamp: '',
        note: ''
      }
    ],
    ...overrides
  };
}

test('getDashboardScopeLabel returns exact existing scope label', () => {
  assert.equal(getDashboardScopeLabel('ALL'), 'Semua unit akses');
  assert.equal(getDashboardScopeLabel(''), 'Semua unit akses');
  assert.equal(getDashboardScopeLabel('Pengajuan Dana'), 'Pengajuan Dana');
});

test('computeDashboardActionGroups separates Siap Dicairkan and Hold Finance for Finance user and keeps approval strictly to own layer', () => {
  const financeUser = makeUser({
    id: 'U-FIN',
    name: 'Indrawan',
    position: 'SPV Finance & Accounting',
    department: 'Finance & Accounting',
    role: 'finance_admin',
    allowedNavMenus: ['dashboard', 'all', 'approval', 'disbursement', 'lpj-monitor']
  });

  const spvPending = makeExpense({
    id: 'E-L1',
    status: 'Menunggu Approval',
    approvalChain: [
      { layer: 1, role: 'Supervisor', status: 'Pending', assignedUserId: 'U-OTHER', approver: '', timestamp: '', note: '' }
    ]
  });
  const minePending = makeExpense({
    id: 'E-MINE',
    status: 'Menunggu Approval',
    approvalChain: [
      { layer: 1, role: 'SPV Finance & Accounting', status: 'Pending', assignedUserId: 'U-FIN', approver: '', timestamp: '', note: '' }
    ]
  });
  const ready = makeExpense({ id: 'E-READY', status: 'Siap Dicairkan' });
  const partial = makeExpense({ id: 'E-PARTIAL', status: 'Dicairkan Parsial', lpjStatus: 'Disetujui Accounting' });
  const hold = makeExpense({ id: 'E-HOLD', status: 'Hold Finance', requester: 'Someone Else' });

  const groups = computeDashboardActionGroups(
    [spvPending, minePending, ready, partial, hold],
    financeUser,
    [financeUser]
  );

  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  // Own layer only even for canUserDisburse
  assert.equal(byId.approval.count, 1);
  assert.equal(byId.approval.title, 'Menunggu Anda');
  assert.equal(byId.approval.buttonLabel, 'Buka Antrian Approval');
  assert.deepEqual(byId.approval.items.map((e) => e.id), ['E-MINE']);

  // Siap Dicairkan excludes Hold Finance
  assert.equal(byId.disburse_ready.count, 2);
  assert.deepEqual(byId.disburse_ready.items.map((e) => e.id), ['E-READY', 'E-PARTIAL']);

  // Hold Finance strictly separate
  assert.equal(byId.disburse_hold.count, 1);
  assert.deepEqual(byId.disburse_hold.items.map((e) => e.id), ['E-HOLD']);
  assert.equal(byId.disburse_hold.target.filterStatus, 'Hold Finance');

  // Cannot edit Hold Finance owned by someone else
  assert.equal(byId.revision.count, 0);
  assert.equal(byId.revision.relevant, false);

  // Accounting-only verify group hidden for finance_admin without Staff Accounting position
  assert.equal(byId.lpj_verify.relevant, false);
});

test('computeDashboardActionGroups surfaces Verifikasi LPJ for Staff Accounting and excludes LPJ submit owned by others', () => {
  const accounting = makeUser({
    id: 'U-ACC',
    name: 'Ferdi',
    position: 'Staff Accounting',
    department: 'Finance & Accounting',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'all', 'lpj-monitor'],
    allowedPolicyMenus: ['can_verify_lpj']
  });

  const lpjWaitVerify = makeExpense({
    id: 'E-V1',
    requester: 'Orang Lain',
    status: 'Dicairkan',
    lpjStatus: 'Menunggu Verifikasi Accounting'
  });
  const lpjNotSentOther = makeExpense({
    id: 'E-NS',
    requester: 'Orang Lain',
    status: 'Dicairkan',
    lpjStatus: 'Belum Dikirim'
  });
  const lpjRevisionOther = makeExpense({
    id: 'E-REV-OTHER',
    requester: 'Orang Lain',
    status: 'Dicairkan',
    lpjStatus: 'Perlu Revisi'
  });

  const groups = computeDashboardActionGroups(
    [lpjWaitVerify, lpjNotSentOther, lpjRevisionOther],
    accounting,
    [accounting]
  );

  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  assert.equal(byId.lpj_verify.relevant, true);
  assert.equal(byId.lpj_verify.count, 1);
  assert.equal(byId.lpj_verify.target.filterLpjMode, 'MENUNGGU_VERIF');
  assert.equal(byId.lpj_submit.count, 0);
  assert.equal(byId.revision.count, 0);
  assert.equal(byId.disburse_ready.relevant, false);
});

test('computeDashboardActionGroups includes LPJ submit/refund and actionable revisions strictly for eligible user', () => {
  const staff = makeUser({
    id: 'U-STAFF',
    name: 'Budi',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'all']
  });

  const ownBelumKirim = makeExpense({
    id: 'E-BK',
    requester: 'Budi',
    status: 'Dicairkan',
    lpjStatus: 'Belum Dikirim'
  });
  const ownRefund = makeExpense({
    id: 'E-RF',
    requester: 'Budi',
    status: 'Dicairkan',
    lpjStatus: 'Menunggu Pengembalian Sisa',
    lpjRefundAmount: 50000
  });
  const ownLpjRev = makeExpense({
    id: 'E-LR',
    requester: 'Budi',
    status: 'Dicairkan',
    lpjStatus: 'Perlu Revisi'
  });
  const ownRejected = makeExpense({
    id: 'E-RJ',
    requester: 'Budi',
    status: 'Ditolak'
  });
  const otherRejected = makeExpense({
    id: 'E-OTHER-RJ',
    requester: 'Cici',
    status: 'Ditolak'
  });

  const groups = computeDashboardActionGroups(
    [ownBelumKirim, ownRefund, ownLpjRev, ownRejected, otherRejected],
    staff,
    [staff]
  );

  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  assert.equal(byId.lpj_submit.relevant, true);
  assert.equal(byId.lpj_submit.count, 2);
  assert.deepEqual(byId.lpj_submit.items.map((e) => e.id), ['E-BK', 'E-RF']);
  assert.equal(byId.lpj_submit.target.filterLpjMode, 'GANTUNG');

  assert.equal(byId.revision.relevant, true);
  assert.equal(byId.revision.count, 2);
  assert.deepEqual(byId.revision.items.map((e) => e.id), ['E-LR', 'E-RJ']);
  assert.equal(byId.approval.relevant, false);
});

test('sortExpensesNewestFirst sorts descending by date, time, and formNumber without mutating input', () => {
  const input = [
    makeExpense({ id: 'A', date: '2026-12-01', time: '09:00', formNumber: '001' }),
    makeExpense({ id: 'B', date: '2026-12-10', time: '08:00', formNumber: '002' }),
    makeExpense({ id: 'C', date: '2026-12-10', time: '14:30', formNumber: '003' })
  ];
  const sorted = sortExpensesNewestFirst(input);
  assert.deepEqual(sorted.map((e) => e.id), ['C', 'B', 'A']);
  assert.deepEqual(input.map((e) => e.id), ['A', 'B', 'C']);
});

test('dashboard KPI scope label, ready amount, partial subtitle, and approver indicator follow existing rules', () => {
  const staffCrem = makeUser({ id: 'U-CREM', department: 'CREM', role: 'staff', position: 'Admin CREM' });
  const staffFin = makeUser({ id: 'U-FIN-S', department: 'Finance & Accounting', role: 'staff', position: 'Staff Tax' });
  const mgrCrem = makeUser({ id: 'U-CREM-M', department: 'CREM', role: 'approver', position: 'Manager' });
  const vis = { isolateNonFinanceDivisions: true, exemptSuperAdmin: true, allowAssignedApproverCrossDivision: true };

  // KPI scope label reflects visibility rule
  assert.equal(getDashboardKpiScopeLabel('ALL', staffCrem, vis), 'Semua unit · Divisi CREM & terkait');
  assert.equal(getDashboardKpiScopeLabel('Pengajuan Dana', staffCrem, vis), 'Pengajuan Dana · Divisi CREM & terkait');
  assert.equal(getDashboardKpiScopeLabel('ALL', staffFin, vis), 'Semua unit · Semua divisi');
  assert.equal(getDashboardKpiScopeLabel('ALL', staffCrem, { ...vis, isolateNonFinanceDivisions: false }), 'Semua unit · Semua divisi');

  // Approver indicator gate: strictly role === 'approver'
  const financeAdminNonApprover = makeUser({
    id: 'U-FA',
    department: 'Finance & Accounting',
    role: 'finance_admin',
    position: 'SPV Finance & Accounting',
    allowedNavMenus: ['dashboard', 'approval', 'disbursement']
  });
  const staffWithApprovalChip = makeUser({
    id: 'U-CHIP',
    department: 'Finance & Accounting',
    role: 'staff',
    position: 'Manager',
    allowedNavMenus: ['dashboard', 'approval', 'disbursement']
  });
  const superAdminNonApprover = makeUser({
    id: 'U-SA',
    department: 'IT / System',
    role: 'finance_admin',
    superAdminRole: 'maker',
    position: 'System Admin',
    allowedNavMenus: ['dashboard', 'approval']
  });

  assert.equal(canUserActAsApprover(staffCrem), false);
  assert.equal(canUserActAsApprover(staffFin), false);
  assert.equal(canUserActAsApprover(financeAdminNonApprover), false);
  assert.equal(canUserActAsApprover(staffWithApprovalChip), false);
  assert.equal(canUserActAsApprover(superAdminNonApprover), false);
  assert.equal(canUserActAsApprover(mgrCrem), true);

  // Zero-count Approval group must NOT appear in "0 menunggu di: ..." for non-approver roles
  const faGroupsEmpty = computeDashboardActionGroups([], financeAdminNonApprover, [financeAdminNonApprover]);
  assert.equal(faGroupsEmpty.find((g) => g.id === 'approval')!.relevant, false);
  const chipGroupsEmpty = computeDashboardActionGroups([], staffWithApprovalChip, [staffWithApprovalChip]);
  assert.equal(chipGroupsEmpty.find((g) => g.id === 'approval')!.relevant, false);
  const saGroupsEmpty = computeDashboardActionGroups([], superAdminNonApprover, [superAdminNonApprover]);
  assert.equal(saGroupsEmpty.find((g) => g.id === 'approval')!.relevant, false);
  const mgrGroupsEmpty = computeDashboardActionGroups([], mgrCrem, [mgrCrem]);
  assert.equal(mgrGroupsEmpty.find((g) => g.id === 'approval')!.relevant, true);

  // Ready-to-disburse amount and conditional partial subtitle
  const disburser = makeUser({
    id: 'U-DISB',
    department: 'Finance & Accounting',
    position: 'Admin Finance',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'disbursement']
  });
  const readyOnly = makeExpense({ id: 'E-R1', status: 'Siap Dicairkan', items: [{ desc: 'A', qty: 1, price: 250000 }] });
  const groupsNoPartial = computeDashboardActionGroups([readyOnly], disburser, [disburser]);
  const readyGroupNoPartial = groupsNoPartial.find((g) => g.id === 'disburse_ready')!;
  assert.equal(readyGroupNoPartial.amount, computeReadyToDisburseAmount([readyOnly]));
  assert.equal(readyGroupNoPartial.amount, 250000);
  assert.equal(readyGroupNoPartial.subtitle, '');

  const withPartial = makeExpense({ id: 'E-P1', status: 'Dicairkan Parsial', items: [{ desc: 'B', qty: 1, price: 150000 }] });
  const groupsWithPartial = computeDashboardActionGroups([readyOnly, withPartial], disburser, [disburser]);
  const readyGroupWithPartial = groupsWithPartial.find((g) => g.id === 'disburse_ready')!;
  assert.equal(readyGroupWithPartial.amount, computeReadyToDisburseAmount([readyOnly, withPartial]));
  assert.equal(readyGroupWithPartial.subtitle, 'Termasuk pengajuan berstatus dicairkan parsial.');
});

test('getPrimaryKpiKey selects emphasized KPI based on role and permissions', () => {
  const adminFinance = makeUser({
    id: 'U-FIN',
    department: 'Finance & Accounting',
    position: 'Admin Finance',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'disbursement']
  });
  const approver = makeUser({
    id: 'U-APP',
    department: 'CREM',
    position: 'Manager',
    role: 'approver',
    allowedNavMenus: ['dashboard', 'approval']
  });
  const accounting = makeUser({
    id: 'U-ACC',
    department: 'Finance & Accounting',
    position: 'Staff Accounting',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'lpj-monitor'],
    allowedPolicyMenus: ['can_verify_lpj']
  });
  const staff = makeUser({
    id: 'U-STF',
    department: 'CREM',
    position: 'Admin CREM',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'all']
  });

  assert.equal(getPrimaryKpiKey(adminFinance, 2), 'ready');
  assert.equal(getPrimaryKpiKey(approver, 0), 'pending');
  assert.equal(getPrimaryKpiKey(staff, 1), 'active');
  assert.equal(getPrimaryKpiKey(accounting, 0), 'active');
  assert.equal(getPrimaryKpiKey(accounting, 1), 'active');
  assert.equal(getPrimaryKpiKey(staff, 0), 'active');
  assert.equal(getPrimaryKpiKey(undefined, 0), 'active');
});

test('computeActiveBreakdownSegments computes remainder Lainnya and hides when totalActive is 0', () => {
  assert.deepEqual(
    computeActiveBreakdownSegments({ totalActive: 0, pendingTotal: 0, readySisa: 0, disbursedTotal: 0 }),
    []
  );

  const segments = computeActiveBreakdownSegments({
    totalActive: 1000000,
    pendingTotal: 250000,
    readySisa: 150000,
    disbursedTotal: 500000
  });
  const byKey = Object.fromEntries(segments.map((s) => [s.key, s]));
  assert.equal(byKey.pending.percent, 25);
  assert.equal(byKey.ready.percent, 15);
  assert.equal(byKey.disbursed.percent, 50);
  assert.equal(byKey.other.amount, 100000);
  assert.equal(byKey.other.percent, 10);

  const totalWidth = segments.reduce((sum, s) => sum + s.widthPercent, 0);
  assert.equal(Math.round(totalWidth), 100);

  // Never goes negative or overflows 100% if partial sums ever exceed totalActive
  const clamped = computeActiveBreakdownSegments({
    totalActive: 500000,
    pendingTotal: 300000,
    readySisa: 200000,
    disbursedTotal: 100000
  });
  const clampedByKey = Object.fromEntries(clamped.map((s) => [s.key, s]));
  assert.equal(clampedByKey.other.amount, 0);
  assert.equal(Math.round(clamped.reduce((sum, s) => sum + s.widthPercent, 0)), 100);
});

test('dashboard action groups exclude clean Pembayaran Supplier from LPJ while keeping grandfathered refund doc', () => {
  const requester = makeUser({
    id: 'U-SUP-REQ',
    name: 'Hendri',
    department: 'Pengadaan & Supplier',
    allowedUnits: ['Pembayaran Supplier', 'Pengajuan Dana'],
    allowedNavMenus: ['dashboard', 'all', 'lpj-monitor']
  });

  const cleanSup = makeExpense({
    id: 'EXP-SUP-CLEAN',
    type: 'Pembayaran Supplier',
    requester: 'Hendri',
    division: 'Pengadaan & Supplier',
    status: 'Dicairkan',
    lpjStatus: 'Belum Dikirim'
  });

  const refundSup = makeExpense({
    id: 'EXP-SUP-REFUND',
    type: 'Pembayaran Supplier',
    requester: 'Hendri',
    division: 'Pengadaan & Supplier',
    status: 'Dicairkan',
    lpjStatus: 'Menunggu Pengembalian Sisa',
    lpjRefundAmount: 250000,
    lpjFile: 'nota_lama.pdf'
  });

  const onlyClean = computeDashboardActionGroups([cleanSup], requester, [requester]);
  const cleanLpjGroup = onlyClean.find((g) => g.id === 'lpj_submit');
  assert.equal(cleanLpjGroup ? cleanLpjGroup.count : 0, 0);

  const withRefund = computeDashboardActionGroups([cleanSup, refundSup], requester, [requester]);
  const refundLpjGroup = withRefund.find((g) => g.id === 'lpj_submit');
  assert.ok(refundLpjGroup);
  assert.equal(refundLpjGroup.count, 1);
  assert.equal(refundLpjGroup.target.filterLpjMode, 'MENUNGGU_REFUND');
});

