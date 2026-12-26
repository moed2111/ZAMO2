import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FlaskConical,
  Heart,
  KeyRound,
  Lock,
  Plus,
  Power,
  Rocket,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  InviteCodeRecord,
  Lang,
  RevenueEntry,
  RevenueSource,
  RevenueSummary,
  SiteAccessConfig,
  SiteAccessMode,
  SuggestionRecord,
  SupportLinkConfig,
} from '../types';
import { ApiError, apiFetch } from '../lib/api';

/* =====================================================================
 * 1. Site Status & Launch Panel (Beta / Closed / Live)
 * ===================================================================== */
interface AdminSiteStatusPanelProps {
  lang: Lang;
  onChanged: () => Promise<void>;
}

export function AdminSiteStatusPanel({ lang, onChanged }: AdminSiteStatusPanelProps) {
  const [form, setForm] = useState<SiteAccessConfig>({
    mode: 'beta',
    betaTitleAr: 'انتظرونا',
    betaTitleEn: 'Coming Soon',
    betaSubtitleAr: 'فترة تجريبية علشان تظهر بأفضل حلة',
    betaSubtitleEn: 'We are in a private beta phase to launch at our very best',
    closedTitleAr: 'الموقع مغلق مؤقتاً',
    closedTitleEn: 'Temporarily Closed',
    closedReasonAr: 'نعمل حالياً على تحسينات وتجربة داخلية علشان تظهر المنصة بأفضل حلة. شكراً لصبركم!',
    closedReasonEn: 'We are currently running improvements and testing to launch at our best. Thank you for your patience!',
  });
  const [stats, setStats] = useState({ totalInviteCodes: 0, activeInviteCodes: 0, totalCodeUses: 0, newSuggestions: 0 });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await apiFetch<{ siteAccess: SiteAccessConfig; stats: typeof stats }>('/api/admin/site-access');
    setForm(res.siteAccess);
    setStats(res.stats);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const handleSave = async (overrideMode?: SiteAccessMode) => {
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const payload = overrideMode ? { ...form, mode: overrideMode } : form;
      const res = await apiFetch<{ ok: boolean; siteAccess: SiteAccessConfig }>('/api/admin/site-access', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setForm(res.siteAccess);
      await onChanged();
      setSavedMsg(
        overrideMode === 'live'
          ? lang === 'ar'
            ? 'تم إطلاق الموقع بالكامل للجميع مجاناً!'
            : 'Site is now fully launched for everyone!'
          : lang === 'ar'
            ? 'تم حفظ حالة الموقع بنجاح.'
            : 'Site status saved successfully.'
      );
    } catch {
      setError(lang === 'ar' ? 'تعذر حفظ الإعدادات.' : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const modes: Array<{
    id: SiteAccessMode;
    titleAr: string;
    titleEn: string;
    descAr: string;
    descEn: string;
    Icon: typeof FlaskConical;
  }> = [
    {
      id: 'beta',
      titleAr: 'تجريبي (انتظرونا + كود دعوة)',
      titleEn: 'Private Beta (Invite Code)',
      descAr: 'يظهر للزوار «انتظرونا» ورسالة الفترة التجريبية، ولا يدخل إلا من يملك كود دعوة من لوحة الأكواد.',
      descEn: 'Visitors see Coming Soon and must enter an active invite code to preview the site.',
      Icon: FlaskConical,
    },
    {
      id: 'closed',
      titleAr: 'إغلاق الموقع مؤقتاً',
      titleEn: 'Closed / Maintenance',
      descAr: 'يُغلق الموقع عن الجميع (ما عدا المالك) وتظهر رسالة سبب الإغلاق التي تكتبها بالأسفل.',
      descEn: 'Site is closed for all visitors (owner still has access) with your reason message.',
      Icon: Lock,
    },
    {
      id: 'live',
      titleAr: 'الإطلاق الكامل للجميع',
      titleEn: 'Full Public Launch',
      descAr: 'يفتح الموقع بالكامل لكل الزوار مجاناً بدون الحاجة لأي كود دعوة.',
      descEn: 'Opens the entire platform freely to all visitors without any invite code.',
      Icon: Rocket,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'الحالة الحالية' : 'Current Mode'}
          </div>
          <div className="mt-1 text-base font-extrabold text-sky-600 dark:text-sky-400">
            {form.mode === 'beta'
              ? lang === 'ar'
                ? 'تجريبي'
                : 'Beta'
              : form.mode === 'closed'
                ? lang === 'ar'
                  ? 'مغلق'
                  : 'Closed'
                : lang === 'ar'
                  ? 'مُطلق للجميع'
                  : 'Live'}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'الأكواد النشطة' : 'Active Codes'}
          </div>
          <div className="mt-1 font-mono-tabular text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.activeInviteCodes}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'مرات الدخول بالأكواد' : 'Code Uses'}
          </div>
          <div className="mt-1 font-mono-tabular text-xl font-extrabold text-slate-900 dark:text-white">
            {stats.totalCodeUses}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'اقتراحات جديدة' : 'New Suggestions'}
          </div>
          <div className="mt-1 font-mono-tabular text-xl font-extrabold text-violet-600 dark:text-violet-400">
            {stats.newSuggestions}
          </div>
        </div>
      </div>

      {/* Mode Cards */}
      <div className="grid md:grid-cols-3 gap-4">
        {modes.map(({ id, titleAr, titleEn, descAr, descEn, Icon }) => {
          const active = form.mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, mode: id }))}
              className={`text-start p-5 rounded-2xl border transition-all space-y-2 cursor-pointer ${
                active
                  ? id === 'live'
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : id === 'closed'
                      ? 'border-rose-500 bg-rose-500/10'
                      : 'border-sky-500 bg-sky-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon
                  className={`w-5 h-5 ${
                    active
                      ? id === 'live'
                        ? 'text-emerald-500'
                        : id === 'closed'
                          ? 'text-rose-500'
                          : 'text-sky-500'
                      : 'text-slate-400'
                  }`}
                />
                {active && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
              </div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {lang === 'ar' ? titleAr : titleEn}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'ar' ? descAr : descEn}
              </p>
            </button>
          );
        })}
      </div>

      {/* Editable Messages */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <h3 className="font-bold text-base text-slate-900 dark:text-white">
          {lang === 'ar' ? 'نصوص رسالة الانتظار والإغلاق' : 'Beta & Maintenance Messages'}
        </h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'عنوان شاشة التجريبي (عربي)' : 'Beta Title (Arabic)'}
            </label>
            <input
              type="text"
              value={form.betaTitleAr}
              onChange={(e) => setForm((p) => ({ ...p, betaTitleAr: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'النص الفرعي للتجريبي (عربي)' : 'Beta Subtitle (Arabic)'}
            </label>
            <input
              type="text"
              value={form.betaSubtitleAr}
              onChange={(e) => setForm((p) => ({ ...p, betaSubtitleAr: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'عنوان الإغلاق المؤقت (عربي)' : 'Closed Title (Arabic)'}
            </label>
            <input
              type="text"
              value={form.closedTitleAr}
              onChange={(e) => setForm((p) => ({ ...p, closedTitleAr: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'سبب الإغلاق (عربي)' : 'Closed Reason (Arabic)'}
            </label>
            <textarea
              rows={2}
              value={form.closedReasonAr}
              onChange={(e) => setForm((p) => ({ ...p, closedReasonAr: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white resize-none"
            />
          </div>
        </div>

        {savedMsg && <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
        {error && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
          >
            {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ التغييرات' : 'Save Changes'}
          </button>
          {form.mode !== 'live' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('live')}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              <Rocket className="w-4 h-4" />
              <span>{lang === 'ar' ? 'الإطلاق الكامل الآن' : 'Launch Publicly Now'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
 * 2. Invite Codes Management Panel (الأكواد والدعوات)
 * ===================================================================== */
export function AdminInviteCodesPanel({ lang }: { lang: Lang }) {
  const [codes, setCodes] = useState<InviteCodeRecord[]>([]);
  const [newCode, setNewCode] = useState('');
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState('0');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await apiFetch<{ inviteCodes: InviteCodeRecord[] }>('/api/admin/invite-codes');
    setCodes(res.inviteCodes || []);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      await apiFetch('/api/admin/invite-codes', {
        method: 'POST',
        body: JSON.stringify({
          code: newCode.trim().toUpperCase(),
          label: label.trim(),
          maxUses: Number(maxUses || 0),
          expiresAt: expiresAt.trim(),
          notes: notes.trim(),
        }),
      });
      setNewCode('');
      setLabel('');
      setMaxUses('0');
      setExpiresAt('');
      setNotes('');
      await load();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (code === 'CODE_ALREADY_EXISTS') {
        setError(lang === 'ar' ? 'هذا الكود موجود مسبقاً، اختر كوداً آخر.' : 'Code already exists.');
      } else if (code === 'INVALID_CODE_LENGTH') {
        setError(lang === 'ar' ? 'يجب أن يكون الكود بين 3 و32 حرفاً.' : 'Code must be 3–32 characters.');
      } else {
        setError(lang === 'ar' ? 'تعذر إنشاء الكود.' : 'Could not create invite code.');
      }
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (item: InviteCodeRecord) => {
    await apiFetch(`/api/admin/invite-codes/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: item.is_active !== 1 }),
    });
    await load();
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/admin/invite-codes/${id}`, { method: 'DELETE' });
    await load();
  };

  const copyCode = async (item: InviteCodeRecord) => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-sky-500" />
          <h3 className="font-bold text-base text-slate-900 dark:text-white">
            {lang === 'ar' ? 'إضافة كود دعوة جديد' : 'Create Invite Code'}
          </h3>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الكود (اتركه فارغاً للتوليد التلقائي)' : 'Code (blank = auto)'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              placeholder="VIP-2026"
              maxLength={32}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'لمن هذا الكود؟ (مثال: اسم المشهور)' : 'Label / Creator Name'}
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={lang === 'ar' ? 'تجربة المشهور فلان' : 'Creator preview'}
              maxLength={100}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'الحد الأقصى للاستخدام (0 = مفتوح)' : 'Max Uses (0 = unlimited)'}
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'تاريخ الانتهاء (اختياري)' : 'Expiry Date (optional)'}
            </label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={lang === 'ar' ? 'ملاحظات داخلية (اختياري)...' : 'Internal notes (optional)...'}
            maxLength={300}
            className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'ar' ? 'إنشاء الكود' : 'Add Code'}</span>
          </button>
        </div>
        {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      </form>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {codes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'لا توجد أكواد دعوة بعد. أنشئ أول كود بالأعلى لمشاركته مع المجربين.' : 'No invite codes yet.'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الكود' : 'Code'}</th>
                <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الوصف' : 'Label'}</th>
                <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الاستخدام' : 'Uses'}</th>
                <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {codes.map((item) => {
                const expired = Boolean(item.expires_at && !Number.isNaN(Date.parse(item.expires_at)) && Date.parse(item.expires_at) < Date.now());
                const exhausted = item.max_uses > 0 && item.used_count >= item.max_uses;
                const active = item.is_active === 1 && !expired && !exhausted;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono-tabular font-bold text-slate-900 dark:text-white whitespace-nowrap" dir="ltr">
                      <button
                        type="button"
                        onClick={() => copyCode(item)}
                        className="inline-flex items-center gap-1.5 hover:text-sky-500 cursor-pointer"
                      >
                        <span>{item.code}</span>
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === item.id && (
                          <span className="text-[11px] font-sans text-emerald-500">
                            {lang === 'ar' ? 'تم النسخ' : 'Copied'}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{item.label || '—'}</div>
                      {item.notes && <div className="text-xs text-slate-500 dark:text-slate-400">{item.notes}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.used_count} / {item.max_uses === 0 ? '∞' : item.max_uses}
                      {item.expires_at && (
                        <div className="text-[11px] text-slate-400">{item.expires_at}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-bold ${
                          active
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {item.is_active !== 1
                          ? lang === 'ar'
                            ? 'موقوف'
                            : 'Disabled'
                          : expired
                            ? lang === 'ar'
                              ? 'منتهي'
                              : 'Expired'
                            : exhausted
                              ? lang === 'ar'
                                ? 'مكتمل'
                                : 'Exhausted'
                              : lang === 'ar'
                                ? 'نشط'
                                : 'Active'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleActive(item)}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title={item.is_active === 1 ? (lang === 'ar' ? 'إيقاف' : 'Disable') : (lang === 'ar' ? 'تفعيل' : 'Enable')}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title={lang === 'ar' ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* =====================================================================
 * 3. Suggestions Inbox Panel (الاقتراحات)
 * ===================================================================== */
export function AdminSuggestionsPanel({ lang }: { lang: Lang }) {
  const [items, setItems] = useState<SuggestionRecord[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (typeFilter) qs.set('type', typeFilter);
    if (statusFilter) qs.set('status', statusFilter);
    const res = await apiFetch<{ suggestions: SuggestionRecord[] }>(`/api/admin/suggestions?${qs.toString()}`);
    setItems(res.suggestions || []);
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const updateStatus = async (id: string, status: SuggestionRecord['status']) => {
    await apiFetch(`/api/admin/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  };

  const remove = async (id: string) => {
    await apiFetch(`/api/admin/suggestions/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <option value="">{lang === 'ar' ? 'كل الأنواع' : 'All Types'}</option>
          <option value="game">{lang === 'ar' ? 'إضافة لعبة' : 'New Game'}</option>
          <option value="questions">{lang === 'ar' ? 'اقتراح أسئلة' : 'Questions'}</option>
          <option value="other">{lang === 'ar' ? 'أخرى' : 'Other'}</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <option value="">{lang === 'ar' ? 'كل الحالات' : 'All Statuses'}</option>
          <option value="new">{lang === 'ar' ? 'جديد' : 'New'}</option>
          <option value="reviewed">{lang === 'ar' ? 'تمت المراجعة' : 'Reviewed'}</option>
          <option value="accepted">{lang === 'ar' ? 'مقبول' : 'Accepted'}</option>
          <option value="rejected">{lang === 'ar' ? 'مرفوض' : 'Rejected'}</option>
        </select>
      </div>

      {items.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          {lang === 'ar' ? 'لا توجد اقتراحات حالياً.' : 'No suggestions yet.'}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((s) => (
            <div
              key={s.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span className="text-sky-600 dark:text-sky-400">
                      {s.type === 'game'
                        ? lang === 'ar'
                          ? 'إضافة لعبة'
                          : 'New Game'
                        : s.type === 'questions'
                          ? lang === 'ar'
                            ? `اقتراح أسئلة${s.game_name ? ` — ${s.game_name}` : ''}`
                            : `Questions${s.game_name ? ` — ${s.game_name}` : ''}`
                          : lang === 'ar'
                            ? 'اقتراح عام'
                            : 'General'}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-500 dark:text-slate-400 font-normal">
                      {s.sender_name || (lang === 'ar' ? 'زائر' : 'Visitor')}
                      {s.sender_contact ? ` (${s.sender_contact})` : ''}
                    </span>
                  </div>
                  {s.title && <h4 className="font-bold text-slate-900 dark:text-white">{s.title}</h4>}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={s.status}
                    onChange={(e) => updateStatus(s.id, e.target.value as SuggestionRecord['status'])}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="new">{lang === 'ar' ? 'جديد' : 'New'}</option>
                    <option value="reviewed">{lang === 'ar' ? 'تمت المراجعة' : 'Reviewed'}</option>
                    <option value="accepted">{lang === 'ar' ? 'مقبول' : 'Accepted'}</option>
                    <option value="rejected">{lang === 'ar' ? 'مرفوض' : 'Rejected'}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {s.details && (
                <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {s.details}
                </p>
              )}

              {s.qaItems && s.qaItems.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {s.qaItems.map((qa, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {idx + 1}. {qa.question}
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">{qa.answer}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
 * 4. Support / Donation Link Panel (رابط الدعم)
 * ===================================================================== */
export function AdminSupportLinkPanel({
  lang,
  onChanged,
}: {
  lang: Lang;
  onChanged: () => Promise<void>;
}) {
  const [form, setForm] = useState<SupportLinkConfig>({
    enabled: false,
    labelAr: 'ادعمنا علشان نستمر',
    labelEn: 'Support Us to Keep Going',
    descriptionAr: 'المنصة مجانية بالكامل للجميع، دعمكم يساعدنا نطوّر ألعاب أكثر ونستمر.',
    descriptionEn: 'The platform is 100% free for everyone. Your support helps us build more games.',
    url: '',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ supportLink: SupportLinkConfig }>('/api/admin/support-link')
      .then((res) => setForm(res.supportLink))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const res = await apiFetch<{ ok: boolean; supportLink: SupportLinkConfig }>('/api/admin/support-link', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setForm(res.supportLink);
      await onChanged();
      setSavedMsg(lang === 'ar' ? 'تم حفظ رابط الدعم وتحديث القائمة والصفحة الرئيسية.' : 'Support link saved.');
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (code === 'INVALID_SUPPORT_URL') {
        setError(
          lang === 'ar'
            ? 'يرجى إدخال رابط صحيح يبدأ بـ https:// أو http://'
            : 'Please enter a valid URL starting with https:// or http://'
        );
      } else {
        setError(lang === 'ar' ? 'تعذر حفظ رابط الدعم.' : 'Failed to save support link.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {lang === 'ar' ? 'إعدادات رابط الدعم' : 'Support Link Settings'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'يظهر هذا الرابط في القائمة ذات الثلاث خطوط وأسفل الصفحة الرئيسية.'
                  : 'Shown inside the three-line menu and at the bottom of the home page.'}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
              className="w-4 h-4 accent-sky-500"
            />
            <span>{lang === 'ar' ? 'إظهار رابط الدعم' : 'Enable Support Link'}</span>
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'رابط الدعم (مثال: رابط سلة، باي بال، STC Pay، إلخ)' : 'Support URL (https://...)'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={form.url}
              onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))}
              placeholder="https://example.com/support"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono-tabular text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'عنوان الرابط (عربي)' : 'Link Title (Arabic)'}
            </label>
            <input
              type="text"
              value={form.labelAr}
              onChange={(e) => setForm((p) => ({ ...p, labelAr: e.target.value }))}
              placeholder="ادعمنا علشان نستمر"
              maxLength={80}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'عنوان الرابط (إنجليزي)' : 'Link Title (English)'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={form.labelEn}
              onChange={(e) => setForm((p) => ({ ...p, labelEn: e.target.value }))}
              placeholder="Support Us to Keep Going"
              maxLength={80}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'وصف قصير أسفل الصفحة الرئيسية (عربي - اختياري)' : 'Short Description (Arabic - optional)'}
            </label>
            <textarea
              rows={2}
              value={form.descriptionAr}
              onChange={(e) => setForm((p) => ({ ...p, descriptionAr: e.target.value }))}
              maxLength={260}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white resize-none focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {lang === 'ar' ? 'وصف قصير (إنجليزي - اختياري)' : 'Short Description (English - optional)'}
            </label>
            <textarea
              rows={2}
              dir="ltr"
              value={form.descriptionEn}
              onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
              maxLength={260}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white resize-none focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Live Preview */}
        <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-400">
              {lang === 'ar' ? 'معاينة الظهور في الصفحة الرئيسية:' : 'Home page preview:'}
            </div>
            <div className="font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? form.labelAr || 'ادعمنا علشان نستمر' : form.labelEn || 'Support Us to Keep Going'}
            </div>
            {(lang === 'ar' ? form.descriptionAr : form.descriptionEn) && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? form.descriptionAr : form.descriptionEn}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold shrink-0 self-start sm:self-center">
            <Heart className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? form.labelAr || 'ادعمنا علشان نستمر' : form.labelEn || 'Support Us'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </div>

        {savedMsg && <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
        {error && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
        >
          {saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ رابط الدعم' : 'Save Support Link'}
        </button>
      </div>
    </form>
  );
}

/* =====================================================================
 * 5. Revenue Ledger Panel (الإيرادات)
 * ===================================================================== */
export function AdminRevenuePanel({
  lang,
  onChanged,
}: {
  lang: Lang;
  onChanged?: () => Promise<void>;
}) {
  const [entries, setEntries] = useState<RevenueEntry[]>([]);
  const [summary, setSummary] = useState<RevenueSummary>({
    totalSar: 0,
    sponsorAdsSar: 0,
    adsenseSar: 0,
    supportLinksSar: 0,
    count: 0,
  });
  const [sourceFilter, setSourceFilter] = useState<'' | RevenueSource>('');
  const [source, setSource] = useState<RevenueSource>('adsense');
  const [amountSar, setAmountSar] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [recordedDate, setRecordedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const qs = sourceFilter ? `?source=${encodeURIComponent(sourceFilter)}` : '';
    const res = await apiFetch<{ entries: RevenueEntry[]; summary: RevenueSummary }>(
      `/api/admin/revenue${qs}`
    );
    setEntries(res.entries || []);
    if (res.summary) setSummary(res.summary);
  }, [sourceFilter]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const sourceLabel = (src: RevenueSource) => {
    if (src === 'sponsor_ad') return lang === 'ar' ? 'إعلانات الرعاة' : 'Sponsor Ads';
    if (src === 'adsense') return lang === 'ar' ? 'إعلانات قوقل' : 'Google AdSense';
    return lang === 'ar' ? 'روابط الدعم' : 'Support Links';
  };

  const sourceColor = (src: RevenueSource) => {
    if (src === 'sponsor_ad') return 'text-violet-600 dark:text-violet-400';
    if (src === 'adsense') return 'text-sky-600 dark:text-sky-400';
    return 'text-rose-600 dark:text-rose-400';
  };

  const formatSar = (val: number) => {
    const n = Number(val || 0);
    return Number.isInteger(n) ? `${n} SAR` : `${n.toFixed(2)} SAR`;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const parsed = Number(amountSar);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErr(lang === 'ar' ? 'أدخل مبلغاً صحيحاً أكبر من صفر.' : 'Enter a valid amount greater than 0.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/revenue', {
        method: 'POST',
        body: JSON.stringify({
          source,
          amountSar: parsed,
          title: title.trim(),
          notes: notes.trim(),
          recordedDate,
        }),
      });
      setAmountSar('');
      setTitle('');
      setNotes('');
      setMsg(lang === 'ar' ? 'تم تسجيل الإيراد بنجاح.' : 'Revenue entry recorded.');
      await load();
      if (onChanged) await onChanged();
    } catch (error) {
      setErr(
        error instanceof ApiError
          ? error.code === 'INVALID_REVENUE_AMOUNT'
            ? lang === 'ar'
              ? 'قيمة المبلغ غير صالحة.'
              : 'Invalid amount.'
            : error.code
          : lang === 'ar'
            ? 'تعذر حفظ الإيراد.'
            : 'Failed to save revenue.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/admin/revenue/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
      await load();
      if (onChanged) await onChanged();
    } catch {
      setErr(lang === 'ar' ? 'تعذر حذف السجل.' : 'Failed to delete entry.');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: lang === 'ar' ? 'إجمالي الإيرادات' : 'Total Revenue',
            value: formatSar(summary.totalSar),
            color: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: lang === 'ar' ? 'إعلانات الرعاة (تلقائي + يدوي)' : 'Sponsor Ads',
            value: formatSar(summary.sponsorAdsSar),
            color: 'text-violet-600 dark:text-violet-400',
          },
          {
            label: lang === 'ar' ? 'إعلانات قوقل' : 'Google AdSense',
            value: formatSar(summary.adsenseSar),
            color: 'text-sky-600 dark:text-sky-400',
          },
          {
            label: lang === 'ar' ? 'روابط الدعم' : 'Support Links',
            value: formatSar(summary.supportLinksSar),
            color: 'text-rose-600 dark:text-rose-400',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
          >
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className={`font-mono-tabular text-xl sm:text-2xl font-extrabold ${card.color}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Add Manual Revenue Entry */}
      <form
        onSubmit={handleAdd}
        className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'إضافة إيراد جديد' : 'Add Revenue Entry'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {lang === 'ar'
                ? 'إعلانات الرعاة التي تضع لها قيمة في قسم «الإعلانات وقوقل» تُحفظ هنا تلقائياً. ويمكنك هنا تسجيل مبالغ إعلانات قوقل أو روابط الدعم أو أي إيراد إضافي.'
                : 'Sponsor ads with a deal price are automatically saved here. Add Google AdSense, support link, or additional income manually below.'}
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {lang === 'ar' ? 'مصدر الإيراد' : 'Source'}
            </label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as RevenueSource)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
            >
              <option value="adsense">{lang === 'ar' ? 'إعلانات قوقل (AdSense)' : 'Google AdSense'}</option>
              <option value="support_link">{lang === 'ar' ? 'روابط الدعم' : 'Support Links'}</option>
              <option value="sponsor_ad">{lang === 'ar' ? 'إعلان راعي' : 'Sponsor Ad'}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {lang === 'ar' ? 'المبلغ (ريال سعودي)' : 'Amount (SAR)'}
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amountSar}
              onChange={(e) => setAmountSar(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {lang === 'ar' ? 'التاريخ' : 'Date'}
            </label>
            <input
              type="date"
              value={recordedDate}
              onChange={(e) => setRecordedDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {lang === 'ar' ? 'الوصف / العنوان' : 'Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                source === 'adsense'
                  ? lang === 'ar'
                    ? 'مثال: أرباح قوقل شهر ديسمبر'
                    : 'e.g. December AdSense'
                  : source === 'support_link'
                    ? lang === 'ar'
                      ? 'مثال: دعم من متابع'
                      : 'e.g. Supporter tip'
                    : lang === 'ar'
                      ? 'مثال: كوفي سدرة'
                      : 'e.g. Cafe sponsor'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {lang === 'ar' ? 'ملاحظة (اختياري)' : 'Notes (optional)'}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={lang === 'ar' ? 'تفاصيل إضافية أو رقم مرجع...' : 'Extra details...'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'إضافة المبلغ' : 'Add Amount'}</span>
          </button>
        </div>

        {msg && <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{msg}</p>}
        {err && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{err}</p>}
      </form>

      {/* Filter & Entries Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? `سجل الإيرادات (${entries.length})` : `Revenue Log (${entries.length})`}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['', lang === 'ar' ? 'الكل' : 'All'],
                ['sponsor_ad', lang === 'ar' ? 'إعلانات الرعاة' : 'Sponsor Ads'],
                ['adsense', lang === 'ar' ? 'إعلانات قوقل' : 'Google AdSense'],
                ['support_link', lang === 'ar' ? 'روابط الدعم' : 'Support Links'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val || 'all'}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sourceFilter === val
                    ? 'bg-sky-500 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {entries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'لا توجد إيرادات مسجلة بعد. أضف إعلان راعي بقيمة أو سجّل مبلغاً من إعلانات قوقل أو روابط الدعم.'
              : 'No revenue entries yet. Add a sponsor ad with a price or record an entry above.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'المصدر' : 'Source'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'الوصف' : 'Title'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th className="p-3.5 text-start">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                  <th className="p-3.5 text-end">{lang === 'ar' ? 'حذف' : 'Delete'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className={`p-3.5 font-bold whitespace-nowrap ${sourceColor(entry.source)}`}>
                      {sourceLabel(entry.source)}
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{entry.title}</div>
                      {entry.notes && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{entry.notes}</div>
                      )}
                      {entry.source_ref && (
                        <div className="text-[11px] font-medium text-violet-600 dark:text-violet-400 mt-0.5">
                          {lang === 'ar' ? 'محفوظ تلقائياً من الإعلان' : 'Auto-synced from ad'}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 font-mono-tabular text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {entry.recorded_date}
                    </td>
                    <td className="p-3.5 font-mono-tabular font-extrabold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatSar(entry.amount_sar)}
                    </td>
                    <td className="p-3.5 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDelete(entry.id)}
                        className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title={lang === 'ar' ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
