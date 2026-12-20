import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, Moon, Sun, Users, ChevronDown, ArrowRight, Search, X } from 'lucide-react';
import { SHOW_QUICK_LOGIN_LIST, type UserAccount } from '../types/expense';
import { DkriukChickenMark, RajaRasaEmblem } from './DkriukLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  users: UserAccount[];
  isDark: boolean;
  onToggleTheme: () => void;
  onLogin: (email: string, pin: string) => string | null;
  externalError?: string;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  users,
  isDark,
  onToggleTheme,
  onLogin,
  externalError
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [searchUserQuery, setSearchUserQuery] = useState('');
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const displayedError = errorMsg || externalError || '';

  const filteredUsers = useMemo(() => {
    const q = searchUserQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const hay = `${u.name || ''} ${u.position || ''} ${u.department || ''} ${u.subDivision || ''} ${u.email || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [users, searchUserQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onLogin(email, password);
    if (err) {
      setErrorMsg(err);
    } else {
      setErrorMsg('');
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-between items-center p-4 sm:p-6 transition-colors duration-200">
      <div className="w-full max-w-md flex justify-end items-center gap-2 pt-1">
        <PWAInstallButton variant="compact" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink hover:bg-surface-hover transition-colors cursor-pointer whitespace-nowrap"
        >
          {isDark ? <Sun className="w-4 h-4 text-warning-text" /> : <Moon className="w-4 h-4 text-ink-muted" />}
          <span>{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md flex-1 flex flex-col justify-center py-4"
      >
        <div className="bg-surface rounded-[var(--radius-card)] border border-line shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-[var(--radius-control)] bg-brand-soft border border-danger-border/70">
              <div className="w-10 h-10 rounded-[var(--radius-control)] bg-[#FF0000] flex items-center justify-center shrink-0 overflow-hidden">
                <DkriukChickenMark className="w-8 h-8" />
              </div>
              <div className="h-7 w-px bg-danger-border/70" />
              <div className="flex items-center gap-2">
                <div className="leading-[0.98] font-extrabold text-xs text-brand-text tracking-tight uppercase text-left">
                  <div>RAJA</div>
                  <div>RASA</div>
                  <div>KULINER</div>
                </div>
                <RajaRasaEmblem className="w-7 h-8 text-brand-text shrink-0" />
              </div>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink">
                <span className="text-brand-text">E-FORM</span> Submission System
              </h1>
              <p className="text-xs sm:text-sm text-ink-muted mt-1">
                Sign in ke portal pengajuan &amp; approval PT Raja Rasa Kuliner
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {displayedError && (
              <div className="p-3 rounded-[var(--radius-control)] bg-danger-bg border border-danger-border text-xs font-semibold text-danger-text">
                {displayedError}
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-ink mb-1.5">
                Email Perusahaan
              </label>
              <input
                type="email"
                id="login-email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@rajarasakuliner.co.id"
                className="w-full px-3.5 py-2.5 bg-surface border border-line focus:border-brand focus:ring-2 focus:ring-brand/20 text-sm font-medium text-ink placeholder:text-ink-muted/70 outline-none transition-all rounded-[var(--radius-control)]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-ink mb-1.5">
                PIN / Password
              </label>
              <div className="relative">
                <input
                  ref={passwordInputRef}
                  type={showPassword ? 'text' : 'password'}
                  id="login-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan PIN / Password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-surface border border-line focus:border-brand focus:ring-2 focus:ring-brand/20 text-sm font-medium text-ink placeholder:text-ink-muted/70 outline-none transition-all rounded-[var(--radius-control)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover active:bg-brand-hover text-white text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Sign in</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {SHOW_QUICK_LOGIN_LIST && (
              <>
                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-line" />
                  <span className="shrink mx-3 text-xs font-medium text-ink-muted">
                    atau pilih email karyawan
                  </span>
                  <div className="flex-grow border-t border-line" />
                </div>

                <div className="rounded-[var(--radius-control)] border border-line bg-surface-muted overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAccountsOpen((o) => !o)}
                    aria-expanded={accountsOpen}
                    className="w-full px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-surface-hover/60 flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-brand-text" />
                      <span>Daftar Akun Karyawan Terdaftar ({users.length})</span>
                    </span>
                    <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform duration-150 ${accountsOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {accountsOpen && (
                    <div className="border-t border-line">
                      <div className="p-2.5 pb-1.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={searchUserQuery}
                            onChange={(e) => setSearchUserQuery(e.target.value)}
                            placeholder="Cari nama, jabatan, divisi, email..."
                            aria-label="Cari akun karyawan terdaftar"
                            className="w-full pl-8 pr-8 py-1.5 rounded-[var(--radius-control)] border border-line bg-surface text-xs text-ink placeholder:text-ink-muted outline-none focus:border-brand"
                          />
                          {searchUserQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchUserQuery('')}
                              aria-label="Hapus pencarian karyawan"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="px-2.5 pb-2.5 pt-1 max-h-48 overflow-y-auto space-y-1">
                        {filteredUsers.length === 0 ? (
                          <div className="py-5 text-center text-xs text-ink-muted">
                            Karyawan tidak ditemukan.
                          </div>
                        ) : (
                          filteredUsers.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                setEmail(u.email || '');
                                setPassword('');
                                setErrorMsg('');
                                passwordInputRef.current?.focus();
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-[var(--radius-control)] hover:bg-brand-soft transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="min-w-0 truncate text-ink">
                                <span className="font-semibold">{u.name}</span>{' '}
                                <span className="text-ink-muted">
                                  · {u.position} ({u.department})
                                </span>
                              </span>
                              <span className="font-mono text-xs text-brand-text shrink-0">{u.email}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <p className="text-center text-xs font-medium text-brand-text pt-1">
              Lupa PIN atau butuh akses baru? Hubungi SPV Finance
            </p>
          </form>
        </div>
      </motion.div>

      <footer className="py-4 text-center space-y-1">
        <div className="text-xs font-bold text-ink">PT Raja Rasa Kuliner</div>
        <p className="text-xs text-ink-muted">
          Satu portal untuk Pengajuan Dana · Pengadaan · Supplier · Perdin · Approval
        </p>
        <p className="text-xs text-ink-muted">© 2026 PT Raja Rasa Kuliner</p>
      </footer>
    </div>
  );
};
