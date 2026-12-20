import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MoreHorizontal } from 'lucide-react';
import {
  Card,
  EmptyState,
  Table,
  TableBody,
  TableHeaderCell,
  TableHead,
  TableRow,
  Tabs
} from './ui';
import { DataCard, ScrollableTabs } from './MobilePrimitives';

export interface QueueTabOption<T extends string = string> {
  id: T;
  label: string;
  count: number;
  dividerAfter?: boolean;
}

export interface QueueColumnDef {
  id: string;
  label: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export interface QueueSecondaryAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  href?: string;
  external?: boolean;
  tone?: 'default' | 'success' | 'danger';
  onClick?: () => void;
}

export interface QueueEmptyStateConfig {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface QueueListViewProps<Item, TabId extends string = string> {
  /** Total rows currently displayed; rendered as a subtle count text without duplicating the page h1. */
  count: number;
  countLabel?: string;
  /** Optional single clickable summary line derived from existing calculations. */
  summary?: React.ReactNode;
  /** Primary status tabs (ScrollableTabs on mobile <640px, ui/Tabs underline on >=640px). */
  tabs?: QueueTabOption<TabId>[];
  activeTab?: TabId;
  onTabChange?: (next: TabId) => void;
  tabsAriaLabel?: string;
  /** Optional search / filter controls rendered alongside count/summary. */
  toolbar?: React.ReactNode;
  /** Optional batch action bar slot rendered above the list/table. */
  batchBar?: React.ReactNode;
  /** Items already filtered/sorted by the parent module. */
  items: Item[];
  getItemKey: (item: Item) => string;
  /** Desktop table columns (>=768px). */
  columns: QueueColumnDef[];
  minWidthClassName?: string;
  tableWrapperClassName?: string;
  /** Renders a complete <TableRow> for each item on desktop. */
  renderDesktopRow: (item: Item, index: number) => React.ReactNode;
  /** Renders the inner body of a DataCard on mobile (<768px). */
  renderMobileCard: (item: Item, index: number) => React.ReactNode;
  mobileCardClassName?: (item: Item) => string;
  emptyState: QueueEmptyStateConfig;
  /** Optional pagination or footer slot rendered below the table/cards. */
  footer?: React.ReactNode;
  /** Optional fixed-position secondary action menu (⋯) rendered once per QueueListView instance. */
  getSecondaryActions?: (item: Item) => QueueSecondaryAction[];
  className?: string;
}

interface OpenMenuState<Item> {
  item: Item;
  itemKey: string;
  top: number;
  left: number;
  openUp: boolean;
}

export const QueueRowMenuButton: React.FC<{
  ariaLabel: string;
  expanded: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ ariaLabel, expanded, onClick, size = 'sm', className = '' }) => {
  const sizeCls =
    size === 'md'
      ? 'w-10 h-10 min-w-[40px] min-h-[40px]'
      : 'w-8 h-8';
  return (
    <button
      type="button"
      data-queue-row-menu-trigger="true"
      aria-label={ariaLabel}
      aria-expanded={expanded}
      aria-haspopup="menu"
      title="Aksi lainnya"
      onClick={onClick}
      className={`${sizeCls} rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${className}`}
    >
      <MoreHorizontal className="w-4 h-4" />
    </button>
  );
};

export function QueueListView<Item, TabId extends string = string>({
  count,
  countLabel = 'dokumen',
  summary,
  tabs,
  activeTab,
  onTabChange,
  tabsAriaLabel = 'Filter status antrean',
  toolbar,
  batchBar,
  items,
  getItemKey,
  columns,
  minWidthClassName = 'min-w-[780px]',
  tableWrapperClassName = 'max-h-[70vh] overflow-y-auto',
  renderDesktopRow,
  renderMobileCard,
  mobileCardClassName,
  emptyState,
  footer,
  className = ''
}: QueueListViewProps<Item, TabId>) {
  return (
    <div className={`space-y-4 ${className}`}>
      {/* Primary Status Tabs */}
      {tabs && tabs.length > 0 && activeTab !== undefined && onTabChange && (
        <div className="bg-surface rounded-[var(--radius-card)] border border-line px-2 sm:px-3">
          <div className="sm:hidden">
            <ScrollableTabs<TabId>
              ariaLabel={tabsAriaLabel}
              activeId={activeTab}
              onChange={onTabChange}
              className="border-b-0"
              tabs={tabs.map((t) => ({
                id: t.id,
                label: t.label,
                badge: t.count
              }))}
            />
          </div>
          <div className="hidden sm:block">
            <Tabs<TabId>
              ariaLabel={tabsAriaLabel}
              variant="underline"
              value={activeTab}
              onChange={onTabChange}
              className="border-b-0"
              items={tabs.map((t) => ({
                value: t.id,
                label: t.label,
                count: t.count,
                dividerAfter: t.dividerAfter
              }))}
            />
          </div>
        </div>
      )}

      {/* Main Queue Container (no duplicate card h2 heading) */}
      <Card noPadding>
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-line space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
              <span className="text-xs font-medium text-ink-muted tabular-nums whitespace-nowrap">
                {count} {countLabel}
              </span>
              {summary && (
                <>
                  <span className="hidden sm:inline text-line-strong" aria-hidden="true">·</span>
                  <div className="min-w-0">{summary}</div>
                </>
              )}
            </div>
            {toolbar && <div className="w-full sm:w-auto shrink-0">{toolbar}</div>}
          </div>

          {batchBar && <div>{batchBar}</div>}
        </div>

        {/* Mobile / Narrow Cards (< 768px) */}
        <div className="md:hidden">
          {items.length === 0 ? (
            <EmptyState
              icon={emptyState.icon}
              title={emptyState.title}
              description={emptyState.description}
              actionLabel={emptyState.actionLabel}
              onAction={emptyState.onAction}
            />
          ) : (
            <div className="p-3 sm:p-4 space-y-3 bg-surface-muted/40">
              {items.map((item, idx) => (
                <DataCard
                  key={getItemKey(item)}
                  className={mobileCardClassName ? mobileCardClassName(item) : ''}
                >
                  {renderMobileCard(item, idx)}
                </DataCard>
              ))}
            </div>
          )}
        </div>

        {/* Desktop Data Table (>= 768px) */}
        <div className="hidden md:block">
          <Table
            minWidthClassName={minWidthClassName}
            wrapperClassName={tableWrapperClassName}
          >
            <TableHead>
              <TableRow className="h-auto hover:bg-surface-muted">
                {columns.map((col) => (
                  <TableHeaderCell
                    key={col.id}
                    align={col.align}
                    className={col.className}
                  >
                    {col.label}
                  </TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="p-0">
                    <EmptyState
                      icon={emptyState.icon}
                      title={emptyState.title}
                      description={emptyState.description}
                      actionLabel={emptyState.actionLabel}
                      onAction={emptyState.onAction}
                    />
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => (
                  <React.Fragment key={getItemKey(item)}>
                    {renderDesktopRow(item, idx)}
                  </React.Fragment>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {footer && (
          <div className="px-4 py-3 sm:px-5 border-t border-line bg-surface-muted/50">
            {footer}
          </div>
        )}
      </Card>
    </div>
  );
}

/**
 * Hook managing a fixed-position overflow menu (⋯) so menu popovers are never
 * clipped by table scroll containers. Uses shadow-md (not shadow-lg).
 */
export function useQueueRowMenu<Item>(getKey: (item: Item) => string) {
  const [openMenu, setOpenMenu] = useState<OpenMenuState<Item> | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-queue-row-menu-trigger="true"]')) return;
      if (menuRef.current && menuRef.current.contains(target)) return;
      setOpenMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const handleScrollOrResize = () => setOpenMenu(null);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [openMenu]);

  const toggleMenu = (item: Item, triggerEl: HTMLElement) => {
    const key = getKey(item);
    if (openMenu?.itemKey === key) {
      setOpenMenu(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 192;
    const estimatedHeight = 148;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const top = openUp
      ? Math.max(8, rect.top - estimatedHeight - 4)
      : Math.min(window.innerHeight - estimatedHeight - 8, rect.bottom + 4);
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setOpenMenu({ item, itemKey: key, top, left, openUp });
  };

  const closeMenu = () => setOpenMenu(null);

  return { openMenu, menuRef, toggleMenu, closeMenu };
}

export function QueueRowMenuPortal<Item>({
  openMenu,
  menuRef,
  actions,
  onClose
}: {
  openMenu: OpenMenuState<Item> | null;
  menuRef: React.RefObject<HTMLDivElement | null>;
  actions: QueueSecondaryAction[];
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {openMenu && actions.length > 0 && (
        <motion.div
          ref={menuRef}
          role="menu"
          initial={{ opacity: 0, y: openMenu.openUp ? 4 : -4, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: openMenu.openUp ? 4 : -4, scale: 0.97 }}
          transition={{ duration: 0.14 }}
          style={{ top: openMenu.top, left: openMenu.left }}
          className="fixed w-48 bg-surface border border-line rounded-[var(--radius-modal)] shadow-md z-50 py-1.5 text-left"
        >
          {actions.map((action) => {
            const toneCls =
              action.tone === 'success'
                ? 'text-success-text'
                : action.tone === 'danger'
                  ? 'text-danger-text'
                  : 'text-ink';
            if (action.href) {
              return (
                <a
                  key={action.id}
                  href={action.href}
                  target={action.external ? '_blank' : undefined}
                  rel={action.external ? 'noopener noreferrer' : undefined}
                  role="menuitem"
                  onClick={onClose}
                  className={`w-full min-h-[40px] px-3.5 py-2 text-xs font-medium ${toneCls} hover:bg-surface-hover flex items-center gap-2 transition-colors`}
                >
                  {action.icon}
                  <span>{action.label}</span>
                </a>
              );
            }
            return (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  action.onClick?.();
                }}
                className={`w-full min-h-[40px] px-3.5 py-2 text-xs font-medium ${toneCls} hover:bg-surface-hover flex items-center gap-2 cursor-pointer transition-colors text-left`}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
