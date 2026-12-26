import React, { useState } from 'react';
import { Menu, Moon, Sun, X, Globe, Shield, MessageSquarePlus, Heart, ExternalLink } from 'lucide-react';
import type { AppView, Lang, SupportLinkConfig, Theme, User } from '../types';
import { copy } from '../i18n';
import { ZamoLogo } from './ZamoLogo';

interface NavbarProps {
  lang: Lang;
  theme: Theme;
  user: User | null;
  customLogoUrl?: string;
  supportLink?: SupportLinkConfig;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onNavigate: (view: AppView, anchorId?: string) => void;
  onOpenAuth: () => void;
  onOpenSuggestions: () => void;
}

export function Navbar({
  lang,
  theme,
  user,
  customLogoUrl,
  supportLink,
  onToggleLang,
  onToggleTheme,
  onNavigate,
  onOpenAuth,
  onOpenSuggestions,
}: NavbarProps) {
  const t = copy[lang];
  const [mobileOpen, setMobileOpen] = useState(false);

  const safeSupportUrl = (() => {
    if (!supportLink?.enabled || !supportLink.url) return '';
    try {
      const parsed = new URL(supportLink.url.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
      return '';
    }
  })();
  const supportLabel =
    (lang === 'ar' ? supportLink?.labelAr : supportLink?.labelEn)?.trim() ||
    (lang === 'ar' ? 'ادعمنا علشان نستمر' : 'Support Us to Keep Going');

  const handleNav = (view: AppView, anchorId?: string) => {
    setMobileOpen(false);
    onNavigate(view, anchorId);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#090D16]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-500 rounded-lg"
          aria-label="ZAMO Home"
        >
          <ZamoLogo customLogoUrl={customLogoUrl} />
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => handleNav('home', 'top')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.home}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'our-games')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.games}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'new-games')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.newGames}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'most-played')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.mostPlayed}
          </button>
          <button
            type="button"
            onClick={() => handleNav('support')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.support}
          </button>
        </nav>

        {/* Zone 3: Primary Action + Compact Lang/Theme controls */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل للعربية'}
          >
            <Globe className="w-4 h-4" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user?.isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{t.nav.admin}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (user ? handleNav('profile') : onOpenAuth())}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-sky-500 hover:bg-sky-600 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? user.display_name : t.nav.login}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={lang === 'ar' ? 'القائمة' : 'Menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Menu Drawer (3-line menu on desktop & mobile) */}
      {mobileOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090D16] px-4 py-4">
          <div className="max-w-7xl mx-auto space-y-2">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenSuggestions();
            }}
            className="w-full flex items-center gap-2.5 text-start px-3 py-3 rounded-xl text-sm font-bold text-sky-600 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>{lang === 'ar' ? 'اقتراحات' : 'Suggestions'}</span>
          </button>
          {safeSupportUrl && (
            <a
              href={safeSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="w-full flex items-center justify-between gap-2.5 text-start px-3 py-3 rounded-xl text-sm font-bold text-rose-600 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Heart className="w-4 h-4 shrink-0" />
                <span>{supportLabel}</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </a>
          )}
          <button
            type="button"
            onClick={() => handleNav('home', 'top')}
            className="w-full text-start px-3 py-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.nav.home}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'our-games')}
            className="w-full text-start px-3 py-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.nav.games}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'new-games')}
            className="w-full text-start px-3 py-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.nav.newGames}
          </button>
          <button
            type="button"
            onClick={() => handleNav('home', 'most-played')}
            className="w-full text-start px-3 py-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.nav.mostPlayed}
          </button>
          <button
            type="button"
            onClick={() => handleNav('support')}
            className="w-full text-start px-3 py-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.nav.support}
          </button>
          {user?.isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className="w-full text-start px-3 py-3 rounded-xl text-sm font-semibold text-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40"
            >
              {t.nav.admin}
            </button>
          )}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleLang}
              className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {lang === 'ar' ? 'English' : 'العربية'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex-1 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {theme === 'dark' ? (lang === 'ar' ? 'الوضع النهاري' : 'Light Mode') : (lang === 'ar' ? 'الوضع الداكن' : 'Dark Mode')}
            </button>
          </div>
          </div>
        </div>
      )}
    </header>
  );
}
