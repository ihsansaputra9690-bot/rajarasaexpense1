import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'sidebar' | 'icon';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, isMobile, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // On the top bar icon slot, only render when native prompt is ready or on iOS to keep header clean
  if (variant === 'icon' && !isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const label = isInstallable ? 'Install Aplikasi' : isIOS ? 'Install di iPhone' : isMobile ? 'Install di HP' : 'Install Aplikasi';

  const modal = showGuide
    ? createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-[var(--radius-modal)] border border-line bg-surface p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-[var(--radius-control)] bg-brand-soft text-brand-text flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 id="pwa-install-guide-title" className="text-sm font-bold text-ink leading-tight">
                    {isIOS ? 'Pasang di iPhone / iPad' : 'Pasang di Handphone'}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Raja Rasa Expense di layar utama
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="p-1.5 rounded-[var(--radius-control)] text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-xs text-ink leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Buka halaman ini di <strong>Safari</strong>, lalu ketuk ikon{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <Share className="w-3.5 h-3.5 text-brand-text inline" /> Bagikan
                    </span>{' '}
                    di bilah menu bawah/atas.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home Screen).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Ketuk <strong>Tambah</strong>. Aplikasi akan muncul seperti aplikasi biasa di layar utama.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-xs text-ink leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Pastikan halaman dibuka di <strong>Google Chrome</strong> atau browser utama (jika dari WhatsApp, ketuk menu lalu pilih <strong>Buka di Chrome</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Ketuk menu{' '}
                    <MoreVertical className="w-3.5 h-3.5 text-brand-text inline -mt-0.5" /> di pojok kanan atas browser.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-text font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>,
        document.body
      )
    : null;

  if (variant === 'icon') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          aria-label={label}
          title={label}
          className="p-2 rounded-[var(--radius-control)] text-brand-text hover:bg-brand-soft cursor-pointer transition-colors duration-150"
        >
          <Download className="w-4 h-4" />
        </button>
        {modal}
      </>
    );
  }

  if (variant === 'sidebar') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="w-full px-3 py-2 rounded-[var(--radius-control)] bg-surface border border-line hover:border-brand/40 hover:bg-brand-soft/60 transition-colors duration-150 flex items-center gap-2.5 cursor-pointer text-left"
        >
          <div className="w-8 h-8 rounded-[var(--radius-control)] bg-brand-soft text-brand-text flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-xs font-semibold text-ink truncate">{label}</div>
            <div className="text-xs text-ink-muted truncate">Pasang di layar utama</div>
          </div>
        </button>
        {modal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-hover transition-colors cursor-pointer whitespace-nowrap"
      >
        <Smartphone className="w-3.5 h-3.5 text-brand-text shrink-0" />
        <span>{label}</span>
      </button>
      {modal}
    </>
  );
};
