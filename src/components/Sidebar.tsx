import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Banknote,
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  Coffee,
  FileText,
  Folder,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  PanelLeftClose,
  PieChart,
  Plane,
  ShieldCheck,
  Truck,
  UserCircle2,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { DkriukChickenMark } from './DkriukLogo';
import { Badge } from './ui';
import { PWAInstallButton } from './PWAInstallButton';
import {
  NAV_MENU_MODULES,
  POLICY_MENU_MODULES,
  type NavTabId,
  type UserAccount
} from '../types/expense';
import { isSuperAdmin } from '../utils/expenseLogic';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavTabId;
  isCreateActive?: boolean;
  onSelectTab: (tab: NavTabId) => void;
  activeUnit: string;
  onChangeUnit: (unit: string) => void;
  allowedUnits: string[];
  activeUser: UserAccount;
  counts: {
    all: number;
    pending: number;
    approvalQueue?: number;
    ready: number;
    lpjPending: number;
    userAccessPending?: number;
  };
  onLogout: () => void;
  desktopHidden?: boolean;
  onToggleDesktopHidden?: () => void;
}

const NAV_ICONS: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard className="w-[18px] h-[18px] shrink-0" />,
  analytics: <PieChart className="w-[18px] h-[18px] shrink-0" />,
  all: <FileText className="w-[18px] h-[18px] shrink-0" />,
  approval: <CheckSquare className="w-[18px] h-[18px] shrink-0" />,
  disbursement: <Banknote className="w-[18px] h-[18px] shrink-0" />,
  'lpj-monitor': <ClipboardCheck className="w-[18px] h-[18px] shrink-0" />,
  reports: <BarChart3 className="w-[18px] h-[18px] shrink-0" />,
  profile: <UserCircle2 className="w-[18px] h-[18px] shrink-0" />
};

const POLICY_ICONS: Record<string, React.ReactNode> = {
  users: <Users className="w-[18px] h-[18px] shrink-0" />,
  matrix: <ShieldCheck className="w-[18px] h-[18px] shrink-0" />,
  'perdin-policy': <Plane className="w-[18px] h-[18px] shrink-0" />
};

const UNIT_ICONS: Record<string, React.ReactNode> = {
  ALL: <Layers className="w-4 h-4 shrink-0" />,
  'Pengajuan Dana': <Wallet className="w-4 h-4 shrink-0" />,
  'Pengajuan Pengadaan Barang': <Package className="w-4 h-4 shrink-0" />,
  'Pembayaran Supplier': <Truck className="w-4 h-4 shrink-0" />,
  'Pengajuan Perjalanan Dinas': <Plane className="w-4 h-4 shrink-0" />,
  'Pengajuan Snack Meeting': <Coffee className="w-4 h-4 shrink-0" />
};

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  activeTab,
  isCreateActive = false,
  onSelectTab,
  activeUnit,
  onChangeUnit,
  allowedUnits,
  activeUser,
  counts,
  onLogout,
  desktopHidden = false,
  onToggleDesktopHidden
}) => {
  const userIsSuperAdmin = isSuperAdmin(activeUser);
  const allowedNav = activeUser.allowedNavMenus || [];
  const allowedPolicy = activeUser.allowedPolicyMenus || [];
  const sidebarPolicies = POLICY_MENU_MODULES.filter(
    (m) => m.id !== 'can_verify_lpj' && (userIsSuperAdmin || allowedPolicy.includes(m.id))
  );

  const getNavBadge = (id: string) => {
    if (id === 'all') return counts.all;
    if (id === 'approval') return counts.approvalQueue ?? counts.pending;
    if (id === 'disbursement') return counts.ready;
    if (id === 'lpj-monitor') return counts.lpjPending;
    return null;
  };

  const navItemClass = (active: boolean) =>
    `relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] text-sm text-left transition-colors duration-150 cursor-pointer ${
      active
        ? 'bg-brand-soft text-brand-text font-semibold'
        : 'text-ink-muted font-medium hover:bg-surface-hover hover:text-ink'
    }`;

  const unitItemClass = (active: boolean) =>
    `relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-control)] text-sm text-left transition-colors duration-150 cursor-pointer ${
      active
        ? 'bg-surface-hover text-ink font-semibold'
        : 'text-ink-muted font-medium hover:bg-surface-hover hover:text-ink'
    }`;

  return (
    <>
      {open && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/50 z-40 lg:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-[100dvh] w-72 lg:w-[264px] bg-surface text-ink flex flex-col justify-between transition-transform duration-200 ${
          open ? 'translate-x-0' : '-translate-x-full'
        } ${desktopHidden ? 'lg:hidden' : 'lg:translate-x-0'} border-r border-line shrink-0`}
      >
        <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-line bg-surface shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[var(--radius-control)] bg-brand flex items-center justify-center shrink-0 overflow-hidden">
              <DkriukChickenMark className="w-6 h-6" />
            </div>
            <div className="flex flex-col leading-none min-w-0">
              <span className="text-xs font-semibold text-brand-text truncate">
                Raja Rasa
              </span>
              <span className="text-base font-bold text-ink tracking-tight leading-tight truncate">
                Expense
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onToggleDesktopHidden && (
              <button
                type="button"
                onClick={onToggleDesktopHidden}
                title="Sembunyikan Sidebar"
                aria-label="Sembunyikan Sidebar"
                className="hidden lg:inline-flex text-ink-muted hover:text-ink p-1.5 rounded-[var(--radius-control)] hover:bg-surface-hover cursor-pointer shrink-0 transition-colors"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Menu"
              className="lg:hidden text-ink-muted hover:text-ink p-1.5 rounded-[var(--radius-control)] hover:bg-surface-hover cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          <nav className="px-3 pt-3 space-y-0.5" aria-label="Menu Utama">
            <p className="px-3 pt-1 pb-1.5 text-xs font-semibold text-ink-muted">Menu</p>
            {NAV_MENU_MODULES.filter((m) =>
              m.id === 'disbursement'
                ? allowedNav.includes('disbursement')
                : userIsSuperAdmin || m.id === 'profile' || allowedNav.includes(m.id)
            ).map((mod) => {
              const active = !isCreateActive && activeTab === mod.id;
              const badge = getNavBadge(mod.id);
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(mod.id as NavTabId);
                    onClose();
                  }}
                  className={navItemClass(active)}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-nav"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-[var(--radius-control)] bg-brand-soft"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    {NAV_ICONS[mod.id]}
                    <span className="truncate">{mod.label}</span>
                  </span>
                  {badge !== null && (
                    <span
                      className={`relative z-10 ml-2 text-xs tabular-nums font-semibold shrink-0 ${
                        active ? 'text-brand-text' : 'text-ink-muted'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="px-3 pt-4 pb-1 mt-3 border-t border-line">
            <p className="px-3 pt-1 pb-1.5 text-xs font-semibold text-ink-muted">Unit Pengajuan</p>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeUnit('ALL');
                  onClose();
                }}
                className={unitItemClass(activeUnit === 'ALL')}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {UNIT_ICONS.ALL}
                  <span className="truncate">Semua Unit Akses</span>
                </span>
              </button>

              {allowedUnits.map((unit) => {
                const active = activeUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => {
                      onChangeUnit(unit);
                      onClose();
                    }}
                    title={unit}
                    className={unitItemClass(active)}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {UNIT_ICONS[unit] || <Folder className="w-4 h-4 shrink-0" />}
                      <span className="truncate">{unit}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {sidebarPolicies.length > 0 && (
            <nav className="px-3 space-y-0.5 border-t border-line mt-3 pt-3 pb-4" aria-label="Kebijakan & Pengaturan">
              <p className="px-3 pt-1 pb-1.5 text-xs font-semibold text-ink-muted">Kebijakan &amp; Pengaturan</p>
              {sidebarPolicies.map((mod) => {
                const active = !isCreateActive && activeTab === mod.id;
                const policyBadge = mod.id === 'users' ? counts.userAccessPending || 0 : 0;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(mod.id as NavTabId);
                      onClose();
                    }}
                    className={navItemClass(active)}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {POLICY_ICONS[mod.id]}
                      <span className="truncate">{mod.label}</span>
                    </span>
                    <Badge variant="action-count" count={policyBadge}>
                      {policyBadge}
                    </Badge>
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        <div className="p-3 border-t border-line bg-surface-muted shrink-0 pb-6 lg:pb-3 space-y-2">
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={onLogout}
            className="group w-full px-3 py-2.5 rounded-[var(--radius-control)] bg-surface border border-line hover:border-danger-border hover:bg-danger-bg transition-colors duration-150 flex items-center justify-between gap-2.5 cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[var(--radius-control)] bg-danger-bg text-danger-text flex items-center justify-center shrink-0 transition-colors">
                <LogOut className="w-4 h-4" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-sm font-semibold text-ink group-hover:text-danger-text transition-colors">
                  Log Out
                </div>
                <div className="text-xs text-ink-muted truncate">
                  {activeUser.name}
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-danger-text transition-colors shrink-0" />
          </button>
        </div>
      </aside>
    </>
  );
};
