import React, { useState } from 'react';
import { LogOut, MailCheck, Play, Trash2 } from 'lucide-react';
import type { Game, Lang, OrderRecord, OwnedGame, User } from '../types';
import { apiFetch, setInMemorySessionToken } from '../lib/api';
import { AVATAR_OPTIONS, PlayerAvatar } from './Avatars';
import { GameCoverVisual } from './ZamoLogo';

interface ProfileViewProps {
  lang: Lang;
  user: User;
  ownedGames: OwnedGame[];
  orders: OrderRecord[];
  allGames: Game[];
  onRefreshProfile: () => Promise<void>;
  onLogout: () => Promise<void>;
  onHostGame: (game: Game) => void;
}

export function ProfileView({
  lang,
  user,
  ownedGames,
  orders,
  allGames,
  onRefreshProfile,
  onLogout,
  onHostGame,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [avatarId, setAvatarId] = useState(user.avatar_id || 'avatar-1');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, avatarId, avatarUrl }),
      });
      await onRefreshProfile();
      setMsg(lang === 'ar' ? 'تم تحديث الملف الشخصي بنجاح.' : 'Profile updated successfully.');
    } catch {
      setMsg(lang === 'ar' ? 'تعذر حفظ التغييرات.' : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerify = async () => {
    const res = await apiFetch<{ emailDeliveryMode: string }>('/api/auth/resend-verification', { method: 'POST' });
    setMsg(
      res.emailDeliveryMode === 'resend'
        ? lang === 'ar'
          ? 'تم إرسال رسالة التحقق إلى بريدك الإلكتروني.'
          : 'Verification email sent.'
        : lang === 'ar'
          ? 'خدمة إرسال البريد غير مفعّلة بعد (يتطلب RESEND_API_KEY).'
          : 'Email delivery requires RESEND_API_KEY on server.'
    );
  };

  const handleDeleteAccount = async () => {
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    setInMemorySessionToken(null);
    await onLogout();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="flex items-center gap-4">
          <PlayerAvatar avatarId={user.avatar_id} avatarUrl={user.avatar_url} name={user.display_name} size={56} />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">{user.display_name}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {user.email} ·{' '}
              <span className={user.email_verified ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {user.email_verified
                  ? lang === 'ar'
                    ? 'بريد موثق'
                    : 'Verified email'
                  : lang === 'ar'
                    ? 'بانتظار توثيق البريد'
                    : 'Email unverified'}
              </span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {!user.email_verified && (
            <button
              type="button"
              onClick={handleResendVerify}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <MailCheck className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إرسال رابط التوثيق' : 'Resend verification'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sm text-sky-700 dark:text-sky-300">
          {msg}
        </div>
      )}

      {/* Owned Games Library */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {lang === 'ar' ? 'مكتبة ألعابي' : 'My Games Library'}
        </h2>
        {ownedGames.length === 0 ? (
          <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            {lang === 'ar' ? 'لا توجد ألعاب في مكتبتك حتى الآن.' : 'No games in your library yet.'}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {ownedGames.map((og) => {
              const fullGame = allGames.find((g) => g.id === og.game_id);
              const title = lang === 'ar' ? og.title_ar : og.title_en;
              return (
                <div
                  key={og.game_id}
                  className="rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col"
                >
                  <div className="aspect-[16/9] bg-slate-950">
                    <GameCoverVisual coverImage={og.cover_image} title={title} />
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white">{title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {og.acquisition_type === 'free_signup'
                          ? lang === 'ar'
                            ? 'هدية التسجيل المجانية'
                            : 'Free signup game'
                          : og.acquisition_type === 'admin_grant'
                            ? lang === 'ar'
                              ? 'منحة إدارية'
                              : 'Admin grant'
                            : lang === 'ar'
                              ? 'تم الشراء'
                              : 'Purchased'}
                      </p>
                    </div>
                    {fullGame && (
                      <button
                        type="button"
                        onClick={() => onHostGame(fullGame)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إنشاء غرفة' : 'Host Room'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Profile & Purchase History */}
      <div className="grid lg:grid-cols-12 gap-8">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5"
        >
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'تعديل الملف الشخصي' : 'Edit Profile'}
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'الاسم الظاهر' : 'Display Name'}
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              {lang === 'ar' ? 'اختر الصورة الرمزية' : 'Choose Avatar'}
            </label>
            <div className="flex flex-wrap gap-2">
              {AVATAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAvatarId(opt.id)}
                  className={`p-1 rounded-xl border-2 transition-all cursor-pointer ${
                    avatarId === opt.id ? 'border-sky-500 scale-105' : 'border-transparent'
                  }`}
                >
                  <PlayerAvatar avatarId={opt.id} name={displayName} size={36} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'أو رابط صورة رمزية خارجية (اختياري)' : 'Or custom avatar URL (optional)'}
            </label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
          >
            {saving ? '...' : lang === 'ar' ? 'حفظ التغييرات' : 'Save Changes'}
          </button>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'حذف الحساب نهائياً' : 'Delete Account'}</span>
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {lang === 'ar'
                    ? 'ملاحظة: حذف الحساب لا يتيح المطالبة بلعبة مجانية ثانية عند إعادة التسجيل.'
                    : 'Note: Deleting your account will not reset your one-time free game eligibility.'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white cursor-pointer"
                  >
                    {lang === 'ar' ? 'تأكيد الحذف' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'سجل المشتريات' : 'Purchase History'}
          </h2>
          {orders.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'لا توجد عمليات شراء مسجلة بعد.' : 'No orders recorded yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 text-start">{lang === 'ar' ? 'اللعبة' : 'Game'}</th>
                    <th className="py-2.5 text-start">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                    <th className="py-2.5 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                    <th className="py-2.5 text-start">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-3 font-medium text-slate-900 dark:text-white">
                        {lang === 'ar' ? ord.title_ar : ord.title_en}
                      </td>
                      <td className="py-3 font-mono-tabular">
                        {ord.amount_sar} {lang === 'ar' ? 'ر.س' : 'SAR'}
                      </td>
                      <td className="py-3">
                        <span
                          className={
                            ord.status === 'paid'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                          }
                        >
                          {ord.status === 'paid'
                            ? lang === 'ar'
                              ? 'مدفوع وموثق'
                              : 'Paid & Verified'
                            : ord.bank_transfer_status === 'submitted'
                              ? lang === 'ar'
                                ? `بانتظار مراجعة الحوالة (${ord.bank_reference || ''})`
                                : `Transfer Under Review (${ord.bank_reference || ''})`
                              : ord.bank_transfer_status === 'rejected'
                                ? lang === 'ar'
                                  ? 'الحوالة مرفوضة - يرجى التواصل مع الدعم'
                                  : 'Transfer Rejected'
                                : lang === 'ar'
                                  ? 'بانتظار الدفع'
                                  : ord.status}
                        </span>
                      </td>
                      <td className="py-3 font-mono-tabular text-xs text-slate-500">
                        {new Date(ord.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
