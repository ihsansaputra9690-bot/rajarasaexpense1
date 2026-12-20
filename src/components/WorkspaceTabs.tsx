import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  CreditCard,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Home,
  LayoutGrid,
  ListChecks,
  Pencil,
  Plane,
  Settings,
  ShieldCheck,
  UserCog,
  X
} from 'lucide-react';
import type { NavTabId } from '../types/expense';

export interface WorkspaceTabItem {
  id: string;
  kind: 'nav' | 'create' | 'detail' | 'edit';
  navTab?: NavTabId;
  expenseId?: string;
  label: string;
  closable: boolean;
}

interface WorkspaceTabsProps {
  tabs: WorkspaceTabItem[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseAllClosable: () => void;
}

function getTabIcon(tab: WorkspaceTabItem) {
  if (tab.kind === 'create') return <FilePlus2 className="w-3.5 h-3.5 shrink-0" />;
  if (tab.kind === 'edit') return <Pencil className="w-3.5 h-3.5 shrink-0" />;
  if (tab.kind === 'detail') return <FileText className="w-3.5 h-3.5 shrink-0" />;
  switch (tab.navTab) {
    case 'dashboard':
      return <Home className="w-3.5 h-3.5 shrink-0" />;
    case 'analytics':
      return <BarChart3 className="w-3.5 h-3.5 shrink-0" />;
    case 'all':
      return <LayoutGrid className="w-3.5 h-3.5 shrink-0" />;
    case 'approval':
      return <CheckSquare className="w-3.5 h-3.5 shrink-0" />;
    case 'disbursement':
      return <CreditCard className="w-3.5 h-3.5 shrink-0" />;
    case 'lpj-monitor':
      return <ListChecks className="w-3.5 h-3.5 shrink-0" />;
    case 'reports':
      return <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />;
    case 'profile':
      return <UserCog className="w-3.5 h-3.5 shrink-0" />;
    case 'users':
      return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'matrix':
      return <Settings className="w-3.5 h-3.5 shrink-0" />;
    case 'perdin-policy':
      return <Plane className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <FileText className="w-3.5 h-3.5 shrink-0" />;
  }
}

export const WorkspaceTabs: React.FC<WorkspaceTabsProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseAllClosable
}) => {
  const closableCount = tabs.filter((t) => t.closable).length;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => setHasOverflow(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener('resize', check);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [tabs]);

  return (
    <div
      role="tablist"
      aria-label="Tab Halaman Aktif"
      className="hidden sm:flex bg-surface-muted border-b border-line px-3 sm:px-7 pt-2 items-end justify-between gap-2 shrink-0"
    >
      <div
        ref={scrollRef}
        className={`flex items-end gap-1 overflow-x-auto overflow-y-hidden min-w-0 flex-1 ${
          hasOverflow ? '' : 'no-scrollbar'
        }`}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              className={`group inline-flex items-center rounded-t-[var(--radius-control)] border border-b-0 transition-colors duration-150 shrink-0 max-w-[230px] ${
                isActive
                  ? 'bg-surface border-line border-t-2 border-t-brand text-ink -mb-px pb-px'
                  : 'bg-transparent border-transparent text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTab(tab.id)}
                title={tab.label}
                className={`inline-flex items-center gap-1.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap min-w-0 ${
                  tab.closable ? 'pl-3 pr-1' : 'px-3.5'
                } ${isActive ? 'text-ink' : ''}`}
              >
                <span className={isActive ? 'text-brand-text flex items-center' : 'flex items-center'}>
                  {getTabIcon(tab)}
                </span>
                <span className="truncate max-w-[155px]">{tab.label}</span>
              </button>
              {tab.closable && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={`Tutup tab ${tab.label}`}
                  title={`Tutup tab ${tab.label}`}
                  className="mr-1.5 p-1 rounded-[var(--radius-control)] text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {closableCount >= 2 && (
        <button
          type="button"
          onClick={onCloseAllClosable}
          title="Tutup semua tab selain Dashboard"
          className="mb-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-xs font-semibold text-ink-muted hover:text-danger-text hover:bg-surface-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          Tutup Semua
        </button>
      )}
    </div>
  );
};
