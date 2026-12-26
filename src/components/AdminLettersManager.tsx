import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Lang } from '../types';
import { ApiError, apiFetch, getInMemorySessionToken } from '../lib/api';
import { tError } from '../i18n';

interface LettersQuestionItem {
  id: string;
  letter: string;
  category: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionAr: string;
  answerAr: string;
  altAnswers?: string[];
  explanationAr?: string;
  isActive: boolean;
  createdAt?: string;
}

interface DuplicateGroup {
  type: 'exact' | 'similar';
  reason: string;
  items: Array<{
    id: string;
    letter: string;
    questionAr: string;
    answerAr: string;
    isActive: boolean;
  }>;
}

interface ListResponse {
  items: LettersQuestionItem[];
  totalFiltered: number;
  page: number;
  limit: number;
  stats: {
    totalCount: number;
    publishedCount: number;
    hiddenCount: number;
    byLetter: Record<string, { total: number; published: number }>;
  };
  letters: string[];
  categories: string[];
}

const DEFAULT_LETTERS = [
  'أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص',
  'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'هـ', 'و', 'ي',
];

const DEFAULT_CATEGORIES = [
  'معلومات عامة',
  'التاريخ والحضارات',
  'الجغرافيا والدول والمدن',
  'العلوم والطبيعة',
  'الحيوانات',
  'الرياضة',
  'التقنية والاختراعات',
  'اللغة العربية',
  'المعلومات الدينية الموثوقة',
  'الشخصيات المشهورة',
  'الطعام والمطبخ',
  'الفضاء والفلك',
  'الألغاز والتفكير',
  'الثقافة والتراث',
  'أسئلة متنوعة',
];

export function AdminLettersManager({ lang }: { lang: Lang }) {
  const [items, setItems] = useState<LettersQuestionItem[]>([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [stats, setStats] = useState<ListResponse['stats']>({
    totalCount: 0,
    publishedCount: 0,
    hiddenCount: 0,
    byLetter: {},
  });
  const [letters, setLetters] = useState<string[]>(DEFAULT_LETTERS);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);

  const [search, setSearch] = useState('');
  const [letterFilter, setLetterFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'hidden'>('all');

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Modal state for Create / Edit
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formLetter, setFormLetter] = useState('أ');
  const [formCategory, setFormCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [formDifficulty, setFormDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [formQuestion, setFormQuestion] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formAltAnswers, setFormAltAnswers] = useState('');
  const [formExplanation, setFormExplanation] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formSaving, setFormSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Duplicate scanner
  const [dupLoading, setDupLoading] = useState(false);
  const [dupGroups, setDupGroups] = useState<DuplicateGroup[] | null>(null);

  // Import state
  const [importing, setImporting] = useState(false);
  const [skipDuplicatesOnImport, setSkipDuplicatesOnImport] = useState(true);
  const [importReport, setImportReport] = useState<{
    importedCount: number;
    skippedDuplicates: number;
    errorCount: number;
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setErrMsg('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        status: statusFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      if (letterFilter) params.set('letter', letterFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      if (difficultyFilter) params.set('difficulty', difficultyFilter);

      const res = await apiFetch<ListResponse>(`/api/admin/letters-questions?${params.toString()}`);
      setItems(res.items || []);
      setTotalFiltered(res.totalFiltered || 0);
      setStats(res.stats);
      if (res.letters?.length) setLetters(res.letters);
      if (res.categories?.length) setCategories(res.categories);
    } catch (err) {
      if (err instanceof ApiError) setErrMsg(tError(lang, err.code));
      else setErrMsg(tError(lang, undefined));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, difficultyFilter, lang, letterFilter, page, search, statusFilter]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormLetter(letterFilter || 'أ');
    setFormCategory(categoryFilter || categories[0] || DEFAULT_CATEGORIES[0]);
    setFormDifficulty('medium');
    setFormQuestion('');
    setFormAnswer('');
    setFormAltAnswers('');
    setFormExplanation('');
    setFormIsActive(true);
    setFormErr('');
    setShowForm(true);
  };

  const openEditModal = (q: LettersQuestionItem) => {
    setEditingId(q.id);
    setFormLetter(q.letter);
    setFormCategory(q.category);
    setFormDifficulty(q.difficulty);
    setFormQuestion(q.questionAr);
    setFormAnswer(q.answerAr);
    setFormAltAnswers((q.altAnswers || []).join('، '));
    setFormExplanation(q.explanationAr || '');
    setFormIsActive(q.isActive);
    setFormErr('');
    setShowForm(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    setFormSaving(true);
    try {
      const payload = {
        letter: formLetter,
        category: formCategory,
        difficulty: formDifficulty,
        questionAr: formQuestion.trim(),
        answerAr: formAnswer.trim(),
        altAnswers: formAltAnswers,
        explanationAr: formExplanation.trim(),
        isActive: formIsActive,
      };
      if (editingId) {
        await apiFetch(`/api/admin/letters-questions/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setNotice(lang === 'ar' ? 'تم تحديث السؤال بنجاح.' : 'Question updated.');
      } else {
        await apiFetch('/api/admin/letters-questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(lang === 'ar' ? 'تمت إضافة السؤال بنجاح.' : 'Question added.');
      }
      setShowForm(false);
      await loadQuestions();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormErr(tError(lang, err.code));
      } else {
        setFormErr(tError(lang, undefined));
      }
    } finally {
      setFormSaving(false);
    }
  };

  const handleToggleActive = async (id: string, nextActive: boolean) => {
    try {
      await apiFetch(`/api/admin/letters-questions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      await loadQuestions();
      if (dupGroups) {
        setDupGroups((prev) =>
          prev
            ? prev.map((g) => ({
                ...g,
                items: g.items.map((it) => (it.id === id ? { ...it, isActive: nextActive } : it)),
              }))
            : null
        );
      }
    } catch (err) {
      if (err instanceof ApiError) setErrMsg(tError(lang, err.code));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/admin/letters-questions/${id}`, { method: 'DELETE' });
      setNotice(lang === 'ar' ? 'تم حذف السؤال.' : 'Question deleted.');
      await loadQuestions();
      if (dupGroups) {
        setDupGroups((prev) =>
          prev
            ? prev
                .map((g) => ({ ...g, items: g.items.filter((it) => it.id !== id) }))
                .filter((g) => g.items.length > 1)
            : null
        );
      }
    } catch (err) {
      if (err instanceof ApiError) setErrMsg(tError(lang, err.code));
    }
  };

  const handleScanDuplicates = async () => {
    setDupLoading(true);
    setErrMsg('');
    try {
      const res = await apiFetch<{ groups: DuplicateGroup[]; totalScanned: number }>(
        '/api/admin/letters-questions/duplicates',
        { method: 'POST' }
      );
      setDupGroups(res.groups || []);
    } catch (err) {
      if (err instanceof ApiError) setErrMsg(tError(lang, err.code));
    } finally {
      setDupLoading(false);
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    setErrMsg('');
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'ZAMO-Client' };
      const token = getInMemorySessionToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/admin/letters-questions/export?format=${format}`, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) throw new Error('EXPORT_FAILED');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'xlsx' ? 'zamo-letters-questions.xlsx' : 'zamo-letters-questions.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrMsg(lang === 'ar' ? 'تعذر تصدير الملف حالياً.' : 'Failed to export questions.');
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = file.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
    setImporting(true);
    setErrMsg('');
    setImportReport(null);

    try {
      const dataStr = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('READ_ERROR'));
        reader.onload = () => resolve(String(reader.result || ''));
        if (ext === 'xlsx') reader.readAsDataURL(file);
        else reader.readAsText(file, 'UTF-8');
      });

      const res = await apiFetch<{
        importedCount: number;
        skippedDuplicates: number;
        errorCount: number;
        errors: Array<{ row: number; reason: string }>;
      }>('/api/admin/letters-questions/import', {
        method: 'POST',
        body: JSON.stringify({
          format: ext,
          data: dataStr,
          skipDuplicates: skipDuplicatesOnImport,
        }),
      });
      setImportReport(res);
      await loadQuestions();
    } catch (err) {
      if (err instanceof ApiError) setErrMsg(tError(lang, err.code));
      else setErrMsg(tError(lang, undefined));
    } finally {
      setImporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));

  return (
    <div className="space-y-5">
      {/* Header + Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'إدارة بنك أسئلة حروف ZAMO' : 'ZAMO Letters Question Bank'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'إضافة، تعديل، إخفاء، استيراد وتصدير Excel/CSV، وفحص التكرار لجميع الحروف الـ28.'
              : 'Create, edit, publish/hide, import/export Excel & CSV, and scan duplicates across all 28 Arabic letters.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إضافة سؤال' : 'Add Question'}</span>
          </button>

          <button
            type="button"
            onClick={handleScanDuplicates}
            disabled={dupLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 hover:bg-violet-100 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{dupLoading ? '...' : lang === 'ar' ? 'فحص التكرار' : 'Scan Duplicates'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx"
            onChange={handleFileImport}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importing ? '...' : lang === 'ar' ? 'استيراد CSV / Excel' : 'Import CSV / XLSX'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Verified KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">{lang === 'ar' ? 'إجمالي الأسئلة' : 'Total Questions'}</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
            {stats.totalCount.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">{lang === 'ar' ? 'الأسئلة المفعّلة (منشورة)' : 'Published Active'}</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
            {stats.publishedCount.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">{lang === 'ar' ? 'الأسئلة المخفية' : 'Hidden'}</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
            {stats.hiddenCount.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500">{lang === 'ar' ? 'تغطية الحروف' : 'Letter Coverage'}</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-sky-600 dark:text-sky-400 mt-0.5">
            {Object.values(stats.byLetter).filter((v) => v.published > 0).length} / 28
          </div>
        </div>
      </div>

      {/* Notices / Errors / Import Report */}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {importReport && (
        <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-2 text-xs">
          <div className="flex items-center justify-between font-bold text-sky-900 dark:text-sky-200">
            <span>
              {lang === 'ar'
                ? `تقرير الاستيراد: أُضيف ${importReport.importedCount} سؤال · تم تخطي ${importReport.skippedDuplicates} مكرر · أخطاء ${importReport.errorCount}`
                : `Import Result: ${importReport.importedCount} added · ${importReport.skippedDuplicates} duplicates skipped · ${importReport.errorCount} errors`}
            </span>
            <button type="button" onClick={() => setImportReport(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {importReport.errors.length > 0 && (
            <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-rose-700 dark:text-rose-300">
              {importReport.errors.map((er, i) => (
                <div key={i}>
                  {lang === 'ar' ? `صف ${er.row}:` : `Row ${er.row}:`} {er.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Duplicate Scanner Panel */}
      {dupGroups !== null && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-violet-700 dark:text-violet-300">
              <AlertTriangle className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? `نتائج فحص التكرار (${dupGroups.length} مجموعة)`
                  : `Duplicate Scan Results (${dupGroups.length} groups)`}
              </span>
            </div>
            <button type="button" onClick={() => setDupGroups(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {dupGroups.length === 0 ? (
            <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {lang === 'ar'
                ? 'ممتاز! لم يتم العثور على أسئلة مكررة أو متشابهة.'
                : 'Clean! No duplicate or near-duplicate questions found.'}
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto space-y-2.5">
              {dupGroups.map((g, gIdx) => (
                <div key={gIdx} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold text-violet-600 dark:text-violet-400">
                    {g.type === 'exact' ? (lang === 'ar' ? 'تطابق تام' : 'Exact Match') : (lang === 'ar' ? 'تشابه عالٍ' : 'Near Match')} · {g.reason}
                  </div>
                  <div className="space-y-1.5">
                    {g.items.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-sky-600 dark:text-sky-400 me-2">[{it.letter}]</span>
                          <span className="text-slate-800 dark:text-slate-200">{it.questionAr}</span>
                          <span className="text-emerald-600 dark:text-emerald-400 ms-2 font-semibold">({it.answerAr})</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(it.id, !it.isActive)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title={it.isActive ? 'Hide' : 'Publish'}
                          >
                            {it.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-amber-500" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(it.id)}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 28 Arabic Letters Coverage Strip */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setLetterFilter('');
              setPage(1);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              letterFilter === ''
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {lang === 'ar' ? 'الكل' : 'All'}
          </button>
          {letters.map((l) => {
            const counts = stats.byLetter[l] || { total: 0, published: 0 };
            const active = letterFilter === l;
            return (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setLetterFilter(active ? '' : l);
                  setPage(1);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1 ${
                  active
                    ? 'bg-sky-500 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <span>{l}</span>
                <span className={`font-mono-tabular text-[10px] ${active ? 'text-sky-100' : 'text-slate-400'}`}>
                  {counts.published}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={lang === 'ar' ? 'ابحث في نص السؤال أو الإجابة...' : 'Search question or answer...'}
            className="w-full ps-9 pe-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
        >
          <option value="">{lang === 'ar' ? 'جميع التصنيفات' : 'All Categories'}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={difficultyFilter}
          onChange={(e) => {
            setDifficultyFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
        >
          <option value="">{lang === 'ar' ? 'كل المستويات' : 'All Difficulties'}</option>
          <option value="easy">{lang === 'ar' ? 'سهل' : 'Easy'}</option>
          <option value="medium">{lang === 'ar' ? 'متوسط' : 'Medium'}</option>
          <option value="hard">{lang === 'ar' ? 'صعب' : 'Hard'}</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'published' | 'hidden');
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
        >
          <option value="all">{lang === 'ar' ? 'الكل (منشور ومخفي)' : 'All Status'}</option>
          <option value="published">{lang === 'ar' ? 'منشور فقط' : 'Published Only'}</option>
          <option value="hidden">{lang === 'ar' ? 'مخفي فقط' : 'Hidden Only'}</option>
        </select>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={skipDuplicatesOnImport}
            onChange={(e) => setSkipDuplicatesOnImport(e.target.checked)}
            className="accent-sky-500"
          />
          <span>{lang === 'ar' ? 'تخطي المكرر عند الاستيراد' : 'Skip duplicates on import'}</span>
        </label>
      </div>

      {/* Question Table / List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {lang === 'ar' ? 'لا توجد أسئلة مطابقة للتصفية الحالية.' : 'No matching questions found.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((q) => (
              <div
                key={q.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  !q.isActive ? 'opacity-65 bg-slate-50/70 dark:bg-slate-950/40' : ''
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 font-display font-black inline-flex items-center justify-center shrink-0">
                      {q.letter}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{q.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">
                      {q.difficulty === 'easy'
                        ? lang === 'ar'
                          ? 'سهل'
                          : 'Easy'
                        : q.difficulty === 'hard'
                          ? lang === 'ar'
                            ? 'صعب'
                            : 'Hard'
                          : lang === 'ar'
                            ? 'متوسط'
                            : 'Medium'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={q.isActive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 font-semibold'}>
                      {q.isActive ? (lang === 'ar' ? 'منشور' : 'Published') : lang === 'ar' ? 'مخفي' : 'Hidden'}
                    </span>
                  </div>

                  <div className="text-sm font-bold text-slate-900 dark:text-white leading-relaxed">
                    {q.questionAr}
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                    {lang === 'ar' ? 'الإجابة:' : 'Answer:'} {q.answerAr}
                    {q.altAnswers && q.altAnswers.length > 0 ? ` · (${q.altAnswers.join('، ')})` : ''}
                  </div>
                  {q.explanationAr && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{q.explanationAr}</div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(q.id, !q.isActive)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    {q.isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-emerald-500" />}
                    <span>{q.isActive ? (lang === 'ar' ? 'إخفاء' : 'Hide') : lang === 'ar' ? 'نشر' : 'Publish'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(q)}
                    className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                    title={lang === 'ar' ? 'تعديل' : 'Edit'}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(q.id)}
                    className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 hover:bg-rose-100 cursor-pointer"
                    title={lang === 'ar' ? 'حذف' : 'Delete'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="font-mono-tabular">
          {lang === 'ar'
            ? `النتائج: ${totalFiltered.toLocaleString()} · صفحة ${page} من ${totalPages}`
            : `Showing ${totalFiltered.toLocaleString()} · Page ${page} / ${totalPages}`}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold disabled:opacity-40 cursor-pointer"
          >
            {lang === 'ar' ? 'السابق' : 'Prev'}
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold disabled:opacity-40 cursor-pointer"
          >
            {lang === 'ar' ? 'التالي' : 'Next'}
          </button>
        </div>
      </div>

      {/* Add / Edit Question Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingId
                  ? lang === 'ar'
                    ? 'تعديل سؤال حروف ZAMO'
                    : 'Edit Question'
                  : lang === 'ar'
                    ? 'إضافة سؤال جديد لحروف ZAMO'
                    : 'Add New Question'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formErr && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                {formErr}
              </div>
            )}

            <form onSubmit={handleSaveForm} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'الحرف' : 'Letter'}
                  </label>
                  <select
                    value={formLetter}
                    onChange={(e) => setFormLetter(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-bold"
                  >
                    {letters.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'الفئة' : 'Category'}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'الصعوبة' : 'Difficulty'}
                  </label>
                  <select
                    value={formDifficulty}
                    onChange={(e) => setFormDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <option value="easy">{lang === 'ar' ? 'سهل' : 'Easy'}</option>
                    <option value="medium">{lang === 'ar' ? 'متوسط' : 'Medium'}</option>
                    <option value="hard">{lang === 'ar' ? 'صعب' : 'Hard'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ar' ? 'نص السؤال' : 'Question Text'}
                </label>
                <textarea
                  rows={2}
                  required
                  minLength={6}
                  maxLength={320}
                  value={formQuestion}
                  onChange={(e) => setFormQuestion(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? `الإجابة المعتمدة (تبدأ بحرف ${formLetter})` : `Answer (starts with ${formLetter})`}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={formAnswer}
                    onChange={(e) => setFormAnswer(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {lang === 'ar' ? 'بدائل مقبولة (اختياري)' : 'Alt Answers (optional)'}
                  </label>
                  <input
                    type="text"
                    value={formAltAnswers}
                    onChange={(e) => setFormAltAnswers(e.target.value)}
                    placeholder={lang === 'ar' ? 'افصل بـ ، أو |' : 'Comma or | separated'}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {lang === 'ar' ? 'تلميح أو معلومة إضافية للمقدّم (اختياري)' : 'Host Explanation Note (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={260}
                  value={formExplanation}
                  onChange={(e) => setFormExplanation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>{lang === 'ar' ? 'منشور ومتاح في السحب أثناء اللعب' : 'Published and active in game pool'}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-50 cursor-pointer"
                >
                  {formSaving ? '...' : lang === 'ar' ? 'حفظ' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
