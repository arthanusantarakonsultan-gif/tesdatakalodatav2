import { useState, type ReactNode } from 'react';
import {
  Flame,
  ShoppingBag,
  BarChart3,
  Eye,
  Wrench,
  Send,
  Bookmark,
  History,
  Home,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  ShieldCheck,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { BrandMark } from '../ui/BrandMark';
import type { RouteId, ThemeMode } from '../../types';

interface AppShellProps {
  route: RouteId;
  onNavigate: (r: RouteId) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  savedCount: number;
  activeKeyLabel: string;
  userName?: string;
  userPlan?: string;
  isAdmin?: boolean;
  daysLeft?: number | null;
  announcement?: string;
  syncStatus?: 'idle' | 'live' | 'syncing';
  onRefresh?: () => void;
  onLogout: () => void;
  children: ReactNode;
  headerAction?: ReactNode;
}

interface NavItem {
  id: RouteId;
  label: string;
  icon: typeof Flame;
  group: 'main' | 'research' | 'workspace' | 'admin';
  badge?: string | number;
}

const ROUTE_META: Record<RouteId, { group: string; label: string }> = {
  beranda: { group: 'Main Menu', label: 'Beranda' },
  login: { group: 'Akses', label: 'Login Secret Key' },
  'konten-trending': { group: 'Research Tools', label: 'Konten Trending' },
  'produk-trending': { group: 'Research Tools', label: 'Produk Trending' },
  'keyword-volume': { group: 'Research Tools', label: 'Keyword Volume' },
  'produk-view': { group: 'Research Tools', label: 'Produk View' },
  'tiktok-tools': { group: 'Research Tools', label: 'TikTok Tools' },
  'request-layanan': { group: 'Research Tools', label: 'Request Layanan' },
  koleksi: { group: 'Workspace', label: 'Koleksi Tersimpan' },
  riwayat: { group: 'Workspace', label: 'Riwayat' },
  admin: { group: 'Admin Studio', label: 'Pusat Kendali' },
};

export function AppShell({
  route,
  onNavigate,
  theme,
  onToggleTheme,
  savedCount,
  activeKeyLabel,
  userName = 'LarisData User',
  userPlan = 'Member',
  isAdmin = false,
  daysLeft = 30,
  announcement = '',
  syncStatus = 'idle',
  onRefresh,
  onLogout,
  children,
  headerAction,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: NavItem[] = [
    { id: 'beranda', label: 'Beranda', icon: Home, group: 'main' },
    { id: 'konten-trending', label: 'Konten Trending', icon: Flame, group: 'research' },
    { id: 'produk-trending', label: 'Produk Trending', icon: ShoppingBag, group: 'research' },
    { id: 'keyword-volume', label: 'Keyword Volume', icon: BarChart3, group: 'research' },
    { id: 'produk-view', label: 'Produk View', icon: Eye, group: 'research' },
    { id: 'tiktok-tools', label: 'TikTok Tools', icon: Wrench, group: 'research' },
    { id: 'request-layanan', label: 'Request Layanan', icon: Send, group: 'research' },
    { id: 'koleksi', label: 'Koleksi Tersimpan', icon: Bookmark, group: 'workspace', badge: savedCount || undefined },
    { id: 'riwayat', label: 'Riwayat', icon: History, group: 'workspace' },
    { id: 'admin', label: 'Admin Studio', icon: ShieldCheck, group: 'admin' },
  ];

  const mobileTabs: Array<{ id: RouteId; label: string; icon: typeof Flame }> = [
    { id: 'konten-trending', label: 'Konten', icon: Flame },
    { id: 'produk-trending', label: 'Produk', icon: ShoppingBag },
    { id: 'keyword-volume', label: 'Keyword', icon: BarChart3 },
    { id: 'tiktok-tools', label: 'Tools', icon: Wrench },
    { id: 'koleksi', label: 'Koleksi', icon: Bookmark },
  ];

  const currentMeta = ROUTE_META[route];

  const handleSelect = (id: RouteId) => {
    onNavigate(id);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const renderNavSection = (title: string, group: NavItem['group']) => {
    const items = navItems.filter((n) => n.group === group);
    return (
      <div className="flex flex-col gap-0.5">
        <div className="px-3 pt-4 pb-1.5 text-[11px] font-medium tracking-wider text-on-surface-muted/80 uppercase">
          {title}
        </div>
        {items.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 min-h-9 rounded-[8px] text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-promo-container text-promo border border-promo/30'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="text-[11px] font-mono tabular-nums text-promo">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-sidebar text-on-sidebar border-r border-border-subtle">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-border-subtle shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('beranda')}
          className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-promo rounded-[8px]"
        >
          <BrandMark />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Tutup menu"
          className="lg:hidden p-1.5 rounded-[8px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Menu Workspace">
        {renderNavSection('Main Menu', 'main')}
        {renderNavSection('Research Tools', 'research')}
        {renderNavSection('Workspace', 'workspace')}
        {isAdmin && renderNavSection('Manajemen', 'admin')}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-border-subtle shrink-0 flex flex-col gap-2">
        <div className="px-3 py-2.5 rounded-[8px] bg-surface border border-border-subtle">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-on-surface truncate">
              {userName}
            </span>
            <span className="text-[11px] font-medium text-promo shrink-0">{userPlan}</span>
          </div>
          <div className="text-[11px] text-on-surface-muted mt-0.5 font-mono truncate">
            {activeKeyLabel}
          </div>
          <div className="text-[11px] text-on-surface-muted mt-1 flex items-center justify-between tabular-nums">
            <span>{daysLeft === null ? 'Akses penuh' : `Sisa akses: ${daysLeft} hari`}</span>
            <span>ID · IDR</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-[8px] text-[12px] font-medium text-on-surface-muted hover:text-error hover:bg-error-bg/50 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-on-canvas flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[236px] shrink-0 sticky top-0 h-screen z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-canvas/90 backdrop-blur-md border-b border-border-subtle px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-[8px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden">
              <BrandMark size="sm" />
            </div>
            <div className="hidden lg:flex items-center gap-2 text-[13px] min-w-0">
              <span className="text-on-surface-muted whitespace-nowrap shrink-0">
                {currentMeta.group}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-on-surface-muted/60 shrink-0" />
              <span className="font-semibold text-on-surface truncate">
                {currentMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerAction}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                title={syncStatus === 'live' ? 'Cloud SQL Real-Time aktif — klik untuk verifikasi sesi' : 'Muat ulang data'}
                aria-label="Muat ulang data workspace"
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    syncStatus === 'live'
                      ? 'bg-success'
                      : syncStatus === 'syncing'
                      ? 'bg-promo'
                      : 'bg-on-surface-muted/50'
                  }`}
                />
                <span className="hidden md:inline">
                  {syncStatus === 'live' ? 'Live' : syncStatus === 'syncing' ? 'Sync...' : 'Refresh'}
                </span>
                <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Ganti mode warna"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] bg-surface-elevated border border-border-subtle text-on-surface hover:bg-surface-hover text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-promo" />
                  <span className="hidden sm:inline">Mode Terang</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-promo" />
                  <span className="hidden sm:inline">Mode Gelap</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-5 pb-24 lg:pb-10">
          {announcement && route !== 'admin' && (
            <div className="mb-4 px-4 py-2.5 rounded-[8px] bg-promo-container/45 border border-promo/30 text-[12px] text-on-promo-container">
              {announcement}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-sidebar/95 backdrop-blur-md border-t border-border-subtle grid grid-cols-5"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = route === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelect(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-promo' : 'text-on-surface-muted'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
