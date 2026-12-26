import React, { useState } from 'react';
import { CheckCircle2, Gamepad2, HelpCircle, MessageSquarePlus, Plus, Trash2, X } from 'lucide-react';
import type { Game, Lang, SuggestionQaItem, User } from '../types';
import { ApiError, apiFetch } from '../lib/api';

interface SuggestionsModalProps {
  lang: Lang;
  games: Game[];
  user: User | null;
  onClose: () => void;
}

export function SuggestionsModal({ lang, games, user, onClose }: SuggestionsModalProps) {
  const [type, setType] = useState<'game' | 'questions' | 'other'>('game');
  const [gameId, setGameId] = useState(games[0]?.id || '');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [qaItems, setQaItems] = useState<SuggestionQaItem[]>([{ question: '', answer: '' }]);
  const [senderName, setSenderName] = useState(user?.display_name || '');
  const [senderContact, setSenderContact] = useState(user?.email || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const selectedGame = games.find((g) => g.id === gameId);

  const updateQa = (index: number, field: 'question' | 'answer', value: string) => {
    setQaItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const addQaRow = () => {
    if (qaItems.length >= 25) return;
    setQaItems((prev) => [...prev, { question: '', answer: '' }]);
  };

  const removeQaRow = (index: number) => {
    if (qaItems.length <= 1) return;
    setQaItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const filledQa = qaItems
      .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }))
      .filter((item) => item.question && item.answer);

    if (type === 'game' && (!title.trim() || !details.trim())) {
      setError(lang === 'ar' ? 'يرجى كتابة اسم اللعبة وتفاصيلها.' : 'Please enter the game name and details.');
      return;
    }
    if (type === 'questions' && filledQa.length === 0) {
      setError(
        lang === 'ar'
          ? 'يرجى كتابة سؤال واحد على الأقل مع إجابته.'
          : 'Please enter at least one question and answer.'
      );
      return;
    }
    if (type === 'other' && !details.trim()) {
      setError(lang === 'ar' ? 'يرجى كتابة تفاصيل الاقتراح.' : 'Please enter your suggestion details.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/suggestions', {
        method: 'POST',
        body: JSON.stringify({
          type,
          gameId: type === 'questions' ? gameId : '',
          gameName:
            type === 'questions'
              ? selectedGame
                ? lang === 'ar'
                  ? selectedGame.title_ar
                  : selectedGame.title_en
                : ''
              : '',
          title: title.trim(),
          details: details.trim(),
          qaItems: type === 'questions' ? filledQa : [],
          senderName: senderName.trim(),
          senderContact: senderContact.trim(),
        }),
      });
      setDone(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      if (code === 'TOO_MANY_ATTEMPTS') {
        setError(lang === 'ar' ? 'تم إرسال عدة اقتراحات مؤخراً، يرجى المحاولة بعد قليل.' : 'Too many submissions. Please try again shortly.');
      } else {
        setError(lang === 'ar' ? 'تعذر إرسال الاقتراح، تأكد من تعبئة الحقول المطلوبة.' : 'Could not submit suggestion.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? 'اقتراحات ZAMO' : 'ZAMO Suggestions'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'شاركنا فكرة لعبة جديدة، أسئلة وأجوبتها، أو أي ملاحظة لتطوير المنصة.'
                : 'Share a new game idea, questions & answers, or any feedback.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'وصلنا اقتراحك بنجاح، شكراً لك!' : 'Your suggestion has been sent. Thank you!'}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'سيتم مراجعته من إدارة المنصة وإضافته في التحديثات القادمة.'
                  : 'Our team will review it for upcoming updates.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-sm font-bold cursor-pointer"
            >
              {lang === 'ar' ? 'إغلاق' : 'Close'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Suggestion Type Selector */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'game', ar: 'إضافة لعبة', en: 'Add Game', Icon: Gamepad2 },
                  { id: 'questions', ar: 'اقتراح أسئلة', en: 'Questions', Icon: HelpCircle },
                  { id: 'other', ar: 'أخرى', en: 'Other', Icon: MessageSquarePlus },
                ] as const
              ).map(({ id, ar, en, Icon }) => {
                const active = type === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setType(id);
                      setError('');
                    }}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl border text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{lang === 'ar' ? ar : en}</span>
                  </button>
                );
              })}
            </div>

            {type === 'game' && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'اسم اللعبة المقترحة' : 'Suggested Game Name'}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: تحدي الأمثال السعودية' : 'e.g. Speed Trivia Duel'}
                    maxLength={140}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'تفاصيل اللعبة وطريقة اللعب' : 'Game Details & Rules'}
                  </label>
                  <textarea
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={4}
                    maxLength={2500}
                    placeholder={
                      lang === 'ar'
                        ? 'اشرح فكرة اللعبة، عدد اللاعبين، وطريقة الفوز...'
                        : 'Describe how the game is played, player count, and win condition...'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
              </>
            )}

            {type === 'questions' && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'اختر اللعبة' : 'Select Game'}
                  </label>
                  <select
                    value={gameId}
                    onChange={(e) => setGameId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {lang === 'ar' ? g.title_ar : g.title_en}
                      </option>
                    ))}
                    <option value="other">{lang === 'ar' ? 'لعبة أخرى / عامة' : 'Other / General'}</option>
                  </select>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {lang === 'ar' ? 'الأسئلة والأجوبة' : 'Questions & Answers'}
                    </label>
                    <button
                      type="button"
                      onClick={addQaRow}
                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'إضافة سؤال آخر' : 'Add Another'}</span>
                    </button>
                  </div>

                  {qaItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          {lang === 'ar' ? `سؤال #${idx + 1}` : `Question #${idx + 1}`}
                        </span>
                        {qaItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeQaRow(idx)}
                            className="text-rose-500 hover:text-rose-600 cursor-pointer"
                            aria-label="Remove question"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={item.question}
                        onChange={(e) => updateQa(idx, 'question', e.target.value)}
                        placeholder={lang === 'ar' ? 'اكتب السؤال...' : 'Enter the question...'}
                        maxLength={400}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                      <input
                        type="text"
                        value={item.answer}
                        onChange={(e) => updateQa(idx, 'answer', e.target.value)}
                        placeholder={lang === 'ar' ? 'اكتب الإجابة الصحيحة...' : 'Enter the correct answer...'}
                        maxLength={300}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'ملاحظة إضافية (اختياري)' : 'Extra Note (optional)'}
                  </label>
                  <input
                    type="text"
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    maxLength={500}
                    placeholder={lang === 'ar' ? 'مثال: مستوى الصعوبة أو التصنيف' : 'e.g. difficulty or category'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              </>
            )}

            {type === 'other' && (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'عنوان مختصر (اختياري)' : 'Short Title (optional)'}
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    placeholder={lang === 'ar' ? 'مثال: تحسين التصميم أو ميزة جديدة' : 'e.g. Design improvement or feature'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'ar' ? 'تفاصيل الاقتراح' : 'Details'}
                  </label>
                  <textarea
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={4}
                    maxLength={2500}
                    placeholder={lang === 'ar' ? 'اكتب اقتراحك أو ملاحظتك بالتفصيل...' : 'Share your feedback in detail...'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
              </>
            )}

            {/* Optional contact info */}
            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {lang === 'ar' ? 'اسمك (اختياري)' : 'Your Name (optional)'}
                </label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  maxLength={80}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {lang === 'ar' ? 'تواصل أو حساب (اختياري)' : 'Contact / Handle (optional)'}
                </label>
                <input
                  type="text"
                  value={senderContact}
                  onChange={(e) => setSenderContact(e.target.value)}
                  maxLength={120}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-2xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {submitting
                ? lang === 'ar'
                  ? 'جاري الإرسال...'
                  : 'Submitting...'
                : lang === 'ar'
                  ? 'إرسال الاقتراح'
                  : 'Submit Suggestion'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
