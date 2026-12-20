import React from 'react';
import { CheckSquare, FileText, LayoutDashboard, Menu, MoreHorizontal, Plus } from 'lucide-react';
import type { NavTabId } from '../types/expense';

interface MobileBottomNavProps {
  activeTab: NavTabId;
  isCreateActive?: boolean;
  pendingCount: number;
  canCreate?: boolean;
  onSelectTab: (tab: NavTabId) => void;
  onOpenCreate: () => void;
  onOpenMenu: () => void;
  onOpenMore?: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  isCreateActive = false,
  pendingCount,
  canCreate = true,
  onSelectTab,
  onOpenCreate,
  onOpenMenu,
  onOpenMore
}) => {
  return (
    <nav
      aria-label="Navigasi Mobile"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line pb-safe transition-colors"
    >
      <div className="grid grid-cols-5 items-center h-16 sm:h-14 px-1">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold cursor-pointer ${
            !isCreateActive && activeTab === 'dashboard' ? 'text-brand-text' : 'text-ink-muted'
          }`}
        >
          <LayoutDashboard className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('all')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold cursor-pointer ${
            !isCreateActive && activeTab === 'all' ? 'text-brand-text' : 'text-ink-muted'
          }`}
        >
          <FileText className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
          <span>Pengajuan</span>
        </button>

        <div className="flex items-center justify-center -mt-4">
          {canCreate ? (
            <button
              type="button"
              onClick={onOpenCreate}
              aria-label="Buat Pengajuan Baru"
              className={`w-12 h-12 sm:w-11 sm:h-11 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white shadow-sm flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                isCreateActive ? 'ring-2 ring-brand/40 ring-offset-2 ring-offset-surface bg-brand-hover' : ''
              }`}
            >
              <Plus className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-12 h-12 sm:w-11 sm:h-11" aria-hidden="true" />
          )}
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('approval')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold cursor-pointer ${
            !isCreateActive && activeTab === 'approval' ? 'text-brand-text' : 'text-ink-muted'
          }`}
        >
          <CheckSquare className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
          <span>Approval</span>
          {pendingCount > 0 && (
            <span className="absolute top-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-warning text-white text-xs font-bold leading-none flex items-center justify-center tabular-nums">
              {pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => (onOpenMore ? onOpenMore() : onOpenMenu())}
          className="sm:hidden min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted cursor-pointer"
        >
          <MoreHorizontal className="w-[18px] h-[18px]" />
          <span>Lainnya</span>
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          className="hidden sm:flex min-h-[44px] flex-col items-center justify-center gap-0.5 py-1 text-xs font-semibold text-ink-muted cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>Menu</span>
        </button>
      </div>
    </nav>
  );
};
