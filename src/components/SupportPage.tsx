import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import type { Lang, SupportTicket, User } from '../types';
import { copy } from '../i18n';
import { apiFetch } from '../lib/api';

interface SupportPageProps {
  lang: Lang;
  user: User | null;
}

export function SupportPage({ lang, user }: SupportPageProps) {
  const t = copy[lang];
  const [email, setEmail] = useState(user?.email || '');
  const [category, setCategory] = useState<SupportTicket['category']>('room');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  const loadTickets = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ tickets: SupportTicket[] }>('/api/support/tickets');
      setTickets(res.tickets);
    } catch {
      // Ignore
    }
  }, [user]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ email: user?.email || email, category, subject, description }),
      });
      setSubject('');
      setDescription('');
      setMsg(lang === 'ar' ? 'تم استلام تذكرتك بنجاح وسيرد عليك فريق الدعم.' : 'Ticket submitted successfully.');
      await loadTickets();
    } catch {
      setErr(lang === 'ar' ? 'يرجى التأكد من ملء جميع الحقول بشكل صحيح.' : 'Please fill in all fields accurately.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
      <div className="grid lg:grid-cols-12 gap-8">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-5 h-5 text-sky-500" />
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'إنشاء تذكرة دعم فني' : 'Create Support Ticket'}
            </h1>
          </div>

          {msg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {msg}
            </div>
          )}
          {err && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {err}
            </div>
          )}

          {!user && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                {lang === 'ar' ? 'البريد الإلكتروني للتواصل' : 'Contact Email'}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'نوع المشكلة' : 'Issue Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            >
              <option value="payment">{lang === 'ar' ? 'المدفوعات والمشتريات' : 'Payments & Orders'}</option>
              <option value="room">{lang === 'ar' ? 'الغرف الخاصة والدعوات' : 'Private Rooms & Invites'}</option>
              <option value="account">{lang === 'ar' ? 'الحساب والتسجيل' : 'Account & Auth'}</option>
              <option value="game_bug">{lang === 'ar' ? 'مشكلة داخل لعبة' : 'In-Game Bug'}</option>
              <option value="other">{lang === 'ar' ? 'أخرى' : 'Other'}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'عنوان المشكلة' : 'Subject'}
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
              {lang === 'ar' ? 'تفاصيل المشكلة' : 'Description'}
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
          >
            {submitting ? '...' : lang === 'ar' ? 'إرسال التذكرة' : 'Submit Ticket'}
          </button>
        </form>

        <div className="lg:col-span-6 space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'تذاكر الدعم الخاصة بي' : 'My Support Tickets'}
            </h2>
            {!user ? (
              <p className="text-sm text-slate-500">
                {lang === 'ar'
                  ? 'سجّل الدخول لمتابعة حالة تذاكرك وردود الإدارة مباشرة.'
                  : 'Sign in to track your support tickets and admin replies.'}
              </p>
            ) : tickets.length === 0 ? (
              <p className="text-sm text-slate-500">
                {lang === 'ar' ? 'لا توجد تذاكر مرسلة حتى الآن.' : 'No tickets submitted yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {tickets.map((tkt) => (
                  <div key={tkt.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{tkt.subject}</span>
                      <span className="font-mono-tabular text-sky-600 dark:text-sky-400">{tkt.status}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{tkt.description}</p>
                    {tkt.admin_reply && (
                      <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-xs text-sky-800 dark:text-sky-200">
                        <span className="font-bold">{lang === 'ar' ? 'رد الإدارة:' : 'Admin Reply:'}</span> {tkt.admin_reply}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">{t.faq.title}</h2>
            <div className="space-y-3">
              {t.faq.items.map((item) => (
                <div key={item.q} className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.q}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{item.a}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
