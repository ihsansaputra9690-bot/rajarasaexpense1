import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  LogOut,
  Moon,
  PieChart,
  Plane,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCircle2,
  Users,
  X
} from 'lucide-react';
import {
  NAV_MENU_MODULES,
  POLICY_MENU_MODULES,
  type NavTabId,
  type UserAccount
} from '../types/expense';
import { isSuperAdmin } from '../utils/expenseLogic';
import { Badge } from './ui';
import { PWAInstallButton } from './PWAInstallButton';

interface MobileMoreSheetProps {
  open: boolean;
  onClose: () => void;
  activeUser: UserAccount;
  isDark: boolean;
  isRefreshing: boolean;
  showExportButtons: boolean;
  exportCount: number;
  isExportingPackage: boolean;
  counts: {
    all: number;
    pending: number;
    ready: number;
    lpjPending: number;
    userAccessPending?: number;
  };
  onToggleTheme: () => void;
  onRefreshCloud: () => void;
  onExportExcel?: () => void;
  onExportPackage?: () => void;
  onSelectTab: (tab: NavTabId) => void;
  onLogout: () => void;
}

const EXTRA_NAV_ICONS: Record<string, React.ReactNode> = {
  analytics: <PieChart className="w-[18px] h-[18px] text-ink-muted shrink-0" />,
  disbursement: <Banknote className="w-[18px] h-[18px] text-ink-muted shrink-0" />,
  'lpj-monitor': <ClipboardCheck className="w-[18px] h-[18px] text-ink-muted shrink-0" />
};

const POLICY_ICONS: Record<string, React.ReactNode> = {
  users: <Users className="w-[18px] h-[18px] text-ink-muted shrink-0" />,
  matrix: <ShieldCheck className="w-[18px] h-[18px] text-ink-muted shrink-0" />,
  'perdin-policy': <Plane className="w-[18px] h-[18px] text-ink-muted shrink-0" />
};

export const MobileMoreSheet: React.FC<MobileMoreSheetProps> = ({
  open,
  onClose,
  activeUser,
  isDark,
  isRefreshing,
  showExportButtons,
  exportCount,
  isExportingPackage,
  counts,
  onToggleTheme,
  onRefreshCloud,
  onExportExcel,
  onExportPackage,
  onSelectTab,
  onLogout
}) => {
  const userIsSuperAdmin = isSuperAdmin(activeUser);
  const allowedNav = activeUser.allowedNavMenus || [];
  const allowedPolicy = activeUser.allowedPolicyMenus || [];

  const extraNavModules = NAV_MENU_MODULES.filter(
    (m) =>
      (m.id === 'analytics' || m.id === 'disbursement' || m.id === 'lpj-monitor') &&
      (m.id === 'disbursement' ? allowedNav.includes('disbursement') : userIsSuperAdmin || allowedNav.includes(m.id))
  );

  const policyModules = POLICY_MENU_MODULES.filter(
    (m) => m.id !== 'can_verify_lpj' && (userIsSuperAdmin || allowedPolicy.includes(m.id))
  );

  const initials =
    (activeUser.name || '?')
      .replace(/[^A-Za-z ]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?';

  const rowClass =
    'w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-hover active:bg-surface-hover transition-colors cursor-pointer';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="sm:hidden fixed inset-0 z-[100] bg-slate-950/55 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Lainnya"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] rounded-t-[var(--radius-modal)] bg-surface border-t border-line flex flex-col overflow-hidden pb-safe"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-line-strong" />
            </div>

            <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-brand-soft text-brand-text font-bold text-sm flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-bold text-ink truncate">{activeUser.name}</div>
                  <div className="text-xs text-ink-muted truncate">
                    {activeUser.position} · {activeUser.department}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Menu Lainnya"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-line">
              {/* Primary required mobile actions */}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('profile');
                    onClose();
                  }}
                  className={rowClass}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <UserCircle2 className="w-[18px] h-[18px] text-ink-muted shrink-0" />
                    <span className="text-sm font-medium text-ink">Profil &amp; Ganti PIN</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  className={rowClass}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {isDark ? (
                      <Sun className="w-[18px] h-[18px] text-warning-text shrink-0" />
                    ) : (
                      <Moon className="w-[18px] h-[18px] text-ink-muted shrink-0" />
                    )}
                    <span className="text-sm font-medium text-ink">Mode Gelap</span>
                  </span>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      isDark ? 'bg-brand justify-end' : 'bg-line-strong justify-start'
                    }`}
                    aria-hidden="true"
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isRefreshing}
                  onClick={() => {
                    onRefreshCloud();
                    onClose();
                  }}
                  className={`${rowClass} disabled:opacity-50`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <RefreshCw className={`w-[18px] h-[18px] text-ink-muted shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span className="text-sm font-medium text-ink">Segarkan Data Server</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                </button>
              </div>

              {/* Ekspor */}
              {showExportButtons && (onExportExcel || onExportPackage) && (
                <div>
                  <p className="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted">Ekspor</p>
                  {onExportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        onExportExcel();
                        onClose();
                      }}
                      className={rowClass}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <FileSpreadsheet className="w-[18px] h-[18px] text-success-text shrink-0" />
                        <span className="text-sm font-medium text-ink truncate">
                          Export Excel (.xlsx)
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-ink-muted tabular-nums shrink-0">
                        {exportCount} data
                      </span>
                    </button>
                  )}
                  {onExportPackage && (
                    <button
                      type="button"
                      disabled={isExportingPackage}
                      onClick={() => {
                        onExportPackage();
                        onClose();
                      }}
                      className={`${rowClass} disabled:opacity-50`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Download className="w-[18px] h-[18px] text-info-text shrink-0" />
                        <span className="text-sm font-medium text-ink truncate">
                          {isExportingPackage ? 'Menyiapkan Paket ZIP...' : 'Export Paket (+Lampiran ZIP)'}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                    </button>
                  )}
                </div>
              )}

              {/* Menu Lainnya (non-bottom-nav modules) */}
              {extraNavModules.length > 0 && (
                <div>
                  <p className="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted">Menu Lainnya</p>
                  {extraNavModules.map((mod) => {
                    const count =
                      mod.id === 'disbursement'
                        ? counts.ready
                        : mod.id === 'lpj-monitor'
                          ? counts.lpjPending
                          : null;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(mod.id as NavTabId);
                          onClose();
                        }}
                        className={rowClass}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {EXTRA_NAV_ICONS[mod.id]}
                          <span className="text-sm font-medium text-ink truncate">{mod.label}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          {count !== null && count > 0 && (
                            <span className="text-xs font-semibold text-ink-muted tabular-nums">
                              {count}
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-ink-muted" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Kebijakan & Pengaturan */}
              {policyModules.length > 0 && (
                <div>
                  <p className="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted">Kebijakan &amp; Pengaturan</p>
                  {policyModules.map((mod) => {
                    const pendingBadge = mod.id === 'users' ? counts.userAccessPending || 0 : 0;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(mod.id as NavTabId);
                          onClose();
                        }}
                        className={rowClass}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {POLICY_ICONS[mod.id]}
                          <span className="text-sm font-medium text-ink truncate">{mod.label}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <Badge variant="action-count" count={pendingBadge}>
                            {pendingBadge}
                          </Badge>
                          <ChevronRight className="w-4 h-4 text-ink-muted" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* PWA install + Log Out */}
              <div className="p-4 space-y-2.5 bg-surface-muted">
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-[var(--radius-control)] bg-surface border border-danger-border text-danger-text hover:bg-danger-bg active:bg-danger-bg transition-colors flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
