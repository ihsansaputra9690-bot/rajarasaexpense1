import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUserBatchDispatchInput,
  runUserAccessDispatchConfirm
} from './userAccessFlow';
import {
  calculateExpenseTotals,
  formatIDR,
  terbilang,
  buildApprovalChainForRequest,
  buildScopedNotifications,
  canUserApproveLayer,
  canUserDisburse,
  canUserSubmitProcurementLpj,
  isStaffAccountingUser,
  generateNextFormNumber,
  exportExpensesCSVContent,
  ensureFourLayerApprovalMatrix,
  buildDefaultDivisionRuleLayers,
  getDefaultMinAmountForRuleRole,
  getDivisionRuleThresholdIssues,
  normalizeDivisionApprovalRules,
  evaluatePerdinSopCompliance,
  buildAutoReimburseFromLpjDeficit,
  getDisbursedNetAmount,
  ensureSuperAdminAccounts,
  getSuperAdminRole,
  isSuperAdmin,
  mustQueueUserAccessChange,
  canUserReleaseAccessChange,
  applyUserAccessChange,
  buildDuplicateExpenseDraft,
  applyExpenseEditAndResetApproval,
  calculateLpjSettlement,
  buildExportTabularMatrix,
  getExportTargetExpenses,
  isExpenseVisibleToUser,
  detectDesktopNotificationEvents,
  makeSubDivisionKey,
  applyBatchDisbursementToExpenses,
  applyFinanceHoldToExpenses,
  applyReleaseFinanceHold,
  applyRequesterHoldFollowUp,
  canUserSubmitLpjForExpense,
  applyProcurementRejectReturn,
  applyProcurementLpjSubmission,
  applyProcurementLpjBatchVerification,
  ensureUserGranularPermissions,
  getActivePendingApprovalLayer,
  isExpensePendingApprovalForUser,
  normalizeFinanceSlaSettings,
  evaluateFinanceSla,
  applyFullDisbursementToExpense,
  getExpenseItemNumbers,
  applyApprovalDecisionToExpenses,
  applyBatchApprovalToExpenses,
  countMasterEntityUsage,
  renameMasterEntityInState,
  calculatePerdinSopSummary,
  buildPerdinAllowanceItems,
  isPerdinAllowanceItem,
  isItemExemptFromLpj,
  getLpjRequiredItems,
  getPerdinExemptAllowanceTotal,
  requiresLpjSubmission,
  getLpjBaseAmount,
  hasLpjRefundProof,
  needsLpjRefundSubmission,
  getEffectiveLpjStatus,
  applyLpjVerificationDecision,
  applyLpjRefundSubmission,
  getUnitDisbursementMode,
  isSimpleDisbursementUnit,
  canUseSimpleDisbursement,
  formatDisbursementDestination,
  applyPartialDisbursementToExpense,
  isUnitLpjRequired,
  hasLpjActivity
} from './expenseLogic';
import { generateXlsxBytes } from './xlsxBuilder';
import { buildPreviewDocumentFromUploadedEntry, collectPreviewDocuments } from './mediaUtils';
import {
  DEFAULT_USERS,
  DEFAULT_APPROVAL_MATRIX,
  DEFAULT_DIVISION_VISIBILITY,
  DEFAULT_FINANCE_SLA_SETTINGS,
  DEFAULT_PERDIN_POLICY,
  type Expense,
  type FinanceSlaSettings,
  type PendingUserAccessChange,
  type UserAccount
} from '../types/expense';

test('formatIDR and terbilang format Indonesian currency accurately', () => {
  assert.equal(formatIDR(1500000), 'Rp 1.500.000');
  assert.equal(formatIDR(0), 'Rp 0');
  assert.equal(terbilang(0), 'Nol Rupiah');
  assert.equal(terbilang(1250000), 'Satu Juta Dua Ratus Lima Puluh Ribu Rupiah');
});

test('calculateExpenseTotals handles PPN 11% and selective per-item PPh', () => {
  const totals = calculateExpenseTotals({
    items: [
      { desc: 'Barang Kena PPN saja', coa: '5102', qty: 2, price: 500000, isTaxablePph: false },
      { desc: 'Jasa Kena PPh 23', coa: '6301', qty: 1, price: 1000000, isTaxablePph: true }
    ],
    hasPpn: true,
    pphRate: 0.02
  });

  assert.equal(totals.dpp, 2000000);
  assert.equal(totals.taxablePphDpp, 1000000);
  assert.equal(totals.ppn, 220000);
  assert.equal(totals.pph, 20000);
  assert.equal(totals.net, 2200000);
});

test('buildApprovalChainForRequest routes nominal tiers and escalations properly', () => {
  const users = structuredClone(DEFAULT_USERS);

  // 1. Snack Meeting routes to 1 layer GM
  const snackChain = buildApprovalChainForRequest({
    unitType: 'Pengajuan Snack Meeting',
    netAmount: 350000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Finance & Accounting',
    isTaxBorneByCompany: false,
    requesterName: 'Abdullah',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(snackChain.length, 1);
  assert.equal(snackChain[0].role, 'General Manager');

  // 2. Standard 0 s/d 25jt in Operasional Pusat (no SPV, has Manager + GM) MUST require Manager AND General Manager
  const smallChain = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 5000000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Operasional Pusat',
    isTaxBorneByCompany: false,
    requesterName: 'Abdullah',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(smallChain.length, 2);
  assert.equal(smallChain[0].assignedUserId, 'USR-ABDURRAHMAN');
  assert.equal(smallChain[1].assignedUserId, 'USR-IBNU');

  // 2b. Standard 0 s/d 25jt with SPV + Manager + GM requires SPV -> Manager -> GM
  const withSpvGmUsers = [
    ...users,
    {
      id: 'USR-OP-SPV',
      name: 'SPV Ops',
      email: 'spv.ops@rajarasakuliner.co.id',
      pin: '123456',
      position: 'Supervisor',
      department: 'Operasional Pusat',
      role: 'approver' as const,
      allowedUnits: [],
      allowedNavMenus: [],
      allowedPolicyMenus: []
    }
  ];
  const spvMgrGmChain = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 2000000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Operasional Pusat',
    isTaxBorneByCompany: false,
    requesterName: 'Abdullah',
    users: withSpvGmUsers,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(spvMgrGmChain.length, 3);
  assert.equal(spvMgrGmChain[0].assignedUserId, 'USR-OP-SPV');
  assert.equal(spvMgrGmChain[1].assignedUserId, 'USR-ABDURRAHMAN');
  assert.equal(spvMgrGmChain[2].assignedUserId, 'USR-IBNU');

  // 2c. Legacy stored 10jt L1 matrix auto-migrates to 25jt so 0-25jt always includes GM
  const legacyMatrix = [
    { id: 'L1', layer: 1, role: 'Supervisor / Manager', minAmount: 0, maxAmount: 10000000, note: '' },
    { id: 'L2', layer: 2, role: 'General Manager', minAmount: 10000001, maxAmount: 25000000, note: '' },
    { id: 'L3', layer: 3, role: 'Direktur', minAmount: 25000001, maxAmount: 100000000, note: '' },
    { id: 'L4', layer: 4, role: 'Direktur Utama', minAmount: 100000001, maxAmount: 999999999999, note: '' }
  ];
  const migrated = ensureFourLayerApprovalMatrix(legacyMatrix);
  assert.equal(migrated[0].maxAmount, 25000000);
  assert.equal(migrated[1].minAmount, 0);
  assert.equal(migrated[1].maxAmount, 25000000);

  // 3. Urgent escalates up to Direktur (Layer 3)
  const urgentChain = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 4000000,
    isUrgent: true,
    pphRate: 0,
    isOverLimit: false,
    division: 'Operasional Pusat',
    isTaxBorneByCompany: false,
    requesterName: 'Abdullah',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.ok(urgentChain.some((s) => s.role.includes('Direktur')));
});

test('permission helpers enforce role separation between requester, approver, finance, and accounting', () => {
  const users = structuredClone(DEFAULT_USERS);
  const abdullah = users.find((u) => u.id === 'USR-ABDULLAH')!;
  const abdurrahman = users.find((u) => u.id === 'USR-ABDURRAHMAN')!;
  const rina = users.find((u) => u.id === 'USR-01')!;
  const aisyah = users.find((u) => u.id === 'USR-ACCOUNTING')!;

  const sampleExp: Expense = {
    id: 'EXP-1',
    formNumber: 'RRK/DNA/OR/PST/2026/XII/001',
    type: 'Pengajuan Dana',
    date: '2026-12-13',
    time: '09:00',
    requester: 'Abdullah',
    division: 'Outlet / Restoran',
    title: 'Operasional',
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Gas', coa: '6101', qty: 1, price: 200000 }],
    approvalChain: [{ layer: 1, role: 'Supervisor / Manager', status: 'Pending' }]
  };

  assert.equal(canUserApproveLayer(abdullah, sampleExp, 'Supervisor / Manager', sampleExp.approvalChain[0], users), false);
  assert.equal(canUserApproveLayer(abdurrahman, sampleExp, 'Supervisor / Manager', sampleExp.approvalChain[0], users), false); // different dept without directSupervisorId
  assert.equal(canUserDisburse(rina), true);
  assert.equal(canUserDisburse(abdullah), false);
  assert.equal(
    canUserDisburse({
      id: 'USR-FIN-GM',
      name: 'Tri Cahyono',
      email: 'tricahyono@rajarasakuliner.co.id',
      pin: '123456',
      position: 'General Manager',
      department: 'Finance & Accounting',
      role: 'approver',
      allowedUnits: [],
      allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
      allowedPolicyMenus: []
    }),
    false
  );
  assert.equal(isStaffAccountingUser(aisyah), true);
  assert.equal(isStaffAccountingUser(rina), false);
});

test('generateNextFormNumber increments cleanly and avoids duplicates', () => {
  const existing: Expense[] = [
    {
      id: 'E1',
      formNumber: 'RRK/DNA/OR/JAB/2026/XII/001',
      type: 'Pengajuan Dana',
      date: '2026-12-13',
      time: '09:00',
      requester: 'Abdullah',
      division: 'Outlet / Restoran',
      regional: 'Jabodetabek',
      title: 'Test',
      status: 'Menunggu Approval',
      disburseMethod: 'Cash',
      items: [],
      approvalChain: []
    }
  ];
  const next = generateNextFormNumber('Pengajuan Dana', 'Outlet / Restoran', 'Jabodetabek', existing, new Date('2026-12-13T10:00:00'));
  assert.equal(next, 'RRK/DNA/OR/JAB/2026/XII/002');
});

test('exportExpensesCSVContent neutralizes formula injection prefixes', () => {
  const csv = exportExpensesCSVContent([
    {
      id: 'E1',
      formNumber: 'RRK/DNA/OR/PST/2026/XII/001',
      type: 'Pengajuan Dana',
      date: '2026-12-13',
      time: '09:00',
      requester: '=CMD()',
      division: 'Outlet / Restoran',
      title: '+Malicious',
      status: 'Menunggu Approval',
      disburseMethod: 'Transfer',
      items: [{ desc: 'Item', coa: '6101', qty: 1, price: 100000 }],
      approvalChain: []
    }
  ]);
  assert.ok(csv.includes(`"'=CMD()"`));
  assert.ok(csv.includes(`"'+Malicious"`));
});

test('no-GM divisions route SPV -> Manager for CREM and mandatory Manager -> Direktur when SPV & GM are absent', () => {
  const permDefaults = { allowedUnits: [], allowedNavMenus: [], allowedPolicyMenus: [] };
  const spvCrem = {
    id: 'USR-CREM-SPV',
    name: 'Gilang Permana',
    email: 'gilang@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Supervisor',
    department: 'CREM',
    role: 'approver' as const,
    ...permDefaults
  };
  const mgrCrem = {
    id: 'USR-CREM-MGR',
    name: 'Budi Santoso',
    email: 'budi.crem@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'CREM',
    role: 'approver' as const,
    ...permDefaults
  };
  const adminCrem = {
    id: 'USR-CREM-ADMIN',
    name: 'Bobby Kurnia',
    email: 'bobby@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff Admin',
    department: 'CREM',
    role: 'staff' as const,
    directSupervisorId: 'USR-CREM-SPV',
    ...permDefaults
  };
  const mgrNoSpv = {
    id: 'USR-IT-MGR',
    name: 'Dewi Anggraini',
    email: 'dewi.it@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'IT & Sistem',
    role: 'approver' as const,
    ...permDefaults
  };
  const staffNoSpv = {
    id: 'USR-IT-STAFF',
    name: 'Andi Pratama',
    email: 'andi.it@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff',
    department: 'IT & Sistem',
    role: 'staff' as const,
    directSupervisorId: 'USR-IT-MGR',
    ...permDefaults
  };

  const users = [...structuredClone(DEFAULT_USERS), spvCrem, mgrCrem, adminCrem, mgrNoSpv, staffNoSpv];

  // 1. Admin CREM (SPV + Manager, no GM) Rp 222.220 or Rp 15jt (0-25jt) -> SPV (L1) -> Manager (L2)
  const cremSmall = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 15000000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'CREM',
    isTaxBorneByCompany: false,
    requesterName: 'Bobby Kurnia',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(cremSmall.length, 2);
  assert.equal(cremSmall[0].assignedUserId, 'USR-CREM-SPV');
  assert.equal(cremSmall[1].assignedUserId, 'USR-CREM-MGR');

  // 2. Admin CREM > 25jt -> SPV -> Manager -> Direktur
  const cremLarge = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 30000000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'CREM',
    isTaxBorneByCompany: false,
    requesterName: 'Bobby Kurnia',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(cremLarge.length, 3);
  assert.equal(cremLarge[0].assignedUserId, 'USR-CREM-SPV');
  assert.equal(cremLarge[1].assignedUserId, 'USR-CREM-MGR');
  assert.ok(cremLarge[2].role.includes('Direktur'));

  // 3. Staff in division WITHOUT SPV & WITHOUT GM (IT & Sistem) Rp 222.220 -> Manager (L1) -> Direktur (L2 wajib)
  const noSpvNoGm = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 222220,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'IT & Sistem',
    isTaxBorneByCompany: false,
    requesterName: 'Andi Pratama',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(noSpvNoGm.length, 2);
  assert.equal(noSpvNoGm[0].assignedUserId, 'USR-IT-MGR');
  assert.ok(noSpvNoGm[1].role.includes('Direktur'));

  // 4. SPV CREM submitting Rp 500.000 -> Manager (L1) -> Direktur (L2)
  const spvSubmits = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 500000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'CREM',
    isTaxBorneByCompany: false,
    requesterName: 'Gilang Permana',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(spvSubmits.length, 2);
  assert.equal(spvSubmits[0].assignedUserId, 'USR-CREM-MGR');
  assert.ok(spvSubmits[1].role.includes('Direktur'));

  // 5. Custom division rule with default GM placeholder still routes SPV -> Manager for CREM
  const customRuleCrem = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 222220,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'CREM',
    isTaxBorneByCompany: false,
    requesterName: 'Bobby Kurnia',
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [
      {
        division: 'CREM',
        layers: [
          { role: 'Supervisor / Manager', assignedUserId: '', minAmount: 0 },
          { role: 'General Manager', assignedUserId: '', minAmount: 10000000 },
          { role: 'Direktur Bagian', assignedUserId: '', minAmount: 25000000 }
        ]
      }
    ],
    divisionStructure: {}
  });
  assert.equal(customRuleCrem.length, 2);
  assert.equal(customRuleCrem[0].assignedUserId, 'USR-CREM-SPV');
  assert.equal(customRuleCrem[1].assignedUserId, 'USR-CREM-MGR');

  // 6. Layer 2 generic 'Manager' approves even when requester's directSupervisorId points to SPV
  const expGenericMgr: Expense = {
    id: 'EXP-CREM-1',
    formNumber: 'RRK/DNA/CRE/PST/2026/XII/003',
    type: 'Pengajuan Dana',
    date: '2026-12-14',
    time: '04:52',
    requester: 'Bobby Kurnia',
    division: 'CREM',
    title: 'Operasional CREM',
    status: 'Menunggu Approval',
    disburseMethod: 'Cash',
    items: [{ desc: 'Item', coa: '5101', qty: 1, price: 222220 }],
    approvalChain: [
      { layer: 1, role: 'Supervisor', tier: 1, assignedUserId: 'USR-CREM-SPV', assignedUserName: 'Gilang Permana', status: 'Approved' },
      { layer: 2, role: 'Manager', tier: 1, assignedUserId: '', assignedUserName: '', status: 'Pending' }
    ]
  };
  assert.equal(canUserApproveLayer(spvCrem, expGenericMgr, 'Manager', expGenericMgr.approvalChain[1], users), false);
  assert.equal(canUserApproveLayer(mgrCrem, expGenericMgr, 'Manager', expGenericMgr.approvalChain[1], users), true);
});

test('buildScopedNotifications isolates notifications by division and export CSV includes attachment/proof/LPJ metadata', () => {
  const permDefaults = { allowedUnits: [], allowedNavMenus: [], allowedPolicyMenus: [] };
  const adminCrem = {
    id: 'USR-CREM-ADMIN',
    name: 'Bobby Kurnia',
    email: 'bobby@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Admin CREM',
    department: 'CREM',
    role: 'staff' as const,
    ...permDefaults
  };
  const spvCrem = {
    id: 'USR-CREM-SPV',
    name: 'Gilang Permana',
    email: 'gilang@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Supervisor',
    department: 'CREM',
    role: 'approver' as const,
    ...permDefaults
  };
  const users = [...structuredClone(DEFAULT_USERS), adminCrem, spvCrem];
  const financeUser = users.find((u) => u.id === 'USR-01')!;

  const cremPending: Expense = {
    id: 'EXP-CREM-P',
    formNumber: 'RRK/DNA/CRE/PST/2026/XII/010',
    type: 'Pengajuan Dana',
    date: '2026-12-14',
    time: '09:00',
    requester: 'Bobby Kurnia',
    division: 'CREM',
    title: 'Operasional CREM',
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    attachment: 'invoice_crem.pdf',
    items: [{ desc: 'Item', coa: '5101', qty: 1, price: 300000 }],
    approvalChain: [{ layer: 1, role: 'Supervisor', tier: 1, assignedUserId: 'USR-CREM-SPV', assignedUserName: 'Gilang Permana', status: 'Pending' }]
  };

  const outletReady: Expense = {
    id: 'EXP-OUTLET-R',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/011',
    type: 'Pengajuan Dana',
    date: '2026-12-14',
    time: '10:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    title: 'Gas Outlet',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Gas', coa: '6101', qty: 1, price: 500000 }],
    approvalChain: [{ layer: 1, role: 'Supervisor', tier: 1, status: 'Approved' }]
  };

  const tchcDisbursed: Expense = {
    id: 'EXP-TCHC-D',
    formNumber: 'RRK/DNA/TCH/PST/2026/XII/012',
    type: 'Pengajuan Dana',
    date: '2026-12-14',
    time: '11:00',
    requester: 'Other Staff',
    division: 'TCHC',
    title: 'Pelatihan TCHC',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    disburseRef: 'TRF-9988',
    transferProofFile: 'bukti_tf_tchc.jpg',
    lpjStatus: 'Belum Dikirim',
    lpjFile: 'lpj_tchc.pdf',
    items: [{ desc: 'Training', coa: '6401', qty: 1, price: 1000000 }],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }]
  };

  const allExpenses = [cremPending, outletReady, tchcDisbursed];

  // CREM users only see CREM notifications (never Outlet / TCHC)
  const cremAdminNotifs = buildScopedNotifications(allExpenses, adminCrem, users);
  assert.equal(cremAdminNotifs.length, 1);
  assert.equal(cremAdminNotifs[0].exp.id, 'EXP-CREM-P');

  const cremSpvNotifs = buildScopedNotifications(allExpenses, spvCrem, users);
  assert.equal(cremSpvNotifs.length, 1);
  assert.equal(cremSpvNotifs[0].category, 'Approval Anda');

  // Finance receives Siap Dicairkan for Outlet, not CREM Layer 1 pending approval
  const financeNotifs = buildScopedNotifications(allExpenses, financeUser, users);
  assert.equal(financeNotifs.length, 1);
  assert.equal(financeNotifs[0].exp.id, 'EXP-OUTLET-R');

  // CSV includes Lampiran, Bukti Transfer, and LPJ file info
  const csv = exportExpensesCSVContent(allExpenses);
  assert.ok(csv.includes('invoice_crem.pdf'));
  assert.ok(csv.includes('bukti_tf_tchc.jpg'));
  assert.ok(csv.includes('lpj_tchc.pdf'));
});

test('evaluatePerdinSopCompliance validates Uang Saku and Uang Makan only, ignoring Biaya Lain-lain', () => {
  const summary = { totalPocket: 125000, totalMeal: 330000, grandLimit: 455000 };

  // 1. Saku (125k) + Makan (330k) within SOP + Biaya Lain-lain (500k) -> NOT over limit
  const compliantWithOther = evaluatePerdinSopCompliance(
    [
      { desc: 'Uang Saku Perdin (Bogor-bandung)', qty: 1, price: 125000 },
      { desc: 'Uang Makan Perdin (Bogor-bandung)', qty: 1, price: 330000 },
      { desc: 'Biaya Lain-lain', qty: 1, price: 500000 }
    ],
    summary
  );
  assert.equal(compliantWithOther.sakuActual, 125000);
  assert.equal(compliantWithOther.makanActual, 330000);
  assert.equal(compliantWithOther.otherActual, 500000);
  assert.equal(compliantWithOther.isSakuOverLimit, false);
  assert.equal(compliantWithOther.isMakanOverLimit, false);
  assert.equal(compliantWithOther.isOverLimit, false);

  // 2. Uang Saku exceeds pocket limit -> IS over limit
  const overPocket = evaluatePerdinSopCompliance(
    [
      { desc: 'Uang Saku Perdin (Bogor-bandung)', qty: 1, price: 200000 },
      { desc: 'Uang Makan Perdin (Bogor-bandung)', qty: 1, price: 330000 }
    ],
    summary
  );
  assert.equal(overPocket.isSakuOverLimit, true);
  assert.equal(overPocket.isMakanOverLimit, false);
  assert.equal(overPocket.isOverLimit, true);

  // 3. Uang Makan exceeds meal limit -> IS over limit
  const overMeal = evaluatePerdinSopCompliance(
    [
      { desc: 'Uang Saku Perdin (Bogor-bandung)', qty: 1, price: 125000 },
      { desc: 'Uang Makan Perdin (Bogor-bandung)', qty: 1, price: 400000 }
    ],
    summary
  );
  assert.equal(overMeal.isSakuOverLimit, false);
  assert.equal(overMeal.isMakanOverLimit, true);
  assert.equal(overMeal.isOverLimit, true);
});

test('buildAutoReimburseFromLpjDeficit creates Siap Dicairkan reimburse for Finance on verified LPJ deficit and avoids duplicates', () => {
  const users = structuredClone(DEFAULT_USERS);
  const accountingUser = users.find((u) => u.id === 'USR-ACCOUNTING')!;
  const financeUser = users.find((u) => u.id === 'USR-01')!;

  const perdinExpense: Expense = {
    id: 'EXP-PDN-100',
    formNumber: 'RRK/PDN/OR/PST/2026/XII/010',
    type: 'Pengajuan Perjalanan Dinas',
    date: '2026-12-10',
    time: '09:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    regional: 'Pusat / Head Office',
    title: 'Kunjungan Outlet Bandung',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '8820192831',
    accountName: 'Siti Rahmawati',
    items: [
      { desc: 'Uang Saku Perdin (Bandung)', qty: 1, price: 125000, isTaxablePph: false, disbursed: true },
      { desc: 'Uang Makan Perdin (Bandung)', qty: 1, price: 330000, isTaxablePph: false, disbursed: true }
    ],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }],
    lpjStatus: 'Menunggu Verifikasi Accounting',
    lpjFile: 'nota_perdin_bandung.pdf',
    lpjRealizedAmount: 655000
  };

  assert.equal(getDisbursedNetAmount(perdinExpense), 455000);

  // No deficit -> returns null
  const noDeficit = buildAutoReimburseFromLpjDeficit({
    originalExpense: perdinExpense,
    verifiedRealizedAmount: 455000,
    accountingUser,
    existingExpenses: [perdinExpense]
  });
  assert.equal(noDeficit, null);

  // Deficit Rp 200.000 -> auto-generates Reimburse with status Siap Dicairkan
  const result = buildAutoReimburseFromLpjDeficit({
    originalExpense: perdinExpense,
    verifiedRealizedAmount: 655000,
    accountingUser,
    existingExpenses: [perdinExpense],
    now: new Date('2026-12-14T10:30:00')
  });
  assert.ok(result);
  assert.equal(result.disbursedAmount, 455000);
  assert.equal(result.deficit, 200000);
  assert.equal(result.reimburseExpense.status, 'Siap Dicairkan');
  assert.equal(result.reimburseExpense.isReimburse, true);
  assert.equal(result.reimburseExpense.reimburseSourceExpenseId, perdinExpense.id);
  assert.equal(result.reimburseExpense.reimburseSourceFormNumber, perdinExpense.formNumber);
  assert.match(result.reimburseExpense.formNumber, /^RRK\/RMB\//);
  assert.equal(calculateExpenseTotals(result.reimburseExpense).net, 200000);
  assert.equal(result.reimburseExpense.lpjStatus, 'Disetujui Accounting');

  // Finance receives notification for Reimburse Siap Cair, and it does NOT trigger LPJ Menggantung
  const finNotifs = buildScopedNotifications([result.reimburseExpense], financeUser, users);
  assert.equal(finNotifs.length, 1);
  assert.equal(finNotifs[0].category, 'Reimburse LPJ (Siap Cair)');

  // Even after Finance disburses the reimburse, it never triggers a new LPJ alert or nested auto-reimburse
  const disbursedReimburse: Expense = { ...result.reimburseExpense, status: 'Dicairkan' };
  const postDisburseNotifs = buildScopedNotifications([disbursedReimburse], financeUser, users);
  assert.equal(postDisburseNotifs.length, 0);
  assert.equal(
    buildAutoReimburseFromLpjDeficit({
      originalExpense: disbursedReimburse,
      verifiedRealizedAmount: 300000,
      accountingUser,
      existingExpenses: [perdinExpense, disbursedReimburse]
    }),
    null
  );
});

test('Super Admin Maker-Releaser governance seeds Putera as Releaser and Muhammad Arifin as Maker, queues Maker edits, and prevents last-releaser removal', () => {
  // 1. Simulate existing cloud user list with Iksan Saputra (putera@) and without Muhammad Arifin
  const cloudUsers: UserAccount[] = [
    {
      id: 'USR-CLOUD-PUTERA',
      name: 'Iksan Saputra',
      email: 'putera@rajarasakuliner.co.id',
      pin: '123456',
      position: 'Supervisor',
      department: 'Finance & Accounting',
      role: 'approver',
      allowedUnits: ['Pengajuan Dana'],
      allowedNavMenus: ['dashboard'],
      allowedPolicyMenus: []
    },
    ...structuredClone(DEFAULT_USERS).filter((u) => !u.id.startsWith('USR-SA-'))
  ];

  const seeded = ensureSuperAdminAccounts(cloudUsers, undefined);
  assert.equal(seeded.superAdminSettings.requireMakerReleaser, true);
  assert.equal(seeded.superAdminSettings._defaultsSeeded, true);

  const putera = seeded.users.find((u) => u.id === 'USR-CLOUD-PUTERA')!;
  const arifin = seeded.users.find((u) => u.name === 'Muhammad Arifin')!;
  assert.ok(putera);
  assert.ok(arifin);
  assert.equal(getSuperAdminRole(putera), 'releaser');
  assert.equal(putera.position, 'Supervisor'); // preserves operational position
  assert.ok(putera.allowedPolicyMenus.includes('users'));
  assert.equal(getSuperAdminRole(arifin), 'maker');
  assert.equal(isSuperAdmin(arifin), true);
  assert.ok(arifin.allowedPolicyMenus.includes('users'));
  assert.ok(arifin.allowedPolicyMenus.includes('matrix'));

  // 2. Subsequent ensureSuperAdminAccounts respects manual overrides when _defaultsSeeded is true
  const reseeded = ensureSuperAdminAccounts(
    seeded.users.map((u) => (u.id === arifin.id ? { ...u, superAdminRole: 'none' as const } : u)),
    seeded.superAdminSettings
  );
  assert.equal(getSuperAdminRole(reseeded.users.find((u) => u.id === arifin.id)!), 'none');

  // 3. Maker MUST queue changes; Releaser can apply directly & release Maker's pending request
  assert.equal(mustQueueUserAccessChange(arifin, seeded.superAdminSettings, seeded.users), true);
  assert.equal(mustQueueUserAccessChange(putera, seeded.superAdminSettings, seeded.users), false);

  const pendingReq: PendingUserAccessChange = {
    id: 'UAC-1',
    action: 'TOGGLE_USER_PERMISSION',
    summary: 'Aktifkan Pencairan untuk Siti',
    targetUserId: 'USR-07',
    targetUserName: 'Siti Rahmawati',
    payload: { userId: 'USR-07', key: 'allowedNavMenus', itemVal: 'disbursement', checked: true },
    makerUserId: arifin.id,
    makerName: arifin.name,
    createdAt: '14 Des 2026, 09:00',
    status: 'Pending'
  };

  assert.equal(canUserReleaseAccessChange(arifin, pendingReq), false);
  assert.equal(canUserReleaseAccessChange(putera, pendingReq), true);
  assert.equal(
    canUserReleaseAccessChange(putera, { ...pendingReq, makerUserId: putera.id }),
    false
  ); // never self-release

  // 4. Applying Maker's queued change upon Releaser approval updates Siti's permission
  const applied = applyUserAccessChange({
    users: seeded.users,
    superAdminSettings: seeded.superAdminSettings,
    action: pendingReq.action,
    payload: pendingReq.payload
  });
  assert.equal(applied.ok, true);
  const sitiAfter = applied.users.find((u) => u.id === 'USR-07')!;
  assert.ok(sitiAfter.allowedNavMenus.includes('disbursement'));

  // 5. Cannot remove the last Super Admin Releaser while Maker-Releaser is required
  const demoteLastReleaser = applyUserAccessChange({
    users: seeded.users,
    superAdminSettings: seeded.superAdminSettings,
    action: 'UPDATE_SUPER_ADMIN_ROLE',
    payload: { userId: putera.id, superAdminRole: 'none' }
  });
  assert.equal(demoteLastReleaser.ok, false);

  // 6. Can promote another user to Maker/Releaser in settings
  const promoteRes = applyUserAccessChange({
    users: seeded.users,
    superAdminSettings: seeded.superAdminSettings,
    action: 'UPDATE_SUPER_ADMIN_ROLE',
    payload: { userId: 'USR-01', superAdminRole: 'releaser' }
  });
  assert.equal(promoteRes.ok, true);
  assert.equal(getSuperAdminRole(promoteRes.users.find((u) => u.id === 'USR-01')!), 'releaser');
});

test('Feature 1 & 6: buildDuplicateExpenseDraft copies core fields clean & applyExpenseEditAndResetApproval resets full approval to Pending', () => {
  const users = structuredClone(DEFAULT_USERS);
  const putera = users.find((u) => u.email === 'putera@rajarasakuliner.co.id')!;
  const source: Expense = {
    id: 'EXP-EDIT-1',
    formNumber: 'RRK/DNA/OP/JAB/2026/XII/010',
    type: 'Pengajuan Dana',
    date: '2026-12-10',
    time: '09:30',
    requester: 'Siti Rahmawati',
    beneficiaryId: 'USR-07',
    beneficiaryName: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    subDivision: 'Cabang Bekasi',
    regional: 'Jabodetabek',
    title: 'Operasional Outlet Bekasi',
    isUrgent: false,
    isTaxBorneByCompany: false,
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '8820192831',
    accountName: 'Siti Rahmawati',
    hasPpn: false,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    attachment: 'invoice_lama.pdf',
    items: [
      { desc: 'Gas 12kg', qty: 10, price: 215000, isTaxablePph: false, disbursed: true }
    ],
    approvalChain: [
      {
        layer: 1,
        role: 'Manager',
        tier: 1,
        assignedUserId: 'USR-ABDURRAHMAN',
        assignedUserName: 'Abdurrahman',
        status: 'Approved',
        approver: 'Abdurrahman',
        timestamp: '10 Des 2026, 10:00',
        note: 'OK'
      },
      {
        layer: 2,
        role: 'General Manager',
        tier: 2,
        assignedUserId: 'USR-IBNU',
        assignedUserName: "Ibnu Mas'ud",
        status: 'Approved',
        approver: "Ibnu Mas'ud",
        timestamp: '10 Des 2026, 11:00',
        note: 'Acc GM'
      }
    ],
    disbursementLogs: [],
    lpjStatus: 'Belum Dikirim',
    lpjMessages: []
  };

  // Feature 1: Duplicate draft preserves items, dept, sub-div, regional, beneficiary & bank while resetting runtime status
  const draft = buildDuplicateExpenseDraft(source, new Date('2026-12-15T10:20:00'));
  assert.equal(draft.division, 'Outlet / Restoran');
  assert.equal(draft.subDivision, 'Cabang Bekasi');
  assert.equal(draft.regional, 'Jabodetabek');
  assert.equal(draft.bank, 'BCA');
  assert.equal(draft.accountNumber, '8820192831');
  assert.equal(draft.beneficiaryName, 'Siti Rahmawati');
  assert.equal(draft.items?.length, 1);
  assert.equal(draft.items?.[0].disbursed, false);
  assert.equal(draft.formNumber, undefined);

  // Feature 6: Edit full-approved submission -> resets status & all approval layers back to Pending
  const edited = applyExpenseEditAndResetApproval({
    original: source,
    updates: {
      title: 'Operasional Outlet Bekasi (Revisi Qty)',
      items: [{ desc: 'Gas 12kg', qty: 12, price: 215000, isTaxablePph: false, disbursed: false }]
    },
    editor: putera,
    users,
    activeUser: putera,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {},
    now: new Date('2026-12-15T11:00:00')
  });

  assert.equal(edited.status, 'Menunggu Approval');
  assert.equal(edited.editCount, 1);
  assert.equal(edited.lastEditedBy, putera.name);
  assert.ok(edited.approvalChain.length >= 1);
  assert.equal(edited.approvalChain.every((s) => s.status === 'Pending' && !s.approver), true);
  assert.equal(edited.items[0].disbursed, false);
});

test('Feature 2 & 3: buildExportTabularMatrix splits multi-item rows horizontally, getExportTargetExpenses tracks active tab filters, and generateXlsxBytes produces valid OOXML workbook', async () => {
  const list: Expense[] = [
    {
      id: 'EXP-XLS-1',
      formNumber: 'RRK/DNA/OP/PST/2026/XII/101',
      type: 'Pengajuan Dana',
      date: '2026-12-15',
      time: '09:15',
      requester: 'Siti Rahmawati',
      division: 'Outlet / Restoran',
      subDivision: 'Cabang Bekasi',
      regional: 'Jabodetabek',
      title: 'Kebutuhan Mingguan',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Dicairkan',
      disburseMethod: 'Transfer',
      bank: 'BCA',
      accountNumber: '123456',
      accountName: 'Siti Rahmawati',
      hasPpn: false,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'Barang A', qty: 2, price: 50000, isTaxablePph: false, disbursed: true },
        { desc: 'Barang B', qty: 3, price: 25000, isTaxablePph: false, disbursed: true }
      ],
      approvalChain: [],
      disbursementLogs: [],
      lpjStatus: 'Menunggu Verifikasi Accounting',
      lpjRealizedAmount: 150000,
      lpjRefundAmount: 25000,
      lpjRefundProofFile: 'bukti_balik.jpg',
      lpjMessages: []
    },
    {
      id: 'EXP-XLS-2',
      formNumber: 'RRK/PDN/OP/PST/2026/XII/102',
      type: 'Pengajuan Perjalanan Dinas',
      date: '2026-12-15',
      time: '14:30',
      requester: 'Abdullah',
      division: 'Outlet / Restoran',
      regional: 'Jawa Barat',
      title: 'Dinas Bandung',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Menunggu Approval',
      disburseMethod: 'Transfer',
      bank: 'BRI',
      accountNumber: '998877',
      accountName: 'Abdullah',
      hasPpn: false,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'Uang Saku Perdin', qty: 1, price: 125000, isTaxablePph: false },
        { desc: 'Tiket Kereta Argo Parahyangan', qty: 1, price: 0, isTaxablePph: false, noNominalFinance: true, financeBookingCategory: 'Kereta' },
        { desc: 'Hotel 1 Malam', qty: 1, price: 0, isTaxablePph: false, noNominalFinance: true, financeBookingCategory: 'Penginapan / Hotel' }
      ],
      approvalChain: [],
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: []
    }
  ];

  const matrix = buildExportTabularMatrix(list);
  assert.equal(matrix.maxItems, 3);
  assert.equal(matrix.headers.some((h) => h.startsWith('Item 1 -')), false);
  assert.ok(matrix.headers.includes('Item Ke'));
  assert.ok(matrix.headers.includes('Deskripsi Item'));
  assert.ok(matrix.headers.includes('Subtotal Item (Rp)'));
  assert.ok(matrix.headers.includes('Keterangan Item'));
  // 2 items on EXP-XLS-1 + 3 items on EXP-XLS-2 = 5 rows total
  assert.equal(matrix.rows.length, 5);
  assert.equal(matrix.itemDetailRows.length, 5);
  assert.equal(matrix.totalsRow.length, matrix.headers.length);

  const itemDescIdx = matrix.headers.indexOf('Deskripsi Item');
  const itemNoteIdx = matrix.headers.indexOf('Keterangan Item');
  const itemSubIdx = matrix.headers.indexOf('Subtotal Item (Rp)');
  const totalBersihIdx = matrix.headers.indexOf('Total Bersih (Rp)');
  assert.equal(matrix.rows[1][itemDescIdx], 'Barang B');
  assert.equal(matrix.rows[1][itemSubIdx], 75000);
  // Document-level aggregate placed on first row of expense only (no double counting)
  assert.equal(matrix.rows[0][totalBersihIdx], 175000);
  assert.equal(matrix.rows[1][totalBersihIdx], '');
  assert.match(String(matrix.rows[3][itemNoteIdx]), /Diproses Finance/);
  assert.equal(matrix.totalsRow[itemSubIdx], 300000);
  assert.equal(matrix.totalsRow[totalBersihIdx], 300000);

  // Filter target scoping per active tab
  assert.equal(getExportTargetExpenses({ filteredExpenses: list, effectiveTab: 'approval' }).length, 1);
  assert.equal(getExportTargetExpenses({ filteredExpenses: list, effectiveTab: 'lpj-monitor', filterLpjMode: 'MENUNGGU_VERIF' }).length, 1);
  assert.equal(getExportTargetExpenses({ filteredExpenses: list, effectiveTab: 'reports' }).length, 2);

  // Genuine OOXML .xlsx generation starts with PK ZIP header
  const bytes = await generateXlsxBytes([
    { name: 'Rekap', rows: [matrix.headers, ...matrix.rows, matrix.totalsRow], headerRowIndex: 0 },
    { name: 'Rincian Per Item', rows: [matrix.itemDetailHeaders, ...matrix.itemDetailRows], headerRowIndex: 0 }
  ]);
  assert.equal(bytes[0], 0x50); // 'P'
  assert.equal(bytes[1], 0x4b); // 'K'
  assert.ok(bytes.length > 500);
});

test('Feature 4: Perdin penginapan & transportasi tanpa nominal (diproses Finance) stays Rp 0 without triggering SOP over-limit', () => {
  const compliance = evaluatePerdinSopCompliance(
    [
      { desc: 'Uang Saku Perdin', qty: 1, price: 125000 },
      { desc: 'Uang Makan Perdin', qty: 1, price: 330000 },
      { desc: 'Penginapan / Hotel (Diproses Finance)', qty: 1, price: 0, noNominalFinance: true },
      { desc: 'Tiket Pesawat / Kereta (Diproses Finance)', qty: 1, price: 0, noNominalFinance: true },
      { desc: 'Ojek Online / Transport Lokal (Diproses Finance)', qty: 2, price: 0, noNominalFinance: true }
    ],
    { totalPocket: 125000, totalMeal: 330000, grandLimit: 455000 }
  );

  assert.equal(compliance.sakuActual, 125000);
  assert.equal(compliance.makanActual, 330000);
  assert.equal(compliance.otherActual, 0);
  assert.equal(compliance.isOverLimit, false);
});

test('Feature 7: calculateLpjSettlement automatically computes surplus refund & requires transfer proof for Pengajuan Dana & Perdin', () => {
  const danaRefund = calculateLpjSettlement({
    unitType: 'Pengajuan Dana',
    disbursedAmount: 2000000,
    realizedAmount: 1650000
  });
  assert.equal(danaRefund.settlementType, 'refund');
  assert.equal(danaRefund.refundAmount, 350000);
  assert.equal(danaRefund.deficit, 0);
  assert.equal(danaRefund.requiresRefundProof, true);

  const perdinRefund = calculateLpjSettlement({
    unitType: 'Pengajuan Perjalanan Dinas',
    disbursedAmount: 1500000,
    realizedAmount: 1200000
  });
  assert.equal(perdinRefund.settlementType, 'refund');
  assert.equal(perdinRefund.refundAmount, 300000);
  assert.equal(perdinRefund.requiresRefundProof, true);

  const deficitCase = calculateLpjSettlement({
    unitType: 'Pengajuan Dana',
    disbursedAmount: 1000000,
    realizedAmount: 1350000
  });
  assert.equal(deficitCase.settlementType, 'deficit');
  assert.equal(deficitCase.deficit, 350000);
  assert.equal(deficitCase.refundAmount, 0);
  assert.equal(deficitCase.requiresRefundProof, false);
});

test('Feature 8: Sub-Divisi routes approval lines to branch-specific Manager & applies subDivision access changes cleanly', () => {
  const baseUsers = structuredClone(DEFAULT_USERS);
  const branchMgrA: UserAccount = {
    id: 'USR-MGR-BKS',
    name: 'Manager Bekasi',
    email: 'mgr.bekasi@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Outlet / Restoran',
    subDivision: 'Cabang Bekasi',
    role: 'approver',
    allowedUnits: ['Pengajuan Dana'],
    allowedNavMenus: ['dashboard', 'approval'],
    allowedPolicyMenus: []
  };
  const branchMgrB: UserAccount = {
    id: 'USR-MGR-BDG',
    name: 'Manager Bandung',
    email: 'mgr.bandung@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Outlet / Restoran',
    subDivision: 'Cabang Bandung',
    role: 'approver',
    allowedUnits: ['Pengajuan Dana'],
    allowedNavMenus: ['dashboard', 'approval'],
    allowedPolicyMenus: []
  };
  const usersWithBranches = [...baseUsers, branchMgrA, branchMgrB];

  const subKeyBks = makeSubDivisionKey('Outlet / Restoran', 'Cabang Bekasi');
  const chainBks = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 2000000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Outlet / Restoran',
    subDivision: 'Cabang Bekasi',
    isTaxBorneByCompany: false,
    requesterName: 'Siti Rahmawati',
    users: usersWithBranches,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {},
    subDivisionStructures: {
      [subKeyBks]: { spv: 'no', manager: 'auto', managerUserId: 'USR-MGR-BKS', gm: 'none', onNoDistinct: 'always' }
    }
  });

  assert.equal(chainBks[0].assignedUserId, 'USR-MGR-BKS');
  assert.equal(chainBks[0].assignedUserName, 'Manager Bekasi');

  const subUpd = applyUserAccessChange({
    users: usersWithBranches,
    superAdminSettings: { requireMakerReleaser: true, _defaultsSeeded: true },
    action: 'UPDATE_USER_FIELD',
    payload: { userId: 'USR-07', field: 'subDivision', value: 'Cabang Bekasi' }
  });
  assert.equal(subUpd.ok, true);
  assert.equal(subUpd.users.find((u) => u.id === 'USR-07')?.subDivision, 'Cabang Bekasi');
});

test('Feature 9: isExpenseVisibleToUser hides non-Finance submissions across outside divisions while Finance & assigned approvers retain access', () => {
  const users = structuredClone(DEFAULT_USERS);
  const nonFinanceStaff = users.find((u) => u.id === 'USR-07')!; // Outlet / Restoran, superAdminRole: 'none'
  const opsStaff: UserAccount = {
    id: 'USR-OPS-STAFF',
    name: 'Staff Operasional',
    email: 'ops.staff@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff',
    department: 'Operasional Pusat',
    role: 'staff',
    superAdminRole: 'none',
    allowedUnits: ['Pengajuan Dana'],
    allowedNavMenus: ['dashboard', 'all'],
    allowedPolicyMenus: []
  };
  const financeUser = users.find((u) => u.id === 'USR-01')!; // Finance & Accounting
  const opsManager = users.find((u) => u.id === 'USR-ABDURRAHMAN')!; // Assigned approver

  const outletExpense: Expense = {
    id: 'EXP-PRIV-1',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/222',
    type: 'Pengajuan Dana',
    date: '2026-12-15',
    time: '08:45',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    regional: 'Jabodetabek',
    title: 'Kas Operasional Outlet',
    isUrgent: false,
    isTaxBorneByCompany: false,
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '112233',
    accountName: 'Siti Rahmawati',
    hasPpn: false,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    items: [{ desc: 'Gas', qty: 1, price: 200000, isTaxablePph: false }],
    approvalChain: [
      { layer: 1, role: 'Manager', tier: 1, assignedUserId: opsManager.id, assignedUserName: opsManager.name, status: 'Pending' }
    ],
    disbursementLogs: [],
    lpjStatus: 'Belum Dikirim',
    lpjMessages: []
  };

  assert.equal(isExpenseVisibleToUser(outletExpense, nonFinanceStaff, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(isExpenseVisibleToUser(outletExpense, financeUser, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(isExpenseVisibleToUser(outletExpense, opsStaff, users, DEFAULT_DIVISION_VISIBILITY), false);
  assert.equal(isExpenseVisibleToUser(outletExpense, opsManager, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(
    isExpenseVisibleToUser(outletExpense, opsStaff, users, { ...DEFAULT_DIVISION_VISIBILITY, isolateNonFinanceDivisions: false }),
    true
  );
});

test('Feature 5: detectDesktopNotificationEvents triggers WA-style events for new submissions, incoming approval queue, and Accounting LPJ verification', () => {
  const users = structuredClone(DEFAULT_USERS);
  const accountingUser = users.find((u) => u.id === 'USR-ACCOUNTING')!;
  const managerUser = users.find((u) => u.id === 'USR-ABDURRAHMAN')!;

  const newPendingExp: Expense = {
    id: 'EXP-PUSH-1',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/301',
    type: 'Pengajuan Dana',
    date: '2026-12-15',
    time: '09:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    regional: 'Jabodetabek',
    title: 'Pembelian Perlengkapan Outlet',
    isUrgent: false,
    isTaxBorneByCompany: false,
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '123456',
    accountName: 'Siti Rahmawati',
    hasPpn: false,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    items: [{ desc: 'Rak Stainless', qty: 1, price: 950000, isTaxablePph: false }],
    approvalChain: [
      { layer: 1, role: 'Manager', tier: 1, assignedUserId: managerUser.id, assignedUserName: managerUser.name, status: 'Pending' }
    ],
    disbursementLogs: [],
    lpjStatus: 'Belum Dikirim',
    lpjMessages: []
  };

  const mgrEvents = detectDesktopNotificationEvents({
    prevExpenses: [],
    nextExpenses: [newPendingExp],
    activeUser: managerUser,
    allUsers: users,
    divisionVisibility: DEFAULT_DIVISION_VISIBILITY
  });
  assert.equal(mgrEvents.some((ev) => ev.kind === 'approval_queue'), true);

  const prevDisbursed: Expense = {
    ...newPendingExp,
    id: 'EXP-PUSH-2',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/302',
    status: 'Dicairkan',
    lpjStatus: 'Belum Dikirim'
  };
  const nextLpjVerif: Expense = {
    ...prevDisbursed,
    lpjStatus: 'Menunggu Verifikasi Accounting',
    lpjSubmittedDate: '15 Des 2026, 10:00',
    lpjRealizedAmount: 900000
  };
  const accEvents = detectDesktopNotificationEvents({
    prevExpenses: [prevDisbursed],
    nextExpenses: [nextLpjVerif],
    activeUser: accountingUser,
    allUsers: users,
    divisionVisibility: DEFAULT_DIVISION_VISIBILITY
  });
  assert.equal(accEvents.some((ev) => ev.kind === 'lpj_accounting'), true);
});

test('Batch Disbursement & Finance Hold process multi-select payments and hold follow-up cleanly', () => {
  const users = structuredClone(DEFAULT_USERS);
  const financeUser = users.find((u) => u.id === 'USR-01')!;
  const readyA: Expense = {
    id: 'EXP-BD-1',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/401',
    type: 'Pengajuan Dana',
    date: '2026-12-15',
    time: '09:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    title: 'Dana A',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Gas', qty: 2, price: 200000, isTaxablePph: false }],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }]
  };
  const readyB: Expense = {
    ...readyA,
    id: 'EXP-BD-2',
    formNumber: 'RRK/DNA/OR/JAB/2026/XII/402',
    title: 'Dana B'
  };

  // Batch Hold Finance
  const heldResult = applyFinanceHoldToExpenses({
    expenses: [readyA, readyB],
    targetIds: new Set(['EXP-BD-1']),
    reason: 'Invoice vendor kurang jelas',
    actorName: financeUser.name,
    timestamp: '15 Des 2026, 10:00'
  });
  assert.equal(heldResult.nextExpenses[0].status, 'Hold Finance');
  assert.equal(heldResult.nextExpenses[0].holdReason, 'Invoice vendor kurang jelas');
  assert.equal(heldResult.nextExpenses[1].status, 'Siap Dicairkan');

  // Requester follow-up restores Siap Dicairkan
  const followedUp = applyRequesterHoldFollowUp({
    expense: heldResult.nextExpenses[0],
    note: 'Invoice sudah dilampirkan ulang',
    fileData: { fileName: 'invoice_revisi.pdf', dataUrl: 'data:image/png;base64,abc', pages: ['data:image/png;base64,abc'] },
    resolvedAt: '15 Des 2026, 10:30'
  });
  assert.equal(followedUp.status, 'Siap Dicairkan');
  assert.equal(followedUp.holdResponseNote, 'Invoice sudah dilampirkan ulang');

  // Release hold & batch disburse both
  const released = applyReleaseFinanceHold(heldResult.nextExpenses[0], '15 Des 2026, 10:15');
  assert.equal(released.status, 'Siap Dicairkan');

  const batchResult = applyBatchDisbursementToExpenses({
    expenses: [released, readyB],
    selectedIds: new Set(['EXP-BD-1', 'EXP-BD-2']),
    date: '2026-12-15',
    proof: { fileName: 'bukti_batch.jpg', dataUrl: 'data:image/jpeg;base64,xyz', pages: ['data:image/jpeg;base64,xyz'] }
  });
  assert.equal(batchResult.updatedDocs.length, 2);
  assert.equal(batchResult.nextExpenses.every((e) => e.status === 'Dicairkan' && e.transferProofFile === 'bukti_batch.jpg'), true);
});

test('Supplier Payment calculates additional fees & deductions, preserves duplicate fields, and aligns export matrix columns', () => {
  const additionalFees = [{ label: 'Biaya Pengiriman', amount: 150000 }];
  const deductions = [
    { label: 'Diskon', amount: 50000 },
    { label: 'Potongan Uang Muka Sebelumnya', amount: 500000 }
  ];
  const totals = calculateExpenseTotals({
    items: [{ desc: 'Daging Ayam 100kg', coa: '5101', qty: 100, price: 35000, isTaxablePph: false }],
    hasPpn: true,
    pphRate: 0,
    supplierAdditionalFees: additionalFees,
    supplierDeductions: deductions
  });

  // DPP = 3,500,000; PPN 11% = 385,000; + 150,000 - 550,000 = 3,485,000
  assert.equal(totals.dpp, 3500000);
  assert.equal(totals.ppn, 385000);
  assert.equal(totals.additionalFeesTotal, 150000);
  assert.equal(totals.deductionsTotal, 550000);
  assert.equal(totals.net, 3485000);

  const supplierExp: Expense = {
    id: 'EXP-SUP-1',
    formNumber: 'RRK/SUP/OP/PST/2026/XII/501',
    type: 'Pembayaran Supplier',
    date: '2026-12-15',
    time: '11:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    regional: 'Pusat / Head Office',
    title: 'Pembayaran Supplier Ayam',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '5544332211',
    accountName: 'PT Pangan Sejahtera',
    hasPpn: true,
    pphRate: 0,
    supplierName: 'PT Pangan Sejahtera',
    supplierPaymentType: 'Pelunasan',
    supplierAdditionalFees: additionalFees,
    supplierDeductions: deductions,
    items: [{ desc: 'Daging Ayam 100kg', coa: '5101', qty: 100, price: 35000, isTaxablePph: false }],
    approvalChain: []
  };

  const dup = buildDuplicateExpenseDraft(supplierExp, new Date('2026-12-16T08:00:00'));
  assert.equal(dup.supplierName, 'PT Pangan Sejahtera');
  assert.equal(dup.supplierPaymentType, 'Pelunasan');
  assert.equal(dup.supplierAdditionalFees?.[0]?.amount, 150000);
  assert.equal(dup.supplierDeductions?.length, 2);

  const matrix = buildExportTabularMatrix([supplierExp]);
  assert.equal(matrix.totalsRow.length, matrix.headers.length);
  assert.equal(matrix.rows[0].length, matrix.headers.length);
  const supIdx = matrix.headers.indexOf('Nama Pemasok');
  const payTypeIdx = matrix.headers.indexOf('Jenis Pembayaran Supplier');
  const feeIdx = matrix.headers.indexOf('Biaya Lainnya (Rp)');
  const dedIdx = matrix.headers.indexOf('Potongan Supplier (Rp)');
  assert.equal(matrix.rows[0][supIdx], 'PT Pangan Sejahtera');
  assert.equal(matrix.rows[0][payTypeIdx], 'Pelunasan');
  assert.equal(matrix.rows[0][feeIdx], 150000);
  assert.equal(matrix.rows[0][dedIdx], 550000);
});

test('Procurement Goods (Pengadaan Barang) delegates LPJ to Tim Finance with >5 multi-file Parsial/Bundle, Accounting per-batch verify, and Reject/Retur repurchase', () => {
  const users = structuredClone(DEFAULT_USERS);
  const requesterUser = users.find((u) => u.id === 'USR-07')!; // Siti Rahmawati (Outlet)
  const financeUser = users.find((u) => u.id === 'USR-01')!; // Rina Kartika (Finance)
  const accountingUser = users.find((u) => u.id === 'USR-ACCOUNTING')!; // Aisyah (Accounting)

  const procExp: Expense = {
    id: 'EXP-PROC-1',
    formNumber: 'RRK/PRB/OP/PST/2026/XII/601',
    type: 'Pengajuan Pengadaan Barang',
    date: '2026-12-15',
    time: '09:00',
    requester: requesterUser.name,
    division: requesterUser.department,
    title: 'Pengadaan Peralatan Dapur',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    items: [
      { desc: 'Kompor High Pressure', coa: '1301', qty: 2, price: 1500000, disbursed: true },
      { desc: 'Meja Stainless', coa: '1301', qty: 3, price: 1000000, disbursed: true }
    ],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }],
    lpjStatus: 'Belum Dikirim'
  };

  // LPJ ownership is Finance only for Pengadaan Barang (NOT requester)
  assert.equal(canUserSubmitLpjForExpense(requesterUser, procExp), false);
  assert.equal(canUserSubmitLpjForExpense(financeUser, procExp), true);

  // Regular Pengajuan Dana still owned by requester
  const danaExp: Expense = { ...procExp, id: 'EXP-DNA-1', type: 'Pengajuan Dana' };
  assert.equal(canUserSubmitLpjForExpense(requesterUser, danaExp), true);
  assert.equal(canUserSubmitLpjForExpense(financeUser, danaExp), false);

  // Finance uploads >5 files (6 files) in Parsial batch #1 for item 0
  const sixFiles = Array.from({ length: 6 }, (_, i) => ({
    fileName: `nota_pengadaan_${i + 1}.jpg`,
    fileType: 'image' as const,
    dataUrl: `data:image/jpeg;base64,f${i + 1}`,
    pages: [`data:image/jpeg;base64,f${i + 1}`]
  }));
  const afterBatch1 = applyProcurementLpjSubmission({
    expense: procExp,
    mode: 'Parsial',
    batchLabel: 'Pembelian Kompor',
    itemIndices: [0],
    realizedAmount: 3000000,
    note: 'Pembelian batch 1 kompor selesai',
    files: sixFiles,
    submitterName: financeUser.name,
    submittedAt: '15 Des 2026, 13:00'
  });
  assert.equal(afterBatch1.lpjStatus, 'Menunggu Verifikasi Accounting');
  assert.equal(afterBatch1.lpjFiles?.length, 6);
  assert.equal(afterBatch1.procurementLpjBatches?.length, 1);
  assert.equal(afterBatch1.procurementLpjBatches?.[0].mode, 'Parsial');

  // Finance marks item 1 (Meja Stainless) as Reject/Retur -> Beli Ulang
  const afterReject = applyProcurementRejectReturn({
    expense: afterBatch1,
    itemIndex: 1,
    qtyRejected: 1,
    reason: 'Las meja penyok saat pengiriman',
    resolution: 'Beli Ulang',
    actorName: financeUser.name,
    dateStr: '15 Des 2026, 14:00'
  });
  assert.equal(afterReject.status, 'Dicairkan Parsial');
  assert.equal(afterReject.items[1].disbursed, false);
  assert.equal(afterReject.items[1].hasRejectReturn, true);
  assert.equal(afterReject.procurementReturnLogs?.length, 1);

  // Accounting approves batch 1 while item 1 is awaiting repurchase -> overall lpjStatus stays Belum Dikirim until final batch
  const afterVerify1 = applyProcurementLpjBatchVerification({
    expense: afterReject,
    batchId: afterReject.procurementLpjBatches![0].id,
    newStatus: 'Disetujui Accounting',
    verifiedRealizedAmount: 3000000,
    note: 'Batch kompor valid',
    verifierName: accountingUser.name,
    verifiedAt: '15 Des 2026, 15:00'
  });
  assert.equal(afterVerify1.procurementLpjBatches?.[0].status, 'Disetujui Accounting');
  assert.equal(afterVerify1.lpjStatus, 'Belum Dikirim');

  // Repurchase disbursed & Finance submits Bundle batch #2 -> Accounting approves -> overall Disetujui Accounting
  const redispensed: Expense = {
    ...afterVerify1,
    status: 'Dicairkan',
    items: afterVerify1.items.map((it) => ({ ...it, disbursed: true }))
  };
  const afterBatch2 = applyProcurementLpjSubmission({
    expense: redispensed,
    mode: 'Bundle',
    batchLabel: 'Pembelian Ulang Meja Stainless',
    itemIndices: [1],
    realizedAmount: 3000000,
    note: 'Pembelian ulang selesai diterima baik',
    files: [{ fileName: 'nota_ulang.pdf', fileType: 'pdf' as const, dataUrl: 'data:image/jpeg;base64,u1', pages: ['data:image/jpeg;base64,u1'] }],
    submitterName: financeUser.name,
    submittedAt: '15 Des 2026, 16:00'
  });
  const afterVerify2 = applyProcurementLpjBatchVerification({
    expense: afterBatch2,
    batchId: afterBatch2.procurementLpjBatches![1].id,
    newStatus: 'Disetujui Accounting',
    verifiedRealizedAmount: 3000000,
    note: 'Semua batch pengadaan valid',
    verifierName: accountingUser.name,
    verifiedAt: '15 Des 2026, 16:30'
  });
  assert.equal(afterVerify2.lpjStatus, 'Disetujui Accounting');
  assert.equal(afterVerify2.lpjVerifiedRealizedAmount, 6000000);
});

test('supplier percentage payment (DP/Pelunasan), PO number, CBD delivery ETA, duplicate, and export matrix', () => {
  const dpSupplier: Expense = {
    id: 'EXP-SUP-PCT-1',
    formNumber: 'RR-2026-SUP-901',
    title: 'DP Bahan Baku Ayam',
    type: 'Pembayaran Supplier',
    division: 'Purchasing',
    regional: 'Jakarta',
    requester: 'Sari',
    date: '2026-12-16',
    time: '09:00',
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Daging Ayam Fillet 500kg', qty: 1, price: 10000000, isTaxablePph: false }],
    hasPpn: false,
    pphRate: 0,
    supplierName: 'PT Unggas Jaya',
    supplierPoNumber: 'PO/RRK/2026/088',
    supplierPaymentType: 'Uang Muka (DP)',
    supplierPaymentMode: 'percentage',
    supplierPaymentPercentage: 30,
    supplierAdditionalFees: [{ label: 'Ongkir Cold Storage', amount: 1000000 }],
    supplierDeductions: [{ label: 'Diskon Kontrak', amount: 1000000 }],
    approvalChain: []
  };

  // Full contract total = 10,000,000 + 1,000,000 - 1,000,000 = 10,000,000; 30% DP = 3,000,000
  const dpTotals = calculateExpenseTotals(dpSupplier);
  assert.equal(dpTotals.contractTotal, 10000000);
  assert.equal(dpTotals.isPercentageMode, true);
  assert.equal(dpTotals.paymentPercentage, 30);
  assert.equal(dpTotals.net, 3000000);

  // Pelunasan 70%
  const pelunasanSupplier: Expense = {
    ...dpSupplier,
    id: 'EXP-SUP-PCT-2',
    supplierPaymentType: 'Pelunasan',
    supplierPaymentPercentage: 70
  };
  const pelunasanTotals = calculateExpenseTotals(pelunasanSupplier);
  assert.equal(pelunasanTotals.contractTotal, 10000000);
  assert.equal(pelunasanTotals.net, 7000000);

  // CBD always forces 100% even if percentage fields exist
  const cbdSupplier: Expense = {
    ...dpSupplier,
    id: 'EXP-SUP-CBD-1',
    supplierPaymentType: 'Pembayaran Dimuka (CBD)',
    supplierCbdEstimatedDeliveryDate: '2026-12-20',
    supplierCbdDeliveryNote: 'Truk box pagi dari Gudang Cikarang'
  };
  const cbdTotals = calculateExpenseTotals(cbdSupplier);
  assert.equal(cbdTotals.isPercentageMode, false);
  assert.equal(cbdTotals.paymentPercentage, 100);
  assert.equal(cbdTotals.net, 10000000);

  // Duplicate draft preserves PO, percentage scheme, and CBD delivery ETA
  const dupCbd = buildDuplicateExpenseDraft(cbdSupplier, new Date('2026-12-16T09:30:00'));
  assert.equal(dupCbd.supplierPoNumber, 'PO/RRK/2026/088');
  assert.equal(dupCbd.supplierCbdEstimatedDeliveryDate, '2026-12-20');
  assert.equal(dupCbd.supplierCbdDeliveryNote, 'Truk box pagi dari Gudang Cikarang');
  const dupDp = buildDuplicateExpenseDraft(dpSupplier, new Date('2026-12-16T09:30:00'));
  assert.equal(dupDp.supplierPaymentMode, 'percentage');
  assert.equal(dupDp.supplierPaymentPercentage, 30);

  // Export matrix includes PO, Percentage, Contract Value, and CBD Delivery ETA columns aligned cleanly
  const matrix = buildExportTabularMatrix([dpSupplier, cbdSupplier]);
  const poIdx = matrix.headers.indexOf('No. PO Supplier');
  const pctIdx = matrix.headers.indexOf('Persentase Bayar (%)');
  const contractIdx = matrix.headers.indexOf('Nilai Kontrak Penuh (Rp)');
  const etaIdx = matrix.headers.indexOf('Estimasi Kirim (CBD)');
  assert.ok(poIdx >= 0 && pctIdx >= 0 && contractIdx >= 0 && etaIdx >= 0);
  assert.equal(matrix.headers.length, matrix.totalsRow.length);
  for (const row of matrix.rows) {
    assert.equal(row.length, matrix.headers.length);
  }
  assert.equal(matrix.rows[0][poIdx], 'PO/RRK/2026/088');
  assert.equal(matrix.rows[0][pctIdx], '30%');
  assert.equal(matrix.rows[0][contractIdx], 10000000);
  assert.equal(matrix.rows[1][etaIdx], '20 Des 2026 (Truk box pagi dari Gudang Cikarang)');
});

test('batch disbursement assigns distinct transfer proof per expense via proofsById', () => {
  const baseA: Expense = {
    id: 'EXP-BATCH-A',
    formNumber: 'RR-2026-001',
    title: 'Tagihan A',
    type: 'Pembayaran Supplier',
    division: 'Purchasing',
    regional: 'Jakarta',
    requester: 'Sari',
    date: '2026-12-16',
    time: '09:00',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Item A', qty: 1, price: 500000, isTaxablePph: false }],
    hasPpn: false,
    pphRate: 0,
    approvalChain: []
  };
  const baseB: Expense = {
    ...baseA,
    id: 'EXP-BATCH-B',
    formNumber: 'RR-2026-002',
    title: 'Tagihan B'
  };

  const proofA = {
    fileName: 'bukti_tf_bca_001.pdf',
    dataUrl: 'data:image/jpeg;base64,a',
    pages: ['data:image/jpeg;base64,a']
  };
  const proofB = {
    fileName: 'bukti_tf_mandiri_002.jpg',
    dataUrl: 'data:image/jpeg;base64,b',
    pages: ['data:image/jpeg;base64,b']
  };

  const { nextExpenses, updatedDocs } = applyBatchDisbursementToExpenses({
    expenses: [baseA, baseB],
    selectedIds: new Set(['EXP-BATCH-A', 'EXP-BATCH-B']),
    date: '2026-12-16',
    proofsById: {
      'EXP-BATCH-A': proofA,
      'EXP-BATCH-B': proofB
    }
  });

  assert.equal(updatedDocs.length, 2);
  const resA = nextExpenses.find((e) => e.id === 'EXP-BATCH-A')!;
  const resB = nextExpenses.find((e) => e.id === 'EXP-BATCH-B')!;
  assert.equal(resA.status, 'Dicairkan');
  assert.equal(resB.status, 'Dicairkan');
  assert.equal(resA.transferProofFile, 'bukti_tf_bca_001.pdf');
  assert.equal(resB.transferProofFile, 'bukti_tf_mandiri_002.jpg');
  assert.equal(resA.transferProofDataUrl, 'data:image/jpeg;base64,a');
  assert.equal(resB.transferProofDataUrl, 'data:image/jpeg;base64,b');
});

test('ensureUserGranularPermissions migrates legacy reports menu access to unified analytics', () => {
  const legacyUser: UserAccount = {
    ...DEFAULT_USERS[0],
    id: 'u-legacy',
    name: 'Legacy User',
    email: 'legacy@rajarasakuliner.co.id',
    allowedNavMenus: ['dashboard', 'reports', 'submissions']
  };
  const normalized = ensureUserGranularPermissions(legacyUser);
  assert.ok(normalized.allowedNavMenus?.includes('analytics'));
  assert.ok(!normalized.allowedNavMenus?.includes('reports'));
});

test('collectPreviewDocuments groups multi-page PDFs, raw application/pdf dataUrls, LPJ files, and procurement batches for in-app preview', () => {
  const multiPageExp: Expense = {
    id: 'EXP-PREV-1',
    formNumber: 'RRK/PGD/OR/PST/2026/XII/777',
    type: 'Pengajuan Pengadaan Barang',
    date: '2026-12-16',
    time: '09:30',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    title: 'Pengadaan Alat Dapur',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Kompor', qty: 1, price: 1500000, disbursed: true }],
    approvalChain: [],
    attachmentFiles: [
      {
        id: 'att-1',
        fileName: 'penawaran_vendor.pdf',
        fileType: 'application/pdf',
        dataUrl: 'data:image/jpeg;base64,p1',
        pages: ['data:image/jpeg;base64,p1', 'data:image/jpeg;base64,p2']
      },
      {
        id: 'att-2',
        fileName: 'brosur_raw.pdf',
        fileType: 'application/pdf',
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
        pages: ['data:application/pdf;base64,JVBERi0xLjQ=']
      }
    ],
    transferProofFile: 'bukti_tf.jpg',
    transferProofDataUrl: 'data:image/jpeg;base64,tf1',
    lpjFiles: [
      {
        id: 'lpj-1',
        fileName: 'nota_lpj.pdf',
        fileType: 'application/pdf',
        dataUrl: 'data:image/jpeg;base64,lpj1',
        pages: ['data:image/jpeg;base64,lpj1', 'data:image/jpeg;base64,lpj2', 'data:image/jpeg;base64,lpj3']
      }
    ],
    procurementLpjBatches: [
      {
        id: 'B1',
        mode: 'Parsial',
        batchLabel: 'Batch 1',
        itemIndices: [0],
        itemsSummary: 'Kompor',
        realizedAmount: 1500000,
        submittedAt: '16 Des 2026',
        submittedBy: 'Indrawan',
        lpjFile: 'batch1_invoice.pdf',
        lpjDataUrl: 'data:application/pdf;base64,JVBERi0xLjU=',
        lpjPages: ['data:application/pdf;base64,JVBERi0xLjU='],
        status: 'Menunggu Verifikasi Accounting'
      }
    ],
    lpjRefundProofFile: 'refund_sisa.png',
    lpjRefundProofDataUrl: 'data:image/png;base64,ref1',
    lpjRefundAmount: 50000
  };

  const docs = collectPreviewDocuments(multiPageExp);
  assert.equal(docs.length, 6);

  const penawaran = docs.find((d) => d.title === 'penawaran_vendor.pdf')!;
  assert.ok(penawaran);
  assert.equal(penawaran.category, 'Lampiran User');
  assert.equal(penawaran.isPdf, true);
  assert.equal(penawaran.pages.length, 2);
  assert.equal(penawaran.rawPdfDataUrl, undefined);

  const rawAtt = docs.find((d) => d.title === 'brosur_raw.pdf')!;
  assert.ok(rawAtt);
  assert.equal(rawAtt.isPdf, true);
  assert.equal(rawAtt.rawPdfDataUrl, 'data:application/pdf;base64,JVBERi0xLjQ=');

  const lpjDoc = docs.find((d) => d.title === 'nota_lpj.pdf')!;
  assert.ok(lpjDoc);
  assert.equal(lpjDoc.category, 'Dokumen LPJ');
  assert.equal(lpjDoc.pages.length, 3);

  const procBatchDoc = docs.find((d) => d.title === 'batch1_invoice.pdf')!;
  assert.ok(procBatchDoc);
  assert.equal(procBatchDoc.category, 'Dokumen LPJ');
  assert.equal(procBatchDoc.rawPdfDataUrl, 'data:application/pdf;base64,JVBERi0xLjU=');

  const entryPreview = buildPreviewDocumentFromUploadedEntry(
    { fileName: 'draft.pdf', fileType: 'application/pdf', dataUrl: 'data:application/pdf;base64,JVBERg==' },
    'Lampiran User',
    0
  );
  assert.ok(entryPreview);
  assert.equal(entryPreview.isPdf, true);
  assert.equal(entryPreview.rawPdfDataUrl, 'data:application/pdf;base64,JVBERg==');
});

test('isExpensePendingApprovalForUser hides documents from Layer 2/3 until previous layers approve', () => {
  const users = structuredClone(DEFAULT_USERS);
  const manager = users.find((u) => u.id === 'USR-ABDURRAHMAN')!;
  const gm = users.find((u) => u.id === 'USR-IBNU')!;
  const director = users.find((u) => u.id === 'USR-ABUBAKAR')!;

  const baseExp: Expense = {
    id: 'EXP-GATE-1',
    formNumber: 'RRK/DNA/OP/PST/2026/XII/990',
    type: 'Pengajuan Dana',
    date: '2026-12-14',
    time: '10:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    title: 'Uji Sequential Gating',
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Item A', coa: '6101', qty: 1, price: 30000000 }],
    approvalChain: [
      { layer: 1, role: 'Manager', tier: 1, assignedUserId: 'USR-ABDURRAHMAN', assignedUserName: 'Abdurrahman', status: 'Pending' },
      { layer: 2, role: 'General Manager', tier: 2, assignedUserId: 'USR-IBNU', assignedUserName: "Ibnu Mas'ud", status: 'Pending' },
      { layer: 3, role: 'Direktur', tier: 3, assignedUserId: 'USR-ABUBAKAR', assignedUserName: 'Abu Bakar', status: 'Pending' }
    ]
  };

  // Layer 1 pending -> visible ONLY to Manager, hidden from GM & Direktur (both Antrian & cross-division visibility)
  assert.equal(getActivePendingApprovalLayer(baseExp)?.layer, 1);
  assert.equal(isExpensePendingApprovalForUser(baseExp, manager, users), true);
  assert.equal(isExpensePendingApprovalForUser(baseExp, gm, users), false);
  assert.equal(isExpensePendingApprovalForUser(baseExp, director, users), false);
  assert.equal(isExpenseVisibleToUser(baseExp, manager, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(isExpenseVisibleToUser(baseExp, gm, users, DEFAULT_DIVISION_VISIBILITY), false);
  assert.equal(isExpenseVisibleToUser(baseExp, director, users, DEFAULT_DIVISION_VISIBILITY), false);

  // After Layer 1 approved -> visible ONLY to GM in Antrian; Manager keeps history visibility; Direktur still hidden
  const l1DoneExp: Expense = {
    ...baseExp,
    approvalChain: baseExp.approvalChain.map((l) => (l.layer === 1 ? { ...l, status: 'Approved' } : l))
  };
  assert.equal(getActivePendingApprovalLayer(l1DoneExp)?.layer, 2);
  assert.equal(isExpensePendingApprovalForUser(l1DoneExp, manager, users), false);
  assert.equal(isExpensePendingApprovalForUser(l1DoneExp, gm, users), true);
  assert.equal(isExpensePendingApprovalForUser(l1DoneExp, director, users), false);
  assert.equal(isExpenseVisibleToUser(l1DoneExp, manager, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(isExpenseVisibleToUser(l1DoneExp, gm, users, DEFAULT_DIVISION_VISIBILITY), true);
  assert.equal(isExpenseVisibleToUser(l1DoneExp, director, users, DEFAULT_DIVISION_VISIBILITY), false);

  // After Layer 2 approved -> visible ONLY to Direktur
  const l2DoneExp: Expense = {
    ...l1DoneExp,
    approvalChain: l1DoneExp.approvalChain.map((l) => (l.layer === 2 ? { ...l, status: 'Approved' } : l))
  };
  assert.equal(getActivePendingApprovalLayer(l2DoneExp)?.layer, 3);
  assert.equal(isExpensePendingApprovalForUser(l2DoneExp, gm, users), false);
  assert.equal(isExpensePendingApprovalForUser(l2DoneExp, director, users), true);
  assert.equal(isExpenseVisibleToUser(l2DoneExp, director, users, DEFAULT_DIVISION_VISIBILITY), true);

  // getExportTargetExpenses also respects activeUser gating in 'approval' tab
  const exportedForGm = getExportTargetExpenses({
    filteredExpenses: [baseExp],
    effectiveTab: 'approval',
    activeUser: gm,
    allUsers: users
  });
  assert.equal(exportedForGm.length, 0);
  const exportedForMgr = getExportTargetExpenses({
    filteredExpenses: [baseExp],
    effectiveTab: 'approval',
    activeUser: manager,
    allUsers: users
  });
  assert.equal(exportedForMgr.length, 1);

  // 5-item expense produces 5 export rows without horizontal item columns
  const fiveItemExp: Expense = {
    ...baseExp,
    items: Array.from({ length: 5 }, (_, idx) => ({
      desc: `Item Kebutuhan ${idx + 1}`,
      coa: '6101',
      qty: idx + 1,
      price: 100000
    }))
  };
  const fiveMatrix = buildExportTabularMatrix([fiveItemExp]);
  assert.equal(fiveMatrix.rows.length, 5);
  assert.equal(fiveMatrix.headers.some((h) => /^Item \d+ -/.test(h)), false);
});

test('evaluateFinanceSla enforces anchorMode, 14:00 cut-off, Mon-Sat workdays, and Hold pause', () => {
  const defaultCfg = normalizeFinanceSlaSettings(DEFAULT_FINANCE_SLA_SETTINGS);
  assert.equal(defaultCfg.anchorMode, 'full_approval');
  assert.equal(defaultCfg.dayMode, 'workdays_mon_sat');
  assert.equal(defaultCfg.pauseOnHold, true);

  const mkExp = (overrides: Partial<Expense>): Expense => ({
    id: 'EXP-SLA-1',
    formNumber: 'RRK/DNA/OP/PST/2026/XII/991',
    type: 'Pengajuan Dana',
    date: '2026-12-14', // Monday
    time: '10:00',
    requester: 'Siti Rahmawati',
    division: 'Outlet / Restoran',
    title: 'Uji SLA Finance',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    items: [{ desc: 'Barang', coa: '6101', qty: 1, price: 1000000 }],
    approvalChain: [],
    fullApprovedDate: '2026-12-14',
    fullApprovedTime: '10:00',
    ...overrides
  });

  // 1. Waiting approval with full_approval anchor -> waiting_approval (not counted yet)
  const waitingEval = evaluateFinanceSla(
    mkExp({ status: 'Menunggu Approval', fullApprovedDate: undefined, fullApprovedTime: undefined }),
    defaultCfg,
    '2026-12-14'
  );
  assert.equal(waitingEval.status, 'waiting_approval');
  assert.equal(waitingEval.deadlineDate, '');

  // 2. Created anchor counts immediately from submission date/time even while Menunggu Approval
  const createdCfg: FinanceSlaSettings = { ...defaultCfg, anchorMode: 'created' };
  const createdEval = evaluateFinanceSla(
    mkExp({
      status: 'Menunggu Approval',
      date: '2026-12-14',
      time: '15:30',
      fullApprovedDate: undefined
    }),
    createdCfg,
    '2026-12-14'
  );
  assert.equal(createdEval.cutoffApplied, true);
  assert.equal(createdEval.targetDays, 3);
  assert.equal(createdEval.deadlineDate, '2026-12-17'); // Mon + 3 Mon-Sat workdays = Thu

  // 3. <= 14:00 on Monday -> H+2 = Wednesday 2026-12-16
  const onTimeMonday = evaluateFinanceSla(mkExp({ fullApprovedDate: '2026-12-14', fullApprovedTime: '14:00' }), defaultCfg, '2026-12-14');
  assert.equal(onTimeMonday.cutoffApplied, false);
  assert.equal(onTimeMonday.targetDays, 2);
  assert.equal(onTimeMonday.deadlineDate, '2026-12-16');
  assert.equal(onTimeMonday.status, 'on_track');

  // 4. > 14:00 on Friday 2026-12-18 (Mon-Sat skips Sunday 2026-12-20): Sat (1), Mon (2), Tue (3) -> 2026-12-22
  const fridayLate = evaluateFinanceSla(
    mkExp({ date: '2026-12-18', time: '15:15', fullApprovedDate: '2026-12-18', fullApprovedTime: '15:15' }),
    defaultCfg,
    '2026-12-22'
  );
  assert.equal(fridayLate.cutoffApplied, true);
  assert.equal(fridayLate.targetDays, 3);
  assert.equal(fridayLate.deadlineDate, '2026-12-22');
  assert.equal(fridayLate.status, 'due_today');

  // 5. Sunday receipt shifts to Monday without applying cut-off from Sunday evening -> H+2 from Mon 2026-12-21 = Wed 2026-12-23
  const sundayEval = evaluateFinanceSla(
    mkExp({ date: '2026-12-20', time: '16:00', fullApprovedDate: '2026-12-20', fullApprovedTime: '16:00' }),
    defaultCfg,
    '2026-12-21'
  );
  assert.equal(sundayEval.effectiveAnchorDate, '2026-12-21');
  assert.equal(sundayEval.cutoffApplied, false);
  assert.equal(sundayEval.deadlineDate, '2026-12-23');

  // 6. Active Hold Finance pauses SLA clock & accumulates paused workdays
  const activeHoldEval = evaluateFinanceSla(
    mkExp({
      status: 'Hold Finance',
      fullApprovedDate: '2026-12-14',
      fullApprovedTime: '10:00',
      holdIntervals: [{ startDate: '2026-12-15' }]
    }),
    defaultCfg,
    '2026-12-17'
  );
  assert.equal(activeHoldEval.status, 'paused');
  assert.equal(activeHoldEval.pausedWorkdays, 2);
  assert.equal(activeHoldEval.deadlineDate, '2026-12-18'); // Base Dec 16 + 2 paused workdays = Dec 18

  // 7. pauseOnHold = false does NOT pause or extend deadline
  const noPauseEval = evaluateFinanceSla(
    mkExp({
      status: 'Hold Finance',
      fullApprovedDate: '2026-12-14',
      fullApprovedTime: '10:00',
      holdIntervals: [{ startDate: '2026-12-15' }]
    }),
    { ...defaultCfg, pauseOnHold: false },
    '2026-12-17'
  );
  assert.equal(noPauseEval.pausedWorkdays, 0);
  assert.equal(noPauseEval.deadlineDate, '2026-12-16');
  assert.equal(noPauseEval.status, 'overdue');
  assert.equal(noPauseEval.overdueWorkdays, 1);

  // 8. Completed on-time after Hold release (2 workdays pause shifted Dec 16 -> Dec 18, disbursed Dec 18)
  const completedExp = mkExp({
    status: 'Dicairkan',
    fullApprovedDate: '2026-12-14',
    fullApprovedTime: '10:00',
    disbursedDate: '2026-12-18',
    holdIntervals: [{ startDate: '2026-12-15', endDate: '2026-12-17' }]
  });
  const completedAfterHold = evaluateFinanceSla(completedExp, defaultCfg, '2026-12-18');
  assert.equal(completedAfterHold.pausedWorkdays, 2);
  assert.equal(completedAfterHold.deadlineDate, '2026-12-18');
  assert.equal(completedAfterHold.status, 'completed_ontime');

  // 9. Hold interval lifecycle + edit reset clearing + export SLA columns
  const heldRes = applyFinanceHoldToExpenses({
    expenses: [mkExp({})],
    targetIds: new Set(['EXP-SLA-1']),
    reason: 'Kurang invoice',
    actorName: 'Rina',
    timestamp: '15 Des 2026, 11:00',
    dateStr: '2026-12-15'
  });
  assert.equal(heldRes.updatedDocs[0].holdIntervals?.[0]?.startDate, '2026-12-15');
  const released = applyReleaseFinanceHold(heldRes.updatedDocs[0], '17 Des 2026, 09:00', '2026-12-17');
  assert.equal(released.holdIntervals?.[0]?.endDate, '2026-12-17');

  const users = structuredClone(DEFAULT_USERS);
  const editorUser = users.find((u) => u.id === 'USR-07')!;
  const edited = applyExpenseEditAndResetApproval({
    original: { ...released, fullApprovedDate: '2026-12-14', fullApprovedTime: '10:00' },
    updates: { title: 'Uji SLA Diedit' },
    editor: editorUser,
    users,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {}
  });
  assert.equal(edited.fullApprovedDate, undefined);
  assert.deepEqual(edited.holdIntervals, []);

  const matrix = buildExportTabularMatrix([completedExp], defaultCfg);
  assert.ok(matrix.headers.includes('Batas SLA Finance'));
  assert.ok(matrix.headers.includes('Status SLA Finance'));
  assert.equal(matrix.totalsRow.length, matrix.headers.length);
  const slaStatusIdx = matrix.headers.indexOf('Status SLA Finance');
  assert.equal(matrix.rows[0][slaStatusIdx], 'Cair Tepat SLA');
});

test('Finance realization nominal entry updates total, LPJ disbursed baseline, and Excel export matrix', () => {
  const perdinNoNominal: Expense = {
    id: 'EXP-NONOM-1',
    formNumber: 'PDN/2026/12/099',
    type: 'Pengajuan Perjalanan Dinas',
    date: '2026-12-16',
    time: '09:30',
    requester: 'Budi',
    division: 'Operasional',
    title: 'Perdin Surabaya',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '1234567890',
    accountName: 'Budi',
    items: [
      { desc: 'Tiket Kereta', qty: 1, price: 0, noNominalFinance: true, financeBookingCategory: 'Kereta' },
      { desc: 'Hotel 2 Malam', qty: 2, price: 0, noNominalFinance: true, financeBookingCategory: 'Penginapan / Hotel' }
    ],
    approvalChain: []
  };

  assert.equal(calculateExpenseTotals(perdinNoNominal).net, 0);
  assert.equal(getExpenseItemNumbers(perdinNoNominal.items[0]).hasRealizedNominal, false);

  const disbursedExp = applyFullDisbursementToExpense({
    expense: perdinNoNominal,
    date: '2026-12-16',
    ref: '',
    proof: { fileName: 'bukti-booking.pdf', dataUrl: 'data:application/pdf;base64,AA==', pages: [] },
    realizedItemAmounts: { 0: 450000, 1: 900000 }
  });

  assert.equal(disbursedExp.status, 'Dicairkan');
  assert.equal(disbursedExp.items[0].noNominalFinance, true);
  assert.equal(disbursedExp.items[0].realizedSubtotal, 450000);
  assert.equal(disbursedExp.items[1].realizedSubtotal, 900000);
  assert.equal(disbursedExp.items[1].price, 450000);
  assert.equal(calculateExpenseTotals(disbursedExp).net, 1350000);
  assert.equal(getDisbursedNetAmount(disbursedExp), 1350000);

  const exportMatrix = buildExportTabularMatrix([disbursedExp]);
  const netColIdx = exportMatrix.headers.indexOf('Total Bersih (Rp)');
  const cairColIdx = exportMatrix.headers.indexOf('Dana Dicairkan (Rp)');
  assert.equal(exportMatrix.rows[0][netColIdx], 1350000);
  assert.equal(exportMatrix.rows[0][cairColIdx], 1350000);
  assert.equal(exportMatrix.itemDetailRows[0][11], 450000);
  assert.equal(exportMatrix.itemDetailRows[1][11], 900000);
});

test('applyApprovalDecisionToExpenses and applyBatchApprovalToExpenses advance layers, enforce auth, and transition status reliably', () => {
  const users = structuredClone(DEFAULT_USERS);
  const manager = users.find((u) => u.id === 'USR-ABDURRAHMAN')!;
  const gm = users.find((u) => u.id === 'USR-IBNU')!;
  const staff = users.find((u) => u.id === 'USR-07')!;

  const mkPendingExp = (id: string, targetApproverLayer2?: string): Expense => ({
    id,
    formNumber: `RRK/${id}`,
    type: 'Pengajuan Dana',
    date: '2026-12-16',
    time: '09:00',
    requester: 'Siti Rahmawati',
    division: 'Operasional Pusat',
    title: `Pengajuan ${id}`,
    status: 'Menunggu Approval',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '11223344',
    accountName: 'Siti Rahmawati',
    items: [{ desc: 'ATK', qty: 1, price: 500000 }],
    approvalChain: [
      { layer: 1, role: 'Supervisor / Manager', assignedUserName: 'Abdurrahman', status: 'Pending', note: '' },
      { layer: 2, role: 'General Manager', assignedUserName: targetApproverLayer2 || "Ibnu Mas'ud", status: 'Pending', note: '' }
    ]
  });

  const exp1 = mkPendingExp('A1');
  const exp2 = mkPendingExp('A2');
  const expOtherLayer: Expense = {
    ...mkPendingExp('A3'),
    approvalChain: [
      { layer: 1, role: 'Supervisor / Manager', assignedUserName: 'Abdurrahman', status: 'Approved', approver: 'Abdurrahman', timestamp: '16 Des 2026, 09:30', note: 'OK' },
      { layer: 2, role: 'General Manager', assignedUserName: "Ibnu Mas'ud", status: 'Pending', note: '' }
    ]
  };

  // Unauthorized actor at Layer 1 cannot approve
  const unauthRes = applyApprovalDecisionToExpenses({
    expenses: [exp1, exp2, expOtherLayer],
    expenseId: 'A1',
    decision: 'Approved',
    actor: staff,
    allUsers: users,
    nowDateIso: '2026-12-17',
    nowTimeStr: '10:00'
  });
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.updatedExpense, null);

  // Layer 1 Manager approves A1 -> stays Menunggu Approval for Layer 2
  const l1Res = applyApprovalDecisionToExpenses({
    expenses: [exp1, exp2, expOtherLayer],
    expenseId: 'A1',
    decision: 'Approved',
    note: 'Acc Manager',
    actor: manager,
    allUsers: users,
    nowDateIso: '2026-12-17',
    nowTimeStr: '10:05'
  });
  assert.equal(l1Res.ok, true);
  assert.equal(l1Res.appliedLayer, 1);
  assert.equal(l1Res.updatedExpense?.status, 'Menunggu Approval');
  assert.equal(l1Res.updatedExpense?.approvalChain?.[0].status, 'Approved');
  assert.equal(l1Res.updatedExpense?.approvalChain?.[1].status, 'Pending');
  assert.equal(l1Res.updatedExpense?.fullApprovedDate, undefined);

  // Layer 2 GM rejects A1 -> becomes Ditolak with note
  const rejectRes = applyApprovalDecisionToExpenses({
    expenses: l1Res.nextExpenses,
    expenseId: 'A1',
    decision: 'Rejected',
    note: 'Lampiran kurang',
    actor: gm,
    allUsers: users,
    nowDateIso: '2026-12-17',
    nowTimeStr: '10:10'
  });
  assert.equal(rejectRes.ok, true);
  assert.equal(rejectRes.updatedExpense?.status, 'Ditolak');
  assert.equal(rejectRes.updatedExpense?.approvalChain?.[1].note, 'Lampiran kurang');

  // Batch approve with Manager selecting A2 (Layer 1 pending) and A3 (Layer 2 GM pending)
  const batchMgr = applyBatchApprovalToExpenses({
    expenses: [exp2, expOtherLayer],
    selectedIds: new Set(['A2', 'A3']),
    note: 'Batch L1',
    actor: manager,
    allUsers: users,
    nowDateIso: '2026-12-17',
    nowTimeStr: '10:15'
  });
  assert.equal(batchMgr.processedCount, 1);
  assert.equal(batchMgr.updatedDocs[0].id, 'A2');
  assert.equal(batchMgr.updatedDocs[0].status, 'Menunggu Approval');

  // Batch approve with GM on [A2 (now at Layer 2), A3 (at Layer 2)] -> both become Siap Dicairkan with fullApprovedDate
  const batchGm = applyBatchApprovalToExpenses({
    expenses: batchMgr.nextExpenses,
    selectedIds: new Set(['A2', 'A3']),
    actor: gm,
    allUsers: users,
    nowDateIso: '2026-12-17',
    nowTimeStr: '10:20'
  });
  assert.equal(batchGm.processedCount, 2);
  assert.equal(batchGm.nextExpenses[0].status, 'Siap Dicairkan');
  assert.equal(batchGm.nextExpenses[1].status, 'Siap Dicairkan');
  assert.equal(batchGm.nextExpenses[0].fullApprovedDate, '2026-12-17');
  assert.equal(batchGm.nextExpenses[1].fullApprovedTime, '10:20');
});

test('SPV in Finance & Accounting gets Manager as Layer 1 instead of jumping directly to GM across sub-divisions and custom rules', () => {
  const spvAp: UserAccount = {
    id: 'USR-SPV-AP',
    name: 'Iksan Saputra',
    email: 'iksan@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Supervisor',
    department: 'Finance & Accounting',
    subDivision: 'Account Payable',
    role: 'finance_admin',
    allowedUnits: ['Pengajuan Dana', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'all', 'approval'],
    allowedPolicyMenus: []
  };
  const mgrDiv: UserAccount = {
    id: 'USR-MGR-FA',
    name: 'Asep Munaji',
    email: 'asep@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Finance & Accounting',
    subDivision: '',
    role: 'approver',
    allowedUnits: ['Pengajuan Dana', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'all', 'approval'],
    allowedPolicyMenus: []
  };
  const gmDiv: UserAccount = {
    id: 'USR-GM-FA',
    name: 'Tri Cahyono',
    email: 'tri@rajarasakuliner.co.id',
    pin: '123456',
    position: 'General Manager',
    department: 'Finance & Accounting',
    subDivision: '',
    role: 'approver',
    allowedUnits: ['Pengajuan Dana', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'all', 'approval'],
    allowedPolicyMenus: []
  };
  const dirDiv: UserAccount = {
    id: 'USR-DIR-FA',
    name: 'Gianto',
    email: 'gianto@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Direktur Bagian',
    department: 'Operasional Pusat',
    role: 'approver',
    allowedUnits: ['Pengajuan Dana', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'all', 'approval'],
    allowedPolicyMenus: []
  };
  const testUsers = [spvAp, mgrDiv, gmDiv, dirDiv];

  // Case 1: Default matrix, SPV in Finance sub-division with Manager at division root (no directSupervisorId)
  const chainDefault = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 2800000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Finance & Accounting',
    subDivision: 'Account Payable',
    isTaxBorneByCompany: false,
    requesterName: spvAp.name,
    users: testUsers,
    activeUser: spvAp,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: [],
    divisionStructure: {},
    subDivisionStructures: {}
  });
  assert.equal(chainDefault[0].tier, 1);
  assert.equal(chainDefault[0].assignedUserId, mgrDiv.id);
  assert.equal(chainDefault[1].tier, 2);
  assert.equal(chainDefault[1].assignedUserId, gmDiv.id);

  // Case 2: Custom division rule with Layer 1 role = 'Supervisor / Manager' and no assignedUserId
  const customRules = [
    {
      division: 'Finance & Accounting',
      layers: [
        { role: 'Supervisor / Manager', assignedUserId: '', minAmount: 0 },
        { role: 'General Manager', assignedUserId: gmDiv.id, minAmount: 0 },
        { role: 'Direktur Bagian', assignedUserId: dirDiv.id, minAmount: 25000000 }
      ]
    }
  ];
  const chainCustom = buildApprovalChainForRequest({
    unitType: 'Pengajuan Dana',
    netAmount: 2800000,
    isUrgent: false,
    pphRate: 0,
    isOverLimit: false,
    division: 'Finance & Accounting',
    subDivision: 'Account Payable',
    isTaxBorneByCompany: false,
    requesterName: spvAp.name,
    users: testUsers,
    activeUser: spvAp,
    approvalMatrix: DEFAULT_APPROVAL_MATRIX,
    divisionApprovalRules: customRules,
    divisionStructure: {},
    subDivisionStructures: {}
  });
  assert.equal(chainCustom[0].tier, 1);
  assert.equal(chainCustom[0].assignedUserId, mgrDiv.id);
  assert.equal(chainCustom[1].tier, 2);
  assert.equal(chainCustom[1].assignedUserId, gmDiv.id);
  // Confirm another SPV cannot approve Layer 1 on SPV submitter's request
  const otherSpv: UserAccount = { ...spvAp, id: 'USR-SPV-2', name: 'SPV Lain', email: 'spv2@rajarasakuliner.co.id' };
  assert.equal(canUserApproveLayer(otherSpv, { requester: spvAp.name, division: 'Finance & Accounting' } as Expense, chainCustom[0].role, chainCustom[0], testUsers), false);
  assert.equal(canUserApproveLayer(mgrDiv, { requester: spvAp.name, division: 'Finance & Accounting' } as Expense, chainCustom[0].role, chainCustom[0], testUsers), true);
});

test('UPDATE_USER_BATCH atomically updates fields/permissions and master data helpers track usage & propagate renames', () => {
  const { users, superAdminSettings } = ensureSuperAdminAccounts(structuredClone(DEFAULT_USERS));
  const target = users.find((u) => u.id === 'USR-07')!;

  const batchRes = applyUserAccessChange({
    users,
    superAdminSettings,
    action: 'UPDATE_USER_BATCH',
    payload: {
      userId: target.id,
      updates: {
        name: 'Siti Rahmawati Updated',
        position: 'Supervisor',
        role: 'approver',
        department: 'Finance & Accounting',
        subDivision: 'Tax',
        allowedNavMenus: ['dashboard', 'all', 'approval', 'profile']
      }
    }
  });
  assert.equal(batchRes.ok, true);
  const updatedTarget = batchRes.users.find((u) => u.id === target.id)!;
  assert.equal(updatedTarget.name, 'Siti Rahmawati Updated');
  assert.equal(updatedTarget.position, 'Supervisor');
  assert.equal(updatedTarget.role, 'approver');
  assert.equal(updatedTarget.department, 'Finance & Accounting');
  assert.equal(updatedTarget.subDivision, 'Tax');
  assert.deepEqual(updatedTarget.allowedNavMenus, ['dashboard', 'all', 'approval', 'profile']);

  // Usage counting & rename propagation
  const mockExpenses: Expense[] = [
    {
      id: 'EXP-T1',
      formNumber: 'RRK/T1',
      type: 'Pengajuan Dana',
      date: '2026-12-16',
      time: '09:00',
      requester: 'Siti Rahmawati Updated',
      division: 'Finance & Accounting',
      subDivision: 'Tax',
      regional: 'Jawa Barat',
      bank: 'BCA',
      title: 'Test Rename',
      status: 'Menunggu Approval',
      disburseMethod: 'Transfer',
      items: [{ desc: 'Item', qty: 1, price: 100000 }],
      approvalChain: []
    }
  ];
  const subUsage = countMasterEntityUsage({
    entityType: 'subDivision',
    value: 'Tax',
    division: 'Finance & Accounting',
    users: batchRes.users,
    expenses: mockExpenses
  });
  assert.equal(subUsage.usersCount, 1);
  assert.equal(subUsage.expensesCount, 1);
  assert.equal(subUsage.total, 2);

  const renamedSub = renameMasterEntityInState({
    entityType: 'subDivision',
    oldName: 'Tax',
    newName: 'Perpajakan',
    division: 'Finance & Accounting',
    positions: ['Operator / Staff', 'Supervisor'],
    departments: ['Finance & Accounting'],
    subDivisions: { 'Finance & Accounting': ['Tax', 'Accounting'] },
    regionals: ['Jawa Barat'],
    bankOptions: ['BCA'],
    users: batchRes.users,
    expenses: mockExpenses,
    divisionStructure: {},
    subDivisionStructures: { [makeSubDivisionKey('Finance & Accounting', 'Tax')]: { spv: 'auto' } },
    divisionApprovalRules: [{ division: 'Finance & Accounting', subDivision: 'Tax', layers: [] }]
  });
  assert.equal(renamedSub.ok, true);
  assert.deepEqual(renamedSub.subDivisions['Finance & Accounting'], ['Perpajakan', 'Accounting']);
  assert.equal(renamedSub.users.find((u) => u.id === target.id)?.subDivision, 'Perpajakan');
  assert.equal(renamedSub.expenses[0].subDivision, 'Perpajakan');
  assert.ok(renamedSub.subDivisionStructures[makeSubDivisionKey('Finance & Accounting', 'Perpajakan')]);
  assert.equal(renamedSub.divisionApprovalRules[0].subDivision, 'Perpajakan');
});

test('Perdin SOP calculator allows 0 workdays (pocket money only) and maps nights/days to qty while keeping unit price', () => {
  // 1. days = 0, nights = 2 -> Uang Makan 0, Uang Saku qty = 2 & price = tarif per malam (100.000)
  const zeroDaysSummary = calculatePerdinSopSummary({
    people: [{ name: 'Budi', gradeIdx: 0 }],
    policy: DEFAULT_PERDIN_POLICY,
    category: 'gt100_stay_a',
    days: 0,
    nights: 2
  });
  assert.equal(zeroDaysSummary.days, 0);
  assert.equal(zeroDaysSummary.nights, 2);
  assert.equal(zeroDaysSummary.totalPocket, 200000);
  assert.equal(zeroDaysSummary.totalMeal, 0);
  assert.equal(zeroDaysSummary.grandLimit, 200000);

  const zeroDaysItems = buildPerdinAllowanceItems({
    destination: 'Bandung',
    people: [{ name: 'Budi', gradeIdx: 0 }],
    policy: DEFAULT_PERDIN_POLICY,
    category: 'gt100_stay_a',
    days: 0,
    nights: 2
  });
  assert.equal(zeroDaysItems.length, 1);
  assert.match(zeroDaysItems[0].desc, /Uang Saku Perdin \(Bandung\)/);
  assert.equal(zeroDaysItems[0].qty, 2);
  assert.equal(zeroDaysItems[0].price, 100000);
  assert.equal(zeroDaysItems[0].isTaxablePph, false);

  // 2. Normal 3 days, 2 nights, 1 Staff -> qty reflects days/nights, price stays unit SOP rate
  const normalItems = buildPerdinAllowanceItems({
    destination: 'Surabaya',
    people: [{ name: 'Siti', gradeIdx: 0 }],
    policy: DEFAULT_PERDIN_POLICY,
    category: 'gt100_stay_a',
    days: 3,
    nights: 2
  });
  assert.equal(normalItems.length, 2);
  assert.equal(normalItems[0].qty, 2);
  assert.equal(normalItems[0].price, 100000);
  assert.equal(normalItems[1].qty, 3);
  assert.equal(normalItems[1].price, 150000);

  // 3. 2 people same grade (Staff) -> grouped with qty = nights * 2, unit price unchanged
  const sameGradeItems = buildPerdinAllowanceItems({
    destination: 'Solo',
    people: [
      { name: 'A', gradeIdx: 0 },
      { name: 'B', gradeIdx: 0 }
    ],
    policy: DEFAULT_PERDIN_POLICY,
    category: '60_100_no',
    days: 2,
    nights: 1
  });
  assert.equal(sameGradeItems.length, 2);
  assert.equal(sameGradeItems[0].qty, 2);
  assert.equal(sameGradeItems[0].price, 100000);
  assert.equal(sameGradeItems[1].qty, 4);
  assert.equal(sameGradeItems[1].price, 30000);

  // 4. 2 people different grades (Staff + Manager) -> separate rows preserving each unit price
  const diffGradeItems = buildPerdinAllowanceItems({
    destination: 'Medan',
    people: [
      { name: 'Staff', gradeIdx: 0 },
      { name: 'Manager', gradeIdx: 2 }
    ],
    policy: DEFAULT_PERDIN_POLICY,
    category: 'gt100_stay_b',
    days: 2,
    nights: 3
  });
  assert.equal(diffGradeItems.length, 4);
  assert.equal(diffGradeItems[0].qty, 3);
  assert.equal(diffGradeItems[0].price, 100000);
  assert.equal(diffGradeItems[1].qty, 3);
  assert.equal(diffGradeItems[1].price, 150000);
  assert.equal(diffGradeItems[2].qty, 2);
  assert.equal(diffGradeItems[2].price, 200000);
  assert.equal(diffGradeItems[3].qty, 2);
  assert.equal(diffGradeItems[3].price, 250000);

  // 5. 0 days, 0 nights -> returns empty array
  const emptyItems = buildPerdinAllowanceItems({
    destination: 'Bogor',
    people: [{ name: 'A', gradeIdx: 0 }],
    policy: DEFAULT_PERDIN_POLICY,
    category: '60_100_no',
    days: 0,
    nights: 0
  });
  assert.equal(emptyItems.length, 0);
});

test('Perdin Uang Saku and Uang Makan are exempt from LPJ across helpers, queues, and exports', () => {
  const users = structuredClone(DEFAULT_USERS);
  const accountingUser = users.find((u) => isStaffAccountingUser(u))!;

  const allowanceOnlyPerdin: Expense = {
    id: 'EXP-PDN-ONLY-ALLOWANCE',
    formNumber: 'RRK/PDN/OPS/PH0/2026/XII/901',
    type: 'Pengajuan Perjalanan Dinas',
    date: '2026-12-16',
    time: '09:00',
    requester: 'Budi',
    division: 'Operasional',
    title: 'Perdin Bandung Uang Saku & Makan',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '1234567890',
    accountName: 'Budi',
    items: [
      { desc: 'Uang Saku Perdin (Bandung)', qty: 2, price: 100000, disbursed: true },
      { desc: 'Uang Makan Perdin (Bandung)', qty: 3, price: 30000, disbursed: true }
    ],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }],
    lpjStatus: 'Belum Dikirim'
  };

  assert.equal(isPerdinAllowanceItem(allowanceOnlyPerdin.items[0]), true);
  assert.equal(isItemExemptFromLpj(allowanceOnlyPerdin.type, allowanceOnlyPerdin.items[0]), true);
  assert.equal(isItemExemptFromLpj('Pengajuan Dana', { desc: 'Uang Saku Event' }), false);
  assert.equal(getLpjRequiredItems(allowanceOnlyPerdin).length, 0);
  assert.equal(getPerdinExemptAllowanceTotal(allowanceOnlyPerdin), 290000);
  assert.equal(requiresLpjSubmission(allowanceOnlyPerdin), false);
  assert.equal(getLpjBaseAmount(allowanceOnlyPerdin), 0);

  // Excluded from LPJ monitor export target & LPJ Menggantung notifications
  const lpjTargets = getExportTargetExpenses({
    filteredExpenses: [allowanceOnlyPerdin],
    effectiveTab: 'lpj-monitor',
    filterLpjMode: 'GANTUNG'
  });
  assert.equal(lpjTargets.length, 0);

  const notifs = buildScopedNotifications([allowanceOnlyPerdin], accountingUser, users);
  assert.equal(notifs.filter((n) => n.category.includes('LPJ')).length, 0);

  const matrix = buildExportTabularMatrix([allowanceOnlyPerdin]);
  const lpjColIdx = matrix.headers.indexOf('Status LPJ');
  assert.equal(matrix.rows[0][lpjColIdx], 'Tidak Perlu LPJ');

  // Mixed Perdin: allowance + transport -> still requires LPJ, base excludes allowance
  const mixedPerdin: Expense = {
    ...allowanceOnlyPerdin,
    id: 'EXP-PDN-MIXED',
    formNumber: 'RRK/PDN/OPS/PH0/2026/XII/902',
    items: [
      { desc: 'Uang Saku Perdin (Bandung)', qty: 2, price: 100000, disbursed: true },
      { desc: 'Uang Makan Perdin (Bandung)', qty: 3, price: 30000, disbursed: true },
      { desc: 'Transport Lokal (Taksi)', qty: 1, price: 150000, disbursed: true }
    ]
  };
  assert.equal(requiresLpjSubmission(mixedPerdin), true);
  assert.equal(getLpjRequiredItems(mixedPerdin).length, 1);
  assert.equal(getPerdinExemptAllowanceTotal(mixedPerdin), 290000);
  assert.equal(getLpjBaseAmount(mixedPerdin), 150000);

  // Auto-reimburse with overrideDisbursedBase compares only against non-allowance LPJ base
  const autoReimburse = buildAutoReimburseFromLpjDeficit({
    originalExpense: mixedPerdin,
    verifiedRealizedAmount: 200000,
    accountingUser,
    existingExpenses: [mixedPerdin],
    overrideDisbursedBase: getLpjBaseAmount(mixedPerdin),
    now: new Date('2026-12-18T10:00:00')
  });
  assert.ok(autoReimburse);
  assert.equal(autoReimburse.disbursedAmount, 150000);
  assert.equal(autoReimburse.deficit, 50000);
});

test('applyFullDisbursementToExpense marks Finance-processed noNominal items disbursed without requiring nominal input', () => {
  const perdinNoNominal: Expense = {
    id: 'EXP-PDN-FIN-NO-INPUT',
    formNumber: 'RRK/PDN/OPS/PH0/2026/XII/903',
    type: 'Pengajuan Perjalanan Dinas',
    date: '2026-12-18',
    time: '09:00',
    requester: 'Siti',
    division: 'Operasional',
    title: 'Tiket & Hotel Perdin',
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA',
    accountNumber: '1234567890',
    accountName: 'Siti',
    items: [
      { desc: 'Tiket Pesawat (Diproses Finance)', qty: 1, price: 0, noNominalFinance: true }
    ],
    approvalChain: []
  };

  const disbursed = applyFullDisbursementToExpense({
    expense: perdinNoNominal,
    date: '2026-12-18',
    ref: '',
    proof: { fileName: 'bukti-booking.pdf', dataUrl: 'data:application/pdf;base64,AA==', pages: [] }
  });

  assert.equal(disbursed.status, 'Dicairkan');
  assert.equal(disbursed.items[0].disbursed, true);
  assert.equal(disbursed.items[0].disbursedDate, '2026-12-18');
  assert.equal(disbursed.items[0].price, 0);
});

test('LPJ surplus created by Accounting blocks final approval until refund transfer proof is uploaded and re-verified', () => {
  const users = structuredClone(DEFAULT_USERS);
  const accountingUser = users.find((u) => isStaffAccountingUser(u))!;
  const requesterUser = users.find((u) => u.name === 'Aditya Pratama') || {
    id: 'USR-ADITYA',
    name: 'Aditya Pratama',
    email: 'aditya@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff',
    department: 'Finance & Accounting',
    role: 'staff' as const,
    allowedUnits: ['Pengajuan Perjalanan Dinas'],
    allowedNavMenus: ['dashboard', 'all'],
    allowedPolicyMenus: []
  };
  const allUsers = users.some((u) => u.name === 'Aditya Pratama') ? users : [...users, requesterUser];

  const basePerdin: Expense = {
    id: 'EXP-LPJ-SURPLUS-1',
    formNumber: 'RRK/PDN/FA/PUS/2026/XII/001',
    type: 'Pengajuan Perjalanan Dinas',
    date: '2026-12-19',
    time: '09:00',
    requester: requesterUser.name,
    division: 'Finance & Accounting',
    title: 'Perjalanan Dinas Palembang',
    status: 'Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'BCA Syariah',
    accountNumber: '0142151265',
    accountName: requesterUser.name,
    items: [
      { desc: 'Uang Saku Perdin', qty: 2, price: 100000, disbursed: true },
      { desc: 'Uang Makan Perdin', qty: 2, price: 100000, disbursed: true },
      { desc: 'Transport Lokal', qty: 1, price: 60000, disbursed: true }
    ],
    approvalChain: [{ layer: 1, role: 'Manager', tier: 1, status: 'Approved' }],
    lpjStatus: 'Menunggu Verifikasi Accounting',
    lpjFile: 'nota_transport.pdf',
    lpjRealizedAmount: 60000,
    lpjMessages: []
  };

  assert.equal(getLpjBaseAmount(basePerdin), 60000);
  assert.equal(hasLpjRefundProof(basePerdin), false);

  // 1. Accounting verifies lower amount (55.000 vs base 60.000 -> surplus 5.000) without refund proof
  const firstDecision = applyLpjVerificationDecision({
    expense: basePerdin,
    requestedStatus: 'Disetujui Accounting',
    verifiedRealizedAmount: 55000,
    note: '',
    accountingUser,
    existingExpenses: [basePerdin],
    timestampStr: '19 Des 2026, 11:19'
  });

  assert.equal(firstDecision.requiresRefundAction, true);
  assert.equal(firstDecision.effectiveStatus, 'Menunggu Pengembalian Sisa');
  assert.equal(firstDecision.updatedExpense.lpjStatus, 'Menunggu Pengembalian Sisa');
  assert.equal(firstDecision.updatedExpense.lpjRefundAmount, 5000);
  assert.equal(firstDecision.autoReimburseResult, null);
  const firstMsg = firstDecision.updatedExpense.lpjMessages![0].text;
  assert.doesNotMatch(firstMsg, /bukti pengembalian.*valid/i);
  assert.match(firstMsg, /Rp 5\.000/);
  assert.match(firstMsg, /wajib mengembalikan sisa dana/i);

  // 2. Retroactive legacy broken record (marked 'Disetujui Accounting' with surplus and no proof)
  const legacyBroken: Expense = {
    ...basePerdin,
    lpjStatus: 'Disetujui Accounting',
    lpjVerifiedRealizedAmount: 55000,
    lpjRefundAmount: 5000,
    lpjRefundProofFile: undefined,
    lpjRefundProofDataUrl: undefined
  };
  assert.equal(needsLpjRefundSubmission(legacyBroken), true);
  assert.equal(getEffectiveLpjStatus(legacyBroken), 'Menunggu Pengembalian Sisa');

  // 3. Notifications & export filter targets reflect Menunggu Pengembalian Sisa
  const requesterNotifs = buildScopedNotifications(
    [firstDecision.updatedExpense],
    requesterUser,
    allUsers
  );
  assert.ok(requesterNotifs.some((n) => /pengembalian/i.test(n.category) || /sisa/i.test(n.desc)));

  const pushEvents = detectDesktopNotificationEvents({
    prevExpenses: [basePerdin],
    nextExpenses: [firstDecision.updatedExpense],
    activeUser: requesterUser,
    allUsers,
    divisionVisibility: DEFAULT_DIVISION_VISIBILITY
  });
  assert.ok(pushEvents.some((ev) => ev.dedupeKey.startsWith('push|lpj-refund-req|')));

  assert.equal(
    getExportTargetExpenses({
      filteredExpenses: [firstDecision.updatedExpense, legacyBroken],
      effectiveTab: 'lpj-monitor',
      filterLpjMode: 'MENUNGGU_REFUND'
    }).length,
    2
  );
  assert.equal(
    getExportTargetExpenses({
      filteredExpenses: [firstDecision.updatedExpense, legacyBroken],
      effectiveTab: 'lpj-monitor',
      filterLpjMode: 'GANTUNG'
    }).length,
    2
  );

  // 4. Requester uploads refund transfer proof -> returns to Menunggu Verifikasi Accounting
  const afterProof = applyLpjRefundSubmission({
    expense: firstDecision.updatedExpense,
    proofFile: {
      fileName: 'bukti_tf_5000.jpg',
      dataUrl: 'data:image/jpeg;base64,AA==',
      pages: ['data:image/jpeg;base64,AA==']
    },
    refundRef: 'TRF-REF-001',
    note: 'Sudah ditransfer ke rekening perusahaan',
    submitterName: requesterUser.name,
    submittedAt: '19 Des 2026, 12:00'
  });
  assert.equal(hasLpjRefundProof(afterProof), true);
  assert.equal(needsLpjRefundSubmission(afterProof), false);
  assert.equal(afterProof.lpjStatus, 'Menunggu Verifikasi Accounting');
  assert.equal(afterProof.lpjRefundProofFile, 'bukti_tf_5000.jpg');
  assert.equal(afterProof.lpjRefundRef, 'TRF-REF-001');

  // 5. Accounting re-verifies with proof attached -> approved cleanly
  const finalDecision = applyLpjVerificationDecision({
    expense: afterProof,
    requestedStatus: 'Disetujui Accounting',
    verifiedRealizedAmount: 55000,
    note: 'Mutasi sesuai',
    accountingUser,
    existingExpenses: [afterProof],
    timestampStr: '19 Des 2026, 12:15'
  });
  assert.equal(finalDecision.requiresRefundAction, false);
  assert.equal(finalDecision.effectiveStatus, 'Disetujui Accounting');
  assert.equal(finalDecision.updatedExpense.lpjStatus, 'Disetujui Accounting');
  assert.match(
    finalDecision.updatedExpense.lpjMessages!.at(-1)!.text,
    /LPJ & bukti pengembalian sisa dana Rp 5\.000 valid dan disetujui/i
  );
});

test('approval nominal limits enforce 0-25jt (SPV/Mgr+GM), >25-100jt (+Direktur), >100jt (+Direktur Utama) across matrix and custom rules', () => {
  const users = structuredClone(DEFAULT_USERS);
  const runChain = (netAmount: number, divisionApprovalRules: Parameters<typeof buildApprovalChainForRequest>[0]['divisionApprovalRules'] = []) =>
    buildApprovalChainForRequest({
      unitType: 'Pengajuan Dana',
      netAmount,
      isUrgent: false,
      pphRate: 0,
      isOverLimit: false,
      division: 'Operasional Pusat',
      isTaxBorneByCompany: false,
      requesterName: 'Abdullah',
      users,
      approvalMatrix: DEFAULT_APPROVAL_MATRIX,
      divisionApprovalRules,
      divisionStructure: {}
    });

  // Standard matrix boundaries
  for (const amt of [0, 5_000_000, 25_000_000]) {
    const chain = runChain(amt);
    assert.ok(chain.some((c) => c.tier === 1), `Expected tier 1 (SPV/Manager) for Rp ${amt}`);
    assert.ok(chain.some((c) => c.tier === 2), `Expected tier 2 (GM) for Rp ${amt}`);
    assert.equal(chain.some((c) => (c.tier || 0) >= 3), false, `Did not expect Direktur+ for Rp ${amt}`);
  }

  for (const amt of [25_000_001, 50_000_000, 100_000_000]) {
    const chain = runChain(amt);
    assert.ok(chain.some((c) => c.tier === 1), `Expected tier 1 for Rp ${amt}`);
    assert.ok(chain.some((c) => c.tier === 2), `Expected tier 2 (GM) for Rp ${amt}`);
    assert.ok(chain.some((c) => c.tier === 3), `Expected tier 3 (Direktur) for Rp ${amt}`);
    assert.equal(chain.some((c) => c.tier === 4), false, `Did not expect Direktur Utama for Rp ${amt}`);
  }

  for (const amt of [100_000_001, 150_000_000]) {
    const chain = runChain(amt);
    assert.ok(chain.some((c) => c.tier === 3), `Expected tier 3 (Direktur) for Rp ${amt}`);
    assert.ok(chain.some((c) => c.tier === 4), `Expected tier 4 (Direktur Utama) for Rp ${amt}`);
  }

  // Default custom rule template has all 4 layers matching matrix
  const defaultLayers = buildDefaultDivisionRuleLayers(DEFAULT_APPROVAL_MATRIX);
  assert.equal(defaultLayers.length, 4);
  assert.deepEqual(
    defaultLayers.map((l) => l.minAmount),
    [0, 0, 25_000_000, 100_000_000]
  );
  assert.equal(getDefaultMinAmountForRuleRole('Direktur Utama', DEFAULT_APPROVAL_MATRIX), 100_000_000);
  assert.equal(getDefaultMinAmountForRuleRole('Direktur Bagian', DEFAULT_APPROVAL_MATRIX), 25_000_000);
  assert.equal(getDefaultMinAmountForRuleRole('General Manager', DEFAULT_APPROVAL_MATRIX), 0);

  // Legacy broken custom rules (like live Account Payable with GM=10jt, DirUtama=25jt, trailing duplicate DirBagian)
  const legacyRules = [
    {
      division: 'Account Payable',
      layers: [
        { role: 'Manager', assignedUserId: 'USR-02', minAmount: 0 },
        { role: 'General Manager', assignedUserId: 'USR-03', minAmount: 10_000_000 },
        { role: 'Direktur Bagian', assignedUserId: 'USR-04', minAmount: 25_000_000 },
        { role: 'Direktur Utama', assignedUserId: 'USR-DIRUT', minAmount: 25_000_000 },
        { role: 'Direktur Bagian', assignedUserId: 'USR-04', minAmount: 25_000_000 },
        { role: 'Direktur Bagian', assignedUserId: '', minAmount: 25_000_000 }
      ]
    },
    {
      division: 'Finance & Accounting',
      subDivision: 'Account Payable',
      layers: [
        { role: 'Supervisor / Manager', assignedUserId: '', minAmount: 0 },
        { role: 'General Manager', assignedUserId: '', minAmount: 0 },
        { role: 'Direktur Bagian', assignedUserId: '', minAmount: 25_000_000 }
      ]
    }
  ];

  // Runtime guard even before migration: raw stale DirUtama=25jt does NOT trigger at 30jt, and missing DirUtama triggers at 120jt
  const rawStaleRule = [
    {
      division: 'Finance & Accounting',
      layers: [
        { role: 'Manager', assignedUserId: '', minAmount: 0 },
        { role: 'General Manager', assignedUserId: '', minAmount: 0 },
        { role: 'Direktur Bagian', assignedUserId: '', minAmount: 25_000_000 },
        { role: 'Direktur Utama', assignedUserId: '', minAmount: 25_000_000 }
      ]
    }
  ];
  assert.equal(runChain(30_000_000, rawStaleRule).some((c) => c.tier === 4), false);
  assert.equal(runChain(120_000_000, rawStaleRule).some((c) => c.tier === 4), true);

  const rawMissingDirUtama = [
    {
      division: 'Finance & Accounting',
      layers: [
        { role: 'Manager', assignedUserId: '', minAmount: 0 },
        { role: 'General Manager', assignedUserId: '', minAmount: 0 },
        { role: 'Direktur Bagian', assignedUserId: '', minAmount: 25_000_000 }
      ]
    }
  ];
  assert.equal(runChain(120_000_000, rawMissingDirUtama).some((c) => c.tier === 4), true);

  // Normalization cleans both legacy rules cleanly and preserves assigned users
  assert.ok(getDivisionRuleThresholdIssues(legacyRules[0], DEFAULT_APPROVAL_MATRIX).length > 0);
  const normalized = normalizeDivisionApprovalRules(legacyRules, DEFAULT_APPROVAL_MATRIX);

  assert.equal(normalized[0].layers.length, 4);
  assert.deepEqual(
    normalized[0].layers.map((l) => l.minAmount),
    [0, 0, 25_000_000, 100_000_000]
  );
  assert.equal(normalized[0].layers[0].assignedUserId, 'USR-02');
  assert.equal(normalized[0].layers[3].assignedUserId, 'USR-DIRUT');
  assert.equal(getDivisionRuleThresholdIssues(normalized[0], DEFAULT_APPROVAL_MATRIX).length, 0);

  assert.equal(normalized[1].layers.length, 4);
  assert.equal(normalized[1].layers[3].role, 'Direktur Utama');
  assert.equal(normalized[1].layers[3].minAmount, 100_000_000);
  assert.equal(getDivisionRuleThresholdIssues(normalized[1], DEFAULT_APPROVAL_MATRIX).length, 0);
});

test('onSaveUserBatch -> dispatchUserAccessChange -> applyUserAccessChange updates allowedNavMenus using payload.updates and rejects empty/no-op/legacy payloads', () => {
  const { users, superAdminSettings } = ensureSuperAdminAccounts(structuredClone(DEFAULT_USERS));
  const releaser = users.find((u) => getSuperAdminRole(u) === 'releaser')!;
  const maker = users.find((u) => getSuperAdminRole(u) === 'maker')!;
  const asep: UserAccount = ensureUserGranularPermissions({
    id: 'USR-ASEP-TEST',
    name: 'Asep Munaji',
    email: 'asep.test@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Finance & Accounting',
    role: 'approver',
    superAdminRole: 'none',
    allowedUnits: ['Pengajuan Dana', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  });
  const baseUsers = [...users, asep];

  // 1. Direct save by Releaser removing 'disbursement' menu chip
  const req = buildUserBatchDispatchInput({
    targetUser: asep,
    userId: asep.id,
    patch: {
      name: asep.name,
      email: asep.email,
      pin: asep.pin,
      position: asep.position,
      department: asep.department,
      subDivision: '',
      directSupervisorId: '',
      superAdminRole: 'none',
      allowedUnits: ['Pembayaran Supplier', 'Pengajuan Dana'], // reordered only -> must NOT be listed as changed
      allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
      allowedPolicyMenus: []
    }
  });
  assert.deepEqual(req.changedFields, ['Menu Navigasi']);
  assert.ok('updates' in req.payload);
  assert.equal('patch' in req.payload, false);

  const directRes = runUserAccessDispatchConfirm({
    users: baseUsers,
    superAdminSettings,
    pendingUserAccessChanges: [],
    actor: releaser,
    request: req,
    nowStr: '20 Des 2026, 00:20'
  });
  assert.equal(directRes.ok, true);
  if (!directRes.ok || directRes.queued) assert.fail('Expected direct save to succeed immediately');
  assert.equal(directRes.toastType, 'success');
  const updatedAsep = directRes.users.find((u) => u.id === asep.id)!;
  assert.equal(updatedAsep.allowedNavMenus.includes('disbursement'), false);

  // 2. Maker queues change with payload.updates -> Releaser applies it cleanly
  const queuedRes = runUserAccessDispatchConfirm({
    users: baseUsers,
    superAdminSettings: { requireMakerReleaser: true, _defaultsSeeded: true },
    pendingUserAccessChanges: [],
    actor: maker,
    request: req,
    nowStr: '20 Des 2026, 00:21',
    pendingId: 'UAC-TEST-1'
  });
  assert.equal(queuedRes.ok, true);
  if (!queuedRes.ok || !queuedRes.queued) assert.fail('Expected Maker change to be queued');
  assert.equal(queuedRes.toastType, 'info');
  assert.ok('updates' in queuedRes.pendingItem.payload);
  assert.equal('patch' in queuedRes.pendingItem.payload, false);
  const releasedRes = applyUserAccessChange({
    users: baseUsers,
    superAdminSettings: { requireMakerReleaser: true, _defaultsSeeded: true },
    action: queuedRes.pendingItem.action,
    payload: queuedRes.pendingItem.payload
  });
  assert.equal(releasedRes.ok, true);
  assert.equal(releasedRes.users.find((u) => u.id === asep.id)!.allowedNavMenus.includes('disbursement'), false);

  // 3. Empty or no-op patch must fail with error (never show success toast)
  const emptyReq = buildUserBatchDispatchInput({
    targetUser: asep,
    userId: asep.id,
    patch: {}
  });
  assert.deepEqual(emptyReq.changedFields, []);
  const emptyRes = runUserAccessDispatchConfirm({
    users: baseUsers,
    superAdminSettings,
    pendingUserAccessChanges: [],
    actor: releaser,
    request: emptyReq,
    nowStr: '20 Des 2026, 00:22'
  });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.toastType, 'error');

  const noOpReq = buildUserBatchDispatchInput({
    targetUser: asep,
    userId: asep.id,
    patch: {
      pin: '   ',
      allowedNavMenus: [...asep.allowedNavMenus].reverse()
    }
  });
  assert.deepEqual(noOpReq.changedFields, []);
  const noOpRes = runUserAccessDispatchConfirm({
    users: baseUsers,
    superAdminSettings,
    pendingUserAccessChanges: [],
    actor: releaser,
    request: noOpReq,
    nowStr: '20 Des 2026, 00:23'
  });
  assert.equal(noOpRes.ok, false);
  assert.equal(noOpRes.toastType, 'error');

  // 4. Legacy payload.patch MUST be rejected (no fallback allowed)
  const legacyPatchRes = applyUserAccessChange({
    users: baseUsers,
    superAdminSettings,
    action: 'UPDATE_USER_BATCH',
    payload: {
      userId: asep.id,
      patch: {
        allowedNavMenus: ['dashboard', 'profile']
      }
    }
  });
  assert.equal(legacyPatchRes.ok, false);
  assert.equal(legacyPatchRes.users.find((u) => u.id === asep.id)!.allowedNavMenus.includes('disbursement'), true);
});

test('canUserDisburse checks ONLY explicit disbursement menu while ensureUserGranularPermissions preserves Super Admin stored disbursement and defaults SPV/Admin Finance', () => {
  // 1. Finance Manager, Finance SPV, finance_admin role, and Super Admin WITHOUT explicit menu -> false
  const finMgrNoMenu: UserAccount = {
    id: 'USR-FIN-MGR',
    name: 'Asep Munaji',
    email: 'asep@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Finance & Accounting',
    role: 'approver',
    superAdminRole: 'none',
    allowedUnits: ['Pengajuan Dana'],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  };
  const finAdminRoleNoMenu: UserAccount = {
    ...finMgrNoMenu,
    id: 'USR-FIN-ADMIN',
    position: 'SPV Finance',
    role: 'finance_admin'
  };
  const superAdminNoMenu = ensureUserGranularPermissions({
    ...finMgrNoMenu,
    id: 'USR-SA-NO-DISB',
    superAdminRole: 'releaser',
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile', 'users']
  });
  assert.equal(canUserDisburse(finMgrNoMenu), false);
  assert.equal(canUserDisburse(finAdminRoleNoMenu), false);
  assert.equal(canUserDisburse(superAdminNoMenu), false);
  // Super Admin still receives all other nav and policy menus automatically
  assert.equal(superAdminNoMenu.allowedPolicyMenus.includes('matrix'), true);
  assert.equal(superAdminNoMenu.allowedPolicyMenus.includes('perdin-policy'), true);
  assert.equal(superAdminNoMenu.allowedNavMenus.includes('disbursement'), false);

  // 2. Super Admin WITH explicit menu keeps it, and non-Finance WITH explicit menu can disburse
  const superAdminWithMenu = ensureUserGranularPermissions({
    ...finMgrNoMenu,
    id: 'USR-SA-WITH-DISB',
    superAdminRole: 'maker',
    allowedNavMenus: ['dashboard', 'disbursement']
  });
  assert.equal(canUserDisburse(superAdminWithMenu), true);
  assert.equal(superAdminWithMenu.allowedNavMenus.includes('disbursement'), true);

  const nonFinanceWithMenu: UserAccount = {
    ...finMgrNoMenu,
    id: 'USR-NONFIN-DISB',
    position: 'Staff',
    department: 'CREM',
    role: 'staff',
    allowedNavMenus: ['dashboard', 'disbursement']
  };
  assert.equal(canUserDisburse(nonFinanceWithMenu), true);

  // 3. Default templates for SPV Finance and Admin Finance carry disbursement chip when allowedNavMenus is empty
  const newSpvFinance = ensureUserGranularPermissions({
    ...finMgrNoMenu,
    id: 'USR-NEW-SPV-FIN',
    position: 'SPV Finance',
    role: 'finance_admin',
    allowedNavMenus: []
  });
  const newAdminFinance = ensureUserGranularPermissions({
    ...finMgrNoMenu,
    id: 'USR-NEW-ADM-FIN',
    position: 'Admin Finance',
    role: 'staff',
    allowedNavMenus: []
  });
  assert.equal(newSpvFinance.allowedNavMenus.includes('disbursement'), true);
  assert.equal(newAdminFinance.allowedNavMenus.includes('disbursement'), true);
  assert.equal(newAdminFinance.allowedNavMenus.includes('approval'), false);

  // 4. Procurement LPJ delegation retains legacy Finance position/dept rule independently
  const procExpense = {
    id: 'EXP-PROC-1',
    type: 'Pengajuan Pengadaan Barang',
    isReimburse: false,
    requester: 'Other User'
  } as Expense;
  assert.equal(canUserSubmitProcurementLpj(finMgrNoMenu), true);
  assert.equal(canUserSubmitLpjForExpense(finMgrNoMenu, procExpense), true);
  assert.equal(canUserSubmitProcurementLpj(nonFinanceWithMenu), false);
  assert.equal(canUserSubmitLpjForExpense(nonFinanceWithMenu, procExpense), false);
});

test('canUseSimpleDisbursement enforces unit mode, empty logs, Siap Dicairkan status, and non-percentage supplier mode', () => {
  assert.equal(getUnitDisbursementMode('Pembayaran Supplier'), 'simple_proof_note');
  assert.equal(getUnitDisbursementMode('Pengajuan Pengadaan Barang'), 'multi_batch');
  assert.equal(getUnitDisbursementMode('Pengajuan Dana'), 'standard_full');
  assert.equal(getUnitDisbursementMode('Pengajuan Perjalanan Dinas'), 'standard_full');
  assert.equal(getUnitDisbursementMode('Pengajuan Snack Meeting'), 'standard_full');

  assert.equal(isSimpleDisbursementUnit('Pembayaran Supplier'), true);
  assert.equal(isSimpleDisbursementUnit('Pengajuan Pengadaan Barang'), false);

  const baseSup: Pick<Expense, 'type' | 'status' | 'disbursementLogs' | 'supplierPaymentMode'> = {
    type: 'Pembayaran Supplier',
    status: 'Siap Dicairkan',
    disbursementLogs: [],
    supplierPaymentMode: 'full'
  };

  assert.equal(canUseSimpleDisbursement(baseSup), true);
  assert.equal(canUseSimpleDisbursement({ ...baseSup, supplierPaymentMode: undefined }), true);
  assert.equal(canUseSimpleDisbursement({ ...baseSup, supplierPaymentMode: 'percentage' }), false);
  assert.equal(canUseSimpleDisbursement({ ...baseSup, status: 'Dicairkan Parsial' }), false);
  assert.equal(canUseSimpleDisbursement({ ...baseSup, status: 'Hold Finance' }), false);
  assert.equal(canUseSimpleDisbursement({ ...baseSup, status: 'Dicairkan' }), false);
  assert.equal(
    canUseSimpleDisbursement({
      ...baseSup,
      disbursementLogs: [
        { date: '2026-12-20', itemsSummary: 'Item A', vendorAccount: 'BCA', method: 'Transfer', amount: 1000 }
      ]
    }),
    false
  );
  assert.equal(canUseSimpleDisbursement({ ...baseSup, type: 'Pengajuan Pengadaan Barang' }), false);
});

test('applyPartialDisbursementToExpense handles simple mode total net, note without touching ref, and stale-status guard', () => {
  const supExp = {
    id: 'EXP-SUP-SIMPLE',
    formNumber: 'RRK/SUP/PS/PST/2026/XII/099',
    type: 'Pembayaran Supplier',
    date: '2026-12-20',
    time: '09:00',
    requester: 'Hendri',
    division: 'Pengadaan & Supplier',
    regional: 'Pusat',
    title: 'Pembayaran Bahan Baku',
    isUrgent: false,
    status: 'Siap Dicairkan',
    disburseMethod: 'Transfer',
    bank: 'Mandiri',
    accountNumber: '1330098127611',
    accountName: 'PT Sumber Unggas',
    hasPpn: true,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    supplierPaymentMode: 'full',
    items: [
      { desc: 'Ayam Fillet', qty: 100, price: 42000, disbursed: false },
      { desc: 'Tepung Bumbu', qty: 50, price: 28000, disbursed: false }
    ],
    approvalChain: [],
    disbursementLogs: [],
    lpjStatus: 'Belum Dikirim',
    lpjMessages: []
  } as Expense;

  const expectedNet = calculateExpenseTotals(supExp).net;
  assert.equal(expectedNet, Math.round((4200000 + 1400000) * 1.11)); // 6.216.000
  const dest = formatDisbursementDestination(supExp);
  assert.equal(dest, 'Mandiri · 1330098127611 · a.n. PT Sumber Unggas');

  const okRes = applyPartialDisbursementToExpense({
    expense: supExp,
    picks: [
      { idx: 0, realized: 4200000 },
      { idx: 1, realized: 1400000 }
    ],
    vendorAcc: dest,
    ref: '',
    today: '2026-12-20',
    proof: { fileName: 'bukti.jpg', dataUrl: 'data:image/jpeg;base64,abc', pages: [] },
    options: { note: '  Transfer via MCM batch pagi  ', useSimpleTotalNet: true }
  });
  assert.equal(okRes.ok, true);
  if (!okRes.ok) return;
  assert.equal(okRes.batchAmount, expectedNet);
  assert.equal(okRes.allDone, true);
  assert.equal(okRes.expense.status, 'Dicairkan');
  assert.equal(okRes.expense.disbursementLogs?.length, 1);
  assert.equal(okRes.expense.disbursementLogs?.[0].amount, expectedNet);
  assert.equal(okRes.expense.disbursementLogs?.[0].vendorAccount, dest);
  assert.equal(okRes.expense.disbursementLogs?.[0].ref, '');
  assert.equal(okRes.expense.disbursementLogs?.[0].note, 'Transfer via MCM batch pagi');

  // Empty note omitted
  const noNoteRes = applyPartialDisbursementToExpense({
    expense: supExp,
    picks: [
      { idx: 0, realized: 4200000 },
      { idx: 1, realized: 1400000 }
    ],
    vendorAcc: dest,
    ref: '',
    today: '2026-12-20',
    options: { note: '   ', useSimpleTotalNet: true }
  });
  assert.equal(noNoteRes.ok, true);
  if (noNoteRes.ok) {
    assert.equal(noNoteRes.expense.disbursementLogs?.[0].note, undefined);
  }

  // Stale status guard (already disbursed by another officer)
  const staleRes = applyPartialDisbursementToExpense({
    expense: okRes.expense,
    picks: [{ idx: 0, realized: 4200000 }],
    vendorAcc: dest,
    ref: '',
    today: '2026-12-20',
    options: { useSimpleTotalNet: true }
  });
  assert.equal(staleRes.ok, false);
  if (!staleRes.ok) {
    assert.equal(staleRes.reason, 'stale_status');
  }

  // Legacy partial mode (percentage supplier) keeps DPP sum and Dicairkan Parsial status
  const pctSup: Expense = {
    ...supExp,
    id: 'EXP-SUP-PCT',
    supplierPaymentMode: 'percentage',
    supplierPaymentPercentage: 50
  };
  const legacyRes = applyPartialDisbursementToExpense({
    expense: pctSup,
    picks: [{ idx: 0, realized: 4200000 }],
    vendorAcc: 'Manual BCA',
    ref: '',
    today: '2026-12-20'
  });
  assert.equal(legacyRes.ok, true);
  if (legacyRes.ok) {
    assert.equal(legacyRes.batchAmount, 4200000);
    assert.equal(legacyRes.expense.status, 'Dicairkan Parsial');
    assert.equal(legacyRes.expense.disbursementLogs?.[0].amount, 4200000);
  }
});

test('applyBatchDisbursementToExpenses records total net only for eligible simple-mode docs in a mixed batch', () => {
  const makeBase = (overrides: Partial<Expense>): Expense =>
    ({
      id: 'E',
      formNumber: 'FRM',
      type: 'Pembayaran Supplier',
      date: '2026-12-20',
      time: '09:00',
      requester: 'Req',
      division: 'Pengadaan & Supplier',
      regional: 'Pusat',
      title: 'Test',
      isUrgent: false,
      status: 'Siap Dicairkan',
      disburseMethod: 'Transfer',
      bank: 'BCA',
      accountNumber: '123456',
      accountName: 'Vendor',
      hasPpn: true,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [{ desc: 'Barang', qty: 10, price: 100000, disbursed: false }],
      approvalChain: [],
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: [],
      ...overrides
    }) as Expense;

  const eligibleSimple = makeBase({ id: 'E-SIMPLE', supplierPaymentMode: 'full' }); // DPP 1.000.000, Net 1.110.000
  const pctSup = makeBase({ id: 'E-PCT', supplierPaymentMode: 'percentage', supplierPaymentPercentage: 50 }); // Legacy DPP 1.000.000
  const alreadyPartialSup = makeBase({
    id: 'E-PARTIAL',
    status: 'Dicairkan Parsial',
    items: [
      { desc: 'Item 1', qty: 1, price: 500000, disbursed: true },
      { desc: 'Item 2', qty: 1, price: 1000000, disbursed: false }
    ],
    disbursementLogs: [
      { date: '2026-12-19', itemsSummary: 'Item 1', vendorAccount: 'BCA 123456', method: 'Transfer', amount: 500000 }
    ]
  });
  const procGoods = makeBase({ id: 'E-PROC', type: 'Pengajuan Pengadaan Barang' }); // Legacy DPP 1.000.000

  const { updatedDocs } = applyBatchDisbursementToExpenses({
    expenses: [eligibleSimple, pctSup, alreadyPartialSup, procGoods],
    selectedIds: new Set(['E-SIMPLE', 'E-PCT', 'E-PARTIAL', 'E-PROC']),
    date: '2026-12-20',
    proof: { fileName: 'batch.pdf', dataUrl: 'data:application/pdf;base64,xyz', pages: [] }
  });

  const byId = new Map(updatedDocs.map((d) => [d.id, d]));
  assert.equal(byId.get('E-SIMPLE')?.disbursementLogs?.[0].amount, 1110000);
  assert.equal(byId.get('E-PCT')?.disbursementLogs?.[0].amount, 1000000);
  assert.equal(byId.get('E-PARTIAL')?.disbursementLogs?.[1].amount, 1000000);
  assert.equal(byId.get('E-PROC')?.disbursementLogs?.[0].amount, 1000000);
});

test('Pembayaran Supplier without LPJ activity is excluded from LPJ queues, sidebar, KPI, notifications, exports, and blocked from verify/auto-reimburse', () => {
  assert.equal(isUnitLpjRequired('Pembayaran Supplier'), false);
  assert.equal(isUnitLpjRequired('Pengajuan Dana'), true);
  assert.equal(isUnitLpjRequired('Pengajuan Pengadaan Barang'), true);
  assert.equal(isUnitLpjRequired('Pengajuan Perjalanan Dinas'), true);
  assert.equal(isUnitLpjRequired('Pengajuan Snack Meeting'), true);

  const reqUser: UserAccount = {
    id: 'USR-REQ-SUP',
    name: 'Hendri Supplier',
    email: 'hendri@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff',
    department: 'Pengadaan & Supplier',
    role: 'staff',
    allowedUnits: ['Pembayaran Supplier', 'Pengajuan Dana', 'Pengajuan Perjalanan Dinas'],
    allowedNavMenus: ['dashboard', 'all', 'lpj-monitor'],
    allowedPolicyMenus: []
  };
  const accUser: UserAccount = {
    id: 'USR-ACC-SUP',
    name: 'Rani Accounting',
    email: 'rani@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff Accounting',
    department: 'Finance & Accounting',
    role: 'staff',
    allowedUnits: ['Pembayaran Supplier', 'Pengajuan Dana', 'Pengajuan Perjalanan Dinas'],
    allowedNavMenus: ['dashboard', 'all', 'lpj-monitor'],
    allowedPolicyMenus: ['can_verify_lpj']
  };

  const cleanSupplier: Expense = {
    id: 'EXP-SUP-CLEAN',
    formNumber: 'RRK/SUP/PS/PST/2026/XII/101',
    type: 'Pembayaran Supplier',
    date: '2026-12-20',
    time: '09:00',
    requester: 'Hendri Supplier',
    division: 'Pengadaan & Supplier',
    regional: 'Pusat',
    title: 'Bayar Ayam Fillet',
    isUrgent: false,
    status: 'Dicairkan',
    disbursedDate: '2026-12-20',
    disburseMethod: 'Transfer',
    bank: 'Mandiri',
    accountNumber: '1330098127611',
    accountName: 'PT Sumber Unggas',
    hasPpn: true,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    items: [{ desc: 'Ayam Fillet', qty: 10, price: 100000, disbursed: true }],
    approvalChain: [],
    disbursementLogs: [
      { date: '2026-12-20', itemsSummary: 'Ayam Fillet', vendorAccount: 'Mandiri', method: 'Transfer', amount: 1110000 }
    ],
    lpjStatus: 'Belum Dikirim',
    lpjMessages: []
  } as Expense;

  const prevCleanSupplier: Expense = { ...cleanSupplier, status: 'Siap Dicairkan', disbursedDate: undefined };

  // (a) No LPJ activity -> excluded everywhere
  assert.equal(hasLpjActivity(cleanSupplier), false);
  assert.equal(requiresLpjSubmission(cleanSupplier), false);
  assert.equal(getLpjBaseAmount(cleanSupplier), 0);

  const lpjMonitorExport = getExportTargetExpenses({
    filteredExpenses: [cleanSupplier],
    effectiveTab: 'lpj-monitor',
    filterLpjMode: 'ALL'
  });
  assert.equal(lpjMonitorExport.length, 0);

  // Sidebar lpjPending & Analytics Gantung LPJ formula
  const lpjPendingCount = [cleanSupplier].filter(
    (e) =>
      requiresLpjSubmission(e) &&
      (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
      getEffectiveLpjStatus(e) !== 'Disetujui Accounting'
  ).length;
  assert.equal(lpjPendingCount, 0);

  // Scoped bell notifications
  const reqNotifs = buildScopedNotifications([cleanSupplier], reqUser, [reqUser, accUser]);
  assert.equal(reqNotifs.some((n) => n.exp.id === cleanSupplier.id && n.category.includes('LPJ')), false);
  const accNotifs = buildScopedNotifications([cleanSupplier], accUser, [reqUser, accUser]);
  assert.equal(accNotifs.some((n) => n.exp.id === cleanSupplier.id && n.category.includes('LPJ')), false);

  // Desktop push notifications when transitioning to Dicairkan
  const desktopEvts = detectDesktopNotificationEvents({
    prevExpenses: [prevCleanSupplier],
    nextExpenses: [cleanSupplier],
    activeUser: reqUser,
    allUsers: [reqUser, accUser]
  });
  assert.equal(desktopEvts.some((ev) => ev.kind === 'lpj_ready' || ev.kind === 'lpj_accounting'), false);

  // Export matrix shows Tidak Perlu LPJ
  const matrix = buildExportTabularMatrix([cleanSupplier]);
  const lpjColIdx = matrix.headers.indexOf('Status LPJ');
  assert.ok(lpjColIdx >= 0);
  assert.equal(matrix.rows[0][lpjColIdx], 'Tidak Perlu LPJ');

  // Defensive guards: verify & auto-reimburse blocked even if realized > disbursed
  const verifyRes = applyLpjVerificationDecision({
    expense: cleanSupplier,
    requestedStatus: 'Disetujui Accounting',
    verifiedRealizedAmount: 2000000,
    note: 'Coba verifikasi',
    accountingUser: accUser,
    existingExpenses: [cleanSupplier],
    timestampStr: '20 Des 2026, 10:00'
  });
  assert.equal(verifyRes.blocked, true);
  assert.equal(verifyRes.autoReimburseResult, null);
  assert.equal(verifyRes.updatedExpense.lpjStatus, 'Belum Dikirim');
  assert.equal(
    buildAutoReimburseFromLpjDeficit({
      originalExpense: cleanSupplier,
      verifiedRealizedAmount: 2000000,
      accountingUser: accUser,
      existingExpenses: [cleanSupplier]
    }),
    null
  );

  // (b) Grandfathered: Pembayaran Supplier waiting refund STAYS in LPJ flow everywhere
  const refundSupplier: Expense = {
    ...cleanSupplier,
    id: 'EXP-SUP-REFUND',
    lpjStatus: 'Menunggu Pengembalian Sisa',
    lpjRefundAmount: 150000,
    lpjFile: 'nota_lama.pdf',
    lpjSubmittedDate: '19 Des 2026, 14:00'
  };
  assert.equal(hasLpjActivity(refundSupplier), true);
  assert.equal(requiresLpjSubmission(refundSupplier), true);
  assert.equal(getLpjBaseAmount(refundSupplier), 1110000);

  const refundExport = getExportTargetExpenses({
    filteredExpenses: [cleanSupplier, refundSupplier],
    effectiveTab: 'lpj-monitor',
    filterLpjMode: 'MENUNGGU_REFUND'
  });
  assert.deepEqual(
    refundExport.map((e) => e.id),
    ['EXP-SUP-REFUND']
  );
  const refundGantung = [cleanSupplier, refundSupplier].filter(
    (e) =>
      requiresLpjSubmission(e) &&
      (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
      getEffectiveLpjStatus(e) !== 'Disetujui Accounting'
  );
  assert.deepEqual(
    refundGantung.map((e) => e.id),
    ['EXP-SUP-REFUND']
  );
  const refundNotifs = buildScopedNotifications([cleanSupplier, refundSupplier], reqUser, [reqUser, accUser]);
  assert.equal(refundNotifs.some((n) => n.exp.id === refundSupplier.id && n.category.includes('Pengembalian Sisa')), true);

  // Other grandfathered states also stay active
  assert.equal(requiresLpjSubmission({ ...cleanSupplier, lpjStatus: 'Menunggu Verifikasi Accounting' }), true);
  assert.equal(requiresLpjSubmission({ ...cleanSupplier, lpjStatus: 'Perlu Revisi' }), true);
  assert.equal(requiresLpjSubmission({ ...cleanSupplier, lpjStatus: 'Disetujui Accounting' }), true);
  assert.equal(requiresLpjSubmission({ ...cleanSupplier, lpjFile: 'lama.jpg' }), true);

  // (c) Other units & Perjalanan Dinas unchanged
  const danaExp: Expense = { ...cleanSupplier, id: 'EXP-DANA', type: 'Pengajuan Dana' };
  const snackExp: Expense = { ...cleanSupplier, id: 'EXP-SNK', type: 'Pengajuan Snack Meeting' };
  const procExp: Expense = { ...cleanSupplier, id: 'EXP-PGD', type: 'Pengajuan Pengadaan Barang' };
  const perdinAllowanceOnly: Expense = {
    ...cleanSupplier,
    id: 'EXP-PDN-ALLOW',
    type: 'Pengajuan Perjalanan Dinas',
    items: [{ desc: 'Uang Saku Perdin', qty: 1, price: 200000, disbursed: true }]
  };
  const perdinMixed: Expense = {
    ...cleanSupplier,
    id: 'EXP-PDN-MIX',
    type: 'Pengajuan Perjalanan Dinas',
    items: [
      { desc: 'Uang Saku Perdin', qty: 1, price: 200000, disbursed: true },
      { desc: 'Hotel Jakarta', qty: 1, price: 500000, disbursed: true }
    ]
  };
  assert.equal(requiresLpjSubmission(danaExp), true);
  assert.equal(requiresLpjSubmission(snackExp), true);
  assert.equal(requiresLpjSubmission(procExp), true);
  assert.equal(requiresLpjSubmission(perdinAllowanceOnly), false);
  assert.equal(requiresLpjSubmission(perdinMixed), true);
});

