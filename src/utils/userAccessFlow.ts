import type {
  PendingUserAccessChange,
  SuperAdminSettings,
  UpdateUserBatchPayload,
  UserAccessChangeAction,
  UserAccount
} from '../types/expense';
import {
  applyUserAccessChange,
  getChangedUserBatchFields,
  mustQueueUserAccessChange
} from './expenseLogic';

export interface UserAccessDispatchRequest {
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
}

export interface UserBatchDispatchResult extends UserAccessDispatchRequest {
  payload: UpdateUserBatchPayload;
  changedFields: string[];
}

export function buildUserBatchDispatchInput(params: {
  targetUser: UserAccount;
  userId: string;
  patch: Partial<UserAccount>;
}): UserBatchDispatchResult {
  const { targetUser, userId, patch } = params;
  const changedFields = getChangedUserBatchFields(targetUser, patch);
  const payload: UpdateUserBatchPayload = { userId, updates: patch };
  const hasEmailOrPinChange = changedFields.includes('Email') || changedFields.includes('Reset PIN');

  return {
    action: 'UPDATE_USER_BATCH',
    summary: `Perbarui Akun & Hak Akses ${targetUser.name} (${changedFields.join(', ') || 'Detail'})`,
    targetUserId: targetUser.id,
    targetUserName: targetUser.name,
    payload,
    changedFields,
    confirmTitle: `Simpan Perubahan Akun ${targetUser.name}?`,
    confirmDescription:
      'Seluruh perubahan profil, jabatan, supervisor, dan hak akses akan diterapkan sekaligus.',
    confirmLabel: 'Ya, Simpan Perubahan',
    variant: changedFields.includes('Reset PIN') ? 'warning' : 'info',
    summaryItems: [
      { label: 'Karyawan', value: `${patch.name || targetUser.name} (${patch.email || targetUser.email})` },
      { label: 'Jabatan & Divisi', value: `${patch.position || targetUser.position} · ${patch.department || targetUser.department}` },
      { label: 'Bagian Diubah', value: changedFields.join(', ') || 'Pengaturan Akun', highlight: true }
    ],
    warnings: hasEmailOrPinChange
      ? ['Perubahan email login atau reset PIN langsung berlaku setelah aktif/di-release.']
      : undefined,
    directSuccessMessage: `Perubahan akun ${targetUser.name} berhasil disimpan.`
  };
}

export function runUserAccessDispatchConfirm(params: {
  users: UserAccount[];
  superAdminSettings: SuperAdminSettings;
  pendingUserAccessChanges: PendingUserAccessChange[];
  actor: UserAccount;
  request: Pick<
    UserAccessDispatchRequest,
    'action' | 'summary' | 'targetUserId' | 'targetUserName' | 'payload' | 'directSuccessMessage'
  >;
  nowStr: string;
  pendingId?: string;
}):
  | {
      ok: false;
      error: string;
      toastType: 'error';
      toastMessage: string;
    }
  | {
      ok: true;
      queued: true;
      pendingItem: PendingUserAccessChange;
      pendingUserAccessChanges: PendingUserAccessChange[];
      users: UserAccount[];
      superAdminSettings: SuperAdminSettings;
      toastType: 'info';
      toastMessage: string;
    }
  | {
      ok: true;
      queued: false;
      users: UserAccount[];
      superAdminSettings: SuperAdminSettings;
      pendingUserAccessChanges: PendingUserAccessChange[];
      changedFields?: string[];
      toastType: 'success';
      toastMessage: string;
    } {
  const { users, superAdminSettings, pendingUserAccessChanges, actor, request, nowStr } = params;
  const validation = applyUserAccessChange({
    users,
    superAdminSettings,
    action: request.action,
    payload: request.payload
  });
  if (!validation.ok) {
    const errMsg = validation.error || 'Gagal menyimpan perubahan.';
    return { ok: false, error: errMsg, toastType: 'error', toastMessage: errMsg };
  }

  const willQueue = mustQueueUserAccessChange(actor, superAdminSettings, users);
  if (willQueue) {
    const pendingItem: PendingUserAccessChange = {
      id: params.pendingId || `UAC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action: request.action,
      summary: request.summary,
      targetUserId: request.targetUserId,
      targetUserName: request.targetUserName,
      payload: request.payload,
      makerUserId: actor.id,
      makerName: actor.name,
      createdAt: nowStr,
      status: 'Pending'
    };
    return {
      ok: true,
      queued: true,
      pendingItem,
      pendingUserAccessChanges: [pendingItem, ...(pendingUserAccessChanges || [])],
      users,
      superAdminSettings,
      toastType: 'info',
      toastMessage: 'Pengajuan perubahan hak akses dikirim ke Super Admin Releaser untuk di-release.'
    };
  }

  return {
    ok: true,
    queued: false,
    users: validation.users,
    superAdminSettings: validation.superAdminSettings,
    pendingUserAccessChanges,
    changedFields: validation.changedFields,
    toastType: 'success',
    toastMessage: request.directSuccessMessage
  };
}
