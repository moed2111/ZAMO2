import React, { useState } from 'react';
import { Globe, KeyRound, Lock, Moon, Shield, Sun, Users } from 'lucide-react';
import type { Lang, SiteAccessConfig, Theme } from '../types';
import { ApiError, apiFetch, setInMemoryInviteToken } from '../lib/api';
import { ZamoLogo } from './ZamoLogo';

interface SiteAccessGateProps {
  lang: Lang;
  theme: Theme;
  customLogoUrl?: string;
  siteAccess: SiteAccessConfig;
  hasOwnerAccount: boolean;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAccessGranted: () => Promise<void>;
  onJoinRoomCode: (code: string) => void;
  onOpenOwnerAuth: () => void;
}

export function SiteAccessGate({
  lang,
  theme,
  customLogoUrl,
  siteAccess,
  hasOwnerAccount,
  onToggleLang,
  onToggleTheme,
  onAccessGranted,
  onJoinRoomCode,
  onOpenOwnerAuth,
}: SiteAccessGateProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [roomError, setRoomError] = useState('');

  const isBeta = siteAccess.mode === 'beta';
  const title = isBeta
    ? lang === 'ar'
      ? siteAccess.betaTitleAr || 'انتظرونا'
      : siteAccess.betaTitleEn || 'Coming Soon'
    : lang === 'ar'
      ? siteAccess.closedTitleAr || 'الموقع مغلق مؤقتاً'
      : siteAccess.closedTitleEn || 'Temporarily Closed';

  const subtitle = isBeta
    ? lang === 'ar'
      ? siteAccess.betaSubtitleAr || 'فترة تجريبية علشان تظهر بأفضل حلة'
      : siteAccess.betaSubtitleEn || 'We are in a private beta phase to launch at our very best'
    : lang === 'ar'
      ? siteAccess.closedReasonAr || 'نعمل حالياً على تحسينات وتجربة داخلية علشان تظهر المنصة بأفضل حلة.'
      : siteAccess.closedReasonEn || 'We are currently running improvements and testing to launch at our best.';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError(lang === 'ar' ? 'يرجى إدخال كود الدعوة أولاً.' : 'Please enter your invite code.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; betaAccessToken?: string }>('/api/site/verify-invite-code', {
        method: 'POST',
        body: JSON.stringify({ code: cleaned }),
      });
      if (res.betaAccessToken) {
        setInMemoryInviteToken(res.betaAccessToken);
      }
      await onAccessGranted();
    } catch (err) {
      const errCode = err instanceof ApiError ? err.code : '';
      if (errCode === 'CODE_EXPIRED') {
        setError(lang === 'ar' ? 'انتهت صلاحية كود الدعوة هذا.' : 'This invite code has expired.');
      } else if (errCode === 'CODE_EXHAUSTED') {
        setError(lang === 'ar' ? 'تم الوصول للحد الأقصى لاستخدام هذا الكود.' : 'This invite code has reached its usage limit.');
      } else if (errCode === 'TOO_MANY_ATTEMPTS') {
        setError(lang === 'ar' ? 'محاولات كثيرة، يرجى الانتظار قليلاً والمحاولة مجدداً.' : 'Too many attempts. Please wait a bit.');
      } else {
        setError(lang === 'ar' ? 'كود الدعوة غير صحيح أو تم إيقافه.' : 'Invalid or inactive invite code.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (!cleaned) {
      setRoomError(lang === 'ar' ? 'أدخل كود الغرفة أولاً.' : 'Please enter the room code first.');
      return;
    }
    setJoiningRoom(true);
    setRoomError('');
    try {
      await apiFetch(`/api/rooms/lookup/${encodeURIComponent(cleaned)}`);
      onJoinRoomCode(cleaned);
    } catch (err) {
      const errCode = err instanceof ApiError ? err.code : '';
      if (errCode === 'ROOM_CLOSED') {
        setRoomError(lang === 'ar' ? 'هذه الغرفة مغلقة حالياً.' : 'This room is currently closed.');
      } else {
        setRoomError(lang === 'ar' ? 'لم يتم العثور على غرفة نشطة بهذا الكود.' : 'No active room found with that code.');
      }
    } finally {
      setJoiningRoom(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top minimal controls */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between">
        <ZamoLogo customLogoUrl={customLogoUrl} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Centered Gate Surface */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="relative w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-8 sm:p-10 text-center space-y-6 overflow-hidden">
          <div className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-sky-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-20 w-56 h-56 rounded-full bg-violet-500/15 blur-3xl" />

          <div className="relative mx-auto w-14 h-14 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500 dark:text-sky-400">
            {isBeta ? <KeyRound className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
          </div>

          <div className="relative space-y-3">
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
              {subtitle}
            </p>
          </div>

          {isBeta && (
            <div className="relative pt-2 space-y-5">
              <form onSubmit={handleSubmit} className="space-y-3 text-start">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 text-center">
                  {lang === 'ar'
                    ? 'إذا كان عندك كود دعوة (لإنشاء الغرف وتجربة المنصة) دخله هنا'
                    : 'Have an invite code to host rooms & test? Enter it below'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    setError('');
                  }}
                  placeholder="ZAMO-XXXXXX"
                  autoComplete="off"
                  className="w-full px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center font-mono-tabular text-base font-bold tracking-widest text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                />
                {error && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400 text-center">{error}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white font-bold text-sm transition-colors cursor-pointer"
                >
                  {submitting
                    ? lang === 'ar'
                      ? 'جاري التحقق...'
                      : 'Verifying...'
                    : lang === 'ar'
                      ? 'دخول بالكود'
                      : 'Enter with Code'}
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs font-semibold text-slate-400">
                  {lang === 'ar' ? 'أو' : 'OR'}
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <form onSubmit={handleJoinRoom} className="space-y-3 text-start">
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Users className="w-3.5 h-3.5 text-violet-500" />
                    <span>{lang === 'ar' ? 'عندك كود غرفة من خويك؟' : 'Joining a friend’s room?'}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'ادخل الغرفة مباشرة بدون كود دعوة أو تسجيل دخول'
                      : 'Join directly without an invite code or signing in'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={roomCode}
                    onChange={(e) => {
                      setRoomCode(e.target.value.toUpperCase());
                      setRoomError('');
                    }}
                    placeholder={lang === 'ar' ? 'كود الغرفة' : 'Room Code'}
                    autoComplete="off"
                    className="flex-1 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-center font-mono-tabular text-sm font-bold tracking-widest text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={joiningRoom}
                    className="px-5 py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-bold text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {joiningRoom
                      ? lang === 'ar'
                        ? 'جاري...'
                        : 'Checking...'
                      : lang === 'ar'
                        ? 'دخول الغرفة'
                        : 'Join Room'}
                  </button>
                </div>
                {roomError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400 text-center">{roomError}</p>
                )}
              </form>
            </div>
          )}

          <div className="relative pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-center">
            <button
              type="button"
              onClick={onOpenOwnerAuth}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-300 transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>
                {hasOwnerAccount
                  ? lang === 'ar'
                    ? 'دخول المالك'
                    : 'Owner Sign In'
                  : lang === 'ar'
                    ? 'إعداد حساب المالك'
                    : 'Setup Owner Account'}
              </span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
