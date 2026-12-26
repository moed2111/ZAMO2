import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Flame, Moon, ShieldAlert, SkipForward, Sun, Swords, Trophy, X } from 'lucide-react';
import type { Lang, RoomPlayer, RoomSnapshot } from '../../types';

interface Top10BoardProps {
  lang: Lang;
  snapshot: RoomSnapshot;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<void>;
}

interface Top10BoardAnswer {
  rank: number;
  points: number;
  revealed: boolean;
  revealedBy: { playerId: string; name: string; team: 'A' | 'B' | null } | null;
  ar: string | null;
  en: string | null;
}

function useCountdown(endsAt: unknown): number {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const target = Number(endsAt || 0);
    if (!target) {
      setSecs(0);
      return;
    }
    const update = () => setSecs(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return secs;
}

function findPlayerName(players: RoomPlayer[], id: unknown): string {
  return players.find((p) => p.id === id)?.displayName || '—';
}

export function Top10Board({ lang, snapshot, onAction }: Top10BoardProps) {
  const s = (snapshot.gameState || {}) as Record<string, unknown>;
  const mode = (s.mode as 'solo' | 'team') || 'team';
  const phase = String(s.phase || 'faceoff');
  const qIdx = Number(s.questionIndex || 0);
  const totalQuestions = Number(s.totalQuestions || 5);
  const question = s.question as {
    qAr: string;
    qEn: string;
    difficulty: 'easy' | 'medium' | 'hard';
    answers: Top10BoardAnswer[];
  };
  const questionPot = Number(s.questionPot || 0);
  const teamAScore = Number(s.teamAScore || 0);
  const teamBScore = Number(s.teamBScore || 0);
  const strikes = Number(s.strikes || 0);
  const maxStrikes = Number(s.maxStrikes || (mode === 'solo' ? 6 : 3));
  const teamAIds = (s.teamAIds || []) as string[];
  const teamBIds = (s.teamBIds || []) as string[];
  const repA = String(s.repA || '');
  const repB = String(s.repB || '');
  const faceoffTurn = (s.faceoffTurn as 'A' | 'B') || 'A';
  const faceoffStep = Number(s.faceoffStep || 1);
  const faceoffFirstRank = s.faceoffFirstRank as number | null;
  const controllingTeam = s.controllingTeam as 'A' | 'B' | null;
  const stealTeam = s.stealTeam as 'A' | 'B' | null;
  const winnerTeam = s.winnerTeam as 'A' | 'B' | null;
  const soloScores = (s.soloScores || {}) as Record<string, number>;

  const me = snapshot.players.find((p) => p.id === snapshot.playerId);
  const isHost = me?.role === 'host';
  const myTeam: 'A' | 'B' | null = teamAIds.includes(snapshot.playerId)
    ? 'A'
    : teamBIds.includes(snapshot.playerId)
      ? 'B'
      : null;

  const activeTurn = phase === 'solo_play' || phase === 'faceoff' || phase === 'play' || phase === 'steal';
  const secs = useCountdown(activeTurn ? s.endsAt : 0);
  const expiredForRef = useRef<number>(0);

  useEffect(() => {
    const target = Number(s.endsAt || 0);
    if (!activeTurn || !target || secs > 0 || !isHost) return;
    if (expiredForRef.current === target) return;
    expiredForRef.current = target;
    onAction('time_expired').catch(() => {});
  }, [activeTurn, isHost, onAction, s.endsAt, secs]);

  const [guess, setGuess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Signature warm cream card theme by default (matches reference design regardless of host site dark mode), with corner toggle
  const [boardNight, setBoardNight] = useState(false);

  const expectedFaceoffRepId = faceoffTurn === 'A' ? repA : repB;
  const canSubmit =
    (mode === 'solo' && phase === 'solo_play') ||
    (mode === 'team' && phase === 'faceoff' && snapshot.playerId === expectedFaceoffRepId) ||
    (mode === 'team' && phase === 'play' && myTeam === controllingTeam) ||
    (mode === 'team' && phase === 'steal' && myTeam === stealTeam);

  const difficultyLabel =
    question?.difficulty === 'hard'
      ? lang === 'ar'
        ? 'صعب'
        : 'Hard'
      : question?.difficulty === 'medium'
        ? lang === 'ar'
          ? 'متوسط'
          : 'Medium'
        : lang === 'ar'
          ? 'سهل'
          : 'Easy';

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = guess.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      await onAction('submit_guess', { text: cleaned });
      setGuess('');
    } finally {
      setSubmitting(false);
    }
  };

  const shellClass = boardNight
    ? 'bg-slate-950 border-slate-800 text-slate-100'
    : 'bg-[#FAF7F0] border-[#E8E0D0] text-slate-900';

  if (phase === 'finished') {
    const rankedSolo = [...snapshot.players].sort((a, b) => (soloScores[b.id] || b.score) - (soloScores[a.id] || a.score));
    return (
      <div className={`p-6 sm:p-8 rounded-3xl border space-y-6 transition-colors ${shellClass}`}>
        <div className="text-center space-y-2">
          <Trophy className="w-11 h-11 text-amber-500 mx-auto" />
          <h3 className={`font-display text-2xl sm:text-3xl font-extrabold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
            {mode === 'team'
              ? teamAScore === teamBScore
                ? lang === 'ar'
                  ? 'تعادل ملحمي بين الفريقين!'
                  : 'Epic Draw!'
                : teamAScore > teamBScore
                  ? lang === 'ar'
                    ? 'فاز الفريق السماوي!'
                    : 'Sky Team Wins!'
                  : lang === 'ar'
                    ? 'فاز الفريق البنفسجي!'
                    : 'Violet Team Wins!'
              : lang === 'ar'
                ? 'انتهى تحدي توب 10!'
                : 'Top 10 Challenge Complete!'}
          </h3>
        </div>

        {mode === 'team' ? (
          <div className="grid grid-cols-2 gap-4 max-w-lg mx-auto">
            <div
              className={`p-5 rounded-2xl border text-center space-y-1 ${
                boardNight ? 'bg-slate-900' : 'bg-white'
              } ${teamAScore >= teamBScore ? 'border-sky-500' : boardNight ? 'border-slate-800' : 'border-[#E6DEC9]'}`}
            >
              <div className="text-xs font-bold text-sky-600">{lang === 'ar' ? 'الفريق السماوي' : 'Sky Team'}</div>
              <div className={`font-mono-tabular text-3xl font-extrabold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                {teamAScore}
              </div>
            </div>
            <div
              className={`p-5 rounded-2xl border text-center space-y-1 ${
                boardNight ? 'bg-slate-900' : 'bg-white'
              } ${teamBScore >= teamAScore ? 'border-[#5428B5]' : boardNight ? 'border-slate-800' : 'border-[#E6DEC9]'}`}
            >
              <div className="text-xs font-bold text-[#5428B5]">{lang === 'ar' ? 'الفريق البنفسجي' : 'Violet Team'}</div>
              <div className={`font-mono-tabular text-3xl font-extrabold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                {teamBScore}
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`max-w-md mx-auto divide-y rounded-2xl overflow-hidden border ${
              boardNight ? 'divide-slate-800 border-slate-800 bg-slate-900' : 'divide-[#EAE2D3] border-[#EAE2D3] bg-white'
            }`}
          >
            {rankedSolo.map((p, idx) => (
              <div key={p.id} className="p-3.5 flex items-center justify-between text-sm">
                <span className={`font-bold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                  {idx + 1}. {p.displayName}
                </span>
                <span className="font-mono-tabular font-extrabold text-[#5428B5]">
                  {soloScores[p.id] ?? p.score} {lang === 'ar' ? 'نقطة' : 'pts'}
                </span>
              </div>
            ))}
          </div>
        )}

        {isHost && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => onAction('restart_round')}
              className="px-6 py-3 rounded-full text-sm font-bold text-white bg-[#5428B5] hover:bg-[#411E90] cursor-pointer transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'جولة توب 10 جديدة' : 'Play Again'}
            </button>
          </div>
        )}
      </div>
    );
  }

  const answers = question?.answers || [];
  const foundCount = answers.filter((a) => a.revealed).length;
  const colRight = answers.slice(0, 5);
  const colLeft = answers.slice(5, 10);

  return (
    <div className={`p-4 sm:p-7 rounded-3xl border space-y-4 sm:space-y-5 transition-colors ${shellClass}`}>
      {/* Header Row with Corner Theme Toggle + Centered "توب 10" Brand */}
      <div className="relative flex flex-col items-center text-center gap-1 pt-1">
        <button
          type="button"
          onClick={() => setBoardNight((v) => !v)}
          title={lang === 'ar' ? 'تبديل لون اللوحة' : 'Toggle Board Theme'}
          className={`absolute top-0 end-0 p-2 rounded-full transition-colors cursor-pointer ${
            boardNight ? 'text-amber-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-black/5'
          }`}
        >
          {boardNight ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="flex items-center gap-2 font-display text-3xl sm:text-4xl font-black tracking-tight select-none">
          <span className={boardNight ? 'text-white' : 'text-slate-900'}>{lang === 'ar' ? 'توب' : 'Top'}</span>
          <span
            className={`pb-0.5 leading-none font-mono-tabular border-b-[4px] border-[#F4C430] ${
              boardNight ? 'text-violet-400' : 'text-[#4F2DA8]'
            }`}
          >
            10
          </span>
        </div>

        <div className={`text-xs font-semibold ${boardNight ? 'text-slate-400' : 'text-stone-600'}`}>
          <span>{lang === 'ar' ? 'مع زامو' : 'with ZAMO'}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>
            {lang === 'ar' ? `السؤال ${qIdx + 1} من ${totalQuestions}` : `Q ${qIdx + 1} of ${totalQuestions}`}
          </span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>{difficultyLabel}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-amber-600 font-bold">+{questionPot}</span>
          {activeTurn && (
            <>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className={`font-mono-tabular font-extrabold ${secs <= 10 ? 'text-rose-600' : 'text-[#4F2DA8]'}`}>
                {secs}s
              </span>
            </>
          )}
        </div>
      </div>

      {/* Team Scoreboard (only shown in 2-Team Battle mode) */}
      {mode === 'team' && (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div
            className={`p-3 rounded-2xl border transition-colors ${
              controllingTeam === 'A' || (phase === 'faceoff' && faceoffTurn === 'A') || (phase === 'steal' && stealTeam === 'A')
                ? boardNight
                  ? 'bg-sky-950/60 border-sky-500'
                  : 'bg-sky-50 border-sky-500'
                : boardNight
                  ? 'bg-slate-900 border-slate-800'
                  : 'bg-white border-[#EAE2D3]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-sky-600">{lang === 'ar' ? 'الفريق السماوي' : 'Sky Team'}</span>
              <span className={`font-mono-tabular text-lg sm:text-xl font-extrabold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                {teamAScore}
              </span>
            </div>
            <div className={`mt-0.5 text-[11px] truncate ${boardNight ? 'text-slate-400' : 'text-stone-500'}`}>
              {lang === 'ar' ? 'الممثل:' : 'Rep:'}{' '}
              <strong className={boardNight ? 'text-slate-200' : 'text-slate-800'}>
                {findPlayerName(snapshot.players, repA)}
              </strong>
              {controllingTeam === 'A' && phase === 'play' && (
                <span className="ms-1.5 text-sky-600 font-bold">· {lang === 'ar' ? 'مسيطر' : 'Control'}</span>
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-2xl border transition-colors ${
              controllingTeam === 'B' || (phase === 'faceoff' && faceoffTurn === 'B') || (phase === 'steal' && stealTeam === 'B')
                ? boardNight
                  ? 'bg-violet-950/60 border-violet-500'
                  : 'bg-violet-50 border-[#4F2DA8]'
                : boardNight
                  ? 'bg-slate-900 border-slate-800'
                  : 'bg-white border-[#EAE2D3]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold ${boardNight ? 'text-violet-400' : 'text-[#4F2DA8]'}`}>
                {lang === 'ar' ? 'الفريق البنفسجي' : 'Violet Team'}
              </span>
              <span className={`font-mono-tabular text-lg sm:text-xl font-extrabold ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                {teamBScore}
              </span>
            </div>
            <div className={`mt-0.5 text-[11px] truncate ${boardNight ? 'text-slate-400' : 'text-stone-500'}`}>
              {lang === 'ar' ? 'الممثل:' : 'Rep:'}{' '}
              <strong className={boardNight ? 'text-slate-200' : 'text-slate-800'}>
                {findPlayerName(snapshot.players, repB)}
              </strong>
              {controllingTeam === 'B' && phase === 'play' && (
                <span className="ms-1.5 text-[#4F2DA8] font-bold">· {lang === 'ar' ? 'مسيطر' : 'Control'}</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Question Card */}
      <div
        className={`rounded-2xl border px-4 sm:px-6 py-4 text-center space-y-1 shadow-xs ${
          boardNight ? 'bg-slate-900 border-slate-800' : 'bg-[#FFFDF9] border-[#EBE3D3]'
        }`}
      >
        <h3
          className={`font-display text-lg sm:text-2xl font-extrabold leading-snug text-balance ${
            boardNight ? 'text-white' : 'text-slate-950'
          }`}
        >
          {lang === 'ar' ? question?.qAr : question?.qEn}
        </h3>
        {Boolean(s.lastActionAr || s.lastActionEn) && (
          <p className={`text-xs font-semibold ${boardNight ? 'text-violet-300' : 'text-[#4F2DA8]'}`}>
            {lang === 'ar' ? String(s.lastActionAr || '') : String(s.lastActionEn || '')}
          </p>
        )}
      </div>

      {/* Team Face-Off / Steal Info */}
      {mode === 'team' && phase === 'faceoff' && (
        <div
          className={`px-4 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
            boardNight ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-[#EAE2D3] text-slate-700'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Swords className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              {lang === 'ar' ? 'مواجهة:' : 'Face-Off:'}{' '}
              <strong className="text-sky-600">{findPlayerName(snapshot.players, repA)}</strong>
              {' vs '}
              <strong className="text-[#4F2DA8]">{findPlayerName(snapshot.players, repB)}</strong>
            </span>
          </span>
          <span className={`font-bold ${boardNight ? 'text-violet-300' : 'text-[#4F2DA8]'}`}>
            {faceoffStep === 2 && faceoffFirstRank !== null
              ? lang === 'ar'
                ? `تحدَّ برتبة أعلى من #${faceoffFirstRank}!`
                : `Beat rank #${faceoffFirstRank}!`
              : lang === 'ar'
                ? `الدور الآن: ${findPlayerName(snapshot.players, expectedFaceoffRepId)}`
                : `Turn: ${findPlayerName(snapshot.players, expectedFaceoffRepId)}`}
          </span>
        </div>
      )}

      {mode === 'team' && phase === 'steal' && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-center text-xs sm:text-sm font-extrabold text-amber-900 flex items-center justify-center gap-2">
          <Flame className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            {lang === 'ar'
              ? `فرصة سرقة بـ ${questionPot} نقطة! محاولة واحدة لـ ${stealTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}`
              : `STEAL CHANCE for ${questionPot} pts! One guess for Team ${stealTeam}`}
          </span>
        </div>
      )}

      {/* Pill Input Bar with Inside Purple "خمّن" Button */}
      {canSubmit ? (
        <form onSubmit={handleSubmitGuess} className="space-y-1.5">
          <div
            className={`flex items-center gap-2 rounded-full border-2 p-1.5 shadow-xs ${
              boardNight
                ? 'bg-slate-900 border-violet-500'
                : 'bg-white border-[#4F2DA8]'
            }`}
          >
            <input
              type="text"
              required
              autoFocus
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder={
                phase === 'steal'
                  ? lang === 'ar'
                    ? 'اكتب إجابة السرقة الحاسمة...'
                    : 'Enter steal answer...'
                  : lang === 'ar'
                    ? 'اكتب تخمينك...'
                    : 'Type your guess...'
              }
              className={`flex-1 min-w-0 bg-transparent px-4 py-1.5 text-sm sm:text-base font-bold focus:outline-none ${
                boardNight ? 'text-white placeholder:text-slate-500' : 'text-slate-950 placeholder:text-stone-400'
              }`}
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-5 sm:px-6 py-2 rounded-full text-xs sm:text-sm font-extrabold text-white bg-[#4F2DA8] hover:bg-[#3D2087] disabled:opacity-60 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'خمّن' : 'Guess'}
            </button>
          </div>
          {(isHost || phase === 'faceoff') && (
            <div className="flex justify-end px-2">
              <button
                type="button"
                onClick={() => onAction('pass_turn')}
                className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                  boardNight ? 'text-slate-400 hover:text-white' : 'text-stone-500 hover:text-slate-900'
                }`}
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'تخطي / تمرير الدور' : 'Pass Turn'}</span>
              </button>
            </div>
          )}
        </form>
      ) : (
        activeTurn && (
          <div
            className={`rounded-full border px-5 py-3 text-center text-xs font-semibold flex flex-wrap items-center justify-center gap-3 ${
              boardNight ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-white border-[#EAE2D3] text-stone-600'
            }`}
          >
            <span>
              {phase === 'faceoff'
                ? lang === 'ar'
                  ? `بانتظار إجابة ${findPlayerName(snapshot.players, expectedFaceoffRepId)}...`
                  : `Waiting for ${findPlayerName(snapshot.players, expectedFaceoffRepId)}...`
                : phase === 'steal'
                  ? lang === 'ar'
                    ? `بانتظار محاولة السرقة من ${stealTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}...`
                    : `Waiting for Team ${stealTeam} steal...`
                  : lang === 'ar'
                    ? `الدور الآن مع ${controllingTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'}...`
                    : `Team ${controllingTeam} is playing...`}
            </span>
            {isHost && (
              <button
                type="button"
                onClick={() => onAction('pass_turn')}
                className="text-[#4F2DA8] underline cursor-pointer"
              >
                {lang === 'ar' ? 'تجاوز الدور' : 'Skip'}
              </button>
            )}
          </div>
        )
      )}

      {/* Found Count (Right in RTL) & Target-Ring Strikes (Left in RTL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className={`text-xs sm:text-sm font-extrabold font-mono-tabular ${boardNight ? 'text-slate-100' : 'text-slate-900'}`}>
          {lang === 'ar' ? `وجدت ${foundCount} من ${answers.length}` : `Found ${foundCount} of ${answers.length}`}
        </div>

        {(phase === 'solo_play' || phase === 'play' || phase === 'question_result') && (
          <div className="flex items-center gap-2">
            <span className={`text-xs sm:text-sm font-extrabold ${boardNight ? 'text-slate-100' : 'text-slate-900'}`}>
              {lang === 'ar' ? 'الأخطاء' : 'Mistakes'}
            </span>
            <div className="flex items-center gap-1" aria-label={`${strikes} / ${maxStrikes}`}>
              {Array.from({ length: maxStrikes }).map((_, idx) => {
                const isMissed = idx < strikes;
                return (
                  <span
                    key={idx}
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                      isMissed
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : boardNight
                          ? 'border-violet-400 bg-slate-900'
                          : 'border-[#4F2DA8] bg-white'
                    }`}
                  >
                    {isMissed ? (
                      <X className="w-3 h-3 stroke-[3]" />
                    ) : (
                      <span className={`w-2 h-2 rounded-full ${boardNight ? 'bg-violet-400' : 'bg-[#4F2DA8]'}`} />
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2-Column Ranked List Side-by-Side (1..5 and 6..10 on ALL viewports matching screenshot) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {[colRight, colLeft].map((col, colIdx) => (
          <div key={colIdx} className="space-y-2 sm:space-y-2.5">
            {col.map((ans) => {
              const showText = ans.revealed || phase === 'question_result';
              const displayAns = lang === 'ar' ? ans.ar || ans.en : ans.en || ans.ar;
              const isMissedOnReveal = !ans.revealed && phase === 'question_result';

              return (
                <div
                  key={ans.rank}
                  className={`rounded-xl border px-2 sm:px-3 py-2 sm:py-2.5 flex items-center gap-2 sm:gap-3 transition-all ${
                    ans.revealed
                      ? ans.revealedBy?.team === 'B'
                        ? boardNight
                          ? 'bg-violet-950/50 border-violet-500/70'
                          : 'bg-violet-50 border-[#4F2DA8]/60 shadow-xs'
                        : ans.revealedBy?.team === 'A'
                          ? boardNight
                            ? 'bg-sky-950/50 border-sky-500/70'
                            : 'bg-sky-50 border-sky-500/60 shadow-xs'
                          : boardNight
                            ? 'bg-slate-900 border-violet-500/70'
                            : 'bg-white border-[#4F2DA8]/50 shadow-xs'
                      : isMissedOnReveal
                        ? boardNight
                          ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                          : 'bg-stone-200/60 border-stone-300 text-stone-500'
                        : boardNight
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-[#F3EFE6] border-[#EAE3D4]'
                  }`}
                >
                  <span
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-xs sm:text-sm font-mono-tabular font-extrabold shrink-0 border ${
                      ans.revealed
                        ? ans.revealedBy?.team === 'A'
                          ? 'bg-sky-500 border-sky-500 text-white'
                          : 'bg-[#4F2DA8] border-[#4F2DA8] text-white'
                        : boardNight
                          ? 'bg-slate-800 border-slate-700 text-white'
                          : 'bg-white border-[#E5DEC9] text-slate-900 shadow-xs'
                    }`}
                  >
                    {ans.rank}
                  </span>

                  <div className="min-w-0 flex-1">
                    {showText ? (
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`font-bold text-xs sm:text-sm truncate ${
                            ans.revealed
                              ? boardNight
                                ? 'text-white'
                                : 'text-slate-950'
                              : boardNight
                                ? 'text-slate-400'
                                : 'text-stone-500'
                          }`}
                        >
                          {displayAns}
                        </span>
                        <span
                          className={`font-mono-tabular text-[11px] sm:text-xs font-extrabold shrink-0 ${
                            ans.revealed ? 'text-emerald-600' : 'text-stone-400'
                          }`}
                        >
                          +{ans.points}
                        </span>
                      </div>
                    ) : (
                      <div
                        className={`text-center font-bold text-xs sm:text-sm tracking-widest select-none ${
                          boardNight ? 'text-slate-500' : 'text-stone-600'
                        }`}
                      >
                        ؟؟؟؟؟؟؟؟
                      </div>
                    )}
                    {ans.revealed && ans.revealedBy && (
                      <div className={`text-[10px] truncate ${boardNight ? 'text-slate-400' : 'text-stone-500'}`}>
                        {ans.revealedBy.name}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Question Result & Next Question Controls */}
      {phase === 'question_result' && (
        <div
          className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs ${
            boardNight ? 'bg-slate-900 border-violet-500/40' : 'bg-white border-[#4F2DA8]/35'
          }`}
        >
          <div className="flex items-center gap-3">
            {winnerTeam ? (
              <Award className="w-7 h-7 text-amber-500 shrink-0" />
            ) : (
              <CheckCircle2 className="w-7 h-7 text-[#4F2DA8] shrink-0" />
            )}
            <div>
              <div className={`font-display font-extrabold text-sm sm:text-base ${boardNight ? 'text-white' : 'text-slate-900'}`}>
                {mode === 'team' && winnerTeam
                  ? lang === 'ar'
                    ? `فاز ${winnerTeam === 'A' ? 'الفريق السماوي' : 'الفريق البنفسجي'} بنقاط السؤال (+${questionPot})!`
                    : `Team ${winnerTeam} wins (+${questionPot} pts)!`
                  : lang === 'ar'
                    ? 'انتهى السؤال! تم كشف جميع الإجابات العشر.'
                    : 'Question complete! Full Top 10 revealed.'}
              </div>
              <div className={`text-xs ${boardNight ? 'text-slate-400' : 'text-stone-600'}`}>
                {lang === 'ar' ? String(s.lastActionAr || '') : String(s.lastActionEn || '')}
              </div>
            </div>
          </div>

          {(isHost || mode === 'solo') && (
            <button
              type="button"
              onClick={() => onAction('next_question')}
              className="px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold text-white bg-[#4F2DA8] hover:bg-[#3D2087] cursor-pointer whitespace-nowrap shrink-0"
            >
              {qIdx + 1 >= totalQuestions
                ? lang === 'ar'
                  ? 'النتيجة النهائية'
                  : 'Final Results'
                : lang === 'ar'
                  ? 'السؤال التالي'
                  : 'Next Question'}
            </button>
          )}
        </div>
      )}

      {isHost && mode === 'team' && activeTurn && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onAction('next_question')}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
              boardNight ? 'text-slate-400 hover:text-white' : 'text-stone-500 hover:text-slate-900'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إنهاء السؤال وكشف جميع الإجابات' : 'Reveal Full Top 10 Now'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
