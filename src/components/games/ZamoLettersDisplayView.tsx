import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Globe,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import type { DisplaySnapshot, Lang, Theme, ZamoLettersGameState } from '../../types';
import { apiFetch, ApiError } from '../../lib/api';
import { tError } from '../../i18n';
import { ZamoLogo } from '../ZamoLogo';
import { ZamoLettersHexBoard } from './ZamoLettersHexBoard';
import { useLettersTimer } from './ZamoLettersBoard';
import { lettersFx } from './ZamoLettersAudio';

interface ZamoLettersDisplayViewProps {
  lang: Lang;
  theme: Theme;
  customLogoUrl?: string;
  initialInviteCode?: string;
  initialPairCode?: string;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onExitDisplay: () => void;
}

export function ZamoLettersDisplayView({
  lang,
  theme,
  customLogoUrl,
  initialInviteCode = '',
  initialPairCode = '',
  onToggleLang,
  onToggleTheme,
  onExitDisplay,
}: ZamoLettersDisplayViewProps) {
  const [displayToken, setDisplayToken] = useState<string>(() => {
    try {
      if (initialInviteCode && initialInviteCode !== 'SCREEN') {
        return sessionStorage.getItem(`zamo_display_token_${initialInviteCode}`) || '';
      }
      return sessionStorage.getItem('zamo_display_last_token') || '';
    } catch {
      return '';
    }
  });
  const [inviteCode, setInviteCode] = useState<string>(
    initialInviteCode && initialInviteCode !== 'SCREEN' ? initialInviteCode : ''
  );
  const [pairCodeInput, setPairCodeInput] = useState<string>(initialPairCode || '');
  const [screenCode, setScreenCode] = useState<string>('');
  const [snapshot, setSnapshot] = useState<DisplaySnapshot | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [justConnectedToast, setJustConnectedToast] = useState(false);
  const [wsConnected, setWsConnected] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const savePairedState = (tok: string, code: string, snap: DisplaySnapshot) => {
    setDisplayToken(tok);
    setInviteCode(code);
    setSnapshot(snap);
    setJustConnectedToast(true);
    setTimeout(() => setJustConnectedToast(false), 3500);
    try {
      sessionStorage.setItem(`zamo_display_token_${code}`, tok);
      sessionStorage.setItem('zamo_display_last_token', tok);
      sessionStorage.setItem('zamo_display_last_invite', code);
    } catch {
      // Ignore storage restrictions
    }
  };

  // Auto-pair if URL includes ?display=INVITE&pair=PAIR_CODE
  useEffect(() => {
    if (snapshot || !initialPairCode) return;
    let cancelled = false;
    setPairingBusy(true);
    apiFetch<DisplaySnapshot & { displayToken: string; inviteCode: string }>('/api/rooms/display/pair', {
      method: 'POST',
      body: JSON.stringify({
        inviteCode: initialInviteCode && initialInviteCode !== 'SCREEN' ? initialInviteCode : '',
        pairingCode: initialPairCode,
      }),
    })
      .then((res) => {
        if (!cancelled) {
          savePairedState(res.displayToken, res.inviteCode, res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof ApiError ? tError(lang, err.code) : tError(lang, undefined));
        }
      })
      .finally(() => {
        if (!cancelled) setPairingBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialInviteCode, initialPairCode, lang, snapshot]);

  // Recover existing token on refresh if displayToken exists without snapshot
  useEffect(() => {
    if (!displayToken || snapshot) return;
    const savedInvite =
      inviteCode ||
      (() => {
        try {
          return sessionStorage.getItem('zamo_display_last_invite') || '';
        } catch {
          return '';
        }
      })();
    if (!savedInvite) return;
    apiFetch<DisplaySnapshot>(`/api/rooms/${savedInvite}/display-state`, {
      headers: { 'X-Display-Token': displayToken },
    })
      .then((res) => {
        setInviteCode(savedInvite);
        setSnapshot(res);
      })
      .catch(() => {
        setDisplayToken('');
      });
  }, [displayToken, inviteCode, snapshot]);

  // WebSocket connection: either pending screen waiting for host OR paired display
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = displayToken
        ? `${proto}//${window.location.host}/ws?displayToken=${encodeURIComponent(displayToken)}`
        : `${proto}//${window.location.host}/ws?mode=pending_display`;

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (displayToken) {
          ws.send(JSON.stringify({ type: 'request_sync' }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            screenCode?: string;
            displayToken?: string;
            inviteCode?: string;
          } & Partial<DisplaySnapshot>;

          if (msg.type === 'screen_code' && msg.screenCode) {
            setScreenCode(msg.screenCode);
            return;
          }
          if (msg.type === 'display_paired' && msg.displayToken && msg.inviteCode && msg.room) {
            savePairedState(msg.displayToken, msg.inviteCode, {
              readOnly: true,
              room: msg.room,
              players: msg.players || [],
              session: msg.session ?? null,
              gameState: msg.gameState ?? null,
            });
            return;
          }
          if (msg.type === 'room_closed') {
            setErrorMsg(tError(lang, 'ROOM_CLOSED'));
            setSnapshot(null);
            setDisplayToken('');
            return;
          }
          if (msg.room) {
            setSnapshot({
              readOnly: true,
              room: msg.room,
              players: msg.players || [],
              session: msg.session ?? null,
              gameState: msg.gameState ?? null,
            });
          }
        } catch {
          // Ignore malformed WS packet
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();
    const hb = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);

    return () => {
      cancelled = true;
      clearInterval(hb);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [displayToken, lang]);

  const handleManualPair = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPairingBusy(true);
    try {
      const res = await apiFetch<DisplaySnapshot & { displayToken: string; inviteCode: string }>(
        '/api/rooms/display/pair',
        {
          method: 'POST',
          body: JSON.stringify({
            inviteCode: inviteCode || undefined,
            pairingCode: pairCodeInput.trim().toUpperCase(),
          }),
        }
      );
      savePairedState(res.displayToken, res.inviteCode, res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? tError(lang, err.code) : tError(lang, undefined));
    } finally {
      setPairingBusy(false);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const state = (snapshot?.gameState || null) as ZamoLettersGameState | null;
  const isLetters = Boolean(state && state.gameId === 'zamo-letters');

  const secs = useLettersTimer(
    isLetters ? state!.timerStatus : 'idle',
    isLetters ? state!.timerEndsAt : null,
    isLetters ? state!.timerRemainingMs : 0
  );

  const prevRevealedRef = useRef<string>('');
  const prevOutcomeRef = useRef<number>(0);
  const prevWinnerRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLetters || !state) return;
    if (state.questionRevealed && state.displayedQuestion?.id && state.displayedQuestion.id !== prevRevealedRef.current) {
      prevRevealedRef.current = state.displayedQuestion.id;
      lettersFx.play('reveal', soundOn);
    } else if (!state.questionRevealed) {
      prevRevealedRef.current = '';
    }
    if (state.lastOutcome && state.lastOutcome.decidedAt !== prevOutcomeRef.current) {
      prevOutcomeRef.current = state.lastOutcome.decidedAt;
      lettersFx.play(state.lastOutcome.winnerTeam === 'none' ? 'noAnswer' : 'winCell', soundOn);
    }
    if (state.winnerTeam && state.winnerTeam !== prevWinnerRef.current) {
      prevWinnerRef.current = state.winnerTeam;
      lettersFx.play('victory', soundOn);
    } else if (!state.winnerTeam) {
      prevWinnerRef.current = null;
    }
  }, [isLetters, state, soundOn]);

  // Top utility bar shared on TV
  const topControls = (
    <header className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#090D16]/90 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <ZamoLogo customLogoUrl={customLogoUrl} />
        <span className="text-sm font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
          {lang === 'ar' ? 'حروف ZAMO · شاشة العرض' : 'ZAMO Letters · Display'}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSoundOn((v) => !v)}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          aria-label="Toggle sound"
        >
          {soundOn ? <Volume2 className="w-4 h-4 text-sky-500" /> : <VolumeX className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          aria-label="Toggle fullscreen"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
        </button>
        <button
          type="button"
          onClick={onExitDisplay}
          className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          {lang === 'ar' ? 'خروج' : 'Exit'}
        </button>
      </div>
    </header>
  );

  // Pairing Screen (if not paired yet)
  if (!snapshot) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
        {topControls}
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 space-y-6 text-center">
            <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-sky-500/15 text-sky-500 border border-sky-500/30">
              <Monitor className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'ربط شاشة العرض الكبيرة' : 'Pair TV Display Screen'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'شاشة قراءة فقط للتلفاز أو البروجكتر — أدخل رمز الربط من شاشة المقدّم، أو أعطِ المقدّم رمز هذه الشاشة.'
                  : 'Read-only TV view — enter the Room Pairing Code or share this Screen Code with the Host.'}
              </p>
            </div>

            {screenCode && (
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">
                  {lang === 'ar' ? 'رمز هذه الشاشة (أعطه للمقدّم):' : 'This Screen Code (give to Host):'}
                </div>
                <div className="font-mono-tabular text-4xl font-extrabold tracking-widest text-sky-600 dark:text-sky-400">
                  {screenCode}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleManualPair} className="space-y-3 text-start">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'ar' ? 'أو أدخل رمز الربط الظاهر في الغرفة:' : 'Or enter Room Pairing Code:'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={pairCodeInput}
                  onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())}
                  placeholder={lang === 'ar' ? 'مثال: A9K2M4' : 'e.g. A9K2M4'}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base font-mono-tabular uppercase"
                />
                <button
                  type="submit"
                  disabled={pairingBusy}
                  className="px-6 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 disabled:opacity-60 cursor-pointer"
                >
                  {pairingBusy ? '...' : lang === 'ar' ? 'ربط الآن' : 'Connect'}
                </button>
              </div>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
      {topControls}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {justConnectedToast && (
          <div className="p-3.5 rounded-xl bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            <span>{lang === 'ar' ? 'تم الاتصال بنجاح — الشاشة متزامنة لحظياً' : 'Connected successfully — Live sync active'}</span>
          </div>
        )}

        {!wsConnected && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <WifiOff className="w-4 h-4" />
            <span>{lang === 'ar' ? 'جاري استعادة الاتصال اللحظي...' : 'Reconnecting live sync...'}</span>
          </div>
        )}

        {/* Waiting in Lobby before round starts */}
        {!isLetters || snapshot.room.status === 'waiting' ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4">
            <div className="text-sm font-bold text-sky-500">
              {lang === 'ar' ? snapshot.room.game.titleAr : snapshot.room.game.titleEn}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
              {snapshot.room.name}
            </h1>
            <p className="text-base text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'تم ربط شاشة العرض بنجاح! بانتظار بدء المسابقة من جهاز المقدّم...'
                : 'Display paired! Waiting for the Presenter to start the contest...'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {snapshot.players.map((p) => (
                <span
                  key={p.id}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-800 dark:text-slate-100"
                >
                  {p.displayName}
                </span>
              ))}
            </div>
          </div>
        ) : state!.phase === 'finished' || state!.phase === 'round_summary' ? (
          /* TV Victory / Results Display */
          <div className="space-y-6">
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4">
              <Trophy className="w-16 h-16 text-amber-400 mx-auto" />
              <div className="text-sm font-bold text-sky-500">{snapshot.room.name}</div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900 dark:text-white">
                {state!.winnerTeam === 'tie'
                  ? lang === 'ar'
                    ? 'انتهت المسابقة بالتعادل!'
                    : 'Match Tied!'
                  : lang === 'ar'
                  ? `مبروك الفوز لـ ${state!.winnerTeam === 'A' ? state!.teamAName : state!.teamBName}!`
                  : `Champions: ${state!.winnerTeam === 'A' ? state!.teamAName : state!.teamBName}!`}
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-6 pt-2 text-lg font-mono-tabular font-extrabold">
                <span className="text-sky-500">
                  {state!.teamAName}: {state!.teamAScore} ({state!.teamACells})
                </span>
                <span className="text-violet-500">
                  {state!.teamBName}: {state!.teamBScore} ({state!.teamBCells})
                </span>
              </div>
            </div>

            <ZamoLettersHexBoard
              lang={lang}
              cells={state!.cells}
              selectedCellIndex={null}
              winningPathCellIds={state!.winningPathCellIds}
              teamAName={state!.teamAName}
              teamBName={state!.teamBName}
              large
            />
          </div>
        ) : (
          /* Live TV Contest Arena */
          <div className="space-y-5">
            {/* Big Team Scoreboard Header */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between p-4 rounded-xl bg-sky-500 text-white">
                <div>
                  <div className="text-base sm:text-lg font-extrabold">{state!.teamAName}</div>
                  <div className="text-xs text-sky-100 font-mono-tabular">
                    {lang === 'ar' ? 'الخلايا:' : 'Cells:'} {state!.teamACells}
                  </div>
                </div>
                <div className="font-mono-tabular text-4xl font-extrabold">{state!.teamAScore}</div>
              </div>

              <div className="flex flex-col items-center justify-center text-center gap-1">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {snapshot.room.name}
                  {state!.totalRounds > 1
                    ? ` · ${lang === 'ar' ? 'الجولة' : 'Round'} ${state!.currentRound}/${state!.totalRounds}`
                    : ''}
                </div>
                <div
                  className={`inline-flex items-center gap-2.5 px-6 py-2 rounded-2xl font-mono-tabular text-4xl font-extrabold ${
                    state!.timerStatus === 'running' && secs <= 5
                      ? 'bg-rose-500 text-white'
                      : state!.timerStatus === 'running'
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <Clock className="w-7 h-7" />
                  <span>{secs}s</span>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-violet-600 text-white">
                <div className="font-mono-tabular text-4xl font-extrabold">{state!.teamBScore}</div>
                <div className="text-end">
                  <div className="text-base sm:text-lg font-extrabold">{state!.teamBName}</div>
                  <div className="text-xs text-violet-100 font-mono-tabular">
                    {lang === 'ar' ? 'الخلايا:' : 'Cells:'} {state!.teamBCells}
                  </div>
                </div>
              </div>
            </div>

            {/* Active Question Card (ONLY shown when Host clicks Reveal!) */}
            {state!.questionRevealed && state!.displayedQuestion ? (
              <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-br from-sky-500/15 via-white dark:via-slate-900 to-violet-600/15 border-2 border-sky-500/40 text-center space-y-3">
                <div className="flex items-center justify-center gap-3 text-sm font-bold text-sky-600 dark:text-sky-400">
                  <span className="px-3.5 py-1 rounded-xl bg-sky-500 text-white text-base">
                    {lang === 'ar' ? `حرف «${state!.displayedQuestion.letter}»` : `Letter "${state!.displayedQuestion.letter}"`}
                  </span>
                  <span>{state!.displayedQuestion.category}</span>
                </div>
                <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white leading-snug">
                  {state!.displayedQuestion.questionAr}
                </h2>
                {state!.gameMode === 'player_mode' && (
                  <div className="text-xs font-mono-tabular font-bold text-slate-500 dark:text-slate-400">
                    {lang === 'ar' ? 'إجابات اللاعبين المستلمة:' : 'Answers received:'} {state!.submissionCount || 0}
                  </div>
                )}
              </div>
            ) : state!.selectedLetter ? (
              <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-center">
                <div className="font-display text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-300">
                  {lang === 'ar'
                    ? `تم اختيار حرف «${state!.selectedLetter}» — استعدوا للسؤال!`
                    : `Letter "${state!.selectedLetter}" selected — Get ready!`}
                </div>
              </div>
            ) : state!.lastOutcome ? (
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-1">
                <div className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {state!.lastOutcome.winnerTeam === 'none'
                    ? lang === 'ar'
                      ? `حرف «${state!.lastOutcome.letter}»: لم تُحتسب نقطة`
                      : `Letter "${state!.lastOutcome.letter}": No point`
                    : lang === 'ar'
                    ? `حصل ${state!.lastOutcome.winnerTeam === 'A' ? state!.teamAName : state!.teamBName} على حرف «${state!.lastOutcome.letter}»!`
                    : `${state!.lastOutcome.winnerTeam === 'A' ? state!.teamAName : state!.teamBName} captured "${state!.lastOutcome.letter}"!`}
                </div>
                {state!.lastOutcome.answerAr && (
                  <div className="text-sm text-sky-600 dark:text-sky-400 font-bold">
                    {lang === 'ar' ? 'الإجابة:' : 'Answer:'} {state!.lastOutcome.answerAr}
                  </div>
                )}
              </div>
            ) : null}

            <ZamoLettersHexBoard
              lang={lang}
              cells={state!.cells}
              selectedCellIndex={state!.selectedCellIndex}
              winningPathCellIds={state!.winningPathCellIds}
              teamAName={state!.teamAName}
              teamBName={state!.teamBName}
              large
            />
          </div>
        )}
      </main>
    </div>
  );
}
