import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  History,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  X,
  XCircle
} from 'lucide-react';
import {
  NAV_MENU_MODULES,
  POLICY_MENU_MODULES,
  UNIT_TYPES,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type Expense,
  type PendingUserAccessChange,
  type SuperAdminRole,
  type SuperAdminSettings,
  type UserAccount,
  type UserRole
} from '../types/expense';
import {
  canUserReleaseAccessChange,
  countMasterEntityUsage,
  ensureUserGranularPermissions,
  getSuperAdminRole,
  getSuperAdminRoleLabel,
  mustQueueUserAccessChange
} from '../utils/expenseLogic';
import { InlineDiscardDialog, ToggleSwitch } from './UiPrimitives';
import { DataCard, MobileBottomSheet, ScrollableTabs, StickySaveBar } from './MobilePrimitives';

type UsersSubTab = 'accounts' | 'superadmin' | 'org' | 'regional';

export interface UserBatchPatch {
  name?: string;
  email?: string;
  pin?: string;
  position?: string;
  role?: UserRole;
  department?: string;
  subDivision?: string;
  directSupervisorId?: string;
  superAdminRole?: SuperAdminRole;
  allowedUnits?: string[];
  allowedNavMenus?: string[];
  allowedPolicyMenus?: string[];
}

interface UsersManagementViewProps {
  users: UserAccount[];
  activeUser: UserAccount;
  positions: string[];
  departments: string[];
  subDivisions: Record<string, string[]>;
  regionals: string[];
  bankOptions: string[];
  superAdminSettings: SuperAdminSettings;
  pendingUserAccessChanges: PendingUserAccessChange[];
  expenses?: Expense[];
  divisionStructure?: Record<string, DivisionStructureConfig>;
  subDivisionStructures?: Record<string, DivisionStructureConfig>;
  divisionApprovalRules?: DivisionApprovalRule[];
  onReleaseAccessChange: (changeId: string, decision: 'Released' | 'Rejected') => void;
  onCancelPendingAccessChange: (changeId: string) => void;
  onUpdateSuperAdminSettings: (requireMakerReleaser: boolean) => void;
  onUpdateSuperAdminRole: (userId: string, role: SuperAdminRole) => void;
  onUpdateUserField: (userId: string, field: keyof UserAccount, val: string, onRevert?: () => void) => void;
  onUpdateUserPosition: (userId: string, pos: string) => void;
  onToggleUserPermission: (
  userId: string,
  key: 'allowedUnits' | 'allowedNavMenus' | 'allowedPolicyMenus',
  item: string,
  checked: boolean
  ) => void;
  onSaveUserBatch?: (userId: string, patch: UserBatchPatch, onComplete?: () => void) => void;
  onAddUser: (newUser: UserAccount, onSuccess?: () => void) => void;
  onDeleteUser: (userId: string) => void;
  onClearAllExpenses: () => void;
  onExecuteResetAllExpenses?: () => void;
  onDownloadBackupExcel?: () => void;
  onAddPosition: (val: string) => void;
  onRemovePosition: (idx: number) => void;
  onRenamePosition?: (idx: number, newName: string) => void;
  onAddDepartment: (val: string) => void;
  onRemoveDepartment: (idx: number) => void;
  onRenameDepartment?: (idx: number, newName: string) => void;
  onAddSubDivision: (dept: string, name: string) => void;
  onRemoveSubDivision: (dept: string, name: string) => void;
  onRenameSubDivision?: (dept: string, oldName: string, newName: string) => void;
  onAddRegional: (val: string) => void;
  onRemoveRegional: (idx: number) => void;
  onRenameRegional?: (idx: number, newName: string) => void;
  onAddBank: (val: string) => void;
  onRemoveBank: (idx: number) => void;
  onRenameBank?: (idx: number, newName: string) => void;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function inferRoleFromPosition(position: string): UserRole {
  const pLow = (position || '').toLowerCase();
  if (pLow.includes('spv finance')) return 'finance_admin';
  if (pLow.includes('manager') || pLow.includes('direktur') || pLow.includes('supervisor') || pLow.includes('spv')) {
  return 'approver';
  }
  return 'staff';
}

function detectTemplateName(position: string): 'Staff' | 'Supervisor' | 'Manager' {
  const p = (position || '').toLowerCase();
  if (p.includes('direktur') || p.includes('general manager') || p.includes('manager')) return 'Manager';
  if (p.includes('supervisor') || p.includes('spv')) return 'Supervisor';
  return 'Staff';
}

function setsEqual(a: string[] = [], b: string[] = []): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  if (sa.length !== sb.length) return false;
  return sa.every((v, i) => v === sb[i]);
}

const TOTAL_PERMISSION_COUNT = UNIT_TYPES.length + NAV_MENU_MODULES.length + POLICY_MENU_MODULES.length;
const USERS_PER_PAGE = 20;

const SHORT_UNIT_LABELS: Record<string, string> = {
  'Pengajuan Dana': 'Pengajuan Dana',
  'Pengajuan Pengadaan Barang': 'Pengadaan Barang',
  'Pembayaran Supplier': 'Pembayaran Supplier',
  'Pengajuan Perjalanan Dinas': 'Perjalanan Dinas',
  'Pengajuan Snack Meeting': 'Snack Meeting'
};

export const UsersManagementView: React.FC<UsersManagementViewProps> = ({
  users,
  activeUser,
  positions,
  departments,
  subDivisions,
  regionals,
  bankOptions,
  superAdminSettings,
  pendingUserAccessChanges,
  expenses = [],
  divisionStructure = {},
  subDivisionStructures = {},
  divisionApprovalRules = [],
  onReleaseAccessChange,
  onCancelPendingAccessChange,
  onUpdateSuperAdminSettings,
  onUpdateSuperAdminRole,
  onUpdateUserField,
  onUpdateUserPosition,
  onToggleUserPermission,
  onSaveUserBatch,
  onAddUser,
  onDeleteUser,
  onClearAllExpenses,
  onExecuteResetAllExpenses,
  onDownloadBackupExcel,
  onAddPosition,
  onRemovePosition,
  onRenamePosition,
  onAddDepartment,
  onRemoveDepartment,
  onRenameDepartment,
  onAddSubDivision,
  onRemoveSubDivision,
  onRenameSubDivision,
  onAddRegional,
  onRemoveRegional,
  onRenameRegional,
  onAddBank,
  onRemoveBank,
  onRenameBank,
  onShowToast
}) => {
  const [subTab, setSubTab] = useState<UsersSubTab>('accounts');

  // --- Page 1: Accounts state ---
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDept, setFilterDept] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileDeptPickerOpen, setMobileDeptPickerOpen] = useState(false);
  const [drawerErrors, setDrawerErrors] = useState<{ name?: string; email?: string; pin?: string }>({});

  // Slide-over Edit Drawer state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [drawerDraft, setDrawerDraft] = useState<{
  name: string;
  email: string;
  pin: string;
  resettingPin: boolean;
  showPin: boolean;
  position: string;
  role: UserRole;
  department: string;
  subDivision: string;
  directSupervisorId: string;
  superAdminRole: SuperAdminRole;
  allowedUnits: string[];
  allowedNavMenus: string[];
  allowedPolicyMenus: string[];
  } | null>(null);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  // Add User Modal state
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPin, setNewPin] = useState('123456');
  const [newPosition, setNewPosition] = useState(positions[0] || 'Operator / Staff');
  const [newDept, setNewDept] = useState(departments[0] || 'Outlet / Restoran');
  const [newSubDiv, setNewSubDiv] = useState('');
  const [newSupId, setNewSupId] = useState('');
  const [addError, setAddError] = useState('');

  // --- Page 2: Super Admin & Danger Zone state ---
  const [selectedSaUserId, setSelectedSaUserId] = useState<string>(users[0]?.id || '');
  const [selectedSaRole, setSelectedSaRole] = useState<SuperAdminRole>('maker');
  const [showReleaseHistoryModal, setShowReleaseHistoryModal] = useState(false);
  const [showResetDangerModal, setShowResetDangerModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  // --- Page 3: Org master state ---
  const [posSearch, setPosSearch] = useState('');
  const [showAddPosBar, setShowAddPosBar] = useState(false);
  const [newPosInput, setNewPosInput] = useState('');
  const [renamingPosIdx, setRenamingPosIdx] = useState<number | null>(null);
  const [renamingPosVal, setRenamingPosVal] = useState('');

  const [selectedDept, setSelectedDept] = useState(departments[0] || '');
  const [showAddDeptBar, setShowAddDeptBar] = useState(false);
  const [newDeptInput, setNewDeptInput] = useState('');
  const [renamingDept, setRenamingDept] = useState(false);
  const [renamingDeptVal, setRenamingDeptVal] = useState('');
  const [newSubDivInput, setNewSubDivInput] = useState('');
  const [renamingSubDivOld, setRenamingSubDivOld] = useState<string | null>(null);
  const [renamingSubDivVal, setRenamingSubDivVal] = useState('');

  // --- Page 4: Regional & Bank state ---
  const [showAddRegBar, setShowAddRegBar] = useState(false);
  const [newRegInput, setNewRegInput] = useState('');
  const [renamingRegIdx, setRenamingRegIdx] = useState<number | null>(null);
  const [renamingRegVal, setRenamingRegVal] = useState('');

  const [showAddBankBar, setShowAddBankBar] = useState(false);
  const [newBankInput, setNewBankInput] = useState('');
  const [renamingBankIdx, setRenamingBankIdx] = useState<number | null>(null);
  const [renamingBankVal, setRenamingBankVal] = useState('');

  useEffect(() => {
  if (!departments.includes(selectedDept)) {
  setSelectedDept(departments[0] || '');
    }
  }, [departments, selectedDept]);

  useEffect(() => {
  if (!users.some((u) => u.id === selectedSaUserId) && users[0]) {
  setSelectedSaUserId(users[0].id);
    }
  }, [users, selectedSaUserId]);

  const normalizedUsers = useMemo(
    () => users.map((u) => ensureUserGranularPermissions({ ...u })),
    [users]
  );

  const editingOriginal = useMemo(
    () => (editingUserId ? normalizedUsers.find((u) => u.id === editingUserId) || null : null),
    [editingUserId, normalizedUsers]
  );

  const activeReleasers = useMemo(
    () => normalizedUsers.filter((u) => getSuperAdminRole(u) === 'releaser'),
    [normalizedUsers]
  );

  const superAdminHolders = useMemo(
    () => normalizedUsers.filter((u) => getSuperAdminRole(u) !== 'none'),
    [normalizedUsers]
  );

  const pendingQueue = useMemo(
    () => pendingUserAccessChanges.filter((c) => c.status === 'Pending'),
    [pendingUserAccessChanges]
  );

  const historyQueue = useMemo(
    () => pendingUserAccessChanges.filter((c) => c.status !== 'Pending'),
    [pendingUserAccessChanges]
  );

  const willRequireRelease = useMemo(
    () => mustQueueUserAccessChange(activeUser, superAdminSettings, users),
    [activeUser, superAdminSettings, users]
  );

  const openEditDrawer = (u: UserAccount) => {
  const nu = ensureUserGranularPermissions({ ...u });
  setEditingUserId(nu.id);
  setDrawerErrors({});
  setDrawerDraft({
  name: nu.name,
  email: nu.email,
  pin: String(nu.pin || '123456'),
  resettingPin: false,
  showPin: false,
  position: nu.position,
  role: nu.role,
  department: nu.department,
  subDivision: nu.subDivision || '',
  directSupervisorId: nu.directSupervisorId || '',
  superAdminRole: getSuperAdminRole(nu),
  allowedUnits: [...(nu.allowedUnits || [])],
  allowedNavMenus: [...(nu.allowedNavMenus || [])],
  allowedPolicyMenus: [...(nu.allowedPolicyMenus || [])]
    });
  };

  const isDrawerDirty = useMemo(() => {
  if (!editingOriginal || !drawerDraft) return false;
  const origSaRole = getSuperAdminRole(editingOriginal);
  return (
  drawerDraft.name.trim() !== editingOriginal.name.trim() ||
  drawerDraft.email.trim().toLowerCase() !== editingOriginal.email.trim().toLowerCase() ||
  drawerDraft.pin.trim() !== String(editingOriginal.pin || '123456').trim() ||
  drawerDraft.position !== editingOriginal.position ||
  drawerDraft.department !== editingOriginal.department ||
      (drawerDraft.subDivision || '') !== (editingOriginal.subDivision || '') ||
      (drawerDraft.directSupervisorId || '') !== (editingOriginal.directSupervisorId || '') ||
  drawerDraft.superAdminRole !== origSaRole ||
      !setsEqual(drawerDraft.allowedUnits, editingOriginal.allowedUnits || []) ||
      !setsEqual(drawerDraft.allowedNavMenus, editingOriginal.allowedNavMenus || []) ||
      !setsEqual(drawerDraft.allowedPolicyMenus, editingOriginal.allowedPolicyMenus || [])
    );
  }, [editingOriginal, drawerDraft]);

  const requestCloseDrawer = () => {
  if (isDrawerDirty) {
  setShowDiscardModal(true);
    } else {
  setEditingUserId(null);
  setDrawerDraft(null);
    }
  };

  useEffect(() => {
  if (!editingUserId) return;
  const onKeyDown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && !showDiscardModal) {
  if (isDrawerDirty) {
  setShowDiscardModal(true);
        } else {
  setEditingUserId(null);
  setDrawerDraft(null);
        }
      }
    };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingUserId, isDrawerDirty, showDiscardModal]);

  const filteredUsers = useMemo(() => {
  const q = searchQuery.trim().toLowerCase();
  return normalizedUsers.filter((u) => {
  if (filterDept !== 'ALL' && u.department !== filterDept) return false;
  if (!q) return true;
  const sup = normalizedUsers.find((x) => x.id === u.directSupervisorId);
  const hay = `${u.name} ${u.email} ${u.position} ${u.department} ${u.subDivision || ''} ${sup?.name || ''}`.toLowerCase();
  return hay.includes(q);
    });
  }, [normalizedUsers, searchQuery, filterDept]);

  useEffect(() => {
  setCurrentPage(1);
  }, [searchQuery, filterDept]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));
  const pagedUsers = useMemo(() => {
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * USERS_PER_PAGE;
  return filteredUsers.slice(start, start + USERS_PER_PAGE);
  }, [filteredUsers, currentPage, totalPages]);

  const supervisorCandidates = useMemo(
    () =>
  normalizedUsers.filter((u) => {
  const p = (u.position || '').toLowerCase();
  return (
  u.role === 'approver' ||
  u.role === 'finance_admin' ||
  p.includes('spv') ||
  p.includes('supervisor') ||
  p.includes('manager') ||
  p.includes('direktur')
        );
      }),
    [normalizedUsers]
  );

  const handleApplyTemplateToDraft = (template: 'Staff' | 'Supervisor' | 'Manager') => {
  if (!drawerDraft) return;
  const samplePos =
  template === 'Manager' ? 'Manager' : template === 'Supervisor' ? 'Supervisor' : 'Operator / Staff';
  const sampleRole = inferRoleFromPosition(samplePos);
  const def = ensureUserGranularPermissions({
  id: editingUserId || 'USR-TPL',
  name: drawerDraft.name,
  email: drawerDraft.email,
  pin: '123456',
  position: samplePos,
  role: sampleRole,
  department: drawerDraft.department,
  subDivision: drawerDraft.subDivision,
  superAdminRole: drawerDraft.superAdminRole,
  allowedUnits: [...UNIT_TYPES],
  allowedNavMenus: [],
  allowedPolicyMenus: sampleRole === 'finance_admin' ? ['users', 'matrix', 'perdin-policy'] : []
    });
  setDrawerDraft((prev) =>
  prev
        ? {
            ...prev,
  allowedUnits: def.allowedUnits,
  allowedNavMenus: def.allowedNavMenus,
  allowedPolicyMenus: def.allowedPolicyMenus
          }
        : null
    );
  };

  const handleSaveDrawer = () => {
  if (!editingOriginal || !drawerDraft || !isDrawerDirty) return;
  const nextErrors: { name?: string; email?: string; pin?: string } = {};
  if (!drawerDraft.name.trim()) {
    nextErrors.name = 'Nama karyawan wajib diisi.';
  }
  if (!drawerDraft.email.trim()) {
    nextErrors.email = 'Email login wajib diisi.';
  }
  if (drawerDraft.pin.trim().length < 4) {
    nextErrors.pin = 'PIN login minimal 4 karakter.';
  }
  if (nextErrors.name || nextErrors.email || nextErrors.pin) {
    setDrawerErrors(nextErrors);
    onShowToast?.(nextErrors.name || nextErrors.email || nextErrors.pin || 'Periksa isian form.', 'error');
    return;
  }
  setDrawerErrors({});
  if (onSaveUserBatch) {
  onSaveUserBatch(
  editingOriginal.id,
        {
  name: drawerDraft.name.trim(),
  email: drawerDraft.email.trim(),
  pin: drawerDraft.pin.trim(),
  position: drawerDraft.position,
  role: drawerDraft.role,
  department: drawerDraft.department,
  subDivision: drawerDraft.subDivision,
  directSupervisorId: drawerDraft.directSupervisorId,
  superAdminRole: drawerDraft.superAdminRole,
  allowedUnits: drawerDraft.allowedUnits,
  allowedNavMenus: drawerDraft.allowedNavMenus,
  allowedPolicyMenus: drawerDraft.allowedPolicyMenus
        },
        () => {
  setEditingUserId(null);
  setDrawerDraft(null);
        }
      );
  return;
    }
    // Fallback if onSaveUserBatch isn't wired
  if (drawerDraft.position !== editingOriginal.position) {
  onUpdateUserPosition(editingOriginal.id, drawerDraft.position);
    } else if (drawerDraft.name.trim() !== editingOriginal.name) {
  onUpdateUserField(editingOriginal.id, 'name', drawerDraft.name.trim());
    }
  setEditingUserId(null);
  setDrawerDraft(null);
  };

  const handleSubmitAddUser = (e: React.FormEvent) => {
  e.preventDefault();
  const cleanName = newName.trim();
  const cleanEmail = newEmail.trim();
  const cleanPin = newPin.trim() || '123456';
  if (!cleanName || !cleanEmail) {
  setAddError('Nama lengkap dan email wajib diisi.');
  return;
    }
  if (users.some((u) => u.email.toLowerCase() === cleanEmail.toLowerCase())) {
  setAddError('Email sudah digunakan akun lain.');
  return;
    }
  const inferredRole = inferRoleFromPosition(newPosition);
  const created = ensureUserGranularPermissions({
  id: `USR-${Date.now()}`,
  name: cleanName,
  email: cleanEmail,
  pin: cleanPin,
  position: newPosition,
  role: inferredRole,
  department: newDept,
  allowedUnits: [...UNIT_TYPES],
  allowedNavMenus: [],
  allowedPolicyMenus: inferredRole === 'finance_admin' ? ['users', 'matrix', 'perdin-policy'] : [],
      ...(newSubDiv ? { subDivision: newSubDiv } : {}),
      ...(newSupId ? { directSupervisorId: newSupId } : {})
    });
  setAddError('');
  onAddUser(created, () => {
  setShowAddUserModal(false);
  setNewName('');
  setNewEmail('');
  setNewPin('123456');
  setNewSubDiv('');
  setNewSupId('');
    });
  };

  const activeDeptSubDivs = subDivisions[selectedDept] || [];
  const filteredPositions = useMemo(() => {
  const q = posSearch.trim().toLowerCase();
  return positions
      .map((name, idx) => ({ name, idx }))
      .filter((item) => (!q ? true : item.name.toLowerCase().includes(q)));
  }, [positions, posSearch]);

  const saTargetUser = normalizedUsers.find((u) => u.id === selectedSaUserId) || null;
  const saTargetIsLastReleaser =
  Boolean(saTargetUser) &&
  getSuperAdminRole(saTargetUser) === 'releaser' &&
  activeReleasers.length <= 1 &&
  selectedSaRole !== 'releaser';

  const tabsMeta: { id: UsersSubTab; label: string; count?: number; pendingBadge?: number }[] = [
    { id: 'accounts', label: 'Daftar Akun & Hak Akses', count: normalizedUsers.length },
    { id: 'superadmin', label: 'Super Admin & Antrian Releaser', pendingBadge: pendingQueue.length },
    { id: 'org', label: 'Divisi, Jabatan & Sub-Divisi', count: departments.length },
    { id: 'regional', label: 'Regional & Bank Tujuan', count: regionals.length + bankOptions.length }
  ];

  return (
    <div className="space-y-4">
      {/* Sub-Tabs Strip (Mobile: ScrollableTabs) */}
      <div className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line px-2 overflow-hidden">
        <ScrollableTabs<UsersSubTab>
          ariaLabel="Sub-menu Manajemen User & Organisasi"
          activeId={subTab}
          onChange={setSubTab}
          className="border-b-0"
          tabs={tabsMeta.map((tab) => ({
            id: tab.id,
            label: tab.label,
            badge:
              typeof tab.pendingBadge === 'number' && tab.pendingBadge > 0
                ? tab.pendingBadge
                : typeof tab.count === 'number'
                  ? tab.count
                  : undefined
          }))}
        />
      </div>

      {/* Sub-Tabs Strip (Desktop unchanged) */}
      <div
  role="tablist"
  aria-label="Sub-menu Manajemen User & Organisasi"
  className="hidden sm:flex bg-surface rounded-[var(--radius-card)] border border-line px-4 items-center gap-1 overflow-x-auto"
      >
        {tabsMeta.map((tab) => {
  const active = subTab === tab.id;
  return (
            <button
  key={tab.id}
  type="button"
  role="tab"
  aria-selected={active}
  onClick={() => setSubTab(tab.id)}
  className={`relative inline-flex items-center gap-2 px-3 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 cursor-pointer ${
 active
 ? 'border-brand text-brand-text'
 : 'border-transparent text-ink-muted hover:text-ink hover:border-line-strong'
 }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className={`tabular-nums text-xs font-medium ${active ? 'text-brand-text' : 'text-ink-muted'}`}>
                  {tab.count}
                </span>
              )}
              {typeof tab.pendingBadge === 'number' && tab.pendingBadge > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-xs font-semibold tabular-nums leading-none bg-info-bg text-info-text border border-info-border">
                  {tab.pendingBadge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= PAGE 1: DAFTAR AKUN & HAK AKSES ================= */}
      {subTab === 'accounts' && (
        <div className="space-y-3 sm:space-y-0 sm:bg-surface sm:rounded-[var(--radius-card)] sm:border sm:border-line sm:overflow-hidden">
          {/* Mobile Toolbar */}
          <div className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line p-3.5 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Cari karyawan"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, jabatan..."
                className="w-full min-h-[44px] pl-10 pr-3 rounded-[var(--radius-control)] border border-line bg-surface text-base text-ink outline-none focus:border-info"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className={`min-h-[44px] flex-1 px-3 rounded-[var(--radius-control)] border text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  filterDept !== 'ALL'
                    ? 'bg-info-bg border-info-border text-info-text'
                    : 'bg-surface border-line text-ink hover:bg-surface-hover'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {filterDept === 'ALL' ? 'Filter Divisi' : filterDept}
                </span>
                {filterDept !== 'ALL' && (
                  <span className="px-1.5 py-0.5 rounded-full bg-info text-white text-[11px] font-bold leading-none tabular-nums shrink-0">
                    1
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAddError('');
                  setShowAddUserModal(true);
                }}
                className="min-h-[44px] px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
              <span>{filteredUsers.length} akun karyawan</span>
              {filterDept !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setFilterDept('ALL')}
                  className="font-semibold text-brand-text hover:underline cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
          </div>

          {/* Mobile Account Card List */}
          <div className="sm:hidden space-y-2.5">
            {pagedUsers.length === 0 ? (
              <DataCard className="py-10 text-center text-sm text-ink-muted">
                Tidak ada akun karyawan yang cocok dengan pencarian.
              </DataCard>
            ) : (
              pagedUsers.map((u) => {
                const saRole = getSuperAdminRole(u);
                const accessCount =
                  saRole !== 'none'
                    ? TOTAL_PERMISSION_COUNT
                    : (u.allowedUnits?.length || 0) +
                      (u.allowedNavMenus?.length || 0) +
                      (u.allowedPolicyMenus?.length || 0);
                const pct = Math.min(100, Math.round((accessCount / TOTAL_PERMISSION_COUNT) * 100));
                const isFull = saRole !== 'none' || accessCount >= TOTAL_PERMISSION_COUNT;

                return (
                  <DataCard
                    key={u.id}
                    onClick={() => openEditDrawer(u)}
                    ariaLabel={`Buka detail akun ${u.name}`}
                    className={`space-y-3 ${editingUserId === u.id ? 'border-brand/50 bg-brand-soft/40' : ''}`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-brand-soft text-brand-text text-xs font-bold flex items-center justify-center shrink-0 border border-danger-border/50">
                        {getInitials(u.name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-bold text-ink truncate">{u.name}</div>
                          <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                        </div>
                        <div className="text-xs text-ink-muted truncate">{u.email}</div>
                        <div className="text-xs text-ink mt-1 truncate">
                          <span className="font-semibold">{u.position}</span>
                          <span className="text-ink-muted mx-1" aria-hidden="true">·</span>
                          <span className="text-ink-muted">{u.department || '—'}</span>
                        </div>
                      </div>
                    </div>

                    {saRole !== 'none' && (
                      <div>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            saRole === 'releaser'
                              ? 'bg-success-bg border-success-border text-success-text'
                              : 'bg-info-bg border-info-border text-info-text'
                          }`}
                        >
                          {saRole === 'releaser' ? 'Super Admin Releaser' : 'Super Admin Maker'}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-line">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-ink-muted">Hak akses</span>
                        <span className="font-semibold text-ink">
                          {isFull ? 'Akses penuh' : `${accessCount} dari ${TOTAL_PERMISSION_COUNT} akses`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-surface-hover overflow-hidden">
                        <div className="h-full rounded-full bg-info" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </DataCard>
                );
              })
            )}
          </div>

          {/* Mobile Pagination */}
          {filteredUsers.length > USERS_PER_PAGE && (
            <div className="sm:hidden bg-surface rounded-[var(--radius-card)] border border-line p-3 flex items-center justify-between gap-2 text-xs text-ink-muted">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line text-ink font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev</span>
              </button>
              <span className="font-semibold text-ink tabular-nums">
                Hal {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line text-ink font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Desktop Toolbar (unchanged) */}
          <div className="hidden sm:flex p-4 sm:p-5 border-b border-line flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
  type="text"
  aria-label="Cari karyawan"
  value={searchQuery}
  onChange={(e) => setSearchQuery(e.target.value)}
  placeholder="Cari nama, email, jabatan..."
  className="w-full h-10 pl-9 pr-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink outline-none focus:border-info"
                />
              </div>

              <select
  aria-label="Filter Divisi Karyawan"
  value={filterDept}
  onChange={(e) => setFilterDept(e.target.value)}
  className="h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink outline-none"
              >
                <option value="ALL">Semua Divisi ({departments.length})</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <span className="text-xs font-medium text-ink-muted tabular-nums px-1">
                {filteredUsers.length} akun
              </span>
            </div>

            <button
  type="button"
  onClick={() => {
  setAddError('');
  setShowAddUserModal(true);
              }}
  className="h-10 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah akun</span>
            </button>
          </div>

          {/* Desktop Table (unchanged) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-muted border-b border-line text-xs font-semibold text-ink-muted">
                  <th className="py-3 px-4">Karyawan</th>
                  <th className="py-3 px-4">Jabatan &amp; atasan</th>
                  <th className="py-3 px-4">Departemen</th>
                  <th className="py-3 px-4">Peran</th>
                  <th className="py-3 px-4">Akses</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {pagedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-xs text-ink-muted">
  Tidak ada akun karyawan yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
  pagedUsers.map((u) => {
  const saRole = getSuperAdminRole(u);
  const sup = normalizedUsers.find((x) => x.id === u.directSupervisorId);
  const accessCount =
  saRole !== 'none'
                        ? TOTAL_PERMISSION_COUNT
                        : (u.allowedUnits?.length || 0) +
                          (u.allowedNavMenus?.length || 0) +
                          (u.allowedPolicyMenus?.length || 0);
  const pct = Math.min(100, Math.round((accessCount / TOTAL_PERMISSION_COUNT) * 100));
  const isFull = saRole !== 'none' || accessCount >= TOTAL_PERMISSION_COUNT;

  return (
                      <tr
  key={u.id}
  onClick={() => openEditDrawer(u)}
  className={`hover:bg-surface-hover cursor-pointer transition-colors ${
 editingUserId === u.id ? 'bg-brand-soft' : ''
 }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            <div className="w-9 h-9 rounded-full bg-brand-soft text-brand-text text-xs font-bold flex items-center justify-center shrink-0 border border-danger-border/50">
                              {getInitials(u.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-ink truncate">
                                {u.name}
                              </div>
                              <div className="text-xs text-ink-muted truncate">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-ink">{u.position}</div>
                          <div className="text-xs text-ink-muted mt-0.5">
  Atasan: {sup ? sup.name : '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-ink">{u.department || '—'}</div>
                          <div className="text-xs text-ink-muted mt-0.5">
                            {u.subDivision || 'Umum / Semua Cabang'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {saRole === 'releaser' ? (
                            <span className="px-2.5 py-1 rounded-full bg-success-bg border border-success-border text-success-text text-xs font-semibold">
                              Super Admin Releaser
                            </span>
                          ) : saRole === 'maker' ? (
                            <span className="px-2.5 py-1 rounded-full bg-info-bg border border-info-border text-info-text text-xs font-semibold">
                              Super Admin Maker
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full bg-surface-hover text-ink-muted text-xs font-medium">
  Tidak ada
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="w-28 space-y-1.5">
                            <div className="text-xs font-semibold text-ink tabular-nums">
                              {isFull ? 'Akses penuh' : `${accessCount} dari ${TOTAL_PERMISSION_COUNT} akses`}
                            </div>
                            <div className="h-1 w-full rounded-full bg-surface-hover overflow-hidden">
                              <div
  className="h-full rounded-full bg-info"
  style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
  type="button"
  onClick={(e) => {
  e.stopPropagation();
  openEditDrawer(u);
                            }}
  aria-label={`Edit akun ${u.name}`}
  className="h-8 px-3 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                          >
  Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredUsers.length > USERS_PER_PAGE && (
            <div className="hidden sm:flex px-5 py-3 border-t border-line items-center justify-between text-xs text-ink-muted">
              <span>
  Menampilkan {(currentPage - 1) * USERS_PER_PAGE + 1}–
                {Math.min(currentPage * USERS_PER_PAGE, filteredUsers.length)} dari {filteredUsers.length} akun
              </span>
              <div className="flex items-center gap-1.5">
                <button
  type="button"
  disabled={currentPage <= 1}
  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
  className="h-8 px-2.5 rounded-lg border border-line disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2 font-semibold text-ink tabular-nums">
                  {currentPage} / {totalPages}
                </span>
                <button
  type="button"
  disabled={currentPage >= totalPages}
  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
  className="h-8 px-2.5 rounded-lg border border-line disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Mobile Division Filter Bottom Sheet */}
          <MobileBottomSheet
            open={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            title="Filter Divisi Karyawan"
            subtitle={`${filteredUsers.length} akun ditampilkan`}
            footer={
              <>
                <button
                  type="button"
                  disabled={filterDept === 'ALL'}
                  onClick={() => {
                    setFilterDept('ALL');
                    setMobileFilterOpen(false);
                  }}
                  className="min-h-[44px] px-4 rounded-[var(--radius-control)] border border-line bg-surface text-sm font-semibold text-ink disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  className="min-h-[44px] flex-1 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm font-bold cursor-pointer"
                >
                  Terapkan ({filteredUsers.length})
                </button>
              </>
            }
          >
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setFilterDept('ALL');
                  setMobileFilterOpen(false);
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  filterDept === 'ALL'
                    ? 'bg-info-bg border-info-border text-info-text'
                    : 'bg-surface border-line text-ink hover:bg-surface-hover'
                }`}
              >
                <span>Semua Divisi</span>
                <span className="tabular-nums text-xs opacity-80">{normalizedUsers.length}</span>
              </button>
              {departments.map((d) => {
                const count = normalizedUsers.filter((u) => u.department === d).length;
                const active = filterDept === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setFilterDept(d);
                      setMobileFilterOpen(false);
                    }}
                    className={`w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border text-sm font-semibold flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-info-bg border-info-border text-info-text'
                        : 'bg-surface border-line text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <span className="truncate">{d}</span>
                    <span className="tabular-nums text-xs opacity-80 shrink-0">{count}</span>
                  </button>
                );
              })}
            </div>
          </MobileBottomSheet>
        </div>
      )}

      {/* ================= PAGE 2: SUPER ADMIN & ANTRIAN RELEASER ================= */}
      {subTab === 'superadmin' && (
        <div className="space-y-4">
          {/* Card 1: Maker & Releaser Config */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-ink">
  Super Admin (Maker &amp; Releaser)
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      getSuperAdminRole(activeUser) === 'releaser'
                        ? 'bg-success-bg text-success-text border border-success-border'
                        : getSuperAdminRole(activeUser) === 'maker'
                          ? 'bg-info-bg text-info-text border border-info-border'
                          : 'bg-surface-hover text-ink-muted'
                    }`}
                  >
  Sesi Anda: {getSuperAdminRoleLabel(getSuperAdminRole(activeUser)).replace('Super Admin ', '')}
                  </span>
                </div>
                <p className="text-xs text-ink-muted mt-1">
  Perubahan oleh Maker perlu disetujui Releaser sebelum aktif.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-ink">
  Verifikasi Maker → Releaser
                </span>
                <ToggleSwitch
  ariaLabel="Aktifkan Verifikasi Maker ke Releaser"
  checked={superAdminSettings.requireMakerReleaser}
  onChange={(next) => onUpdateSuperAdminSettings(next)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left: Current Role Holders */}
              <div className="rounded-[var(--radius-control)] border border-line p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Pemegang Peran Saat Ini
                </div>
                <div className="space-y-2.5">
                  {superAdminHolders.map((holder) => {
  const role = getSuperAdminRole(holder);
  return (
                      <div
  key={holder.id}
  className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-line"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-surface-hover text-ink text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(holder.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-ink truncate">
                              {holder.name}
                            </div>
                            <div className="text-xs text-ink-muted truncate">
                              {holder.email}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                            role === 'releaser'
                              ? 'bg-success-bg text-success-text border border-success-border'
                              : 'bg-info-bg text-info-text border border-info-border'
                          }`}
                        >
                          {role === 'releaser' ? 'Releaser' : 'Maker'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Change Super Admin Role */}
              <div className="rounded-[var(--radius-control)] border border-line p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Ubah Peran Super Admin
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">
  Akun
                    </label>
                    <select
  aria-label="Pilih Akun Super Admin"
  value={selectedSaUserId}
  onChange={(e) => setSelectedSaUserId(e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                    >
                      {normalizedUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">
  Peran baru
                    </label>
                    <select
  aria-label="Pilih Peran Baru Super Admin"
  value={selectedSaRole}
  onChange={(e) => setSelectedSaRole(e.target.value as SuperAdminRole)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                    >
                      <option value="none">Tidak ada</option>
                      <option value="maker">Super Admin Maker</option>
                      <option value="releaser">Super Admin Releaser</option>
                    </select>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-2 pt-1">
                    <span className="text-xs text-ink-muted">
  Minimal harus ada 1 Releaser aktif.
                    </span>
                    <button
  type="button"
  disabled={!saTargetUser || getSuperAdminRole(saTargetUser) === selectedSaRole || saTargetIsLastReleaser}
  onClick={() => {
  if (saTargetUser) onUpdateSuperAdminRole(saTargetUser.id, selectedSaRole);
                      }}
  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-9 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-sm sm:text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
  Terapkan perubahan
                    </button>
                  </div>
                  {saTargetIsLastReleaser && (
                    <div className="text-xs font-semibold text-warning-text">
  Tidak dapat menurunkan peran satu-satunya Releaser aktif.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Antrian Release User */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-bold text-ink">
  Antrian release user
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-info-bg border border-info-border text-info-text text-xs font-semibold tabular-nums">
                  {pendingQueue.length} menunggu
                </span>
              </div>
              <button
  type="button"
  onClick={() => setShowReleaseHistoryModal(true)}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>Riwayat release ({historyQueue.length})</span>
              </button>
            </div>

            {pendingQueue.length === 0 ? (
              <div className="rounded-[var(--radius-control)] border border-dashed border-line py-8 px-4 text-center space-y-1">
                <div className="text-xs font-bold text-ink">
  Semua perubahan sudah diproses
                </div>
                <p className="text-xs text-ink-muted">
  Tidak ada perubahan user atau hak akses yang menunggu release.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingQueue.map((item) => {
  const canRelease = canUserReleaseAccessChange(activeUser, item);
  const canCancel = item.makerUserId === activeUser.id || getSuperAdminRole(activeUser) === 'releaser';
  return (
                    <div
  key={item.id}
  className="rounded-[var(--radius-control)] border border-line p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 bg-surface-muted"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm sm:text-xs font-bold text-ink">
                          {item.summary}
                        </div>
                        <div className="text-xs text-ink-muted">
  Diajukan oleh <b>{item.makerName}</b> · {item.createdAt}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canRelease ? (
                          <>
                            <button
  type="button"
  onClick={() => onReleaseAccessChange(item.id, 'Released')}
  className="min-h-[44px] sm:min-h-0 sm:h-8 flex-1 sm:flex-initial justify-center px-3 rounded-lg bg-success hover:opacity-90 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Setujui &amp; Release</span>
                            </button>
                            <button
  type="button"
  onClick={() => onReleaseAccessChange(item.id, 'Rejected')}
  className="min-h-[44px] sm:min-h-0 sm:h-8 flex-1 sm:flex-initial justify-center px-3 rounded-lg border border-danger-border text-danger-text hover:bg-danger-bg text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          </>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-warning-bg text-warning-text border border-warning-border text-xs font-semibold">
  Menunggu Releaser berbeda
                          </span>
                        )}
                        {canCancel && (
                          <button
  type="button"
  onClick={() => onCancelPendingAccessChange(item.id)}
  className="min-h-[44px] sm:min-h-0 sm:h-8 px-3 rounded-lg border border-line bg-surface text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                          >
  Batalkan
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Card 3: Danger Zone */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-danger-border p-5 sm:p-6 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-danger-text">
  Zona berbahaya · Reset transaksi pengajuan
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
  Hanya untuk membersihkan data uji coba atau reset awal periode. Tindakan ini tidak bisa dibatalkan.
              </p>
            </div>
            <button
  type="button"
  onClick={() => {
  setResetConfirmText('');
  setShowResetDangerModal(true);
              }}
  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-9 px-4 rounded-[var(--radius-control)] border border-danger-border bg-surface hover:bg-danger-bg text-danger-text text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
  Kosongkan semua data pengajuan...
            </button>
          </div>
        </div>
      )}

      {/* ================= PAGE 3: DIVISI, JABATAN & SUB-DIVISI ================= */}
      {subTab === 'org' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 5 cols: Jabatan */}
          <div className="lg:col-span-5 bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-ink">Jabatan</h3>
                <span className="px-2 py-0.5 rounded-full bg-surface-hover text-xs font-semibold text-ink-muted tabular-nums">
                  {positions.length}
                </span>
              </div>
              <button
  type="button"
  onClick={() => {
  setShowAddPosBar((v) => !v);
  setNewPosInput('');
                }}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {showAddPosBar && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
  type="text"
  autoFocus
  value={newPosInput}
  onChange={(e) => setNewPosInput(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter' && newPosInput.trim()) {
  e.preventDefault();
  onAddPosition(newPosInput.trim());
  setNewPosInput('');
  setShowAddPosBar(false);
                    } else if (e.key === 'Escape') {
  setShowAddPosBar(false);
                    }
                  }}
  placeholder="Nama jabatan baru..."
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                />
                <div className="flex items-center gap-2">
                <button
  type="button"
  disabled={!newPosInput.trim()}
  onClick={() => {
  if (!newPosInput.trim()) return;
  onAddPosition(newPosInput.trim());
  setNewPosInput('');
  setShowAddPosBar(false);
                  }}
  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] bg-brand disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
  Simpan
                </button>
                <button
  type="button"
  onClick={() => setShowAddPosBar(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 sm:px-2.5 rounded-[var(--radius-control)] border border-line text-xs font-semibold cursor-pointer"
                >
  Batal
                </button>
                </div>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
  type="text"
  aria-label="Cari jabatan"
  value={posSearch}
  onChange={(e) => setPosSearch(e.target.value)}
  placeholder="Cari jabatan..."
  className="w-full min-h-[44px] sm:min-h-0 sm:h-9 pl-10 sm:pl-9 pr-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
              {filteredPositions.map(({ name, idx }) => {
  const isRenaming = renamingPosIdx === idx;
  return (
                  <div
  key={`${name}-${idx}`}
  className="group flex items-center justify-between gap-2 py-2.5 border-b border-line text-xs"
                  >
                    {isRenaming ? (
                      <input
  type="text"
  autoFocus
  value={renamingPosVal}
  onChange={(e) => setRenamingPosVal(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter') {
  e.preventDefault();
  if (renamingPosVal.trim() && renamingPosVal.trim() !== name) {
  onRenamePosition?.(idx, renamingPosVal.trim());
                            }
  setRenamingPosIdx(null);
                          } else if (e.key === 'Escape') {
  setRenamingPosIdx(null);
                          }
                        }}
  onBlur={() => setRenamingPosIdx(null)}
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-7 px-2 rounded-lg border border-info bg-surface text-base sm:text-xs text-ink outline-none"
                      />
                    ) : (
                      <>
                        <span className="font-medium text-ink truncate" title={name}>
                          {name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {onRenamePosition && (
                            <button
  type="button"
  aria-label={`Ubah nama jabatan ${name}`}
  title="Ubah nama (Enter simpan)"
  onClick={() => {
  setRenamingPosIdx(idx);
  setRenamingPosVal(name);
                              }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-info-text cursor-pointer"
                            >
                              <Pencil className="w-4 h-4 sm:w-3 sm:h-3" />
                            </button>
                          )}
                          <button
  type="button"
  aria-label={`Hapus jabatan ${name}`}
  title="Hapus"
  onClick={() => {
  const usage = countMasterEntityUsage({
  entityType: 'position',
  value: name,
  users,
  expenses
                              });
  if (usage.total > 0) {
  onShowToast?.(
                                  `Jabatan "${name}" dipakai oleh ${usage.usersCount} akun & ${usage.expensesCount} dokumen.`,
                                  'warning'
                                );
                              }
  onRemovePosition(idx);
                            }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-danger-text cursor-pointer"
                          >
                            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 7 cols: Divisi & Sub-divisi */}
          <div className="lg:col-span-7 bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-ink">Divisi &amp; sub-divisi</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-hover text-xs font-semibold text-ink-muted tabular-nums">
                  {departments.length} divisi
                </span>
              </div>
              <button
  type="button"
  onClick={() => {
  setShowAddDeptBar((v) => !v);
  setNewDeptInput('');
                }}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah divisi</span>
              </button>
            </div>

            {showAddDeptBar && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
  type="text"
  autoFocus
  value={newDeptInput}
  onChange={(e) => setNewDeptInput(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter' && newDeptInput.trim()) {
  e.preventDefault();
  onAddDepartment(newDeptInput.trim());
  setNewDeptInput('');
  setShowAddDeptBar(false);
                    } else if (e.key === 'Escape') {
  setShowAddDeptBar(false);
                    }
                  }}
  placeholder="Nama divisi baru..."
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                />
                <div className="flex items-center gap-2">
                <button
  type="button"
  disabled={!newDeptInput.trim()}
  onClick={() => {
  if (!newDeptInput.trim()) return;
  onAddDepartment(newDeptInput.trim());
  setNewDeptInput('');
  setShowAddDeptBar(false);
                  }}
  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                >
  Simpan
                </button>
                <button
  type="button"
  onClick={() => setShowAddDeptBar(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 sm:px-2.5 rounded-[var(--radius-control)] border border-line text-xs font-semibold cursor-pointer"
                >
  Batal
                </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-1">
              {/* Mobile Division Selector -> Bottom Sheet */}
              <div className="md:hidden">
                <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                  Pilih Divisi
                </label>
                <button
                  type="button"
                  onClick={() => setMobileDeptPickerOpen(true)}
                  className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border border-line bg-surface text-sm font-semibold text-ink flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="truncate">{selectedDept || 'Pilih Divisi'}</span>
                  <span className="text-xs text-ink-muted tabular-nums shrink-0">
                    {activeDeptSubDivs.length} sub
                  </span>
                </button>
              </div>

              {/* Division Selector Column (Desktop / Tablet) */}
              <div className="hidden md:block md:col-span-4 space-y-1">
                {departments.map((dept) => {
  const active = dept === selectedDept;
  const subCount = (subDivisions[dept] || []).length;
  return (
                    <button
  key={dept}
  type="button"
  onClick={() => {
  setSelectedDept(dept);
  setRenamingDept(false);
  setRenamingSubDivOld(null);
                      }}
  className={`w-full px-3 py-2 rounded-[var(--radius-control)] text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
 active
 ? 'bg-danger-bg text-brand-text font-bold'
 : 'text-ink-muted hover:bg-surface-hover font-medium'
 }`}
                    >
                      <span className="truncate">{dept}</span>
                      <span className="tabular-nums text-xs opacity-75 shrink-0">{subCount}</span>
                    </button>
                  );
                })}
              </div>

              {/* Mobile Division Picker Bottom Sheet */}
              <MobileBottomSheet
                open={mobileDeptPickerOpen}
                onClose={() => setMobileDeptPickerOpen(false)}
                title="Pilih Divisi"
                subtitle={`${departments.length} divisi tersedia`}
              >
                <div className="space-y-1.5">
                  {departments.map((dept) => {
                    const active = dept === selectedDept;
                    const subCount = (subDivisions[dept] || []).length;
                    return (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => {
                          setSelectedDept(dept);
                          setRenamingDept(false);
                          setRenamingSubDivOld(null);
                          setMobileDeptPickerOpen(false);
                        }}
                        className={`w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border text-sm font-semibold flex items-center justify-between gap-2 text-left cursor-pointer ${
                          active
                            ? 'bg-danger-bg border-danger-border text-brand-text'
                            : 'bg-surface border-line text-ink hover:bg-surface-hover'
                        }`}
                      >
                        <span className="truncate">{dept}</span>
                        <span className="text-xs tabular-nums opacity-80 shrink-0">{subCount} sub</span>
                      </button>
                    );
                  })}
                </div>
              </MobileBottomSheet>

              {/* Active Division Detail & Sub-Divisions */}
              <div className="md:col-span-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {renamingDept ? (
                      <input
  type="text"
  autoFocus
  value={renamingDeptVal}
  onChange={(e) => setRenamingDeptVal(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter') {
  e.preventDefault();
  const idx = departments.indexOf(selectedDept);
  if (idx >= 0 && renamingDeptVal.trim() && renamingDeptVal.trim() !== selectedDept) {
  onRenameDepartment?.(idx, renamingDeptVal.trim());
  setSelectedDept(renamingDeptVal.trim());
                            }
  setRenamingDept(false);
                          } else if (e.key === 'Escape') {
  setRenamingDept(false);
                          }
                        }}
  onBlur={() => setRenamingDept(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg border border-info text-base sm:text-sm font-bold text-ink outline-none bg-surface"
                      />
                    ) : (
                      <h4 className="text-sm font-bold text-ink truncate">
                        {selectedDept}
                      </h4>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-hover text-xs font-semibold text-ink-muted shrink-0 tabular-nums">
                      {activeDeptSubDivs.length} sub-divisi
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {onRenameDepartment && (
                      <button
  type="button"
  onClick={() => {
  setRenamingDept(true);
  setRenamingDeptVal(selectedDept);
                        }}
  className="min-h-[44px] sm:min-h-0 sm:h-8 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-hover cursor-pointer"
                      >
  Ubah nama
                      </button>
                    )}
                    <button
  type="button"
  onClick={() => {
  if (activeDeptSubDivs.length > 0) {
  onShowToast?.(
                            `Divisi "${selectedDept}" masih memiliki ${activeDeptSubDivs.length} sub-divisi. Hapus semua sub-divisi terlebih dahulu.`,
                            'warning'
                          );
  return;
                        }
  const idx = departments.indexOf(selectedDept);
  if (idx >= 0) onRemoveDepartment(idx);
                      }}
  className="min-h-[44px] sm:min-h-0 sm:h-8 px-3 rounded-[var(--radius-control)] border border-danger-border bg-surface text-xs font-semibold text-danger-text hover:bg-danger-bg cursor-pointer"
                    >
  Hapus divisi
                    </button>
                  </div>
                </div>

                {/* Add Sub-division inline */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
  type="text"
  value={newSubDivInput}
  onChange={(e) => setNewSubDivInput(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter' && newSubDivInput.trim()) {
  e.preventDefault();
  onAddSubDivision(selectedDept, newSubDivInput.trim());
  setNewSubDivInput('');
                      }
                    }}
  placeholder={`Tambah sub-divisi untuk ${selectedDept}...`}
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                  />
                  <button
  type="button"
  disabled={!newSubDivInput.trim()}
  onClick={() => {
  if (!newSubDivInput.trim()) return;
  onAddSubDivision(selectedDept, newSubDivInput.trim());
  setNewSubDivInput('');
                    }}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </div>

                {activeDeptSubDivs.length === 0 ? (
                  <div className="rounded-[var(--radius-control)] border border-dashed border-line py-8 text-center text-xs text-ink-muted">
  Belum ada sub-divisi untuk departemen {selectedDept}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1">
                    {activeDeptSubDivs.map((sd) => {
  const isRenaming = renamingSubDivOld === sd;
  return (
                        <div
  key={sd}
  className="flex items-center justify-between gap-2 py-2.5 border-b border-line text-xs"
                        >
                          {isRenaming ? (
                            <input
  type="text"
  autoFocus
  value={renamingSubDivVal}
  onChange={(e) => setRenamingSubDivVal(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter') {
  e.preventDefault();
  if (renamingSubDivVal.trim() && renamingSubDivVal.trim() !== sd) {
  onRenameSubDivision?.(selectedDept, sd, renamingSubDivVal.trim());
                                  }
  setRenamingSubDivOld(null);
                                } else if (e.key === 'Escape') {
  setRenamingSubDivOld(null);
                                }
                              }}
  onBlur={() => setRenamingSubDivOld(null)}
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-7 px-2 rounded-lg border border-info bg-surface text-base sm:text-xs text-ink outline-none"
                            />
                          ) : (
                            <>
                              <span className="font-medium text-ink truncate">{sd}</span>
                              <div className="flex items-center gap-1 shrink-0">
                                {onRenameSubDivision && (
                                  <button
  type="button"
  aria-label={`Ubah nama sub-divisi ${sd}`}
  onClick={() => {
  setRenamingSubDivOld(sd);
  setRenamingSubDivVal(sd);
                                    }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-info-text cursor-pointer"
                                  >
                                    <Pencil className="w-4 h-4 sm:w-3 sm:h-3" />
                                  </button>
                                )}
                                <button
  type="button"
  aria-label={`Hapus sub-divisi ${sd}`}
  onClick={() => onRemoveSubDivision(selectedDept, sd)}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-danger-text cursor-pointer"
                                >
                                  <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= PAGE 4: REGIONAL & BANK TUJUAN ================= */}
      {subTab === 'regional' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Card 1: Regional / Wilayah */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-ink">Regional / wilayah</h3>
                <span className="px-2 py-0.5 rounded-full bg-surface-hover text-xs font-semibold text-ink-muted tabular-nums">
                  {regionals.length}
                </span>
              </div>
              <button
  type="button"
  onClick={() => {
  setShowAddRegBar((v) => !v);
  setNewRegInput('');
                }}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {showAddRegBar && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
  type="text"
  autoFocus
  value={newRegInput}
  onChange={(e) => setNewRegInput(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter' && newRegInput.trim()) {
  e.preventDefault();
  onAddRegional(newRegInput.trim());
  setNewRegInput('');
  setShowAddRegBar(false);
                    } else if (e.key === 'Escape') {
  setShowAddRegBar(false);
                    }
                  }}
  placeholder="Nama regional / wilayah baru..."
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                />
                <div className="flex items-center gap-2">
                <button
  type="button"
  disabled={!newRegInput.trim()}
  onClick={() => {
  if (!newRegInput.trim()) return;
  onAddRegional(newRegInput.trim());
  setNewRegInput('');
  setShowAddRegBar(false);
                  }}
  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand text-white text-xs font-bold cursor-pointer"
                >
  Simpan
                </button>
                <button
  type="button"
  onClick={() => setShowAddRegBar(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 sm:px-2.5 rounded-[var(--radius-control)] border border-line text-xs font-semibold cursor-pointer"
                >
  Batal
                </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              {regionals.map((reg, idx) => {
  const isRenaming = renamingRegIdx === idx;
  return (
                  <div
  key={`${reg}-${idx}`}
  className="flex items-center justify-between gap-2 py-2.5 border-b border-line text-xs"
                  >
                    {isRenaming ? (
                      <input
  type="text"
  autoFocus
  value={renamingRegVal}
  onChange={(e) => setRenamingRegVal(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter') {
  e.preventDefault();
  if (renamingRegVal.trim() && renamingRegVal.trim() !== reg) {
  onRenameRegional?.(idx, renamingRegVal.trim());
                            }
  setRenamingRegIdx(null);
                          } else if (e.key === 'Escape') {
  setRenamingRegIdx(null);
                          }
                        }}
  onBlur={() => setRenamingRegIdx(null)}
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-7 px-2 rounded-lg border border-info bg-surface text-base sm:text-xs text-ink outline-none"
                      />
                    ) : (
                      <>
                        <span className="font-medium text-ink truncate">{reg}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {onRenameRegional && (
                            <button
  type="button"
  aria-label={`Ubah nama regional ${reg}`}
  onClick={() => {
  setRenamingRegIdx(idx);
  setRenamingRegVal(reg);
                              }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-info-text cursor-pointer"
                            >
                              <Pencil className="w-4 h-4 sm:w-3 sm:h-3" />
                            </button>
                          )}
                          <button
  type="button"
  aria-label={`Hapus regional ${reg}`}
  onClick={() => {
  const usage = countMasterEntityUsage({ entityType: 'regional', value: reg, users, expenses });
  if (usage.total > 0) {
  onShowToast?.(`Regional "${reg}" masih dipakai oleh ${usage.expensesCount} transaksi.`, 'warning');
                              }
  onRemoveRegional(idx);
                            }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-danger-text cursor-pointer"
                          >
                            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 2: Bank Tujuan */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-ink">Bank tujuan</h3>
                  <span className="px-2 py-0.5 rounded-full bg-surface-hover text-xs font-semibold text-ink-muted tabular-nums">
                    {bankOptions.length}
                  </span>
                </div>
                <p className="text-xs text-ink-muted mt-0.5">
  Dipakai pada pilihan Bank Tujuan transfer saat membuat pengajuan baru.
                </p>
              </div>
              <button
  type="button"
  onClick={() => {
  setShowAddBankBar((v) => !v);
  setNewBankInput('');
                }}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>

            {showAddBankBar && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
  type="text"
  autoFocus
  value={newBankInput}
  onChange={(e) => setNewBankInput(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter' && newBankInput.trim()) {
  e.preventDefault();
  onAddBank(newBankInput.trim());
  setNewBankInput('');
  setShowAddBankBar(false);
                    } else if (e.key === 'Escape') {
  setShowAddBankBar(false);
                    }
                  }}
  placeholder="Nama bank baru..."
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                />
                <div className="flex items-center gap-2">
                <button
  type="button"
  disabled={!newBankInput.trim()}
  onClick={() => {
  if (!newBankInput.trim()) return;
  onAddBank(newBankInput.trim());
  setNewBankInput('');
  setShowAddBankBar(false);
                  }}
  className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand text-white text-xs font-bold cursor-pointer"
                >
  Simpan
                </button>
                <button
  type="button"
  onClick={() => setShowAddBankBar(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 sm:px-2.5 rounded-[var(--radius-control)] border border-line text-xs font-semibold cursor-pointer"
                >
  Batal
                </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              {bankOptions.map((bank, idx) => {
  const isRenaming = renamingBankIdx === idx;
  return (
                  <div
  key={`${bank}-${idx}`}
  className="flex items-center justify-between gap-2 py-2.5 border-b border-line text-xs"
                  >
                    {isRenaming ? (
                      <input
  type="text"
  autoFocus
  value={renamingBankVal}
  onChange={(e) => setRenamingBankVal(e.target.value)}
  onKeyDown={(e) => {
  if (e.key === 'Enter') {
  e.preventDefault();
  if (renamingBankVal.trim() && renamingBankVal.trim() !== bank) {
  onRenameBank?.(idx, renamingBankVal.trim());
                            }
  setRenamingBankIdx(null);
                          } else if (e.key === 'Escape') {
  setRenamingBankIdx(null);
                          }
                        }}
  onBlur={() => setRenamingBankIdx(null)}
  className="flex-1 min-h-[44px] sm:min-h-0 sm:h-7 px-2 rounded-lg border border-info bg-surface text-base sm:text-xs text-ink outline-none"
                      />
                    ) : (
                      <>
                        <span className="font-medium text-ink truncate">{bank}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {onRenameBank && (
                            <button
  type="button"
  aria-label={`Ubah nama bank ${bank}`}
  onClick={() => {
  setRenamingBankIdx(idx);
  setRenamingBankVal(bank);
                              }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-info-text cursor-pointer"
                            >
                              <Pencil className="w-4 h-4 sm:w-3 sm:h-3" />
                            </button>
                          )}
                          <button
  type="button"
  aria-label={`Hapus bank ${bank}`}
  onClick={() => {
  const usage = countMasterEntityUsage({ entityType: 'bank', value: bank, users, expenses });
  if (usage.total > 0) {
  onShowToast?.(`Bank "${bank}" masih tercatat pada ${usage.expensesCount} transaksi.`, 'warning');
                              }
  onRemoveBank(idx);
                            }}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 text-ink-muted hover:text-danger-text cursor-pointer"
                          >
                            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================= SLIDE-OVER EDIT USER DRAWER ================= */}
      <AnimatePresence>
        {editingOriginal && drawerDraft && (
          <motion.div
  initial={{ opacity: 0 }}
  animate={{ opacity: 1 }}
  exit={{ opacity: 0 }}
  transition={{ duration: 0.16 }}
  onClick={(e) => {
  if (e.target === e.currentTarget) requestCloseDrawer();
            }}
  className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[1px] flex justify-end"
          >
              <motion.aside
  role="dialog"
  aria-modal="true"
  aria-label={`Edit akun ${editingOriginal.name}`}
  initial={{ x: '100%' }}
  animate={{ x: 0 }}
  exit={{ x: '100%' }}
  transition={{ type: 'spring', stiffness: 360, damping: 36 }}
  className="w-full max-w-none sm:max-w-[500px] h-full bg-surface border-l-0 sm:border-l border-line shadow-lg flex flex-col"
            >
              {/* Drawer Header */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={requestCloseDrawer}
                    aria-label="Kembali ke daftar akun"
                    className="sm:hidden min-w-[44px] min-h-[44px] -ml-2 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="w-10 h-10 rounded-full bg-danger-bg text-brand-text text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(drawerDraft.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink truncate">
  Edit akun · {drawerDraft.name}
                    </div>
                    <div className="text-xs text-ink-muted truncate">{drawerDraft.email}</div>
                  </div>
                </div>
                <button
  type="button"
  onClick={requestCloseDrawer}
  aria-label="Tutup drawer"
  className="hidden sm:inline-flex w-8 h-8 rounded-full border border-line text-ink-muted hover:text-ink dark:hover:text-white items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 pb-28 sm:pb-5 space-y-6 text-xs">
                {/* PROFIL */}
                <section className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Profil
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Nama</label>
                      <input
  type="text"
  value={drawerDraft.name}
  onChange={(e) => {
    setDrawerDraft((p) => (p ? { ...p, name: e.target.value } : null));
    if (drawerErrors.name) setDrawerErrors((prev) => ({ ...prev, name: undefined }));
  }}
  className={`w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border bg-surface text-base sm:text-xs font-medium text-ink outline-none focus:border-info ${
    drawerErrors.name ? 'border-danger-border' : 'border-line'
  }`}
                      />
                      {drawerErrors.name && (
                        <p className="text-xs font-medium text-danger-text mt-1">{drawerErrors.name}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">PIN</label>
                      {drawerDraft.resettingPin ? (
                        <div className={`flex items-center gap-2 min-h-[44px] sm:min-h-0 sm:h-10 px-2.5 rounded-[var(--radius-control)] border bg-surface ${
                          drawerErrors.pin ? 'border-danger-border' : 'border-info'
                        }`}>
                          <input
  type={drawerDraft.showPin ? 'text' : 'password'}
  inputMode="numeric"
  value={drawerDraft.pin}
  onChange={(e) => {
    setDrawerDraft((p) => (p ? { ...p, pin: e.target.value } : null));
    if (drawerErrors.pin) setDrawerErrors((prev) => ({ ...prev, pin: undefined }));
  }}
  className="flex-1 min-w-0 bg-transparent text-base sm:text-xs font-mono text-ink outline-none"
  placeholder="PIN baru"
                          />
                          <button
  type="button"
  onClick={() => setDrawerDraft((p) => (p ? { ...p, showPin: !p.showPin } : null))}
  className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
  aria-label="Toggle lihat PIN"
                          >
                            {drawerDraft.showPin ? <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
                          </button>
                          <button
  type="button"
  onClick={() => {
    setDrawerErrors((prev) => ({ ...prev, pin: undefined }));
    setDrawerDraft((p) =>
      p ? { ...p, resettingPin: false, pin: String(editingOriginal.pin || '123456') } : null
    );
  }}
  className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
                          >
  Batal
                          </button>
                        </div>
                      ) : (
                        <div className="min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface flex items-center justify-between gap-2">
                          <span className="font-mono tracking-widest text-sm sm:text-xs text-ink">••••••</span>
                          <button
  type="button"
  onClick={() => setDrawerDraft((p) => (p ? { ...p, resettingPin: true, pin: '' } : null))}
  className="min-h-[36px] sm:min-h-0 inline-flex items-center text-xs font-semibold text-info-text hover:underline cursor-pointer"
                          >
  Reset PIN
                          </button>
                        </div>
                      )}
                      {drawerErrors.pin && (
                        <p className="text-xs font-medium text-danger-text mt-1">{drawerErrors.pin}</p>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Email</label>
                      <input
  type="email"
  value={drawerDraft.email}
  onChange={(e) => {
    setDrawerDraft((p) => (p ? { ...p, email: e.target.value } : null));
    if (drawerErrors.email) setDrawerErrors((prev) => ({ ...prev, email: undefined }));
  }}
  className={`w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border bg-surface text-base sm:text-xs font-mono text-ink outline-none focus:border-info ${
    drawerErrors.email ? 'border-danger-border' : 'border-line'
  }`}
                      />
                      {drawerErrors.email && (
                        <p className="text-xs font-medium text-danger-text mt-1">{drawerErrors.email}</p>
                      )}
                    </div>
                  </div>
                </section>

                {/* STRUKTUR ORGANISASI */}
                <section className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Struktur Organisasi
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Jabatan</label>
                      <select
  value={drawerDraft.position}
  onChange={(e) => {
  const nextPos = e.target.value;
  setDrawerDraft((p) =>
  p ? { ...p, position: nextPos, role: inferRoleFromPosition(nextPos) } : null
                          );
                        }}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                      >
                        {positions.map((pos) => (
                          <option key={pos} value={pos}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Atasan L1</label>
                      <select
  value={drawerDraft.directSupervisorId}
  onChange={(e) => setDrawerDraft((p) => (p ? { ...p, directSupervisorId: e.target.value } : null))}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                      >
                        <option value="">Otomatis per struktur divisi</option>
                        {supervisorCandidates
                          .filter((s) => s.id !== editingOriginal.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.position})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Departemen</label>
                      <select
  value={drawerDraft.department}
  onChange={(e) =>
  setDrawerDraft((p) => (p ? { ...p, department: e.target.value, subDivision: '' } : null))
                        }
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                      >
                        {departments.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Sub-divisi</label>
                      <select
  value={drawerDraft.subDivision}
  onChange={(e) => setDrawerDraft((p) => (p ? { ...p, subDivision: e.target.value } : null))}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none"
                      >
                        <option value="">Umum / Semua Cabang</option>
                        {(subDivisions[drawerDraft.department] || []).map((sd) => (
                          <option key={sd} value={sd}>
                            {sd}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>

                {/* PERAN */}
                <section className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Peran
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">
  Peran Super Admin
                    </label>
                    <select
  value={drawerDraft.superAdminRole}
  disabled={
  getSuperAdminRole(editingOriginal) === 'releaser' && activeReleasers.length <= 1
                      }
  onChange={(e) =>
  setDrawerDraft((p) => (p ? { ...p, superAdminRole: e.target.value as SuperAdminRole } : null))
                      }
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium text-ink outline-none disabled:opacity-60"
                    >
                      <option value="none">Tidak ada</option>
                      <option value="maker">Super Admin Maker</option>
                      <option value="releaser">Super Admin Releaser</option>
                    </select>
                    {getSuperAdminRole(editingOriginal) === 'releaser' && activeReleasers.length <= 1 && (
                      <p className="text-xs text-ink-muted mt-1">
  Minimal harus ada 1 Releaser aktif.
                      </p>
                    )}
                  </div>
                </section>

                {/* HAK AKSES */}
                <section className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  Hak Akses
                    </span>
                    <select
  aria-label="Template hak akses"
  value={detectTemplateName(drawerDraft.position)}
  disabled={drawerDraft.superAdminRole !== 'none'}
  onChange={(e) =>
  handleApplyTemplateToDraft(e.target.value as 'Staff' | 'Supervisor' | 'Manager')
                      }
  className="min-h-[44px] sm:min-h-0 sm:h-7 px-3 sm:px-2 rounded-[var(--radius-control)] sm:rounded-lg border border-line bg-surface text-base sm:text-xs font-bold text-ink outline-none disabled:opacity-50"
                    >
                      <option value="Staff">TEMPLATE: STAFF</option>
                      <option value="Supervisor">TEMPLATE: SUPERVISOR</option>
                      <option value="Manager">TEMPLATE: MANAGER</option>
                    </select>
                  </div>

                  {drawerDraft.superAdminRole !== 'none' ? (
                    <div className="space-y-3">
                      <div className="rounded-[var(--radius-control)] bg-info-bg border border-info-border p-3.5 flex items-center gap-2.5 text-info-text">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-semibold">
                          Akses modul lain otomatis aktif untuk peran{' '}
                          {getSuperAdminRoleLabel(drawerDraft.superAdminRole)}. Khusus menu{' '}
                          <strong>Pencairan (Transfer/Cash)</strong> tetap mengikuti pengaturan di bawah.
                        </span>
                      </div>

                      {/* Mobile: toggle switch for Pencairan */}
                      <div className="sm:hidden rounded-[var(--radius-card)] border border-line overflow-hidden">
                        <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface">
                          <span
                            className={`text-sm font-medium ${
                              drawerDraft.allowedNavMenus.includes('disbursement')
                                ? 'text-ink'
                                : 'text-ink-muted'
                            }`}
                          >
                            Pencairan (Transfer/Cash)
                          </span>
                          <ToggleSwitch
                            ariaLabel="Akses menu Pencairan (Transfer/Cash)"
                            checked={drawerDraft.allowedNavMenus.includes('disbursement')}
                            onChange={(checked) =>
                              setDrawerDraft((p) => {
                                if (!p) return null;
                                const next = checked
                                  ? Array.from(new Set([...p.allowedNavMenus, 'disbursement']))
                                  : p.allowedNavMenus.filter((x) => x !== 'disbursement');
                                return { ...p, allowedNavMenus: next };
                              })
                            }
                          />
                        </div>
                      </div>

                      {/* Desktop: editable chip for Pencairan */}
                      <div className="hidden sm:block space-y-1.5">
                        <div className="text-xs font-semibold text-ink-muted">Hak Pencairan</div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDrawerDraft((p) => {
                                if (!p) return null;
                                const active = p.allowedNavMenus.includes('disbursement');
                                const next = active
                                  ? p.allowedNavMenus.filter((x) => x !== 'disbursement')
                                  : [...p.allowedNavMenus, 'disbursement'];
                                return { ...p, allowedNavMenus: next };
                              })
                            }
                            className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                              drawerDraft.allowedNavMenus.includes('disbursement')
                                ? 'bg-info-bg border-info-border text-info-text'
                                : 'bg-surface border-line text-ink-muted opacity-70'
                            }`}
                          >
                            Pencairan (Transfer/Cash)
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                    {/* Mobile: Switch list per group */}
                    <div className="sm:hidden space-y-4">
                      {/* Unit Pengajuan */}
                      <div className="rounded-[var(--radius-card)] border border-line overflow-hidden">
                        <div className="px-4 py-2.5 bg-surface-muted border-b border-line flex items-center justify-between">
                          <span className="text-xs font-bold text-ink">Unit pengajuan</span>
                          <span className="text-xs text-ink-muted tabular-nums">
                            {drawerDraft.allowedUnits.length} / {UNIT_TYPES.length}
                          </span>
                        </div>
                        <div className="divide-y divide-line">
                          {UNIT_TYPES.map((unit) => {
                            const active = drawerDraft.allowedUnits.includes(unit);
                            const label = SHORT_UNIT_LABELS[unit] || unit;
                            return (
                              <div
                                key={unit}
                                className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface"
                              >
                                <span className={`text-sm font-medium ${active ? 'text-ink' : 'text-ink-muted'}`}>
                                  {label}
                                </span>
                                <ToggleSwitch
                                  ariaLabel={`Akses unit ${label}`}
                                  checked={active}
                                  onChange={(checked) =>
                                    setDrawerDraft((p) => {
                                      if (!p) return null;
                                      const next = checked
                                        ? Array.from(new Set([...p.allowedUnits, unit]))
                                        : p.allowedUnits.filter((x) => x !== unit);
                                      return { ...p, allowedUnits: next };
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Menu Navigasi */}
                      <div className="rounded-[var(--radius-card)] border border-line overflow-hidden">
                        <div className="px-4 py-2.5 bg-surface-muted border-b border-line flex items-center justify-between">
                          <span className="text-xs font-bold text-ink">Menu</span>
                          <span className="text-xs text-ink-muted tabular-nums">
                            {drawerDraft.allowedNavMenus.length} / {NAV_MENU_MODULES.length}
                          </span>
                        </div>
                        <div className="divide-y divide-line">
                          {NAV_MENU_MODULES.map((m) => {
                            const active = drawerDraft.allowedNavMenus.includes(m.id);
                            return (
                              <div
                                key={m.id}
                                className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface"
                              >
                                <span className={`text-sm font-medium ${active ? 'text-ink' : 'text-ink-muted'}`}>
                                  {m.label}
                                </span>
                                <ToggleSwitch
                                  ariaLabel={`Akses menu ${m.label}`}
                                  checked={active}
                                  onChange={(checked) =>
                                    setDrawerDraft((p) => {
                                      if (!p) return null;
                                      const next = checked
                                        ? Array.from(new Set([...p.allowedNavMenus, m.id]))
                                        : p.allowedNavMenus.filter((x) => x !== m.id);
                                      return { ...p, allowedNavMenus: next };
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Kebijakan & Verifikasi */}
                      <div className="rounded-[var(--radius-card)] border border-line overflow-hidden">
                        <div className="px-4 py-2.5 bg-surface-muted border-b border-line flex items-center justify-between">
                          <span className="text-xs font-bold text-ink">Kebijakan &amp; verifikasi</span>
                          <span className="text-xs text-ink-muted tabular-nums">
                            {drawerDraft.allowedPolicyMenus.length} / {POLICY_MENU_MODULES.length}
                          </span>
                        </div>
                        <div className="divide-y divide-line">
                          {POLICY_MENU_MODULES.map((m) => {
                            const active = drawerDraft.allowedPolicyMenus.includes(m.id);
                            return (
                              <div
                                key={m.id}
                                className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 bg-surface"
                              >
                                <span className={`text-sm font-medium ${active ? 'text-ink' : 'text-ink-muted'}`}>
                                  {m.label}
                                </span>
                                <ToggleSwitch
                                  ariaLabel={`Akses kebijakan ${m.label}`}
                                  checked={active}
                                  onChange={(checked) =>
                                    setDrawerDraft((p) => {
                                      if (!p) return null;
                                      const next = checked
                                        ? Array.from(new Set([...p.allowedPolicyMenus, m.id]))
                                        : p.allowedPolicyMenus.filter((x) => x !== m.id);
                                      return { ...p, allowedPolicyMenus: next };
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Desktop: Original chips (unchanged) */}
                    <div className="hidden sm:block space-y-3.5">
                      {/* Unit Pengajuan */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-ink-muted">Unit pengajuan</div>
                        <div className="flex flex-wrap gap-1.5">
                          {UNIT_TYPES.map((unit) => {
  const active = drawerDraft.allowedUnits.includes(unit);
  return (
                              <button
  key={unit}
  type="button"
  onClick={() =>
  setDrawerDraft((p) => {
  if (!p) return null;
  const next = active
                                      ? p.allowedUnits.filter((x) => x !== unit)
                                      : [...p.allowedUnits, unit];
  return { ...p, allowedUnits: next };
                                  })
                                }
                                className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-info-bg border-info-border text-info-text'
                                    : 'bg-surface border-line text-ink-muted opacity-70'
                                }`}
                              >
                                {SHORT_UNIT_LABELS[unit] || unit}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Menu Navigasi */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-ink-muted">Menu</div>
                        <div className="flex flex-wrap gap-1.5">
                          {NAV_MENU_MODULES.map((m) => {
  const active = drawerDraft.allowedNavMenus.includes(m.id);
  return (
                              <button
  key={m.id}
  type="button"
  onClick={() =>
  setDrawerDraft((p) => {
  if (!p) return null;
  const next = active
                                      ? p.allowedNavMenus.filter((x) => x !== m.id)
                                      : [...p.allowedNavMenus, m.id];
  return { ...p, allowedNavMenus: next };
                                  })
                                }
                                className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-info-bg border-info-border text-info-text'
                                    : 'bg-surface border-line text-ink-muted opacity-70'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Kebijakan & Verifikasi */}
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-ink-muted">
  Kebijakan &amp; verifikasi
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {POLICY_MENU_MODULES.map((m) => {
  const active = drawerDraft.allowedPolicyMenus.includes(m.id);
  return (
                              <button
  key={m.id}
  type="button"
  onClick={() =>
  setDrawerDraft((p) => {
  if (!p) return null;
  const next = active
                                      ? p.allowedPolicyMenus.filter((x) => x !== m.id)
                                      : [...p.allowedPolicyMenus, m.id];
  return { ...p, allowedPolicyMenus: next };
                                  })
                                }
                                className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-info-bg border-info-border text-info-text'
                                    : 'bg-surface border-line text-ink-muted opacity-70'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    </>
                  )}
                </section>

                {/* Mobile Delete Account Action */}
                <div className="sm:hidden pt-3 border-t border-line">
                  <button
                    type="button"
                    disabled={editingOriginal.id === activeUser.id}
                    onClick={() => {
                      const idToDel = editingOriginal.id;
                      setEditingUserId(null);
                      setDrawerDraft(null);
                      onDeleteUser(idToDel);
                    }}
                    className="w-full min-h-[44px] px-4 rounded-[var(--radius-control)] border border-danger-border bg-surface text-sm font-semibold text-danger-text hover:bg-danger-bg disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus akun ini</span>
                  </button>
                  {editingOriginal.id === activeUser.id && (
                    <p className="text-xs text-ink-muted text-center mt-1.5">
                      Tidak dapat menghapus akun yang sedang aktif.
                    </p>
                  )}
                </div>
              </div>

              {/* Mobile Sticky Save Bar */}
              <StickySaveBar
                isDirty={isDrawerDirty}
                dirtyLabel="Ada perubahan akun belum disimpan"
                cleanLabel="Belum ada perubahan"
                saveLabel={willRequireRelease ? 'Ajukan ke Releaser' : 'Simpan perubahan'}
                cancelLabel="Batal"
                onCancel={requestCloseDrawer}
                onSave={handleSaveDrawer}
              />

              {/* Desktop Drawer Footer (unchanged) */}
              <div className="hidden sm:flex px-6 py-4 border-t border-line items-center justify-between gap-3 shrink-0 bg-surface">
                <button
  type="button"
  disabled={editingOriginal.id === activeUser.id}
  onClick={() => {
  const idToDel = editingOriginal.id;
  setEditingUserId(null);
  setDrawerDraft(null);
  onDeleteUser(idToDel);
                  }}
  className="text-xs font-semibold text-danger-text hover:underline disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
  Hapus akun
                </button>
                <div className="flex items-center gap-2">
                  <button
  type="button"
  onClick={requestCloseDrawer}
  className="h-10 px-4 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-hover cursor-pointer"
                  >
  Batal
                  </button>
                  <button
  type="button"
  disabled={!isDrawerDirty}
  onClick={handleSaveDrawer}
  className="h-10 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    {willRequireRelease ? 'Ajukan ke Releaser' : 'Simpan perubahan'}
                  </button>
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unsaved Drawer Discard Modal */}
      <InlineDiscardDialog
  open={showDiscardModal}
  title="Batalkan perubahan akun?"
  description="Perubahan pada profil atau hak akses karyawan ini belum disimpan."
  onCancel={() => setShowDiscardModal(false)}
  onConfirm={() => {
  setShowDiscardModal(false);
  setEditingUserId(null);
  setDrawerDraft(null);
        }}
      />

      {/* ================= ADD USER MODAL ================= */}
      <AnimatePresence>
        {showAddUserModal && (
          <motion.div
  role="dialog"
  aria-modal="true"
  aria-label="Tambah akun karyawan"
  initial={{ opacity: 0 }}
  animate={{ opacity: 1 }}
  exit={{ opacity: 0 }}
  onClick={(e) => {
  if (e.target === e.currentTarget) setShowAddUserModal(false);
            }}
  className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
  initial={{ opacity: 0, scale: 0.96, y: 8 }}
  animate={{ opacity: 1, scale: 1, y: 0 }}
  exit={{ opacity: 0, scale: 0.96, y: 6 }}
  transition={{ duration: 0.16 }}
  className="w-full max-w-lg max-h-[92dvh] sm:max-h-none bg-surface rounded-t-[var(--radius-modal)] sm:rounded-[var(--radius-card)] border border-line shadow-lg overflow-hidden flex flex-col"
            >
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-[var(--radius-control)] bg-danger-bg text-danger-text flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-ink truncate">Tambah akun karyawan baru</h3>
                    <p className="text-xs text-ink-muted">
  Akun langsung dapat login menggunakan email &amp; PIN setelah aktif.
                    </p>
                  </div>
                </div>
                <button
  type="button"
  onClick={() => setShowAddUserModal(false)}
  aria-label="Tutup modal tambah akun"
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1.5 text-ink-muted hover:text-ink cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5 sm:w-4 sm:h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitAddUser} className="p-4 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-6 space-y-4 text-xs overflow-y-auto flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Nama lengkap *</label>
                    <input
  type="text"
  required
  value={newName}
  onChange={(e) => setNewName(e.target.value)}
  placeholder="Contoh: Nadia Putri"
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none focus:border-info"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Email perusahaan *</label>
                    <input
  type="email"
  required
  value={newEmail}
  onChange={(e) => setNewEmail(e.target.value)}
  placeholder="nama@rajarasakuliner.co.id"
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-mono text-ink outline-none focus:border-info"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">PIN login awal *</label>
                    <input
  type="text"
  inputMode="numeric"
  required
  minLength={4}
  value={newPin}
  onChange={(e) => setNewPin(e.target.value)}
  placeholder="Minimal 4 karakter"
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-mono text-ink outline-none focus:border-info"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Jabatan</label>
                    <select
  value={newPosition}
  onChange={(e) => setNewPosition(e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none"
                    >
                      {positions.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Departemen</label>
                    <select
  value={newDept}
  onChange={(e) => {
  setNewDept(e.target.value);
  setNewSubDiv('');
                      }}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none"
                    >
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Sub-divisi</label>
                    <select
  value={newSubDiv}
  onChange={(e) => setNewSubDiv(e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none"
                    >
                      <option value="">Umum / Semua Cabang</option>
                      {(subDivisions[newDept] || []).map((sd) => (
                        <option key={sd} value={sd}>
                          {sd}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5 sm:mb-1">Atasan L1</label>
                    <select
  value={newSupId}
  onChange={(e) => setNewSupId(e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs text-ink outline-none"
                    >
                      <option value="">Otomatis per struktur divisi</option>
                      {supervisorCandidates.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.position})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {addError && <div className="text-xs font-semibold text-danger-text">{addError}</div>}

                <div className="flex justify-end gap-2 pt-3 border-t border-line">
                  <button
  type="button"
  onClick={() => setShowAddUserModal(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-[var(--radius-control)] border border-line text-sm sm:text-xs font-semibold text-ink cursor-pointer"
                  >
  Batal
                  </button>
                  <button
  type="submit"
  className="min-h-[44px] sm:min-h-0 sm:h-10 flex-1 sm:flex-initial px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm sm:text-xs font-bold cursor-pointer"
                  >
  Tambah akun
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= RELEASE HISTORY MODAL ================= */}
      <AnimatePresence>
        {showReleaseHistoryModal && (
          <motion.div
  role="dialog"
  aria-modal="true"
  aria-label="Riwayat release user"
  initial={{ opacity: 0 }}
  animate={{ opacity: 1 }}
  exit={{ opacity: 0 }}
  onClick={(e) => {
  if (e.target === e.currentTarget) setShowReleaseHistoryModal(false);
            }}
  className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <motion.div
  initial={{ opacity: 0, scale: 0.96, y: 8 }}
  animate={{ opacity: 1, scale: 1, y: 0 }}
  exit={{ opacity: 0, scale: 0.96, y: 6 }}
  className="w-full max-w-2xl bg-surface rounded-[var(--radius-card)] border border-line shadow-lg overflow-hidden flex flex-col max-h-[82vh]"
            >
              <div className="px-6 py-4 border-b border-line flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-ink">Riwayat release user</h3>
                  <p className="text-xs text-ink-muted">
  Catatan perubahan hak akses &amp; akun yang telah diproses Releaser.
                  </p>
                </div>
                <button
  type="button"
  onClick={() => setShowReleaseHistoryModal(false)}
  className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 space-y-2.5 text-xs">
                {historyQueue.length === 0 ? (
                  <div className="py-10 text-center text-ink-muted">Belum ada riwayat release.</div>
                ) : (
  historyQueue.map((h) => (
                    <div
  key={h.id}
  className="p-3.5 rounded-[var(--radius-control)] border border-line flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="font-bold text-ink">{h.summary}</div>
                        <div className="text-xs text-ink-muted">
  Maker: {h.makerName} ({h.createdAt}) · Releaser: {h.releaserName || '-'} ({h.reviewedAt || '-'})
                        </div>
                        {h.reviewNote && (
                          <div className="text-xs italic text-ink-muted">“{h.reviewNote}”</div>
                        )}
                      </div>
                      <span
  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
 h.status === 'Released'
 ? 'bg-success-bg text-success-text border border-success-border'
 : 'bg-danger-bg text-danger-text border border-danger-border'
 }`}
                      >
                        {h.status === 'Released' ? 'Dirilis' : 'Ditolak'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= DANGER ZONE RESET CONFIRM MODAL ================= */}
      <AnimatePresence>
        {showResetDangerModal && (
          <motion.div
  role="dialog"
  aria-modal="true"
  aria-label="Konfirmasi reset transaksi pengajuan"
  initial={{ opacity: 0 }}
  animate={{ opacity: 1 }}
  exit={{ opacity: 0 }}
  onClick={(e) => {
  if (e.target === e.currentTarget) setShowResetDangerModal(false);
            }}
  className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <motion.div
  initial={{ opacity: 0, scale: 0.95, y: 10 }}
  animate={{ opacity: 1, scale: 1, y: 0 }}
  exit={{ opacity: 0, scale: 0.96, y: 6 }}
  className="w-full max-w-md bg-surface rounded-[var(--radius-card)] border border-danger-border shadow-lg p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-[var(--radius-control)] bg-danger-bg text-danger-text flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-ink">
  Kosongkan semua data pengajuan?
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
  Seluruh <b>{expenses.length} dokumen</b> pengajuan, riwayat approval, lampiran nota, dan data LPJ akan dihapus permanen dari sistem lokal &amp; cloud.
                  </p>
                </div>
                <button
  type="button"
  onClick={() => setShowResetDangerModal(false)}
  aria-label="Tutup"
  className="p-1 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {onDownloadBackupExcel && (
                <div className="rounded-[var(--radius-control)] bg-surface-muted border border-line p-3 flex items-center justify-between gap-3">
                  <div className="text-xs text-ink-muted">
  Disarankan mengunduh arsip terlebih dahulu sebelum reset.
                  </div>
                  <button
  type="button"
  onClick={onDownloadBackupExcel}
  className="h-8 px-3 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Backup Excel</span>
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink">
  Ketik <span className="font-mono font-bold text-danger-text">RESET</span> untuk melanjutkan
                </label>
                <input
  type="text"
  value={resetConfirmText}
  onChange={(e) => setResetConfirmText(e.target.value)}
  placeholder="RESET"
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-danger-border bg-surface text-base sm:text-xs font-mono font-bold tracking-wider text-ink outline-none focus:border-danger"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
  type="button"
  onClick={() => setShowResetDangerModal(false)}
  className="min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-[var(--radius-control)] border border-line text-sm sm:text-xs font-semibold text-ink cursor-pointer"
                >
  Batal
                </button>
                <button
  type="button"
  disabled={resetConfirmText.trim() !== 'RESET'}
  onClick={() => {
  setShowResetDangerModal(false);
  setResetConfirmText('');
  if (onExecuteResetAllExpenses) {
  onExecuteResetAllExpenses();
                    } else {
  onClearAllExpenses();
                    }
                  }}
  className="min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-[var(--radius-control)] bg-danger hover:bg-brand-hover disabled:bg-surface-hover disabled:text-ink-muted disabled:opacity-60 text-white text-sm sm:text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
  Kosongkan Semua
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
