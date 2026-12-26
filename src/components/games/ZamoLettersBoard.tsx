import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Eye,
  ListFilter,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Lang, RoomSnapshot, ZamoLettersGameState } from '../../types';
import { apiFetch, ApiError } from '../../lib/api';
import { tError } from '../../i18n';
import { ZamoLettersHexBoard } from './ZamoLettersHexBoard';
import { lettersFx } from './ZamoLettersAudio';

interface ZamoLettersBoardProps {
  lang: Lang;
  snapshot: RoomSnapshot;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<void>;
  playerToken: string;
}

const DURATIONS = [10, 15, 20, 30, 45, 60];

export function useLettersTimer(
  timerStatus: string,
  timerEndsAt: number | null,
  timerRemainingMs: number
): number {
  const [remMs, setRemMs] = useState<number>(timerRemainingMs || 0);

  useEffect(() => {
    const compute = () => {
      if (timerStatus === 'running' && timerEndsAt) {
        return Math.max(0, timerEndsAt - Date.now());
      }
      return Math.max(0, timerRemainingMs || 0);
    };
    setRemMs(compute());
    if (timerStatus !== 'running') return;
    const id = setInterval(() => {
      setRemMs(compute());
    }, 150);
    return () => clearInterval(id);
  }, [timerStatus, timerEndsAt, timerRemainingMs]);

  return Math.ceil(remMs / 1000);
}

export function ZamoLettersBoard({
  lang,
  snapshot,
  onAction,
  playerToken,
}: ZamoLettersBoardProps) {
  const s = snapshot.gameState as unknown as ZamoLettersGameState;
  const me = snapshot.players.find((p) => p.id === snapshot.playerId);
  const isHost = me?.role === 'host';

  const [localSoundOn, setLocalSoundOn] = useState<boolean>(s.soundsEnabled !== false);
  const [showPicker, setShowPicker] = useState(false);
  const [answerInput, setAnswerInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedPair, setCopiedPair] = useState(false);
  const [screenCodeInput, setScreenCodeInput] = useState('');
  const [pairStatus, setPairStatus] = useState('');
  const [pairError, setPairError] = useState('');

  const secs = useLettersTimer(s.timerStatus, s.timerEndsAt, s.timerRemainingMs);
  const prevOutcomeAtRef = useRef<number>(s.lastOutcome?.decidedAt || 0);
  const prevRevealedIdRef = useRef<string>(s.displayedQuestion?.id || '');
  const prevWinnerRef = useRef<string | null>(s.winnerTeam);
  const prevTickSecRef = useRef<number>(-1);

  useEffect(() => {
    if (s.lastOutcome && s.lastOutcome.decidedAt !== prevOutcomeAtRef.current) {
      prevOutcomeAtRef.current = s.lastOutcome.decidedAt;
      if (s.lastOutcome.winnerTeam === 'none') {
        lettersFx.play('noAnswer', localSoundOn);
      } else {
        lettersFx.play('winCell', localSoundOn);
      }
    }
  }, [s.lastOutcome, localSoundOn]);

  useEffect(() => {
    const revId = s.displayedQuestion?.id || '';
    if (s.questionRevealed && revId && revId !== prevRevealedIdRef.current) {
      prevRevealedIdRef.current = revId;
      lettersFx.play('reveal', localSoundOn);
    } else if (!s.questionRevealed) {
      prevRevealedIdRef.current = '';
    }
  }, [s.questionRevealed, s.displayedQuestion?.id, localSoundOn]);

  useEffect(() => {
    if (s.winnerTeam && s.winnerTeam !== prevWinnerRef.current) {
      prevWinnerRef.current = s.winnerTeam;
      lettersFx.play('victory', localSoundOn);
    } else if (!s.winnerTeam) {
      prevWinnerRef.current = null;
    }
  }, [s.winnerTeam, localSoundOn]);

  useEffect(() => {
    if (s.timerStatus === 'running' && secs > 0 && secs <= 5 && secs !== prevTickSecRef.current) {
      prevTickSecRef.current = secs;
      lettersFx.play('tick', localSoundOn);
    } else if (s.timerStatus !== 'running') {
      prevTickSecRef.current = -1;
    }
  }, [s.timerStatus, secs, localSoundOn]);

  const sendWithId = (type: string, payload: Record<string, unknown> = {}) => {
    const actionId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return onAction(type, { ...payload, actionId });
  };

  const pairingCode = snapshot.room.settings?.pairingCode || '';
  const displayUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return pairingCode
      ? `${window.location.origin}/?display=${snapshot.room.inviteCode}&pair=${pairingCode}`
      : `${window.location.origin}/?display=screen`;
  }, [pairingCode, snapshot.room.inviteCode]);

  const handleCopyDisplayUrl = async () => {
    if (!displayUrl) return;
    await navigator.clipboard.writeText(displayUrl);
    setCopiedPair(true);
    setTimeout(() => setCopiedPair(false), 1800);
  };

  const handleLinkWaitingScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairError('');
    setPairStatus('');
    const code = screenCodeInput.trim().toUpperCase();
    if (!code) return;
    try {
      await apiFetch(`/api/rooms/${snapshot.room.inviteCode}/display-link-screen`, {
        method: 'POST',
        playerToken,
        body: JSON.stringify({ screenCode: code }),
      });
      setScreenCodeInput('');
      setPairStatus(lang === 'ar' ? 'تم الاتصال بشاشة العرض بنجاح!' : 'Display screen paired successfully!');
    } catch (err) {
      if (err instanceof ApiError) setPairError(tError(lang, err.code));
      else setPairError(tError(lang, undefined));
    }
  };

  const handlePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = answerInput.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      await sendWithId('submit_player_answer', { text: cleaned });
      setAnswerInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const diffLabel = (d: string) =>
    d === 'easy'
      ? lang === 'ar'
        ? 'سهل'
        : 'Easy'
      : d === 'hard'
      ? lang === 'ar'
        ? 'صعب'
        : 'Hard'
      : lang === 'ar'
      ? 'متوسط'
      : 'Medium';

  const timerExpired = s.timerStatus === 'ended' || (s.timerStatus === 'running' && secs <= 0);
  const canPlayerAnswer =
    s.gameMode === 'player_mode' &&
    !isHost &&
    s.phase === 'board' &&
    s.questionRevealed &&
    s.timerStatus === 'running' &&
    !timerExpired &&
    !(s.answerRule === 'per_team' ? s.myTeamSubmitted : s.mySubmitted);

  // Round Summary or Final Results Screen
  if (s.phase === 'round_summary' || s.phase === 'finished') {
    const winnerLabel =
      s.winnerTeam === 'A'
        ? s.teamAName
        : s.winnerTeam === 'B'
        ? s.teamBName
        : lang === 'ar'
        ? 'تعادل'
        : 'Draw';

    return (
      <div className="space-y-6">
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-gradient-to-br from-sky-500 to-violet-600 text-white">
            <Trophy className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-sky-600 dark:text-sky-400">
              {s.phase === 'round_summary'
                ? lang === 'ar'
                  ? `نتيجة الجولة ${s.currentRound} من ${s.totalRounds}`
                  : `Round ${s.currentRound} of ${s.totalRounds}`
                : lang === 'ar'
                ? 'النتيجة النهائية — حروف ZAMO'
                : 'Final Results — ZAMO Letters'}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              {s.winnerTeam === 'tie'
                ? lang === 'ar'
                  ? 'انتهت المواجهة بالتعادل!'
                  : 'Match Ended in a Tie!'
                : lang === 'ar'
                ? `الفائز: ${winnerLabel}`
                : `Winner: ${winnerLabel}`}
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 max-w-2xl mx-auto text-start">
            <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 space-y-1">
              <div className="text-sm font-bold text-sky-700 dark:text-sky-300">{s.teamAName}</div>
              <div className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white">
                {s.teamAScore} {lang === 'ar' ? 'نقطة' : 'pts'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                {lang === 'ar' ? 'الخلايا المكتسبة:' : 'Cells:'} {s.teamACells} ·{' '}
                {lang === 'ar' ? 'إجابات صحيحة:' : 'Correct:'} {s.stats?.teamACorrect || 0}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 space-y-1">
              <div className="text-sm font-bold text-violet-700 dark:text-violet-300">{s.teamBName}</div>
              <div className="font-mono-tabular text-2xl font-extrabold text-slate-900 dark:text-white">
                {s.teamBScore} {lang === 'ar' ? 'نقطة' : 'pts'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                {lang === 'ar' ? 'الخلايا المكتسبة:' : 'Cells:'} {s.teamBCells} ·{' '}
                {lang === 'ar' ? 'إجابات صحيحة:' : 'Correct:'} {s.stats?.teamBCorrect || 0}
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {lang === 'ar' ? 'إجمالي الأسئلة الملعوبة:' : 'Total questions played:'} {s.stats?.questionsPlayed || 0} ·{' '}
            {lang === 'ar' ? 'بدون إجابة:' : 'No answer:'} {s.stats?.noAnswerCount || 0}
          </div>

          {isHost && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {s.phase === 'round_summary' ? (
                <button
                  type="button"
                  onClick={() => sendWithId('next_round')}
                  className="px-6 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  {lang === 'ar' ? 'بدء الجولة التالية' : 'Start Next Round'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAction('restart_round')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{lang === 'ar' ? 'لعب مرة أخرى' : 'Play Again'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <ZamoLettersHexBoard
          lang={lang}
          cells={s.cells}
          selectedCellIndex={null}
          winningPathCellIds={s.winningPathCellIds}
          teamAName={s.teamAName}
          teamBName={s.teamBName}
        />

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'قائمة المشاركين' : 'Player Roster'}
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {snapshot.players.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
              >
                <span className="font-bold text-slate-800 dark:text-slate-100">{p.displayName}</span>
                <span className="font-mono-tabular text-slate-500">
                  {p.role === 'host'
                    ? lang === 'ar'
                      ? 'المقدّم'
                      : 'Host'
                    : p.team === 'B'
                    ? s.teamBName
                    : s.teamAName}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Scoreboard & Synchronized Timer */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
        <div className="flex items-center justify-between md:justify-start gap-3 p-3 rounded-xl bg-sky-500/10 border border-sky-500/25">
          <div>
            <div className="text-xs font-bold text-sky-600 dark:text-sky-400">{s.teamAName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              {lang === 'ar' ? 'الخلايا:' : 'Cells:'} {s.teamACells}
              {s.totalRounds > 1 ? ` · ${lang === 'ar' ? 'جولات:' : 'Rounds:'} ${s.roundWinsA}` : ''}
            </div>
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-sky-600 dark:text-sky-400">{s.teamAScore}</div>
        </div>

        <div className="flex flex-col items-center justify-center gap-1 text-center">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {s.gameMode === 'host_mode'
              ? lang === 'ar'
                ? 'نمط المقدّم'
                : 'Host Mode'
              : lang === 'ar'
              ? 'اللعب عبر الأجهزة'
              : 'Player Mode'}
            {s.totalRounds > 1
              ? ` · ${lang === 'ar' ? 'جولة' : 'Round'} ${s.currentRound}/${s.totalRounds}`
              : ''}
          </div>
          <div
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl font-mono-tabular text-2xl font-extrabold ${
              s.timerStatus === 'running' && secs <= 5
                ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                : s.timerStatus === 'running'
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Clock className="w-5 h-5" />
            <span>{secs}s</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocalSoundOn((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              {localSoundOn ? <Volume2 className="w-3.5 h-3.5 text-sky-500" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{localSoundOn ? (lang === 'ar' ? 'الصوت مفعّل' : 'Sound On') : lang === 'ar' ? 'مكتوم' : 'Muted'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-3 p-3 rounded-xl bg-violet-500/10 border border-violet-500/25">
          <div className="font-mono-tabular text-2xl font-extrabold text-violet-600 dark:text-violet-400">
            {s.teamBScore}
          </div>
          <div className="text-end">
            <div className="text-xs font-bold text-violet-600 dark:text-violet-400">{s.teamBName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              {lang === 'ar' ? 'الخلايا:' : 'Cells:'} {s.teamBCells}
              {s.totalRounds > 1 ? ` · ${lang === 'ar' ? 'جولات:' : 'Rounds:'} ${s.roundWinsB}` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Host Display Pairing Strip */}
      {isHost && (
        <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <Monitor className="w-4 h-4 text-sky-500 shrink-0" />
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {lang === 'ar' ? 'شاشة العرض الكبيرة:' : 'TV Display Screen:'}
            </span>
            {pairingCode && (
              <span className="font-mono-tabular font-bold text-sky-600 dark:text-sky-400">
                {lang === 'ar' ? 'رمز الربط:' : 'Pair Code:'} {pairingCode}
              </span>
            )}
            <a
              href={displayUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-white bg-sky-500 hover:bg-sky-600 whitespace-nowrap"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'فتح شاشة العرض' : 'Open Display Screen'}</span>
            </a>
            <button
              type="button"
              onClick={handleCopyDisplayUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              {copiedPair ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPair ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ رابط الشاشة' : 'Copy Display Link'}</span>
            </button>
          </div>

          <form onSubmit={handleLinkWaitingScreen} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={screenCodeInput}
              onChange={(e) => setScreenCodeInput(e.target.value.toUpperCase())}
              placeholder={lang === 'ar' ? 'أدخل رمز الشاشة الظاهر على التلفاز' : 'Enter TV screen code'}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular w-48"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
            >
              {lang === 'ar' ? 'ربط الشاشة' : 'Link Screen'}
            </button>
          </form>
        </div>
      )}

      {(pairStatus || pairError) && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold border ${
            pairError
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {pairError || pairStatus}
        </div>
      )}

      {s.lastOutcome && (
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            {s.lastOutcome.winnerTeam === 'none'
              ? lang === 'ar'
                ? `حرف «${s.lastOutcome.letter}»: لم يحصل أي فريق على النقطة`
                : `Letter "${s.lastOutcome.letter}": No point awarded`
              : lang === 'ar'
              ? `حرف «${s.lastOutcome.letter}» ذهب إلى ${s.lastOutcome.winnerTeam === 'A' ? s.teamAName : s.teamBName}`
              : `Letter "${s.lastOutcome.letter}" won by ${s.lastOutcome.winnerTeam === 'A' ? s.teamAName : s.teamBName}`}
          </div>
          {s.lastOutcome.answerAr && (
            <div className="text-slate-600 dark:text-slate-300">
              {lang === 'ar' ? 'الإجابة:' : 'Answer:'} <strong className="text-sky-600 dark:text-sky-400">{s.lastOutcome.answerAr}</strong>
              {s.lastOutcome.explanationAr ? ` — ${s.lastOutcome.explanationAr}` : ''}
            </div>
          )}
        </div>
      )}

      {/* Main Split: Hex Board + Presenter / Player Panel */}
      <div className="grid xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-3">
          <ZamoLettersHexBoard
            lang={lang}
            cells={s.cells}
            selectedCellIndex={s.selectedCellIndex}
            winningPathCellIds={s.winningPathCellIds}
            teamAName={s.teamAName}
            teamBName={s.teamBName}
            interactive={isHost}
            onSelectCell={(idx) => {
              if (!isHost) return;
              lettersFx.play('select', localSoundOn);
              setShowPicker(false);
              sendWithId('select_cell', { cellIndex: idx });
            }}
          />

          {isHost && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!s.canUndo}
                  onClick={() => {
                    lettersFx.play('undo', localSoundOn);
                    sendWithId('undo_last');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'التراجع عن آخر نتيجة' : 'Undo Last Result'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => sendWithId('restart_round')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إعادة الجولة' : 'Restart Round'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => sendWithId('finish_game')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 cursor-pointer"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إنهاء وإعلان الفائز' : 'End Match'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Panel: Presenter Screen Controls OR Player Device Screen */}
        <div className="xl:col-span-5 space-y-4">
          {isHost ? (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-sky-500" />
                  <span>{lang === 'ar' ? 'شاشة المقدّم (تحكّم كامل)' : 'Presenter Console'}</span>
                </div>
                <div className="flex items-center gap-1">
                  {DURATIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => sendWithId('change_duration', { durationSec: d })}
                      className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                        s.durationSec === d
                          ? 'bg-sky-500 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d}s
                    </button>
                  ))}
                </div>
              </div>

              {s.selectedCellIndex === null || !s.previewQuestion ? (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-2">
                  <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'ar' ? 'اختر خلية حرف من اللوحة' : 'Select Any Hex Letter'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'عند الضغط على أي حرف، سيظهر لك السؤال وإجابته المعتمدة هنا أولاً للمعاينة الخاصة قبل عرضه على شاشة العرض.'
                      : 'Click any letter on the board to privately preview its question and approved answer before revealing it on the TV display.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Private Host Preview */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-sky-600 dark:text-sky-400">
                        {lang === 'ar' ? `حرف «${s.selectedLetter}»` : `Letter "${s.selectedLetter}"`} · {s.previewQuestion.category} ·{' '}
                        {diffLabel(s.previewQuestion.difficulty)}
                      </span>
                      <span
                        className={`font-semibold ${
                          s.questionRevealed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {s.questionRevealed
                          ? lang === 'ar'
                            ? 'معروض على الشاشة الآن'
                            : 'Live on Display'
                          : lang === 'ar'
                          ? 'معاينة خاصة (مخفي عن الشاشة)'
                          : 'Private Preview Only'}
                      </span>
                    </div>

                    <div className="font-display text-lg font-bold text-slate-900 dark:text-white leading-relaxed">
                      {s.previewQuestion.questionAr}
                    </div>

                    <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                      <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {lang === 'ar' ? 'الإجابة المعتمدة:' : 'Approved Answer:'}
                      </div>
                      <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                        {s.previewQuestion.answerAr}
                      </div>
                      {s.previewQuestion.altAnswers && s.previewQuestion.altAnswers.length > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {lang === 'ar' ? 'بدائل مقبولة:' : 'Also accepted:'} {s.previewQuestion.altAnswers.join(' / ')}
                        </div>
                      )}
                      {s.previewQuestion.explanationAr && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                          {s.previewQuestion.explanationAr}
                        </div>
                      )}
                    </div>

                    {/* Question Switching & Reveal Controls */}
                    <div className="flex flex-wrap gap-2">
                      {!s.questionRevealed && (
                        <button
                          type="button"
                          onClick={() => sendWithId('reveal_question')}
                          className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                          <span>{lang === 'ar' ? 'عرض السؤال + بدء المؤقت' : 'Reveal Question + Start Timer'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => sendWithId('switch_question')}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'تغيير السؤال' : 'Next Question'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPicker((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <ListFilter className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'اختيار من القائمة' : 'Pick Question'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sendWithId('repeat_question')}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إعادة السؤال' : 'Repeat'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => sendWithId('clear_selection')}
                        className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                        title={lang === 'ar' ? 'إلغاء تحديد الخلية' : 'Cancel selection'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {showPicker && s.letterQuestionChoices && s.letterQuestionChoices.length > 0 && (
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        {s.letterQuestionChoices.map((choice) => (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => {
                              sendWithId('pick_question', { questionId: choice.id });
                              setShowPicker(false);
                            }}
                            className={`w-full text-start p-2.5 text-xs hover:bg-sky-50 dark:hover:bg-slate-800 cursor-pointer ${
                              choice.id === s.previewQuestion?.id ? 'bg-sky-500/10 font-bold' : ''
                            }`}
                          >
                            <div className="text-slate-900 dark:text-white line-clamp-1">{choice.questionAr}</div>
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                              {choice.answerAr} · {choice.category}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Timer Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {s.timerStatus !== 'running' ? (
                      <button
                        type="button"
                        onClick={() => sendWithId(s.timerStatus === 'paused' ? 'resume_timer' : 'start_timer')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {s.timerStatus === 'paused'
                            ? lang === 'ar'
                              ? 'استئناف المؤقت'
                              : 'Resume Timer'
                            : lang === 'ar'
                            ? 'بدء المؤقت'
                            : 'Start Timer'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => sendWithId('pause_timer')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'إيقاف مؤقت' : 'Pause Timer'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => sendWithId('end_timer')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'إنهاء الوقت الآن' : 'End Timer'}</span>
                    </button>
                  </div>

                  {/* Incoming Player Answers (Player Mode) */}
                  {s.gameMode === 'player_mode' && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                        <span>{lang === 'ar' ? 'إجابات اللاعبين الواردة' : 'Incoming Player Answers'}</span>
                        <span className="font-mono-tabular text-sky-500">{s.submissions?.length || 0}</span>
                      </div>
                      {!s.submissions || s.submissions.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          {lang === 'ar' ? 'لم تُرسل إجابات بعد...' : 'No answers submitted yet...'}
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {s.submissions.map((sub, i) => (
                            <div
                              key={sub.id}
                              className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span
                                  className={`font-bold ${
                                    sub.team === 'B' ? 'text-violet-500' : 'text-sky-500'
                                  }`}
                                >
                                  #{i + 1} {sub.playerName}:
                                </span>{' '}
                                <span className="font-bold text-slate-900 dark:text-white">{sub.text}</span>
                              </div>
                              <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                                {(sub.elapsedMs / 1000).toFixed(2)}s
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500">
                        {lang === 'ar'
                          ? 'قرار النقطة بيد المقدّم دائماً ولا تُحتسب تلقائياً.'
                          : 'Host always makes the final scoring decision.'}
                      </div>
                    </div>
                  )}

                  {/* Final Judgment Buttons */}
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {lang === 'ar' ? 'قرار المقدّم النهائي للخلية:' : 'Host Final Ruling:'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => sendWithId('award_team', { team: 'A' })}
                        className="py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                      >
                        {lang === 'ar' ? `منح النقطة لـ ${s.teamAName}` : `Award Point to ${s.teamAName}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendWithId('award_team', { team: 'B' })}
                        className="py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
                      >
                        {lang === 'ar' ? `منح النقطة لـ ${s.teamBName}` : `Award Point to ${s.teamBName}`}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => sendWithId('award_team', { team: 'none' })}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      {lang === 'ar' ? 'لا توجد إجابة صحيحة' : 'No Correct Answer'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Player Device View */
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>
                  {lang === 'ar' ? 'فريقك:' : 'Your Team:'}{' '}
                  <span className={me?.team === 'B' ? 'text-violet-500' : 'text-sky-500'}>
                    {me?.team === 'B' ? s.teamBName : s.teamAName}
                  </span>
                </span>
                <span className="font-mono-tabular">
                  {s.gameMode === 'player_mode'
                    ? `${lang === 'ar' ? 'إجابات وصلت:' : 'Submitted:'} ${s.submissionCount || 0}`
                    : lang === 'ar'
                    ? 'إجابة شفهية مباشرة'
                    : 'Live Verbal Mode'}
                </span>
              </div>

              {!s.questionRevealed || !s.displayedQuestion ? (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center space-y-2">
                  <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {s.selectedLetter
                      ? lang === 'ar'
                        ? `تم تحديد حرف «${s.selectedLetter}» — استعدوا!`
                        : `Letter "${s.selectedLetter}" selected — get ready!`
                      : lang === 'ar'
                      ? 'بانتظار اختيار المقدّم للحرف القادم'
                      : 'Waiting for Presenter to pick a letter'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'سيظهر السؤال هنا فور ضغط المقدّم على زر العرض.'
                      : 'The question will appear here as soon as the Presenter reveals it.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-sky-600 dark:text-sky-400">
                      <span>
                        {lang === 'ar' ? `حرف «${s.displayedQuestion.letter}»` : `Letter "${s.displayedQuestion.letter}"`} ·{' '}
                        {s.displayedQuestion.category}
                      </span>
                      <span className="font-mono-tabular">{secs}s</span>
                    </div>
                    <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                      {s.displayedQuestion.questionAr}
                    </div>
                  </div>

                  {s.gameMode === 'host_mode' ? (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs text-center text-slate-600 dark:text-slate-300">
                      {lang === 'ar'
                        ? 'نمط المقدّم مفعل — أجب شفهياً بصوت عالٍ ليحسم المقدّم النتيجة.'
                        : 'Host Mode active — answer verbally for the Presenter to rule.'}
                    </div>
                  ) : (
                    <>
                      {s.submissions && s.submissions.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                          <div className="font-bold text-emerald-700 dark:text-emerald-300">
                            {lang === 'ar' ? 'تم استلام إجابتك بنجاح:' : 'Your answer was received:'}
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white">
                            {s.submissions[0].text} ({(s.submissions[0].elapsedMs / 1000).toFixed(2)}s)
                          </div>
                        </div>
                      )}

                      {canPlayerAnswer ? (
                        <form onSubmit={handlePlayerSubmit} className="space-y-2.5">
                          <input
                            type="text"
                            required
                            value={answerInput}
                            onChange={(e) => setAnswerInput(e.target.value)}
                            placeholder={
                              lang === 'ar'
                                ? `اكتب إجابتك بحرف «${s.displayedQuestion.letter}»...`
                                : `Type answer starting with "${s.displayedQuestion.letter}"...`
                            }
                            className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-sky-500"
                          />
                          <button
                            type="submit"
                            disabled={submitting}
                            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            <span>{lang === 'ar' ? 'إرسال الإجابة' : 'Submit Answer'}</span>
                          </button>
                        </form>
                      ) : !(s.submissions && s.submissions.length > 0) ? (
                        <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-center font-semibold text-slate-600 dark:text-slate-300">
                          {timerExpired
                            ? lang === 'ar'
                              ? 'انتهى الوقت — بانتظار قرار المقدّم'
                              : 'Time is up — awaiting Presenter ruling'
                            : s.answerRule === 'per_team' && s.myTeamSubmitted
                            ? lang === 'ar'
                              ? 'تم إرسال إجابة فريقك لهذا السؤال'
                              : 'Your team already submitted an answer'
                            : lang === 'ar'
                            ? 'المؤقت متوقف حالياً'
                            : 'Timer is currently paused'}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
