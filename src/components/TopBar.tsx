import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  BellRing,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Send,
  Sun,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type { DivisionVisibilitySettings, Expense, UserAccount } from '../types/expense';
import {
  buildScopedNotifications,
  buildWhatsAppReminderUrl
} from '../utils/expenseLogic';
import { isRunningInIframe, type DesktopPushPermission } from '../utils/notificationUtils';
import { DkriukChickenMark } from './DkriukLogo';
import { EmptyState } from './ui';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeUser: UserAccount;
  allUsers: UserAccount[];
  unitExpenses: Expense[];
  divisionVisibility?: Partial<DivisionVisibilitySettings>;
  desktopPushPermission?: DesktopPushPermission;
  desktopSoundEnabled?: boolean;
  onRequestDesktopPush?: () => void;
  onTestDesktopPush?: () => void;
  onToggleDesktopSound?: () => void;
  isDark: boolean;
  isRefreshing: boolean;
  onToggleTheme: () => void;
  onOpenMobileSidebar: () => void;
  desktopSidebarHidden?: boolean;
  onToggleDesktopSidebar?: () => void;
  showExportButtons?: boolean;
  showCreateAction?: boolean;
  exportCount?: number;
  isExportingPackage?: boolean;
  onExportExcel?: () => void;
  onExportPackage?: () => void;
  onOpenCreate: () => void;
  onRefreshCloud: () => void;
  onOpenDetail: (id: string) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

const SEEN_NOTIF_PREFIX = 'raja_rasa_seen_notifs_';

function loadSeenNotifKeys(userId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${SEEN_NOTIF_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export const TopBar: React.FC<TopBarProps> = ({
  activeUser,
  allUsers,
  unitExpenses,
  divisionVisibility,
  desktopPushPermission = 'default',
  desktopSoundEnabled = true,
  onRequestDesktopPush,
  onTestDesktopPush,
  onToggleDesktopSound,
  isDark,
  isRefreshing,
  onToggleTheme,
  onOpenMobileSidebar,
  desktopSidebarHidden = false,
  onToggleDesktopSidebar,
  showExportButtons = false,
  showCreateAction = true,
  exportCount = 0,
  isExportingPackage = false,
  onExportExcel,
  onExportPackage,
  onOpenCreate,
  onRefreshCloud,
  onOpenDetail,
  onOpenProfile,
  onLogout
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [seenKeys, setSeenKeys] = useState<Set<string>>(() => loadSeenNotifKeys(activeUser.id));
  const [freshSessionKeys, setFreshSessionKeys] = useState<Set<string>>(new Set());
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSeenKeys(loadSeenNotifKeys(activeUser.id));
    setFreshSessionKeys(new Set());
    setNotifOpen(false);
  }, [activeUser.id]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const notifItems = useMemo(
    () => buildScopedNotifications(unitExpenses, activeUser, allUsers, divisionVisibility),
    [unitExpenses, activeUser, allUsers, divisionVisibility]
  );

  const unreadCount = useMemo(
    () => notifItems.filter((item) => !seenKeys.has(item.key)).length,
    [notifItems, seenKeys]
  );

  useEffect(() => {
    const baseTitle = 'Raja Rasa Expense — PT Raja Rasa Kuliner';
    document.title = unreadCount > 0 ? `(${unreadCount}) ${baseTitle}` : baseTitle;
    return () => {
      document.title = baseTitle;
    };
  }, [unreadCount]);

  const inIframe = useMemo(() => isRunningInIframe(), []);

  const handleToggleNotif = () => {
    const nextOpen = !notifOpen;
    if (nextOpen && notifItems.length > 0) {
      const fresh = new Set(notifItems.filter((i) => !seenKeys.has(i.key)).map((i) => i.key));
      setFreshSessionKeys(fresh);
      const nextSeen = new Set(seenKeys);
      notifItems.forEach((i) => nextSeen.add(i.key));
      setSeenKeys(nextSeen);
      try {
        localStorage.setItem(`${SEEN_NOTIF_PREFIX}${activeUser.id}`, JSON.stringify(Array.from(nextSeen).slice(-300)));
      } catch {
        // ignore storage quota errors
      }
    }
    setNotifOpen(nextOpen);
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

  const iconBtnClass =
    'p-2 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <header className="sticky top-0 z-30 h-16 bg-surface border-b border-line px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 transition-colors duration-200">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Buka Menu"
          className="hidden sm:inline-flex lg:hidden p-2 -ml-1 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        {onToggleDesktopSidebar && (
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            title={desktopSidebarHidden ? 'Tampilkan Sidebar' : 'Sembunyikan Sidebar'}
            aria-label={desktopSidebarHidden ? 'Tampilkan Sidebar' : 'Sembunyikan Sidebar'}
            className="hidden lg:inline-flex items-center justify-center p-2 -ml-1 rounded-[var(--radius-control)] text-ink-muted hover:bg-surface-hover hover:text-brand-text cursor-pointer shrink-0 transition-colors"
          >
            {desktopSidebarHidden ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <PanelLeftClose className="w-[18px] h-[18px]" />}
          </button>
        )}

        <div className="flex lg:hidden items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-[var(--radius-control)] bg-brand flex items-center justify-center shrink-0 overflow-hidden">
            <DkriukChickenMark className="w-6 h-6" />
          </div>
          <span className="text-sm font-bold text-ink tracking-tight whitespace-nowrap truncate">
            Raja Rasa
          </span>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-xs font-medium text-ink-muted truncate">
          {desktopSidebarHidden && (
            <div className="flex items-center gap-2 pr-1">
              <div className="w-7 h-7 rounded-[var(--radius-control)] bg-brand flex items-center justify-center shrink-0 overflow-hidden">
                <DkriukChickenMark className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold text-ink tracking-tight whitespace-nowrap">
                Raja Rasa <span className="text-brand-text">Expense</span>
              </span>
              <span className="text-line-strong" aria-hidden="true">|</span>
            </div>
          )}
          <span className="whitespace-nowrap">PT Raja Rasa Kuliner</span>
          <span className="text-line-strong" aria-hidden="true">·</span>
          <span className="text-ink font-semibold whitespace-nowrap">E-Form Submission &amp; Approval</span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {showExportButtons && onExportExcel && (
          <button
            type="button"
            onClick={onExportExcel}
            aria-label={`Export Excel (${exportCount})`}
            title={`Export Excel (.xlsx) — ${exportCount} pengajuan`}
            className="hidden sm:inline-flex p-2 rounded-[var(--radius-control)] text-success-text hover:bg-success-bg cursor-pointer transition-colors duration-150"
          >
            <FileSpreadsheet className="w-4 h-4" />
          </button>
        )}

        {showExportButtons && onExportPackage && (
          <button
            type="button"
            disabled={isExportingPackage}
            onClick={onExportPackage}
            aria-label="Export (+Lampiran)"
            title={isExportingPackage ? 'Menyiapkan Paket ZIP...' : 'Export Excel, Laporan & Lampiran (ZIP)'}
            className={`hidden sm:inline-flex ${iconBtnClass} hover:text-info-text hover:bg-info-bg`}
          >
            <Download className="w-4 h-4" />
          </button>
        )}

        {/* Hidden on mobile (< lg) because MobileBottomNav always provides the single centered Create FAB */}
        {showCreateAction && (
          <button
            type="button"
            onClick={onOpenCreate}
            aria-label="Buat Pengajuan Baru"
            title="Buat Pengajuan Baru"
            className="hidden lg:inline-flex items-center justify-center p-2 rounded-[var(--radius-control)] text-brand-text hover:bg-brand-soft cursor-pointer transition-colors duration-150"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}

        {(showExportButtons || showCreateAction) && (
          <span className="hidden lg:block h-5 w-px bg-line mx-1" aria-hidden="true" />
        )}

        <div className="hidden sm:inline-flex">
          <PWAInstallButton variant="icon" />
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
          title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
          className={`hidden sm:inline-flex ${iconBtnClass}`}
        >
          {isDark ? <Sun className="w-4 h-4 text-warning-text" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onRefreshCloud}
          disabled={isRefreshing}
          aria-label="Segarkan Data Server"
          title="Tarik pengajuan terbaru dari server"
          className={`hidden sm:inline-flex ${iconBtnClass} hover:text-brand-text`}
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        <div className="relative" ref={bellRef}>
          <button
            type="button"
            onClick={handleToggleNotif}
            aria-label="Buka Notifikasi & Reminder"
            title="Notifikasi & Reminder WhatsApp"
            className={`relative min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center ${iconBtnClass} hover:text-brand-text`}
          >
            <Bell className="w-[18px] h-[18px] sm:w-4 sm:h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 sm:top-0.5 sm:right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand text-white text-xs font-bold leading-none flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[68px] sm:top-auto mt-2 sm:w-96 bg-surface rounded-[var(--radius-modal)] shadow-lg border border-line z-50 overflow-hidden"
              >
                <div className="px-4 py-3 bg-surface-muted border-b border-line space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate">
                        Notifikasi {activeUser.department ? `· ${activeUser.department}` : ''}
                        {activeUser.subDivision ? ` (${activeUser.subDivision})` : ''}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums">
                        {notifItems.filter((i) => i.category.includes('Approval')).length} Approval ·{' '}
                        {notifItems.filter((i) => i.category === 'Siap Dicairkan' || i.category.includes('Reimburse')).length} Siap Cair ·{' '}
                        {notifItems.filter((i) => i.category.includes('LPJ')).length} LPJ
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Tutup Notifikasi"
                      className="p-1 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {(onRequestDesktopPush || onToggleDesktopSound || onTestDesktopPush) && (
                    <div className="space-y-1.5 pt-2 border-t border-line">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        {onRequestDesktopPush && (
                          <button
                            type="button"
                            onClick={onRequestDesktopPush}
                            disabled={desktopPushPermission === 'granted' || desktopPushPermission === 'unsupported'}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-xs font-semibold border transition-colors ${
                              desktopPushPermission === 'granted'
                                ? 'bg-success-bg text-success-text border-success-border'
                                : desktopPushPermission === 'denied'
                                  ? 'bg-danger-bg text-danger-text border-danger-border cursor-pointer'
                                  : desktopPushPermission === 'unsupported'
                                    ? 'bg-surface-hover text-ink-muted border-line'
                                    : 'bg-info text-white border-transparent hover:opacity-95 cursor-pointer'
                            }`}
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            <span>
                              {desktopPushPermission === 'granted'
                                ? 'Push Desktop Aktif'
                                : desktopPushPermission === 'denied'
                                  ? 'Push Diblokir'
                                  : desktopPushPermission === 'unsupported'
                                    ? 'Push Tidak Didukung'
                                    : 'Aktifkan Push'}
                            </span>
                          </button>
                        )}

                        <div className="flex items-center gap-1.5">
                          {onTestDesktopPush && (
                            <button
                              type="button"
                              onClick={onTestDesktopPush}
                              title="Jadwalkan notif uji coba 5 detik — silakan pindah ke jendela Excel"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-control)] text-xs font-semibold border border-info-border bg-info-bg text-info-text hover:opacity-90 cursor-pointer transition-colors"
                            >
                              <Send className="w-3 h-3" />
                              <span>Uji 5 dtk</span>
                            </button>
                          )}

                          {onToggleDesktopSound && (
                            <button
                              type="button"
                              onClick={onToggleDesktopSound}
                              aria-label={desktopSoundEnabled ? 'Bisukan Suara Notifikasi' : 'Aktifkan Suara Notifikasi'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-control)] text-xs font-semibold border cursor-pointer transition-colors ${
                                desktopSoundEnabled
                                  ? 'border-success-border bg-success-bg text-success-text'
                                  : 'border-line bg-surface text-ink-muted'
                              }`}
                            >
                              {desktopSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                              <span>{desktopSoundEnabled ? 'Suara' : 'Bisu'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {inIframe && desktopPushPermission !== 'granted' && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs text-warning-text">
                          <span className="truncate">Preview iframe membatasi popup OS.</span>
                          <a
                            href={typeof window !== 'undefined' ? window.location.href : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                          >
                            <span>Tab Baru</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-line">
                  {notifItems.length === 0 ? (
                    <EmptyState
                      title="Tidak ada notifikasi"
                      description="Belum ada antrian approval, pencairan, maupun LPJ untuk divisi Anda."
                      className="py-8"
                    />
                  ) : (
                    notifItems.slice(0, 15).map((item) => {
                      const isFresh = freshSessionKeys.has(item.key);
                      return (
                        <div
                          key={item.key}
                          className={`p-3.5 hover:bg-surface-hover transition-colors space-y-1.5 ${
                            isFresh ? 'bg-brand-soft/60' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`font-semibold truncate ${item.tone}`}>{item.category}</span>
                              <span className="text-xs text-ink-muted truncate">
                                · {item.exp.division}{item.exp.subDivision ? ` (${item.exp.subDivision})` : ''}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-medium text-ink-muted shrink-0">
                              {item.exp.formNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onOpenDetail(item.exp.id);
                            }}
                            className="text-left text-sm font-semibold text-ink hover:text-brand-text cursor-pointer line-clamp-1 transition-colors"
                          >
                            {item.exp.title}
                          </button>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="text-xs text-ink-muted truncate tabular-nums">{item.desc}</span>
                            <a
                              href={buildWhatsAppReminderUrl(item.exp)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 px-2.5 py-1 rounded-[var(--radius-control)] bg-success-bg border border-success-border text-success-text hover:opacity-90 text-xs font-semibold transition-opacity"
                            >
                              Reminder WA
                            </a>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Buka Profil & Ganti PIN"
          title="Buka Profil & Ganti PIN"
          className="flex items-center justify-center gap-2.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:pl-3 sm:ml-1 sm:py-1 sm:pr-2 rounded-[var(--radius-control)] sm:border-l sm:border-line hover:bg-surface-hover transition-colors cursor-pointer text-left"
        >
          <div className="w-8 h-8 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="leading-tight min-w-0 hidden md:block">
            <div className="text-xs font-bold text-ink truncate max-w-[160px]">{activeUser.name}</div>
            <div className="text-xs text-ink-muted truncate max-w-[160px]">{activeUser.position}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onLogout}
          aria-label="Keluar"
          title="Keluar / Log Out"
          className="hidden sm:inline-flex lg:hidden p-2 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
