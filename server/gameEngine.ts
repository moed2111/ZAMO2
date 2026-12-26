import type { DatabaseSync } from 'node:sqlite';
import { generateId } from './security.ts';
import {
  DRAW_WORDS,
  LIAR_TOPICS,
  ODD_ONE_OUT_PAIRS,
  TABOO_CARDS,
  TRIVIA_BANK,
  WORDS_BANK,
} from './gameBanks.ts';
import type {
  LiarItem,
  OddOneOutItem,
  TabooItem,
  TriviaItem,
  WordItem,
} from './gameBanks.ts';
import {
  TOP_10_BANK,
  TOP_10_POINTS_BY_DIFFICULTY,
  isTop10GuessMatch,
} from './top10Bank.ts';
import type { Top10Answer, Top10Difficulty, Top10Question } from './top10Bank.ts';
import {
  ARABIC_LETTERS,
  LETTERS_CATEGORIES,
  ZAMO_LETTERS_BANK,
} from './lettersBank/index.ts';
import type { LettersCategory, LettersDifficulty, LettersQuestion } from './lettersBank/index.ts';
import {
  SCRAMBLE_POINTS_BY_DIFFICULTY,
  SCRAMBLED_WORDS_BANK,
  normalizeArabicWordGuess,
  scrambleArabicLetters,
  type ScrambleDifficulty,
  type ScrambledWordItem,
} from './scrambledWordsBank.ts';

export interface PlayerRow {
  id: string;
  room_id: string;
  user_id: string | null;
  display_name: string;
  avatar_id: string;
  role: 'host' | 'player';
  team: 'A' | 'B' | null;
  score: number;
  is_connected: number;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const HEX_ROW_LENGTHS = [6, 5, 6, 5, 6] as const;

export interface LettersHexCell {
  index: number;
  row: number;
  col: number;
  letter: string;
  owner: 'A' | 'B' | null;
}

function buildHexCells(): LettersHexCell[] {
  const letters = shuffle([...ARABIC_LETTERS]);
  const cells: LettersHexCell[] = [];
  let idx = 0;
  for (let r = 0; r < HEX_ROW_LENGTHS.length; r++) {
    const len = HEX_ROW_LENGTHS[r];
    for (let c = 0; c < len; c++) {
      cells.push({
        index: idx,
        row: r,
        col: c,
        letter: letters[idx] || ARABIC_LETTERS[idx],
        owner: null,
      });
      idx++;
    }
  }
  return cells;
}

function getHexNeighbors(row: number, col: number): Array<[number, number]> {
  const isOdd = row % 2 === 1;
  const candidates: Array<[number, number]> = isOdd
    ? [
        [row, col - 1],
        [row, col + 1],
        [row - 1, col],
        [row - 1, col + 1],
        [row + 1, col],
        [row + 1, col + 1],
      ]
    : [
        [row, col - 1],
        [row, col + 1],
        [row - 1, col - 1],
        [row - 1, col],
        [row + 1, col - 1],
        [row + 1, col],
      ];

  return candidates.filter(([r, c]) => {
    if (r < 0 || r >= HEX_ROW_LENGTHS.length) return false;
    return c >= 0 && c < HEX_ROW_LENGTHS[r];
  });
}

export function findHexWinningPath(cells: LettersHexCell[], team: 'A' | 'B'): number[] | null {
  const byCoord = new Map<string, LettersHexCell>();
  for (const cell of cells) {
    byCoord.set(`${cell.row},${cell.col}`, cell);
  }

  const queue: LettersHexCell[] = [];
  const parent = new Map<number, number | null>();

  for (const cell of cells) {
    if (cell.owner !== team) continue;
    const isStart = team === 'A' ? cell.col === 0 : cell.row === 0;
    if (isStart) {
      queue.push(cell);
      parent.set(cell.index, null);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const isGoal =
      team === 'A'
        ? cur.col === HEX_ROW_LENGTHS[cur.row] - 1
        : cur.row === HEX_ROW_LENGTHS.length - 1;
    if (isGoal) {
      const path: number[] = [];
      let trace: number | null = cur.index;
      while (trace !== null) {
        path.unshift(trace);
        trace = parent.get(trace) ?? null;
      }
      return path;
    }

    for (const [nr, nc] of getHexNeighbors(cur.row, cur.col)) {
      const next = byCoord.get(`${nr},${nc}`);
      if (!next || next.owner !== team || parent.has(next.index)) continue;
      parent.set(next.index, cur.index);
      queue.push(next);
    }
  }

  return null;
}

function parseLettersQuestionPool(
  customPayloads: Array<Record<string, unknown>>,
  difficultyFilter: string,
  categoriesFilter: string[]
): Record<string, LettersQuestion[]> {
  const parsed: LettersQuestion[] = customPayloads
    .filter((p) => typeof p.letter === 'string' && typeof p.questionAr === 'string' && typeof p.answerAr === 'string')
    .map((p, idx) => {
      const rawCat = String(p.category || 'معلومات عامة').trim();
      const cat = ((LETTERS_CATEGORIES as readonly string[]).includes(rawCat)
        ? rawCat
        : 'معلومات عامة') as LettersCategory;
      return {
        id: typeof p.id === 'string' && p.id ? p.id : `zl_custom_${idx + 1}`,
        letter: String(p.letter).trim(),
        category: cat,
        difficulty: (['easy', 'medium', 'hard'].includes(String(p.difficulty))
          ? String(p.difficulty)
          : 'medium') as LettersDifficulty,
        questionAr: String(p.questionAr).trim(),
        answerAr: String(p.answerAr).trim(),
        altAnswers: Array.isArray(p.altAnswers) ? p.altAnswers.map(String) : [],
        explanationAr: String(p.explanationAr || '').trim(),
      };
    });

  const source = parsed.length >= 28 ? parsed : ZAMO_LETTERS_BANK;
  const catSet = new Set(categoriesFilter.map((c) => String(c).trim()).filter(Boolean));
  const poolByLetter: Record<string, LettersQuestion[]> = {};

  for (const letter of ARABIC_LETTERS) {
    const allForLetter = source.filter((q) => q.letter === letter);
    const filtered = allForLetter.filter((q) => {
      if (difficultyFilter !== 'mixed' && q.difficulty !== difficultyFilter) return false;
      if (catSet.size > 0 && !catSet.has(q.category)) return false;
      return true;
    });
    const finalForLetter =
      filtered.length > 0
        ? filtered
        : allForLetter.length > 0
        ? allForLetter
        : ZAMO_LETTERS_BANK.filter((q) => q.letter === letter);
    poolByLetter[letter] = shuffle(finalForLetter);
  }

  return poolByLetter;
}

function pickUnusedQuestionForLetter(
  poolByLetter: Record<string, LettersQuestion[]>,
  letter: string,
  usedIds: string[],
  excludeId?: string
): LettersQuestion | null {
  const list = poolByLetter[letter] || ZAMO_LETTERS_BANK.filter((q) => q.letter === letter);
  if (!list || list.length === 0) return null;
  const usedSet = new Set(usedIds);

  // Rotate after excludeId so "switch_question" advances smoothly through the pool
  let ordered = list;
  if (excludeId) {
    const idx = list.findIndex((q) => q.id === excludeId);
    if (idx !== -1) {
      ordered = [...list.slice(idx + 1), ...list.slice(0, idx + 1)];
    }
  }

  const unused = ordered.find((q) => !usedSet.has(q.id) && q.id !== excludeId);
  if (unused) return unused;

  const notExcluded = ordered.find((q) => q.id !== excludeId);
  return notExcluded || ordered[0];
}

function resolveOddOneOutResult(
  state: Record<string, unknown>,
  allPlayers: PlayerRow[],
  scoreDeltas: Record<string, number>
): void {
  const votes = (state.votes || {}) as Record<string, string>;
  const tally: Record<string, number> = {};
  for (const v of Object.values(votes)) {
    tally[v] = (tally[v] || 0) + 1;
  }
  let topTarget = '';
  let topCount = 0;
  for (const [pid, cnt] of Object.entries(tally)) {
    if (cnt > topCount) {
      topCount = cnt;
      topTarget = pid;
    }
  }
  const oddId = String(state.oddPlayerId || '');
  if (topCount > 0 && topTarget === oddId) {
    state.winnerMessageAr = 'أحسنت! تم اكتشاف اللاعب المختلف بنجاح.';
    state.winnerMessageEn = 'Great job! The Odd One Out was caught.';
    for (const p of allPlayers) {
      if (p.id !== oddId && votes[p.id] === oddId) scoreDeltas[p.id] = 100;
    }
  } else {
    state.winnerMessageAr = 'تمكن اللاعب المختلف من خداع الجميع!';
    state.winnerMessageEn = 'The Odd One Out successfully blended in!';
    if (oddId) scoreDeltas[oddId] = 150;
  }
  state.phase = 'reveal';
}

export function createInitialGameState(
  gameId: string,
  players: PlayerRow[],
  roundNumber: number,
  durationSec: number,
  customPayloads: Array<Record<string, unknown>> = [],
  roomSettings: Record<string, unknown> = {}
): Record<string, unknown> {
  const now = Date.now();
  const endsAt = now + durationSec * 1000;

  if (gameId === 'zamo-words') {
    const customWords = customPayloads
      .filter((p) => typeof p.ar === 'string' && String(p.ar).trim().length > 0)
      .map((p) => ({ ar: String(p.ar).trim(), en: String(p.en || p.ar).trim() })) as WordItem[];

    let pool: WordItem[];
    if (customWords.length >= 25) {
      pool = shuffle(customWords).slice(0, 25);
    } else if (customWords.length > 0) {
      const seen = new Set(customWords.map((w) => w.ar));
      const extras = shuffle(WORDS_BANK.filter((w) => !seen.has(w.ar)));
      pool = shuffle([...customWords, ...extras]).slice(0, 25);
    } else {
      pool = shuffle(WORDS_BANK).slice(0, 25);
    }

    const pickedWords = pool;
    const roles = shuffle([
      ...Array(9).fill('A'),
      ...Array(8).fill('B'),
      ...Array(7).fill('neutral'),
      'hazard',
    ]);
    const cards = pickedWords.map((w, idx) => ({
      index: idx,
      wordAr: w.ar,
      wordEn: w.en,
      role: roles[idx],
      revealed: false,
      revealedBy: null,
    }));

    const teamAPlayers = players.filter((p) => p.team === 'A');
    const teamBPlayers = players.filter((p) => p.team === 'B');
    const spymasterA = teamAPlayers[0]?.id || players[0]?.id || null;
    const spymasterB =
      teamBPlayers[0]?.id ||
      players.find((p) => p.id !== spymasterA)?.id ||
      spymasterA;

    return {
      gameId,
      roundNumber,
      phase: 'clue', // 'clue' | 'guess' | 'ended'
      currentTeam: 'A',
      spymasterA,
      spymasterB,
      currentClue: null as { word: string; count: number; remaining: number } | null,
      cards,
      remainingA: 9,
      remainingB: 8,
      winnerTeam: null as string | null,
      endsAt,
      history: [] as Array<{ actor: string; text: string; outcome: string }>,
    };
  }

  if (gameId === 'odd-one-out') {
    const validCustom = customPayloads
      .filter((p) => p.catAr && p.majorityAr && p.oddAr)
      .map((p) => ({
        catAr: String(p.catAr),
        catEn: String(p.catEn || p.catAr),
        majorityAr: String(p.majorityAr),
        majorityEn: String(p.majorityEn || p.majorityAr),
        oddAr: String(p.oddAr),
        oddEn: String(p.oddEn || p.oddAr),
      })) as OddOneOutItem[];
    const pool = validCustom.length > 0 ? validCustom : ODD_ONE_OUT_PAIRS;
    const pair = pool[Math.floor(Math.random() * pool.length)];
    const oddIdx = Math.floor(Math.random() * players.length);
    const oddPlayerId = players[oddIdx]?.id || '';
    return {
      gameId,
      roundNumber,
      phase: 'clues', // 'clues' | 'voting' | 'reveal'
      categoryAr: pair.catAr,
      categoryEn: pair.catEn,
      majorityWordAr: pair.majorityAr,
      majorityWordEn: pair.majorityEn,
      oddWordAr: pair.oddAr,
      oddWordEn: pair.oddEn,
      oddPlayerId,
      clues: {} as Record<string, string>,
      votes: {} as Record<string, string>,
      endsAt,
      winnerMessageAr: '',
      winnerMessageEn: '',
    };
  }

  if (gameId === 'draw-and-guess') {
    const drawer = players[(roundNumber - 1) % players.length];
    const validCustom = customPayloads
      .filter((p) => typeof p.ar === 'string' && String(p.ar).trim().length > 0)
      .map((p) => ({ ar: String(p.ar).trim(), en: String(p.en || p.ar).trim() })) as WordItem[];
    const pool = validCustom.length > 0 ? validCustom : DRAW_WORDS;
    const word = pool[Math.floor(Math.random() * pool.length)];
    return {
      gameId,
      roundNumber,
      phase: 'drawing', // 'drawing' | 'reveal'
      drawerId: drawer?.id || '',
      drawerName: drawer?.display_name || '',
      wordAr: word.ar,
      wordEn: word.en,
      strokes: [] as Array<{ points: Array<{ x: number; y: number }>; color: string; size: number }>,
      guesses: [] as Array<{ playerId: string; name: string; text: string; correct: boolean }>,
      guessedPlayerIds: [] as string[],
      startedAt: now,
      endsAt,
    };
  }

  if (gameId === 'quick-answer') {
    const validCustom = customPayloads
      .filter(
        (p) =>
          p.qAr &&
          Array.isArray(p.optsAr) &&
          p.optsAr.length === 4 &&
          Number(p.correct) >= 0 &&
          Number(p.correct) <= 3
      )
      .map((p) => ({
        qAr: String(p.qAr),
        qEn: String(p.qEn || p.qAr),
        optsAr: (p.optsAr as string[]).map(String) as [string, string, string, string],
        optsEn: (Array.isArray(p.optsEn) && p.optsEn.length === 4
          ? (p.optsEn as string[]).map(String)
          : (p.optsAr as string[]).map(String)) as [string, string, string, string],
        correct: Number(p.correct),
      })) as TriviaItem[];
    const pool = validCustom.length > 0 ? validCustom : TRIVIA_BANK;
    const questions = shuffle(pool).slice(0, Math.min(5, pool.length));
    return {
      gameId,
      roundNumber,
      phase: 'question', // 'question' | 'reveal' | 'finished'
      questionIndex: 0,
      totalQuestions: questions.length,
      questions,
      answers: {} as Record<string, { choice: number; elapsedMs: number }>,
      questionStartedAt: now,
      endsAt: now + 20000,
    };
  }

  if (gameId === 'dont-say-it') {
    const explainer = players[(roundNumber - 1) % players.length];
    const validCustom = customPayloads
      .filter((p) => p.targetAr && Array.isArray(p.forbiddenAr) && p.forbiddenAr.length > 0)
      .map((p) => ({
        targetAr: String(p.targetAr),
        targetEn: String(p.targetEn || p.targetAr),
        forbiddenAr: (p.forbiddenAr as string[]).map(String),
        forbiddenEn:
          Array.isArray(p.forbiddenEn) && p.forbiddenEn.length > 0
            ? (p.forbiddenEn as string[]).map(String)
            : (p.forbiddenAr as string[]).map(String),
      })) as TabooItem[];
    const deck = shuffle(validCustom.length > 0 ? validCustom : TABOO_CARDS);
    return {
      gameId,
      roundNumber,
      phase: 'active', // 'active' | 'ended'
      explainerId: explainer?.id || '',
      explainerName: explainer?.display_name || '',
      explainerTeam: explainer?.team || 'A',
      cardIndex: 0,
      deck,
      card: deck[0],
      teamAScore: 0,
      teamBScore: 0,
      guesses: [] as Array<{ playerId: string; name: string; text: string; correct: boolean }>,
      violations: 0,
      endsAt,
    };
  }

  if (gameId === 'whos-the-liar') {
    const validCustom = customPayloads
      .filter((p) => p.catAr && p.wordAr)
      .map((p) => ({
        catAr: String(p.catAr),
        catEn: String(p.catEn || p.catAr),
        wordAr: String(p.wordAr),
        wordEn: String(p.wordEn || p.wordAr),
      })) as LiarItem[];
    const pool = validCustom.length > 0 ? validCustom : LIAR_TOPICS;
    const topic = pool[Math.floor(Math.random() * pool.length)];
    const liarIdx = Math.floor(Math.random() * players.length);
    const liarPlayerId = players[liarIdx]?.id || '';
    return {
      gameId,
      roundNumber,
      phase: 'clues', // 'clues' | 'voting' | 'liar_guess' | 'reveal'
      categoryAr: topic.catAr,
      categoryEn: topic.catEn,
      secretWordAr: topic.wordAr,
      secretWordEn: topic.wordEn,
      liarPlayerId,
      clues: {} as Record<string, string>,
      votes: {} as Record<string, string>,
      liarGuess: '',
      liarCaught: false,
      endsAt,
    };
  }

  if (gameId === 'top-10') {
    const validCustom = customPayloads
      .filter((p) => p.qAr && Array.isArray(p.answers) && p.answers.length >= 3)
      .map((p) => {
        const diffRaw = String(p.difficulty || 'medium');
        const difficulty: Top10Difficulty =
          diffRaw === 'easy' || diffRaw === 'hard' ? diffRaw : 'medium';
        const defaultPts = TOP_10_POINTS_BY_DIFFICULTY[difficulty];
        const answers: Top10Answer[] = (p.answers as Array<Record<string, unknown>>)
          .slice(0, 10)
          .map((a, idx) => ({
            rank: Number(a.rank || idx + 1),
            ar: String(a.ar || '').trim(),
            en: String(a.en || a.ar || '').trim(),
            aliases: Array.isArray(a.aliases) ? a.aliases.map(String) : [],
            points: Math.max(5, Math.round(Number(a.points || defaultPts[idx] || 15))),
          }))
          .filter((a) => a.ar.length > 0);
        return {
          qAr: String(p.qAr),
          qEn: String(p.qEn || p.qAr),
          difficulty,
          answers,
        };
      })
      .filter((q) => q.answers.length >= 3) as Top10Question[];

    const pool = validCustom.length > 0 ? validCustom : TOP_10_BANK;
    const desiredCount = Math.max(1, Math.min(10, Number(roomSettings.questionCount || 5)));
    const questions = shuffle(pool).slice(0, Math.min(desiredCount, pool.length));

    let mode: 'solo' | 'team' =
      roomSettings.mode === 'solo'
        ? 'solo'
        : roomSettings.mode === 'team'
          ? 'team'
          : players.length <= 1
            ? 'solo'
            : 'team';
    if (players.length < 2) mode = 'solo';

    let teamAIds = players.filter((p) => p.team === 'A').map((p) => p.id);
    let teamBIds = players.filter((p) => p.team === 'B').map((p) => p.id);
    const unassigned = players.filter((p) => p.team !== 'A' && p.team !== 'B').map((p) => p.id);
    for (const pid of unassigned) {
      if (teamAIds.length <= teamBIds.length) teamAIds.push(pid);
      else teamBIds.push(pid);
    }
    if (mode === 'team' && (teamAIds.length === 0 || teamBIds.length === 0) && players.length >= 2) {
      const half = Math.ceil(players.length / 2);
      teamAIds = players.slice(0, half).map((p) => p.id);
      teamBIds = players.slice(half).map((p) => p.id);
    }

    const repA = teamAIds[0] || players[0]?.id || '';
    const repB = teamBIds[0] || players[1]?.id || repA;
    const startingTeam: 'A' | 'B' = 'A';

    return {
      gameId,
      mode,
      roundNumber,
      durationSec,
      phase: mode === 'solo' ? 'solo_play' : 'faceoff',
      questionIndex: 0,
      totalQuestions: questions.length,
      questions,
      revealedRanks: [] as number[],
      revealedBy: {} as Record<number, { playerId: string; name: string; team: 'A' | 'B' | null }>,
      questionPot: 0,
      teamAScore: 0,
      teamBScore: 0,
      soloScores: {} as Record<string, number>,
      strikes: 0,
      teamAIds,
      teamBIds,
      repA,
      repB,
      startingTeam,
      faceoffTurn: startingTeam,
      faceoffStep: 1,
      faceoffFirstTeam: startingTeam,
      faceoffFirstRank: null as number | null,
      faceoffFirstMissed: false,
      controllingTeam: null as 'A' | 'B' | null,
      stealTeam: null as 'A' | 'B' | null,
      winnerTeam: null as 'A' | 'B' | null,
      lastActionAr:
        mode === 'solo'
          ? 'تحدي فردي: خمّن أكبر عدد من إجابات التوب 10 قبل 3 أخطاء!'
          : 'بدأت المواجهة! يبدأ الفريق السماوي في السؤال الأول.',
      lastActionEn:
        mode === 'solo'
          ? 'Solo Challenge: Guess as many Top 10 answers before 3 strikes!'
          : 'Face-Off started! Team Sky goes first on Question 1.',
      endsAt: now + durationSec * 1000,
    };
  }

  if (gameId === 'scrambled-word') {
    const allowedDurations = [15, 20, 25, 30, 45];
    const reqDuration = Number(roomSettings.roundDurationSec || durationSec || 25);
    const validDuration = allowedDurations.includes(reqDuration) ? reqDuration : 25;
    const mode: 'group' | 'solo' = roomSettings.mode === 'solo' ? 'solo' : 'group';
    const reqWords = Number(roomSettings.totalWords || 9);
    const totalWords = [6, 9, 12, 15].includes(reqWords) ? reqWords : 9;
    const teamAName = String(roomSettings.teamAName || 'الفريق الأول').trim().slice(0, 32) || 'الفريق الأول';
    const teamBName = String(roomSettings.teamBName || 'الفريق الثاني').trim().slice(0, 32) || 'الفريق الثاني';
    const soundsEnabled = roomSettings.soundsEnabled !== false;

    const customPool: ScrambledWordItem[] = customPayloads
      .filter((p) => typeof p.word === 'string' && String(p.word).trim().length >= 3 && String(p.word).trim().length <= 5)
      .map((p, idx) => {
        const w = String(p.word).trim();
        const len = w.length as 3 | 4 | 5;
        const diff: ScrambleDifficulty = len === 3 ? 'easy' : len === 4 ? 'medium' : 'hard';
        return {
          id: typeof p.id === 'string' && p.id ? p.id : `scr_c_${idx + 1}`,
          word: w,
          letterCount: len,
          difficulty: diff,
          category: String(p.category || 'عام').trim() || 'عام',
          points: SCRAMBLE_POINTS_BY_DIFFICULTY[diff],
        };
      });

    const source = customPool.length >= 15 ? customPool : SCRAMBLED_WORDS_BANK;
    const easyPool = shuffle(source.filter((w) => w.letterCount === 3));
    const medPool = shuffle(source.filter((w) => w.letterCount === 4));
    const hardPool = shuffle(source.filter((w) => w.letterCount === 5));

    const perTier = Math.max(1, Math.floor(totalWords / 3));
    const picked: Array<ScrambledWordItem & { scrambledLetters: string[] }> = [];
    const pushTier = (pool: ScrambledWordItem[], count: number) => {
      for (const item of pool.slice(0, count)) {
        picked.push({
          ...item,
          scrambledLetters: scrambleArabicLetters(item.word),
        });
      }
    };
    pushTier(easyPool, perTier);
    pushTier(medPool, perTier);
    pushTier(hardPool, totalWords - picked.length);

    if (picked.length === 0) {
      const fallback = SCRAMBLED_WORDS_BANK.slice(0, totalWords);
      fallback.forEach((item) => picked.push({ ...item, scrambledLetters: scrambleArabicLetters(item.word) }));
    }

    const nowMs = Date.now();
    return {
      gameId,
      roundNumber,
      mode,
      phase: 'playing' as 'playing' | 'word_result' | 'finished',
      currentIndex: 0,
      totalWords: picked.length,
      durationSec: validDuration,
      teamAName,
      teamBName,
      soundsEnabled,
      words: picked,
      wordStartedAt: nowMs,
      timerStatus: 'running' as 'running' | 'paused' | 'ended',
      timerEndsAt: nowMs + validDuration * 1000,
      timerRemainingMs: validDuration * 1000,
      hintRevealed: false,
      firstLetterRevealed: false,
      answerRevealed: false,
      teamAScore: 0,
      teamBScore: 0,
      teamAWins: 0,
      teamBWins: 0,
      fastestWinner: null as {
        playerId: string;
        playerName: string;
        elapsedMs: number;
        pointsAwarded: number;
      } | null,
      lastAward: null as {
        wordIndex: number;
        word: string;
        winnerType: 'player' | 'teamA' | 'teamB' | 'none';
        winnerName: string;
        pointsAwarded: number;
        elapsedMs?: number;
      } | null,
      lastWrongFeedbackByPlayer: {} as Record<string, { guess: string; at: number }>,
      attemptsByPlayer: {} as Record<string, number>,
      history: [] as Array<{
        wordIndex: number;
        word: string;
        difficulty: ScrambleDifficulty;
        letterCount: number;
        winnerName: string;
        winnerTeam: 'A' | 'B' | null;
        pointsAwarded: number;
        elapsedMs: number | null;
      }>,
      undoStack: [] as Array<Record<string, unknown>>,
      processedActionIds: [] as string[],
    };
  }

  if (gameId === 'zamo-letters') {
    const allowedDurations = [10, 15, 20, 30, 45, 60];
    const reqDuration = Number(roomSettings.roundDurationSec || durationSec || 30);
    const validDuration = allowedDurations.includes(reqDuration) ? reqDuration : 30;
    const gameMode = roomSettings.gameMode === 'player_mode' ? 'player_mode' : 'host_mode';
    const teamAName = String(roomSettings.teamAName || 'الفريق السماوي').trim().slice(0, 32) || 'الفريق السماوي';
    const teamBName = String(roomSettings.teamBName || 'الفريق البنفسجي').trim().slice(0, 32) || 'الفريق البنفسجي';
    const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(String(roomSettings.difficulty))
      ? String(roomSettings.difficulty)
      : 'mixed';
    const categories = Array.isArray(roomSettings.categories)
      ? (roomSettings.categories as unknown[]).map(String)
      : [];
    const reqRounds = Number(roomSettings.totalRounds || 1);
    const totalRounds = [1, 3, 5].includes(reqRounds) ? reqRounds : 1;
    const soundsEnabled = roomSettings.soundsEnabled !== false;
    const winCondition = ['path', 'points', 'both'].includes(String(roomSettings.winCondition))
      ? String(roomSettings.winCondition)
      : 'path';
    const answerRule = roomSettings.answerRule === 'per_team' ? 'per_team' : 'per_player';

    const questionPoolByLetter = parseLettersQuestionPool(customPayloads, difficulty, categories);
    const cells = buildHexCells();

    return {
      gameId,
      roundNumber,
      currentRound: 1,
      totalRounds,
      phase: 'board', // 'board' | 'round_summary' | 'finished'
      gameMode,
      teamAName,
      teamBName,
      durationSec: validDuration,
      difficulty,
      categories,
      soundsEnabled,
      winCondition,
      answerRule,
      cells,
      selectedCellIndex: null as number | null,
      selectedLetter: null as string | null,
      previewQuestion: null as LettersQuestion | null,
      displayedQuestion: null as {
        id: string;
        letter: string;
        category: string;
        difficulty: string;
        questionAr: string;
      } | null,
      questionRevealed: false,
      questionStartedAt: null as number | null,
      timerStatus: 'idle' as 'idle' | 'running' | 'paused' | 'ended',
      timerEndsAt: null as number | null,
      timerRemainingMs: validDuration * 1000,
      submissions: [] as Array<{
        id: string;
        playerId: string;
        playerName: string;
        team: 'A' | 'B';
        text: string;
        elapsedMs: number;
        submittedAt: number;
      }>,
      teamAScore: 0,
      teamBScore: 0,
      teamACells: 0,
      teamBCells: 0,
      roundWinsA: 0,
      roundWinsB: 0,
      winningPathCellIds: [] as number[],
      winnerTeam: null as 'A' | 'B' | 'tie' | null,
      lastOutcome: null as {
        cellIndex: number;
        letter: string;
        winnerTeam: 'A' | 'B' | 'none';
        questionAr: string;
        answerAr: string;
        explanationAr: string;
        decidedAt: number;
      } | null,
      stats: {
        questionsPlayed: 0,
        teamACorrect: 0,
        teamBCorrect: 0,
        noAnswerCount: 0,
      },
      usedQuestionIds: [] as string[],
      questionPoolByLetter,
      historyStack: [] as Array<Record<string, unknown>>,
      processedActionIds: [] as string[],
    };
  }

  return {
    gameId,
    roundNumber,
    phase: 'external_active',
    endsAt,
  };
}

export function sanitizeStateForPlayer(
  rawState: Record<string, unknown>,
  player: PlayerRow
): Record<string, unknown> {
  const gameId = rawState.gameId as string;

  if (gameId === 'zamo-words') {
    const isSpymaster = player.id === rawState.spymasterA || player.id === rawState.spymasterB;
    const isEnded = rawState.phase === 'ended';
    const cards = (rawState.cards as Array<Record<string, unknown>>).map((c) => ({
      index: c.index,
      wordAr: c.wordAr,
      wordEn: c.wordEn,
      revealed: c.revealed,
      revealedBy: c.revealedBy,
      role: c.revealed || isSpymaster || isEnded ? c.role : 'hidden',
    }));
    return {
      ...rawState,
      isSpymaster,
      cards,
    };
  }

  if (gameId === 'odd-one-out') {
    const isReveal = rawState.phase === 'reveal';
    const isOdd = player.id === rawState.oddPlayerId;
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      phase: rawState.phase,
      categoryAr: rawState.categoryAr,
      categoryEn: rawState.categoryEn,
      myWordAr: isOdd ? rawState.oddWordAr : rawState.majorityWordAr,
      myWordEn: isOdd ? rawState.oddWordEn : rawState.majorityWordEn,
      clues: rawState.clues,
      votes: isReveal
        ? rawState.votes
        : Object.fromEntries(Object.keys(rawState.votes as Record<string, string>).map((k) => [k, 'voted'])),
      endsAt: rawState.endsAt,
      ...(isReveal
        ? {
            oddPlayerId: rawState.oddPlayerId,
            majorityWordAr: rawState.majorityWordAr,
            majorityWordEn: rawState.majorityWordEn,
            oddWordAr: rawState.oddWordAr,
            oddWordEn: rawState.oddWordEn,
            winnerMessageAr: rawState.winnerMessageAr,
            winnerMessageEn: rawState.winnerMessageEn,
          }
        : {}),
    };
  }

  if (gameId === 'draw-and-guess') {
    const isDrawer = player.id === rawState.drawerId;
    const isReveal = rawState.phase === 'reveal';
    const hasGuessed = (rawState.guessedPlayerIds as string[]).includes(player.id);
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      phase: rawState.phase,
      drawerId: rawState.drawerId,
      drawerName: rawState.drawerName,
      isDrawer,
      wordAr: isDrawer || isReveal || hasGuessed ? rawState.wordAr : null,
      wordEn: isDrawer || isReveal || hasGuessed ? rawState.wordEn : null,
      wordLengthHintAr: String(rawState.wordAr || '').length,
      wordLengthHintEn: String(rawState.wordEn || '').length,
      strokes: rawState.strokes,
      guesses: rawState.guesses,
      guessedPlayerIds: rawState.guessedPlayerIds,
      endsAt: rawState.endsAt,
    };
  }

  if (gameId === 'quick-answer') {
    const questions = rawState.questions as Array<Record<string, unknown>>;
    const idx = rawState.questionIndex as number;
    const currentQ = questions[idx] || questions[0];
    const isReveal = rawState.phase === 'reveal' || rawState.phase === 'finished';
    const answers = rawState.answers as Record<string, { choice: number; elapsedMs: number }>;
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      phase: rawState.phase,
      questionIndex: idx,
      totalQuestions: rawState.totalQuestions,
      question: {
        qAr: currentQ.qAr,
        qEn: currentQ.qEn,
        optsAr: currentQ.optsAr,
        optsEn: currentQ.optsEn,
        correct: isReveal ? currentQ.correct : null,
      },
      myChoice: answers[player.id]?.choice ?? null,
      answeredCount: Object.keys(answers).length,
      endsAt: rawState.endsAt,
    };
  }

  if (gameId === 'dont-say-it') {
    const isExplainer = player.id === rawState.explainerId;
    const isWatcher = !isExplainer && player.team !== rawState.explainerTeam;
    const isEnded = rawState.phase === 'ended';
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      phase: rawState.phase,
      explainerId: rawState.explainerId,
      explainerName: rawState.explainerName,
      explainerTeam: rawState.explainerTeam,
      canSeeCard: isExplainer || isWatcher || isEnded,
      isExplainer,
      isWatcher,
      card: isExplainer || isWatcher || isEnded ? rawState.card : null,
      teamAScore: rawState.teamAScore,
      teamBScore: rawState.teamBScore,
      guesses: rawState.guesses,
      violations: rawState.violations,
      endsAt: rawState.endsAt,
    };
  }

  if (gameId === 'whos-the-liar') {
    const isLiar = player.id === rawState.liarPlayerId;
    const isReveal = rawState.phase === 'reveal';
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      phase: rawState.phase,
      categoryAr: rawState.categoryAr,
      categoryEn: rawState.categoryEn,
      isLiar,
      secretWordAr: !isLiar || isReveal ? rawState.secretWordAr : null,
      secretWordEn: !isLiar || isReveal ? rawState.secretWordEn : null,
      clues: rawState.clues,
      votes: isReveal
        ? rawState.votes
        : Object.fromEntries(Object.keys(rawState.votes as Record<string, string>).map((k) => [k, 'voted'])),
      endsAt: rawState.endsAt,
      ...(isReveal
        ? {
            liarPlayerId: rawState.liarPlayerId,
            liarCaught: rawState.liarCaught,
            liarGuess: rawState.liarGuess,
          }
        : {}),
    };
  }

  if (gameId === 'top-10') {
    const questions = rawState.questions as Top10Question[];
    const qIdx = Number(rawState.questionIndex || 0);
    const currentQ = questions[qIdx] || questions[0];
    const revealedRanks = (rawState.revealedRanks || []) as number[];
    const revealedBy = (rawState.revealedBy || {}) as Record<
      number,
      { playerId: string; name: string; team: 'A' | 'B' | null }
    >;
    const showAll = rawState.phase === 'question_result' || rawState.phase === 'finished';

    return {
      gameId,
      mode: rawState.mode,
      roundNumber: rawState.roundNumber,
      durationSec: rawState.durationSec,
      phase: rawState.phase,
      questionIndex: qIdx,
      totalQuestions: rawState.totalQuestions,
      question: {
        qAr: currentQ.qAr,
        qEn: currentQ.qEn,
        difficulty: currentQ.difficulty,
        answers: currentQ.answers.map((a) => {
          const isRev = revealedRanks.includes(a.rank);
          return {
            rank: a.rank,
            points: a.points,
            revealed: isRev,
            revealedBy: revealedBy[a.rank] || null,
            ar: isRev || showAll ? a.ar : null,
            en: isRev || showAll ? a.en : null,
          };
        }),
      },
      questionPot: rawState.questionPot,
      teamAScore: rawState.teamAScore,
      teamBScore: rawState.teamBScore,
      soloScores: rawState.soloScores,
      strikes: rawState.strikes,
      maxStrikes: rawState.mode === 'solo' ? 6 : 3,
      teamAIds: rawState.teamAIds,
      teamBIds: rawState.teamBIds,
      repA: rawState.repA,
      repB: rawState.repB,
      startingTeam: rawState.startingTeam,
      faceoffTurn: rawState.faceoffTurn,
      faceoffStep: rawState.faceoffStep,
      faceoffFirstTeam: rawState.faceoffFirstTeam,
      faceoffFirstRank: rawState.faceoffFirstRank,
      controllingTeam: rawState.controllingTeam,
      stealTeam: rawState.stealTeam,
      winnerTeam: rawState.winnerTeam,
      lastActionAr: rawState.lastActionAr,
      lastActionEn: rawState.lastActionEn,
      endsAt: rawState.endsAt,
    };
  }

  if (gameId === 'scrambled-word') {
    const isHost = player.role === 'host';
    const mode = rawState.mode === 'solo' ? 'solo' : 'group';
    const words = (rawState.words || []) as Array<ScrambledWordItem & { scrambledLetters: string[] }>;
    const idx = Math.max(0, Math.min(words.length - 1, Number(rawState.currentIndex || 0)));
    const cur = words[idx] || null;
    const revealed = Boolean(rawState.answerRevealed || rawState.phase === 'word_result' || rawState.phase === 'finished');
    const wrongs = (rawState.lastWrongFeedbackByPlayer || {}) as Record<string, { guess: string; at: number }>;

    return {
      gameId,
      roundNumber: rawState.roundNumber,
      mode,
      phase: rawState.phase,
      currentIndex: idx,
      totalWords: words.length,
      durationSec: rawState.durationSec,
      teamAName: rawState.teamAName,
      teamBName: rawState.teamBName,
      soundsEnabled: rawState.soundsEnabled,
      currentWord: cur
        ? {
            id: cur.id,
            letterCount: cur.letterCount,
            difficulty: cur.difficulty,
            points: cur.points,
            scrambledLetters: cur.scrambledLetters,
            category: rawState.hintRevealed ? cur.category : null,
            firstLetter: rawState.firstLetterRevealed ? [...cur.word][0] : null,
            revealedWord: revealed ? cur.word : null,
          }
        : null,
      hostPreviewWord: isHost && mode === 'solo' && cur ? cur.word : null,
      timerStatus: rawState.timerStatus,
      timerEndsAt: rawState.timerEndsAt,
      timerRemainingMs: rawState.timerRemainingMs,
      hintRevealed: Boolean(rawState.hintRevealed),
      firstLetterRevealed: Boolean(rawState.firstLetterRevealed),
      answerRevealed: revealed,
      teamAScore: Number(rawState.teamAScore || 0),
      teamBScore: Number(rawState.teamBScore || 0),
      teamAWins: Number(rawState.teamAWins || 0),
      teamBWins: Number(rawState.teamBWins || 0),
      fastestWinner: rawState.fastestWinner ?? null,
      lastAward: rawState.lastAward ?? null,
      myLastWrong: wrongs[player.id] || null,
      history: (rawState.history as Array<unknown>) || [],
      canUndo: isHost && Array.isArray(rawState.undoStack) && rawState.undoStack.length > 0,
    };
  }

  if (gameId === 'zamo-letters') {
    const isHost = player.role === 'host';
    const selectedLetter = rawState.selectedLetter as string | null;
    const usedIds = (rawState.usedQuestionIds as string[]) || [];
    const poolByLetter = (rawState.questionPoolByLetter || {}) as Record<string, LettersQuestion[]>;
    const previewQ = rawState.previewQuestion as LettersQuestion | null;
    const allSubs = (rawState.submissions || []) as Array<{
      id: string;
      playerId: string;
      playerName: string;
      team: 'A' | 'B';
      text: string;
      elapsedMs: number;
      submittedAt: number;
    }>;

    const mySubmitted = allSubs.some((s) => s.playerId === player.id);
    const myTeamSubmitted = allSubs.some((s) => s.team === (player.team || 'A'));

    const letterQuestionChoices =
      isHost && selectedLetter
        ? (poolByLetter[selectedLetter] || [])
            .filter((q) => !usedIds.includes(q.id) || (previewQ && q.id === previewQ.id))
            .slice(0, 14)
        : [];

    return {
      gameId,
      roundNumber: rawState.roundNumber,
      currentRound: rawState.currentRound,
      totalRounds: rawState.totalRounds,
      phase: rawState.phase,
      gameMode: rawState.gameMode,
      teamAName: rawState.teamAName,
      teamBName: rawState.teamBName,
      durationSec: rawState.durationSec,
      difficulty: rawState.difficulty,
      categories: rawState.categories,
      soundsEnabled: rawState.soundsEnabled,
      winCondition: rawState.winCondition,
      answerRule: rawState.answerRule,
      cells: rawState.cells,
      selectedCellIndex: rawState.selectedCellIndex,
      selectedLetter,
      questionRevealed: rawState.questionRevealed,
      displayedQuestion: rawState.questionRevealed ? rawState.displayedQuestion : null,
      previewQuestion: isHost ? previewQ : null,
      letterQuestionChoices: isHost ? letterQuestionChoices : [],
      timerStatus: rawState.timerStatus,
      timerEndsAt: rawState.timerEndsAt,
      timerRemainingMs: rawState.timerRemainingMs,
      submissions: isHost
        ? allSubs
        : allSubs.filter((s) => s.playerId === player.id),
      submissionCount: allSubs.length,
      mySubmitted,
      myTeamSubmitted,
      canUndo: isHost && Array.isArray(rawState.historyStack) && rawState.historyStack.length > 0,
      teamAScore: rawState.teamAScore,
      teamBScore: rawState.teamBScore,
      teamACells: rawState.teamACells,
      teamBCells: rawState.teamBCells,
      roundWinsA: rawState.roundWinsA,
      roundWinsB: rawState.roundWinsB,
      winningPathCellIds: rawState.winningPathCellIds,
      winnerTeam: rawState.winnerTeam,
      lastOutcome: rawState.lastOutcome,
      stats: rawState.stats,
    };
  }

  return rawState;
}

export function sanitizeStateForDisplay(rawState: Record<string, unknown>): Record<string, unknown> {
  const gameId = rawState.gameId as string;
  if (gameId === 'zamo-letters') {
    const subs = (rawState.submissions || []) as Array<unknown>;
    return {
      gameId,
      roundNumber: rawState.roundNumber,
      currentRound: rawState.currentRound,
      totalRounds: rawState.totalRounds,
      phase: rawState.phase,
      gameMode: rawState.gameMode,
      teamAName: rawState.teamAName,
      teamBName: rawState.teamBName,
      durationSec: rawState.durationSec,
      soundsEnabled: rawState.soundsEnabled,
      winCondition: rawState.winCondition,
      answerRule: rawState.answerRule,
      cells: rawState.cells,
      selectedCellIndex: rawState.selectedCellIndex,
      selectedLetter: rawState.selectedLetter,
      questionRevealed: rawState.questionRevealed,
      displayedQuestion: rawState.questionRevealed ? rawState.displayedQuestion : null,
      timerStatus: rawState.timerStatus,
      timerEndsAt: rawState.timerEndsAt,
      timerRemainingMs: rawState.timerRemainingMs,
      submissionCount: subs.length,
      teamAScore: rawState.teamAScore,
      teamBScore: rawState.teamBScore,
      teamACells: rawState.teamACells,
      teamBCells: rawState.teamBCells,
      roundWinsA: rawState.roundWinsA,
      roundWinsB: rawState.roundWinsB,
      winningPathCellIds: rawState.winningPathCellIds,
      winnerTeam: rawState.winnerTeam,
      lastOutcome: rawState.lastOutcome,
      stats: rawState.stats,
    };
  }
  return {
    gameId,
    phase: rawState.phase,
    roundNumber: rawState.roundNumber,
  };
}

export interface ActionResult {
  updatedState: Record<string, unknown>;
  roundEnded: boolean;
  scoreDeltas: Record<string, number>;
}

export function applyGameAction(
  state: Record<string, unknown>,
  player: PlayerRow,
  allPlayers: PlayerRow[],
  action: { type: string; payload?: Record<string, unknown> }
): ActionResult {
  const gameId = state.gameId as string;
  const scoreDeltas: Record<string, number> = {};
  let roundEnded = false;

  if (gameId === 'zamo-words') {
    const cards = state.cards as Array<{
      index: number;
      wordAr: string;
      wordEn: string;
      role: string;
      revealed: boolean;
      revealedBy: string | null;
    }>;
    const history = (state.history as Array<{ actor: string; text: string; outcome: string }>) || [];

    if (action.type === 'give_clue' && state.phase === 'clue') {
      const isExpectedSpy =
        (state.currentTeam === 'A' && player.id === state.spymasterA) ||
        (state.currentTeam === 'B' && player.id === state.spymasterB);
      if (!isExpectedSpy) return { updatedState: state, roundEnded: false, scoreDeltas };

      const word = String(action.payload?.word || '').trim().slice(0, 32);
      const count = Math.max(1, Math.min(9, Number(action.payload?.count || 1)));
      if (!word) return { updatedState: state, roundEnded: false, scoreDeltas };

      state.currentClue = { word, count, remaining: count + 1 };
      state.phase = 'guess';
      history.unshift({ actor: player.display_name, text: `${word} (${count})`, outcome: `team_${state.currentTeam}` });
      state.history = history.slice(0, 20);
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'guess_card' && state.phase === 'guess') {
      const isSpy = player.id === state.spymasterA || player.id === state.spymasterB;
      if (isSpy && allPlayers.length > 2) {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      if (player.team && player.team !== state.currentTeam) {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      const idx = Number(action.payload?.index);
      const card = cards[idx];
      if (!card || card.revealed) return { updatedState: state, roundEnded: false, scoreDeltas };

      card.revealed = true;
      card.revealedBy = player.display_name;

      if (card.role === 'A') state.remainingA = (state.remainingA as number) - 1;
      if (card.role === 'B') state.remainingB = (state.remainingB as number) - 1;

      if (card.role === 'hazard') {
        const winner = state.currentTeam === 'A' ? 'B' : 'A';
        state.winnerTeam = winner;
        state.phase = 'ended';
        roundEnded = true;
        for (const p of allPlayers) {
          if (p.team === winner) scoreDeltas[p.id] = 150;
        }
        history.unshift({ actor: player.display_name, text: card.wordAr, outcome: 'hazard' });
      } else if (card.role === state.currentTeam) {
        scoreDeltas[player.id] = 50;
        const clue = state.currentClue as { word: string; count: number; remaining: number } | null;
        if (clue) {
          clue.remaining -= 1;
          if (clue.remaining <= 0) {
            state.currentTeam = state.currentTeam === 'A' ? 'B' : 'A';
            state.phase = 'clue';
            state.currentClue = null;
          }
        }
        history.unshift({ actor: player.display_name, text: card.wordAr, outcome: 'correct' });
        if ((state.remainingA as number) === 0 || (state.remainingB as number) === 0) {
          const winner = (state.remainingA as number) === 0 ? 'A' : 'B';
          state.winnerTeam = winner;
          state.phase = 'ended';
          roundEnded = true;
          for (const p of allPlayers) {
            if (p.team === winner) scoreDeltas[p.id] = (scoreDeltas[p.id] || 0) + 120;
          }
        }
      } else {
        state.currentTeam = state.currentTeam === 'A' ? 'B' : 'A';
        state.phase = 'clue';
        state.currentClue = null;
        history.unshift({ actor: player.display_name, text: card.wordAr, outcome: 'miss' });
      }
      state.history = history.slice(0, 20);
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'end_turn' && state.phase === 'guess') {
      if (player.team && player.team !== state.currentTeam && player.role !== 'host') {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      state.currentTeam = state.currentTeam === 'A' ? 'B' : 'A';
      state.phase = 'clue';
      state.currentClue = null;
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }
  }

  if (gameId === 'odd-one-out') {
    const clues = state.clues as Record<string, string>;
    const votes = state.votes as Record<string, string>;

    if (action.type === 'submit_clue' && state.phase === 'clues') {
      const text = String(action.payload?.text || '').trim().slice(0, 120);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };
      clues[player.id] = text;
      if (Object.keys(clues).length >= allPlayers.length) {
        state.phase = 'voting';
      }
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'advance_phase' && player.role === 'host') {
      if (state.phase === 'clues') state.phase = 'voting';
      else if (state.phase === 'voting') {
        resolveOddOneOutResult(state, allPlayers, scoreDeltas);
        roundEnded = true;
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'cast_vote' && state.phase === 'voting') {
      const targetId = String(action.payload?.targetId || '');
      if (!targetId || targetId === player.id) return { updatedState: state, roundEnded: false, scoreDeltas };
      votes[player.id] = targetId;

      if (Object.keys(votes).length >= allPlayers.length) {
        resolveOddOneOutResult(state, allPlayers, scoreDeltas);
        roundEnded = true;
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'draw-and-guess') {
    const strokes = state.strokes as Array<{ points: Array<{ x: number; y: number }>; color: string; size: number }>;
    const guesses = state.guesses as Array<{ playerId: string; name: string; text: string; correct: boolean }>;
    const guessedIds = state.guessedPlayerIds as string[];

    if (action.type === 'draw_stroke' && player.id === state.drawerId && state.phase === 'drawing') {
      const stroke = action.payload?.stroke as { points: Array<{ x: number; y: number }>; color: string; size: number } | undefined;
      if (stroke && Array.isArray(stroke.points) && stroke.points.length > 0) {
        strokes.push({
          points: stroke.points.slice(0, 120),
          color: String(stroke.color || '#38bdf8').slice(0, 20),
          size: Math.max(2, Math.min(24, Number(stroke.size || 5))),
        });
        if (strokes.length > 350) strokes.shift();
      }
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'undo_stroke' && player.id === state.drawerId && state.phase === 'drawing') {
      strokes.pop();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'clear_canvas' && player.id === state.drawerId && state.phase === 'drawing') {
      state.strokes = [];
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'submit_guess' && player.id !== state.drawerId && state.phase === 'drawing') {
      if (guessedIds.includes(player.id)) return { updatedState: state, roundEnded: false, scoreDeltas };
      const text = String(action.payload?.text || '').trim().slice(0, 60);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };

      const normGuess = text.toLowerCase().replace(/\s+/g, ' ');
      const normAr = String(state.wordAr || '').trim().toLowerCase();
      const normEn = String(state.wordEn || '').trim().toLowerCase();
      const isCorrect = normGuess === normAr || normGuess === normEn;

      if (isCorrect) {
        guessedIds.push(player.id);
        guesses.unshift({ playerId: player.id, name: player.display_name, text: '✓ إجابة صحيحة!', correct: true });
        const bonus = Math.max(40, 140 - guessedIds.length * 20);
        scoreDeltas[player.id] = bonus;
        scoreDeltas[state.drawerId as string] = 50;
        if (guessedIds.length >= Math.max(1, allPlayers.length - 1)) {
          state.phase = 'reveal';
          roundEnded = true;
        }
      } else {
        guesses.unshift({ playerId: player.id, name: player.display_name, text, correct: false });
      }
      state.guesses = guesses.slice(0, 30);
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (
      state.phase === 'drawing' &&
      ((action.type === 'end_round' && player.role === 'host') ||
        (action.type === 'time_expired' && Date.now() >= Number(state.endsAt || 0) - 1000))
    ) {
      state.phase = 'reveal';
      roundEnded = true;
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'quick-answer') {
    const questions = state.questions as Array<{ correct: number }>;
    const idx = state.questionIndex as number;
    const answers = state.answers as Record<string, { choice: number; elapsedMs: number }>;

    if (action.type === 'submit_answer' && state.phase === 'question') {
      if (answers[player.id]) return { updatedState: state, roundEnded: false, scoreDeltas };
      const choice = Number(action.payload?.choice);
      if (choice < 0 || choice > 3) return { updatedState: state, roundEnded: false, scoreDeltas };
      const elapsedMs = Math.max(0, Date.now() - Number(state.questionStartedAt || Date.now()));
      answers[player.id] = { choice, elapsedMs };

      if (choice === questions[idx]?.correct) {
        const speedBonus = Math.max(0, Math.round((20000 - Math.min(20000, elapsedMs)) / 200));
        scoreDeltas[player.id] = 100 + speedBonus;
      }

      if (Object.keys(answers).length >= allPlayers.length) {
        state.phase = 'reveal';
      }
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'time_expired' && state.phase === 'question' && Date.now() >= Number(state.endsAt || 0) - 1000) {
      state.phase = 'reveal';
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'next_question' && player.role === 'host') {
      if (state.phase === 'question') {
        state.phase = 'reveal';
      } else if (idx + 1 < questions.length) {
        state.questionIndex = idx + 1;
        state.answers = {};
        state.phase = 'question';
        state.questionStartedAt = Date.now();
        state.endsAt = Date.now() + 20000;
      } else {
        state.phase = 'finished';
        roundEnded = true;
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'dont-say-it') {
    const guesses = state.guesses as Array<{ playerId: string; name: string; text: string; correct: boolean }>;
    const deck = (state.deck as typeof TABOO_CARDS | undefined) || TABOO_CARDS;
    const card = state.card as { targetAr: string; targetEn: string; forbiddenAr: string[]; forbiddenEn: string[] };

    if (action.type === 'submit_guess' && player.id !== state.explainerId && state.phase === 'active') {
      const text = String(action.payload?.text || '').trim().slice(0, 60);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };
      const norm = text.toLowerCase();
      const matched = norm === card.targetAr.toLowerCase() || norm === card.targetEn.toLowerCase();

      if (matched) {
        guesses.unshift({ playerId: player.id, name: player.display_name, text: `✓ ${card.targetAr}`, correct: true });
        if (state.explainerTeam === 'B') state.teamBScore = (state.teamBScore as number) + 1;
        else state.teamAScore = (state.teamAScore as number) + 1;
        scoreDeltas[player.id] = 80;
        scoreDeltas[state.explainerId as string] = 60;
        const nextIdx = ((state.cardIndex as number) + 1) % deck.length;
        state.cardIndex = nextIdx;
        state.card = deck[nextIdx];
      } else {
        guesses.unshift({ playerId: player.id, name: player.display_name, text, correct: false });
      }
      state.guesses = guesses.slice(0, 25);
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'skip_card' && player.id === state.explainerId && state.phase === 'active') {
      const nextIdx = ((state.cardIndex as number) + 1) % deck.length;
      state.cardIndex = nextIdx;
      state.card = deck[nextIdx];
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'buzz_violation' && player.id !== state.explainerId && state.phase === 'active') {
      state.violations = (state.violations as number) + 1;
      const nextIdx = ((state.cardIndex as number) + 1) % deck.length;
      state.cardIndex = nextIdx;
      state.card = deck[nextIdx];
      scoreDeltas[player.id] = 30;
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (
      state.phase === 'active' &&
      ((action.type === 'end_round' && player.role === 'host') ||
        (action.type === 'time_expired' && Date.now() >= Number(state.endsAt || 0) - 1000))
    ) {
      state.phase = 'ended';
      roundEnded = true;
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'whos-the-liar') {
    const clues = state.clues as Record<string, string>;
    const votes = state.votes as Record<string, string>;

    if (action.type === 'submit_clue' && state.phase === 'clues') {
      const text = String(action.payload?.text || '').trim().slice(0, 120);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };
      clues[player.id] = text;
      if (Object.keys(clues).length >= allPlayers.length) {
        state.phase = 'voting';
      }
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'cast_vote' && state.phase === 'voting') {
      const targetId = String(action.payload?.targetId || '');
      if (!targetId || targetId === player.id) return { updatedState: state, roundEnded: false, scoreDeltas };
      votes[player.id] = targetId;

      if (Object.keys(votes).length >= allPlayers.length) {
        const tally: Record<string, number> = {};
        for (const v of Object.values(votes)) tally[v] = (tally[v] || 0) + 1;
        let topId = '';
        let topVotes = 0;
        for (const [pid, cnt] of Object.entries(tally)) {
          if (cnt > topVotes) {
            topVotes = cnt;
            topId = pid;
          }
        }
        const liarId = state.liarPlayerId as string;
        state.liarCaught = topVotes > 0 && topId === liarId;
        if (state.liarCaught) {
          state.phase = 'liar_guess';
        } else {
          scoreDeltas[liarId] = 160;
          state.phase = 'reveal';
          roundEnded = true;
        }
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'liar_guess_word' && state.phase === 'liar_guess' && player.id === state.liarPlayerId) {
      const guess = String(action.payload?.word || '').trim();
      state.liarGuess = guess;
      const correct =
        guess.toLowerCase() === String(state.secretWordAr).toLowerCase() ||
        guess.toLowerCase() === String(state.secretWordEn).toLowerCase();
      if (correct) {
        scoreDeltas[player.id] = 140;
      } else {
        for (const p of allPlayers) {
          if (p.id !== state.liarPlayerId) scoreDeltas[p.id] = 100;
        }
      }
      state.phase = 'reveal';
      roundEnded = true;
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'advance_phase' && player.role === 'host') {
      if (state.phase === 'clues') {
        state.phase = 'voting';
      } else if (state.phase === 'voting') {
        const tally: Record<string, number> = {};
        for (const v of Object.values(votes)) tally[v] = (tally[v] || 0) + 1;
        let topId = '';
        let topVotes = 0;
        for (const [pid, cnt] of Object.entries(tally)) {
          if (cnt > topVotes) {
            topVotes = cnt;
            topId = pid;
          }
        }
        const liarId = state.liarPlayerId as string;
        state.liarCaught = topVotes > 0 && topId === liarId;
        if (state.liarCaught) {
          state.phase = 'liar_guess';
        } else {
          scoreDeltas[liarId] = 160;
          state.phase = 'reveal';
          roundEnded = true;
        }
      } else if (state.phase === 'liar_guess') {
        for (const p of allPlayers) {
          if (p.id !== state.liarPlayerId) scoreDeltas[p.id] = 100;
        }
        state.phase = 'reveal';
        roundEnded = true;
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'top-10') {
    const questions = state.questions as Top10Question[];
    const qIdx = Number(state.questionIndex || 0);
    const currentQ = questions[qIdx] || questions[0];
    const durationSec = Number(state.durationSec || 45);
    const mode = state.mode as 'solo' | 'team';
    const teamAIds = (state.teamAIds || []) as string[];
    const teamBIds = (state.teamBIds || []) as string[];
    const revealedRanks = (state.revealedRanks || []) as number[];
    const revealedBy = (state.revealedBy || {}) as Record<
      number,
      { playerId: string; name: string; team: 'A' | 'B' | null }
    >;
    const playerTeam: 'A' | 'B' | null = teamAIds.includes(player.id)
      ? 'A'
      : teamBIds.includes(player.id)
        ? 'B'
        : null;

    const awardTeamPot = (winner: 'A' | 'B') => {
      const pot = Number(state.questionPot || 0);
      if (winner === 'A') {
        state.teamAScore = Number(state.teamAScore || 0) + pot;
      } else {
        state.teamBScore = Number(state.teamBScore || 0) + pot;
      }
      const winnerIds = winner === 'A' ? teamAIds : teamBIds;
      const share = Math.max(0, Math.round(pot / Math.max(1, winnerIds.length)));
      for (const pid of winnerIds) {
        scoreDeltas[pid] = (scoreDeltas[pid] || 0) + share;
      }
      state.winnerTeam = winner;
      state.phase = 'question_result';
    };

    const handleFaceoffMiss = (reasonAr: string, reasonEn: string) => {
      const firstTeam = (state.faceoffFirstTeam as 'A' | 'B') || 'A';
      const secondTeam: 'A' | 'B' = firstTeam === 'A' ? 'B' : 'A';

      if (state.faceoffStep === 1) {
        state.faceoffFirstRank = null;
        state.faceoffFirstMissed = true;
        state.faceoffStep = 2;
        state.faceoffTurn = secondTeam;
        state.endsAt = Date.now() + durationSec * 1000;
        state.lastActionAr = `${reasonAr} ينتقل الدور إلى ممثل ${secondTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}.`;
        state.lastActionEn = `${reasonEn} Turn passes to Team ${secondTeam}.`;
        return;
      }

      if (!state.faceoffFirstMissed && state.faceoffFirstRank !== null) {
        state.controllingTeam = firstTeam;
        state.phase = 'play';
        state.strikes = 0;
        state.endsAt = Date.now() + durationSec * 1000;
        state.lastActionAr = `${reasonAr} سيطر ${firstTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} على السؤال!`;
        state.lastActionEn = `${reasonEn} Team ${firstTeam} wins control of the board!`;
        return;
      }

      // Both missed -> restart face-off from firstTeam
      state.faceoffStep = 1;
      state.faceoffTurn = firstTeam;
      state.faceoffFirstRank = null;
      state.faceoffFirstMissed = false;
      state.endsAt = Date.now() + durationSec * 1000;
      state.lastActionAr = `${reasonAr} أخطأ الفريقان! محاولة جديدة في المواجهة.`;
      state.lastActionEn = `${reasonEn} Both missed! Fresh face-off round.`;
    };

    if (action.type === 'submit_guess') {
      const text = String(action.payload?.text || '').trim().slice(0, 80);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };

      const matched = currentQ.answers.find((ans) => isTop10GuessMatch(text, ans));

      if (mode === 'solo' && state.phase === 'solo_play') {
        if (matched && revealedRanks.includes(matched.rank)) {
          state.lastActionAr = `«${matched.ar}» مكشوفة مسبقاً (#${matched.rank})!`;
          state.lastActionEn = `"${matched.en}" is already revealed (#${matched.rank})!`;
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
        if (matched) {
          revealedRanks.push(matched.rank);
          revealedBy[matched.rank] = { playerId: player.id, name: player.display_name, team: null };
          state.questionPot = Number(state.questionPot || 0) + matched.points;
          const soloScores = (state.soloScores || {}) as Record<string, number>;
          soloScores[player.id] = Number(soloScores[player.id] || 0) + matched.points;
          scoreDeltas[player.id] = matched.points;
          state.endsAt = Date.now() + durationSec * 1000;
          state.lastActionAr = `${player.display_name}: «${matched.ar}» (#${matched.rank}) +${matched.points} نقطة!`;
          state.lastActionEn = `${player.display_name}: "${matched.en}" (#${matched.rank}) +${matched.points} pts!`;
          if (revealedRanks.length >= currentQ.answers.length) {
            scoreDeltas[player.id] = (scoreDeltas[player.id] || 0) + 100;
            soloScores[player.id] = Number(soloScores[player.id] || 0) + 100;
            state.phase = 'question_result';
            state.lastActionAr = `كامل التوب 10! مكافأة +100 نقطة إضافية!`;
            state.lastActionEn = `Board Cleared! +100 Bonus points!`;
          }
        } else {
          const soloMaxStrikes = 6;
          const nextStrikes = Number(state.strikes || 0) + 1;
          state.strikes = nextStrikes;
          state.endsAt = Date.now() + durationSec * 1000;
          if (nextStrikes >= soloMaxStrikes) {
            state.phase = 'question_result';
            state.lastActionAr = `استنفدت المحاولات الست! انتهى السؤال.`;
            state.lastActionEn = `All 6 strikes used! Question ended.`;
          } else {
            state.lastActionAr = `✖ إجابة غير موجودة (${nextStrikes}/${soloMaxStrikes} أخطاء).`;
            state.lastActionEn = `✖ Not on the board (${nextStrikes}/${soloMaxStrikes} strikes).`;
          }
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      if (mode === 'team' && state.phase === 'faceoff') {
        const turnTeam = state.faceoffTurn as 'A' | 'B';
        const expectedRep = turnTeam === 'A' ? state.repA : state.repB;
        if (player.id !== expectedRep) {
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
        const firstTeam = (state.faceoffFirstTeam as 'A' | 'B') || 'A';
        const secondTeam: 'A' | 'B' = firstTeam === 'A' ? 'B' : 'A';

        if (!matched || revealedRanks.includes(matched.rank)) {
          handleFaceoffMiss(
            `${player.display_name}: «${text}» غير موجودة!`,
            `${player.display_name}: "${text}" missed!`
          );
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }

        revealedRanks.push(matched.rank);
        revealedBy[matched.rank] = { playerId: player.id, name: player.display_name, team: turnTeam };
        state.questionPot = Number(state.questionPot || 0) + matched.points;
        state.endsAt = Date.now() + durationSec * 1000;

        if (state.faceoffStep === 1) {
          if (matched.rank === 1) {
            state.controllingTeam = firstTeam;
            state.phase = 'play';
            state.strikes = 0;
            state.lastActionAr = `${player.display_name} جاب رقم #1 «${matched.ar}»! سيطر ${firstTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} فوراً!`;
            state.lastActionEn = `${player.display_name} hit #1 "${matched.en}"! Team ${firstTeam} wins control!`;
          } else {
            state.faceoffFirstRank = matched.rank;
            state.faceoffFirstMissed = false;
            state.faceoffStep = 2;
            state.faceoffTurn = secondTeam;
            state.lastActionAr = `${player.display_name} جاب رقم #${matched.rank} «${matched.ar}». الآن دور ممثل ${secondTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} ليتفوّق!`;
            state.lastActionEn = `${player.display_name} got #${matched.rank} "${matched.en}". Team ${secondTeam}'s rep can beat it!`;
          }
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }

        // Step 2
        const firstRank = state.faceoffFirstRank as number | null;
        const secondWins = state.faceoffFirstMissed || (firstRank !== null && matched.rank < firstRank);
        const winner = secondWins ? secondTeam : firstTeam;
        state.controllingTeam = winner;
        state.phase = 'play';
        state.strikes = 0;
        state.lastActionAr = `${player.display_name} جاب رقم #${matched.rank} «${matched.ar}» — السيطرة لـ ${winner === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}!`;
        state.lastActionEn = `${player.display_name} hit #${matched.rank} "${matched.en}" — Team ${winner} takes control!`;
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      if (mode === 'team' && state.phase === 'play') {
        const ctrl = state.controllingTeam as 'A' | 'B';
        if (playerTeam !== ctrl) {
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
        if (matched && revealedRanks.includes(matched.rank)) {
          state.lastActionAr = `«${matched.ar}» مكشوفة مسبقاً! جرّب إجابة أخرى.`;
          state.lastActionEn = `"${matched.en}" is already revealed! Try another.`;
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
        if (matched) {
          revealedRanks.push(matched.rank);
          revealedBy[matched.rank] = { playerId: player.id, name: player.display_name, team: ctrl };
          state.questionPot = Number(state.questionPot || 0) + matched.points;
          state.endsAt = Date.now() + durationSec * 1000;
          state.lastActionAr = `${player.display_name}: «${matched.ar}» (#${matched.rank}) +${matched.points} نقطة للصندوق!`;
          state.lastActionEn = `${player.display_name}: "${matched.en}" (#${matched.rank}) +${matched.points} pts to pot!`;
          if (revealedRanks.length >= currentQ.answers.length) {
            awardTeamPot(ctrl);
            state.lastActionAr = `كامل التوب 10! فاز ${ctrl === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} بجميع النقاط (${String(state.questionPot)})!`;
            state.lastActionEn = `Full Board Cleared! Team ${ctrl} wins all ${String(state.questionPot)} pts!`;
          }
        } else {
          const nextStrikes = Number(state.strikes || 0) + 1;
          state.strikes = nextStrikes;
          state.endsAt = Date.now() + durationSec * 1000;
          if (nextStrikes >= 3) {
            const other: 'A' | 'B' = ctrl === 'A' ? 'B' : 'A';
            state.stealTeam = other;
            state.phase = 'steal';
            state.lastActionAr = `✖ ✖ ✖ ثلاث أخطاء! فرصة السرقة تنتقل إلى ${other === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}!`;
            state.lastActionEn = `✖ ✖ ✖ 3 Strikes! Team ${other} gets a chance to STEAL!`;
          } else {
            state.lastActionAr = `✖ إجابة خاطئة من ${player.display_name} (${nextStrikes}/3 أخطاء).`;
            state.lastActionEn = `✖ Wrong guess by ${player.display_name} (${nextStrikes}/3 strikes).`;
          }
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      if (mode === 'team' && state.phase === 'steal') {
        const sTeam = state.stealTeam as 'A' | 'B';
        const ctrl = state.controllingTeam as 'A' | 'B';
        if (playerTeam !== sTeam) {
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
        if (matched && !revealedRanks.includes(matched.rank)) {
          revealedRanks.push(matched.rank);
          revealedBy[matched.rank] = { playerId: player.id, name: player.display_name, team: sTeam };
          state.questionPot = Number(state.questionPot || 0) + matched.points;
          awardTeamPot(sTeam);
          state.lastActionAr = `سرقة ناجحة! «${matched.ar}» (#${matched.rank}) — فاز ${sTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} بجميع النقاط (${String(state.questionPot)})!`;
          state.lastActionEn = `STEAL SUCCESS! "${matched.en}" (#${matched.rank}) — Team ${sTeam} wins all ${String(state.questionPot)} pts!`;
        } else {
          awardTeamPot(ctrl);
          state.lastActionAr = `فشلت السرقة! احتفظ ${ctrl === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} بجميع النقاط (${String(state.questionPot)})!`;
          state.lastActionEn = `STEAL FAILED! Team ${ctrl} keeps all ${String(state.questionPot)} pts!`;
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
    }

    if (
      action.type === 'pass_turn' ||
      (action.type === 'time_expired' && Date.now() >= Number(state.endsAt || 0) - 1000)
    ) {
      if (state.phase === 'solo_play' && (player.role === 'host' || action.type === 'time_expired')) {
        state.phase = 'question_result';
        state.lastActionAr = 'انتهى وقت السؤال!';
        state.lastActionEn = 'Time is up for this question!';
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      if (mode === 'team' && state.phase === 'faceoff') {
        const turnTeam = state.faceoffTurn as 'A' | 'B';
        const expectedRep = turnTeam === 'A' ? state.repA : state.repB;
        if (action.type === 'time_expired' || player.role === 'host' || player.id === expectedRep) {
          handleFaceoffMiss('انتهى الوقت / تمرير الدور!', 'Time up / passed!');
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      if (mode === 'team' && state.phase === 'play') {
        const ctrl = state.controllingTeam as 'A' | 'B';
        if (action.type === 'time_expired' || player.role === 'host' || playerTeam === ctrl) {
          const nextStrikes = Number(state.strikes || 0) + 1;
          state.strikes = nextStrikes;
          state.endsAt = Date.now() + durationSec * 1000;
          if (nextStrikes >= 3) {
            const other: 'A' | 'B' = ctrl === 'A' ? 'B' : 'A';
            state.stealTeam = other;
            state.phase = 'steal';
            state.lastActionAr = `✖ ✖ ✖ ثلاث أخطاء! فرصة السرقة تنتقل إلى ${other === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}!`;
            state.lastActionEn = `✖ ✖ ✖ 3 Strikes! Team ${other} gets a chance to STEAL!`;
          } else {
            state.lastActionAr = `✖ انتهى الوقت (${nextStrikes}/3 أخطاء).`;
            state.lastActionEn = `✖ Time expired (${nextStrikes}/3 strikes).`;
          }
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      if (mode === 'team' && state.phase === 'steal') {
        const sTeam = state.stealTeam as 'A' | 'B';
        const ctrl = state.controllingTeam as 'A' | 'B';
        if (action.type === 'time_expired' || player.role === 'host' || playerTeam === sTeam) {
          awardTeamPot(ctrl);
          state.lastActionAr = `انتهى وقت السرقة! احتفظ ${ctrl === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} بالنقاط.`;
          state.lastActionEn = `Steal time expired! Team ${ctrl} keeps the points.`;
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
    }

    if (action.type === 'next_question' && (player.role === 'host' || mode === 'solo')) {
      if (state.phase !== 'question_result' && state.phase !== 'finished') {
        if (mode === 'team' && state.controllingTeam) {
          awardTeamPot(state.controllingTeam as 'A' | 'B');
        } else {
          state.phase = 'question_result';
        }
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      if (qIdx + 1 < questions.length) {
        const nextIdx = qIdx + 1;
        const nextStart: 'A' | 'B' = nextIdx % 2 === 0 ? 'A' : 'B';
        state.questionIndex = nextIdx;
        state.revealedRanks = [];
        state.revealedBy = {};
        state.questionPot = 0;
        state.strikes = 0;
        state.winnerTeam = null;
        state.controllingTeam = null;
        state.stealTeam = null;
        state.repA = teamAIds[nextIdx % Math.max(1, teamAIds.length)] || '';
        state.repB = teamBIds[nextIdx % Math.max(1, teamBIds.length)] || '';
        state.startingTeam = nextStart;
        state.faceoffTurn = nextStart;
        state.faceoffStep = 1;
        state.faceoffFirstTeam = nextStart;
        state.faceoffFirstRank = null;
        state.faceoffFirstMissed = false;
        state.phase = mode === 'solo' ? 'solo_play' : 'faceoff';
        state.endsAt = Date.now() + durationSec * 1000;
        state.lastActionAr =
          mode === 'solo'
            ? `السؤال ${nextIdx + 1}: خمّن إجابات التوب 10!`
            : `السؤال ${nextIdx + 1}: يبدأ ${nextStart === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} المواجهة أولاً!`;
        state.lastActionEn =
          mode === 'solo'
            ? `Question ${nextIdx + 1}: Guess the Top 10 answers!`
            : `Question ${nextIdx + 1}: Team ${nextStart} starts the Face-Off!`;
      } else {
        state.phase = 'finished';
        roundEnded = true;
      }
      return { updatedState: state, roundEnded, scoreDeltas };
    }
  }

  if (gameId === 'zamo-letters') {
    const actionId = typeof action.payload?.actionId === 'string' ? action.payload.actionId.trim() : '';
    const processed = (state.processedActionIds as string[]) || [];
    if (actionId && processed.includes(actionId)) {
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }
    const markActionProcessed = () => {
      if (!actionId) return;
      processed.push(actionId);
      if (processed.length > 200) processed.shift();
      state.processedActionIds = processed;
    };

    const cells = state.cells as LettersHexCell[];
    const poolByLetter = (state.questionPoolByLetter || {}) as Record<string, LettersQuestion[]>;
    const usedIds = (state.usedQuestionIds as string[]) || [];
    const durationSec = Number(state.durationSec || 30);
    const historyStack = (state.historyStack as Array<Record<string, unknown>>) || [];

    const recalcCellCounts = () => {
      state.teamACells = cells.filter((c) => c.owner === 'A').length;
      state.teamBCells = cells.filter((c) => c.owner === 'B').length;
    };

    if (action.type === 'submit_player_answer') {
      if (state.gameMode !== 'player_mode' || player.role === 'host' || state.phase !== 'board') {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      if (!state.questionRevealed || state.timerStatus !== 'running') {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
      const endsAt = Number(state.timerEndsAt || 0);
      if (endsAt > 0 && Date.now() > endsAt + 500) {
        state.timerStatus = 'ended';
        state.timerRemainingMs = 0;
        state.timerEndsAt = null;
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      const text = String(action.payload?.text || '').trim().slice(0, 140);
      if (!text) return { updatedState: state, roundEnded: false, scoreDeltas };

      const subs = (state.submissions as Array<{
        id: string;
        playerId: string;
        playerName: string;
        team: 'A' | 'B';
        text: string;
        elapsedMs: number;
        submittedAt: number;
      }>) || [];

      const pTeam: 'A' | 'B' = player.team === 'B' ? 'B' : 'A';
      if (state.answerRule === 'per_team') {
        if (subs.some((s) => s.team === pTeam)) {
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
      } else {
        if (subs.some((s) => s.playerId === player.id)) {
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
      }

      const nowMs = Date.now();
      const startedAt = Number(state.questionStartedAt || nowMs);
      subs.push({
        id: generateId('ans'),
        playerId: player.id,
        playerName: player.display_name,
        team: pTeam,
        text,
        elapsedMs: Math.max(0, nowMs - startedAt),
        submittedAt: nowMs,
      });
      state.submissions = subs;
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (player.role !== 'host') {
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'select_cell' && state.phase === 'board') {
      const idx = Number(action.payload?.cellIndex);
      const cell = cells[idx];
      if (!cell) return { updatedState: state, roundEnded: false, scoreDeltas };

      const q = pickUnusedQuestionForLetter(poolByLetter, cell.letter, usedIds);
      state.selectedCellIndex = cell.index;
      state.selectedLetter = cell.letter;
      state.previewQuestion = q;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.questionStartedAt = null;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.timerRemainingMs = durationSec * 1000;
      state.submissions = [];
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'switch_question' && state.phase === 'board') {
      const letter = state.selectedLetter as string | null;
      if (!letter) return { updatedState: state, roundEnded: false, scoreDeltas };
      const curPreview = state.previewQuestion as LettersQuestion | null;
      const nextQ = pickUnusedQuestionForLetter(poolByLetter, letter, usedIds, curPreview?.id);
      if (nextQ) {
        state.previewQuestion = nextQ;
        state.displayedQuestion = null;
        state.questionRevealed = false;
        state.questionStartedAt = null;
        state.timerStatus = 'idle';
        state.timerEndsAt = null;
        state.timerRemainingMs = durationSec * 1000;
        state.submissions = [];
      }
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'pick_question' && state.phase === 'board') {
      const letter = state.selectedLetter as string | null;
      const qId = String(action.payload?.questionId || '');
      if (!letter || !qId) return { updatedState: state, roundEnded: false, scoreDeltas };
      const found = (poolByLetter[letter] || []).find((q) => q.id === qId);
      if (found) {
        state.previewQuestion = found;
        state.displayedQuestion = null;
        state.questionRevealed = false;
        state.questionStartedAt = null;
        state.timerStatus = 'idle';
        state.timerEndsAt = null;
        state.timerRemainingMs = durationSec * 1000;
        state.submissions = [];
      }
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'reveal_question' && state.phase === 'board') {
      const pq = state.previewQuestion as LettersQuestion | null;
      if (!pq) return { updatedState: state, roundEnded: false, scoreDeltas };

      if (!usedIds.includes(pq.id)) {
        usedIds.push(pq.id);
        state.usedQuestionIds = usedIds;
      }
      const nowMs = Date.now();
      state.questionRevealed = true;
      state.displayedQuestion = {
        id: pq.id,
        letter: pq.letter,
        category: pq.category,
        difficulty: pq.difficulty,
        questionAr: pq.questionAr,
      };
      state.questionStartedAt = nowMs;
      state.timerStatus = 'running';
      state.timerRemainingMs = durationSec * 1000;
      state.timerEndsAt = nowMs + durationSec * 1000;
      state.submissions = [];
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'start_timer' && state.phase === 'board') {
      const nowMs = Date.now();
      state.timerStatus = 'running';
      state.timerRemainingMs = durationSec * 1000;
      state.timerEndsAt = nowMs + durationSec * 1000;
      if (!state.questionStartedAt) state.questionStartedAt = nowMs;
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'pause_timer' && state.phase === 'board') {
      if (state.timerStatus === 'running') {
        const rem = Math.max(0, Number(state.timerEndsAt || 0) - Date.now());
        state.timerStatus = 'paused';
        state.timerRemainingMs = rem;
        state.timerEndsAt = null;
      }
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'resume_timer' && state.phase === 'board') {
      if (state.timerStatus === 'paused') {
        const rem = Math.max(1000, Number(state.timerRemainingMs || durationSec * 1000));
        state.timerStatus = 'running';
        state.timerEndsAt = Date.now() + rem;
      }
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'end_timer' && state.phase === 'board') {
      state.timerStatus = 'ended';
      state.timerRemainingMs = 0;
      state.timerEndsAt = null;
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'change_duration') {
      const next = Number(action.payload?.durationSec);
      if ([10, 15, 20, 30, 45, 60].includes(next)) {
        state.durationSec = next;
        if (state.timerStatus === 'idle') {
          state.timerRemainingMs = next * 1000;
        } else if (state.timerStatus === 'running') {
          state.timerRemainingMs = next * 1000;
          state.timerEndsAt = Date.now() + next * 1000;
        } else if (state.timerStatus === 'paused') {
          state.timerRemainingMs = Math.min(Number(state.timerRemainingMs || next * 1000), next * 1000);
        }
      }
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'repeat_question' && state.phase === 'board') {
      if (!state.previewQuestion) return { updatedState: state, roundEnded: false, scoreDeltas };
      const pq = state.previewQuestion as LettersQuestion;
      const nowMs = Date.now();
      state.questionRevealed = true;
      state.displayedQuestion = {
        id: pq.id,
        letter: pq.letter,
        category: pq.category,
        difficulty: pq.difficulty,
        questionAr: pq.questionAr,
      };
      state.questionStartedAt = nowMs;
      state.timerStatus = 'running';
      state.timerRemainingMs = durationSec * 1000;
      state.timerEndsAt = nowMs + durationSec * 1000;
      state.submissions = [];
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'clear_selection' && state.phase === 'board') {
      state.selectedCellIndex = null;
      state.selectedLetter = null;
      state.previewQuestion = null;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.questionStartedAt = null;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.timerRemainingMs = durationSec * 1000;
      state.submissions = [];
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'award_team' && state.phase === 'board') {
      const idx = state.selectedCellIndex as number | null;
      if (idx === null || !cells[idx]) {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      // Push snapshot for undo_last before mutating
      const snapshot: Record<string, unknown> & { appliedScoreDeltas?: Record<string, number> } = {
        cells: cells.map((c) => ({ ...c })),
        teamAScore: state.teamAScore,
        teamBScore: state.teamBScore,
        teamACells: state.teamACells,
        teamBCells: state.teamBCells,
        roundWinsA: state.roundWinsA,
        roundWinsB: state.roundWinsB,
        selectedCellIndex: state.selectedCellIndex,
        selectedLetter: state.selectedLetter,
        previewQuestion: state.previewQuestion,
        displayedQuestion: state.displayedQuestion,
        questionRevealed: state.questionRevealed,
        timerStatus: state.timerStatus,
        timerEndsAt: state.timerEndsAt,
        timerRemainingMs: state.timerRemainingMs,
        submissions: [...((state.submissions as Array<Record<string, unknown>>) || [])],
        stats: { ...(state.stats as Record<string, number>) },
        lastOutcome: state.lastOutcome,
        winningPathCellIds: [...((state.winningPathCellIds as number[]) || [])],
        winnerTeam: state.winnerTeam,
        phase: state.phase,
      };
      historyStack.push(snapshot);
      if (historyStack.length > 30) historyStack.shift();
      state.historyStack = historyStack;

      const winnerChoice = action.payload?.team === 'A' ? 'A' : action.payload?.team === 'B' ? 'B' : 'none';
      const pq = state.previewQuestion as LettersQuestion | null;
      if (pq && !usedIds.includes(pq.id)) {
        usedIds.push(pq.id);
        state.usedQuestionIds = usedIds;
      }

      const cell = cells[idx];
      const stats = (state.stats as {
        questionsPlayed: number;
        teamACorrect: number;
        teamBCorrect: number;
        noAnswerCount: number;
      }) || { questionsPlayed: 0, teamACorrect: 0, teamBCorrect: 0, noAnswerCount: 0 };
      stats.questionsPlayed += 1;

      if (winnerChoice === 'A') {
        cell.owner = 'A';
        state.teamAScore = Number(state.teamAScore || 0) + 1;
        stats.teamACorrect += 1;
        for (const p of allPlayers) {
          if (p.team === 'A') scoreDeltas[p.id] = (scoreDeltas[p.id] || 0) + 10;
        }
      } else if (winnerChoice === 'B') {
        cell.owner = 'B';
        state.teamBScore = Number(state.teamBScore || 0) + 1;
        stats.teamBCorrect += 1;
        for (const p of allPlayers) {
          if (p.team === 'B') scoreDeltas[p.id] = (scoreDeltas[p.id] || 0) + 10;
        }
      } else {
        stats.noAnswerCount += 1;
      }
      snapshot.appliedScoreDeltas = { ...scoreDeltas };

      state.stats = stats;
      recalcCellCounts();

      state.lastOutcome = {
        cellIndex: cell.index,
        letter: cell.letter,
        winnerTeam: winnerChoice,
        questionAr: pq?.questionAr || '',
        answerAr: pq?.answerAr || '',
        explanationAr: pq?.explanationAr || '',
        decidedAt: Date.now(),
      };

      // Clear active question and return display to board
      state.selectedCellIndex = null;
      state.selectedLetter = null;
      state.previewQuestion = null;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.questionStartedAt = null;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.timerRemainingMs = durationSec * 1000;
      state.submissions = [];

      // Check round win condition
      const winCond = String(state.winCondition || 'path');
      const pathA = winnerChoice === 'A' ? findHexWinningPath(cells, 'A') : null;
      const pathB = winnerChoice === 'B' ? findHexWinningPath(cells, 'B') : null;
      let roundWinner: 'A' | 'B' | 'tie' | null = null;

      if ((winCond === 'path' || winCond === 'both') && pathA) {
        roundWinner = 'A';
        state.winningPathCellIds = pathA;
        if (winCond === 'both') {
          state.teamAScore = Number(state.teamAScore || 0) + 3;
        }
      } else if ((winCond === 'path' || winCond === 'both') && pathB) {
        roundWinner = 'B';
        state.winningPathCellIds = pathB;
        if (winCond === 'both') {
          state.teamBScore = Number(state.teamBScore || 0) + 3;
        }
      } else if (cells.every((c) => c.owner !== null)) {
        const scoreA = Number(state.teamAScore || 0);
        const scoreB = Number(state.teamBScore || 0);
        roundWinner = scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'tie';
      }

      if (roundWinner) {
        if (roundWinner === 'A') state.roundWinsA = Number(state.roundWinsA || 0) + 1;
        if (roundWinner === 'B') state.roundWinsB = Number(state.roundWinsB || 0) + 1;
        state.winnerTeam = roundWinner;

        const curRound = Number(state.currentRound || 1);
        const totRounds = Number(state.totalRounds || 1);
        if (curRound >= totRounds) {
          const rwA = Number(state.roundWinsA || 0);
          const rwB = Number(state.roundWinsB || 0);
          if (totRounds > 1) {
            state.winnerTeam = rwA > rwB ? 'A' : rwB > rwA ? 'B' : roundWinner;
          }
          state.phase = 'finished';
          roundEnded = true;
        } else {
          state.phase = 'round_summary';
        }
      }

      markActionProcessed();
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'undo_last') {
      const snap = historyStack.pop();
      if (!snap) return { updatedState: state, roundEnded: false, scoreDeltas };
      state.historyStack = historyStack;
      const prevDeltas = (snap.appliedScoreDeltas || {}) as Record<string, number>;
      for (const [pid, delta] of Object.entries(prevDeltas)) {
        if (delta) scoreDeltas[pid] = -delta;
      }
      const { appliedScoreDeltas: _ignored, ...rest } = snap;
      Object.assign(state, rest);
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'next_round' && state.phase === 'round_summary') {
      state.currentRound = Number(state.currentRound || 1) + 1;
      state.cells = buildHexCells();
      state.teamACells = 0;
      state.teamBCells = 0;
      state.selectedCellIndex = null;
      state.selectedLetter = null;
      state.previewQuestion = null;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.questionStartedAt = null;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.timerRemainingMs = durationSec * 1000;
      state.submissions = [];
      state.winningPathCellIds = [];
      state.winnerTeam = null;
      state.lastOutcome = null;
      state.historyStack = [];
      state.phase = 'board';
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'restart_round') {
      state.cells = buildHexCells();
      state.teamACells = 0;
      state.teamBCells = 0;
      state.selectedCellIndex = null;
      state.selectedLetter = null;
      state.previewQuestion = null;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.questionStartedAt = null;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.timerRemainingMs = durationSec * 1000;
      state.submissions = [];
      state.winningPathCellIds = [];
      state.winnerTeam = null;
      state.lastOutcome = null;
      state.historyStack = [];
      state.phase = 'board';
      markActionProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'finish_game') {
      const scoreA = Number(state.teamAScore || 0);
      const scoreB = Number(state.teamBScore || 0);
      const rwA = Number(state.roundWinsA || 0);
      const rwB = Number(state.roundWinsB || 0);
      state.winnerTeam =
        rwA !== rwB ? (rwA > rwB ? 'A' : 'B') : scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'tie';
      state.selectedCellIndex = null;
      state.selectedLetter = null;
      state.previewQuestion = null;
      state.displayedQuestion = null;
      state.questionRevealed = false;
      state.timerStatus = 'idle';
      state.timerEndsAt = null;
      state.phase = 'finished';
      roundEnded = true;
      markActionProcessed();
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    return { updatedState: state, roundEnded: false, scoreDeltas };
  }

  if (gameId === 'scrambled-word') {
    const isHost = player.role === 'host';
    const mode: 'group' | 'solo' = state.mode === 'solo' ? 'solo' : 'group';
    const words = (state.words || []) as Array<ScrambledWordItem & { scrambledLetters: string[] }>;
    const idx = Math.max(0, Math.min(Math.max(0, words.length - 1), Number(state.currentIndex || 0)));
    const cur = words[idx];
    const durationSec = Number(state.durationSec || 25);

    const processedIds = (state.processedActionIds as string[]) || [];
    const actionId = typeof action.payload?.actionId === 'string' ? action.payload.actionId : '';
    if (actionId && processedIds.includes(actionId)) {
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }
    const markProcessed = () => {
      if (actionId) {
        processedIds.push(actionId);
        if (processedIds.length > 150) processedIds.shift();
        state.processedActionIds = processedIds;
      }
    };

    const advanceToNextWord = () => {
      const nextIdx = idx + 1;
      if (nextIdx >= words.length) {
        state.phase = 'finished';
        state.timerStatus = 'ended';
        state.timerEndsAt = null;
        state.timerRemainingMs = 0;
        state.answerRevealed = true;
        roundEnded = true;
        return;
      }
      const nowMs = Date.now();
      state.currentIndex = nextIdx;
      state.phase = 'playing';
      state.wordStartedAt = nowMs;
      state.timerStatus = 'running';
      state.timerEndsAt = nowMs + durationSec * 1000;
      state.timerRemainingMs = durationSec * 1000;
      state.hintRevealed = false;
      state.firstLetterRevealed = false;
      state.answerRevealed = false;
      state.fastestWinner = null;
      state.lastWrongFeedbackByPlayer = {};
      state.attemptsByPlayer = {};
    };

    const pushHistory = (
      winnerName: string,
      winnerTeam: 'A' | 'B' | null,
      pointsAwarded: number,
      elapsedMs: number | null
    ) => {
      const hist = (state.history as Array<Record<string, unknown>>) || [];
      hist.push({
        wordIndex: idx,
        word: cur.word,
        difficulty: cur.difficulty,
        letterCount: cur.letterCount,
        winnerName,
        winnerTeam,
        pointsAwarded,
        elapsedMs,
      });
      state.history = hist;
    };

    // Player guess submission (works in group mode for everyone, and in solo mode for the player/host)
    if (action.type === 'submit_guess' && state.phase === 'playing' && cur) {
      if (state.timerStatus === 'running') {
        const endsAt = Number(state.timerEndsAt || 0);
        if (endsAt > 0 && Date.now() > endsAt + 500) {
          state.timerStatus = 'ended';
          state.timerEndsAt = null;
          state.timerRemainingMs = 0;
          state.answerRevealed = true;
          if (mode === 'group') {
            pushHistory('انتهى الوقت', null, 0, null);
            state.lastAward = {
              wordIndex: idx,
              word: cur.word,
              winnerType: 'none',
              winnerName: 'انتهى الوقت',
              pointsAwarded: 0,
            };
            state.phase = 'word_result';
          }
          markProcessed();
          return { updatedState: state, roundEnded: false, scoreDeltas };
        }
      } else if (state.timerStatus !== 'paused' || mode === 'group') {
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }

      const rawGuess = String(action.payload?.guess || '').trim();
      if (!rawGuess) return { updatedState: state, roundEnded: false, scoreDeltas };

      const normalizedGuess = normalizeArabicWordGuess(rawGuess);
      const normalizedTarget = normalizeArabicWordGuess(cur.word);
      const nowMs = Date.now();

      if (normalizedGuess === normalizedTarget) {
        const startedAt = Number(state.wordStartedAt || nowMs);
        const elapsedMs = Math.max(0, nowMs - startedAt);
        const remainingRatio = Math.max(0, Math.min(1, 1 - elapsedMs / Math.max(1000, durationSec * 1000)));
        const speedBonus = Math.round(remainingRatio * 15);
        const pointsAwarded = cur.points + (mode === 'group' ? speedBonus : Math.round(speedBonus / 2));

        if (mode === 'group') {
          scoreDeltas[player.id] = (scoreDeltas[player.id] || 0) + pointsAwarded;
          state.fastestWinner = {
            playerId: player.id,
            playerName: player.display_name,
            elapsedMs,
            pointsAwarded,
          };
          state.lastAward = {
            wordIndex: idx,
            word: cur.word,
            winnerType: 'player',
            winnerName: player.display_name,
            pointsAwarded,
            elapsedMs,
          };
          pushHistory(player.display_name, player.team, pointsAwarded, elapsedMs);
          state.answerRevealed = true;
          state.timerStatus = 'ended';
          state.timerRemainingMs = Math.max(0, Number(state.timerEndsAt || nowMs) - nowMs);
          state.timerEndsAt = null;
          state.phase = 'word_result';
        } else {
          // Solo / Host typed correctly: reveal word & let Host award Team A/B (or keep personal points)
          scoreDeltas[player.id] = (scoreDeltas[player.id] || 0) + pointsAwarded;
          state.answerRevealed = true;
          state.timerStatus = 'paused';
          state.timerRemainingMs = Math.max(0, Number(state.timerEndsAt || nowMs) - nowMs);
          state.timerEndsAt = null;
          state.fastestWinner = {
            playerId: player.id,
            playerName: player.display_name,
            elapsedMs,
            pointsAwarded,
          };
        }

        markProcessed();
        return { updatedState: state, roundEnded: false, scoreDeltas };
      } else {
        const wrongs = (state.lastWrongFeedbackByPlayer || {}) as Record<string, { guess: string; at: number }>;
        wrongs[player.id] = { guess: rawGuess.slice(0, 24), at: nowMs };
        state.lastWrongFeedbackByPlayer = wrongs;
        const attempts = (state.attemptsByPlayer || {}) as Record<string, number>;
        attempts[player.id] = (attempts[player.id] || 0) + 1;
        state.attemptsByPlayer = attempts;
        markProcessed();
        return { updatedState: state, roundEnded: false, scoreDeltas };
      }
    }

    if (action.type === 'timer_expired' && state.phase === 'playing' && cur) {
      const endsAt = Number(state.timerEndsAt || 0);
      if (state.timerStatus === 'running' && endsAt > 0 && Date.now() >= endsAt - 300) {
        state.timerStatus = 'ended';
        state.timerEndsAt = null;
        state.timerRemainingMs = 0;
        if (mode === 'group') {
          state.answerRevealed = true;
          pushHistory('لا أحد (انتهى الوقت)', null, 0, null);
          state.lastAward = {
            wordIndex: idx,
            word: cur.word,
            winnerType: 'none',
            winnerName: 'لا أحد (انتهى الوقت)',
            pointsAwarded: 0,
          };
          state.phase = 'word_result';
        }
        markProcessed();
      }
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    // Host-only controls
    if (!isHost) {
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'pause_timer' && state.phase === 'playing' && state.timerStatus === 'running') {
      const endsAt = Number(state.timerEndsAt || Date.now());
      state.timerRemainingMs = Math.max(0, endsAt - Date.now());
      state.timerEndsAt = null;
      state.timerStatus = 'paused';
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'resume_timer' && state.phase === 'playing' && state.timerStatus === 'paused') {
      const rem = Math.max(1000, Number(state.timerRemainingMs || durationSec * 1000));
      state.timerEndsAt = Date.now() + rem;
      state.timerStatus = 'running';
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'reset_timer' && state.phase === 'playing') {
      const nowMs = Date.now();
      state.wordStartedAt = nowMs;
      state.timerRemainingMs = durationSec * 1000;
      state.timerEndsAt = nowMs + durationSec * 1000;
      state.timerStatus = 'running';
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'add_time' && state.phase === 'playing') {
      const addMs = 10000;
      if (state.timerStatus === 'running') {
        state.timerEndsAt = Math.max(Date.now(), Number(state.timerEndsAt || Date.now())) + addMs;
      } else {
        state.timerRemainingMs = Number(state.timerRemainingMs || 0) + addMs;
        if (state.timerStatus === 'ended') {
          state.timerStatus = 'paused';
        }
      }
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'toggle_hint' && state.phase === 'playing') {
      state.hintRevealed = true;
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'toggle_first_letter' && state.phase === 'playing') {
      state.firstLetterRevealed = true;
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'reshuffle_letters' && state.phase === 'playing' && cur) {
      cur.scrambledLetters = scrambleArabicLetters(cur.word);
      words[idx] = cur;
      state.words = words;
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'reveal_answer' && cur) {
      state.answerRevealed = true;
      if (state.timerStatus === 'running') {
        state.timerRemainingMs = Math.max(0, Number(state.timerEndsAt || Date.now()) - Date.now());
        state.timerEndsAt = null;
        state.timerStatus = 'paused';
      }
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'award_team' && cur && (state.phase === 'playing' || state.phase === 'word_result')) {
      const undoStack = (state.undoStack as Array<Record<string, unknown>>) || [];
      undoStack.push({
        currentIndex: idx,
        phase: state.phase,
        teamAScore: state.teamAScore,
        teamBScore: state.teamBScore,
        teamAWins: state.teamAWins,
        teamBWins: state.teamBWins,
        answerRevealed: state.answerRevealed,
        lastAward: state.lastAward,
        historyLen: ((state.history as Array<unknown>) || []).length,
      });
      if (undoStack.length > 20) undoStack.shift();
      state.undoStack = undoStack;

      const target = action.payload?.team === 'A' ? 'A' : action.payload?.team === 'B' ? 'B' : 'none';
      const pts = cur.points;
      if (target === 'A') {
        state.teamAScore = Number(state.teamAScore || 0) + pts;
        state.teamAWins = Number(state.teamAWins || 0) + 1;
        state.lastAward = {
          wordIndex: idx,
          word: cur.word,
          winnerType: 'teamA',
          winnerName: String(state.teamAName || 'الفريق الأول'),
          pointsAwarded: pts,
        };
        pushHistory(String(state.teamAName || 'الفريق الأول'), 'A', pts, null);
      } else if (target === 'B') {
        state.teamBScore = Number(state.teamBScore || 0) + pts;
        state.teamBWins = Number(state.teamBWins || 0) + 1;
        state.lastAward = {
          wordIndex: idx,
          word: cur.word,
          winnerType: 'teamB',
          winnerName: String(state.teamBName || 'الفريق الثاني'),
          pointsAwarded: pts,
        };
        pushHistory(String(state.teamBName || 'الفريق الثاني'), 'B', pts, null);
      } else {
        state.lastAward = {
          wordIndex: idx,
          word: cur.word,
          winnerType: 'none',
          winnerName: 'بدون نقاط',
          pointsAwarded: 0,
        };
        pushHistory('بدون نقاط', null, 0, null);
      }

      state.answerRevealed = true;
      state.timerStatus = 'ended';
      state.timerEndsAt = null;
      state.timerRemainingMs = 0;

      // Advance immediately on host team award if autoAdvance !== false
      if (action.payload?.stayOnResult) {
        state.phase = 'word_result';
      } else {
        advanceToNextWord();
      }
      markProcessed();
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'undo_last') {
      const undoStack = (state.undoStack as Array<Record<string, unknown>>) || [];
      const prev = undoStack.pop();
      if (prev) {
        state.undoStack = undoStack;
        state.currentIndex = prev.currentIndex;
        state.phase = prev.phase;
        state.teamAScore = prev.teamAScore;
        state.teamBScore = prev.teamBScore;
        state.teamAWins = prev.teamAWins;
        state.teamBWins = prev.teamBWins;
        state.answerRevealed = prev.answerRevealed;
        state.lastAward = prev.lastAward;
        const hist = (state.history as Array<unknown>) || [];
        state.history = hist.slice(0, Number(prev.historyLen || 0));
        const nowMs = Date.now();
        state.timerStatus = 'paused';
        state.timerRemainingMs = durationSec * 1000;
        state.timerEndsAt = null;
        state.wordStartedAt = nowMs;
      }
      markProcessed();
      return { updatedState: state, roundEnded: false, scoreDeltas };
    }

    if (action.type === 'next_word') {
      advanceToNextWord();
      markProcessed();
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    if (action.type === 'finish_game') {
      state.phase = 'finished';
      state.answerRevealed = true;
      state.timerStatus = 'ended';
      state.timerEndsAt = null;
      state.timerRemainingMs = 0;
      roundEnded = true;
      markProcessed();
      return { updatedState: state, roundEnded, scoreDeltas };
    }

    return { updatedState: state, roundEnded: false, scoreDeltas };
  }

  return { updatedState: state, roundEnded, scoreDeltas };
}

export function persistRoundResults(
  db: DatabaseSync,
  sessionId: string,
  roomId: string,
  players: PlayerRow[]
): void {
  const now = new Date().toISOString();
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const insertResult = db.prepare(`
    INSERT INTO game_results (id, session_id, room_id, player_id, user_id, display_name, score, rank, result_data_json, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  sorted.forEach((p, idx) => {
    insertResult.run(
      generateId('res'),
      sessionId,
      roomId,
      p.id,
      p.user_id,
      p.display_name,
      p.score,
      idx + 1,
      JSON.stringify({ team: p.team }),
      now
    );
  });
}
