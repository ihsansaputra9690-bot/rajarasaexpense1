export const STORAGE_KEY = 'raja_rasa_expense_v9';
export const THEME_STORAGE_KEY = 'raja_rasa_theme_mode';
export const SHOW_QUICK_LOGIN_LIST = true;
export const LOCK_REQUESTER_TO_LOGIN_USER = true;

export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || ""
};

export const UNIT_TYPES = [
  'Pengajuan Dana',
  'Pengajuan Pengadaan Barang',
  'Pembayaran Supplier',
  'Pengajuan Perjalanan Dinas',
  'Pengajuan Snack Meeting'
] as const;

export type UnitType = (typeof UNIT_TYPES)[number];

export const MULTI_BATCH_UNITS: string[] = [
  'Pengajuan Pengadaan Barang',
  'Pembayaran Supplier'
];

export type UnitDisbursementMode = 'simple_proof_note' | 'multi_batch' | 'standard_full';

export const UNIT_DISBURSEMENT_MODE: Record<UnitType, UnitDisbursementMode> = {
  'Pembayaran Supplier': 'simple_proof_note',
  'Pengajuan Pengadaan Barang': 'multi_batch',
  'Pengajuan Dana': 'standard_full',
  'Pengajuan Perjalanan Dinas': 'standard_full',
  'Pengajuan Snack Meeting': 'standard_full'
};

export const UNIT_REQUIRES_LPJ: Record<UnitType, boolean> = {
  'Pembayaran Supplier': false,
  'Pengajuan Pengadaan Barang': true,
  'Pengajuan Dana': true,
  'Pengajuan Perjalanan Dinas': true,
  'Pengajuan Snack Meeting': true
};

export const SUPPLIER_PAYMENT_TYPES = [
  'Uang Muka (DP)',
  'Pelunasan',
  'Pembayaran Dimuka (CBD)'
] as const;

export const DEFAULT_BANKS = [
  'BCA',
  'Mandiri',
  'BNI',
  'BRI',
  'BSI'
];

export const COA_OPTIONS = [
  '5101 - HPP Bahan Baku',
  '5102 - Kemasan & Packaging',
  '5103 - Pelunasan Hutang Dagang Supplier',
  '6101 - Operasional Outlet & Gas',
  '6201 - Transportasi & Kurir',
  '6202 - Perjalanan Dinas',
  '6203 - Konsumsi & Snack Rapat',
  '6301 - Pemeliharaan Aset',
  '6401 - Jasa Profesional & Vendor'
];

export const DEFAULT_DEPARTMENTS = [
  'Outlet / Restoran',
  'Central Kitchen / Produksi',
  'Pengadaan & Supplier',
  'Operasional Pusat',
  'Finance & Accounting',
  'HRD & GA',
  'Marketing & Event'
];

export const DEFAULT_REGIONALS = [
  'Pusat / Head Office',
  'Jabodetabek',
  'Jawa Barat',
  'Jawa Tengah & DIY',
  'Jawa Timur',
  'Luar Jawa'
];

export const DEFAULT_POSITIONS = [
  'Operator / Staff',
  'Staff Accounting',
  'Staff Purchasing & Gudang',
  'Staff Operasional & GA',
  'Supervisor',
  'SPV Finance & Accounting',
  'Manager',
  'General Manager',
  'Direktur Bagian',
  'Direktur Utama'
];

export type UserRole = 'staff' | 'approver' | 'finance_admin';

export const ROLE_PERMISSIONS: Record<UserRole, { label: string; canApprove: boolean; canDisburse: boolean; canManagePolicy: boolean }> = {
  staff: { label: 'Staff / Pemohon', canApprove: false, canDisburse: false, canManagePolicy: false },
  approver: { label: 'Supervisor / Manager', canApprove: true, canDisburse: false, canManagePolicy: false },
  finance_admin: { label: 'SPV Finance & Admin', canApprove: true, canDisburse: true, canManagePolicy: true }
};

export const NAV_MENU_MODULES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'analytics', label: 'Analitik, Grafik & Laporan' },
  { id: 'all', label: 'Daftar Pengajuan' },
  { id: 'approval', label: 'Antrian Approval' },
  { id: 'disbursement', label: 'Pencairan (Transfer/Cash)' },
  { id: 'lpj-monitor', label: 'Antrian LPJ' },
  { id: 'profile', label: 'Profil & Ganti PIN' }
] as const;

export const POLICY_MENU_MODULES = [
  { id: 'users', label: 'Manajemen User & Akses' },
  { id: 'matrix', label: 'Limit Approval & LPJ' },
  { id: 'perdin-policy', label: 'Limit SOP Perdin' },
  { id: 'can_verify_lpj', label: 'Eksekusi Verifikasi LPJ (Accounting)' }
] as const;

export type SuperAdminRole = 'none' | 'maker' | 'releaser';

export interface SuperAdminSettings {
  requireMakerReleaser: boolean;
  _defaultsSeeded?: boolean;
}

export const DEFAULT_SUPER_ADMIN_SETTINGS: SuperAdminSettings = {
  requireMakerReleaser: true,
  _defaultsSeeded: false
};

export type UserAccessChangeAction =
  | 'ADD_USER'
  | 'UPDATE_USER_FIELD'
  | 'UPDATE_USER_POSITION'
  | 'UPDATE_USER_BATCH'
  | 'TOGGLE_USER_PERMISSION'
  | 'DELETE_USER'
  | 'UPDATE_SUPER_ADMIN_ROLE'
  | 'UPDATE_SUPER_ADMIN_SETTINGS';

export type UpdateUserBatchPayload = {
  userId: string;
  updates: Partial<UserAccount>;
};

export interface PendingUserAccessChange {
  id: string;
  action: UserAccessChangeAction;
  summary: string;
  targetUserId?: string;
  targetUserName?: string;
  payload: Record<string, unknown>;
  makerUserId: string;
  makerName: string;
  createdAt: string;
  status: 'Pending' | 'Released' | 'Rejected';
  releaserUserId?: string;
  releaserName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  pin: string;
  position: string;
  department: string;
  subDivision?: string;
  role: UserRole;
  superAdminRole?: SuperAdminRole;
  directSupervisorId?: string;
  allowedUnits: string[];
  allowedNavMenus: string[];
  allowedPolicyMenus: string[];
  _lpjNavMigrated?: boolean;
  _analyticsNavMigrated?: boolean;
  _profileNavMigrated?: boolean;
  _verifyMigrated?: boolean;
}

export interface ApprovalMatrixLayer {
  id: string;
  layer: number;
  role: string;
  minAmount: number;
  maxAmount: number;
  note: string;
  _migrated25m?: boolean;
}

export interface DivisionRuleLayer {
  role: string;
  assignedUserId: string;
  minAmount: number;
}

export interface DivisionApprovalRule {
  division: string;
  subDivision?: string;
  layers: DivisionRuleLayer[];
  _migratedTierLimits?: boolean;
}

export interface DivisionStructureConfig {
  spv?: 'auto' | 'no';
  manager?: 'auto' | 'no';
  gm?: 'auto' | 'none' | string;
  substitute?: 'auto' | string;
  onNoDistinct?: 'always' | 'director' | 'skip';
  managerUserId?: string;
  spvUserId?: string;
}

export interface DivisionVisibilitySettings {
  isolateNonFinanceDivisions: boolean;
  allowAssignedApproverCrossDivision: boolean;
  exemptSuperAdmin: boolean;
}

export const DEFAULT_DIVISION_VISIBILITY: DivisionVisibilitySettings = {
  isolateNonFinanceDivisions: true,
  allowAssignedApproverCrossDivision: true,
  exemptSuperAdmin: false
};

export type FinanceSlaAnchorMode = 'full_approval' | 'created';
export type FinanceSlaDayMode = 'workdays_mon_sat' | 'workdays_mon_fri' | 'calendar';

export interface FinanceSlaSettings {
  anchorMode: FinanceSlaAnchorMode;
  cutoffTime: string;
  normalDays: number;
  afterCutoffDays: number;
  dayMode: FinanceSlaDayMode;
  pauseOnHold: boolean;
}

export const DEFAULT_FINANCE_SLA_SETTINGS: FinanceSlaSettings = {
  anchorMode: 'full_approval',
  cutoffTime: '14:00',
  normalDays: 2,
  afterCutoffDays: 3,
  dayMode: 'workdays_mon_sat',
  pauseOnHold: true
};

export interface ExpenseHoldInterval {
  startDate: string;
  endDate?: string;
}

export interface PerdinGradePolicy {
  id: string;
  grade: string;
  pocketNight: number;
  meal_60_100_no: number;
  meal_gt100_no: number;
  meal_gt100_stay_a: number;
  meal_gt100_stay_b: number;
}

export const PERDIN_FINANCE_BOOKING_CATEGORIES = [
  'Penginapan / Hotel',
  'Tiket Pesawat',
  'Tiket Kereta',
  'Bus / Travel',
  'Ojek Online / Taxi',
  'Transportasi Lainnya'
] as const;

export interface UploadedFileEntry {
  id?: string;
  fileName: string;
  fileType: string;
  fileSize?: number;
  dataUrl: string;
  pages?: string[];
}

export interface UploadedProofData {
  fileName: string;
  dataUrl: string;
  pages: string[];
}

export type BatchDisburseProofMap = Record<string, UploadedProofData>;

export interface SupplierChargeItem {
  label: string;
  amount: number;
}

export interface ProcurementLpjBatch {
  id: string;
  mode: 'Parsial' | 'Bundle';
  batchLabel: string;
  itemIndices: number[];
  itemsSummary: string;
  realizedAmount: number;
  submittedAt: string;
  submittedBy: string;
  note?: string;
  files?: UploadedFileEntry[];
  lpjFile?: string;
  lpjDataUrl?: string;
  lpjPages?: string[];
  status: LpjStatus;
  verifiedRealizedAmount?: number;
  verifiedAt?: string;
  verifiedBy?: string;
  accountingNote?: string;
}

export interface ProcurementReturnLog {
  id: string;
  date: string;
  itemIndex: number;
  itemDesc: string;
  qtyRejected: number;
  reason: string;
  resolution: 'Beli Ulang' | 'Retur Vendor';
  actor: string;
}

export interface ExpenseItem {
  desc: string;
  coa?: string;
  qty: number;
  price: number;
  isTaxablePph?: boolean;
  noNominalFinance?: boolean;
  financeBookingCategory?: string;
  financeBookingNote?: string;
  disbursed?: boolean;
  disbursedDate?: string;
  vendorNote?: string;
  realizedSubtotal?: number;
  hasRejectReturn?: boolean;
  returnCount?: number;
  lastReturnReason?: string;
  lastReturnDate?: string;
}

export interface SnackParticipant {
  name: string;
  division: string;
  signature: string;
}

export interface ApprovalStep {
  layer: number;
  role: string;
  tier?: number;
  assignedUserId?: string;
  assignedUserName?: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  approver?: string;
  timestamp?: string;
  note?: string;
}

export interface DisbursementLog {
  date: string;
  itemsSummary: string;
  vendorAccount: string;
  method: string;
  ref?: string;
  note?: string;
  amount: number;
  proofFile?: string;
  proofDataUrl?: string;
  proofPages?: string[];
}

export interface LpjMessage {
  sender: string;
  text: string;
  time: string;
}

export type ExpenseStatus =
  | 'Menunggu Approval'
  | 'Siap Dicairkan'
  | 'Dicairkan Parsial'
  | 'Hold Finance'
  | 'Dicairkan'
  | 'Ditolak'
  | 'Dibatalkan';

export type LpjStatus =
  | 'Belum Dikirim'
  | 'Menunggu Verifikasi Accounting'
  | 'Menunggu Pengembalian Sisa'
  | 'Perlu Revisi'
  | 'Disetujui Accounting';

export interface Expense {
  id: string;
  formNumber: string;
  type: string;
  date: string;
  time: string;
  requester: string;
  beneficiaryId?: string;
  beneficiaryName?: string;
  beneficiaryPosition?: string;
  division: string;
  subDivision?: string;
  regional?: string;
  title: string;
  isUrgent?: boolean;
  isTaxBorneByCompany?: boolean;
  status: ExpenseStatus;
  disburseMethod: 'Transfer' | 'Cash' | string;
  bank?: string;
  accountNumber?: string;
  accountName?: string;
  cashLocation?: string;
  cashReceiver?: string;
  hasPpn?: boolean;
  pphRate?: number;
  pphLabel?: string;
  attachment?: string;
  attachmentDataUrl?: string;
  attachmentType?: string;
  attachmentPages?: string[];
  attachmentFiles?: UploadedFileEntry[];
  supplierName?: string;
  supplierPoNumber?: string;
  supplierPaymentType?: string;
  supplierPaymentMode?: 'full' | 'percentage';
  supplierPaymentPercentage?: number;
  supplierCbdEstimatedDeliveryDate?: string;
  supplierCbdDeliveryNote?: string;
  supplierAdditionalFees?: SupplierChargeItem[];
  supplierDeductions?: SupplierChargeItem[];
  items: ExpenseItem[];
  snackParticipants?: SnackParticipant[];
  approvalChain: ApprovalStep[];
  disbursementLogs?: DisbursementLog[];
  disbursedDate?: string;
  disburseRef?: string;
  transferProofFile?: string;
  transferProofDataUrl?: string;
  transferProofPages?: string[];
  lpjStatus?: LpjStatus;
  lpjFile?: string;
  lpjDataUrl?: string;
  lpjPages?: string[];
  lpjFiles?: UploadedFileEntry[];
  lpjSubmittedDate?: string;
  lpjMessages?: LpjMessage[];
  lpjRealizedAmount?: number;
  lpjVerifiedRealizedAmount?: number;
  lpjDeficitAmount?: number;
  lpjRefundAmount?: number;
  lpjRefundProofFile?: string;
  lpjRefundProofDataUrl?: string;
  lpjRefundProofPages?: string[];
  lpjRefundRef?: string;
  procurementLpjBatches?: ProcurementLpjBatch[];
  procurementReturnLogs?: ProcurementReturnLog[];
  isReimburse?: boolean;
  reimburseSourceExpenseId?: string;
  reimburseSourceFormNumber?: string;
  autoReimburseExpenseId?: string;
  autoReimburseFormNumber?: string;
  editCount?: number;
  lastEditedAt?: string;
  lastEditedBy?: string;
  holdReason?: string;
  heldBy?: string;
  heldAt?: string;
  holdResolvedAt?: string;
  holdResponseNote?: string;
  fullApprovedDate?: string;
  fullApprovedTime?: string;
  holdIntervals?: ExpenseHoldInterval[];
}

export type NavTabId =
  | 'dashboard'
  | 'analytics'
  | 'all'
  | 'approval'
  | 'disbursement'
  | 'lpj-monitor'
  | 'reports'
  | 'profile'
  | 'users'
  | 'matrix'
  | 'perdin-policy';

export const DEFAULT_USERS: UserAccount[] = [
  {
    id: 'USR-01',
    name: 'Rina Kartika, S.Ak',
    email: 'rina@rajarasakuliner.co.id',
    pin: '123456',
    position: 'SPV Finance & Accounting',
    department: 'Finance & Accounting',
    role: 'finance_admin',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: ['users', 'matrix', 'perdin-policy']
  },
  {
    id: 'USR-ABDULLAH',
    name: 'Abdullah',
    email: 'abdullah@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Operator / Staff',
    department: 'Outlet / Restoran',
    role: 'staff',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-ABDURRAHMAN',
    name: 'Abdurrahman',
    email: 'abdurrahman@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Manager',
    department: 'Operasional Pusat',
    role: 'approver',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-IBNU',
    name: "Ibnu Mas'ud",
    email: 'ibnu@rajarasakuliner.co.id',
    pin: '123456',
    position: 'General Manager',
    department: 'Operasional Pusat',
    role: 'approver',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-ABUBAKAR',
    name: 'Abu Bakar',
    email: 'abubakar@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Direktur Bagian',
    department: 'Operasional Pusat',
    role: 'approver',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-MUHAMMAD',
    name: 'Muhammad',
    email: 'muhammad@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Direktur Utama',
    department: 'Operasional Pusat',
    role: 'approver',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-07',
    name: 'Siti Rahmawati',
    email: 'siti@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff Operasional & GA',
    department: 'Outlet / Restoran',
    role: 'staff',
    allowedUnits: ['Pengajuan Dana', 'Pengajuan Perjalanan Dinas', 'Pengajuan Snack Meeting'],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-08',
    name: 'Hendri Kurniawan',
    email: 'hendri@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff Purchasing & Gudang',
    department: 'Pengadaan & Supplier',
    role: 'staff',
    allowedUnits: ['Pengajuan Pengadaan Barang', 'Pembayaran Supplier'],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: []
  },
  {
    id: 'USR-ACCOUNTING',
    name: 'Aisyah Putri, S.Ak',
    email: 'aisyah@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Staff Accounting',
    department: 'Finance & Accounting',
    role: 'staff',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: ['can_verify_lpj']
  },
  {
    id: 'USR-SA-PUTERA',
    name: 'Putera',
    email: 'putera@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Super Admin Releaser',
    department: 'Operasional Pusat',
    role: 'finance_admin',
    superAdminRole: 'releaser',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: ['users', 'matrix', 'perdin-policy']
  },
  {
    id: 'USR-SA-ARIFIN',
    name: 'Muhammad Arifin',
    email: 'arifin@rajarasakuliner.co.id',
    pin: '123456',
    position: 'Super Admin Maker',
    department: 'Operasional Pusat',
    role: 'finance_admin',
    superAdminRole: 'maker',
    allowedUnits: [...UNIT_TYPES],
    allowedNavMenus: ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile'],
    allowedPolicyMenus: ['users', 'matrix', 'perdin-policy']
  }
];

export const DEFAULT_APPROVAL_MATRIX: ApprovalMatrixLayer[] = [
  {
    id: 'L1',
    layer: 1,
    role: 'Supervisor (Opsional) / Manager',
    minAmount: 0,
    maxAmount: 25000000,
    note: 'Layer 1 (Rp 0 s/d Rp 25.000.000): Approval SPV (bila ada di divisi) & Manager, lalu wajib lanjut ke General Manager',
    _migrated25m: true
  },
  {
    id: 'L2',
    layer: 2,
    role: 'General Manager',
    minAmount: 0,
    maxAmount: 25000000,
    note: 'Layer 2 (Rp 0 s/d Rp 25.000.000): Wajib approval General Manager (atau Direktur bila divisi tanpa SPV & tanpa GM)'
  },
  {
    id: 'L3',
    layer: 3,
    role: 'Direktur',
    minAmount: 25000001,
    maxAmount: 100000000,
    note: 'Layer 3 (> Rp 25.000.000 s/d Rp 100.000.000 atau Tanpa Potongan PPh / URGENT / Over-Limit SOP): Dilanjutkan ke Direktur'
  },
  {
    id: 'L4',
    layer: 4,
    role: 'Direktur Utama',
    minAmount: 100000001,
    maxAmount: 999999999999,
    note: 'Layer 4 (> Rp 100.000.000): Otorisasi final Direktur Utama'
  }
];

export const DEFAULT_PERDIN_POLICY: PerdinGradePolicy[] = [
  { id: 'G1', grade: '1. Operator / Staff', pocketNight: 100000, meal_60_100_no: 30000, meal_gt100_no: 60000, meal_gt100_stay_a: 150000, meal_gt100_stay_b: 200000 },
  { id: 'G2', grade: '2. Team Leader / Supervisor', pocketNight: 125000, meal_60_100_no: 40000, meal_gt100_no: 75000, meal_gt100_stay_a: 165000, meal_gt100_stay_b: 215000 },
  { id: 'G3', grade: '3. Manager', pocketNight: 150000, meal_60_100_no: 60000, meal_gt100_no: 110000, meal_gt100_stay_a: 200000, meal_gt100_stay_b: 250000 },
  { id: 'G4', grade: '4. General Manager', pocketNight: 200000, meal_60_100_no: 75000, meal_gt100_no: 130000, meal_gt100_stay_a: 250000, meal_gt100_stay_b: 300000 }
];

export interface AppState {
  expenses: Expense[];
  users: UserAccount[];
  departments: string[];
  subDivisions: Record<string, string[]>;
  regionals: string[];
  positions: string[];
  bankOptions: string[];
  coaOptions: string[];
  approvalMatrix: ApprovalMatrixLayer[];
  divisionApprovalRules: DivisionApprovalRule[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures: Record<string, DivisionStructureConfig>;
  divisionVisibility: DivisionVisibilitySettings;
  financeSlaSettings: FinanceSlaSettings;
  perdinPolicy: PerdinGradePolicy[];
  superAdminSettings: SuperAdminSettings;
  pendingUserAccessChanges: PendingUserAccessChange[];
  idleTimeoutMinutes: number;
  activeUserId: string;
  loggedInUserId: string;
  activeUnit: string;
  activeTab: NavTabId;
  searchQuery: string;
  filterDept: string;
  filterSubDivision: string;
  filterStatus: string;
  filterDateFrom: string;
  filterDateTo: string;
  filterTimeMode: 'ALL' | 'BEFORE_14' | 'AFTER_14';
  filterTimeFrom: string;
  filterTimeTo: string;
  filterLpjMode: 'ALL' | 'GANTUNG' | 'BELUM_KIRIM' | 'MENUNGGU_VERIF' | 'MENUNGGU_REFUND' | 'REVISI' | 'SELESAI';
  hideCancelled: boolean;
}
