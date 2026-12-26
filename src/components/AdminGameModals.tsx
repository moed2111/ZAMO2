import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { Game, Lang } from '../types';
import { ApiError, apiFetch } from '../lib/api';

export interface GameContentItem {
  id: string;
  game_id: string;
  item_type: string;
  payload: Record<string, unknown>;
  is_active: number;
  created_at: string;
}

interface EditGameModalProps {
  lang: Lang;
  game: Game;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function EditGameModal({ lang, game, onClose, onSaved }: EditGameModalProps) {
  const [form, setForm] = useState({
    titleAr: game.title_ar || '',
    titleEn: game.title_en || '',
    descriptionAr: game.description_ar || '',
    descriptionEn: game.description_en || '',
    rulesAr: game.rules_ar || '',
    rulesEn: game.rules_en || '',
    priceSar: game.price_sar ?? 10,
    minPlayers: game.min_players ?? 2,
    maxPlayers: game.max_players ?? 10,
    roundDurationSec: game.round_duration_sec ?? 60,
    coverImage: game.cover_image || '',
    gameUrl: game.game_url || '',
    displayOrder: game.display_order ?? 1,
    integrationVerified: game.integration_verified === 1,
    isPublished: game.is_published === 1,
    isFreeDefault: game.is_free_default === 1,
  });
  const [saving, setSaving] = useState(false);
  const [refreshingVersion, setRefreshingVersion] = useState(false);
  const [versionBump, setVersionBump] = useState<number>(game.version_bump ?? 1);
  const [versionMsg, setVersionMsg] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiFetch(`/api/admin/games/${game.id}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.code);
      } else {
        setError(lang === 'ar' ? 'تعذر حفظ التعديلات.' : 'Failed to save changes.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {lang === 'ar' ? `تعديل لعبة: ${game.title_ar}` : `Edit Game: ${game.title_en}`}
            </h3>
            <p className="text-xs text-slate-500 font-mono-tabular">{game.id}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'الاسم بالعربي' : 'Arabic Title'}
              </label>
              <input
                type="text"
                required
                value={form.titleAr}
                onChange={(e) => setForm({ ...form, titleAr: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'الاسم بالإنجليزي' : 'English Title'}
              </label>
              <input
                type="text"
                required
                value={form.titleEn}
                onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'الوصف بالعربي' : 'Arabic Description'}
              </label>
              <textarea
                rows={2}
                value={form.descriptionAr}
                onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'الوصف بالإنجليزي' : 'English Description'}
              </label>
              <textarea
                rows={2}
                value={form.descriptionEn}
                onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'قواعد اللعب (عربي)' : 'Game Rules (AR)'}
              </label>
              <textarea
                rows={3}
                value={form.rulesAr}
                onChange={(e) => setForm({ ...form, rulesAr: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'قواعد اللعب (إنجليزي)' : 'Game Rules (EN)'}
              </label>
              <textarea
                rows={3}
                value={form.rulesEn}
                onChange={(e) => setForm({ ...form, rulesEn: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'السعر (ر.س)' : 'Price (SAR)'}
              </label>
              <input
                type="number"
                min={0}
                value={form.priceSar}
                onChange={(e) => setForm({ ...form, priceSar: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'أقل لاعبين' : 'Min Players'}
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={form.minPlayers}
                onChange={(e) => setForm({ ...form, minPlayers: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'أقصى لاعبين' : 'Max Players'}
              </label>
              <input
                type="number"
                min={2}
                max={30}
                value={form.maxPlayers}
                onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'مدة الجولة (ث)' : 'Round Sec'}
              </label>
              <input
                type="number"
                min={15}
                max={600}
                value={form.roundDurationSec}
                onChange={(e) => setForm({ ...form, roundDurationSec: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'صورة الغلاف' : 'Cover Image URL'}
              </label>
              <input
                type="text"
                value={form.coverImage}
                onChange={(e) => setForm({ ...form, coverImage: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'ar' ? 'الترتيب' : 'Display Order'}
              </label>
              <input
                type="number"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'مسار أو رابط اللعبة' : 'Game URL'}
              </label>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {lang === 'ar' ? `الإصدار الحالي: v${versionBump}` : `Current Version: v${versionBump}`}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={form.gameUrl}
                onChange={(e) => setForm({ ...form, gameUrl: e.target.value })}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
              />
              <button
                type="button"
                disabled={refreshingVersion}
                onClick={async () => {
                  setRefreshingVersion(true);
                  setVersionMsg('');
                  try {
                    const res = await apiFetch<{ ok: boolean; versionBump: number }>(
                      `/api/admin/games/${game.id}/refresh-version`,
                      { method: 'POST' }
                    );
                    setVersionBump(res.versionBump);
                    setVersionMsg(
                      lang === 'ar'
                        ? `تم تحديث الموقع إلى آخر إصدار (v${res.versionBump}) بدون تغيير الرابط.`
                        : `Updated to latest version (v${res.versionBump}) without changing URL.`
                    );
                    await onSaved();
                  } finally {
                    setRefreshingVersion(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingVersion ? 'animate-spin' : ''}`} />
                <span>{lang === 'ar' ? 'تحديث الموقع (آخر إصدار)' : 'Refresh Latest Version'}</span>
              </button>
            </div>
            {versionMsg && (
              <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                {versionMsg}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!form.isPublished}
                onChange={(e) => setForm({ ...form, isPublished: !e.target.checked })}
              />
              <span className="font-semibold text-rose-600 dark:text-rose-400">
                {lang === 'ar' ? 'إخفاء اللعبة عن المستخدمين' : 'Hide Game from Users'}
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFreeDefault}
                onChange={(e) => setForm({ ...form, isFreeDefault: e.target.checked })}
              />
              <span>{lang === 'ar' ? 'لعبة مجانية للمستخدمين' : 'Free Game'}</span>
            </label>
            {game.integration_type === 'external_signed_iframe' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.integrationVerified}
                  onChange={(e) => setForm({ ...form, integrationVerified: e.target.checked })}
                />
                <span className="font-semibold text-sky-600 dark:text-sky-400">
                  {lang === 'ar' ? 'تفعيل التشغيل المباشر بالرابط الخارجي' : 'Enable External Launch'}
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 cursor-pointer"
            >
              {saving
                ? lang === 'ar'
                  ? 'جاري الحفظ...'
                  : 'Saving...'
                : lang === 'ar'
                  ? 'حفظ تعديلات اللعبة'
                  : 'Save Game Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface GameContentModalProps {
  lang: Lang;
  game: Game;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

export function GameContentModal({ lang, game, onClose, onChanged }: GameContentModalProps) {
  const [items, setItems] = useState<GameContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Form states covering all 6 game schemas
  const [wordAr, setWordAr] = useState('');
  const [wordEn, setWordEn] = useState('');

  const [catAr, setCatAr] = useState('');
  const [catEn, setCatEn] = useState('');
  const [majAr, setMajAr] = useState('');
  const [majEn, setMajEn] = useState('');
  const [oddAr, setOddAr] = useState('');
  const [oddEn, setOddEn] = useState('');

  const [qAr, setQAr] = useState('');
  const [qEn, setQEn] = useState('');
  const [optsAr, setOptsAr] = useState<[string, string, string, string]>(['', '', '', '']);
  const [optsEn, setOptsEn] = useState<[string, string, string, string]>(['', '', '', '']);
  const [correct, setCorrect] = useState<number>(0);

  const [targetAr, setTargetAr] = useState('');
  const [targetEn, setTargetEn] = useState('');
  const [forbAr, setForbAr] = useState<[string, string, string, string]>(['', '', '', '']);
  const [forbEn, setForbEn] = useState<[string, string, string, string]>(['', '', '', '']);

  const [liarWordAr, setLiarWordAr] = useState('');
  const [liarWordEn, setLiarWordEn] = useState('');

  type Top10DraftAnswer = { ar: string; aliasesText: string; points: number };
  const TOP10_DEFAULT_POINTS: Record<'easy' | 'medium' | 'hard', number[]> = {
    easy: [100, 90, 80, 70, 60, 50, 40, 30, 20, 10],
    medium: [130, 115, 100, 90, 75, 65, 50, 40, 25, 15],
    hard: [160, 145, 130, 115, 95, 80, 65, 50, 35, 25],
  };
  const makeBlankTop10Answers = (diff: 'easy' | 'medium' | 'hard'): Top10DraftAnswer[] =>
    TOP10_DEFAULT_POINTS[diff].map((pts) => ({ ar: '', aliasesText: '', points: pts }));

  const [top10Difficulty, setTop10Difficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [top10Answers, setTop10Answers] = useState<Top10DraftAnswer[]>(() => makeBlankTop10Answers('medium'));

  const resetForm = () => {
    setEditingId(null);
    setWordAr('');
    setWordEn('');
    setCatAr('');
    setCatEn('');
    setMajAr('');
    setMajEn('');
    setOddAr('');
    setOddEn('');
    setQAr('');
    setQEn('');
    setOptsAr(['', '', '', '']);
    setOptsEn(['', '', '', '']);
    setCorrect(0);
    setTargetAr('');
    setTargetEn('');
    setForbAr(['', '', '', '']);
    setForbEn(['', '', '', '']);
    setLiarWordAr('');
    setLiarWordEn('');
    setTop10Difficulty('medium');
    setTop10Answers(makeBlankTop10Answers('medium'));
    setError('');
  };

  const loadContent = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: GameContentItem[] }>(`/api/admin/games/${game.id}/content`);
      setItems(res.items);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [game.id]);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  const startEdit = (item: GameContentItem) => {
    const p = item.payload;
    setEditingId(item.id);
    setError('');
    if (game.id === 'zamo-words' || game.id === 'draw-and-guess' || item.item_type === 'word' || item.item_type === 'draw_word') {
      setWordAr(String(p.ar || ''));
      setWordEn(String(p.en || ''));
    } else if (game.id === 'odd-one-out') {
      setCatAr(String(p.catAr || ''));
      setCatEn(String(p.catEn || ''));
      setMajAr(String(p.majorityAr || ''));
      setMajEn(String(p.majorityEn || ''));
      setOddAr(String(p.oddAr || ''));
      setOddEn(String(p.oddEn || ''));
    } else if (game.id === 'quick-answer') {
      setQAr(String(p.qAr || ''));
      setQEn(String(p.qEn || ''));
      const oa = Array.isArray(p.optsAr) ? p.optsAr.map(String) : ['', '', '', ''];
      const oe = Array.isArray(p.optsEn) ? p.optsEn.map(String) : ['', '', '', ''];
      setOptsAr([oa[0] || '', oa[1] || '', oa[2] || '', oa[3] || '']);
      setOptsEn([oe[0] || '', oe[1] || '', oe[2] || '', oe[3] || '']);
      setCorrect(Number(p.correct ?? 0));
    } else if (game.id === 'dont-say-it') {
      setTargetAr(String(p.targetAr || ''));
      setTargetEn(String(p.targetEn || ''));
      const fa = Array.isArray(p.forbiddenAr) ? p.forbiddenAr.map(String) : [];
      const fe = Array.isArray(p.forbiddenEn) ? p.forbiddenEn.map(String) : [];
      setForbAr([fa[0] || '', fa[1] || '', fa[2] || '', fa[3] || '']);
      setForbEn([fe[0] || '', fe[1] || '', fe[2] || '', fe[3] || '']);
    } else if (game.id === 'whos-the-liar') {
      setCatAr(String(p.catAr || ''));
      setCatEn(String(p.catEn || ''));
      setLiarWordAr(String(p.wordAr || ''));
      setLiarWordEn(String(p.wordEn || ''));
    } else if (game.id === 'top-10') {
      const diff: 'easy' | 'medium' | 'hard' =
        p.difficulty === 'hard' ? 'hard' : p.difficulty === 'easy' ? 'easy' : 'medium';
      setQAr(String(p.qAr || ''));
      setQEn(String(p.qEn || ''));
      setTop10Difficulty(diff);
      const rawAns = Array.isArray(p.answers) ? (p.answers as Array<Record<string, unknown>>) : [];
      const ptsTable = TOP10_DEFAULT_POINTS[diff];
      setTop10Answers(
        Array.from({ length: 10 }, (_, idx) => {
          const entry = rawAns[idx] || {};
          const aliases = Array.isArray(entry.aliases) ? entry.aliases.map(String) : [];
          return {
            ar: String(entry.ar || ''),
            aliasesText: aliases.join('، '),
            points: Number(entry.points || ptsTable[idx]),
          };
        })
      );
    }
  };

  const buildPayload = (): Record<string, unknown> => {
    if (game.id === 'odd-one-out') {
      return {
        catAr: catAr.trim(),
        catEn: catEn.trim(),
        majorityAr: majAr.trim(),
        majorityEn: majEn.trim(),
        oddAr: oddAr.trim(),
        oddEn: oddEn.trim(),
      };
    }
    if (game.id === 'quick-answer') {
      return {
        qAr: qAr.trim(),
        qEn: qEn.trim(),
        optsAr: optsAr.map((s) => s.trim()),
        optsEn: optsEn.map((s) => s.trim()),
        correct,
      };
    }
    if (game.id === 'dont-say-it') {
      return {
        targetAr: targetAr.trim(),
        targetEn: targetEn.trim(),
        forbiddenAr: forbAr.map((s) => s.trim()).filter(Boolean),
        forbiddenEn: forbEn.map((s) => s.trim()),
      };
    }
    if (game.id === 'whos-the-liar') {
      return {
        catAr: catAr.trim(),
        catEn: catEn.trim(),
        wordAr: liarWordAr.trim(),
        wordEn: liarWordEn.trim(),
      };
    }
    if (game.id === 'top-10') {
      return {
        qAr: qAr.trim(),
        qEn: qEn.trim(),
        difficulty: top10Difficulty,
        answers: top10Answers.map((a, idx) => ({
          rank: idx + 1,
          ar: a.ar.trim(),
          en: a.ar.trim(),
          aliases: a.aliasesText
            .split(/[،,]/)
            .map((s) => s.trim())
            .filter(Boolean),
          points: Math.max(5, Math.round(Number(a.points || 10))),
        })),
      };
    }
    return {
      ar: wordAr.trim(),
      en: wordEn.trim(),
    };
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = buildPayload();
      if (editingId) {
        await apiFetch(`/api/admin/games/${game.id}/content/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ payload }),
        });
      } else {
        await apiFetch(`/api/admin/games/${game.id}/content`, {
          method: 'POST',
          body: JSON.stringify({ payload }),
        });
      }
      resetForm();
      await loadContent();
      await onChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(
          err.code === 'INVALID_CONTENT_ITEM'
            ? lang === 'ar'
              ? 'تأكد من تعبئة جميع الحقول المطلوبة بشكل صحيح.'
              : 'Please fill in all required fields.'
            : err.code
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => JSON.stringify(item.payload).toLowerCase().includes(q));
  }, [items, search]);

  const activeCount = items.filter((i) => i.is_active === 1).length;

  const contentSubtitle = () => {
    if (game.id === 'quick-answer') {
      return lang === 'ar' ? 'بنك الأسئلة والخيارات الأربعة' : 'Trivia Questions & Choices';
    }
    if (game.id === 'top-10') {
      return lang === 'ar' ? 'أسئلة التوب 10 ومستويات الصعوبة والنقاط' : 'Top 10 Questions, Difficulty & Ranked Points';
    }
    if (game.id === 'dont-say-it') {
      return lang === 'ar' ? 'بطاقات الكلمة المطلوبة والكلمات المحظورة' : 'Target & Forbidden Cards';
    }
    if (game.id === 'odd-one-out') {
      return lang === 'ar' ? 'أزواج الكلمات (الأغلبية والمختلف)' : 'Majority & Odd Word Pairs';
    }
    if (game.id === 'whos-the-liar') {
      return lang === 'ar' ? 'التصنيفات والكلمات السرية' : 'Categories & Secret Words';
    }
    return lang === 'ar' ? 'بنك الكلمات المعتمدة داخل الجولات' : 'Word Bank Used in Rounds';
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-500 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {lang === 'ar'
                  ? `محتوى وكلمات: ${game.title_ar}`
                  : `Content & Words: ${game.title_en}`}
              </h3>
              <p className="text-xs text-slate-500">
                {contentSubtitle()} ·{' '}
                <span className="font-mono-tabular font-semibold text-emerald-500">
                  {lang === 'ar' ? `المفعّل ${activeCount} من ${items.length}` : `${activeCount}/${items.length} active`}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* ADD / EDIT FORM */}
          <form
            onSubmit={handleSaveItem}
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {editingId
                  ? lang === 'ar'
                    ? 'تعديل العنصر المحدد'
                    : 'Editing Selected Item'
                  : lang === 'ar'
                    ? 'إضافة عنصر جديد للعبة'
                    : 'Add New Content Item'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء التعديل' : 'Cancel Edit'}
                </button>
              )}
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-600 dark:text-rose-300">
                {error}
              </div>
            )}

            {(game.id === 'zamo-words' || game.id === 'draw-and-guess' || !['odd-one-out', 'quick-answer', 'dont-say-it', 'whos-the-liar', 'top-10'].includes(game.id)) && (
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={wordAr}
                  onChange={(e) => setWordAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة بالعربي (مطلوب)' : 'Arabic Word (required)'}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
                />
                <input
                  type="text"
                  value={wordEn}
                  onChange={(e) => setWordEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة بالإنجليزي (اختياري)' : 'English Word (optional)'}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>
            )}

            {game.id === 'odd-one-out' && (
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={catAr}
                  onChange={(e) => setCatAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'التصنيف بالعربي (مثال: المشروبات)' : 'Category (AR)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={catEn}
                  onChange={(e) => setCatEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'التصنيف بالإنجليزي (اختياري)' : 'Category (EN, optional)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  required
                  value={majAr}
                  onChange={(e) => setMajAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'كلمة الأغلبية بالعربي (مثال: القهوة)' : 'Majority Word (AR)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={majEn}
                  onChange={(e) => setMajEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'كلمة الأغلبية بالإنجليزي (اختياري)' : 'Majority Word (EN, optional)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  required
                  value={oddAr}
                  onChange={(e) => setOddAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة المختلفة بالعربي (مثال: الشاي)' : 'Odd Word (AR)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={oddEn}
                  onChange={(e) => setOddEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة المختلفة بالإنجليزي (اختياري)' : 'Odd Word (EN, optional)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
              </div>
            )}

            {game.id === 'quick-answer' && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={qAr}
                    onChange={(e) => setQAr(e.target.value)}
                    placeholder={lang === 'ar' ? 'نص السؤال بالعربي (مطلوب)' : 'Question in Arabic (required)'}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                  <input
                    type="text"
                    value={qEn}
                    onChange={(e) => setQEn(e.target.value)}
                    placeholder={lang === 'ar' ? 'نص السؤال بالإنجليزي (اختياري)' : 'Question in English (optional)'}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {lang === 'ar' ? 'أدخل 4 خيارات وحدد الخيار الصحيح:' : 'Enter 4 choices and select the correct answer:'}
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`p-2 rounded-xl border flex items-center gap-2 ${
                        correct === idx
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <input
                        type="radio"
                        name="trivia-correct"
                        checked={correct === idx}
                        onChange={() => setCorrect(idx)}
                        title={lang === 'ar' ? 'تحديد كإجابة صحيحة' : 'Mark correct'}
                        className="cursor-pointer"
                      />
                      <input
                        type="text"
                        required
                        value={optsAr[idx]}
                        onChange={(e) => {
                          const next = [...optsAr] as [string, string, string, string];
                          next[idx] = e.target.value;
                          setOptsAr(next);
                        }}
                        placeholder={lang === 'ar' ? `خيار ${idx + 1} (عربي)` : `Choice ${idx + 1} (AR)`}
                        className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                      />
                      <input
                        type="text"
                        value={optsEn[idx]}
                        onChange={(e) => {
                          const next = [...optsEn] as [string, string, string, string];
                          next[idx] = e.target.value;
                          setOptsEn(next);
                        }}
                        placeholder={lang === 'ar' ? `EN (اختياري)` : `EN (optional)`}
                        className="w-24 bg-transparent text-[11px] text-slate-500 outline-none border-s border-slate-200 dark:border-slate-800 ps-2"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {game.id === 'dont-say-it' && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={targetAr}
                    onChange={(e) => setTargetAr(e.target.value)}
                    placeholder={lang === 'ar' ? 'الكلمة المطلوبة بالعربي (مطلوب)' : 'Target Word (AR)'}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={targetEn}
                    onChange={(e) => setTargetEn(e.target.value)}
                    placeholder={lang === 'ar' ? 'الكلمة المطلوبة بالإنجليزي (اختياري)' : 'Target Word (EN, optional)'}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {lang === 'ar' ? 'الكلمات المحظورة (1 إلى 4 كلمات):' : 'Forbidden Words (1 to 4):'}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        required={idx === 0}
                        value={forbAr[idx]}
                        onChange={(e) => {
                          const next = [...forbAr] as [string, string, string, string];
                          next[idx] = e.target.value;
                          setForbAr(next);
                        }}
                        placeholder={lang === 'ar' ? `محظورة ${idx + 1} (عربي)` : `Forbidden ${idx + 1} (AR)`}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                      />
                      <input
                        type="text"
                        value={forbEn[idx]}
                        onChange={(e) => {
                          const next = [...forbEn] as [string, string, string, string];
                          next[idx] = e.target.value;
                          setForbEn(next);
                        }}
                        placeholder="EN"
                        className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {game.id === 'whos-the-liar' && (
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={catAr}
                  onChange={(e) => setCatAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'التصنيف بالعربي (مثال: المأكولات)' : 'Category (AR)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={catEn}
                  onChange={(e) => setCatEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'التصنيف بالإنجليزي (اختياري)' : 'Category (EN, optional)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  required
                  value={liarWordAr}
                  onChange={(e) => setLiarWordAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة السرية بالعربي (مثال: المطبق)' : 'Secret Word (AR)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
                <input
                  type="text"
                  value={liarWordEn}
                  onChange={(e) => setLiarWordEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'الكلمة السرية بالإنجليزي (اختياري)' : 'Secret Word (EN, optional)'}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />
              </div>
            )}

            {game.id === 'top-10' && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={qAr}
                    onChange={(e) => setQAr(e.target.value)}
                    placeholder={lang === 'ar' ? 'سؤال التوب 10 بالعربي (مثال: أشهر مقاهي السعودية)' : 'Top 10 Question (AR)'}
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                  />
                  <div className="flex gap-1.5">
                    <select
                      value={top10Difficulty}
                      onChange={(e) => {
                        const d = e.target.value as 'easy' | 'medium' | 'hard';
                        setTop10Difficulty(d);
                        const table = TOP10_DEFAULT_POINTS[d];
                        setTop10Answers((prev) => prev.map((a, idx) => ({ ...a, points: table[idx] })));
                      }}
                      className="flex-1 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold"
                    >
                      <option value="easy">{lang === 'ar' ? 'سهل (550 نقطة)' : 'Easy'}</option>
                      <option value="medium">{lang === 'ar' ? 'متوسط (705 نقطة)' : 'Medium'}</option>
                      <option value="hard">{lang === 'ar' ? 'صعب (900 نقطة)' : 'Hard'}</option>
                    </select>
                  </div>
                </div>

                <input
                  type="text"
                  value={qEn}
                  onChange={(e) => setQEn(e.target.value)}
                  placeholder={lang === 'ar' ? 'السؤال بالإنجليزي (اختياري)' : 'Question EN (optional)'}
                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                />

                <div className="grid sm:grid-cols-2 gap-2">
                  {top10Answers.map((ans, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-1.5"
                    >
                      <span className="w-6 text-center font-mono-tabular text-[11px] font-extrabold text-sky-500 shrink-0">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        required
                        value={ans.ar}
                        onChange={(e) => {
                          const next = [...top10Answers];
                          next[idx] = { ...next[idx], ar: e.target.value };
                          setTop10Answers(next);
                        }}
                        placeholder={lang === 'ar' ? `إجابة #${idx + 1}` : `Answer #${idx + 1}`}
                        className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                      />
                      <input
                        type="text"
                        value={ans.aliasesText}
                        onChange={(e) => {
                          const next = [...top10Answers];
                          next[idx] = { ...next[idx], aliasesText: e.target.value };
                          setTop10Answers(next);
                        }}
                        placeholder={lang === 'ar' ? 'مرادفات' : 'Aliases'}
                        className="w-24 bg-transparent text-[11px] text-slate-500 outline-none border-s border-slate-200 dark:border-slate-800 ps-1.5"
                      />
                      <input
                        type="number"
                        min={5}
                        max={500}
                        value={ans.points}
                        onChange={(e) => {
                          const next = [...top10Answers];
                          next[idx] = { ...next[idx], points: Number(e.target.value) };
                          setTop10Answers(next);
                        }}
                        className="w-14 bg-slate-50 dark:bg-slate-950 rounded px-1.5 py-0.5 text-[11px] font-mono-tabular text-center"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-60 cursor-pointer"
              >
                {editingId ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>
                  {editingId
                    ? lang === 'ar'
                      ? 'حفظ التعديل'
                      : 'Save Item'
                    : lang === 'ar'
                      ? 'إضافة إلى اللعبة'
                      : 'Add to Game'}
                </span>
              </button>
            </div>
          </form>

          {/* SEARCH & LIST */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث في الكلمات أو الأسئلة...' : 'Search words or questions...'}
                className="w-full ps-9 pe-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">
                {lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                {lang === 'ar' ? 'لا توجد عناصر مطابقة.' : 'No matching items found.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                {filteredItems.map((item) => {
                  const p = item.payload;
                  const active = item.is_active === 1;
                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        active ? 'bg-white dark:bg-slate-900' : 'bg-slate-50 dark:bg-slate-950/60 opacity-60'
                      }`}
                    >
                      <div className="space-y-1 text-xs min-w-0 flex-1">
                        {game.id === 'quick-answer' ? (
                          <>
                            <div className="font-bold text-slate-900 dark:text-white">{String(p.qAr || '')}</div>
                            {p.qEn && p.qEn !== p.qAr && (
                              <div className="text-[11px] text-slate-500">{String(p.qEn)}</div>
                            )}
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {((p.optsAr as string[]) || []).map((opt, idx) => (
                                <span
                                  key={idx}
                                  className={`px-2 py-0.5 rounded-md border text-[11px] ${
                                    Number(p.correct) === idx
                                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-bold'
                                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  {opt}
                                </span>
                              ))}
                            </div>
                          </>
                        ) : game.id === 'dont-say-it' ? (
                          <>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {String(p.targetAr || '')}
                              {p.targetEn && p.targetEn !== p.targetAr ? (
                                <span className="ms-2 text-slate-500 font-normal">({String(p.targetEn)})</span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {((p.forbiddenAr as string[]) || []).map((fw, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px]"
                                >
                                  {fw}
                                </span>
                              ))}
                            </div>
                          </>
                        ) : game.id === 'odd-one-out' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-300 font-semibold">
                              {String(p.catAr || '')}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">{String(p.majorityAr || '')}</span>
                            <span className="text-slate-400">vs</span>
                            <span className="font-bold text-amber-600 dark:text-amber-400">{String(p.oddAr || '')}</span>
                          </div>
                        ) : game.id === 'whos-the-liar' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300 font-semibold">
                              {String(p.catAr || '')}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">{String(p.wordAr || '')}</span>
                            {p.wordEn && p.wordEn !== p.wordAr ? (
                              <span className="text-slate-500">({String(p.wordEn)})</span>
                            ) : null}
                          </div>
                        ) : game.id === 'top-10' ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-300 font-semibold text-[11px]">
                                {p.difficulty === 'hard'
                                  ? lang === 'ar'
                                    ? 'صعب'
                                    : 'Hard'
                                  : p.difficulty === 'easy'
                                    ? lang === 'ar'
                                      ? 'سهل'
                                      : 'Easy'
                                    : lang === 'ar'
                                      ? 'متوسط'
                                      : 'Medium'}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white">{String(p.qAr || '')}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {(Array.isArray(p.answers) ? (p.answers as Array<{ rank: number; ar: string; points: number }>) : [])
                                .slice(0, 5)
                                .map((a) => (
                                  <span
                                    key={a.rank}
                                    className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300"
                                  >
                                    #{a.rank} {a.ar} ({a.points})
                                  </span>
                                ))}
                              {Array.isArray(p.answers) && p.answers.length > 5 && (
                                <span className="text-[11px] text-slate-400">
                                  +{p.answers.length - 5} {lang === 'ar' ? 'أخرى' : 'more'}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{String(p.ar || '')}</span>
                            {p.en && p.en !== p.ar ? (
                              <span className="text-slate-500">({String(p.en)})</span>
                            ) : null}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-sky-500/15 hover:text-sky-500 cursor-pointer"
                          title={lang === 'ar' ? 'تعديل' : 'Edit'}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/games/${game.id}/content/${item.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !active }),
                            });
                            await loadContent();
                            await onChanged();
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {active ? (lang === 'ar' ? 'مفعّل' : 'Active') : lang === 'ar' ? 'معطّل' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/games/${game.id}/content/${item.id}`, {
                              method: 'DELETE',
                            });
                            if (editingId === item.id) resetForm();
                            await loadContent();
                            await onChanged();
                          }}
                          className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 hover:bg-rose-500/20 cursor-pointer"
                          title={lang === 'ar' ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
