import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

export function DkriukChickenMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 112" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M48 39C36 22 17 22 19 35C11 38 14 52 29 48C36 45 43 42 48 39Z" fill="#FFF200" />
      <path d="M76 50L94 60L75 67C74 61 75 55 76 50Z" fill="#FFF200" />
      <path d="M51 39C44 27 36 20 43 14C52 9 67 19 73 35C77 45 77 54 73 61C68 50 60 44 51 39Z" fill="#FFFFFF" />
      <path
        d="M64 49C55 41 40 41 30 50C19 60 19 78 30 88C41 97 57 95 66 84C64 93 64 99 69 102C75 105 82 99 81 91C79 78 76 60 64 49ZM48 78C41 78 36 73 36 66C36 59 41 54 48 54C55 54 60 59 60 66C60 73 55 78 48 78Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function RajaRasaEmblem({ className = 'w-8 h-9' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 145" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M52 6C65 24 68 48 64 68H47C52 46 51 24 52 6Z" fill="currentColor" />
      <path d="M74 20C85 36 88 53 84 68H69C73 51 73 35 74 20Z" fill="currentColor" />
      <path d="M93 34C102 47 104 59 101 71H88C91 58 92 46 93 34Z" fill="currentColor" />
      <circle cx="64" cy="98" r="39" stroke="currentColor" strokeWidth="9" strokeDasharray="235 8" />
      <path d="M47 64L37 131H49L59 64H47Z" fill="currentColor" />
      <path d="M68 62L58 134H70L80 62H68Z" fill="currentColor" />
      <path d="M88 66L79 131H91L100 66H88Z" fill="currentColor" />
    </svg>
  );
}

export function DkriukLoaderOverlay({
  visible,
  title,
  subtitle
}: {
  visible: boolean;
  title: string;
  subtitle: string;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[100] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 4 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white dark:bg-slate-900 border border-red-100 dark:border-slate-800 rounded-2xl shadow-2xl px-8 py-7 max-w-xs w-full flex flex-col items-center text-center space-y-4"
          >
            <div className="relative w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-red-100 dark:border-slate-800 border-t-[#ED1C24] border-r-[#FFF200] animate-dkriuk-ring" />
              <div className="w-14 h-14 rounded-2xl bg-[#FF0000] flex items-center justify-center shadow-lg shadow-red-600/30 animate-dkriuk-logo">
                <DkriukChickenMark className="w-10 h-10" />
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">{title}</div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{subtitle}</div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
