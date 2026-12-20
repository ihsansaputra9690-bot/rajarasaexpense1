import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-[90] flex items-center gap-2 rounded-[var(--radius-control)] border border-warning-border bg-warning-bg px-3.5 py-2 text-xs font-semibold text-warning-text shadow-md"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Mode offline — Menampilkan data tersimpan.</span>
    </div>
  );
};
