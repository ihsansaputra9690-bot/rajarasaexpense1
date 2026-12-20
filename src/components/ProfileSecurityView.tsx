import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, ChevronDown, Eye, EyeOff, LogOut, Minus } from 'lucide-react';
import {
  NAV_MENU_MODULES,
  POLICY_MENU_MODULES,
  ROLE_PERMISSIONS,
  UNIT_TYPES,
  type UserAccount
} from '../types/expense';
import { getSuperAdminRole, getSuperAdminRoleLabel, isSuperAdmin } from '../utils/expenseLogic';
import type { DesktopPushPermission } from '../utils/notificationUtils';
import { StickySaveBar } from './MobilePrimitives';

interface ProfileSecurityViewProps {
  activeUser: UserAccount;
  allUsers: UserAccount[];
  allowedUnits: string[];
  cloudStatus?: { status: 'connected' | 'warning' | 'local'; label: string };
  desktopPushPermission?: DesktopPushPermission;
  idleTimeoutMinutes: number;
  onSavePin: (newPin: string, onSuccess?: () => void) => void;
  onShowToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onLogout: () => void;
}

const COMPACT_NAV_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  analytics: 'Analitik & Laporan',
  all: 'Daftar Pengajuan',
  approval: 'Antrian Approval',
  disbursement: 'Pencairan',
  'lpj-monitor': 'Antrian LPJ',
  profile: 'Profil & Ganti PIN'
};

const COMPACT_UNIT_LABELS: Record<string, string> = {
  'Pengajuan Dana': 'Pengajuan Dana',
  'Pengajuan Pengadaan Barang': 'Pengadaan Barang',
  'Pembayaran Supplier': 'Pembayaran Supplier',
  'Pengajuan Perjalanan Dinas': 'Perjalanan Dinas',
  'Pengajuan Snack Meeting': 'Snack Meeting'
};

const COMPACT_POLICY_LABELS: Record<string, string> = {
  users: 'Manajemen User & Akses',
  matrix: 'Limit Approval & LPJ',
  'perdin-policy': 'Limit SOP Perdin',
  can_verify_lpj: 'Eksekusi Verifikasi LPJ'
};

export const ProfileSecurityView: React.FC<ProfileSecurityViewProps> = ({
  activeUser,
  allUsers,
  allowedUnits,
  desktopPushPermission,
  idleTimeoutMinutes,
  onSavePin,
  onShowToast,
  onLogout
}) => {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touchedSubmit, setTouchedSubmit] = useState(false);
  const [openAccessGroup, setOpenAccessGroup] = useState<'units' | 'menus' | 'policies' | null>('units');

  const isPinDirty = newPin.length > 0 || confirmPin.length > 0;
  const resetPinForm = () => {
    setNewPin('');
    setConfirmPin('');
    setShowNew(false);
    setShowConfirm(false);
    setTouchedSubmit(false);
  };

  const initials =
    (activeUser.name || '?')
      .replace(/[^A-Za-z ]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?';

  const supervisor = activeUser.directSupervisorId
    ? allUsers.find((u) => u.id === activeUser.directSupervisorId)
    : undefined;

  const roleMeta = ROLE_PERMISSIONS[activeUser.role] || ROLE_PERMISSIONS.staff;
  const saRole = getSuperAdminRole(activeUser);
  const notifActive = desktopPushPermission === 'granted';

  const trimmedPin = newPin.trim();
  const trimmedConfirm = confirmPin.trim();

  // 3-segment PIN strength indicator
  let strengthScore = 0;
  let strengthLabel = 'Kekuatan PIN';
  if (trimmedPin.length > 0) {
    if (trimmedPin.length < 4) {
      strengthScore = 1;
      strengthLabel = 'Lemah · minimal 4 karakter';
    } else if (trimmedPin.length < 6) {
      strengthScore = 2;
      strengthLabel = 'Cukup kuat';
    } else {
      strengthScore = 3;
      strengthLabel = 'Kuat';
    }
  }

  const pinError =
    (touchedSubmit || newPin.length > 0) && trimmedPin.length > 0 && trimmedPin.length < 4
      ? 'PIN baru minimal 4 karakter.'
      : touchedSubmit && trimmedPin.length === 0
        ? 'PIN baru wajib diisi.'
        : '';

  const confirmError =
    (touchedSubmit || confirmPin.length > 0) && trimmedConfirm.length > 0 && trimmedPin !== trimmedConfirm
      ? 'Konfirmasi PIN tidak cocok.'
      : touchedSubmit && trimmedConfirm.length === 0
        ? 'Konfirmasi PIN wajib diisi.'
        : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouchedSubmit(true);
    if (trimmedPin.length < 4) {
      onShowToast('PIN / Password baru minimal 4 karakter.', 'error');
      return;
    }
    if (trimmedPin !== trimmedConfirm) {
      onShowToast('Konfirmasi PIN baru tidak cocok.', 'error');
      return;
    }
    onSavePin(trimmedPin, () => {
      setNewPin('');
      setConfirmPin('');
      setShowNew(false);
      setShowConfirm(false);
      setTouchedSubmit(false);
    });
  };

  const accessGroups = [
    {
      id: 'units' as const,
      title: 'Unit pengajuan',
      items: UNIT_TYPES.map((u) => ({
        key: u,
        label: COMPACT_UNIT_LABELS[u] || u,
        active: allowedUnits.includes(u)
      }))
    },
    {
      id: 'menus' as const,
      title: 'Menu',
      items: NAV_MENU_MODULES.map((m) => ({
        key: m.id,
        label: COMPACT_NAV_LABELS[m.id] || m.label,
        active:
          m.id === 'disbursement'
            ? (activeUser.allowedNavMenus || []).includes('disbursement')
            : isSuperAdmin(activeUser) ||
              (activeUser.allowedNavMenus || []).includes(m.id) ||
              m.id === 'profile'
      }))
    },
    {
      id: 'policies' as const,
      title: 'Kebijakan & verifikasi',
      items: POLICY_MENU_MODULES.map((m) => ({
        key: m.id,
        label: COMPACT_POLICY_LABELS[m.id] || m.label,
        active:
          (isSuperAdmin(activeUser) && m.id !== 'can_verify_lpj') ||
          (activeUser.allowedPolicyMenus || []).includes(m.id)
      }))
    }
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Profile Summary Card */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="xl:col-span-7 bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-14 h-14 rounded-[var(--radius-card)] bg-brand-soft border border-danger-border/60 text-brand-text flex items-center justify-center text-lg font-extrabold tracking-tight shrink-0">
                {initials}
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-extrabold text-ink tracking-tight truncate">
                  {activeUser.name}
                </h2>
                <p className="text-xs text-ink-muted truncate">
                  {activeUser.position} · {activeUser.department}
                  {activeUser.subDivision ? ` (${activeUser.subDivision})` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-xs font-medium text-ink-muted">
                    {roleMeta.label}
                  </span>
                  {isSuperAdmin(activeUser) && (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
                        saRole === 'releaser'
                          ? 'bg-success-bg border-success-border text-success-text'
                          : 'bg-info-bg border-info-border text-info-text'
                      }`}
                    >
                      {getSuperAdminRoleLabel(saRole)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${
                notifActive
                  ? 'bg-success-bg border-success-border text-success-text'
                  : 'bg-surface-hover border-line text-ink-muted'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  notifActive ? 'bg-success' : 'bg-ink-muted'
                }`}
              />
              {notifActive ? 'Notifikasi aktif' : 'Notifikasi tidak aktif'}
            </span>
          </div>

          {/* Mobile (<640px) account info as label-value rows */}
          <dl className="sm:hidden divide-y divide-line border-y border-line text-sm">
            <div className="py-2.5 flex flex-col gap-0.5">
              <dt className="text-xs font-medium text-ink-muted">Email login perusahaan</dt>
              <dd className="font-semibold text-ink break-all">{activeUser.email}</dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-3">
              <dt className="text-xs font-medium text-ink-muted shrink-0">Departemen / divisi</dt>
              <dd className="font-semibold text-ink text-right">{activeUser.department}</dd>
            </div>
            <div className="py-2.5 flex flex-col gap-0.5">
              <dt className="text-xs font-medium text-ink-muted">Atasan langsung (Layer 1)</dt>
              <dd className="font-semibold text-ink">
                {supervisor ? `${supervisor.name} (${supervisor.position})` : 'Otomatis SPV / Manager Divisi'}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-3">
              <dt className="text-xs font-medium text-ink-muted shrink-0">Logout otomatis</dt>
              <dd className="font-semibold text-ink text-right tabular-nums">
                {idleTimeoutMinutes > 0 ? `${idleTimeoutMinutes} menit tidak aktif` : 'Nonaktif'}
              </dd>
            </div>
            <div className="py-2.5 flex items-start justify-between gap-3">
              <dt className="text-xs font-medium text-ink-muted shrink-0">Cakupan unit</dt>
              <dd className="font-semibold text-ink text-right tabular-nums">
                {allowedUnits.length === UNIT_TYPES.length
                  ? `Semua unit (${UNIT_TYPES.length})`
                  : `${allowedUnits.length} unit usaha`}
              </dd>
            </div>
          </dl>

          {/* Tablet & Desktop (>=640px) account info 2x2 grid */}
          <div className="hidden sm:grid sm:grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1">
              <div className="text-xs font-medium text-ink-muted">
                Email login perusahaan
              </div>
              <div className="text-xs sm:text-sm font-bold text-ink truncate">
                {activeUser.email}
              </div>
            </div>

            <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1">
              <div className="text-xs font-medium text-ink-muted">
                Departemen / divisi
              </div>
              <div className="text-xs sm:text-sm font-bold text-ink truncate">
                {activeUser.department}
              </div>
            </div>

            <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1">
              <div className="text-xs font-medium text-ink-muted">
                Atasan langsung (Layer 1)
              </div>
              <div className="text-xs sm:text-sm font-bold text-ink truncate">
                {supervisor ? `${supervisor.name} (${supervisor.position})` : 'Otomatis SPV / Manager Divisi'}
              </div>
            </div>

            <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1">
              <div className="text-xs font-medium text-ink-muted">
                Logout otomatis
              </div>
              <div className="text-xs sm:text-sm font-bold text-ink">
                {idleTimeoutMinutes > 0 ? `${idleTimeoutMinutes} menit tidak aktif` : 'Nonaktif'}
              </div>
            </div>
          </div>

          <div className="hidden sm:flex pt-4 border-t border-line flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-ink-muted">
              Cakupan unit pengajuan:{' '}
              <span className="font-bold text-ink">
                {allowedUnits.length === UNIT_TYPES.length ? `Semua unit usaha (${UNIT_TYPES.length})` : `${allowedUnits.length} unit usaha`}
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink transition-colors cursor-pointer"
            >
              Keluar dari sesi ini
            </button>
          </div>
        </motion.div>

        {/* Change PIN Card */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.04 }}
          className="xl:col-span-5 bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 flex flex-col justify-between space-y-4 sm:space-y-5"
        >
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-ink">Ganti PIN</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Perbarui PIN secara berkala untuk menjaga keamanan otorisasi dan pengajuan.
              </p>
            </div>

            <form id="profile-pin-form" onSubmit={handleSubmit} noValidate className="space-y-3.5">
              <div>
                <label htmlFor="profile-new-pin" className="block text-xs font-semibold text-ink mb-1.5">
                  PIN baru <span className="text-danger-text">*</span>
                </label>
                <div className="relative">
                  <input
                    id="profile-new-pin"
                    type={showNew ? 'text' : 'password'}
                    inputMode="numeric"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className={`w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 pr-12 sm:pr-10 rounded-[var(--radius-control)] border ${
                      pinError
                        ? 'border-danger-border focus:border-danger'
                        : 'border-line focus:border-brand'
                    } bg-surface text-base sm:text-sm text-ink placeholder:text-ink-muted/70 outline-none transition-colors`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Sembunyikan PIN baru' : 'Tampilkan PIN baru'}
                    className="absolute inset-y-0 right-0 min-w-[44px] sm:min-w-0 px-3 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* 3-segment strength bar */}
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 2, 3].map((seg) => {
                      const active = strengthScore >= seg;
                      const barCls = !active
                        ? 'bg-surface-hover'
                        : strengthScore === 1
                          ? 'bg-danger'
                          : strengthScore === 2
                            ? 'bg-warning'
                            : 'bg-success';
                      return <div key={seg} className={`h-1 rounded-full transition-colors ${barCls}`} />;
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-ink-muted">{strengthLabel}</span>
                    {pinError && <span className="text-danger-text font-medium">{pinError}</span>}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="profile-confirm-pin" className="block text-xs font-semibold text-ink mb-1.5">
                  Konfirmasi PIN baru <span className="text-danger-text">*</span>
                </label>
                <div className="relative">
                  <input
                    id="profile-confirm-pin"
                    type={showConfirm ? 'text' : 'password'}
                    inputMode="numeric"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Ulangi PIN baru"
                    className={`w-full min-h-[44px] sm:min-h-0 px-3.5 py-2.5 pr-12 sm:pr-10 rounded-[var(--radius-control)] border ${
                      confirmError
                        ? 'border-danger-border focus:border-danger'
                        : 'border-line focus:border-brand'
                    } bg-surface text-base sm:text-sm text-ink placeholder:text-ink-muted/70 outline-none transition-colors`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Sembunyikan konfirmasi PIN' : 'Tampilkan konfirmasi PIN'}
                    className="absolute inset-y-0 right-0 min-w-[44px] sm:min-w-0 px-3 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmError && (
                  <p className="text-xs font-medium text-danger-text mt-1">{confirmError}</p>
                )}
              </div>

              <button
                type="submit"
                className={`${isPinDirty ? 'hidden sm:block' : 'block'} w-full min-h-[44px] sm:min-h-0 py-2.5 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-sm sm:text-sm font-semibold cursor-pointer transition-colors`}
              >
                Simpan PIN baru
              </button>
            </form>
          </div>

          <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs text-ink-muted leading-relaxed">
            Perubahan PIN akan meminta konfirmasi keamanan sebelum disimpan ke akun Anda.
          </div>
        </motion.div>
      </div>

      {/* Permissions Overview */}
      <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-3 sm:space-y-4">
        <h3 className="text-base font-bold text-ink">Hak akses akun</h3>

        {/* Mobile (<640px) accordion per group with plain-text rows */}
        <div className="sm:hidden divide-y divide-line border border-line rounded-[var(--radius-control)] overflow-hidden">
          {accessGroups.map((group) => {
            const activeCount = group.items.filter((i) => i.active).length;
            const expanded = openAccessGroup === group.id;
            return (
              <div key={group.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenAccessGroup(expanded ? null : group.id)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 bg-surface-muted flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink">{group.title}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {activeCount} dari {group.items.length} aktif
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <ul className="divide-y divide-line bg-surface px-3.5">
                    {group.items.map((item) => (
                      <li
                        key={item.key}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <span className={item.active ? 'font-medium text-ink' : 'text-ink-muted'}>
                          {item.label}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                            item.active ? 'text-success-text' : 'text-ink-muted'
                          }`}
                        >
                          {item.active ? (
                            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{item.active ? 'Aktif' : 'Nonaktif'}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {/* Tablet & Desktop (>=640px) 3-column chips overview */}
        <div className="hidden sm:grid sm:grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-3">
            <div className="text-xs font-semibold text-ink-muted">
              Unit pengajuan
            </div>
            <div className="flex flex-wrap gap-2">
              {UNIT_TYPES.map((u) => {
                const active = allowedUnits.includes(u);
                return (
                  <span
                    key={u}
                    className={`inline-flex items-center px-2.5 py-1 rounded-[var(--radius-control)] border text-xs font-semibold ${
                      active
                        ? 'bg-info-bg border-info-border text-info-text'
                        : 'bg-surface border-line text-ink-muted/70'
                    }`}
                  >
                    {COMPACT_UNIT_LABELS[u] || u}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-3">
            <div className="text-xs font-semibold text-ink-muted">
              Menu
            </div>
            <div className="flex flex-wrap gap-2">
              {NAV_MENU_MODULES.map((m) => {
                const active =
                  m.id === 'disbursement'
                    ? (activeUser.allowedNavMenus || []).includes('disbursement')
                    : isSuperAdmin(activeUser) ||
                      (activeUser.allowedNavMenus || []).includes(m.id) ||
                      m.id === 'profile';
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center px-2.5 py-1 rounded-[var(--radius-control)] border text-xs font-semibold ${
                      active
                        ? 'bg-info-bg border-info-border text-info-text'
                        : 'bg-surface border-line text-ink-muted/70'
                    }`}
                  >
                    {COMPACT_NAV_LABELS[m.id] || m.label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-3">
            <div className="text-xs font-semibold text-ink-muted">
              Kebijakan &amp; verifikasi
            </div>
            <div className="flex flex-wrap gap-2">
              {POLICY_MENU_MODULES.map((m) => {
                const active =
                  (isSuperAdmin(activeUser) && m.id !== 'can_verify_lpj') ||
                  (activeUser.allowedPolicyMenus || []).includes(m.id);
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center px-2.5 py-1 rounded-[var(--radius-control)] border text-xs font-semibold ${
                      active
                        ? 'bg-info-bg border-info-border text-info-text'
                        : 'bg-surface border-line text-ink-muted/70'
                    }`}
                  >
                    {COMPACT_POLICY_LABELS[m.id] || m.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile (<640px) Logout button at bottom (with confirmation handled by App) */}
      <div className="sm:hidden">
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[48px] px-4 rounded-[var(--radius-card)] border border-danger-border bg-surface hover:bg-danger-bg text-sm font-semibold text-danger-text inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar dari sesi ini</span>
        </button>
      </div>

      {/* Mobile (<640px) Sticky Save Bar (visible only while editing PIN, keyboard-safe) */}
      <StickySaveBar
        visible={isPinDirty}
        isDirty={isPinDirty}
        dirtyLabel="PIN baru siap disimpan"
        saveLabel="Simpan PIN baru"
        cancelLabel="Batal"
        formId="profile-pin-form"
        onCancel={resetPinForm}
      />
    </div>
  );
};
