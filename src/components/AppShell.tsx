import React, { useState } from 'react';
import {
  Baby,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CreditCard,
  FileCheck2,
  Home,
  IdCard,
  Landmark,
  Lock,
  Menu,
  MessageSquare,
  Newspaper,
  Scale,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Siren,
  SmartphoneNfc,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useMkk } from '../context/MkkContext';
import { getTranslations } from '../i18n';
import type { AppRoute } from '../types';
import { MkkLogo } from './MkkLogo';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface NavEntry {
  route: AppRoute;
  labelKey: keyof ReturnType<typeof getTranslations>['apps'];
  icon: React.ComponentType<{ className?: string }>;
  group: 'finance' | 'civic' | 'community' | 'system';
  adminOnly?: boolean;
}

export const ALL_APPS: NavEntry[] = [
  { route: 'home', labelKey: 'home', icon: Home, group: 'system' },
  { route: 'bank', labelKey: 'bank', icon: Landmark, group: 'finance' },
  { route: 'marsvinspay', labelKey: 'marsvinspay', icon: Wallet, group: 'finance' },
  { route: 'nfc', labelKey: 'nfc', icon: SmartphoneNfc, group: 'finance' },
  { route: 'swish', labelKey: 'swish', icon: Send, group: 'finance' },
  { route: 'business', labelKey: 'business', icon: Building2, group: 'finance' },
  { route: 'police', labelKey: 'police', icon: Shield, group: 'civic' },
  { route: 'emergency112', labelKey: 'emergency112', icon: Siren, group: 'civic' },
  { route: 'tax', labelKey: 'tax', icon: Scale, group: 'civic' },
  { route: 'insurance', labelKey: 'insurance', icon: FileCheck2, group: 'civic' },
  { route: 'jobs', labelKey: 'jobs', icon: Briefcase, group: 'civic' },
  { route: 'alert', labelKey: 'alert', icon: ShieldAlert, group: 'civic' },
  { route: 'news', labelKey: 'news', icon: Newspaper, group: 'community' },
  { route: 'store', labelKey: 'store', icon: ShoppingBag, group: 'community' },
  { route: 'chat', labelKey: 'chat', icon: MessageSquare, group: 'community' },
  { route: 'membership', labelKey: 'membership', icon: IdCard, group: 'community' },
  { route: 'calendar', labelKey: 'calendar', icon: Calendar, group: 'community' },
  { route: 'notifications', labelKey: 'notifications', icon: Bell, group: 'system' },
  { route: 'family', labelKey: 'family', icon: Baby, group: 'system' },
  { route: 'profile', labelKey: 'profile', icon: UserCheck, group: 'system' },
  { route: 'settings', labelKey: 'settings', icon: Settings, group: 'system' },
  { route: 'admin', labelKey: 'admin', icon: CreditCard, group: 'system', adminOnly: true },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { route, setRoute, language, isAdmin, profile, unreadNotifCount, mkkCodeRecord, lockWithMkkCode, toast } = useMkk();
  const t = getTranslations(language);
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleApps = ALL_APPS.filter((a) => !a.adminOnly || isAdmin);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentLabel = t.apps[route] ?? t.appName;

  return (
    <div className="min-h-dvh flex bg-[#f4f7fb] dark:bg-[#050914] text-slate-900 dark:text-slate-50 transition-colors">
      <OfflineIndicator language={language} />

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#070d1e] border-r border-slate-200 dark:border-slate-800/80 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="text-left focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg"
          >
            <MkkLogo size={32} showText />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {(['finance', 'civic', 'community', 'system'] as const).map((grp) => {
            const items = visibleApps.filter((a) => a.group === grp && a.route !== 'home');
            return (
              <div key={grp} className="space-y-1">
                {grp === 'finance' && (
                  <button
                    type="button"
                    onClick={() => navigate('home')}
                    className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors mb-2 ${
                      route === 'home'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Home className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.apps.home}</span>
                  </button>
                )}
                <div className="px-3 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {grp === 'finance'
                    ? 'Ekonomi & Företag'
                    : grp === 'civic'
                      ? 'MKK-tjänster'
                      : grp === 'community'
                        ? 'Gemenskap'
                        : 'Konto & System'}
                </div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.route;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{t.apps[item.labelKey]}</span>
                      </span>
                      {item.route === 'notifications' && unreadNotifCount > 0 && (
                        <span className="text-xs tabular-nums font-semibold opacity-90">
                          {unreadNotifCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2">
          <PWAInstallButton language={language} compact />
          <button
            type="button"
            onClick={() => navigate('profile')}
            className="w-full min-h-[44px] px-2.5 rounded-xl flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
          >
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0"
              style={{ backgroundColor: profile?.avatarColor || '#2563eb' }}
            >
              {(profile?.displayName || 'M').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 text-left">
              <div className="text-sm font-medium truncate text-slate-900 dark:text-slate-50">
                {profile?.displayName || 'MKK ID'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                @{profile?.username || 'medborgare'}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-dvh">
        {/* Compact Sticky Top Bar (52px) */}
        <header className="sticky top-0 z-20 h-[52px] px-4 lg:px-8 flex items-center justify-between gap-4 bg-white/90 dark:bg-[#050914]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="lg:hidden shrink-0"
              aria-label="Mitt MKK Startsida"
            >
              <MkkLogo size={28} />
            </button>
            <span className="font-display font-semibold text-base tracking-tight truncate text-slate-900 dark:text-slate-50">
              {currentLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mkkCodeRecord && (
              <button
                type="button"
                onClick={lockWithMkkCode}
                className="min-h-[38px] px-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
                aria-label="Lås med MKK-kod"
                title="Lås med MKK-kod"
              >
                <Lock className="w-4 h-4" />
                <span className="hidden sm:inline">Lås</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={t.apps.notifications}
            >
              <Bell className="w-5 h-5" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 text-[10px] font-bold leading-none bg-sky-500 text-slate-950 rounded-full min-w-[16px] h-4 px-1 inline-flex items-center justify-center tabular-nums">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
              style={{ backgroundColor: profile?.avatarColor || '#2563eb' }}
              aria-label={t.apps.profile}
            >
              {(profile?.displayName || 'M').slice(0, 1).toUpperCase()}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-5 pb-24 lg:pb-10 mkk-enter">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation (56px, total sticky <= 108px < 15% of 844px) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#070d1e]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800/80 pb-safe"
        aria-label="Huvudmeny"
      >
        <div className="grid grid-cols-5 h-14">
          {[
            { r: 'home' as AppRoute, icon: Home, label: t.nav.home },
            { r: 'bank' as AppRoute, icon: Landmark, label: t.nav.bank },
            { r: 'swish' as AppRoute, icon: Send, label: t.nav.swish },
            { r: 'chat' as AppRoute, icon: MessageSquare, label: t.nav.chat },
          ].map((item) => {
            const Icon = item.icon;
            const active = route === item.r || (item.r === 'bank' && (route === 'marsvinspay' || route === 'nfc'));
            return (
              <button
                key={item.r}
                type="button"
                onClick={() => navigate(item.r)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
              menuOpen ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>{t.nav.more}</span>
          </button>
        </div>
      </nav>

      {/* Mobile All-Apps Bottom Sheet */}
      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm">
          <div className="max-h-[82dvh] rounded-t-3xl bg-white dark:bg-[#0b1326] border-t border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto my-2.5 shrink-0" />
            <div className="px-5 pb-3 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
              <h2 className="font-display font-semibold text-base">Alla tjänster i Mitt MKK</h2>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 grid grid-cols-3 gap-3">
              {visibleApps.map((item) => {
                const Icon = item.icon;
                const active = route === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`min-h-[76px] p-2.5 rounded-2xl flex flex-col items-center justify-center gap-2 text-center transition-colors border ${
                      active
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-50 dark:bg-[#111c38] text-slate-800 dark:text-slate-200 border-slate-200/70 dark:border-slate-800'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="text-[11px] font-medium leading-tight">{t.apps[item.labelKey]}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0 flex justify-center">
              <PWAInstallButton language={language} />
            </div>
          </div>
        </div>
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg max-w-[90vw] text-center ${
            toast.kind === 'error'
              ? 'bg-red-600 text-white'
              : toast.kind === 'success'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};
