import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { Button } from './components/ui';
import {
  DEFAULT_APPROVAL_MATRIX,
  DEFAULT_BANKS,
  DEFAULT_DEPARTMENTS,
  DEFAULT_DIVISION_VISIBILITY,
  DEFAULT_FINANCE_SLA_SETTINGS,
  DEFAULT_PERDIN_POLICY,
  DEFAULT_POSITIONS,
  DEFAULT_REGIONALS,
  DEFAULT_SUPER_ADMIN_SETTINGS,
  DEFAULT_USERS,
  NAV_MENU_MODULES,
  POLICY_MENU_MODULES,
  STORAGE_KEY,
  THEME_STORAGE_KEY,
  UNIT_TYPES,
  type AppState,
  type ApprovalMatrixLayer,
  type BatchDisburseProofMap,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type DivisionVisibilitySettings,
  type Expense,
  type FinanceSlaSettings,
  type LpjStatus,
  type NavTabId,
  type PendingUserAccessChange,
  type PerdinGradePolicy,
  type SuperAdminRole,
  type UploadedFileEntry,
  type UploadedProofData,
  type UserAccessChangeAction,
  type UserAccount,
  type UserRole
} from './types/expense';
import {
  applyApprovalDecisionToExpenses,
  applyBatchApprovalToExpenses,
  applyBatchDisbursementToExpenses,
  applyFinanceHoldToExpenses,
  applyFullDisbursementToExpense,
  applyLpjRefundSubmission,
  applyLpjVerificationDecision,
  applyPartialDisbursementToExpense,
  applyProcurementLpjBatchVerification,
  applyProcurementLpjSubmission,
  applyProcurementRejectReturn,
  applyReleaseFinanceHold,
  applyRequesterHoldFollowUp,
  applyUserAccessChange,
  type PartialDisbursementOptions,
  buildAutoReimburseFromLpjDeficit,
  calculateExpenseTotals,
  calculateLpjSettlement,
  canUserApproveLayer,
  canUserDisburse,
  canUserReleaseAccessChange,
  canUserSubmitLpjForExpense,
  createSeedExpenses,
  detectDesktopNotificationEvents,
  buildDefaultDivisionRuleLayers,
  ensureFourLayerApprovalMatrix,
  ensureSuperAdminAccounts,
  ensureUserGranularPermissions,
  getDefaultMinAmountForRuleRole,
  normalizeDivisionApprovalRules,
  formatDateID,
  formatIDR,
  getDisbursedNetAmount,
  getEffectiveLpjStatus,
  getExportTargetExpenses,
  getFinanceSlaDayModeLabel,
  getLocalTodayDateStr,
  getLpjBaseAmount,
  getSuperAdminRole,
  getSuperAdminRoleLabel,
  isExpensePendingApprovalForUser,
  isExpenseVisibleToUser,
  isOriginalRequester,
  isProcurementGoodsUnit,
  isSameDivision,
  isStaffAccountingUser,
  isSuperAdmin,
  mustQueueUserAccessChange,
  normalizeFinanceSlaSettings,
  renameMasterEntityInState,
  requiresLpjSubmission
} from './utils/expenseLogic';
import {
  buildUserBatchDispatchInput,
  runUserAccessDispatchConfirm
} from './utils/userAccessFlow';
import { exportExpensesPackageZip, exportExpensesXlsxFile, openPrintExpenseVoucher } from './utils/mediaUtils';
import {
  getDesktopNotificationPermission,
  isRunningInIframe,
  registerNotificationServiceWorker,
  requestDesktopNotificationPermission,
  triggerDesktopPushNotification,
  type DesktopPushPermission
} from './utils/notificationUtils';
import {
  clearAllCloudExpenses,
  fetchAllCloudData,
  saveExpenseToCloud,
  saveSystemStateToCloud,
  subscribeToCloudState
} from './services/firebaseService';
import { DkriukLoaderOverlay } from './components/DkriukLogo';
import { LoginScreen } from './components/LoginScreen';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { WorkspaceTabs, type WorkspaceTabItem } from './components/WorkspaceTabs';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileMoreSheet } from './components/MobileMoreSheet';
import { DashboardAnalytics } from './components/DashboardAnalytics';
import { DashboardActionCenter } from './components/DashboardActionCenter';
import { DashboardRecentExpenses } from './components/DashboardRecentExpenses';
import {
  canUserAccessNavTab,
  canUserActAsApprover,
  computeDashboardActionGroups,
  getDashboardKpiScopeLabel,
  getDashboardScopeLabel,
  getPrimaryKpiKey,
  type DashboardActionGroup
} from './utils/dashboardLogic';
import { AnalyticsModuleView } from './components/AnalyticsModuleView';
import { ExpenseTable } from './components/ExpenseTable';
import { ApprovalQueueView } from './components/ApprovalQueueView';
import { DisbursementQueueView } from './components/DisbursementQueueView';
import { CreateExpenseModal } from './components/CreateExpenseModal';
import { DetailExpenseModal } from './components/DetailExpenseModal';
import { InteractiveConfirmModal, type InteractiveConfirmState } from './components/InteractiveConfirmModal';
import { ToastNotifications, type ToastItem } from './components/ToastNotifications';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileSecurityView } from './components/ProfileSecurityView';
import {
  LpjMonitorView,
  MatrixPolicyView,
  PerdinPolicyView,
  UsersManagementView,
  type UserBatchPatch
} from './components/AdminPoliciesViews';

const NAV_TAB_LABELS: Record<NavTabId, string> = {
  dashboard: 'Dashboard',
  analytics: 'Analitik, Grafik & Laporan',
  all: 'Daftar Pengajuan',
  approval: 'Antrian Approval',
  disbursement: 'Pencairan Dana',
  'lpj-monitor': 'Antrian LPJ',
  reports: 'Analitik, Grafik & Laporan',
  profile: 'Profil & PIN',
  users: 'Manajemen User',
  matrix: 'Limit Approval',
  'perdin-policy': 'Limit SOP Perdin'
};

const DEFAULT_DASHBOARD_TAB: WorkspaceTabItem = {
  id: 'nav:dashboard',
  kind: 'nav',
  navTab: 'dashboard',
  label: 'Dashboard',
  closable: false
};

function loadInitialAppState(): AppState {
  let parsed: Partial<AppState> | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const rawUsers =
    Array.isArray(parsed?.users) && parsed.users.length
      ? parsed.users.map((u) => ensureUserGranularPermissions({ ...u }))
      : DEFAULT_USERS.map((u) => ensureUserGranularPermissions({ ...u }));
  const { users, superAdminSettings } = ensureSuperAdminAccounts(rawUsers, parsed?.superAdminSettings);
  const activeUserId = parsed?.activeUserId && users.some((u) => u.id === parsed.activeUserId) ? parsed.activeUserId : users[0].id;
  const expenses = Array.isArray(parsed?.expenses) ? parsed.expenses : createSeedExpenses();

  return {
    expenses,
    users,
    departments: Array.isArray(parsed?.departments) && parsed.departments.length ? parsed.departments : [...DEFAULT_DEPARTMENTS],
    subDivisions:
      parsed?.subDivisions && typeof parsed.subDivisions === 'object' ? parsed.subDivisions : {},
    regionals: Array.isArray(parsed?.regionals) && parsed.regionals.length ? parsed.regionals : [...DEFAULT_REGIONALS],
    positions: Array.isArray(parsed?.positions) && parsed.positions.length ? parsed.positions : [...DEFAULT_POSITIONS],
    bankOptions: Array.isArray(parsed?.bankOptions) && parsed.bankOptions.length ? parsed.bankOptions : [...DEFAULT_BANKS],
    coaOptions: Array.isArray(parsed?.coaOptions) ? parsed.coaOptions : [],
    approvalMatrix: ensureFourLayerApprovalMatrix(parsed?.approvalMatrix || DEFAULT_APPROVAL_MATRIX),
    divisionApprovalRules: Array.isArray(parsed?.divisionApprovalRules)
      ? normalizeDivisionApprovalRules(
          parsed.divisionApprovalRules,
          ensureFourLayerApprovalMatrix(parsed?.approvalMatrix || DEFAULT_APPROVAL_MATRIX)
        )
      : [],
    divisionStructure: parsed?.divisionStructure && typeof parsed.divisionStructure === 'object' ? parsed.divisionStructure : {},
    subDivisionStructures:
      parsed?.subDivisionStructures && typeof parsed.subDivisionStructures === 'object'
        ? parsed.subDivisionStructures
        : {},
    divisionVisibility: parsed?.divisionVisibility
      ? { ...DEFAULT_DIVISION_VISIBILITY, ...parsed.divisionVisibility }
      : { ...DEFAULT_DIVISION_VISIBILITY },
    financeSlaSettings: normalizeFinanceSlaSettings(parsed?.financeSlaSettings || DEFAULT_FINANCE_SLA_SETTINGS),
    perdinPolicy: Array.isArray(parsed?.perdinPolicy) && parsed.perdinPolicy.length ? parsed.perdinPolicy : JSON.parse(JSON.stringify(DEFAULT_PERDIN_POLICY)),
    superAdminSettings,
    pendingUserAccessChanges: Array.isArray(parsed?.pendingUserAccessChanges) ? parsed.pendingUserAccessChanges : [],
    idleTimeoutMinutes: parsed?.idleTimeoutMinutes !== undefined ? Number(parsed.idleTimeoutMinutes) : 10,
    activeUserId,
    loggedInUserId: parsed?.loggedInUserId || '',
    activeUnit: 'ALL',
    activeTab: 'dashboard',
    searchQuery: '',
    filterDept: 'ALL',
    filterSubDivision: 'ALL',
    filterStatus: 'ALL',
    filterDateFrom: '',
    filterDateTo: '',
    filterTimeMode: 'ALL',
    filterTimeFrom: '',
    filterTimeTo: '',
    filterLpjMode: 'ALL',
    hideCancelled: true
  };
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => loadInitialAppState());
  const appStateRef = useRef<AppState>(appState);
  appStateRef.current = appState;
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
    } catch {
      return false;
    }
  });

  const [cloudStatus, setCloudStatus] = useState<{ status: 'connected' | 'warning' | 'local'; label: string }>({
    status: 'local',
    label: 'Menghubungkan...'
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [desktopSidebarHidden, setDesktopSidebarHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('raja_rasa_sidebar_hidden') === '1';
    } catch {
      return false;
    }
  });
  const toggleDesktopSidebar = () => {
    setDesktopSidebarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('raja_rasa_sidebar_hidden', next ? '1' : '0');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };
  const [openTabs, setOpenTabs] = useState<WorkspaceTabItem[]>([DEFAULT_DASHBOARD_TAB]);
  const [activeWorkspaceTabId, setActiveWorkspaceTabId] = useState<string>('nav:dashboard');
  const [createTabDraft, setCreateTabDraft] = useState<{ mode: 'create' | 'duplicate'; sourceExpense: Expense | null }>({
    mode: 'create',
    sourceExpense: null
  });
  const [desktopPushPermission, setDesktopPushPermission] = useState<DesktopPushPermission>(() =>
    getDesktopNotificationPermission()
  );
  const [desktopSoundEnabled, setDesktopSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('raja_rasa_push_sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [loader, setLoader] = useState<{ visible: boolean; title: string; subtitle: string }>({
    visible: false,
    title: '',
    subtitle: ''
  });
  const [loginExternalError, setLoginExternalError] = useState('');
  const [confirmModal, setConfirmModal] = useState<InteractiveConfirmState>({
    open: false,
    variant: 'danger',
    title: '',
    description: '',
    confirmLabel: 'Ya',
    onConfirm: () => {}
  });

  const confirmCancelRef = useRef<(() => void) | undefined>(undefined);

  const openConfirm = useCallback((opts: Omit<InteractiveConfirmState, 'open'>) => {
    confirmCancelRef.current = opts.onCancelAction;
    setConfirmModal({ ...opts, open: true });
  }, []);

  const confirmCloseOnly = useCallback(() => {
    confirmCancelRef.current = undefined;
    setConfirmModal((c) => ({ ...c, open: false, onCancelAction: undefined }));
  }, []);

  const closeConfirm = useCallback(() => {
    const cancelCb = confirmCancelRef.current;
    confirmCancelRef.current = undefined;
    setConfirmModal((c) => ({ ...c, open: false, onCancelAction: undefined }));
    if (cancelCb) cancelCb();
  }, []);

  const [idleWarningSec, setIdleWarningSec] = useState<number | null>(null);
  const idleWarnTimerRef = useRef<number | null>(null);
  const idleLogoutTimerRef = useRef<number | null>(null);
  const idleCountdownRef = useRef<number | null>(null);
  const isRemoteSyncRef = useRef(false);

  // Sync `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  const toastTimersRef = useRef<Map<number, number>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      toastTimersRef.current.forEach((timer) => clearTimeout(timer));
      toastTimersRef.current.clear();
      const id = Date.now() + Math.random();
      const durationMs = type === 'error' ? 6000 : type === 'warning' ? 4000 : 3500;
      setToasts([{ id, message, type, durationMs }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  const runWithTransition = useCallback((title: string, subtitle: string, delayMs: number, fn: () => void) => {
    setLoader({ visible: true, title, subtitle });
    window.setTimeout(() => {
      try {
        fn();
      } finally {
        setLoader((prev) => ({ ...prev, visible: false }));
      }
    }, delayMs);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (err) {
      console.warn('LocalStorage save skipped:', err);
    }
  }, [appState]);

  // Subscribe to Firebase Firestore
  useEffect(() => {
    const unsub = subscribeToCloudState({
      onStatusChange: (status, label) => setCloudStatus({ status, label }),
      onSystemUpdate: (data) => {
        isRemoteSyncRef.current = true;
        setAppState((prev) => {
          const incomingUsers =
            Array.isArray(data.users) && data.users.length
              ? data.users.map((u) => ensureUserGranularPermissions({ ...u }))
              : prev.users;
          const ensured = ensureSuperAdminAccounts(incomingUsers, data.superAdminSettings ?? prev.superAdminSettings);
          return {
            ...prev,
            users: ensured.users,
            superAdminSettings: ensured.superAdminSettings,
            pendingUserAccessChanges: Array.isArray(data.pendingUserAccessChanges)
              ? data.pendingUserAccessChanges
              : prev.pendingUserAccessChanges,
            departments: Array.isArray(data.departments) && data.departments.length ? data.departments : prev.departments,
            subDivisions:
              data.subDivisions && typeof data.subDivisions === 'object' ? data.subDivisions : prev.subDivisions,
            regionals: Array.isArray(data.regionals) && data.regionals.length ? data.regionals : prev.regionals,
            positions: Array.isArray(data.positions) && data.positions.length ? data.positions : prev.positions,
            bankOptions: Array.isArray(data.bankOptions) && data.bankOptions.length ? data.bankOptions : prev.bankOptions,
            coaOptions: Array.isArray(data.coaOptions) ? data.coaOptions : prev.coaOptions,
            approvalMatrix:
              Array.isArray(data.approvalMatrix) && data.approvalMatrix.length
                ? ensureFourLayerApprovalMatrix(data.approvalMatrix)
                : prev.approvalMatrix,
            divisionApprovalRules: Array.isArray(data.divisionApprovalRules)
              ? normalizeDivisionApprovalRules(
                  data.divisionApprovalRules,
                  Array.isArray(data.approvalMatrix) && data.approvalMatrix.length
                    ? ensureFourLayerApprovalMatrix(data.approvalMatrix)
                    : prev.approvalMatrix
                )
              : prev.divisionApprovalRules,
            divisionStructure:
              data.divisionStructure && typeof data.divisionStructure === 'object' ? data.divisionStructure : prev.divisionStructure,
            subDivisionStructures:
              data.subDivisionStructures && typeof data.subDivisionStructures === 'object'
                ? data.subDivisionStructures
                : prev.subDivisionStructures,
            divisionVisibility: data.divisionVisibility
              ? { ...DEFAULT_DIVISION_VISIBILITY, ...data.divisionVisibility }
              : prev.divisionVisibility,
            financeSlaSettings: data.financeSlaSettings
              ? normalizeFinanceSlaSettings(data.financeSlaSettings)
              : prev.financeSlaSettings,
            perdinPolicy: Array.isArray(data.perdinPolicy) && data.perdinPolicy.length ? data.perdinPolicy : prev.perdinPolicy,
            idleTimeoutMinutes:
              data.idleTimeoutMinutes !== undefined ? Number(data.idleTimeoutMinutes) : prev.idleTimeoutMinutes
          };
        });
        window.setTimeout(() => {
          isRemoteSyncRef.current = false;
        }, 50);
      },
      onExpensesUpdate: (cloudExpenses) => {
        isRemoteSyncRef.current = true;
        setAppState((prev) => {
          if (cloudExpenses.length === 0 && prev.expenses.every((e) => e.id.startsWith('EXP-SEED-'))) {
            return prev;
          }
          return { ...prev, expenses: cloudExpenses };
        });
        window.setTimeout(() => {
          isRemoteSyncRef.current = false;
        }, 50);
      }
    });
    return unsub;
  }, []);

  const persistSystemState = useCallback((nextState: AppState) => {
    if (isRemoteSyncRef.current) return;
    void saveSystemStateToCloud({
      users: nextState.users,
      departments: nextState.departments,
      subDivisions: nextState.subDivisions,
      regionals: nextState.regionals,
      positions: nextState.positions,
      bankOptions: nextState.bankOptions,
      coaOptions: nextState.coaOptions,
      approvalMatrix: nextState.approvalMatrix,
      divisionApprovalRules: nextState.divisionApprovalRules,
      divisionStructure: nextState.divisionStructure,
      subDivisionStructures: nextState.subDivisionStructures,
      divisionVisibility: nextState.divisionVisibility,
      financeSlaSettings: nextState.financeSlaSettings,
      perdinPolicy: nextState.perdinPolicy,
      superAdminSettings: nextState.superAdminSettings,
      pendingUserAccessChanges: nextState.pendingUserAccessChanges,
      idleTimeoutMinutes: nextState.idleTimeoutMinutes
    });
  }, []);

  const isAuthed = Boolean(appState.loggedInUserId && appState.users.some((u) => u.id === appState.loggedInUserId));
  const activeUser = useMemo(
    () => appState.users.find((u) => u.id === (appState.loggedInUserId || appState.activeUserId)) || appState.users[0],
    [appState.users, appState.loggedInUserId, appState.activeUserId]
  );

  // Idle auto-logout timers
  const stopIdleTimers = useCallback(() => {
    if (idleWarnTimerRef.current) clearTimeout(idleWarnTimerRef.current);
    if (idleLogoutTimerRef.current) clearTimeout(idleLogoutTimerRef.current);
    if (idleCountdownRef.current) clearInterval(idleCountdownRef.current);
    idleWarnTimerRef.current = null;
    idleLogoutTimerRef.current = null;
    idleCountdownRef.current = null;
    setIdleWarningSec(null);
  }, []);

  const performLogout = useCallback(
    (reason = '') => {
      runWithTransition('Mengakhiri Sesi Kerja...', 'Mengunci portal E-FORM PT Raja Rasa Kuliner', 450, () => {
        stopIdleTimers();
        setSelectedBatchIds(new Set());
        setOpenTabs([DEFAULT_DASHBOARD_TAB]);
        setActiveWorkspaceTabId('nav:dashboard');
        setMobileSidebarOpen(false);
        setAppState((prev) => ({ ...prev, loggedInUserId: '', activeTab: 'dashboard' }));
        if (reason) {
          setLoginExternalError(reason);
          showToast(reason, 'warning');
        } else {
          setLoginExternalError('');
          showToast('Anda telah keluar dari sistem.', 'info');
        }
      });
    },
    [runWithTransition, stopIdleTimers, showToast]
  );

  const requestLogoutConfirm = useCallback(() => {
    openConfirm({
      variant: 'warning',
      title: 'Keluar dari Portal E-FORM?',
      description: 'Pastikan seluruh pengajuan atau catatan perubahan sudah tersimpan sebelum mengakhiri sesi.',
      confirmLabel: 'Ya, Keluar Sekarang',
      cancelLabel: 'Tetap Masuk',
      summaryItems: [
        { label: 'Akun Aktif', value: activeUser.name },
        { label: 'Jabatan', value: activeUser.position }
      ],
      onConfirm: () => {
        confirmCloseOnly();
        performLogout();
      }
    });
  }, [openConfirm, confirmCloseOnly, performLogout, activeUser.name, activeUser.position]);

  const resetIdleTimers = useCallback(() => {
    stopIdleTimers();
    if (!isAuthed) return;
    const mins = Number(appState.idleTimeoutMinutes ?? 10);
    if (!mins || mins <= 0) return;

    const totalMs = mins * 60 * 1000;
    const warnLeadMs = Math.min(30000, Math.floor(totalMs / 2));

    idleWarnTimerRef.current = window.setTimeout(() => {
      let rem = Math.round(warnLeadMs / 1000);
      setIdleWarningSec(rem);
      idleCountdownRef.current = window.setInterval(() => {
        rem -= 1;
        setIdleWarningSec(Math.max(0, rem));
        if (rem <= 0 && idleCountdownRef.current) {
          clearInterval(idleCountdownRef.current);
        }
      }, 1000);
    }, Math.max(1000, totalMs - warnLeadMs));

    idleLogoutTimerRef.current = window.setTimeout(() => {
      performLogout(`Sesi Anda keluar otomatis karena tidak aktif selama ${mins} menit.`);
    }, totalMs);
  }, [isAuthed, appState.idleTimeoutMinutes, stopIdleTimers, performLogout]);

  useEffect(() => {
    if (!isAuthed) {
      stopIdleTimers();
      return;
    }
    resetIdleTimers();
    const onActivity = () => {
      if (idleWarningSec === null) resetIdleTimers();
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      stopIdleTimers();
    };
  }, [isAuthed, idleWarningSec, resetIdleTimers, stopIdleTimers]);

  // Allowed units & scoped expenses
  const allowedUnits = useMemo(() => {
    if (isSuperAdmin(activeUser) || !activeUser?.allowedUnits?.length) return [...UNIT_TYPES];
    return activeUser.allowedUnits.filter((u) => (UNIT_TYPES as readonly string[]).includes(u));
  }, [activeUser]);

  const unitExpenses = useMemo(() => {
    return appState.expenses.filter((exp) => {
      if (!allowedUnits.includes(exp.type)) return false;
      if (appState.activeUnit !== 'ALL' && exp.type !== appState.activeUnit) return false;
      return isExpenseVisibleToUser(exp, activeUser, appState.users, appState.divisionVisibility);
    });
  }, [appState.expenses, appState.activeUnit, appState.users, appState.divisionVisibility, allowedUnits, activeUser]);

  const filteredExpenses = useMemo(() => {
    const q = appState.searchQuery.trim().toLowerCase();
    return unitExpenses.filter((exp) => {
      if (appState.hideCancelled && exp.status === 'Dibatalkan') return false;
      if (appState.filterDept !== 'ALL' && exp.division !== appState.filterDept) return false;
      if (appState.filterSubDivision !== 'ALL' && (exp.subDivision || '') !== appState.filterSubDivision) return false;
      if (appState.filterStatus !== 'ALL' && exp.status !== appState.filterStatus) return false;
      if (appState.filterDateFrom && (exp.date || '') < appState.filterDateFrom) return false;
      if (appState.filterDateTo && (exp.date || '') > appState.filterDateTo) return false;
      const tStr = (exp.time || '09:00').slice(0, 5);
      if (appState.filterTimeMode === 'BEFORE_14' && tStr > '14:00') return false;
      if (appState.filterTimeMode === 'AFTER_14' && tStr <= '14:00') return false;
      if (appState.filterTimeFrom && tStr < appState.filterTimeFrom) return false;
      if (appState.filterTimeTo && tStr > appState.filterTimeTo) return false;
      if (q) {
        const hay = `${exp.formNumber || ''} ${exp.title || ''} ${exp.requester || ''} ${exp.division || ''} ${exp.subDivision || ''} ${exp.type || ''} ${exp.regional || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unitExpenses, appState]);

  const pendingUserAccessCount = useMemo(
    () => (appState.pendingUserAccessChanges || []).filter((c) => c.status === 'Pending').length,
    [appState.pendingUserAccessChanges]
  );

  const counts = useMemo(() => {
    const nonCancelled = unitExpenses.filter((e) => e.status !== 'Dibatalkan');
    const pendingForMe = nonCancelled.filter((e) => isExpensePendingApprovalForUser(e, activeUser, appState.users)).length;
    const approvalQueue = canUserDisburse(activeUser)
      ? nonCancelled.filter((e) => e.status === 'Menunggu Approval').length
      : pendingForMe;
    return {
      all: nonCancelled.length,
      pending: pendingForMe,
      approvalQueue,
      ready: nonCancelled.filter(
        (e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial' || e.status === 'Hold Finance'
      ).length,
      lpjPending: nonCancelled.filter(
        (e) =>
          requiresLpjSubmission(e) &&
          (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') &&
          getEffectiveLpjStatus(e) !== 'Disetujui Accounting'
      ).length,
      userAccessPending: pendingUserAccessCount
    };
  }, [unitExpenses, activeUser, appState.users, pendingUserAccessCount]);

  const dashboardScopeLabel = useMemo(
    () => getDashboardScopeLabel(appState.activeUnit),
    [appState.activeUnit]
  );

  const dashboardKpiScopeLabel = useMemo(
    () => getDashboardKpiScopeLabel(appState.activeUnit, activeUser, appState.divisionVisibility),
    [appState.activeUnit, activeUser, appState.divisionVisibility]
  );

  const showPendingForMeKpi = useMemo(
    () => canUserActAsApprover(activeUser),
    [activeUser]
  );

  const primaryKpiKey = useMemo(
    () => getPrimaryKpiKey(activeUser, counts.pending),
    [activeUser, counts.pending]
  );

  const dashboardActionGroups = useMemo(
    () => computeDashboardActionGroups(unitExpenses, activeUser, appState.users),
    [unitExpenses, activeUser, appState.users]
  );

  const effectiveTab: NavTabId = useMemo(() => {
    const normalizedTab: NavTabId = appState.activeTab === 'reports' ? 'analytics' : appState.activeTab;
    const allowedNav = activeUser.allowedNavMenus || [];
    if (normalizedTab === 'disbursement') {
      return allowedNav.includes('disbursement')
        ? 'disbursement'
        : ((allowedNav[0] as NavTabId) || 'dashboard');
    }
    if (isSuperAdmin(activeUser)) return normalizedTab;
    const allowedPolicy = (activeUser.allowedPolicyMenus || []).filter((id) => id !== 'can_verify_lpj');
    const allAllowed = [...allowedNav, ...allowedPolicy];
    if (normalizedTab === 'profile' || allAllowed.includes(normalizedTab)) return normalizedTab;
    return (allowedNav[0] as NavTabId) || 'dashboard';
  }, [activeUser, appState.activeTab]);

  useEffect(() => {
    setSelectedBatchIds(new Set());
  }, [effectiveTab]);

  // Handlers
  const handleLogin = (email: string, pin: string): string | null => {
    const em = email.trim().toLowerCase();
    const pn = pin.trim();
    const matched = appState.users.find(
      (u) => (u.email || '').trim().toLowerCase() === em && String(u.pin || '123456').trim() === pn
    );
    if (!matched) {
      return 'Email perusahaan atau PIN / Password salah. Silakan periksa kembali atau hubungi SPV Finance.';
    }
    setLoginExternalError('');
    runWithTransition(`Selamat Datang, ${matched.name}`, 'Menyiapkan workspace & hak akses divisi...', 600, () => {
      setOpenTabs([DEFAULT_DASHBOARD_TAB]);
      setActiveWorkspaceTabId('nav:dashboard');
      setAppState((prev) => ({
        ...prev,
        loggedInUserId: matched.id,
        activeUserId: matched.id,
        activeUnit: 'ALL',
        activeTab: 'dashboard'
      }));
    });
    return null;
  };

  const openNavWorkspaceTab = useCallback((tab: NavTabId, extraState?: Partial<AppState>) => {
    const normalizedTab: NavTabId = tab === 'reports' ? 'analytics' : tab;
    const tabId = `nav:${normalizedTab}`;
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === tabId)) return prev;
      return [
        ...prev,
        {
          id: tabId,
          kind: 'nav',
          navTab: normalizedTab,
          label: NAV_TAB_LABELS[normalizedTab] || normalizedTab,
          closable: normalizedTab !== 'dashboard'
        }
      ];
    });
    setActiveWorkspaceTabId(tabId);
    setAppState((prev) => ({ ...prev, ...extraState, activeTab: normalizedTab }));
  }, []);

  const openCreateWorkspaceTab = useCallback(() => {
    setCreateTabDraft({ mode: 'create', sourceExpense: null });
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === 'create:new')) {
        return prev.map((t) => (t.id === 'create:new' ? { ...t, label: 'Buat Pengajuan' } : t));
      }
      return [
        ...prev,
        {
          id: 'create:new',
          kind: 'create',
          label: 'Buat Pengajuan',
          closable: true
        }
      ];
    });
    setActiveWorkspaceTabId('create:new');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openDuplicateWorkspaceTab = useCallback((exp: Expense) => {
    setCreateTabDraft({ mode: 'duplicate', sourceExpense: exp });
    const label = `Duplikat: ${exp.formNumber}`;
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === 'create:new')) {
        return prev.map((t) => (t.id === 'create:new' ? { ...t, label } : t));
      }
      return [
        ...prev,
        {
          id: 'create:new',
          kind: 'create',
          label,
          closable: true
        }
      ];
    });
    setActiveWorkspaceTabId('create:new');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openEditWorkspaceTab = useCallback((exp: Expense) => {
    const tabId = `edit:${exp.id}`;
    const label = `Edit: ${exp.formNumber}`;
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === tabId)) {
        return prev.map((t) => (t.id === tabId ? { ...t, label } : t));
      }
      return [
        ...prev,
        {
          id: tabId,
          kind: 'edit',
          expenseId: exp.id,
          label,
          closable: true
        }
      ];
    });
    setActiveWorkspaceTabId(tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectWorkspaceTab = useCallback(
    (tabId: string) => {
      const target = openTabs.find((t) => t.id === tabId);
      if (!target) return;
      setActiveWorkspaceTabId(tabId);
      if (target.kind === 'nav' && target.navTab) {
        setAppState((prev) => ({ ...prev, activeTab: target.navTab! }));
      }
    },
    [openTabs]
  );

  const handleCloseWorkspaceTab = useCallback(
    (tabId: string) => {
      setOpenTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1 || !prev[idx].closable) return prev;
        const next = prev.filter((t) => t.id !== tabId);
        if (activeWorkspaceTabId === tabId) {
          const fallback = next[Math.max(0, idx - 1)] || next[0] || DEFAULT_DASHBOARD_TAB;
          setActiveWorkspaceTabId(fallback.id);
          if (fallback.kind === 'nav' && fallback.navTab) {
            setAppState((p) => ({ ...p, activeTab: fallback.navTab! }));
          }
        }
        return next;
      });
    },
    [activeWorkspaceTabId]
  );

  const handleCloseAllClosableTabs = useCallback(() => {
    setOpenTabs([DEFAULT_DASHBOARD_TAB]);
    setActiveWorkspaceTabId('nav:dashboard');
    setAppState((prev) => ({ ...prev, activeTab: 'dashboard' }));
  }, []);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const { system, expenses, offline } = await fetchAllCloudData();
      if (offline) {
        setCloudStatus({ status: 'warning', label: 'Mode Lokal (Offline)' });
        showToast('Koneksi Cloud belum tersedia. Menggunakan data cache lokal.', 'info');
        return;
      }
      setCloudStatus({ status: 'connected', label: 'Firebase Cloud Aktif' });
      setAppState((prev) => {
        const incomingUsers = system?.users?.length
          ? system.users.map((u) => ensureUserGranularPermissions({ ...u }))
          : prev.users;
        const ensured = ensureSuperAdminAccounts(incomingUsers, system?.superAdminSettings ?? prev.superAdminSettings);
        return {
          ...prev,
          users: ensured.users,
          superAdminSettings: ensured.superAdminSettings,
          pendingUserAccessChanges: Array.isArray(system?.pendingUserAccessChanges)
            ? system.pendingUserAccessChanges
            : prev.pendingUserAccessChanges,
          departments: system?.departments?.length ? system.departments : prev.departments,
          subDivisions: system?.subDivisions || prev.subDivisions,
          regionals: system?.regionals?.length ? system.regionals : prev.regionals,
          positions: system?.positions?.length ? system.positions : prev.positions,
          bankOptions: system?.bankOptions?.length ? system.bankOptions : prev.bankOptions,
          coaOptions: Array.isArray(system?.coaOptions) ? system.coaOptions : prev.coaOptions,
          approvalMatrix: system?.approvalMatrix?.length ? ensureFourLayerApprovalMatrix(system.approvalMatrix) : prev.approvalMatrix,
          divisionApprovalRules: Array.isArray(system?.divisionApprovalRules)
            ? normalizeDivisionApprovalRules(
                system.divisionApprovalRules,
                system?.approvalMatrix?.length ? ensureFourLayerApprovalMatrix(system.approvalMatrix) : prev.approvalMatrix
              )
            : prev.divisionApprovalRules,
          divisionStructure: system?.divisionStructure || prev.divisionStructure,
          subDivisionStructures: system?.subDivisionStructures || prev.subDivisionStructures,
          divisionVisibility: system?.divisionVisibility
            ? { ...DEFAULT_DIVISION_VISIBILITY, ...system.divisionVisibility }
            : prev.divisionVisibility,
          financeSlaSettings: system?.financeSlaSettings
            ? normalizeFinanceSlaSettings(system.financeSlaSettings)
            : prev.financeSlaSettings,
          perdinPolicy: system?.perdinPolicy?.length ? system.perdinPolicy : prev.perdinPolicy,
          expenses: expenses || prev.expenses
        };
      });
      showToast('Data berhasil disegarkan.', 'success');
    } catch {
      showToast('Menggunakan data cache lokal.', 'info');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSubmitExpense = (newExpense: Expense) => {
    const preparedExpense: Expense =
      newExpense.status === 'Siap Dicairkan' && !newExpense.fullApprovedDate
        ? {
            ...newExpense,
            fullApprovedDate: newExpense.date || getLocalTodayDateStr(),
            fullApprovedTime: (newExpense.time || '09:00').slice(0, 5)
          }
        : newExpense;
    runWithTransition('Mengirim Pengajuan Baru...', `Menerbitkan No. Form ${preparedExpense.formNumber}`, 550, () => {
      setAppState((prev) => {
        const next = { ...prev, expenses: [preparedExpense, ...prev.expenses] };
        persistSystemState(next);
        return next;
      });
      void saveExpenseToCloud(preparedExpense);
      setCreateTabDraft({ mode: 'create', sourceExpense: null });
      handleCloseWorkspaceTab('create:new');
      showToast(`Pengajuan ${preparedExpense.formNumber} berhasil dikirim!`, 'success');
    });
  };

  const handleUpdateEditedExpense = (updatedExpense: Expense) => {
    runWithTransition('Menyimpan Perubahan Pengajuan...', `Memperbarui ${updatedExpense.formNumber} & reset approval`, 550, () => {
      setAppState((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === updatedExpense.id ? updatedExpense : e))
      }));
      void saveExpenseToCloud(updatedExpense);
      const editTabId = `edit:${updatedExpense.id}`;
      const detailTabId = `detail:${updatedExpense.id}`;
      setOpenTabs((prev) => {
        const withoutEdit = prev.filter((t) => t.id !== editTabId);
        if (withoutEdit.some((t) => t.id === detailTabId)) {
          return withoutEdit.map((t) => (t.id === detailTabId ? { ...t, label: `Detail: ${updatedExpense.formNumber}` } : t));
        }
        return [
          ...withoutEdit,
          {
            id: detailTabId,
            kind: 'detail',
            expenseId: updatedExpense.id,
            label: `Detail: ${updatedExpense.formNumber}`,
            closable: true
          }
        ];
      });
      setActiveWorkspaceTabId(detailTabId);
      showToast(
        `Perubahan ${updatedExpense.formNumber} disimpan. Status & seluruh approval di-reset ke Menunggu Approval.`,
        'warning'
      );
    });
  };

  const handleProcessApproval = (expId: string, decision: 'Approved' | 'Rejected', note: string) => {
    const exp = appStateRef.current.expenses.find((e) => e.id === expId);
    if (!exp || exp.status !== 'Menunggu Approval') return;
    const pendingLayer = (exp.approvalChain || []).find((l) => l.status === 'Pending');
    if (!pendingLayer || !canUserApproveLayer(activeUser, exp, pendingLayer.role, pendingLayer, appStateRef.current.users)) {
      showToast('Anda tidak memiliki wewenang untuk layer approval ini.', 'error');
      return;
    }
    const todayIso = getLocalTodayDateStr();
    const nowTime = new Date().toTimeString().slice(0, 5);

    runWithTransition(
      decision === 'Approved' ? 'Menyimpan Approval...' : 'Memproses Penolakan...',
      `${exp.formNumber} · Otorisasi Layer ${pendingLayer.layer}`,
      500,
      () => {
        const current = appStateRef.current;
        const result = applyApprovalDecisionToExpenses({
          expenses: current.expenses,
          expenseId: expId,
          decision,
          note,
          actor: activeUser,
          allUsers: current.users,
          nowDateIso: todayIso,
          nowTimeStr: nowTime
        });
        if (!result.ok || !result.updatedExpense) {
          showToast(result.error || 'Gagal memproses approval.', 'error');
          return;
        }
        const nextState = { ...current, expenses: result.nextExpenses };
        appStateRef.current = nextState;
        setAppState(nextState);
        void saveExpenseToCloud(result.updatedExpense);
        handleCloseWorkspaceTab(`detail:${expId}`);
        showToast(
          decision === 'Approved' ? `Dokumen ${exp.formNumber} berhasil disetujui!` : `Dokumen ${exp.formNumber} ditolak.`,
          decision === 'Approved' ? 'success' : 'warning'
        );
      }
    );
  };

  const executeBatchApprove = useCallback(
    (note: string) => {
      const idsSnapshot = new Set(selectedBatchIds);
      if (!idsSnapshot.size) return;
      const todayIso = getLocalTodayDateStr();
      const nowTime = new Date().toTimeString().slice(0, 5);
      runWithTransition(`Menyetujui ${idsSnapshot.size} Pengajuan...`, `Otorisasi Batch oleh ${activeUser.name}`, 550, () => {
        const current = appStateRef.current;
        const res = applyBatchApprovalToExpenses({
          expenses: current.expenses,
          selectedIds: idsSnapshot,
          note,
          actor: activeUser,
          allUsers: current.users,
          nowDateIso: todayIso,
          nowTimeStr: nowTime
        });
        if (res.processedCount === 0) {
          showToast('Tidak ada dokumen pada layer Anda yang memenuhi syarat untuk disetujui.', 'warning');
          return;
        }
        const nextState = { ...current, expenses: res.nextExpenses };
        appStateRef.current = nextState;
        setAppState(nextState);
        res.updatedDocs.forEach((d) => void saveExpenseToCloud(d));
        setSelectedBatchIds(new Set());
        showToast(`${res.processedCount} dokumen pengajuan berhasil disetujui sekaligus!`, 'success');
      });
    },
    [selectedBatchIds, activeUser, runWithTransition, showToast]
  );

  const handleBatchApprove = (note: string) => {
    const selectedDocs = appStateRef.current.expenses.filter((e) => selectedBatchIds.has(e.id));
    if (!selectedDocs.length) return;
    const totalBatchNet = selectedDocs.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);
    openConfirm({
      variant: 'success',
      title: `Setujui ${selectedDocs.length} Pengajuan Sekaligus?`,
      description: 'Otorisasi batch akan menandatangani layer approval aktif untuk seluruh dokumen yang dicentang.',
      confirmLabel: `Setujui ${selectedDocs.length} Dokumen`,
      summaryItems: [
        { label: 'Jumlah Dokumen', value: `${selectedDocs.length} Form` },
        { label: 'Total Nilai Bersih', value: formatIDR(totalBatchNet), highlight: true },
        { label: 'Otorisator', value: `${activeUser.name} (${activeUser.position})` }
      ],
      noteLabel: 'Catatan Batch Approval (Opsional)',
      notePlaceholder: 'Tambahkan catatan persetujuan batch...',
      defaultNote: note,
      onConfirm: (finalNote) => {
        confirmCloseOnly();
        executeBatchApprove(finalNote);
      }
    });
  };

  const handleFullDisbursement = (
    expId: string,
    date: string,
    ref: string,
    proof?: { fileName: string; dataUrl: string; pages: string[] },
    realizedItemAmounts?: Record<number, number>
  ) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk mencairkan dana.', 'error');
      return;
    }
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId) return e;
      updated = applyFullDisbursementToExpense({
        expense: e,
        date,
        ref,
        proof,
        realizedItemAmounts
      });
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    handleCloseWorkspaceTab(`detail:${expId}`);
    showToast('Dana berhasil dicairkan!', 'success');
  };

  const handlePartialDisbursement = (
    expId: string,
    picks: { idx: number; realized: number }[],
    vendorAcc: string,
    ref: string,
    proof?: { fileName: string; dataUrl: string; pages: string[] },
    options?: PartialDisbursementOptions
  ) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk mencairkan dana.', 'error');
      return;
    }
    const today = getLocalTodayDateStr();
    const current = appStateRef.current;
    const targetExpense = current.expenses.find((e) => e.id === expId);
    if (!targetExpense) {
      showToast('Dokumen tidak ditemukan atau sudah dihapus.', 'error');
      return;
    }

    const result = applyPartialDisbursementToExpense({
      expense: targetExpense,
      picks,
      vendorAcc,
      ref,
      today,
      proof,
      options
    });

    if (!result.ok) {
      if (result.reason === 'stale_status') {
        showToast(
          'Status dokumen sudah berubah (mungkin sudah dicairkan petugas lain). Pencairan tidak dicatat ulang.',
          'error'
        );
      } else {
        showToast('Tidak ada item tersisa yang dapat dicairkan.', 'error');
      }
      return;
    }

    const updated = result.expense;
    const batchAmount = result.batchAmount;
    const nextExpenses = current.expenses.map((e) => (e.id === expId ? updated : e));
    const nextState = { ...current, expenses: nextExpenses };
    appStateRef.current = nextState;
    setAppState(nextState);
    void saveExpenseToCloud(updated);
    handleCloseWorkspaceTab(`detail:${expId}`);
    showToast(
      options?.useSimpleTotalNet
        ? `Pencairan ${formatIDR(batchAmount)} berhasil dicatat!`
        : `Pencairan parsial ${formatIDR(batchAmount)} berhasil dicatat!`,
      'success'
    );
  };

  const executeBatchDisburse = useCallback(
    (date: string, proof?: UploadedProofData, proofsById?: BatchDisburseProofMap) => {
      if (!canUserDisburse(activeUser)) {
        showToast('Anda tidak memiliki hak untuk mencairkan dana.', 'error');
        return;
      }
      const idsSnapshot = new Set(selectedBatchIds);
      if (!idsSnapshot.size) return;
      runWithTransition(
        `Mencairkan ${idsSnapshot.size} Pengajuan...`,
        `Batch Pencairan Finance oleh ${activeUser.name}`,
        550,
        () => {
          const current = appStateRef.current;
          const res = applyBatchDisbursementToExpenses({
            expenses: current.expenses,
            selectedIds: idsSnapshot,
            date,
            proof,
            proofsById
          });
          const nextState = { ...current, expenses: res.nextExpenses };
          appStateRef.current = nextState;
          setAppState(nextState);
          res.updatedDocs.forEach((d) => void saveExpenseToCloud(d));
          setSelectedBatchIds(new Set());
          showToast(`${res.updatedDocs.length} dokumen berhasil dicairkan sekaligus!`, 'success');
        }
      );
    },
    [selectedBatchIds, activeUser, runWithTransition, showToast]
  );

  const handleBatchDisburse = (
    date: string,
    proof?: UploadedProofData,
    proofsById?: BatchDisburseProofMap
  ) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk mencairkan dana.', 'error');
      return;
    }
    const selectedDocs = appStateRef.current.expenses.filter((e) => selectedBatchIds.has(e.id));
    if (!selectedDocs.length) return;
    const totalBatchNet = selectedDocs.reduce((s, e) => s + calculateExpenseTotals(e).net, 0);
    const individualProofCount = selectedDocs.filter((d) => Boolean(proofsById?.[d.id])).length;
    const proofSummary =
      individualProofCount > 0
        ? `${individualProofCount} dari ${selectedDocs.length} pengajuan (bukti TF per item)`
        : proof
          ? proof.fileName
          : 'Tanpa lampiran baru';
    openConfirm({
      variant: 'success',
      title: `Cairkan ${selectedDocs.length} Pengajuan Sekaligus?`,
      description:
        'Seluruh pengajuan terpilih akan ditandai Sudah Dicairkan dan masing-masing bukti transfer akan dilampirkan ke pengajuan terkait.',
      confirmLabel: `Cairkan ${selectedDocs.length} Dokumen`,
      summaryItems: [
        { label: 'Jumlah Dokumen', value: `${selectedDocs.length} Form` },
        { label: 'Tanggal Pencairan', value: formatDateID(date) },
        { label: 'Bukti Transfer', value: proofSummary },
        { label: 'Total Pencairan', value: formatIDR(totalBatchNet), highlight: true }
      ],
      onConfirm: () => {
        confirmCloseOnly();
        executeBatchDisburse(date, proof, proofsById);
      }
    });
  };

  const handleHoldFinance = (expId: string, reason: string) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk melakukan Hold Finance.', 'error');
      return;
    }
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    const res = applyFinanceHoldToExpenses({
      expenses: current.expenses,
      targetIds: new Set([expId]),
      reason,
      actorName: `${activeUser.name} (${activeUser.position})`,
      timestamp: nowStr
    });
    const nextState = { ...current, expenses: res.nextExpenses };
    appStateRef.current = nextState;
    setAppState(nextState);
    res.updatedDocs.forEach((d) => void saveExpenseToCloud(d));
    showToast('Pengajuan ditahan (Hold Finance) dan pemohon diberi tahu.', 'warning');
  };

  const handleBatchHoldFinance = (reason: string) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk melakukan Hold Finance.', 'error');
      return;
    }
    if (!selectedBatchIds.size) return;
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    const res = applyFinanceHoldToExpenses({
      expenses: current.expenses,
      targetIds: new Set(selectedBatchIds),
      reason,
      actorName: `${activeUser.name} (${activeUser.position})`,
      timestamp: nowStr
    });
    const nextState = { ...current, expenses: res.nextExpenses };
    appStateRef.current = nextState;
    setAppState(nextState);
    res.updatedDocs.forEach((d) => void saveExpenseToCloud(d));
    setSelectedBatchIds(new Set());
    showToast(`${res.updatedDocs.length} pengajuan berhasil di-Hold oleh Finance.`, 'warning');
  };

  const handleReleaseHoldFinance = (expId: string) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk melepas Hold Finance.', 'error');
      return;
    }
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || e.status !== 'Hold Finance') return e;
      updated = applyReleaseFinanceHold(e, nowStr);
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    showToast('Hold dilepas. Pengajuan kembali siap dicairkan!', 'success');
  };

  const handleHoldFollowUp = (
    expId: string,
    note: string,
    fileData?: { fileName: string; dataUrl: string; pages: string[] }
  ) => {
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || e.status !== 'Hold Finance') return e;
      updated = applyRequesterHoldFollowUp({
        expense: e,
        note,
        fileData,
        resolvedAt: nowStr
      });
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    showToast('Kelengkapan dokumen dikirim ke Finance. Pengajuan siap diproses kembali!', 'success');
  };

  const handleSubmitLpj = (
    expId: string,
    note: string,
    fileData?: { fileName: string; dataUrl: string; pages: string[]; files?: UploadedFileEntry[] },
    realizedAmount?: number,
    refundData?: {
      refundAmount: number;
      proofFile?: { fileName: string; dataUrl: string; pages: string[] };
      refundRef?: string;
    },
    procurementBatch?: {
      mode: 'Parsial' | 'Bundle';
      batchLabel: string;
      itemIndices: number[];
    }
  ) => {
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    const targetExpense = current.expenses.find((e) => e.id === expId);
    if (!targetExpense) return;
    if (!requiresLpjSubmission(targetExpense)) {
      showToast('Unit ini tidak memerlukan pelaporan LPJ.', 'error');
      return;
    }
    let updated: Expense | null = null;
    let toastMsg = 'LPJ berhasil dikirim ke Staff Accounting!';
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || !canUserSubmitLpjForExpense(activeUser, e)) return e;
      const incomingFiles: UploadedFileEntry[] =
        fileData?.files && fileData.files.length > 0
          ? fileData.files
          : fileData?.fileName
            ? [
                {
                  fileName: fileData.fileName,
                  fileType: fileData.fileName.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image',
                  dataUrl: fileData.dataUrl,
                  pages: fileData.pages
                }
              ]
            : [];
      const disbursed = getLpjBaseAmount(e);
      const realized = realizedAmount !== undefined ? Math.max(0, Math.round(realizedAmount)) : e.lpjRealizedAmount ?? disbursed;

      if (isProcurementGoodsUnit(e.type) && procurementBatch) {
        updated = applyProcurementLpjSubmission({
          expense: e,
          mode: procurementBatch.mode,
          batchLabel: procurementBatch.batchLabel,
          itemIndices: procurementBatch.itemIndices,
          realizedAmount: realized,
          note,
          files: incomingFiles,
          submitterName: activeUser.name,
          submittedAt: nowStr
        });
        toastMsg = `LPJ ${procurementBatch.mode} Pengadaan berhasil dikirim ke Staff Accounting!`;
        return updated;
      }

      const mergedLpjFiles = incomingFiles.length > 0 ? [...(e.lpjFiles || []), ...incomingFiles] : e.lpjFiles;
      const mergedLpjPages =
        incomingFiles.length > 0
          ? [...(e.lpjPages || []), ...incomingFiles.flatMap((f) => (f.pages?.length ? f.pages : f.dataUrl ? [f.dataUrl] : []))]
          : e.lpjPages;
      const fileName =
        mergedLpjFiles && mergedLpjFiles.length > 1
          ? `${mergedLpjFiles.length} File LPJ (${mergedLpjFiles.map((f) => f.fileName).join(', ')})`
          : fileData?.fileName || e.lpjFile || 'LPJ_Realisasi.pdf';
      const settlement = calculateLpjSettlement({
        unitType: e.type,
        disbursedAmount: disbursed,
        realizedAmount: realized
      });
      const defaultMsg =
        settlement.deficit > 0
          ? `Mengirim LPJ (${fileName}) — Realisasi ${formatIDR(realized)}, defisit dana pribadi ${formatIDR(settlement.deficit)}`
          : settlement.refundAmount > 0
            ? `Mengirim LPJ (${fileName}) — Realisasi ${formatIDR(realized)}, pengembalian sisa dana ${formatIDR(settlement.refundAmount)} (Bukti TF terlampir)`
            : `Mengirim dokumen LPJ (${fileName})`;
      updated = {
        ...e,
        lpjStatus: 'Menunggu Verifikasi Accounting',
        lpjFile: fileName,
        lpjDataUrl: fileData?.dataUrl || mergedLpjFiles?.[0]?.dataUrl || e.lpjDataUrl,
        lpjPages: mergedLpjPages,
        lpjFiles: mergedLpjFiles,
        lpjSubmittedDate: nowStr,
        lpjRealizedAmount: realized,
        lpjDeficitAmount: settlement.deficit,
        lpjRefundAmount: refundData ? refundData.refundAmount : settlement.refundAmount,
        lpjRefundProofFile: refundData?.proofFile?.fileName || e.lpjRefundProofFile,
        lpjRefundProofDataUrl: refundData?.proofFile?.dataUrl || e.lpjRefundProofDataUrl,
        lpjRefundProofPages: refundData?.proofFile?.pages || e.lpjRefundProofPages,
        lpjRefundRef: refundData?.refundRef !== undefined ? refundData.refundRef : e.lpjRefundRef,
        lpjMessages: [
          ...(e.lpjMessages || []),
          {
            sender: `${activeUser.name} (${isProcurementGoodsUnit(e.type) ? 'Tim Finance' : 'Pemohon'})`,
            text: note
              ? `${note}${
                  settlement.deficit > 0
                    ? ` (Realisasi ${formatIDR(realized)}, defisit ${formatIDR(settlement.deficit)})`
                    : settlement.refundAmount > 0
                      ? ` (Realisasi ${formatIDR(realized)}, pengembalian sisa ${formatIDR(settlement.refundAmount)})`
                      : ''
                }`
              : defaultMsg,
            time: nowStr
          }
        ]
      };
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    showToast(toastMsg, 'success');
  };

  const handleProcurementRejectReturn = (
    expId: string,
    itemIndex: number,
    qtyRejected: number,
    reason: string,
    resolution: 'Beli Ulang' | 'Retur Vendor'
  ) => {
    if (!canUserDisburse(activeUser)) {
      showToast('Anda tidak memiliki hak untuk memproses retur pengadaan.', 'error');
      return;
    }
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || !isProcurementGoodsUnit(e.type)) return e;
      updated = applyProcurementRejectReturn({
        expense: e,
        itemIndex,
        qtyRejected,
        reason,
        resolution,
        actorName: activeUser.name,
        dateStr: nowStr
      });
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    showToast(
      resolution === 'Beli Ulang'
        ? 'Reject/Retur dicatat — item dibuka kembali untuk Pembelian Ulang!'
        : 'Retur Vendor berhasil dicatat!',
      'warning'
    );
  };

  const handleVerifyProcurementLpjBatch = (
    expId: string,
    batchId: string,
    newStatus: LpjStatus,
    note: string,
    verifiedRealizedAmount?: number
  ) => {
    if (!isStaffAccountingUser(activeUser)) return;
    const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId) return e;
      updated = applyProcurementLpjBatchVerification({
        expense: e,
        batchId,
        newStatus,
        verifiedRealizedAmount,
        note,
        verifierName: activeUser.name,
        verifiedAt: nowStr
      });
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    showToast(
      newStatus === 'Disetujui Accounting' ? 'Batch LPJ Pengadaan disetujui Accounting!' : 'Batch LPJ dikembalikan ke Tim Finance untuk revisi.',
      'info'
    );
  };

  const handleVerifyLpj = (expId: string, newStatus: LpjStatus, note: string, verifiedRealizedAmount?: number) => {
    if (!isStaffAccountingUser(activeUser)) return;
    const now = new Date();
    const nowStr = `${formatDateID(getLocalTodayDateStr(now))}, ${now.toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    const targetExpense = current.expenses.find((e) => e.id === expId);
    if (!targetExpense) return;
    if (!requiresLpjSubmission(targetExpense)) {
      showToast('Dokumen ini tidak memerlukan verifikasi LPJ.', 'error');
      return;
    }

    const { updatedExpense, effectiveStatus, autoReimburseResult, requiresRefundAction, blocked } =
      applyLpjVerificationDecision({
        expense: targetExpense,
        requestedStatus: newStatus,
        verifiedRealizedAmount,
        note,
        accountingUser: activeUser,
        existingExpenses: current.expenses,
        timestampStr: nowStr,
        now
      });
    if (blocked) {
      showToast('Dokumen ini tidak memerlukan verifikasi LPJ.', 'error');
      return;
    }

    const mapped = current.expenses.map((e) => (e.id === expId ? updatedExpense : e));
    const nextState = {
      ...current,
      expenses: autoReimburseResult ? [autoReimburseResult.reimburseExpense, ...mapped] : mapped
    };
    appStateRef.current = nextState;
    setAppState(nextState);

    void saveExpenseToCloud(updatedExpense);
    if (autoReimburseResult) {
      void saveExpenseToCloud(autoReimburseResult.reimburseExpense);
      showToast(
        `LPJ disetujui! Pengajuan Reimburse ${autoReimburseResult.reimburseExpense.formNumber} (${formatIDR(autoReimburseResult.deficit)}) otomatis masuk ke Finance.`,
        'success'
      );
    } else if (requiresRefundAction) {
      showToast(
        `Sisa dana ${formatIDR(updatedExpense.lpjRefundAmount || 0)} terdeteksi tanpa bukti TF. Status berubah menjadi Menunggu Pengembalian Sisa.`,
        'warning'
      );
    } else {
      showToast(
        effectiveStatus === 'Disetujui Accounting' ? 'LPJ resmi disetujui Accounting!' : 'LPJ dikembalikan ke pemohon untuk revisi.',
        'info'
      );
    }
  };

  const handleSubmitLpjRefund = (
    expId: string,
    proofFile: { fileName: string; dataUrl: string; pages: string[] },
    refundRef: string,
    note: string
  ) => {
    const now = new Date();
    const nowStr = `${formatDateID(getLocalTodayDateStr(now))}, ${now.toTimeString().slice(0, 5)}`;
    const current = appStateRef.current;
    const targetExpense = current.expenses.find((e) => e.id === expId);
    if (!targetExpense) return;
    if (!requiresLpjSubmission(targetExpense)) {
      showToast('Dokumen ini tidak memerlukan pengembalian sisa LPJ.', 'error');
      return;
    }
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || !canUserSubmitLpjForExpense(activeUser, e)) return e;
      updated = applyLpjRefundSubmission({
        expense: e,
        proofFile,
        refundRef,
        note,
        submitterName: activeUser.name,
        submittedAt: nowStr
      });
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
      showToast('Bukti transfer pengembalian sisa dana berhasil dikirim ke Accounting!', 'success');
    }
  };

  const handleCancelExpense = (expId: string) => {
    const current = appStateRef.current;
    let updated: Expense | null = null;
    const nextExpenses = current.expenses.map((e) => {
      if (e.id !== expId || e.status !== 'Menunggu Approval' || !isOriginalRequester(activeUser, e)) return e;
      updated = { ...e, status: 'Dibatalkan' };
      return updated;
    });
    if (updated) {
      const nextState = { ...current, expenses: nextExpenses };
      appStateRef.current = nextState;
      setAppState(nextState);
      void saveExpenseToCloud(updated);
    }
    handleCloseWorkspaceTab(`detail:${expId}`);
    showToast('Pengajuan berhasil dibatalkan.', 'warning');
  };

  const dispatchUserAccessChange = useCallback(
    (opts: {
      action: UserAccessChangeAction;
      summary: string;
      targetUserId?: string;
      targetUserName?: string;
      payload: Record<string, unknown>;
      confirmTitle: string;
      confirmDescription: string;
      confirmLabel: string;
      variant?: 'info' | 'warning' | 'danger' | 'success';
      summaryItems: { label: string; value: string; highlight?: boolean }[];
      warnings?: string[];
      directSuccessMessage: string;
      onRevert?: () => void;
      onComplete?: (queued: boolean) => void;
    }) => {
      const validation = applyUserAccessChange({
        users: appState.users,
        superAdminSettings: appState.superAdminSettings,
        action: opts.action,
        payload: opts.payload
      });
      if (!validation.ok) {
        opts.onRevert?.();
        showToast(validation.error || 'Perubahan tidak valid.', 'error');
        return;
      }

      const willQueue = mustQueueUserAccessChange(activeUser, appState.superAdminSettings, appState.users);
      const releaserNames = appState.users
        .filter((u) => getSuperAdminRole(u) === 'releaser')
        .map((u) => u.name)
        .join(', ');

      const mergedWarnings = [...(opts.warnings || [])];
      const nextDisburserCount = validation.users.filter((u) => canUserDisburse(u)).length;
      if (nextDisburserCount === 0) {
        mergedWarnings.push(
          'Peringatan: Setelah perubahan ini, tidak ada akun yang memiliki hak Pencairan (Transfer/Cash).'
        );
      }
      if (willQueue) {
        mergedWarnings.unshift(
          `Perubahan oleh ${getSuperAdminRole(activeUser) === 'maker' ? 'Super Admin Maker' : activeUser.name} akan masuk ke Antrian Release dan aktif setelah disetujui oleh Super Admin Releaser${releaserNames ? ` (${releaserNames})` : ''}.`
        );
      }

      openConfirm({
        variant: opts.variant || 'warning',
        title: willQueue ? `${opts.confirmTitle} (Perlu Release)` : opts.confirmTitle,
        description: opts.confirmDescription,
        confirmLabel: willQueue ? 'Kirim ke Antrian Releaser' : opts.confirmLabel,
        summaryItems: opts.summaryItems,
        warnings: mergedWarnings.length ? mergedWarnings : undefined,
        onCancelAction: opts.onRevert,
        onConfirm: () => {
          confirmCloseOnly();
          const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
          const current = appStateRef.current;
          const result = runUserAccessDispatchConfirm({
            users: current.users,
            superAdminSettings: current.superAdminSettings,
            pendingUserAccessChanges: current.pendingUserAccessChanges || [],
            actor: activeUser,
            request: {
              action: opts.action,
              summary: opts.summary,
              targetUserId: opts.targetUserId,
              targetUserName: opts.targetUserName,
              payload: opts.payload,
              directSuccessMessage: opts.directSuccessMessage
            },
            nowStr
          });
          if (!result.ok) {
            opts.onRevert?.();
            showToast(result.toastMessage, 'error');
            return;
          }
          if (result.queued) {
            const next = {
              ...current,
              pendingUserAccessChanges: result.pendingUserAccessChanges
            };
            appStateRef.current = next;
            setAppState(next);
            persistSystemState(next);
            opts.onRevert?.();
            opts.onComplete?.(true);
            showToast(result.toastMessage, 'info');
            return;
          }
          const next = {
            ...current,
            users: result.users,
            superAdminSettings: result.superAdminSettings
          };
          appStateRef.current = next;
          setAppState(next);
          persistSystemState(next);
          opts.onComplete?.(false);
          showToast(result.toastMessage, 'success');
        }
      });
    },
    [appState.users, appState.superAdminSettings, activeUser, openConfirm, confirmCloseOnly, persistSystemState, showToast]
  );

  const handleReleaseAccessChange = useCallback(
    (changeId: string, decision: 'Released' | 'Rejected') => {
      const target = (appState.pendingUserAccessChanges || []).find((c) => c.id === changeId);
      if (!target || target.status !== 'Pending') return;
      if (!canUserReleaseAccessChange(activeUser, target)) {
        showToast('Hanya Super Admin Releaser berbeda yang berhak me-release pengajuan ini.', 'error');
        return;
      }

      if (decision === 'Released') {
        const dryCheck = applyUserAccessChange({
          users: appState.users,
          superAdminSettings: appState.superAdminSettings,
          action: target.action,
          payload: target.payload
        });
        if (!dryCheck.ok) {
          showToast(dryCheck.error || 'Perubahan tidak lagi valid untuk di-release.', 'error');
          return;
        }
      }

      openConfirm({
        variant: decision === 'Released' ? 'success' : 'danger',
        title: decision === 'Released' ? 'Release & Terapkan Perubahan User?' : 'Tolak Pengajuan Perubahan User?',
        description:
          decision === 'Released'
            ? 'Setelah di-release, perubahan user / hak akses ini langsung aktif untuk seluruh sistem.'
            : 'Pengajuan perubahan dari Super Admin Maker akan ditandai Ditolak dan tidak diterapkan.',
        confirmLabel: decision === 'Released' ? 'Ya, Release & Terapkan' : 'Ya, Tolak Pengajuan',
        summaryItems: [
          { label: 'Ringkasan Perubahan', value: target.summary, highlight: true },
          { label: 'Diajukan Oleh (Maker)', value: target.makerName },
          { label: 'Waktu Pengajuan', value: target.createdAt },
          { label: 'Releaser', value: `${activeUser.name} (${getSuperAdminRoleLabel(getSuperAdminRole(activeUser))})` }
        ],
        noteLabel: decision === 'Released' ? 'Catatan Release (Opsional)' : 'Alasan Penolakan (Opsional)',
        notePlaceholder:
          decision === 'Released' ? 'Tambahkan catatan verifikasi releaser...' : 'Jelaskan alasan penolakan...',
        onConfirm: (note) => {
          confirmCloseOnly();
          const nowStr = `${formatDateID(getLocalTodayDateStr())}, ${new Date().toTimeString().slice(0, 5)}`;
          const current = appStateRef.current;
          const currentChange = (current.pendingUserAccessChanges || []).find((c) => c.id === changeId);
          if (!currentChange || currentChange.status !== 'Pending') return;

          if (decision === 'Released') {
            const applied = applyUserAccessChange({
              users: current.users,
              superAdminSettings: current.superAdminSettings,
              action: currentChange.action,
              payload: currentChange.payload
            });
            if (!applied.ok) {
              showToast(applied.error || 'Gagal menerapkan perubahan saat release.', 'error');
              return;
            }
            const nextChanges = (current.pendingUserAccessChanges || []).map((c) =>
              c.id === changeId
                ? {
                    ...c,
                    status: 'Released' as const,
                    releaserUserId: activeUser.id,
                    releaserName: activeUser.name,
                    reviewedAt: nowStr,
                    reviewNote: note.trim() || 'Disetujui dan di-release'
                  }
                : c
            );
            const next = {
              ...current,
              users: applied.users,
              superAdminSettings: applied.superAdminSettings,
              pendingUserAccessChanges: nextChanges
            };
            appStateRef.current = next;
            setAppState(next);
            persistSystemState(next);
          } else {
            const nextChanges = (current.pendingUserAccessChanges || []).map((c) =>
              c.id === changeId
                ? {
                    ...c,
                    status: 'Rejected' as const,
                    releaserUserId: activeUser.id,
                    releaserName: activeUser.name,
                    reviewedAt: nowStr,
                    reviewNote: note.trim() || 'Ditolak oleh Super Admin Releaser'
                  }
                : c
            );
            const next = { ...current, pendingUserAccessChanges: nextChanges };
            appStateRef.current = next;
            setAppState(next);
            persistSystemState(next);
          }
          showToast(
            decision === 'Released'
              ? `Perubahan "${target.summary}" berhasil di-release dan diterapkan!`
              : `Pengajuan "${target.summary}" telah ditolak.`,
            decision === 'Released' ? 'success' : 'warning'
          );
        }
      });
    },
    [appState.pendingUserAccessChanges, appState.users, appState.superAdminSettings, activeUser, openConfirm, confirmCloseOnly, persistSystemState, showToast]
  );

  const handleCancelPendingUserAccessChange = useCallback(
    (changeId: string) => {
      const target = (appState.pendingUserAccessChanges || []).find((c) => c.id === changeId);
      if (!target || target.status !== 'Pending') return;
      if (target.makerUserId !== activeUser.id && getSuperAdminRole(activeUser) !== 'releaser') return;
      openConfirm({
        variant: 'warning',
        title: 'Batalkan Pengajuan Perubahan Ini?',
        description: 'Pengajuan yang dibatalkan akan dihapus dari Antrian Release.',
        confirmLabel: 'Ya, Batalkan Pengajuan',
        summaryItems: [
          { label: 'Perubahan', value: target.summary, highlight: true },
          { label: 'Maker', value: target.makerName }
        ],
        onConfirm: () => {
          confirmCloseOnly();
          setAppState((prev) => {
            const next = {
              ...prev,
              pendingUserAccessChanges: (prev.pendingUserAccessChanges || []).filter((c) => c.id !== changeId)
            };
            persistSystemState(next);
            return next;
          });
          showToast('Pengajuan perubahan dibatalkan.', 'info');
        }
      });
    },
    [appState.pendingUserAccessChanges, activeUser, openConfirm, confirmCloseOnly, persistSystemState, showToast]
  );

  const [isExportingPackage, setIsExportingPackage] = useState(false);

  const openExpenseDetail = useCallback(
    (id: string) => {
      const tabId = `detail:${id}`;
      const targetExp = appState.expenses.find((e) => e.id === id);
      const label = targetExp ? `Detail: ${targetExp.formNumber}` : 'Detail Pengajuan';
      setOpenTabs((prev) => {
        if (prev.some((t) => t.id === tabId)) {
          return prev.map((t) => (t.id === tabId ? { ...t, label } : t));
        }
        return [
          ...prev,
          {
            id: tabId,
            kind: 'detail',
            expenseId: id,
            label,
            closable: true
          }
        ];
      });
      setActiveWorkspaceTabId(tabId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [appState.expenses]
  );

  // Desktop Push Notifications (WhatsApp-style)
  const prevPushExpensesRef = useRef<Expense[]>([]);
  const pushHydratedUserRef = useRef<string>('');
  const seenPushKeysRef = useRef<Set<string>>(new Set());

  const handleRequestDesktopPush = useCallback(async () => {
    const res = await requestDesktopNotificationPermission();
    setDesktopPushPermission(res);
    if (res === 'granted') {
      void triggerDesktopPushNotification({
        title: 'Push Desktop Raja Rasa Expense Aktif',
        body: 'Notifikasi pengajuan baru, antrian approval Anda, dan verifikasi LPJ Accounting akan muncul otomatis meski Anda sedang membuka Excel.',
        tag: `push-enabled-${Date.now()}`,
        playSound: desktopSoundEnabled
      });
      showToast('Desktop push notification diaktifkan!', 'success');
    } else if (res === 'denied') {
      showToast(
        isRunningInIframe()
          ? 'Izin notifikasi diblokir pada frame preview. Klik "Buka Tab Baru" di lonceng notifikasi agar popup muncul seperti WhatsApp.'
          : 'Izin notifikasi diblokir browser. Aktifkan izin Notification di pengaturan situs browser.',
        'warning'
      );
    } else if (res === 'unsupported') {
      showToast('Browser ini tidak mendukung Desktop Notification API.', 'warning');
    }
  }, [desktopSoundEnabled, showToast]);

  const handleTestDesktopPush = useCallback(async () => {
    let perm = getDesktopNotificationPermission();
    if (perm === 'default') {
      perm = await requestDesktopNotificationPermission();
      setDesktopPushPermission(perm);
    }
    if (perm !== 'granted') {
      showToast(
        isRunningInIframe()
          ? 'Preview iframe memblokir notifikasi OS. Buka portal di Tab Baru Chrome lalu klik "Aktifkan Push Desktop (WA)".'
          : 'Aktifkan izin notifikasi browser terlebih dahulu pada pengaturan situs Chrome.',
        'warning'
      );
      return;
    }
    showToast('Notif uji coba muncul dalam 5 detik — silakan buka Excel / jendela lain sekarang!', 'info');
    window.setTimeout(() => {
      void triggerDesktopPushNotification({
        title: 'Raja Rasa Expense · Uji Coba Notifikasi',
        body: 'Berhasil! Notifikasi ini tampil di pojok layar seperti WhatsApp meski Anda sedang membuka Excel.',
        tag: `test-push-${Date.now()}`,
        playSound: desktopSoundEnabled
      });
    }, 5000);
  }, [desktopSoundEnabled, showToast]);

  const handleToggleDesktopSound = useCallback(() => {
    setDesktopSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('raja_rasa_push_sound', next ? 'on' : 'off');
      } catch {
        // ignore storage quota errors
      }
      showToast(next ? 'Suara notifikasi desktop diaktifkan.' : 'Suara notifikasi desktop dibisukan.', 'info');
      return next;
    });
  }, [showToast]);

  // Register Service Worker & handle click-to-focus messages from OS desktop notifications
  useEffect(() => {
    void registerNotificationServiceWorker();
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; expenseId?: string } | undefined;
      if (data?.type === 'RAJA_RASA_OPEN_EXPENSE' && data.expenseId) {
        openExpenseDetail(data.expenseId);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [openExpenseDetail]);

  // Background cloud sync heartbeat while window/tab is hidden behind Excel or another app
  useEffect(() => {
    if (!isAuthed || desktopPushPermission !== 'granted') return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') return;
      void fetchAllCloudData()
        .then(({ expenses }) => {
          if (Array.isArray(expenses) && expenses.length > 0) {
            setAppState((prev) => ({ ...prev, expenses }));
          }
        })
        .catch(() => {});
    }, 25000);
    return () => window.clearInterval(intervalId);
  }, [isAuthed, desktopPushPermission]);

  useEffect(() => {
    if (!isAuthed || !activeUser) {
      pushHydratedUserRef.current = '';
      prevPushExpensesRef.current = [];
      return;
    }
    if (pushHydratedUserRef.current !== activeUser.id) {
      pushHydratedUserRef.current = activeUser.id;
      prevPushExpensesRef.current = appState.expenses;
      return;
    }
    const prevExpenses = prevPushExpensesRef.current;
    prevPushExpensesRef.current = appState.expenses;

    const events = detectDesktopNotificationEvents({
      prevExpenses,
      nextExpenses: appState.expenses,
      activeUser,
      allUsers: appState.users,
      divisionVisibility: appState.divisionVisibility
    }).filter((ev) => !seenPushKeysRef.current.has(ev.dedupeKey));

    if (events.length === 0) return;
    events.slice(0, 3).forEach((ev) => {
      seenPushKeysRef.current.add(ev.dedupeKey);
      void triggerDesktopPushNotification({
        title: ev.title,
        body: ev.body,
        tag: ev.dedupeKey,
        expenseId: ev.expenseId,
        playSound: desktopSoundEnabled,
        onClick: () => openExpenseDetail(ev.expenseId)
      });
      showToast(ev.title, 'info');
    });
  }, [
    isAuthed,
    activeUser,
    appState.expenses,
    appState.users,
    appState.divisionVisibility,
    desktopSoundEnabled,
    openExpenseDetail,
    showToast
  ]);

  const handleExportPDF = (expId: string) => {
    const exp = appState.expenses.find((e) => e.id === expId);
    if (!exp) return;
    const ok = openPrintExpenseVoucher(exp);
    if (!ok) showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'warning');
  };

  const activeWorkspaceTab = useMemo(
    () => openTabs.find((t) => t.id === activeWorkspaceTabId) || openTabs[0] || DEFAULT_DASHBOARD_TAB,
    [openTabs, activeWorkspaceTabId]
  );
  const hasCreateTab = useMemo(() => openTabs.some((t) => t.id === 'create:new'), [openTabs]);
  const isCreateTabActive = activeWorkspaceTab.kind === 'create';
  const activeDetailId = activeWorkspaceTab.kind === 'detail' ? activeWorkspaceTab.expenseId || null : null;
  const activeEditId = activeWorkspaceTab.kind === 'edit' ? activeWorkspaceTab.expenseId || null : null;

  const detailExpense = useMemo(
    () => (activeDetailId ? appState.expenses.find((e) => e.id === activeDetailId) || null : null),
    [appState.expenses, activeDetailId]
  );
  const editExpense = useMemo(
    () => (activeEditId ? appState.expenses.find((e) => e.id === activeEditId) || null : null),
    [appState.expenses, activeEditId]
  );

  const exportedExpenses = useMemo(
    () =>
      getExportTargetExpenses({
        filteredExpenses,
        effectiveTab,
        filterLpjMode: appState.filterLpjMode,
        activeUser,
        allUsers: appState.users
      }),
    [filteredExpenses, effectiveTab, appState.filterLpjMode, activeUser, appState.users]
  );

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`Unit: ${appState.activeUnit === 'ALL' ? 'Semua Unit' : appState.activeUnit}`);
    if (appState.filterDept !== 'ALL') parts.push(`Divisi: ${appState.filterDept}`);
    if (appState.filterSubDivision !== 'ALL') parts.push(`Sub-Divisi: ${appState.filterSubDivision}`);
    if (appState.filterStatus !== 'ALL') parts.push(`Status: ${appState.filterStatus}`);
    if (appState.filterDateFrom || appState.filterDateTo) {
      parts.push(`Tanggal: ${appState.filterDateFrom || '...'} s/d ${appState.filterDateTo || '...'}`);
    }
    if (appState.filterTimeMode === 'BEFORE_14') parts.push('Cut-Off: ≤ 14:00 WIB');
    else if (appState.filterTimeMode === 'AFTER_14') parts.push('Cut-Off: > 14:00 WIB');
    if (appState.filterTimeFrom || appState.filterTimeTo) {
      parts.push(`Jam: ${appState.filterTimeFrom || '00:00'} - ${appState.filterTimeTo || '23:59'}`);
    }
    if (effectiveTab === 'approval') parts.push('Tampilan: Antrian Approval');
    else if (effectiveTab === 'disbursement') parts.push('Tampilan: Pencairan Dana');
    else if (effectiveTab === 'lpj-monitor') parts.push(`Tampilan: LPJ (${appState.filterLpjMode})`);
    if (appState.searchQuery.trim()) parts.push(`Cari: "${appState.searchQuery.trim()}"`);
    return parts.join(' | ');
  }, [appState, effectiveTab]);

  const handleExportExcel = (customExpenses?: Expense[], customSummary?: string) => {
    const list = customExpenses ?? exportedExpenses;
    const summary = customSummary ?? activeFilterSummary;
    exportExpensesXlsxFile(list, summary, undefined, appState.financeSlaSettings);
    showToast(`Export Excel (${list.length} pengajuan, format 1 baris per item) berhasil diunduh.`, 'success');
  };

  const handleExportPackage = async (customExpenses?: Expense[], customSummary?: string) => {
    if (isExportingPackage) return;
    setIsExportingPackage(true);
    try {
      const list = customExpenses ?? exportedExpenses;
      const summary = customSummary ?? activeFilterSummary;
      const unitLabel = appState.activeUnit === 'ALL' ? 'Semua Unit' : appState.activeUnit;
      const res = await exportExpensesPackageZip(
        list,
        unitLabel,
        undefined,
        summary,
        appState.financeSlaSettings
      );
      showToast(
        `Export lengkap (${list.length} pengajuan, ${res.fileCount} file Excel/CSV/Lampiran/Bukti TF/LPJ/Pengembalian) berhasil diunduh.`,
        'success'
      );
    } catch {
      showToast('Gagal membuat paket export pengajuan.', 'error');
    } finally {
      setIsExportingPackage(false);
    }
  };

  // Compact Page Titles (short labels across all views)
  const pageTitleMap: Record<NavTabId, string> = {
    dashboard: 'Dashboard',
    analytics: 'Analitik & Laporan',
    all: 'Daftar Pengajuan',
    approval: 'Antrian Approval',
    disbursement: 'Pencairan Dana',
    'lpj-monitor': 'Antrian LPJ',
    reports: 'Analitik & Laporan',
    profile: 'Profil & PIN',
    users: 'Manajemen User',
    matrix: 'Kebijakan Approval',
    'perdin-policy': 'Limit SOP Perdin'
  };
  const pageTitle = pageTitleMap[effectiveTab] || pageTitleMap.dashboard;
  const showExportButtons =
    ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor'].includes(effectiveTab) &&
    !isCreateTabActive &&
    !detailExpense &&
    !editExpense;
  const showCreateHeaderButton =
    ['dashboard', 'all'].includes(effectiveTab) &&
    allowedUnits.length > 0 &&
    !isCreateTabActive &&
    !detailExpense &&
    !editExpense;
  const showCreateAction = !showCreateHeaderButton && allowedUnits.length > 0 && !isCreateTabActive;

  // Time Greeting
  const hour = new Date().getHours();
  const timeGreeting = hour >= 4 && hour < 11 ? 'Selamat Pagi' : hour >= 11 && hour < 15 ? 'Selamat Siang' : hour >= 15 && hour < 18 ? 'Selamat Sore' : 'Selamat Malam';
  const firstName = (activeUser.name || 'Pengguna').trim().split(/\s+/)[0] || activeUser.name;

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-canvas text-ink transition-colors duration-200">
      <ToastNotifications toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />

      <DkriukLoaderOverlay visible={loader.visible} title={loader.title} subtitle={loader.subtitle} />

      {!isAuthed ? (
        <LoginScreen
          users={appState.users}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onLogin={handleLogin}
          externalError={loginExternalError}
        />
      ) : (
        <div className="min-h-screen flex w-full">
          <Sidebar
            open={mobileSidebarOpen}
            onClose={() => setMobileSidebarOpen(false)}
            activeTab={effectiveTab}
            isCreateActive={isCreateTabActive}
            onSelectTab={(tab) => openNavWorkspaceTab(tab)}
            activeUnit={appState.activeUnit}
            onChangeUnit={(u) => {
              if (isCreateTabActive || activeDetailId) {
                openNavWorkspaceTab(effectiveTab, { activeUnit: u });
              } else {
                setAppState((prev) => ({ ...prev, activeUnit: u }));
              }
            }}
            allowedUnits={allowedUnits}
            activeUser={activeUser}
            counts={counts}
            onLogout={requestLogoutConfirm}
            desktopHidden={desktopSidebarHidden}
            onToggleDesktopHidden={toggleDesktopSidebar}
          />

          <div className="flex-1 flex flex-col min-w-0 w-full">
            <TopBar
              activeUser={activeUser}
              allUsers={appState.users}
              unitExpenses={unitExpenses}
              divisionVisibility={appState.divisionVisibility}
              desktopPushPermission={desktopPushPermission}
              desktopSoundEnabled={desktopSoundEnabled}
              onRequestDesktopPush={handleRequestDesktopPush}
              onTestDesktopPush={handleTestDesktopPush}
              onToggleDesktopSound={handleToggleDesktopSound}
              isDark={isDark}
              isRefreshing={isRefreshing}
              onToggleTheme={() => setIsDark((d) => !d)}
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              desktopSidebarHidden={desktopSidebarHidden}
              onToggleDesktopSidebar={toggleDesktopSidebar}
              showExportButtons={showExportButtons}
              showCreateAction={showCreateAction}
              exportCount={exportedExpenses.length}
              isExportingPackage={isExportingPackage}
              onExportExcel={handleExportExcel}
              onExportPackage={handleExportPackage}
              onOpenCreate={openCreateWorkspaceTab}
              onRefreshCloud={handleManualRefresh}
              onOpenDetail={openExpenseDetail}
              onOpenProfile={() => openNavWorkspaceTab('profile')}
              onLogout={requestLogoutConfirm}
            />

            <WorkspaceTabs
              tabs={openTabs}
              activeTabId={activeWorkspaceTab.id}
              onSelectTab={handleSelectWorkspaceTab}
              onCloseTab={handleCloseWorkspaceTab}
              onCloseAllClosable={handleCloseAllClosableTabs}
            />

              {!isCreateTabActive && !detailExpense && !editExpense && effectiveTab !== 'analytics' && (
                <div className="px-4 sm:px-7 pt-4 sm:pt-5 pb-3 flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0 w-full sm:w-auto">
                    {effectiveTab === 'dashboard' ? (
                      <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight truncate">
                          {timeGreeting}, {firstName}
                        </h1>
                        <p className="text-xs text-ink-muted mt-0.5 truncate">
                          {activeUser.position} · {activeUser.department}
                          {isSuperAdmin(activeUser) ? ` · ${getSuperAdminRoleLabel(getSuperAdminRole(activeUser))}` : ''}
                        </p>
                      </div>
                    ) : (
                      <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight truncate">
                        {pageTitle}
                      </h1>
                    )}
                  </div>
                  {showCreateHeaderButton && (
                    <div className="hidden lg:block shrink-0">
                      <Button
                        variant="primary"
                        size="md"
                        leftIcon={<Plus className="w-4 h-4" />}
                        onClick={openCreateWorkspaceTab}
                      >
                        Buat Pengajuan
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <main className={`flex-1 px-4 sm:px-7 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:pb-24 lg:pb-8 w-full ${isCreateTabActive || detailExpense || editExpense || effectiveTab === 'analytics' ? 'pt-4 sm:pt-6' : ''}`}>
                {hasCreateTab && (
                  <div className={isCreateTabActive ? 'block' : 'hidden'}>
                    <CreateExpenseModal
                      open={hasCreateTab}
                      mode={createTabDraft.mode}
                      sourceExpense={createTabDraft.sourceExpense}
                      onClose={() => {
                        setCreateTabDraft({ mode: 'create', sourceExpense: null });
                        handleCloseWorkspaceTab('create:new');
                      }}
                      onSubmitExpense={(exp) => {
                        confirmCloseOnly();
                        handleSubmitExpense(exp);
                      }}
                      onShowToast={showToast}
                      onRequestConfirm={openConfirm}
                      activeUser={activeUser}
                      users={appState.users}
                      allowedUnits={allowedUnits}
                      activeUnit={appState.activeUnit}
                      departments={appState.departments}
                      subDivisions={appState.subDivisions}
                      regionals={appState.regionals}
                      bankOptions={appState.bankOptions}
                      onAddBankOption={(bankName) => {
                        const clean = bankName.trim();
                        if (!clean) return;
                        setAppState((prev) => {
                          if (prev.bankOptions.some((b) => b.toLowerCase() === clean.toLowerCase())) return prev;
                          const next = { ...prev, bankOptions: [...prev.bankOptions, clean] };
                          persistSystemState(next);
                          return next;
                        });
                        showToast(`Bank "${clean}" ditambahkan ke daftar pilihan.`, 'success');
                      }}
                      existingExpenses={appState.expenses}
                      approvalMatrix={appState.approvalMatrix}
                      divisionApprovalRules={appState.divisionApprovalRules}
                      divisionStructure={appState.divisionStructure}
                      subDivisionStructures={appState.subDivisionStructures}
                      perdinPolicy={appState.perdinPolicy}
                    />
                  </div>
                )}

                {editExpense && activeWorkspaceTab.kind === 'edit' && (
                  <CreateExpenseModal
                    key={`edit-modal-${editExpense.id}-${editExpense.editCount || 0}`}
                    open={true}
                    mode="edit"
                    sourceExpense={editExpense}
                    onClose={() => handleCloseWorkspaceTab(`edit:${editExpense.id}`)}
                    onSubmitExpense={() => {}}
                    onUpdateExpense={(updatedExp) => {
                      confirmCloseOnly();
                      handleUpdateEditedExpense(updatedExp);
                    }}
                    onShowToast={showToast}
                    onRequestConfirm={openConfirm}
                    activeUser={activeUser}
                    users={appState.users}
                    allowedUnits={allowedUnits}
                    activeUnit={appState.activeUnit}
                    departments={appState.departments}
                    subDivisions={appState.subDivisions}
                    regionals={appState.regionals}
                    bankOptions={appState.bankOptions}
                    onAddBankOption={(bankName) => {
                      const clean = bankName.trim();
                      if (!clean) return;
                      setAppState((prev) => {
                        if (prev.bankOptions.some((b) => b.toLowerCase() === clean.toLowerCase())) return prev;
                        const next = { ...prev, bankOptions: [...prev.bankOptions, clean] };
                        persistSystemState(next);
                        return next;
                      });
                      showToast(`Bank "${clean}" ditambahkan ke daftar pilihan.`, 'success');
                    }}
                    existingExpenses={appState.expenses}
                    approvalMatrix={appState.approvalMatrix}
                    divisionApprovalRules={appState.divisionApprovalRules}
                    divisionStructure={appState.divisionStructure}
                    subDivisionStructures={appState.subDivisionStructures}
                    perdinPolicy={appState.perdinPolicy}
                  />
                )}

                {!isCreateTabActive && !editExpense && (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={detailExpense ? `detail-${detailExpense.id}` : effectiveTab}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="space-y-5"
                    >
                      {detailExpense ? (
                        <DetailExpenseModal
                          key={detailExpense.id}
                          expense={detailExpense}
                          activeUser={activeUser}
                          allUsers={appState.users}
                          onClose={() => handleCloseWorkspaceTab(`detail:${detailExpense.id}`)}
                          onExportPDF={handleExportPDF}
                          onDuplicateExpense={openDuplicateWorkspaceTab}
                          onEditExpense={openEditWorkspaceTab}
                          onProcessApproval={(id, dec, note) => {
                            confirmCloseOnly();
                            handleProcessApproval(id, dec, note);
                          }}
                          onFullDisbursement={(id, dt, ref, proof, realizedItemAmounts) => {
                            confirmCloseOnly();
                            handleFullDisbursement(id, dt, ref, proof, realizedItemAmounts);
                          }}
                          onPartialDisbursement={(id, picks, acc, ref, proof, options) => {
                            confirmCloseOnly();
                            handlePartialDisbursement(id, picks, acc, ref, proof, options);
                          }}
                          onHoldFinance={handleHoldFinance}
                          onReleaseHoldFinance={handleReleaseHoldFinance}
                          onSubmitHoldFollowUp={handleHoldFollowUp}
                          onSubmitLpj={handleSubmitLpj}
                          onVerifyLpj={(id, st, note, verifiedAmt) => {
                            confirmCloseOnly();
                            handleVerifyLpj(id, st, note, verifiedAmt);
                          }}
                          onSubmitLpjRefund={handleSubmitLpjRefund}
                          onProcurementRejectReturn={handleProcurementRejectReturn}
                          onVerifyProcurementLpjBatch={(id, batchId, st, note, verifiedAmt) => {
                            confirmCloseOnly();
                            handleVerifyProcurementLpjBatch(id, batchId, st, note, verifiedAmt);
                          }}
                          onCancelExpense={(id) => {
                            confirmCloseOnly();
                            handleCancelExpense(id);
                          }}
                          onOpenDetail={openExpenseDetail}
                          onShowToast={showToast}
                          onRequestConfirm={openConfirm}
                          financeSlaSettings={appState.financeSlaSettings}
                        />
                      ) : (
                        <>
                      {effectiveTab === 'dashboard' && (
                        <>
                          <DashboardActionCenter
                            groups={dashboardActionGroups}
                            scopeLabel={dashboardScopeLabel}
                            onOpenGroup={(group: DashboardActionGroup) => {
                              const canOpenTarget = canUserAccessNavTab(activeUser, group.target.tab);
                              if (!canOpenTarget && group.items.length > 0) {
                                openExpenseDetail(group.items[0].id);
                                return;
                              }
                              const extra: Partial<AppState> = {};
                              if (group.target.filterStatus !== undefined) {
                                extra.filterStatus = group.target.filterStatus;
                              }
                              if (group.target.filterLpjMode !== undefined) {
                                extra.filterLpjMode = group.target.filterLpjMode;
                              }
                              openNavWorkspaceTab(group.target.tab, extra);
                            }}
                          />
                          <DashboardAnalytics
                            unitExpenses={unitExpenses}
                            pendingForMeCount={counts.pending}
                            showPendingForMe={showPendingForMeKpi}
                            primaryKpiKey={primaryKpiKey}
                            scopeLabel={dashboardKpiScopeLabel}
                            onFilterStatus={(st) =>
                              openNavWorkspaceTab(
                                st === 'Menunggu Approval'
                                  ? 'approval'
                                  : st === 'Siap Dicairkan'
                                    ? 'disbursement'
                                    : 'all',
                                { filterStatus: st }
                              )
                            }
                          />
                          <DashboardRecentExpenses
                            totalUnitCount={unitExpenses.length}
                            filteredExpenses={filteredExpenses}
                            departments={appState.departments}
                            subDivisions={appState.subDivisions}
                            allowedUnits={allowedUnits}
                            activeUnit={appState.activeUnit}
                            searchQuery={appState.searchQuery}
                            filterDept={appState.filterDept}
                            filterSubDivision={appState.filterSubDivision}
                            filterStatus={appState.filterStatus}
                            filterDateFrom={appState.filterDateFrom}
                            filterDateTo={appState.filterDateTo}
                            filterTimeMode={appState.filterTimeMode}
                            filterTimeFrom={appState.filterTimeFrom}
                            filterTimeTo={appState.filterTimeTo}
                            hideCancelled={appState.hideCancelled}
                            financeSlaSettings={appState.financeSlaSettings}
                            canViewAll={canUserAccessNavTab(activeUser, 'all')}
                            onChangeUnit={(u) => setAppState((p) => ({ ...p, activeUnit: u }))}
                            onChangeSearch={(q) => setAppState((p) => ({ ...p, searchQuery: q }))}
                            onChangeDept={(d) =>
                              setAppState((p) => ({ ...p, filterDept: d, filterSubDivision: 'ALL' }))
                            }
                            onChangeSubDivision={(sd) =>
                              setAppState((p) => ({ ...p, filterSubDivision: sd }))
                            }
                            onChangeStatus={(s) => setAppState((p) => ({ ...p, filterStatus: s }))}
                            onChangeDateFrom={(v) =>
                              setAppState((p) => ({ ...p, filterDateFrom: v }))
                            }
                            onChangeDateTo={(v) => setAppState((p) => ({ ...p, filterDateTo: v }))}
                            onChangeTimeMode={(m) =>
                              setAppState((p) => ({ ...p, filterTimeMode: m }))
                            }
                            onChangeTimeFrom={(v) =>
                              setAppState((p) => ({ ...p, filterTimeFrom: v }))
                            }
                            onChangeTimeTo={(v) => setAppState((p) => ({ ...p, filterTimeTo: v }))}
                            onChangeHideCancelled={(v) =>
                              setAppState((p) => ({ ...p, hideCancelled: v }))
                            }
                            onResetFilters={() =>
                              setAppState((p) => ({
                                ...p,
                                activeUnit: 'ALL',
                                searchQuery: '',
                                filterDept: 'ALL',
                                filterSubDivision: 'ALL',
                                filterStatus: 'ALL',
                                filterDateFrom: '',
                                filterDateTo: '',
                                filterTimeMode: 'ALL',
                                filterTimeFrom: '',
                                filterTimeTo: ''
                              }))
                            }
                            onOpenDetail={openExpenseDetail}
                            onViewAll={() => openNavWorkspaceTab('all')}
                            onCreateExpense={openCreateWorkspaceTab}
                          />
                        </>
                      )}

                    {effectiveTab === 'analytics' && (
                      <AnalyticsModuleView
                        unitExpenses={unitExpenses}
                        allowedUnits={allowedUnits}
                        financeSlaSettings={appState.financeSlaSettings}
                        exportedExpenses={exportedExpenses}
                        activeFilterSummary={activeFilterSummary}
                        onExportExcel={handleExportExcel}
                        onExportPackage={handleExportPackage}
                        isExporting={isExportingPackage}
                        onFilterDepartment={(dept) => openNavWorkspaceTab('all', { filterDept: dept })}
                        onFilterUnit={(unit) => openNavWorkspaceTab('all', { activeUnit: unit })}
                        onFilterStatus={(st) =>
                          openNavWorkspaceTab(
                            st === 'Menunggu Approval' ? 'approval' : st === 'Siap Dicairkan' ? 'disbursement' : 'all',
                            { filterStatus: st }
                          )
                        }
                        onFilterTimeMode={(mode) => openNavWorkspaceTab('all', { filterTimeMode: mode })}
                        onNavigateTab={(tab) => openNavWorkspaceTab(tab)}
                      />
                    )}

                    {effectiveTab === 'approval' && (() => {
                      const isFinanceTeam = canUserDisburse(activeUser);
                      const approvalRows = isFinanceTeam
                        ? filteredExpenses.filter((e) => e.status === 'Menunggu Approval')
                        : filteredExpenses.filter((e) => isExpensePendingApprovalForUser(e, activeUser, appState.users));

                      return (
                        <ApprovalQueueView
                          expenses={approvalRows}
                          isFinanceTeam={isFinanceTeam}
                          activeUser={activeUser}
                          allUsers={appState.users}
                          departments={appState.departments}
                          subDivisions={appState.subDivisions}
                          allowedUnits={allowedUnits}
                          activeUnit={appState.activeUnit}
                          searchQuery={appState.searchQuery}
                          filterDept={appState.filterDept}
                          filterSubDivision={appState.filterSubDivision}
                          filterStatus={appState.filterStatus}
                          filterDateFrom={appState.filterDateFrom}
                          filterDateTo={appState.filterDateTo}
                          filterTimeMode={appState.filterTimeMode}
                          filterTimeFrom={appState.filterTimeFrom}
                          filterTimeTo={appState.filterTimeTo}
                          hideCancelled={appState.hideCancelled}
                          selectedBatchIds={selectedBatchIds}
                          financeSlaSettings={appState.financeSlaSettings}
                          emptyMessage="Tidak ada dokumen yang sedang menunggu otorisasi pada layer Anda saat ini."
                          onChangeUnit={(u) => setAppState((p) => ({ ...p, activeUnit: u }))}
                          onChangeSearch={(q) => setAppState((p) => ({ ...p, searchQuery: q }))}
                          onChangeDept={(d) => setAppState((p) => ({ ...p, filterDept: d, filterSubDivision: 'ALL' }))}
                          onChangeSubDivision={(sd) => setAppState((p) => ({ ...p, filterSubDivision: sd }))}
                          onChangeStatus={(s) => setAppState((p) => ({ ...p, filterStatus: s }))}
                          onChangeDateFrom={(v) => setAppState((p) => ({ ...p, filterDateFrom: v }))}
                          onChangeDateTo={(v) => setAppState((p) => ({ ...p, filterDateTo: v }))}
                          onChangeTimeMode={(m) => setAppState((p) => ({ ...p, filterTimeMode: m }))}
                          onChangeTimeFrom={(v) => setAppState((p) => ({ ...p, filterTimeFrom: v }))}
                          onChangeTimeTo={(v) => setAppState((p) => ({ ...p, filterTimeTo: v }))}
                          onChangeHideCancelled={(v) => setAppState((p) => ({ ...p, hideCancelled: v }))}
                          onResetFilters={() =>
                            setAppState((p) => ({
                              ...p,
                              activeUnit: 'ALL',
                              searchQuery: '',
                              filterDept: 'ALL',
                              filterSubDivision: 'ALL',
                              filterStatus: 'ALL',
                              filterDateFrom: '',
                              filterDateTo: '',
                              filterTimeMode: 'ALL',
                              filterTimeFrom: '',
                              filterTimeTo: ''
                            }))
                          }
                          onToggleBatchSelect={(id, checked) =>
                            setSelectedBatchIds((prev) => {
                              const next = new Set(prev);
                              if (checked) next.add(id);
                              else next.delete(id);
                              return next;
                            })
                          }
                          onToggleSelectAllBatch={(checked, eligibleIds) =>
                            setSelectedBatchIds(checked ? new Set(eligibleIds) : new Set())
                          }
                          onExecuteBatchApprove={handleBatchApprove}
                          onOpenDetail={openExpenseDetail}
                          onExportPDF={handleExportPDF}
                        />
                      );
                    })()}

                    {effectiveTab === 'disbursement' && (
                      <DisbursementQueueView
                        expenses={filteredExpenses.filter(
                          (e) =>
                            e.status === 'Siap Dicairkan' ||
                            e.status === 'Dicairkan Parsial' ||
                            e.status === 'Hold Finance'
                        )}
                        activeUser={activeUser}
                        departments={appState.departments}
                        subDivisions={appState.subDivisions}
                        allowedUnits={allowedUnits}
                        activeUnit={appState.activeUnit}
                        searchQuery={appState.searchQuery}
                        filterDept={appState.filterDept}
                        filterSubDivision={appState.filterSubDivision}
                        filterStatus={appState.filterStatus}
                        filterDateFrom={appState.filterDateFrom}
                        filterDateTo={appState.filterDateTo}
                        filterTimeMode={appState.filterTimeMode}
                        filterTimeFrom={appState.filterTimeFrom}
                        filterTimeTo={appState.filterTimeTo}
                        hideCancelled={appState.hideCancelled}
                        selectedBatchIds={selectedBatchIds}
                        financeSlaSettings={appState.financeSlaSettings}
                        onChangeUnit={(u) => setAppState((p) => ({ ...p, activeUnit: u }))}
                        onChangeSearch={(q) => setAppState((p) => ({ ...p, searchQuery: q }))}
                        onChangeDept={(d) => setAppState((p) => ({ ...p, filterDept: d, filterSubDivision: 'ALL' }))}
                        onChangeSubDivision={(sd) => setAppState((p) => ({ ...p, filterSubDivision: sd }))}
                        onChangeStatus={(s) => setAppState((p) => ({ ...p, filterStatus: s }))}
                        onChangeDateFrom={(v) => setAppState((p) => ({ ...p, filterDateFrom: v }))}
                        onChangeDateTo={(v) => setAppState((p) => ({ ...p, filterDateTo: v }))}
                        onChangeTimeMode={(m) => setAppState((p) => ({ ...p, filterTimeMode: m }))}
                        onChangeTimeFrom={(v) => setAppState((p) => ({ ...p, filterTimeFrom: v }))}
                        onChangeTimeTo={(v) => setAppState((p) => ({ ...p, filterTimeTo: v }))}
                        onChangeHideCancelled={(v) => setAppState((p) => ({ ...p, hideCancelled: v }))}
                        onResetFilters={() =>
                          setAppState((p) => ({
                            ...p,
                            activeUnit: 'ALL',
                            searchQuery: '',
                            filterDept: 'ALL',
                            filterSubDivision: 'ALL',
                            filterStatus: 'ALL',
                            filterDateFrom: '',
                            filterDateTo: '',
                            filterTimeMode: 'ALL',
                            filterTimeFrom: '',
                            filterTimeTo: ''
                          }))
                        }
                        onToggleBatchSelect={(id, checked) =>
                          setSelectedBatchIds((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(id);
                            else next.delete(id);
                            return next;
                          })
                        }
                        onToggleSelectAllBatch={(checked, eligibleIds) =>
                          setSelectedBatchIds(checked ? new Set(eligibleIds) : new Set())
                        }
                        onExecuteSingleDisburse={handleFullDisbursement}
                        onExecuteBatchDisburse={handleBatchDisburse}
                        onExecuteBatchHold={handleBatchHoldFinance}
                        onOpenDetail={openExpenseDetail}
                        onExportPDF={handleExportPDF}
                      />
                    )}

                    {effectiveTab === 'all' && (
                      <ExpenseTable
                        title="Daftar Pengajuan"
                        expenses={filteredExpenses}
                        activeUser={activeUser}
                        allUsers={appState.users}
                        departments={appState.departments}
                        subDivisions={appState.subDivisions}
                        allowedUnits={allowedUnits}
                        activeUnit={appState.activeUnit}
                        searchQuery={appState.searchQuery}
                        filterDept={appState.filterDept}
                        filterSubDivision={appState.filterSubDivision}
                        filterStatus={appState.filterStatus}
                        filterDateFrom={appState.filterDateFrom}
                        filterDateTo={appState.filterDateTo}
                        filterTimeMode={appState.filterTimeMode}
                        filterTimeFrom={appState.filterTimeFrom}
                        filterTimeTo={appState.filterTimeTo}
                        hideCancelled={appState.hideCancelled}
                        showBatchSelect={false}
                        showBatchDisburse={false}
                        selectedBatchIds={selectedBatchIds}
                        financeSlaSettings={appState.financeSlaSettings}
                        onChangeUnit={(u) => setAppState((p) => ({ ...p, activeUnit: u }))}
                        onChangeSearch={(q) => setAppState((p) => ({ ...p, searchQuery: q }))}
                        onChangeDept={(d) => setAppState((p) => ({ ...p, filterDept: d, filterSubDivision: 'ALL' }))}
                        onChangeSubDivision={(sd) => setAppState((p) => ({ ...p, filterSubDivision: sd }))}
                        onChangeStatus={(s) => setAppState((p) => ({ ...p, filterStatus: s }))}
                        onChangeDateFrom={(v) => setAppState((p) => ({ ...p, filterDateFrom: v }))}
                        onChangeDateTo={(v) => setAppState((p) => ({ ...p, filterDateTo: v }))}
                        onChangeTimeMode={(m) => setAppState((p) => ({ ...p, filterTimeMode: m }))}
                        onChangeTimeFrom={(v) => setAppState((p) => ({ ...p, filterTimeFrom: v }))}
                        onChangeTimeTo={(v) => setAppState((p) => ({ ...p, filterTimeTo: v }))}
                        onChangeHideCancelled={(v) => setAppState((p) => ({ ...p, hideCancelled: v }))}
                        onResetFilters={() =>
                          setAppState((p) => ({
                            ...p,
                            activeUnit: 'ALL',
                            searchQuery: '',
                            filterDept: 'ALL',
                            filterSubDivision: 'ALL',
                            filterStatus: 'ALL',
                            filterDateFrom: '',
                            filterDateTo: '',
                            filterTimeMode: 'ALL',
                            filterTimeFrom: '',
                            filterTimeTo: ''
                          }))
                        }
                        onToggleBatchSelect={(id, checked) =>
                          setSelectedBatchIds((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(id);
                            else next.delete(id);
                            return next;
                          })
                        }
                        onToggleSelectAllBatch={(checked, eligibleIds) =>
                          setSelectedBatchIds(checked ? new Set(eligibleIds) : new Set())
                        }
                        onExecuteBatchApprove={handleBatchApprove}
                        onExecuteBatchDisburse={handleBatchDisburse}
                        onExecuteBatchHold={handleBatchHoldFinance}
                        onOpenDetail={openExpenseDetail}
                        onExportPDF={handleExportPDF}
                      />
                    )}

                    {effectiveTab === 'lpj-monitor' && (
                      <LpjMonitorView
                        unitExpenses={filteredExpenses}
                        activeUser={activeUser}
                        allUsers={appState.users}
                        departments={appState.departments}
                        subDivisions={appState.subDivisions}
                        allowedUnits={allowedUnits}
                        activeUnit={appState.activeUnit}
                        searchQuery={appState.searchQuery}
                        filterLpjMode={appState.filterLpjMode}
                        financeSlaSettings={appState.financeSlaSettings}
                        onChangeLpjMode={(m) => setAppState((p) => ({ ...p, filterLpjMode: m }))}
                        onChangeSearch={(q) => setAppState((p) => ({ ...p, searchQuery: q }))}
                        onOpenDetail={openExpenseDetail}
                        onExportPDF={handleExportPDF}
                      />
                    )}

                    {effectiveTab === 'profile' && (
                      <ProfileSecurityView
                        activeUser={activeUser}
                        allUsers={appState.users}
                        allowedUnits={allowedUnits}
                        cloudStatus={cloudStatus}
                        desktopPushPermission={desktopPushPermission}
                        idleTimeoutMinutes={appState.idleTimeoutMinutes}
                        onShowToast={showToast}
                        onLogout={requestLogoutConfirm}
                        onSavePin={(newPin, onSuccess) => {
                          openConfirm({
                            variant: 'warning',
                            title: 'Konfirmasi Ubah PIN Login?',
                            description: 'PIN / Password akun Anda akan langsung diperbarui dan berlaku untuk sesi login selanjutnya.',
                            confirmLabel: 'Ya, Simpan PIN Baru',
                            summaryItems: [
                              { label: 'Nama Akun', value: activeUser.name },
                              { label: 'Email Login', value: activeUser.email }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  users: prev.users.map((u) => (u.id === activeUser.id ? { ...u, pin: newPin } : u))
                                };
                                persistSystemState(next);
                                return next;
                              });
                              onSuccess?.();
                              showToast('PIN / Password berhasil diperbarui!', 'success');
                            }
                          });
                        }}
                      />
                    )}

                    {effectiveTab === 'users' && (
                      <UsersManagementView
                        users={appState.users}
                        activeUser={activeUser}
                        positions={appState.positions}
                        departments={appState.departments}
                        subDivisions={appState.subDivisions}
                        regionals={appState.regionals}
                        bankOptions={appState.bankOptions}
                        superAdminSettings={appState.superAdminSettings}
                        pendingUserAccessChanges={appState.pendingUserAccessChanges}
                        expenses={appState.expenses}
                        divisionStructure={appState.divisionStructure}
                        subDivisionStructures={appState.subDivisionStructures}
                        divisionApprovalRules={appState.divisionApprovalRules}
                        onShowToast={showToast}
                        onReleaseAccessChange={handleReleaseAccessChange}
                        onCancelPendingAccessChange={handleCancelPendingUserAccessChange}
                        onUpdateSuperAdminSettings={(requireMakerReleaser) => {
                          dispatchUserAccessChange({
                            action: 'UPDATE_SUPER_ADMIN_SETTINGS',
                            summary: `${requireMakerReleaser ? 'Aktifkan' : 'Nonaktifkan'} Alur Super Admin Maker → Releaser`,
                            payload: { requireMakerReleaser },
                            confirmTitle: 'Konfirmasi Pengaturan Super Admin Maker–Releaser',
                            confirmDescription: requireMakerReleaser
                              ? 'Semua perubahan user & hak akses oleh Super Admin Maker wajib disetujui oleh Super Admin Releaser.'
                              : 'Jika dinonaktifkan, perubahan user & hak akses akan langsung diterapkan tanpa menunggu Releaser.',
                            confirmLabel: 'Ya, Simpan Pengaturan',
                            variant: requireMakerReleaser ? 'info' : 'warning',
                            summaryItems: [
                              { label: 'Mode Lama', value: appState.superAdminSettings.requireMakerReleaser ? 'Aktif (Wajib Releaser)' : 'Nonaktif' },
                              { label: 'Mode Baru', value: requireMakerReleaser ? 'Aktif (Wajib Releaser)' : 'Nonaktif', highlight: true }
                            ],
                            directSuccessMessage: requireMakerReleaser
                              ? 'Alur verifikasi Super Admin Maker → Releaser diaktifkan.'
                              : 'Mode Maker → Releaser dinonaktifkan.'
                          });
                        }}
                        onUpdateSuperAdminRole={(userId, nextSaRole: SuperAdminRole) => {
                          const targetUser = appState.users.find((u) => u.id === userId);
                          if (!targetUser) return;
                          const prevSaRole = getSuperAdminRole(targetUser);
                          if (prevSaRole === nextSaRole) return;
                          dispatchUserAccessChange({
                            action: 'UPDATE_SUPER_ADMIN_ROLE',
                            summary: `Ubah Peran Super Admin ${targetUser.name}: ${getSuperAdminRoleLabel(prevSaRole)} → ${getSuperAdminRoleLabel(nextSaRole)}`,
                            targetUserId: targetUser.id,
                            targetUserName: targetUser.name,
                            payload: { userId, superAdminRole: nextSaRole },
                            confirmTitle: 'Konfirmasi Pengaturan Peran Super Admin',
                            confirmDescription:
                              nextSaRole === 'none'
                                ? `${targetUser.name} tidak lagi memiliki wewenang Super Admin Maker/Releaser.`
                                : `${targetUser.name} akan ditetapkan sebagai ${getSuperAdminRoleLabel(nextSaRole)} dengan akses penuh ke pengaturan User & Hak Akses.`,
                            confirmLabel: 'Ya, Tetapkan Peran',
                            variant: 'warning',
                            summaryItems: [
                              { label: 'Akun Karyawan', value: `${targetUser.name} (${targetUser.email})` },
                              { label: 'Peran Lama', value: getSuperAdminRoleLabel(prevSaRole) },
                              { label: 'Peran Baru', value: getSuperAdminRoleLabel(nextSaRole), highlight: true }
                            ],
                            directSuccessMessage: `Peran Super Admin ${targetUser.name} diubah menjadi ${getSuperAdminRoleLabel(nextSaRole)}.`
                          });
                        }}
                        onUpdateUserField={(userId, field, val, onRevert) => {
                          const targetUser = appState.users.find((u) => u.id === userId);
                          if (!targetUser) return;
                          const fieldLabels: Record<string, string> = {
                            name: 'Nama Lengkap',
                            email: 'Email Login',
                            pin: 'PIN Login',
                            department: 'Departemen / Divisi',
                            subDivision: 'Sub-Divisi / Cabang',
                            directSupervisorId: 'Atasan Langsung (Layer 1)'
                          };
                          const nextClean = val.trim();
                          const oldRaw = String((targetUser[field] as string | undefined) || '');
                          const resolveSup = (id: string) => {
                            if (!id) return 'Semua SPV/Manager Divisi';
                            const sup = appState.users.find((x) => x.id === id);
                            return sup ? `${sup.name} (${sup.position})` : id;
                          };
                          const oldDisplay = field === 'directSupervisorId' ? resolveSup(oldRaw) : oldRaw || '-';
                          const newDisplay = field === 'directSupervisorId' ? resolveSup(nextClean) : nextClean || '-';
                          dispatchUserAccessChange({
                            action: 'UPDATE_USER_FIELD',
                            summary: `Ubah ${fieldLabels[String(field)] || String(field)} ${targetUser.name}: ${oldDisplay} → ${newDisplay}`,
                            targetUserId: targetUser.id,
                            targetUserName: targetUser.name,
                            payload: { userId, field, value: nextClean },
                            confirmTitle: 'Konfirmasi Perubahan Data Karyawan',
                            confirmDescription: `Anda akan mengubah ${fieldLabels[String(field)] || String(field)} untuk akun ${targetUser.name}.`,
                            confirmLabel: 'Ya, Simpan Perubahan',
                            variant: 'warning',
                            summaryItems: [
                              { label: 'Karyawan', value: targetUser.name },
                              { label: 'Nilai Lama', value: oldDisplay },
                              { label: 'Nilai Baru', value: newDisplay, highlight: true }
                            ],
                            warnings:
                              field === 'email' || field === 'pin'
                                ? ['Perubahan kredensial ini langsung berlaku setelah aktif/di-release.']
                                : undefined,
                            directSuccessMessage: 'Data akun karyawan berhasil diperbarui.',
                            onRevert
                          });
                        }}
                        onSaveUserBatch={(userId, patch: UserBatchPatch, onComplete) => {
                          const targetUser = appState.users.find((u) => u.id === userId);
                          if (!targetUser) return;
                          const batchReq = buildUserBatchDispatchInput({ targetUser, userId, patch });
                          if (batchReq.changedFields.length === 0) {
                            showToast('Tidak ada perubahan akun yang diterapkan (patch kosong atau sama dengan data saat ini).', 'error');
                            return;
                          }
                          dispatchUserAccessChange({
                            ...batchReq,
                            onComplete: () => {
                              onComplete?.();
                            }
                          });
                        }}
                        onUpdateUserPosition={(userId, newPos) => {
                          const targetUser = appState.users.find((u) => u.id === userId);
                          if (!targetUser || targetUser.position === newPos) return;
                          const pLow = newPos.toLowerCase();
                          const role: UserRole = pLow.includes('spv finance')
                            ? 'finance_admin'
                            : pLow.includes('manager') || pLow.includes('direktur') || pLow.includes('supervisor') || pLow.includes('spv')
                              ? 'approver'
                              : 'staff';
                          dispatchUserAccessChange({
                            action: 'UPDATE_USER_POSITION',
                            summary: `Ubah Jabatan ${targetUser.name}: ${targetUser.position} → ${newPos}`,
                            targetUserId: targetUser.id,
                            targetUserName: targetUser.name,
                            payload: { userId, position: newPos, role },
                            confirmTitle: 'Konfirmasi Perubahan Jabatan & Role',
                            confirmDescription: 'Mengubah jabatan akan menyesuaikan wewenang approval akun karyawan ini secara otomatis.',
                            confirmLabel: 'Ya, Ubah Jabatan',
                            variant: 'warning',
                            summaryItems: [
                              { label: 'Karyawan', value: targetUser.name },
                              { label: 'Jabatan Lama', value: targetUser.position },
                              { label: 'Jabatan Baru', value: newPos, highlight: true }
                            ],
                            directSuccessMessage: `Jabatan diperbarui menjadi ${newPos}.`
                          });
                        }}
                        onToggleUserPermission={(userId, key, itemVal, checked) => {
                          const targetUser = appState.users.find((u) => u.id === userId);
                          if (!targetUser) return;
                          const categoryLabel =
                            key === 'allowedUnits'
                              ? 'Akses Unit Pengajuan'
                              : key === 'allowedNavMenus'
                                ? 'Akses Menu Navigasi'
                                : 'Akses Kebijakan & Verifikasi';
                          const itemLabel =
                            key === 'allowedNavMenus'
                              ? NAV_MENU_MODULES.find((m) => m.id === itemVal)?.label || itemVal
                              : key === 'allowedPolicyMenus'
                                ? POLICY_MENU_MODULES.find((m) => m.id === itemVal)?.label || itemVal
                                : itemVal;
                          dispatchUserAccessChange({
                            action: 'TOGGLE_USER_PERMISSION',
                            summary: `${checked ? 'Aktifkan' : 'Nonaktifkan'} "${itemLabel}" (${categoryLabel}) untuk ${targetUser.name}`,
                            targetUserId: targetUser.id,
                            targetUserName: targetUser.name,
                            payload: { userId, key, itemVal, checked },
                            confirmTitle: `${checked ? 'Aktifkan' : 'Nonaktifkan'} Hak Akses Karyawan?`,
                            confirmDescription: `Pengaturan hak akses ${categoryLabel} untuk ${targetUser.name} akan diperbarui.`,
                            confirmLabel: checked ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                            variant: checked ? 'info' : 'warning',
                            summaryItems: [
                              { label: 'Karyawan', value: targetUser.name },
                              { label: 'Kategori', value: categoryLabel },
                              { label: 'Hak Akses', value: itemLabel, highlight: true }
                            ],
                            directSuccessMessage: 'Hak akses menu berhasil disimpan.'
                          });
                        }}
                        onAddUser={(newUser: UserAccount, onSuccess) => {
                          if (appState.users.some((u) => u.email.toLowerCase() === newUser.email.toLowerCase())) {
                            showToast('Email sudah terdaftar pada akun lain.', 'error');
                            return;
                          }
                          dispatchUserAccessChange({
                            action: 'ADD_USER',
                            summary: `Tambah Akun Baru: ${newUser.name} (${newUser.email}) — ${newUser.position} · ${newUser.department}`,
                            targetUserId: newUser.id,
                            targetUserName: newUser.name,
                            payload: { user: newUser },
                            confirmTitle: 'Konfirmasi Tambah Akun Karyawan',
                            confirmDescription: 'Pastikan nama, email perusahaan, PIN login, dan departemen karyawan baru sudah sesuai.',
                            confirmLabel: 'Ya, Tambah Akun',
                            variant: 'info',
                            summaryItems: [
                              { label: 'Nama Lengkap', value: newUser.name },
                              { label: 'Email Login', value: newUser.email },
                              { label: 'Jabatan & Divisi', value: `${newUser.position} · ${newUser.department}`, highlight: true }
                            ],
                            directSuccessMessage: `Akun ${newUser.name} berhasil ditambahkan!`,
                            onComplete: () => {
                              onSuccess?.();
                            }
                          });
                        }}
                        onDeleteUser={(userId) => {
                          const u = appState.users.find((x) => x.id === userId);
                          if (!u) return;
                          dispatchUserAccessChange({
                            action: 'DELETE_USER',
                            summary: `Hapus Akun Karyawan: ${u.name} (${u.email})`,
                            targetUserId: u.id,
                            targetUserName: u.name,
                            payload: { userId },
                            confirmTitle: 'Konfirmasi Hapus Akun Karyawan',
                            confirmDescription: 'Akun karyawan yang dihapus tidak lagi dapat masuk atau menyetujui pengajuan.',
                            confirmLabel: 'Ya, Hapus Akun',
                            variant: 'danger',
                            summaryItems: [
                              { label: 'Nama Karyawan', value: u.name },
                              { label: 'Email Login', value: u.email },
                              { label: 'Jabatan / Divisi', value: `${u.position} · ${u.department}` }
                            ],
                            directSuccessMessage: 'Akun karyawan berhasil dihapus.'
                          });
                        }}
                        onClearAllExpenses={() => {
                          openConfirm({
                            variant: 'danger',
                            title: 'Kosongkan Seluruh Daftar Pengajuan?',
                            description:
                              'Tindakan permanen ini menghapus seluruh dokumen pengajuan dari sistem lokal dan database cloud.',
                            confirmLabel: 'Ya, Kosongkan Semua',
                            summaryItems: [
                              { label: 'Total Dokumen Aktif', value: `${appState.expenses.length} Dokumen`, highlight: true },
                              { label: 'Eksekutor', value: activeUser.name }
                            ],
                            warnings: [
                              'Riwayat approval, lampiran nota, dan data LPJ akan ikut terhapus.',
                              'Pastikan Anda sudah mengunduh arsip Excel sebelum melanjutkan.'
                            ],
                            requireAcknowledge: true,
                            acknowledgeText: 'Saya mengerti seluruh dokumen pengajuan akan terhapus permanen.',
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => ({ ...prev, expenses: [] }));
                              setOpenTabs((prev) => prev.filter((t) => t.kind !== 'detail'));
                              void clearAllCloudExpenses();
                              showToast('Seluruh daftar pengajuan berhasil dikosongkan.', 'success');
                            }
                          });
                        }}
                        onExecuteResetAllExpenses={() => {
                          setAppState((prev) => ({ ...prev, expenses: [] }));
                          setOpenTabs((prev) => prev.filter((t) => t.kind !== 'detail'));
                          void clearAllCloudExpenses();
                          showToast('Seluruh daftar pengajuan berhasil dikosongkan.', 'success');
                        }}
                        onDownloadBackupExcel={() => {
                          exportExpensesXlsxFile(
                            appState.expenses,
                            `Backup Sebelum Reset (${appState.expenses.length} dokumen)`,
                            undefined,
                            appState.financeSlaSettings
                          );
                          showToast('Backup Excel lengkap berhasil diunduh.', 'success');
                        }}
                        onAddPosition={(val) => {
                          if (appState.positions.some((p) => p.toLowerCase() === val.toLowerCase())) {
                            showToast('Nama jabatan sudah ada.', 'warning');
                            return;
                          }
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Master Jabatan Baru?',
                            description: 'Jabatan baru akan tersedia pada pilihan profil karyawan dan aturan layer approval.',
                            confirmLabel: 'Ya, Tambahkan',
                            summaryItems: [{ label: 'Nama Jabatan', value: val, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, positions: [...prev.positions, val] };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Jabatan "${val}" ditambahkan.`, 'success');
                            }
                          });
                        }}
                        onRemovePosition={(idx) => {
                          if (appState.positions.length <= 1) {
                            showToast('Minimal harus ada 1 jabatan tersisa.', 'warning');
                            return;
                          }
                          const posName = appState.positions[idx];
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Master Jabatan?',
                            description: 'Jabatan yang dihapus tidak lagi muncul di dropdown pembuatan akun atau aturan layer.',
                            confirmLabel: 'Ya, Hapus Jabatan',
                            summaryItems: [{ label: 'Jabatan Dihapus', value: posName, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, positions: prev.positions.filter((_, i) => i !== idx) };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Jabatan "${posName}" dihapus.`, 'info');
                            }
                          });
                        }}
                        onAddDepartment={(val) => {
                          if (appState.departments.some((d) => d.toLowerCase() === val.toLowerCase())) {
                            showToast('Nama departemen sudah ada.', 'warning');
                            return;
                          }
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Master Departemen Baru?',
                            description: 'Departemen baru akan tersedia untuk formulir pengajuan dan struktur divisi.',
                            confirmLabel: 'Ya, Tambahkan',
                            summaryItems: [{ label: 'Nama Departemen', value: val, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, departments: [...prev.departments, val] };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Departemen "${val}" ditambahkan.`, 'success');
                            }
                          });
                        }}
                        onRemoveDepartment={(idx) => {
                          if (appState.departments.length <= 1) {
                            showToast('Minimal harus ada 1 departemen tersisa.', 'warning');
                            return;
                          }
                          const deptName = appState.departments[idx];
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Master Departemen?',
                            description: 'Departemen yang dihapus tidak akan muncul lagi pada pilihan form pengajuan baru.',
                            confirmLabel: 'Ya, Hapus Departemen',
                            summaryItems: [{ label: 'Departemen Dihapus', value: deptName, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, departments: prev.departments.filter((_, i) => i !== idx) };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Departemen "${deptName}" dihapus.`, 'info');
                            }
                          });
                        }}
                        onAddSubDivision={(dept, name) => {
                          const clean = name.trim();
                          if (!clean) return;
                          const existing = appState.subDivisions[dept] || [];
                          if (existing.some((s) => s.toLowerCase() === clean.toLowerCase())) {
                            showToast(`Sub-Divisi "${clean}" sudah ada pada ${dept}.`, 'warning');
                            return;
                          }
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Sub-Divisi / Cabang?',
                            description: `Sub-Divisi "${clean}" di bawah ${dept} dapat ditetapkan pada user dan memiliki line approval SPV/Manager terpisah.`,
                            confirmLabel: 'Ya, Tambahkan',
                            summaryItems: [
                              { label: 'Divisi Induk', value: dept },
                              { label: 'Nama Sub-Divisi', value: clean, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const cur = prev.subDivisions[dept] || [];
                                const next = {
                                  ...prev,
                                  subDivisions: { ...prev.subDivisions, [dept]: [...cur, clean] }
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Sub-Divisi "${clean}" ditambahkan ke ${dept}.`, 'success');
                            }
                          });
                        }}
                        onRemoveSubDivision={(dept, name) => {
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Sub-Divisi / Cabang?',
                            description: `Menghapus sub-divisi "${name}" dari ${dept} akan menghentikan pilihannya untuk form baru.`,
                            confirmLabel: 'Ya, Hapus Sub-Divisi',
                            summaryItems: [
                              { label: 'Divisi Induk', value: dept },
                              { label: 'Sub-Divisi Dihapus', value: name, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const cur = prev.subDivisions[dept] || [];
                                const next = {
                                  ...prev,
                                  subDivisions: {
                                    ...prev.subDivisions,
                                    [dept]: cur.filter((s) => s !== name)
                                  }
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Sub-Divisi "${name}" dihapus dari ${dept}.`, 'info');
                            }
                          });
                        }}
                        onAddRegional={(val) => {
                          if (appState.regionals.some((r) => r.toLowerCase() === val.toLowerCase())) {
                            showToast('Nama regional sudah ada.', 'warning');
                            return;
                          }
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Master Regional Baru?',
                            description: 'Regional baru akan tersedia pada formulir pengajuan dana.',
                            confirmLabel: 'Ya, Tambahkan',
                            summaryItems: [{ label: 'Nama Regional', value: val, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, regionals: [...prev.regionals, val] };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Regional "${val}" ditambahkan.`, 'success');
                            }
                          });
                        }}
                        onRemoveRegional={(idx) => {
                          if (appState.regionals.length <= 1) {
                            showToast('Minimal harus ada 1 regional tersisa.', 'warning');
                            return;
                          }
                          const regName = appState.regionals[idx];
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Master Regional?',
                            description: 'Regional yang dihapus tidak akan muncul lagi pada pilihan wilayah form pengajuan.',
                            confirmLabel: 'Ya, Hapus Regional',
                            summaryItems: [{ label: 'Regional Dihapus', value: regName, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, regionals: prev.regionals.filter((_, i) => i !== idx) };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Regional "${regName}" dihapus.`, 'info');
                            }
                          });
                        }}
                        onAddBank={(val) => {
                          if (appState.bankOptions.some((b) => b.toLowerCase() === val.toLowerCase())) {
                            showToast('Nama bank sudah ada dalam daftar.', 'warning');
                            return;
                          }
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Bank Tujuan Baru?',
                            description: 'Nama bank baru akan langsung tersedia pada pilihan Transfer Bank di formulir pengajuan.',
                            confirmLabel: 'Ya, Tambahkan',
                            summaryItems: [{ label: 'Nama Bank', value: val, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, bankOptions: [...prev.bankOptions, val] };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Bank "${val}" ditambahkan.`, 'success');
                            }
                          });
                        }}
                        onRemoveBank={(idx) => {
                          if (appState.bankOptions.length <= 1) {
                            showToast('Minimal harus ada 1 Bank Tujuan tersisa.', 'warning');
                            return;
                          }
                          const bankName = appState.bankOptions[idx];
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Bank Tujuan?',
                            description: 'Bank yang dihapus tidak muncul lagi di dropdown pengajuan baru, namun histori dokumen lama tetap aman.',
                            confirmLabel: 'Ya, Hapus Bank',
                            summaryItems: [{ label: 'Bank Dihapus', value: bankName, highlight: true }],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, bankOptions: prev.bankOptions.filter((_, i) => i !== idx) };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Bank "${bankName}" dihapus.`, 'info');
                            }
                          });
                        }}
                        onRenamePosition={(idx, newName) => {
                          const oldName = appState.positions[idx];
                          if (!oldName || oldName.trim() === newName.trim()) return;
                          const res = renameMasterEntityInState({
                            entityType: 'position',
                            oldName,
                            newName,
                            positions: appState.positions,
                            departments: appState.departments,
                            subDivisions: appState.subDivisions,
                            regionals: appState.regionals,
                            bankOptions: appState.bankOptions,
                            users: appState.users,
                            expenses: appState.expenses,
                            divisionStructure: appState.divisionStructure,
                            subDivisionStructures: appState.subDivisionStructures,
                            divisionApprovalRules: appState.divisionApprovalRules
                          });
                          if (!res.ok) {
                            showToast(res.error || 'Gagal mengganti nama jabatan.', 'warning');
                            return;
                          }
                          setAppState((prev) => {
                            const next = {
                              ...prev,
                              positions: res.positions,
                              users: res.users,
                              divisionApprovalRules: res.divisionApprovalRules
                            };
                            persistSystemState(next);
                            return next;
                          });
                          showToast(`Jabatan "${oldName}" diubah menjadi "${newName.trim()}".`, 'success');
                        }}
                        onRenameDepartment={(idx, newName) => {
                          const oldName = appState.departments[idx];
                          if (!oldName || oldName.trim() === newName.trim()) return;
                          const res = renameMasterEntityInState({
                            entityType: 'department',
                            oldName,
                            newName,
                            positions: appState.positions,
                            departments: appState.departments,
                            subDivisions: appState.subDivisions,
                            regionals: appState.regionals,
                            bankOptions: appState.bankOptions,
                            users: appState.users,
                            expenses: appState.expenses,
                            divisionStructure: appState.divisionStructure,
                            subDivisionStructures: appState.subDivisionStructures,
                            divisionApprovalRules: appState.divisionApprovalRules
                          });
                          if (!res.ok) {
                            showToast(res.error || 'Gagal mengganti nama departemen.', 'warning');
                            return;
                          }
                          setAppState((prev) => {
                            const next = {
                              ...prev,
                              departments: res.departments,
                              subDivisions: res.subDivisions,
                              users: res.users,
                              expenses: res.expenses,
                              divisionStructure: res.divisionStructure,
                              subDivisionStructures: res.subDivisionStructures,
                              divisionApprovalRules: res.divisionApprovalRules
                            };
                            persistSystemState(next);
                            return next;
                          });
                          showToast(`Departemen "${oldName}" diubah menjadi "${newName.trim()}".`, 'success');
                        }}
                        onRenameSubDivision={(dept, oldName, newName) => {
                          if (!oldName || oldName.trim() === newName.trim()) return;
                          const res = renameMasterEntityInState({
                            entityType: 'subDivision',
                            oldName,
                            newName,
                            division: dept,
                            positions: appState.positions,
                            departments: appState.departments,
                            subDivisions: appState.subDivisions,
                            regionals: appState.regionals,
                            bankOptions: appState.bankOptions,
                            users: appState.users,
                            expenses: appState.expenses,
                            divisionStructure: appState.divisionStructure,
                            subDivisionStructures: appState.subDivisionStructures,
                            divisionApprovalRules: appState.divisionApprovalRules
                          });
                          if (!res.ok) {
                            showToast(res.error || 'Gagal mengganti nama sub-divisi.', 'warning');
                            return;
                          }
                          setAppState((prev) => {
                            const next = {
                              ...prev,
                              subDivisions: res.subDivisions,
                              users: res.users,
                              expenses: res.expenses,
                              subDivisionStructures: res.subDivisionStructures,
                              divisionApprovalRules: res.divisionApprovalRules
                            };
                            persistSystemState(next);
                            return next;
                          });
                          showToast(`Sub-divisi "${oldName}" diubah menjadi "${newName.trim()}".`, 'success');
                        }}
                        onRenameRegional={(idx, newName) => {
                          const oldName = appState.regionals[idx];
                          if (!oldName || oldName.trim() === newName.trim()) return;
                          const res = renameMasterEntityInState({
                            entityType: 'regional',
                            oldName,
                            newName,
                            positions: appState.positions,
                            departments: appState.departments,
                            subDivisions: appState.subDivisions,
                            regionals: appState.regionals,
                            bankOptions: appState.bankOptions,
                            users: appState.users,
                            expenses: appState.expenses,
                            divisionStructure: appState.divisionStructure,
                            subDivisionStructures: appState.subDivisionStructures,
                            divisionApprovalRules: appState.divisionApprovalRules
                          });
                          if (!res.ok) {
                            showToast(res.error || 'Gagal mengganti nama regional.', 'warning');
                            return;
                          }
                          setAppState((prev) => {
                            const next = {
                              ...prev,
                              regionals: res.regionals,
                              expenses: res.expenses
                            };
                            persistSystemState(next);
                            return next;
                          });
                          showToast(`Regional "${oldName}" diubah menjadi "${newName.trim()}".`, 'success');
                        }}
                        onRenameBank={(idx, newName) => {
                          const oldName = appState.bankOptions[idx];
                          if (!oldName || oldName.trim() === newName.trim()) return;
                          const res = renameMasterEntityInState({
                            entityType: 'bank',
                            oldName,
                            newName,
                            positions: appState.positions,
                            departments: appState.departments,
                            subDivisions: appState.subDivisions,
                            regionals: appState.regionals,
                            bankOptions: appState.bankOptions,
                            users: appState.users,
                            expenses: appState.expenses,
                            divisionStructure: appState.divisionStructure,
                            subDivisionStructures: appState.subDivisionStructures,
                            divisionApprovalRules: appState.divisionApprovalRules
                          });
                          if (!res.ok) {
                            showToast(res.error || 'Gagal mengganti nama bank.', 'warning');
                            return;
                          }
                          setAppState((prev) => {
                            const next = {
                              ...prev,
                              bankOptions: res.bankOptions,
                              expenses: res.expenses
                            };
                            persistSystemState(next);
                            return next;
                          });
                          showToast(`Bank "${oldName}" diubah menjadi "${newName.trim()}".`, 'success');
                        }}
                      />
                    )}

                    {effectiveTab === 'matrix' && (
                      <MatrixPolicyView
                        approvalMatrix={appState.approvalMatrix}
                        departments={appState.departments}
                        subDivisions={appState.subDivisions}
                        positions={appState.positions}
                        users={appState.users}
                        divisionStructure={appState.divisionStructure}
                        subDivisionStructures={appState.subDivisionStructures}
                        divisionApprovalRules={appState.divisionApprovalRules}
                        divisionVisibility={appState.divisionVisibility}
                        financeSlaSettings={appState.financeSlaSettings}
                        activeUser={activeUser}
                        idleTimeoutMinutes={appState.idleTimeoutMinutes}
                        onShowToast={showToast}
                        onBatchUpdateMatrixLimits={(nextMatrix: ApprovalMatrixLayer[], onComplete) => {
                          const cur = ensureFourLayerApprovalMatrix(appState.approvalMatrix);
                          const summaryItems = nextMatrix.slice(0, 3).map((m, i) => ({
                            label: `Layer ${m.layer} (${m.role})`,
                            value: `${formatIDR(cur[i]?.maxAmount || 0)} → ${formatIDR(m.maxAmount)}`,
                            highlight: cur[i]?.maxAmount !== m.maxAmount
                          }));
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Perubahan Matriks Limit?',
                            description: 'Batas nominal baru langsung berlaku untuk routing eskalasi approval pengajuan baru.',
                            confirmLabel: 'Ya, Simpan Matriks Limit',
                            summaryItems,
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, approvalMatrix: ensureFourLayerApprovalMatrix(nextMatrix) };
                                persistSystemState(next);
                                return next;
                              });
                              onComplete?.();
                              showToast('Matriks limit 4 layer berhasil diperbarui.', 'success');
                            }
                          });
                        }}
                        onSaveDivisionStructuresBatch={(nextDivStruct, nextSubDivStruct, onComplete) => {
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Perubahan Struktur Divisi & Sub-Divisi?',
                            description: 'Perubahan struktur pejabat SPV, Manager, GM, dan cabang sub-divisi memengaruhi rute approval otomatis.',
                            confirmLabel: 'Ya, Simpan Struktur',
                            summaryItems: [
                              { label: 'Total Divisi', value: `${appState.departments.length} Divisi` },
                              { label: 'Status', value: 'Pembaruan batch struktur approval', highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionStructure: nextDivStruct,
                                  subDivisionStructures: nextSubDivStruct
                                };
                                persistSystemState(next);
                                return next;
                              });
                              onComplete?.();
                              showToast('Struktur divisi & sub-divisi berhasil disimpan.', 'success');
                            }
                          });
                        }}
                        onSaveDivisionApprovalRulesBatch={(nextRules: DivisionApprovalRule[], onComplete) => {
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Aturan Approval Khusus?',
                            description: 'Aturan khusus per divisi akan menggantikan rute Matriks Umum untuk divisi yang terdaftar.',
                            confirmLabel: 'Ya, Simpan Aturan Khusus',
                            summaryItems: [
                              { label: 'Total Aturan Aktif', value: `${nextRules.length} Aturan Divisi`, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const stamped = nextRules.map((r) => ({ ...r, _migratedTierLimits: true }));
                                const next = { ...prev, divisionApprovalRules: stamped };
                                persistSystemState(next);
                                return next;
                              });
                              onComplete?.();
                              showToast('Aturan approval khusus berhasil disimpan.', 'success');
                            }
                          });
                        }}
                        onSaveVisibilityAndSecurity={(nextVis, nextIdleMins, onComplete) => {
                          openConfirm({
                            variant: nextIdleMins === 0 ? 'danger' : 'warning',
                            title: 'Simpan Visibilitas & Keamanan Sesi?',
                            description: 'Pengaturan visibilitas antar-divisi dan batas tidak aktif (auto-logout) akan langsung diberlakukan.',
                            confirmLabel: 'Ya, Simpan Pengaturan',
                            summaryItems: [
                              {
                                label: 'Isolasi Divisi Non-Finance',
                                value: nextVis.isolateNonFinanceDivisions ? 'Aktif' : 'Nonaktif',
                                highlight: true
                              },
                              {
                                label: 'Approver Lintas Divisi',
                                value: nextVis.allowAssignedApproverCrossDivision ? 'Diizinkan' : 'Dibatasi'
                              },
                              {
                                label: 'Auto-Logout Idle',
                                value: nextIdleMins === 0 ? 'Nonaktif' : `${nextIdleMins} Menit`
                              }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionVisibility: nextVis,
                                  idleTimeoutMinutes: nextIdleMins
                                };
                                persistSystemState(next);
                                return next;
                              });
                              onComplete?.();
                              showToast('Pengaturan visibilitas & keamanan berhasil disimpan.', 'success');
                            }
                          });
                        }}
                        onUpdateMatrixLimit={(idx, val, onRevert) => {
                          const normalized = ensureFourLayerApprovalMatrix(appState.approvalMatrix);
                          const targetLayer = normalized[idx];
                          if (!targetLayer || targetLayer.maxAmount === val) return;
                          openConfirm({
                            variant: 'warning',
                            title: 'Konfirmasi Perubahan Limit Approval',
                            description: `Mengubah batas maksimal nominal akan memengaruhi eskalasi otorisasi Layer ${targetLayer.layer} untuk pengajuan baru.`,
                            confirmLabel: 'Ya, Ubah Limit',
                            summaryItems: [
                              { label: 'Layer Otorisasi', value: `Layer ${targetLayer.layer} (${targetLayer.role})` },
                              { label: 'Batas Lama', value: formatIDR(targetLayer.maxAmount) },
                              { label: 'Batas Baru', value: formatIDR(val), highlight: true }
                            ],
                            warnings: ['Pastikan perubahan plafon ini sudah sesuai dengan SOP Keuangan perusahaan.'],
                            onCancelAction: onRevert,
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const updated = ensureFourLayerApprovalMatrix(prev.approvalMatrix).map((m, i) =>
                                  i === idx ? { ...m, maxAmount: val, _migrated25m: true } : m
                                );
                                const next = { ...prev, approvalMatrix: ensureFourLayerApprovalMatrix(updated) };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Limit approval diperbarui.', 'success');
                            }
                          });
                        }}
                        onUpdateDivisionStructure={(dept, field, val) => {
                          const fieldNames: Record<string, string> = {
                            spv: 'Keberadaan Supervisor (SPV)',
                            manager: 'Keberadaan Manager',
                            gm: 'General Manager (GM)',
                            substitute: 'Pengganti GM',
                            onNoDistinct: 'Aturan Direktur'
                          };
                          const resolveValueLabel = (f: string, v: string) => {
                            if (v === 'auto') return 'Otomatis';
                            if (v === 'no' || v === 'none') return 'Tidak Ada';
                            if (f === 'onNoDistinct') {
                              if (v === 'always') return 'Direktur WAJIB untuk semua nominal';
                              if (v === 'director') return 'Direktur wajib jika > 25 jt (atau Urgent / Pajak PT)';
                              return 'Tidak wajib (pejabat tertinggi divisi)';
                            }
                            const matched = appState.users.find((u) => u.id === v);
                            return matched ? `${matched.name} (${matched.position})` : v;
                          };
                          openConfirm({
                            variant: 'warning',
                            title: 'Konfirmasi Ubah Struktur Divisi',
                            description: `Perubahan struktur approval divisi ${dept} memengaruhi rute persetujuan otomatis.`,
                            confirmLabel: 'Ya, Simpan Pengaturan',
                            summaryItems: [
                              { label: 'Divisi / Departemen', value: dept },
                              { label: 'Parameter', value: fieldNames[String(field)] || String(field) },
                              { label: 'Pengaturan Baru', value: resolveValueLabel(String(field), val), highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionStructure: {
                                    ...prev.divisionStructure,
                                    [dept]: { ...(prev.divisionStructure[dept] || {}), [field]: val }
                                  }
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Struktur approval ${dept} diperbarui.`, 'success');
                            }
                          });
                        }}
                        onUpdateSubDivisionStructure={(subKey: string, field: keyof DivisionStructureConfig, val: string) => {
                          const [deptName, subName] = subKey.split('::');
                          const fieldNames: Record<string, string> = {
                            spv: 'Keberadaan SPV Sub-Divisi',
                            manager: 'Keberadaan Manager Sub-Divisi',
                            gm: 'Keberadaan GM',
                            spvUserId: 'Pejabat SPV Sub-Divisi',
                            managerUserId: 'Pejabat Manager Sub-Divisi'
                          };
                          const matchedUser = appState.users.find((u) => u.id === val);
                          const valLabel =
                            val === '' || val === 'auto'
                              ? 'Otomatis'
                              : val === 'no' || val === 'none'
                                ? 'Tidak Ada'
                                : matchedUser
                                  ? `${matchedUser.name} (${matchedUser.position})`
                                  : val;
                          openConfirm({
                            variant: 'warning',
                            title: 'Konfirmasi Ubah Struktur Sub-Divisi',
                            description: `Perubahan struktur Sub-Divisi ${subName || subKey} memengaruhi line approval cabang ini.`,
                            confirmLabel: 'Ya, Simpan Struktur',
                            summaryItems: [
                              { label: 'Divisi / Sub-Divisi', value: `${deptName || '-'} · ${subName || subKey}` },
                              { label: 'Parameter', value: fieldNames[String(field)] || String(field) },
                              { label: 'Nilai Baru', value: valLabel, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  subDivisionStructures: {
                                    ...prev.subDivisionStructures,
                                    [subKey]: { ...(prev.subDivisionStructures[subKey] || {}), [field]: val }
                                  }
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Struktur approval Sub-Divisi ${subName || subKey} disimpan.`, 'success');
                            }
                          });
                        }}
                        onAddDivisionRule={(division, subDivision) => {
                          const cleanSub = (subDivision || '').trim();
                          const duplicate = appState.divisionApprovalRules.some(
                            (r) =>
                              r.division === division &&
                              isSameDivision(r.subDivision || '', cleanSub) === Boolean(cleanSub) &&
                              (!cleanSub ? !(r.subDivision || '').trim() : true)
                          );
                          if (duplicate) {
                            showToast(
                              `Aturan khusus untuk ${division}${cleanSub ? ` (${cleanSub})` : ''} sudah ada.`,
                              'warning'
                            );
                            return;
                          }
                          const scopeLabel = cleanSub ? `${division} · Sub: ${cleanSub}` : division;
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Aturan Approval Khusus?',
                            description: `${scopeLabel} akan menggunakan urutan layer khusus alih-alih Matriks Umum standar.`,
                            confirmLabel: 'Ya, Buat Aturan Khusus',
                            summaryItems: [
                              { label: 'Divisi / Sub-Divisi', value: scopeLabel, highlight: true },
                              { label: 'Default Awal', value: '4 Layer (SPV/Manager → GM → Direktur → Direktur Utama)' }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionApprovalRules: [
                                    ...prev.divisionApprovalRules,
                                    {
                                      division,
                                      ...(cleanSub ? { subDivision: cleanSub } : {}),
                                      layers: buildDefaultDivisionRuleLayers(prev.approvalMatrix),
                                      _migratedTierLimits: true
                                    }
                                  ]
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Aturan ${scopeLabel} ditambahkan.`, 'success');
                            }
                          });
                        }}
                        onRemoveDivisionRule={(rIdx) => {
                          const targetRule = appState.divisionApprovalRules[rIdx];
                          openConfirm({
                            variant: 'danger',
                            title: 'Hapus Aturan Khusus Divisi?',
                            description: `Divisi ${targetRule?.division || ''} akan kembali menggunakan Matriks Umum 4 Layer standar.`,
                            confirmLabel: 'Ya, Hapus Aturan',
                            summaryItems: [
                              { label: 'Divisi', value: targetRule?.division || '-', highlight: true },
                              { label: 'Jumlah Layer', value: `${targetRule?.layers.length || 0} Layer` }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionApprovalRules: prev.divisionApprovalRules.filter((_, i) => i !== rIdx)
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Aturan khusus ${targetRule?.division || 'divisi'} dihapus.`, 'info');
                            }
                          });
                        }}
                        onAddLayerToDivisionRule={(rIdx) => {
                          const targetRule = appState.divisionApprovalRules[rIdx];
                          const hasDirUtama = (targetRule?.layers || []).some((l) =>
                            (l.role || '').toLowerCase().includes('direktur utama')
                          );
                          const newRole = hasDirUtama ? 'Direktur Bagian' : 'Direktur Utama';
                          const newMinAmount = getDefaultMinAmountForRuleRole(newRole, appState.approvalMatrix);
                          openConfirm({
                            variant: 'info',
                            title: 'Tambah Layer pada Aturan Divisi?',
                            description: `Menambahkan 1 tahap persetujuan baru untuk divisi ${targetRule?.division || ''}.`,
                            confirmLabel: 'Ya, Tambah Layer',
                            summaryItems: [
                              { label: 'Divisi', value: targetRule?.division || '-' },
                              { label: 'Layer Baru', value: `Layer ${(targetRule?.layers.length || 0) + 1} (${newRole} · > ${formatIDR(newMinAmount)})`, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionApprovalRules: prev.divisionApprovalRules.map((r, i) =>
                                    i === rIdx
                                      ? {
                                          ...r,
                                          layers: [...r.layers, { role: newRole, assignedUserId: '', minAmount: newMinAmount }]
                                        }
                                      : r
                                  )
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Layer approval ditambahkan.', 'success');
                            }
                          });
                        }}
                        onRemoveLayerFromDivisionRule={(rIdx, lIdx) => {
                          const targetRule = appState.divisionApprovalRules[rIdx];
                          const targetLayer = targetRule?.layers[lIdx];
                          openConfirm({
                            variant: 'danger',
                            title: `Hapus Layer ${lIdx + 1} Aturan Divisi?`,
                            description: `Layer otorisasi ${targetLayer?.role || ''} pada divisi ${targetRule?.division || ''} akan dihapus.`,
                            confirmLabel: 'Ya, Hapus Layer',
                            summaryItems: [
                              { label: 'Divisi', value: targetRule?.division || '-' },
                              { label: 'Layer Dihapus', value: `Layer ${lIdx + 1} (${targetLayer?.role || '-'})`, highlight: true }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionApprovalRules: prev.divisionApprovalRules.map((r, i) =>
                                    i === rIdx ? { ...r, layers: r.layers.filter((_, li) => li !== lIdx) } : r
                                  )
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast(`Layer ${lIdx + 1} dihapus.`, 'info');
                            }
                          });
                        }}
                        onUpdateDivisionRuleLayer={(rIdx, lIdx, field, val, onRevert) => {
                          const targetRule = appState.divisionApprovalRules[rIdx];
                          const targetLayer = targetRule?.layers[lIdx];
                          if (!targetRule || !targetLayer) return;
                          const fieldLabel =
                            field === 'role'
                              ? 'Jabatan Otorisator'
                              : field === 'assignedUserId'
                                ? 'Pejabat Spesifik'
                                : 'Minimal Nominal (Rp)';
                          const formatVal = (v: string | number) => {
                            if (field === 'minAmount') return formatIDR(Number(v) || 0);
                            if (field === 'assignedUserId') {
                              if (!v) return 'Semua Pejabat Jabatan Ini';
                              const usr = appState.users.find((u) => u.id === v);
                              return usr ? `${usr.name} (${usr.position})` : String(v);
                            }
                            return String(v);
                          };
                          openConfirm({
                            variant: 'warning',
                            title: `Konfirmasi Ubah Layer ${lIdx + 1} (${targetRule.division})`,
                            description: 'Pastikan perubahan parameter layer khusus divisi ini sesuai struktur persetujuan yang diinginkan.',
                            confirmLabel: 'Ya, Simpan Perubahan',
                            summaryItems: [
                              { label: 'Parameter', value: fieldLabel },
                              { label: 'Nilai Lama', value: formatVal(targetLayer[field]) },
                              { label: 'Nilai Baru', value: formatVal(val), highlight: true }
                            ],
                            onCancelAction: onRevert,
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  divisionApprovalRules: prev.divisionApprovalRules.map((r, i) =>
                                    i === rIdx
                                      ? {
                                          ...r,
                                          layers: r.layers.map((ly, li) => (li === lIdx ? { ...ly, [field]: val } : ly))
                                        }
                                      : r
                                  )
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Parameter layer divisi diperbarui.', 'success');
                            }
                          });
                        }}
                        onUpdateDivisionVisibility={(nextVis: DivisionVisibilitySettings) => {
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Pengaturan Visibilitas Antar-Divisi?',
                            description:
                              'Perubahan ini langsung mengatur apakah pengajuan dari divisi selain Finance & Accounting dapat dilihat oleh pengguna di luar divisinya.',
                            confirmLabel: 'Ya, Terapkan Pengaturan',
                            summaryItems: [
                              {
                                label: 'Isolasi Divisi Non-Finance',
                                value: nextVis.isolateNonFinanceDivisions ? 'Aktif (Terkunci per Divisi)' : 'Nonaktif (Terbuka)',
                                highlight: true
                              },
                              {
                                label: 'Approver Lintas Divisi',
                                value: nextVis.allowAssignedApproverCrossDivision ? 'Diizinkan Melihat' : 'Dibatasi'
                              },
                              {
                                label: 'Pengecualian Super Admin',
                                value: nextVis.exemptSuperAdmin ? 'Ya (Super Admin Lihat Semua)' : 'Tidak (Sesuai Divisi)'
                              }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, divisionVisibility: nextVis };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Pengaturan visibilitas antar-divisi berhasil disimpan.', 'success');
                            }
                          });
                        }}
                        onUpdateFinanceSlaSettings={(nextSla: FinanceSlaSettings) => {
                          if (!isSuperAdmin(activeUser)) {
                            showToast('Hanya Super Admin yang berwenang mengubah SOP SLA Finance.', 'error');
                            return;
                          }
                          const normalizedSla = normalizeFinanceSlaSettings(nextSla);
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Pengaturan SOP SLA Finance?',
                            description:
                              'Aturan SLA baru akan langsung diterapkan pada seluruh badge SLA, panel Detail Pengajuan, dan rekap Export Excel/CSV.',
                            confirmLabel: 'Ya, Simpan SOP SLA',
                            summaryItems: [
                              {
                                label: 'Acuan Mulai Hitung',
                                value:
                                  normalizedSla.anchorMode === 'full_approval'
                                    ? 'Setelah Full Approval'
                                    : 'Sejak Pengajuan Dibuat',
                                highlight: true
                              },
                              {
                                label: 'Aturan Cut-Off',
                                value: `≤ ${normalizedSla.cutoffTime} (H+${normalizedSla.normalDays}) · > ${normalizedSla.cutoffTime} (H+${normalizedSla.afterCutoffDays})`
                              },
                              {
                                label: 'Kalender Hari Kerja',
                                value: getFinanceSlaDayModeLabel(normalizedSla.dayMode)
                              },
                              {
                                label: 'Jeda Saat Hold Finance',
                                value: normalizedSla.pauseOnHold ? 'Aktif (Dijeda Otomatis)' : 'Nonaktif'
                              }
                            ],
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, financeSlaSettings: normalizedSla };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Pengaturan SOP SLA Finance berhasil disimpan.', 'success');
                            }
                          });
                        }}
                        onChangeIdleTimeout={(mins) => {
                          const oldMins = Number(appState.idleTimeoutMinutes ?? 10);
                          if (oldMins === mins) return;
                          const fmtMins = (m: number) => (m === 0 ? 'Nonaktif' : `${m} Menit`);
                          openConfirm({
                            variant: mins === 0 ? 'danger' : 'warning',
                            title: 'Konfirmasi Pengaturan Auto-Logout Idle',
                            description: 'Durasi batas tidak aktif akan diberlakukan untuk seluruh sesi pengguna aktif.',
                            confirmLabel: 'Ya, Ubah Pengaturan',
                            summaryItems: [
                              { label: 'Durasi Sebelumnya', value: fmtMins(oldMins) },
                              { label: 'Durasi Baru', value: fmtMins(mins), highlight: true }
                            ],
                            warnings:
                              mins === 0
                                ? ['Menonaktifkan Auto-Logout mengurangi perlindungan jika perangkat dibiarkan terbuka tanpa pengawasan.']
                                : undefined,
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, idleTimeoutMinutes: mins };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Durasi auto-logout diperbarui.', 'success');
                            }
                          });
                        }}
                      />
                    )}

                    {effectiveTab === 'perdin-policy' && (
                      <PerdinPolicyView
                        perdinPolicy={appState.perdinPolicy}
                        onUpdatePerdinFieldsBatch={(nextPolicy, onComplete) => {
                          openConfirm({
                            variant: 'warning',
                            title: 'Simpan Perubahan Plafon SOP Perdin?',
                            description: 'Seluruh perubahan nominal uang saku dan uang makan akan langsung berlaku di formulir Perjalanan Dinas.',
                            confirmLabel: 'Ya, Simpan Semua Perubahan',
                            summaryItems: nextPolicy.map((np, i) => ({
                              label: np.grade,
                              value: `Saku ${formatIDR(np.pocketNight)} · Klaster A ${formatIDR(np.meal_gt100_stay_a)} · Klaster B ${formatIDR(np.meal_gt100_stay_b)}`,
                              highlight: JSON.stringify(np) !== JSON.stringify(appState.perdinPolicy[i])
                            })),
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = { ...prev, perdinPolicy: nextPolicy };
                                persistSystemState(next);
                                return next;
                              });
                              onComplete?.();
                              showToast('Plafon SOP Perdin berhasil diperbarui.', 'success');
                            }
                          });
                        }}
                        onUpdatePerdinField={(idx: number, field: keyof PerdinGradePolicy, val: number, onRevert) => {
                          const pol = appState.perdinPolicy[idx];
                          if (!pol || Number(pol[field]) === val) return;
                          const fieldNames: Record<string, string> = {
                            pocketNight: 'Uang Saku / Malam',
                            meal_60_100_no: 'Uang Makan 60-100 KM (PP)',
                            meal_gt100_no: 'Uang Makan >100 KM (PP)',
                            meal_gt100_stay_a: 'Uang Makan >100 KM (Klaster A)',
                            meal_gt100_stay_b: 'Uang Makan >100 KM (Klaster B)'
                          };
                          openConfirm({
                            variant: 'warning',
                            title: 'Konfirmasi Perubahan Plafon SOP Perdin',
                            description: 'Perubahan standar nominal uang saku/makan ini akan langsung digunakan oleh kalkulator SOP Perjalanan Dinas.',
                            confirmLabel: 'Ya, Simpan Plafon',
                            summaryItems: [
                              { label: 'Grade Jabatan', value: pol.grade },
                              { label: 'Komponen', value: fieldNames[String(field)] || String(field) },
                              { label: 'Nominal Lama', value: formatIDR(Number(pol[field]) || 0) },
                              { label: 'Nominal Baru', value: formatIDR(val), highlight: true }
                            ],
                            onCancelAction: onRevert,
                            onConfirm: () => {
                              confirmCloseOnly();
                              setAppState((prev) => {
                                const next = {
                                  ...prev,
                                  perdinPolicy: prev.perdinPolicy.map((p, i) => (i === idx ? { ...p, [field]: val } : p))
                                };
                                persistSystemState(next);
                                return next;
                              });
                              showToast('Plafon Perdin disimpan.', 'success');
                            }
                          });
                        }}
                      />
                    )}
                        </>
                      )}
                    </motion.div>
                  </AnimatePresence>
                )}
              </main>
          </div>

          <MobileBottomNav
            activeTab={effectiveTab}
            isCreateActive={isCreateTabActive}
            pendingCount={counts.approvalQueue}
            canCreate={allowedUnits.length > 0}
            onSelectTab={(tab) => openNavWorkspaceTab(tab)}
            onOpenCreate={openCreateWorkspaceTab}
            onOpenMenu={() => setMobileSidebarOpen(true)}
            onOpenMore={() => setMobileMoreOpen(true)}
          />

          <MobileMoreSheet
            open={mobileMoreOpen}
            onClose={() => setMobileMoreOpen(false)}
            activeUser={activeUser}
            isDark={isDark}
            isRefreshing={isRefreshing}
            showExportButtons={showExportButtons}
            exportCount={exportedExpenses.length}
            isExportingPackage={isExportingPackage}
            counts={counts}
            onToggleTheme={() => setIsDark((d) => !d)}
            onRefreshCloud={handleManualRefresh}
            onExportExcel={handleExportExcel}
            onExportPackage={handleExportPackage}
            onSelectTab={(tab) => openNavWorkspaceTab(tab)}
            onLogout={requestLogoutConfirm}
          />
        </div>
      )}

      <InteractiveConfirmModal state={confirmModal} onCancel={closeConfirm} />

      {/* Idle Timeout Warning Modal */}
      <AnimatePresence>
        {idleWarningSec !== null && (
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] bg-slate-950/70 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-amber-200 dark:border-amber-900/60 max-w-sm w-full p-6 text-center space-y-4"
            >
              <div className="text-base font-extrabold text-slate-900 dark:text-slate-100">Sesi Hampir Berakhir</div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Tidak terdeteksi aktivitas. Anda akan otomatis keluar dalam{' '}
                <b className="text-rose-600 dark:text-rose-400 text-sm font-mono tabular-nums">{idleWarningSec}</b> detik.
              </p>
              <div className="flex gap-2 pt-1">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={() => performLogout('Sesi berakhir otomatis karena tidak ada aktivitas.')}
                  className="flex-1 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  Keluar Sekarang
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  onClick={resetIdleTimers}
                  className="flex-1 py-2.5 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  Tetap Masuk
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
