import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Eye,
  EyeOff,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  SkipForward,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Lang, RoomSnapshot, ScrambledWordGameState } from '../../types';
import { lettersFx } from './ZamoLettersAudio';

interface ScrambledWordBoardProps {
  lang: Lang;
  snapshot: RoomSnapshot;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<void>;
}

function useScrambleTimer(
  timerStatus: ScrambledWordGameState['timerStatus'],
  timerEndsAt: number | null,
  timerRemainingMs: number
): { secs: number; ms: number } {
  const [ms, setMs] = useState<number>(timerRemainingMs || 0);

  useEffect(() => {
    const compute = () => {
      if (timerStatus === 'running' && timerEndsAt) {
        return Math.max(0, timerEndsAt - Date.now());
      }
      return Math.max(0, timerRemainingMs || 0);
    };
    setMs(compute());
    if (timerStatus !== 'running') return;
    const id = setInterval(() => {
      setMs(compute());
    }, 100);
    return () => clearInterval(id);
  }, [timerStatus, timerEndsAt, timerRemainingMs]);

  return { secs: Math.ceil(ms / 1000), ms };
}

export function ScrambledWordBoard({ lang, snapshot, onAction }: ScrambledWordBoardProps) {
  const s = snapshot.gameState as unknown as ScrambledWordGameState;
  const me = snapshot.players.find((p) => p.id === snapshot.playerId);
  const isHost = me?.role === 'host';
  const cur = s.currentWord;

  const [guess, setGuess] = useState('');
  const [selectedTileIndices, setSelectedTileIndices] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(s.soundsEnabled !== false);
  const [showHostPeek, setShowHostPeek] = useState(false);
  const [dismissedWrongAt, setDismissedWrongAt] = useState(0);

  const expiredFiredForRef = useRef<string>('');
  const lastPhaseRef = useRef<string>(s.phase);
  const lastWrongAtRef = useRef<number>(0);
  const lastTickSecRef = useRef<number>(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const { secs, ms } = useScrambleTimer(s.timerStatus, s.timerEndsAt, s.timerRemainingMs);
  const totalMs = Math.max(1000, (s.durationSec || 25) * 1000);
  const pct = Math.max(0, Math.min(100, (ms / totalMs) * 100));

  const sendWithId = (type: string, payload: Record<string, unknown> = {}) => {
    const actionId = `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return onAction(type, { ...payload, actionId });
  };

  // Clear local draft when moving to a new word
  useEffect(() => {
    setGuess('');
    setSelectedTileIndices([]);
    setShowHostPeek(false);
    setDismissedWrongAt(0);
    if (s.phase === 'playing') {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [s.currentIndex, s.roundNumber, s.phase]);

  // Clear tile selection when letters are reshuffled
  useEffect(() => {
    setSelectedTileIndices([]);
  }, [cur?.scrambledLetters?.join('|')]);

  // Auto-notify server when timer hits 0
  useEffect(() => {
    const key = `${s.roundNumber}_${s.currentIndex}_${s.timerEndsAt}`;
    if (s.phase !== 'playing' || s.timerStatus !== 'running' || !s.timerEndsAt || secs > 0) return;
    if (expiredFiredForRef.current === key) return;
    expiredFiredForRef.current = key;
    sendWithId('timer_expired').catch(() => {});
  }, [s.phase, s.roundNumber, s.currentIndex, s.timerEndsAt, s.timerStatus, secs]);

  // Sound feedback
  useEffect(() => {
    if (s.phase === 'playing' && s.timerStatus === 'running' && secs > 0 && secs <= 5 && secs !== lastTickSecRef.current) {
      lastTickSecRef.current = secs;
      lettersFx.play('tick', soundOn);
    }
    if (s.phase !== lastPhaseRef.current) {
      if (s.phase === 'word_result') {
        lettersFx.play(s.fastestWinner ? 'winCell' : 'noAnswer', soundOn);
      } else if (s.phase === 'finished') {
        lettersFx.play('victory', soundOn);
      } else if (s.phase === 'playing') {
        lettersFx.play('reveal', soundOn);
      }
      lastPhaseRef.current = s.phase;
    }
  }, [s.phase, s.timerStatus, secs, s.fastestWinner, soundOn]);

  useEffect(() => {
    const wt = s.myLastWrong?.at || 0;
    if (wt > 0 && wt !== lastWrongAtRef.current) {
      lastWrongAtRef.current = wt;
      lettersFx.play('noAnswer', soundOn);
    }
  }, [s.myLastWrong?.at, soundOn]);

  const sortedPlayers = useMemo(
    () => [...snapshot.players].sort((a, b) => b.score - a.score),
    [snapshot.players]
  );

  const difficultyLabel = (diff: 'easy' | 'medium' | 'hard', len: number) => {
    if (lang === 'ar') {
      const name = diff === 'easy' ? 'سهل' : diff === 'medium' ? 'متوسط' : 'صعب';
      return `${name} · ${len} حروف`;
    }
    const name = diff === 'easy' ? 'Easy' : diff === 'medium' ? 'Medium' : 'Hard';
    return `${name} · ${len} letters`;
  };

  const difficultyTextClass = (diff: 'easy' | 'medium' | 'hard') =>
    diff === 'easy'
      ? 'text-emerald-600 dark:text-emerald-400'
      : diff === 'medium'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';

  const handleTileTap = (tileIdx: number) => {
    if (s.phase !== 'playing' || s.answerRevealed || !cur) return;
    lettersFx.play('select', soundOn);
    if (selectedTileIndices.includes(tileIdx)) {
      const next = selectedTileIndices.filter((i) => i !== tileIdx);
      setSelectedTileIndices(next);
      setGuess(next.map((i) => cur.scrambledLetters[i] || '').join(''));
    } else {
      const next = [...selectedTileIndices, tileIdx];
      setSelectedTileIndices(next);
      setGuess(next.map((i) => cur.scrambledLetters[i] || '').join(''));
    }
  };

  const handleInputChange = (val: string) => {
    setGuess(val);
    if (!val.trim()) {
      setSelectedTileIndices([]);
    }
  };

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = guess.trim();
    if (!cleaned || submitting || s.phase !== 'playing') return;
    setSubmitting(true);
    try {
      await sendWithId('submit_guess', { guess: cleaned });
    } finally {
      setSubmitting(false);
    }
  };

  const timerUrgent = s.timerStatus === 'running' && secs <= 5 && secs > 0;
  const showWrongBanner = Boolean(
    s.phase === 'playing' &&
      !s.answerRevealed &&
      s.myLastWrong &&
      s.myLastWrong.at !== dismissedWrongAt
  );

  // FINISHED VIEW
  if (s.phase === 'finished') {
    const isSoloTeamMode = s.mode === 'solo';
    const teamWinner =
      s.teamAScore > s.teamBScore ? 'A' : s.teamBScore > s.teamAScore ? 'B' : 'tie';
    const topPlayer = sortedPlayers[0];

    return (
      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6">
        <div className="text-center space-y-2">
          <Trophy className="w-12 h-12 text-amber-500 mx-auto" />
          <div className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            {lang === 'ar' ? 'نهاية تحدي كلمة ملخبطة' : 'Scrambled Word Finished'}
          </div>
          {isSoloTeamMode ? (
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              {s.teamAScore === 0 && s.teamBScore === 0
                ? topPlayer
                  ? `${lang === 'ar' ? 'أحسنت!' : 'Well done!'} ${topPlayer.displayName} (${topPlayer.score} ${lang === 'ar' ? 'نقطة' : 'pts'})`
                  : lang === 'ar'
                    ? 'انتهت الجولة'
                    : 'Round Complete'
                : teamWinner === 'tie'
                  ? lang === 'ar'
                    ? 'تعادل رائع بين الفريقين!'
                    : 'It is a Draw!'
                  : lang === 'ar'
                    ? `الفائز: ${teamWinner === 'A' ? s.teamAName : s.teamBName}`
                    : `Winner: ${teamWinner === 'A' ? s.teamAName : s.teamBName}`}
            </h2>
          ) : (
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              {topPlayer
                ? lang === 'ar'
                  ? `بطل السرعة: ${topPlayer.displayName}`
                  : `Speed Champion: ${topPlayer.displayName}`
                : lang === 'ar'
                  ? 'انتهت المسابقة'
                  : 'Match Complete'}
            </h2>
          )}
        </div>

        {isSoloTeamMode && (s.teamAScore > 0 || s.teamBScore > 0) ? (
          <div className="grid grid-cols-2 gap-4 max-w-md mx-auto">
            <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-center">
              <div className="text-xs font-bold text-sky-600 dark:text-sky-400">{s.teamAName}</div>
              <div className="font-mono-tabular text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
                {s.teamAScore}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {s.teamAWins} {lang === 'ar' ? 'كلمات صحيحة' : 'words'}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-violet-500/10 border border-violet-500/30 text-center">
              <div className="text-xs font-bold text-violet-600 dark:text-violet-400">{s.teamBName}</div>
              <div className="font-mono-tabular text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
                {s.teamBScore}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {s.teamBWins} {lang === 'ar' ? 'كلمات صحيحة' : 'words'}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-lg mx-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {sortedPlayers.map((p, idx) => (
              <div key={p.id} className="px-4 py-3 flex items-center justify-between bg-slate-50/60 dark:bg-slate-950/60">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-sm font-extrabold text-sky-600 dark:text-sky-400 w-6">
                    #{idx + 1}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{p.displayName}</span>
                </div>
                <span className="font-mono-tabular text-sm font-extrabold text-slate-900 dark:text-white">
                  {p.score} {lang === 'ar' ? 'نقطة' : 'pts'}
                </span>
              </div>
            ))}
          </div>
        )}

        {s.history.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'ملخص كلمات الجولة' : 'Words Summary'}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-60 overflow-y-auto">
              {s.history.map((h, i) => (
                <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular text-slate-400">{i + 1}.</span>
                    <span className="font-bold text-slate-900 dark:text-white">{h.word}</span>
                    <span className="text-slate-400">·</span>
                    <span className={difficultyTextClass(h.difficulty)}>{h.letterCount} {lang === 'ar' ? 'حروف' : 'L'}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono-tabular text-slate-600 dark:text-slate-300 shrink-0">
                    <span>{h.winnerName}</span>
                    {h.elapsedMs !== null && (
                      <span className="text-slate-400">{(h.elapsedMs / 1000).toFixed(2)}s</span>
                    )}
                    {h.pointsAwarded > 0 && (
                      <span className="font-bold text-sky-600 dark:text-sky-400">+{h.pointsAwarded}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isHost && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => sendWithId('restart_round')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{lang === 'ar' ? 'لعب جولة جديدة' : 'Play Again'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // ACTIVE PLAYING / WORD RESULT VIEW
  return (
    <div className="space-y-4">
      {/* Top Compact Header: Progress · Mode · Difficulty · Sound */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span className="text-sky-600 dark:text-sky-400 font-bold">
            {s.mode === 'solo'
              ? lang === 'ar'
                ? 'فردي / مقدّم'
                : 'Solo / Host'
              : lang === 'ar'
                ? 'جماعي (الأسرع)'
                : 'Group Race'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {lang === 'ar'
              ? `كلمة ${s.currentIndex + 1} من ${s.totalWords}`
              : `Word ${s.currentIndex + 1} / ${s.totalWords}`}
          </span>
          {cur && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`font-bold ${difficultyTextClass(cur.difficulty)}`}>
                {difficultyLabel(cur.difficulty, cur.letterCount)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular font-bold text-violet-600 dark:text-violet-400">
                +{cur.points} {lang === 'ar' ? 'نقطة' : 'pts'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            aria-label={soundOn ? 'Mute' : 'Unmute'}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          {isHost && s.canUndo && (
            <button
              type="button"
              onClick={() => {
                lettersFx.play('undo', soundOn);
                sendWithId('undo_last');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تراجع' : 'Undo'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Team Score Strip for Solo/Host mode */}
      {s.mode === 'solo' && (
        <div className="grid grid-cols-2 gap-3">
          <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-sky-500/30 flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-sky-600 dark:text-sky-400 truncate">
              {s.teamAName}
            </span>
            <span className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              {s.teamAScore}
            </span>
          </div>
          <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-violet-500/30 flex items-center justify-between">
            <span className="text-xs sm:text-sm font-bold text-violet-600 dark:text-violet-400 truncate">
              {s.teamBName}
            </span>
            <span className="font-mono-tabular text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              {s.teamBScore}
            </span>
          </div>
        </div>
      )}

      {/* Main Arena: Timer DIRECTLY ABOVE Scrambled Word */}
      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6">
        {/* TIMER ABOVE THE WORD */}
        <div className="max-w-md mx-auto space-y-2">
          <div className="flex items-center justify-between text-sm font-bold">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <Clock className={`w-4 h-4 ${timerUrgent ? 'text-rose-500' : 'text-sky-500'}`} />
              <span>
                {s.timerStatus === 'paused'
                  ? lang === 'ar'
                    ? 'المؤقت متوقف'
                    : 'Paused'
                  : s.timerStatus === 'ended'
                    ? lang === 'ar'
                      ? 'انتهى الوقت'
                      : 'Time Up'
                    : lang === 'ar'
                      ? 'الوقت المتبقي'
                      : 'Time Remaining'}
              </span>
            </span>
            <span
              className={`font-mono-tabular text-2xl sm:text-3xl font-extrabold ${
                timerUrgent ? 'text-rose-500' : 'text-slate-900 dark:text-white'
              }`}
            >
              {secs}s
            </span>
          </div>

          <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width,background-color] duration-150 ${
                timerUrgent ? 'bg-rose-500' : s.timerStatus === 'paused' ? 'bg-amber-500' : 'bg-sky-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Optional Hints Line */}
        {cur && (s.hintRevealed || s.firstLetterRevealed) && (
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-amber-700 dark:text-amber-300">
            {s.hintRevealed && cur.category && (
              <span>
                {lang === 'ar' ? `التلميح: ${cur.category}` : `Hint: ${cur.category}`}
              </span>
            )}
            {s.hintRevealed && s.firstLetterRevealed && <span aria-hidden="true">·</span>}
            {s.firstLetterRevealed && cur.firstLetter && (
              <span>
                {lang === 'ar' ? `تبدأ بحرف: ${cur.firstLetter}` : `Starts with: ${cur.firstLetter}`}
              </span>
            )}
          </div>
        )}

        {/* SCRAMBLED LETTER TILES */}
        {cur && (
          <div className="flex flex-col items-center gap-4">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {s.answerRevealed
                ? lang === 'ar'
                  ? 'الكلمة الصحيحة'
                  : 'Correct Word'
                : lang === 'ar'
                  ? 'رتّب الحروف لقراءة الكلمة الصحيحة'
                  : 'Unscramble the letters to read the word'}
            </p>

            {s.answerRevealed && cur.revealedWord ? (
              <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
                {[...cur.revealedWord].map((ch, idx) => (
                  <div
                    key={idx}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-emerald-500 text-white font-display text-3xl sm:text-4xl font-extrabold flex items-center justify-center shadow-sm"
                  >
                    {ch}
                  </div>
                ))}
              </div>
            ) : (
              <div
                dir="ltr"
                className="flex items-center justify-center gap-2.5 sm:gap-3.5 flex-wrap"
              >
                {cur.scrambledLetters.map((ch, idx) => {
                  const chosenOrder = selectedTileIndices.indexOf(idx);
                  const isChosen = chosenOrder !== -1;
                  return (
                    <button
                      key={`${idx}_${ch}`}
                      type="button"
                      onClick={() => handleTileTap(idx)}
                      className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 font-display text-3xl sm:text-4xl font-extrabold flex items-center justify-center transition-transform duration-150 cursor-pointer active:scale-95 ${
                        isChosen
                          ? 'bg-sky-500 text-white border-sky-400 -translate-y-1'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700 hover:border-sky-500'
                      }`}
                    >
                      {ch}
                      {isChosen && (
                        <span className="absolute -top-2 -end-2 w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                          {chosenOrder + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Host private peek strip in solo mode */}
            {isHost && s.mode === 'solo' && s.hostPreviewWord && !s.answerRevealed && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowHostPeek((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  {showHostPeek ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {showHostPeek
                      ? `${lang === 'ar' ? 'الإجابة للمقدّم:' : 'Host Answer:'} ${s.hostPreviewWord}`
                      : lang === 'ar'
                        ? 'إظهار الإجابة للمقدّم فقط'
                        : 'Peek Answer (Host Only)'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Word Result Banner (Group Mode fastest winner or Solo correct check) */}
        {s.phase === 'word_result' && s.lastAward && (
          <div className="max-w-lg mx-auto p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-2">
            {s.lastAward.winnerType === 'player' ? (
              <>
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {lang === 'ar' ? 'الأسرع في الإجابة الصحيحة!' : 'Fastest Correct Answer!'}
                </div>
                <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  {s.lastAward.winnerName} · +{s.lastAward.pointsAwarded} {lang === 'ar' ? 'نقطة' : 'pts'}
                </div>
                {s.lastAward.elapsedMs !== undefined && (
                  <div className="text-xs font-mono-tabular text-slate-500">
                    {lang === 'ar'
                      ? `الزمن: ${(s.lastAward.elapsedMs / 1000).toFixed(2)} ثانية`
                      : `Time: ${(s.lastAward.elapsedMs / 1000).toFixed(2)}s`}
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {s.lastAward.winnerName}
              </div>
            )}

            {isHost && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => sendWithId('next_word')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  <span>
                    {s.currentIndex + 1 >= s.totalWords
                      ? lang === 'ar'
                        ? 'عرض النتيجة النهائية'
                        : 'Show Final Results'
                      : lang === 'ar'
                        ? 'الكلمة التالية'
                        : 'Next Word'}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Answer Input Form (Playing) */}
        {s.phase === 'playing' && !s.answerRevealed && (
          <form onSubmit={handleSubmitGuess} className="max-w-md mx-auto space-y-2.5">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={guess}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder={lang === 'ar' ? 'اكتب الكلمة الصحيحة هنا...' : 'Type the unscrambled word...'}
                dir="rtl"
                autoComplete="off"
                className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base font-bold text-center text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={submitting || !guess.trim()}
                className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{lang === 'ar' ? 'إرسال' : 'Send'}</span>
              </button>
            </div>

            {selectedTileIndices.length > 0 && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTileIndices([]);
                    setGuess('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {lang === 'ar' ? 'مسح الاختيار' : 'Clear Selection'}
                </button>
              </div>
            )}

            {showWrongBanner && s.myLastWrong && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span>
                  {lang === 'ar'
                    ? `«${s.myLastWrong.guess}» غير صحيحة — حاول مرة أخرى!`
                    : `"${s.myLastWrong.guess}" is not right — try again!`}
                </span>
                <button
                  type="button"
                  onClick={() => setDismissedWrongAt(s.myLastWrong!.at)}
                  className="ms-2 underline cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق' : 'Dismiss'}
                </button>
              </div>
            )}
          </form>
        )}

        {/* SOLO/HOST SELF-SOLVED BANNER */}
        {s.phase === 'playing' && s.mode === 'solo' && s.answerRevealed && s.fastestWinner && (
          <div className="max-w-md mx-auto p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center text-xs font-bold text-emerald-700 dark:text-emerald-300">
            {lang === 'ar'
              ? `إجابة صحيحة! ${s.fastestWinner.playerName} (+${s.fastestWinner.pointsAwarded} نقطة)`
              : `Correct! ${s.fastestWinner.playerName} (+${s.fastestWinner.pointsAwarded} pts)`}
          </div>
        )}

        {/* HOST CONTROLS (Timer, Hints, Reveal, Team Awarding) */}
        {isHost && (s.phase === 'playing' || (s.mode === 'solo' && s.phase === 'word_result')) && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            {/* Timer + Hint Toolbar */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {s.timerStatus === 'running' ? (
                <button
                  type="button"
                  onClick={() => sendWithId('pause_timer')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إيقاف المؤقت' : 'Pause'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendWithId(s.timerStatus === 'ended' ? 'reset_timer' : 'resume_timer')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تشغيل المؤقت' : 'Resume'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => sendWithId('reset_timer')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إعادة المؤقت' : 'Reset'}</span>
              </button>

              <button
                type="button"
                onClick={() => sendWithId('add_time')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+10s</span>
              </button>

              <button
                type="button"
                onClick={() => sendWithId('reshuffle_letters')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'خلط الحروف' : 'Shuffle'}</span>
              </button>

              {!s.hintRevealed && (
                <button
                  type="button"
                  onClick={() => sendWithId('toggle_hint')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تلميح الفئة' : 'Category Hint'}</span>
                </button>
              )}

              {!s.firstLetterRevealed && (
                <button
                  type="button"
                  onClick={() => sendWithId('toggle_first_letter')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 cursor-pointer"
                >
                  <span>{lang === 'ar' ? 'أول حرف' : 'First Letter'}</span>
                </button>
              )}

              {!s.answerRevealed && (
                <button
                  type="button"
                  onClick={() => sendWithId('reveal_answer')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إظهار الإجابة' : 'Reveal Answer'}</span>
                </button>
              )}
            </div>

            {/* Solo/Host Mode: Host chooses which team gets the points */}
            {s.mode === 'solo' && cur && (
              <div className="space-y-2.5">
                <div className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'اختَر الفريق الذي أجاب لمنحه النقاط والانتقال للكلمة التالية:'
                    : 'Choose which team answered to award points and advance:'}
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto">
                  <button
                    type="button"
                    onClick={() => sendWithId('award_team', { team: 'A' })}
                    className="py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                  >
                    {lang === 'ar' ? `منح لـ ${s.teamAName} (+${cur.points})` : `Award ${s.teamAName} (+${cur.points})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWithId('award_team', { team: 'B' })}
                    className="py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
                  >
                    {lang === 'ar' ? `منح لـ ${s.teamBName} (+${cur.points})` : `Award ${s.teamBName} (+${cur.points})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWithId('award_team', { team: 'none' })}
                    className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'لا أحد / التالية' : 'No One / Next'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Group Mode Host Skip / Finish */}
            {s.mode === 'group' && s.phase === 'playing' && (
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => sendWithId('next_word')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تخطي الكلمة' : 'Skip Word'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => sendWithId('finish_game')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 cursor-pointer"
                >
                  <span>{lang === 'ar' ? 'إنهاء المسابقة' : 'Finish'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Group Standings */}
      {s.mode === 'group' && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {lang === 'ar' ? 'الترتيب المباشر (الأعلى نقاطاً يفوز)' : 'Live Standings (Highest Score Wins)'}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {sortedPlayers.map((p, i) => (
              <div
                key={p.id}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tabular font-bold text-sky-600 dark:text-sky-400">#{i + 1}</span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{p.displayName}</span>
                </div>
                <span className="font-mono-tabular font-extrabold text-slate-900 dark:text-white shrink-0">
                  {p.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
