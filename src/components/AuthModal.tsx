import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Lang, User } from '../types';
import { copy, tError } from '../i18n';
import { ApiError, apiFetch, getOrCreateDeviceClaimId, setInMemorySessionToken } from '../lib/api';

interface AuthModalProps {
  lang: Lang;
  initialMode?: 'login' | 'register' | 'forgot' | 'reset';
  resetToken?: string;
  onClose: () => void;
  onAuthenticated: (user: User, extra?: { freeGameGranted?: string | null; duplicateFreeClaimBlocked?: boolean }) => void;
}

export function AuthModal({
  lang,
  initialMode = 'login',
  resetToken = '',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const t = copy[lang];
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: User; sessionToken: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setInMemorySessionToken(res.sessionToken);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await apiFetch<{
          user: User;
          sessionToken: string;
          freeGameGranted: string | null;
          duplicateFreeClaimBlocked: boolean;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            displayName,
            deviceClaimId: getOrCreateDeviceClaimId(),
          }),
        });
        setInMemorySessionToken(res.sessionToken);
        onAuthenticated(res.user, {
          freeGameGranted: res.freeGameGranted,
          duplicateFreeClaimBlocked: res.duplicateFreeClaimBlocked,
        });
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ ok: boolean; emailDeliveryMode: 'resend' | 'unconfigured' }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setNotice(
          res.emailDeliveryMode === 'resend'
            ? lang === 'ar'
              ? 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.'
              : 'Password reset instructions have been sent to your email.'
            : lang === 'ar'
              ? 'تم إنشاء طلب الاستعادة. خدمة البريد الإلكتروني غير مربوطة بمفتاح إرسال (RESEND_API_KEY) بعد.'
              : 'Reset request logged on server. Email delivery requires RESEND_API_KEY configuration.'
        );
      } else if (mode === 'reset') {
        await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        setNotice(lang === 'ar' ? 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' : 'Password updated. You can now sign in.');
        setMode('login');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(tError(lang, err.code));
      } else {
        setError(tError(lang, undefined));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'login' && t.auth.loginTitle}
            {mode === 'register' && t.auth.registerTitle}
            {mode === 'forgot' && t.auth.forgotTitle}
            {mode === 'reset' && t.auth.resetTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-xs font-medium text-sky-700 dark:text-sky-300">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.auth.displayName}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {mode !== 'reset' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.auth.email}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          {mode === 'reset' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading
              ? '...'
              : mode === 'login'
                ? t.auth.submitLogin
                : mode === 'register'
                  ? t.auth.submitRegister
                  : mode === 'forgot'
                    ? t.auth.submitForgot
                    : t.auth.submitReset}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2 text-xs">
          {mode === 'login' && (
            <>
              <button
                type="button"
                onClick={() => { setError(''); setMode('register'); }}
                className="text-sky-600 dark:text-sky-400 font-semibold text-start hover:underline cursor-pointer"
              >
                {t.auth.noAccount}
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setMode('forgot'); }}
                className="text-slate-500 dark:text-slate-400 text-start hover:underline cursor-pointer"
              >
                {t.auth.forgotLink}
              </button>
            </>
          )}
          {mode === 'register' && (
            <button
              type="button"
              onClick={() => { setError(''); setMode('login'); }}
              className="text-sky-600 dark:text-sky-400 font-semibold text-start hover:underline cursor-pointer"
            >
              {t.auth.hasAccount}
            </button>
          )}
          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => { setError(''); setMode('login'); }}
              className="text-sky-600 dark:text-sky-400 font-semibold text-start hover:underline cursor-pointer"
            >
              {t.auth.backToLogin}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
