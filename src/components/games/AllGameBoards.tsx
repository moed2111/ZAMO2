import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Eraser, RefreshCw, RotateCcw, Send, SkipForward, Trophy } from 'lucide-react';
import type { Lang, RoomPlayer, RoomSnapshot } from '../../types';
import { apiFetch } from '../../lib/api';
import { Top10Board } from './Top10Board';
import { ZamoLettersBoard } from './ZamoLettersBoard';
import { ScrambledWordBoard } from './ScrambledWordBoard';

interface BoardProps {
  lang: Lang;
  snapshot: RoomSnapshot;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<void>;
  playerToken: string;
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

function useAutoExpire(
  active: boolean,
  endsAt: unknown,
  secs: number,
  onExpire: () => Promise<void>
): void {
  const firedForRef = useRef<number>(0);
  useEffect(() => {
    const target = Number(endsAt || 0);
    if (!active || !target || secs > 0) return;
    if (firedForRef.current === target) return;
    firedForRef.current = target;
    onExpire().catch(() => {});
  }, [active, endsAt, secs, onExpire]);
}

function playerName(players: RoomPlayer[], id: unknown): string {
  return players.find((p) => p.id === id)?.displayName || '—';
}

export function GameBoardDispatcher({ lang, snapshot, onAction, playerToken }: BoardProps) {
  const game = snapshot.room.game;
  const state = snapshot.gameState;

  if (game.integrationType === 'external_signed_iframe') {
    return (
      <ExternalSignedGameFrame
        lang={lang}
        inviteCode={snapshot.room.inviteCode}
        playerToken={playerToken}
        gameUrl={game.gameUrl}
        integrationVerified={game.integrationVerified}
        versionBump={game.versionBump || 1}
      />
    );
  }

  if (!state) return null;
  const gameId = String(state.gameId || game.id);

  switch (gameId) {
    case 'zamo-words':
      return <ZamoWordsBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'odd-one-out':
      return <OddOneOutBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'draw-and-guess':
      return <DrawGuessBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'quick-answer':
      return <QuickAnswerBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'dont-say-it':
      return <DontSayItBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'whos-the-liar':
      return <WhosTheLiarBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'top-10':
      return <Top10Board lang={lang} snapshot={snapshot} onAction={onAction} />;
    case 'zamo-letters':
      return <ZamoLettersBoard lang={lang} snapshot={snapshot} onAction={onAction} playerToken={playerToken} />;
    case 'scrambled-word':
      return <ScrambledWordBoard lang={lang} snapshot={snapshot} onAction={onAction} />;
    default:
      return null;
  }
}

/* 1. ZAMO WORDS */
function ZamoWordsBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const cards = (s.cards || []) as Array<{
    index: number;
    wordAr: string;
    wordEn: string;
    role: string;
    revealed: boolean;
  }>;
  const history = (s.history || []) as Array<{ actor: string; text: string; outcome: string }>;
  const currentClue = s.currentClue as { word: string; count: number; remaining: number } | null;
  const [clueWord, setClueWord] = useState('');
  const [clueCount, setClueCount] = useState(2);

  const isSpymaster = Boolean(s.isSpymaster);
  const isMySpyTurn =
    s.phase === 'clue' &&
    ((s.currentTeam === 'A' && snapshot.playerId === s.spymasterA) ||
      (s.currentTeam === 'B' && snapshot.playerId === s.spymasterB));

  const submitClue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueWord.trim()) return;
    await onAction('give_clue', { word: clueWord.trim(), count: clueCount });
    setClueWord('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-4 text-sm font-bold">
          <span className="text-sky-500 font-mono-tabular">
            {lang === 'ar' ? 'السماوي:' : 'Sky:'} {String(s.remainingA)}
          </span>
          <span className="text-violet-500 font-mono-tabular">
            {lang === 'ar' ? 'البنفسجي:' : 'Violet:'} {String(s.remainingB)}
          </span>
        </div>

        <div className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
          {s.phase === 'ended' ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-500">
              <Trophy className="w-4 h-4" />
              {lang === 'ar'
                ? `فاز الفريق ${s.winnerTeam === 'A' ? 'السماوي' : 'البنفسجي'}!`
                : `${s.winnerTeam === 'A' ? 'Sky' : 'Violet'} Team Wins!`}
            </span>
          ) : (
            <span>
              {lang === 'ar'
                ? `دور الفريق ${s.currentTeam === 'A' ? 'السماوي' : 'البنفسجي'} · ${
                    s.phase === 'clue' ? 'بانتظار تلميح القائد' : 'مرحلة التخمين'
                  }`
                : `${s.currentTeam === 'A' ? 'Sky' : 'Violet'} Team · ${
                    s.phase === 'clue' ? 'Spymaster Clue' : 'Guessing'
                  }`}
            </span>
          )}
        </div>

        {s.phase === 'guess' && (
          <button
            type="button"
            onClick={() => onAction('end_turn')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            {lang === 'ar' ? 'إنهاء الدور' : 'End Turn'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
        <span>
          {isSpymaster
            ? lang === 'ar'
              ? 'دورك: قائد الفريق (تظهر لك ألوان جميع البطاقات — أعطِ تلميحاً لفريقك)'
              : 'Role: Spymaster (All card colors are visible to you)'
            : lang === 'ar'
              ? 'دورك: مخمّن (اختر البطاقات حسب تلميح قائد فريقك)'
              : 'Role: Operative (Pick cards matching your Spymaster clue)'}
        </span>
        <span className="font-mono-tabular">
          {lang === 'ar' ? 'القادة:' : 'Spymasters:'} {playerName(snapshot.players, s.spymasterA)} /{' '}
          {playerName(snapshot.players, s.spymasterB)}
        </span>
      </div>

      {currentClue && (
        <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-center text-sm font-bold text-sky-800 dark:text-sky-200">
          {lang === 'ar' ? 'التلميح الحالي:' : 'Current Clue:'} {currentClue.word} ({currentClue.count}) ·{' '}
          {lang === 'ar' ? 'محاولات متبقية:' : 'Left:'} {currentClue.remaining}
        </div>
      )}

      {isMySpyTurn && (
        <form
          onSubmit={submitClue}
          className="flex flex-wrap gap-2.5 p-4 rounded-2xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800"
        >
          <input
            type="text"
            required
            value={clueWord}
            onChange={(e) => setClueWord(e.target.value)}
            placeholder={lang === 'ar' ? 'اكتب كلمة تلميح واحدة...' : 'Enter 1-word clue...'}
            className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <select
            value={clueCount}
            onChange={(e) => setClueCount(Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
          >
            {lang === 'ar' ? 'إرسال التلميح' : 'Send Clue'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {cards.map((card) => {
          const roleClass =
            card.role === 'A'
              ? card.revealed
                ? 'bg-sky-500 text-white border-sky-400'
                : 'bg-sky-500/20 border-sky-400/60 text-sky-900 dark:text-sky-100'
              : card.role === 'B'
                ? card.revealed
                  ? 'bg-violet-600 text-white border-violet-500'
                  : 'bg-violet-500/20 border-violet-400/60 text-violet-900 dark:text-violet-100'
                : card.role === 'hazard'
                  ? 'bg-slate-950 text-rose-400 border-rose-500'
                  : card.role === 'neutral'
                    ? card.revealed
                      ? 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-400'
                      : 'bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white';

          return (
            <button
              key={card.index}
              type="button"
              disabled={card.revealed || s.phase !== 'guess'}
              onClick={() => onAction('guess_card', { index: card.index })}
              className={`min-h-[60px] sm:min-h-[76px] p-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center text-center transition-all cursor-pointer disabled:cursor-default ${roleClass} ${
                card.revealed ? 'opacity-90' : 'hover:-translate-y-0.5'
              }`}
            >
              <span>{lang === 'ar' ? card.wordAr : card.wordEn}</span>
            </button>
          );
        })}
      </div>

      {history.length > 0 && (
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 text-xs">
          {history.slice(0, 6).map((h, i) => (
            <span
              key={i}
              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              {h.actor}: {h.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* 2. ODD ONE OUT */
function OddOneOutBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const clues = (s.clues || {}) as Record<string, string>;
  const votes = (s.votes || {}) as Record<string, string>;
  const myWord = lang === 'ar' ? String(s.myWordAr || '') : String(s.myWordEn || '');
  const [clue, setClue] = useState('');
  const isHost = snapshot.players.find((p) => p.id === snapshot.playerId)?.role === 'host';
  const secs = useCountdown(s.endsAt);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-500">
        <span>
          {s.phase === 'clues'
            ? lang === 'ar'
              ? `التلميحات: ${Object.keys(clues).length}/${snapshot.players.length}`
              : `Clues: ${Object.keys(clues).length}/${snapshot.players.length}`
            : s.phase === 'voting'
              ? lang === 'ar'
                ? `التصويت: ${Object.keys(votes).length}/${snapshot.players.length}`
                : `Votes: ${Object.keys(votes).length}/${snapshot.players.length}`
              : lang === 'ar'
                ? 'تم كشف النتيجة'
                : 'Revealed'}
        </span>
        <span className="text-sky-500 font-bold text-sm">{secs}s</span>
      </div>

      <div className="p-5 rounded-2xl bg-gradient-to-br from-sky-500/15 to-violet-600/15 border border-sky-500/30 text-center space-y-1">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {lang === 'ar' ? `التصنيف: ${s.categoryAr}` : `Category: ${s.categoryEn}`}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'ar' ? 'كلمتك السرية لهذه الجولة:' : 'Your secret word:'}
        </div>
        <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">{myWord}</div>
      </div>

      {s.phase === 'clues' && !clues[snapshot.playerId] && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!clue.trim()) return;
            await onAction('submit_clue', { text: clue.trim() });
            setClue('');
          }}
          className="flex gap-2.5"
        >
          <input
            type="text"
            required
            value={clue}
            onChange={(e) => setClue(e.target.value)}
            placeholder={lang === 'ar' ? 'اكتب تلميحاً دون كشف الكلمة...' : 'Write a subtle clue...'}
            className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
          >
            {lang === 'ar' ? 'إرسال' : 'Submit'}
          </button>
        </form>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {snapshot.players.map((p) => (
          <div
            key={p.id}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">{p.displayName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {clues[p.id] ? `"${clues[p.id]}"` : lang === 'ar' ? 'لم يرسل تلميحاً بعد' : 'Waiting for clue'}
              </div>
              {s.phase === 'reveal' && votes[p.id] && (
                <div className="text-[11px] text-violet-500 mt-1">
                  {lang === 'ar' ? 'صوّت ضد:' : 'Voted:'} {playerName(snapshot.players, votes[p.id])}
                </div>
              )}
            </div>
            {s.phase === 'voting' && p.id !== snapshot.playerId && !votes[snapshot.playerId] && (
              <button
                type="button"
                onClick={() => onAction('cast_vote', { targetId: p.id })}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
              >
                {lang === 'ar' ? 'تصويت' : 'Vote'}
              </button>
            )}
          </div>
        ))}
      </div>

      {isHost && s.phase !== 'reveal' && (
        <button
          type="button"
          onClick={() => onAction('advance_phase')}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 cursor-pointer"
        >
          {s.phase === 'clues'
            ? lang === 'ar'
              ? 'الانتقال للتصويت الآن'
              : 'Move to Voting'
            : lang === 'ar'
              ? 'إنهاء التصويت وكشف النتيجة'
              : 'Reveal Results'}
        </button>
      )}

      {s.phase === 'reveal' && (
        <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2 text-center">
          <div className="font-bold text-base text-emerald-800 dark:text-emerald-200">
            {lang === 'ar' ? String(s.winnerMessageAr) : String(s.winnerMessageEn)}
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-300">
            {lang === 'ar' ? 'اللاعب المختلف:' : 'Odd player:'} {playerName(snapshot.players, s.oddPlayerId)} (
            {lang === 'ar' ? String(s.oddWordAr) : String(s.oddWordEn)}) ·{' '}
            {lang === 'ar' ? 'الكلمة المشتركة:' : 'Majority word:'}{' '}
            {lang === 'ar' ? String(s.majorityWordAr) : String(s.majorityWordEn)}
          </div>
        </div>
      )}
    </div>
  );
}

/* 3. DRAW & GUESS */
function DrawGuessBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const strokes = (s.strokes || []) as Array<{ points: Array<{ x: number; y: number }>; color: string; size: number }>;
  const guesses = (s.guesses || []) as Array<{ playerId: string; name: string; text: string; correct: boolean }>;
  const isDrawer = Boolean(s.isDrawer);
  const isHost = snapshot.players.find((p) => p.id === snapshot.playerId)?.role === 'host';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const currentPtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const [color, setColor] = useState('#0EA5E9');
  const [brushSize, setBrushSize] = useState(5);
  const [guessText, setGuessText] = useState('');
  const secs = useCountdown(s.endsAt);

  useAutoExpire(s.phase === 'drawing', s.endsAt, secs, () => onAction('time_expired'));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const st of strokes) {
      if (st.points.length === 0) continue;
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.size;
      ctx.beginPath();
      ctx.moveTo(st.points[0].x, st.points[0].y);
      for (let i = 1; i < st.points.length; i++) {
        ctx.lineTo(st.points[i].x, st.points[i].y);
      }
      ctx.stroke();
    }
  }, [strokes]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer || s.phase !== 'drawing') return;
    drawingRef.current = true;
    currentPtsRef.current = [getCoords(e)];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !isDrawer) return;
    const pt = getCoords(e);
    currentPtsRef.current.push(pt);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && currentPtsRef.current.length >= 2) {
      const prev = currentPtsRef.current[currentPtsRef.current.length - 2];
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handlePointerUp = async () => {
    if (!drawingRef.current || !isDrawer) return;
    drawingRef.current = false;
    if (currentPtsRef.current.length > 0) {
      const pts = [...currentPtsRef.current];
      currentPtsRef.current = [];
      await onAction('draw_stroke', { stroke: { points: pts, color, size: brushSize } });
    }
  };

  const hintLen = lang === 'ar' ? Number(s.wordLengthHintAr || 0) : Number(s.wordLengthHintEn || 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="text-sm font-bold text-slate-900 dark:text-white">
          {s.phase === 'reveal'
            ? `${lang === 'ar' ? 'انتهى الدور! الكلمة كانت:' : 'Round ended! The word was:'} ${
                lang === 'ar' ? s.wordAr : s.wordEn
              }`
            : isDrawer
              ? `${lang === 'ar' ? 'ارسم الكلمة:' : 'Draw:'} ${lang === 'ar' ? s.wordAr : s.wordEn}`
              : `${lang === 'ar' ? 'الرسام:' : 'Drawer:'} ${String(s.drawerName)} · ${
                  lang === 'ar' ? `الكلمة من ${hintLen} أحرف` : `${hintLen} letters`
                }`}
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-sm font-bold text-sky-500">{secs}s</span>
          {isHost && s.phase === 'drawing' && (
            <button
              type="button"
              onClick={() => onAction('end_round')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
            >
              {lang === 'ar' ? 'كشف الكلمة' : 'Reveal Word'}
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-2">
          <canvas
            ref={canvasRef}
            width={640}
            height={400}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full aspect-[16/10] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white touch-none cursor-crosshair"
          />
          {isDrawer && s.phase === 'drawing' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {['#0EA5E9', '#7C3AED', '#0F172A', '#EF4444', '#10B981', '#F59E0B'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      color === c ? 'border-white ring-2 ring-sky-500' : 'border-transparent'
                    }`}
                    aria-label={c}
                  />
                ))}
                <div className="flex items-center gap-1 ms-2">
                  {[3, 6, 11].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBrushSize(sz)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono-tabular cursor-pointer ${
                        brushSize === sz
                          ? 'bg-sky-500 text-white font-bold'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {sz === 3 ? 'S' : sz === 6 ? 'M' : 'L'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAction('undo_stroke')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تراجع' : 'Undo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAction('clear_canvas')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'مسح اللوحة' : 'Clear'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 max-h-[400px]">
          <div className="overflow-y-auto space-y-2 text-xs">
            {guesses.length === 0 && (
              <p className="text-slate-400 text-center py-6">
                {lang === 'ar' ? 'التخمينات المباشرة تظهر هنا...' : 'Live guesses appear here...'}
              </p>
            )}
            {guesses.map((g, i) => (
              <div
                key={i}
                className={`p-2 rounded-lg ${
                  g.correct
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'bg-slate-50 dark:bg-slate-950'
                }`}
              >
                <span className="font-semibold">{g.name}:</span> {g.text}
              </div>
            ))}
          </div>

          {!isDrawer && s.phase === 'drawing' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!guessText.trim()) return;
                await onAction('submit_guess', { text: guessText.trim() });
                setGuessText('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder={lang === 'ar' ? 'خمن الكلمة...' : 'Type your guess...'}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-xl bg-sky-500 text-white cursor-pointer">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/* 4. QUICK ANSWER */
function QuickAnswerBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const q = s.question as {
    qAr: string;
    qEn: string;
    optsAr: string[];
    optsEn: string[];
    correct: number | null;
  };
  const myChoice = s.myChoice as number | null;
  const isHost = snapshot.players.find((p) => p.id === snapshot.playerId)?.role === 'host';
  const secs = useCountdown(s.endsAt);

  useAutoExpire(s.phase === 'question', s.endsAt, secs, () => onAction('time_expired'));

  if (s.phase === 'finished') {
    const ranked = [...snapshot.players].sort((a, b) => b.score - a.score);
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="text-center space-y-1">
          <Trophy className="w-9 h-9 text-amber-500 mx-auto" />
          <h3 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {lang === 'ar' ? 'انتهت جولة الأسئلة!' : 'Trivia Round Complete!'}
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {ranked.map((p, i) => (
            <div key={p.id} className="py-3 flex items-center justify-between text-sm">
              <span className="font-bold text-slate-900 dark:text-white">
                #{i + 1} · {p.displayName}
              </span>
              <span className="font-mono-tabular font-extrabold text-sky-500">{p.score} pts</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const opts = lang === 'ar' ? q.optsAr : q.optsEn;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-500">
        <span>
          {lang === 'ar' ? 'السؤال' : 'Question'} {Number(s.questionIndex) + 1} / {String(s.totalQuestions)} ·{' '}
          {String(s.answeredCount || 0)}/{snapshot.players.length}
        </span>
        <span className="text-sky-500 font-bold text-sm">{secs}s</span>
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {lang === 'ar' ? q.qAr : q.qEn}
        </h3>

        <div className="grid sm:grid-cols-2 gap-3">
          {opts.map((opt, idx) => {
            const isCorrect = q.correct === idx;
            const isMine = myChoice === idx;
            return (
              <button
                key={idx}
                type="button"
                disabled={myChoice !== null || s.phase !== 'question'}
                onClick={() => onAction('submit_answer', { choice: idx })}
                className={`p-4 rounded-xl border text-start font-semibold text-sm transition-all cursor-pointer disabled:cursor-default ${
                  q.correct !== null
                    ? isCorrect
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : isMine
                        ? 'bg-rose-500 text-white border-rose-500'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 opacity-60'
                    : isMine
                      ? 'bg-sky-500 text-white border-sky-500'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-sky-500'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        {isHost && (
          <button
            type="button"
            onClick={() => onAction('next_question')}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
          >
            {s.phase === 'question'
              ? lang === 'ar'
                ? 'كشف الإجابة'
                : 'Reveal Answer'
              : Number(s.questionIndex) + 1 >= Number(s.totalQuestions)
                ? lang === 'ar'
                  ? 'عرض الترتيب النهائي'
                  : 'Show Final Standings'
                : lang === 'ar'
                  ? 'السؤال التالي'
                  : 'Next Question'}
          </button>
        )}
      </div>
    </div>
  );
}

/* 5. DON'T SAY IT */
function DontSayItBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const card = s.card as { targetAr: string; targetEn: string; forbiddenAr: string[]; forbiddenEn: string[] } | null;
  const guesses = (s.guesses || []) as Array<{ name: string; text: string; correct: boolean }>;
  const isHost = snapshot.players.find((p) => p.id === snapshot.playerId)?.role === 'host';
  const [guess, setGuess] = useState('');
  const secs = useCountdown(s.endsAt);

  useAutoExpire(s.phase === 'active', s.endsAt, secs, () => onAction('time_expired'));

  const scoreA = Number(s.teamAScore || 0);
  const scoreB = Number(s.teamBScore || 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-bold">
        <span className="text-sky-500 font-mono-tabular">
          {lang === 'ar' ? 'السماوي:' : 'Sky:'} {scoreA}
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {lang === 'ar' ? 'الشارح:' : 'Explainer:'} {String(s.explainerName || playerName(snapshot.players, s.explainerId))} ·{' '}
          <span className="font-mono-tabular text-sky-500">{secs}s</span>
        </span>
        <span className="text-violet-500 font-mono-tabular">
          {lang === 'ar' ? 'البنفسجي:' : 'Violet:'} {scoreB}
        </span>
      </div>

      {s.phase === 'ended' ? (
        <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
          <Trophy className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="font-display text-xl font-extrabold text-emerald-800 dark:text-emerald-200">
            {scoreA === scoreB
              ? lang === 'ar'
                ? 'تعادل الفريقين!'
                : 'Tie Game!'
              : scoreA > scoreB
                ? lang === 'ar'
                  ? 'فاز الفريق السماوي!'
                  : 'Sky Team Wins!'
                : lang === 'ar'
                  ? 'فاز الفريق البنفسجي!'
                  : 'Violet Team Wins!'}
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-300">
            {lang === 'ar' ? 'المخالفات المسجلة:' : 'Violations:'} {String(s.violations || 0)}
          </div>
        </div>
      ) : card ? (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-center">
          <div className="text-xs font-semibold text-slate-500">
            {s.isExplainer
              ? lang === 'ar'
                ? 'أنت الشارح — اشرح هذه الكلمة لفريقك دون نطق الكلمات الحمراء:'
                : 'Explain this word to your team without saying the forbidden words:'
              : lang === 'ar'
                ? 'أنت مراقب من الفريق المنافس — راقب الكلمات المحظورة:'
                : 'Watcher mode — buzz if the explainer says a forbidden word:'}
          </div>
          <div className="font-display text-3xl font-extrabold text-sky-600 dark:text-sky-400">
            {lang === 'ar' ? card.targetAr : card.targetEn}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {(lang === 'ar' ? card.forbiddenAr : card.forbiddenEn).map((fw) => (
              <div
                key={fw}
                className="py-2 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300"
              >
                {fw}
              </div>
            ))}
          </div>

          <div className="flex justify-center gap-3 pt-2">
            {Boolean(s.isExplainer) && (
              <button
                type="button"
                onClick={() => onAction('skip_card')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'تخطي البطاقة' : 'Skip Card'}</span>
              </button>
            )}
            {Boolean(s.isWatcher) && (
              <button
                type="button"
                onClick={() => onAction('buzz_violation')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'مخالفة! نطق كلمة محظورة' : 'Buzzer! Forbidden Word'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="text-sm font-semibold text-center text-slate-600 dark:text-slate-300">
            {lang === 'ar' ? 'حاول تخمين الكلمة من شرح زميلك!' : 'Guess the target word from your teammate!'}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!guess.trim()) return;
              await onAction('submit_guess', { text: guess.trim() });
              setGuess('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder={lang === 'ar' ? 'اكتب تخمينك...' : 'Type your guess...'}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
            />
            <button type="submit" className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 cursor-pointer">
              {lang === 'ar' ? 'تخمين' : 'Guess'}
            </button>
          </form>
        </div>
      )}

      {guesses.length > 0 && (
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5 max-h-40 overflow-y-auto text-xs">
          {guesses.map((g, i) => (
            <div key={i} className={g.correct ? 'text-emerald-500 font-bold' : 'text-slate-500'}>
              {g.name}: {g.text}
            </div>
          ))}
        </div>
      )}

      {isHost && s.phase === 'active' && (
        <button
          type="button"
          onClick={() => onAction('end_round')}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 cursor-pointer"
        >
          {lang === 'ar' ? 'إنهاء الجولة' : 'End Round'}
        </button>
      )}
    </div>
  );
}

/* 6. WHO'S THE LIAR */
function WhosTheLiarBoard({ lang, snapshot, onAction }: Omit<BoardProps, 'playerToken'>) {
  const s = snapshot.gameState as Record<string, unknown>;
  const clues = (s.clues || {}) as Record<string, string>;
  const votes = (s.votes || {}) as Record<string, string>;
  const isLiar = Boolean(s.isLiar);
  const isHost = snapshot.players.find((p) => p.id === snapshot.playerId)?.role === 'host';
  const [clue, setClue] = useState('');
  const [liarGuess, setLiarGuess] = useState('');
  const secs = useCountdown(s.endsAt);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-500">
        <span>
          {s.phase === 'clues'
            ? lang === 'ar'
              ? `التلميحات: ${Object.keys(clues).length}/${snapshot.players.length}`
              : `Clues: ${Object.keys(clues).length}/${snapshot.players.length}`
            : s.phase === 'voting'
              ? lang === 'ar'
                ? `الاتهامات: ${Object.keys(votes).length}/${snapshot.players.length}`
                : `Votes: ${Object.keys(votes).length}/${snapshot.players.length}`
              : s.phase === 'liar_guess'
                ? lang === 'ar'
                  ? 'انكشف الكذاب! فرصة التخمين الأخيرة'
                  : 'Liar caught! Final guess'
                : lang === 'ar'
                  ? 'انتهت الجولة'
                  : 'Round Complete'}
        </span>
        <span className="text-sky-500 font-bold text-sm">{secs}s</span>
      </div>

      <div className="p-5 rounded-2xl bg-gradient-to-br from-violet-600/15 to-sky-500/15 border border-violet-500/30 text-center space-y-1.5">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {lang === 'ar' ? `التصنيف: ${s.categoryAr}` : `Category: ${s.categoryEn}`}
        </div>
        {isLiar ? (
          <div className="font-display text-xl sm:text-2xl font-extrabold text-amber-500">
            {lang === 'ar' ? 'أنت الكذاب! حاول التمويه ومعرفة الكلمة.' : 'You are the Liar! Bluff and blend in.'}
          </div>
        ) : (
          <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {lang === 'ar' ? String(s.secretWordAr) : String(s.secretWordEn)}
          </div>
        )}
      </div>

      {s.phase === 'clues' && !clues[snapshot.playerId] && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!clue.trim()) return;
            await onAction('submit_clue', { text: clue.trim() });
            setClue('');
          }}
          className="flex gap-2.5"
        >
          <input
            type="text"
            required
            value={clue}
            onChange={(e) => setClue(e.target.value)}
            placeholder={lang === 'ar' ? 'اكتب تلميحاً عن الكلمة...' : 'Write a clue...'}
            className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          />
          <button type="submit" className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-500 cursor-pointer">
            {lang === 'ar' ? 'إرسال' : 'Send'}
          </button>
        </form>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {snapshot.players.map((p) => (
          <div
            key={p.id}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">{p.displayName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {clues[p.id] ? `"${clues[p.id]}"` : lang === 'ar' ? 'ينتظر التلميح' : 'Pending clue'}
              </div>
              {s.phase === 'reveal' && votes[p.id] && (
                <div className="text-[11px] text-violet-500 mt-1">
                  {lang === 'ar' ? 'اتهم:' : 'Accused:'} {playerName(snapshot.players, votes[p.id])}
                </div>
              )}
            </div>
            {s.phase === 'voting' && p.id !== snapshot.playerId && !votes[snapshot.playerId] && (
              <button
                type="button"
                onClick={() => onAction('cast_vote', { targetId: p.id })}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-violet-600 cursor-pointer"
              >
                {lang === 'ar' ? 'اتهام' : 'Accuse'}
              </button>
            )}
          </div>
        ))}
      </div>

      {isHost && s.phase !== 'reveal' && (
        <button
          type="button"
          onClick={() => onAction('advance_phase')}
          className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 dark:bg-slate-800 cursor-pointer"
        >
          {s.phase === 'clues'
            ? lang === 'ar'
              ? 'الانتقال للتصويت الآن'
              : 'Move to Voting'
            : lang === 'ar'
              ? 'إعلان النتيجة الآن'
              : 'Reveal Result'}
        </button>
      )}

      {s.phase === 'liar_guess' && isLiar && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!liarGuess.trim()) return;
            await onAction('liar_guess_word', { word: liarGuess.trim() });
          }}
          className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3"
        >
          <div className="text-sm font-bold text-amber-800 dark:text-amber-200">
            {lang === 'ar'
              ? 'تم كشفك! خمّن الكلمة السرية الآن للفوز:'
              : 'You were caught! Guess the secret word to steal the win:'}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={liarGuess}
              onChange={(e) => setLiarGuess(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 text-white cursor-pointer">
              {lang === 'ar' ? 'تخمين' : 'Guess'}
            </button>
          </div>
        </form>
      )}

      {s.phase === 'reveal' && (
        <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
            <Check className="w-4 h-4" />
            <span>
              {lang === 'ar' ? 'الكذاب كان:' : 'The Liar was:'} {playerName(snapshot.players, s.liarPlayerId)}
            </span>
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-300">
            {lang === 'ar' ? 'الكلمة السرية:' : 'Secret word:'}{' '}
            {lang === 'ar' ? String(s.secretWordAr) : String(s.secretWordEn)}
            {s.liarGuess ? ` · ${lang === 'ar' ? 'تخمين الكذاب:' : 'Liar guess:'} ${String(s.liarGuess)}` : ''}
          </div>
        </div>
      )}
    </div>
  );
}

/* External Signed Iframe Bridge */
function ExternalSignedGameFrame({
  lang,
  inviteCode,
  playerToken,
  gameUrl,
  integrationVerified,
  versionBump = 1,
}: {
  lang: Lang;
  inviteCode: string;
  playerToken: string;
  gameUrl: string;
  integrationVerified: boolean;
  versionBump?: number;
}) {
  const [launchUrl, setLaunchUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [localReload, setLocalReload] = useState(0);

  useEffect(() => {
    if (!integrationVerified) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ launchToken: string; versionBump?: number }>(
          `/api/rooms/${inviteCode}/launch-token`,
          {
            method: 'POST',
            playerToken,
          }
        );
        if (!active) return;
        const ver = res.versionBump || versionBump || 1;
        const sep = gameUrl.includes('?') ? '&' : '?';
        const cacheTag = `${ver}${localReload > 0 ? `.${localReload}` : ''}`;
        setLaunchUrl(
          `${gameUrl}${sep}zamo_token=${encodeURIComponent(res.launchToken)}&room=${inviteCode}&zamo_v=${encodeURIComponent(cacheTag)}`
        );
      } catch {
        if (active) setError(lang === 'ar' ? 'تعذر إصدار رمز الدخول المؤقت.' : 'Failed to issue launch token.');
      }
    })();
    return () => {
      active = false;
    };
  }, [gameUrl, integrationVerified, inviteCode, lang, playerToken, versionBump, localReload]);

  if (!integrationVerified) {
    return (
      <div className="p-6 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2 text-sm">
        <div className="font-bold text-amber-900 dark:text-amber-200">
          {lang === 'ar'
            ? 'لعبة خارجية — التكامل قيد التحقق'
            : 'External Game — Integration Pending Handshake'}
        </div>
        <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          {lang === 'ar'
            ? 'تمت إضافة هذه اللعبة كرابط خارجي، ويجب ربطها بواجهة ZAMO SDK والتحقق من توقيع الرمز المؤقت قبل تفعيل اللعب.'
            : 'This external game URL must verify ZAMO signed launch tokens via /api/integration/verify-token before launch.'}
        </p>
      </div>
    );
  }

  if (error) return <div className="p-4 text-sm text-rose-500">{error}</div>;
  if (!launchUrl) return <div className="p-6 text-sm text-slate-500">...</div>;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
        <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
          {lang === 'ar' ? `إصدار اللعبة: v${versionBump}` : `Version: v${versionBump}`}
        </span>
        <button
          type="button"
          onClick={() => setLocalReload((n) => n + 1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تحديث الشاشة الآن' : 'Reload Latest'}</span>
        </button>
      </div>
      <iframe
        key={`${inviteCode}-${versionBump}-${localReload}`}
        src={launchUrl}
        title="ZAMO External Game"
        sandbox="allow-scripts allow-same-origin allow-forms"
        className="w-full h-[540px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"
      />
    </div>
  );
}
