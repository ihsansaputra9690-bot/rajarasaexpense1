import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  setLogLevel,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  onSnapshot,
  type Firestore
} from 'firebase/firestore';
import {
  FIREBASE_CONFIG,
  type ApprovalMatrixLayer,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type DivisionVisibilitySettings,
  type Expense,
  type FinanceSlaSettings,
  type PendingUserAccessChange,
  type PerdinGradePolicy,
  type SuperAdminSettings,
  type UserAccount
} from '../types/expense';
import { ensureFourLayerApprovalMatrix, ensureUserGranularPermissions, normalizeDivisionApprovalRules } from '../utils/expenseLogic';
import { estimateDocBytes, FIRESTORE_DOC_SAFE_BYTES, fitExpenseForCloud, hydrateExpense, slimExpenseForCloud } from '../utils/mediaUtils';

export interface SystemMasterPayload {
  users?: UserAccount[];
  departments?: string[];
  subDivisions?: Record<string, string[]>;
  regionals?: string[];
  positions?: string[];
  bankOptions?: string[];
  coaOptions?: string[];
  approvalMatrix?: ApprovalMatrixLayer[];
  divisionApprovalRules?: DivisionApprovalRule[];
  divisionStructure?: Record<string, DivisionStructureConfig>;
  subDivisionStructures?: Record<string, DivisionStructureConfig>;
  divisionVisibility?: DivisionVisibilitySettings;
  financeSlaSettings?: FinanceSlaSettings;
  perdinPolicy?: PerdinGradePolicy[];
  superAdminSettings?: SuperAdminSettings;
  pendingUserAccessChanges?: PendingUserAccessChange[];
  idleTimeoutMinutes?: number;
  updatedAt?: string;
}

let dbInstance: Firestore | null = null;

export function getFirebaseFirestore(): Firestore | null {
  if (dbInstance) return dbInstance;
  if (!FIREBASE_CONFIG.apiKey || !FIREBASE_CONFIG.projectId) return null;
  try {
    setLogLevel('silent');
    const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
    try {
      dbInstance = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true
      });
    } catch {
      dbInstance = getFirestore(app);
    }
    return dbInstance;
  } catch (err) {
    console.warn('Firebase init error:', err);
    return null;
  }
}

export function subscribeToCloudState(callbacks: {
  onStatusChange: (status: 'connected' | 'warning' | 'local', label: string) => void;
  onSystemUpdate: (data: SystemMasterPayload) => void;
  onExpensesUpdate: (expenses: Expense[]) => void;
}): () => void {
  const db = getFirebaseFirestore();
  if (!db) {
    callbacks.onStatusChange('local', 'Local Browser');
    return () => {};
  }

  callbacks.onStatusChange('connected', 'Firebase Cloud Aktif');

  const unsubSystem = onSnapshot(
    doc(db, 'raja_rasa_system', 'main_state'),
    (snap) => {
      callbacks.onStatusChange('connected', 'Firebase Cloud Aktif');
      if (!snap.exists()) return;
      const data = snap.data() as SystemMasterPayload;
      if (Array.isArray(data.users)) {
        data.users = data.users.map((u) => {
          const cloned = { ...u };
          ensureUserGranularPermissions(cloned);
          if ((cloned.name || '').toLowerCase().includes('asep munaji') && (cloned.position || '').toLowerCase().includes('staff')) {
            cloned.position = 'Manager';
            cloned.role = 'approver';
          }
          return cloned;
        });
      }
      if (Array.isArray(data.approvalMatrix)) {
        data.approvalMatrix = ensureFourLayerApprovalMatrix(data.approvalMatrix);
      }
      if (Array.isArray(data.divisionApprovalRules)) {
        data.divisionApprovalRules = normalizeDivisionApprovalRules(data.divisionApprovalRules, data.approvalMatrix);
      }
      callbacks.onSystemUpdate(data);
    },
    () => {
      callbacks.onStatusChange('warning', 'Mode Lokal (Offline)');
    }
  );

  const unsubExpenses = onSnapshot(
    collection(db, 'raja_rasa_expenses'),
    (snapshot) => {
      if (!snapshot.metadata.fromCache) {
        callbacks.onStatusChange('connected', 'Firebase Cloud Aktif');
      }
      // Hanya timpa data lokal jika Cloud sudah memiliki dokumen atau snapshot berasal dari server nyata
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const cloudExpenses: Expense[] = [];
      snapshot.forEach((docSnap) => {
        cloudExpenses.push(hydrateExpense({ ...(docSnap.data() as Expense), id: docSnap.id }));
      });
      cloudExpenses.sort((a, b) => {
        const keyA = `${a.date || ''} ${a.time || ''} ${a.formNumber || ''}`;
        const keyB = `${b.date || ''} ${b.time || ''} ${b.formNumber || ''}`;
        return keyB.localeCompare(keyA);
      });
      if (cloudExpenses.length > 0 || !snapshot.metadata.fromCache) {
        callbacks.onExpensesUpdate(cloudExpenses);
      }
    },
    () => {
      callbacks.onStatusChange('warning', 'Mode Lokal (Offline)');
    }
  );

  return () => {
    unsubSystem();
    unsubExpenses();
  };
}

export async function saveSystemStateToCloud(payload: SystemMasterPayload): Promise<void> {
  const db = getFirebaseFirestore();
  if (!db) return;
  try {
    const clean = JSON.parse(JSON.stringify({ ...payload, updatedAt: new Date().toISOString() }));
    await setDoc(doc(db, 'raja_rasa_system', 'main_state'), clean, { merge: true });
  } catch (err) {
    console.warn('Cloud system save skipped:', err);
  }
}

export async function saveExpenseToCloud(exp: Expense): Promise<{ ok: boolean; tooBig?: boolean }> {
  const db = getFirebaseFirestore();
  if (!db || !exp?.id) return { ok: false };
  try {
    const slim = slimExpenseForCloud(exp);
    if (estimateDocBytes(slim) > FIRESTORE_DOC_SAFE_BYTES) {
      const fitted = await fitExpenseForCloud(exp);
      if (!fitted) return { ok: false, tooBig: true };
    }
    const payload = JSON.parse(JSON.stringify(slimExpenseForCloud(exp)));
    await setDoc(doc(db, 'raja_rasa_expenses', exp.id), payload);
    return { ok: true };
  } catch (err) {
    console.warn('Cloud expense save skipped:', err);
    return { ok: false };
  }
}

export async function fetchAllCloudData(): Promise<{ system?: SystemMasterPayload; expenses?: Expense[]; offline?: boolean }> {
  const db = getFirebaseFirestore();
  if (!db) return { offline: true };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { offline: true };
  }
  try {
    const [sysDoc, expSnap] = await Promise.all([
      getDoc(doc(db, 'raja_rasa_system', 'main_state')),
      getDocs(collection(db, 'raja_rasa_expenses'))
    ]);

    const system = sysDoc.exists() ? (sysDoc.data() as SystemMasterPayload) : undefined;
    let expenses: Expense[] | undefined;
    if (!expSnap.empty) {
      expenses = [];
      expSnap.forEach((d) => {
        expenses!.push(hydrateExpense({ ...(d.data() as Expense), id: d.id }));
      });
      expenses.sort((a, b) => {
        const keyA = `${a.date || ''} ${a.time || ''} ${a.formNumber || ''}`;
        const keyB = `${b.date || ''} ${b.time || ''} ${b.formNumber || ''}`;
        return keyB.localeCompare(keyA);
      });
    }
    return { system, expenses };
  } catch {
    return { offline: true };
  }
}

export async function clearAllCloudExpenses(): Promise<void> {
  const db = getFirebaseFirestore();
  if (!db) return;
  try {
    const snap = await getDocs(collection(db, 'raja_rasa_expenses'));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.warn('Clear cloud expenses warning:', err);
  }
}
