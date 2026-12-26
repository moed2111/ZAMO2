export const ARABIC_LETTERS = [
  'أ',
  'ب',
  'ت',
  'ث',
  'ج',
  'ح',
  'خ',
  'د',
  'ذ',
  'ر',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ع',
  'غ',
  'ف',
  'ق',
  'ك',
  'ل',
  'م',
  'ن',
  'هـ',
  'و',
  'ي',
] as const;

export type ArabicLetter = (typeof ARABIC_LETTERS)[number];

export const LETTERS_CATEGORIES = [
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
] as const;

export type LettersCategory = (typeof LETTERS_CATEGORIES)[number];
export type LettersDifficulty = 'easy' | 'medium' | 'hard';

export interface LettersQuestion {
  id: string;
  letter: string;
  category: LettersCategory;
  difficulty: LettersDifficulty;
  questionAr: string;
  answerAr: string;
  altAnswers: string[];
  explanationAr: string;
}

export type LettersCompactRow = [
  id: string,
  letter: string,
  catIdx: number,
  diff: LettersDifficulty,
  questionAr: string,
  answerAr: string,
  altAnswers: string[],
  explanationAr: string,
];

export function unpackLettersRows(rows: LettersCompactRow[]): LettersQuestion[] {
  return rows.map(([id, letter, catIdx, difficulty, questionAr, answerAr, altAnswers, explanationAr]) => ({
    id,
    letter,
    category: LETTERS_CATEGORIES[catIdx] ?? LETTERS_CATEGORIES[0],
    difficulty,
    questionAr,
    answerAr,
    altAnswers,
    explanationAr,
  }));
}

export function normalizeArabicLetter(raw: string): string {
  const cleaned = raw.trim().replace(/ـ/g, '');
  if (!cleaned) return '';
  const ch = cleaned[0];
  if (ch === 'ا' || ch === 'أ' || ch === 'إ' || ch === 'آ') return 'أ';
  if (ch === 'ه') return 'هـ';
  return cleaned.startsWith('هـ') ? 'هـ' : ch;
}

export function normalizeArabicText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
