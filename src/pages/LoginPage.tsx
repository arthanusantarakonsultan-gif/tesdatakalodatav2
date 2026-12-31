import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { BrandMark } from '../components/ui/BrandMark';
import { useWorkspace } from '../context/WorkspaceContext';
import { api, setMediaToken } from '../lib/api';
import { auth, signInWithGoogle, signOutFirebase } from '../lib/firebase';
import type { RouteId, ThemeMode } from '../types';

interface LoginPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onNavigate: (r: RouteId) => void;
}

export function LoginPage({ theme, onToggleTheme, onNavigate }: LoginPageProps) {
  const { firebaseUser, sessionNotice, setSessionNotice, syncAfterLogin, notify } = useWorkspace();

  const [mode, setMode] = useState<'member' | 'admin'>(() => {
    try {
      return window.localStorage.getItem('larisdata_login_mode') === 'admin' ? 'admin' : 'member';
    } catch {
      return 'member';
    }
  });
  const [value, setValue] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setValue(text.trim());
        setError('');
      }
    } catch {
      setError('Tempel manual menggunakan Ctrl+V atau Cmd+V.');
    }
  };

  const ensureGoogleToken = async () => {
    const fbUser = auth.currentUser ?? (await signInWithGoogle());
    const token = await fbUser.getIdToken(true);
    setMediaToken(token);
    return fbUser;
  };

  const handleSwitchGoogleAccount = async () => {
    setError('');
    setSessionNotice('');
    setSubmitting(true);
    try {
      await signOutFirebase();
      setMediaToken(null);
      const fbUser = await signInWithGoogle();
      setMediaToken(await fbUser.getIdToken(true));
      notify(`Akun Google terhubung: ${fbUser.email || fbUser.displayName}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengganti akun Google.';
      if (!msg.includes('popup-closed-by-user')) setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectGoogleOnly = async () => {
    setError('');
    setSessionNotice('');
    setSubmitting(true);
    try {
      const fbUser = await ensureGoogleToken();
      const sess = await api.getSession();

      if (mode === 'admin') {
        if (sess.user.role !== 'admin') {
          setError(`Akun Google ${fbUser.email || ''} belum terdaftar sebagai Administrator Studio.`);
          return;
        }
        await syncAfterLogin('admin');
        return;
      }

      if (!sess.needsKey) {
        await syncAfterLogin('konten-trending');
        return;
      }
      notify('Akun Google terhubung. Silakan masukkan Secret Key aktif Anda.', 'success');
      if (sess.reason) setError(sess.reason);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungkan akun Google.';
      if (!msg.includes('popup-closed-by-user')) setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMemberSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Secret Key tidak boleh kosong.');
      return;
    }
    if (trimmed.length < 6) {
      setError('Secret Key minimal 6 karakter.');
      return;
    }

    setError('');
    setSessionNotice('');
    setSubmitting(true);
    try {
      await ensureGoogleToken();
      await api.redeemMemberKey(trimmed);
      setValue('');
      await syncAfterLogin('konten-trending');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke workspace.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Login Google dibatalkan. Hubungkan akun Google untuk memverifikasi Secret Key.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const displayedError = error || sessionNotice;

  return (
    <div className="min-h-screen bg-canvas text-on-canvas flex flex-col relative overflow-hidden">
      <div
        className="fixed inset-0 pointer-events-none"
        aria-hidden="true"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle at 50% 25%, rgba(244,162,97,0.08), transparent 55%)'
              : 'radial-gradient(circle at 50% 25%, rgba(194,65,12,0.06), transparent 55%)',
        }}
      />

      <header className="relative z-10 px-4 sm:px-8 h-16 flex items-center justify-between max-w-[1200px] w-full mx-auto">
        <button type="button" onClick={() => onNavigate('beranda')} className="cursor-pointer">
          <BrandMark />
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Ganti mode warna"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[12px] font-medium cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-promo" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-promo" />
            )}
            <span className="hidden sm:inline">{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('beranda')}
            className="text-[12px] text-on-surface-muted hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Kembali ke Halaman Depan</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <section className="w-full max-w-[460px] flex flex-col items-center gap-5">
          <div className="key-emblem-3d" aria-hidden="true">
            <div className="key-card-spin w-16 h-16 rounded-[10px] bg-promo-container border border-promo/40 flex items-center justify-center text-promo shadow-2xl">
              {mode === 'admin' ? <ShieldCheck className="w-7 h-7" /> : <KeyRound className="w-7 h-7" />}
            </div>
          </div>

          <div className="w-full bg-surface border border-border-subtle rounded-[10px] p-6 flex flex-col gap-5 shadow-2xl">
            <div className="text-center flex flex-col gap-1">
              <h1 className="font-headline text-[26px] sm:text-[28px] leading-[34px] tracking-[-0.5px] font-bold text-on-surface">
                {mode === 'admin' ? 'Masuk Admin Studio' : 'Akses Workspace'}
              </h1>
              <p className="text-[13px] text-on-surface-muted leading-relaxed">
                {mode === 'admin'
                  ? 'Masuk menggunakan akun Google Administrator untuk mengelola katalog, kategori 3 level, impor massal, dan Secret Key.'
                  : 'Hubungkan akun Google dan masukkan Secret Key aktif Anda untuk membuka seluruh tools riset LarisData.'}
              </p>
            </div>

            <div className="grid grid-cols-2 p-1 rounded-[8px] bg-canvas border border-border-subtle gap-1">
              <button
                type="button"
                onClick={() => {
                  setMode('member');
                  try {
                    window.localStorage.setItem('larisdata_login_mode', 'member');
                  } catch {}
                  setError('');
                }}
                className={`h-9 rounded-[6px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  mode === 'member'
                    ? 'bg-surface text-on-surface shadow-sm'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Member</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('admin');
                  try {
                    window.localStorage.setItem('larisdata_login_mode', 'admin');
                  } catch {}
                  setError('');
                }}
                className={`h-9 rounded-[6px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  mode === 'admin'
                    ? 'bg-surface text-promo shadow-sm'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Studio</span>
              </button>
            </div>

            {firebaseUser ? (
              <div className="px-3.5 py-2.5 rounded-[8px] bg-success-bg/50 border border-success/30 flex items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-on-surface truncate">
                      {firebaseUser.displayName || 'Akun Google Terhubung'}
                    </div>
                    <div className="text-[11px] font-mono text-on-surface-muted truncate">
                      {firebaseUser.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSwitchGoogleAccount()}
                  disabled={submitting}
                  className="text-[11px] font-semibold text-promo hover:underline shrink-0 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Ganti</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnectGoogleOnly()}
                disabled={submitting}
                className="w-full h-10 px-4 rounded-[8px] bg-canvas border border-border-subtle hover:border-promo/60 text-[12px] font-semibold text-on-surface inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4 text-promo" />
                <span>
                  {submitting
                    ? 'Menghubungkan Google...'
                    : mode === 'admin'
                    ? 'Masuk Admin dengan Google'
                    : 'Hubungkan Akun Google (Cek Key Aktif)'}
                </span>
              </button>
            )}

            {mode === 'member' ? (
              <form onSubmit={handleMemberSubmit} className="flex flex-col gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="secret-key-input" className="text-[12px] font-medium text-on-surface">
                      Secret Key Member
                    </label>
                    <button
                      type="button"
                      onClick={() => void handlePaste()}
                      className="text-[11px] font-medium text-promo hover:underline cursor-pointer"
                    >
                      Tempel clipboard
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="secret-key-input"
                      type={showKey ? 'text' : 'password'}
                      value={value}
                      onChange={(e) => {
                        setValue(e.target.value);
                        if (error) setError('');
                      }}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="LD-PRO-XXXX-XXXX"
                      className="w-full h-11 pl-3.5 pr-11 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[13px] text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:border-promo transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label="Tampilkan atau sembunyikan Secret Key"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-[6px] text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {displayedError && <p className="text-[12px] text-error leading-relaxed">{displayedError}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 px-4 rounded-[8px] bg-primary text-on-primary text-[13px] font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? 'Memverifikasi Akses...'
                      : firebaseUser
                      ? 'Aktivasi Secret Key & Masuk'
                      : 'Masuk dengan Google & Secret Key'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="flex flex-col gap-3">
                {displayedError && <p className="text-[12px] text-error leading-relaxed">{displayedError}</p>}
                {firebaseUser && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConnectGoogleOnly()}
                    className="w-full h-11 px-4 rounded-[8px] bg-promo-solid text-on-promo-solid text-[13px] font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <span>{submitting ? 'Memverifikasi Admin...' : 'Buka Admin Studio'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <div className="p-3 rounded-[8px] bg-canvas border border-border-subtle text-[11px] text-on-surface-muted leading-relaxed">
                  Akses Administrator diverifikasi di server menggunakan Firebase ID Token dan peran akun di Cloud SQL PostgreSQL.
                </div>
              </div>
            )}

            {mode === 'member' && (
              <div className="pt-4 border-t border-border-subtle text-[11px] text-on-surface-muted leading-relaxed text-center">
                Secret Key member diterbitkan dan dikelola real-time oleh Administrator. Token sesi tidak disimpan di penyimpanan lokal browser.
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
