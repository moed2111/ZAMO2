import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Lock,
  LogOut,
  Monitor,
  Play,
  RefreshCw,
  Settings,
  UserX,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { AdsenseConfig, Lang, RoomSnapshot, SponsorAd, User } from '../types';
import { copy, tError } from '../i18n';
import { ApiError, apiFetch } from '../lib/api';
import { PlayerAvatar } from './Avatars';
import { GameBoardDispatcher } from './games/AllGameBoards';
import { GoogleAdSlot, SponsorAdBanner } from './AdsAndWelcomeModal';

interface RoomLobbyAndPlayProps {
  lang: Lang;
  inviteCode: string;
  user: User | null;
  adsense?: AdsenseConfig;
  sponsorAds?: SponsorAd[];
  initialSnapshot?: RoomSnapshot | null;
  initialPlayerToken?: string | null;
  onExitRoom: () => void;
}

interface LookupRoomInfo {
  id: string;
  name: string;
  inviteCode: string;
  maxPlayers: number;
  hasPassword: boolean;
  status: string;
  playerCount: number;
  game: {
    id: string;
    titleAr: string;
    titleEn: string;
    minPlayers: number;
  };
}

export function RoomLobbyAndPlay({
  lang,
  inviteCode,
  user,
  adsense,
  sponsorAds = [],
  initialSnapshot = null,
  initialPlayerToken = null,
  onExitRoom,
}: RoomLobbyAndPlayProps) {
  const roomLobbySponsors = sponsorAds.filter((a) => a.enabled && a.placements.includes('room_lobby'));
  const t = copy[lang];
  const storageKey = `zamo_room_token_${inviteCode.toUpperCase()}`;

  const [playerToken, setPlayerToken] = useState<string | null>(() => {
    if (initialPlayerToken) return initialPlayerToken;
    try {
      return sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(initialSnapshot);
  const [lookup, setLookup] = useState<LookupRoomInfo | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [joinName, setJoinName] = useState(user?.display_name || '');
  const [joinPassword, setJoinPassword] = useState('');
  const [joining, setJoining] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [wsConnected, setWsConnected] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [editMaxPlayers, setEditMaxPlayers] = useState(8);
  const [editDuration, setEditDuration] = useState(60);
  const [tvScreenCode, setTvScreenCode] = useState('');
  const [tvLinkMsg, setTvLinkMsg] = useState('');
  const [tvLinkErr, setTvLinkErr] = useState('');
  const [copiedDisplayLink, setCopiedDisplayLink] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (initialPlayerToken) {
      try {
        sessionStorage.setItem(storageKey, initialPlayerToken);
      } catch {
        // Ignore storage restrictions
      }
    }
  }, [initialPlayerToken, storageKey]);

  const fetchStateOrLookup = useCallback(async () => {
    setLookupError('');
    if (playerToken) {
      try {
        const res = await apiFetch<RoomSnapshot>(`/api/rooms/${inviteCode}/state`, {
          playerToken,
        });
        setSnapshot(res);
        setEditMaxPlayers(res.room.maxPlayers);
        setEditDuration(res.room.settings.roundDurationSec || res.room.game.roundDurationSec);
        return;
      } catch {
        setPlayerToken(null);
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore
        }
      }
    }

    try {
      const res = await apiFetch<{ room: LookupRoomInfo }>(`/api/rooms/lookup/${inviteCode}`);
      setLookup(res.room);
    } catch (err) {
      if (err instanceof ApiError) {
        setLookupError(tError(lang, err.code));
      } else {
        setLookupError(tError(lang, undefined));
      }
    }
  }, [inviteCode, lang, playerToken, storageKey]);

  useEffect(() => {
    if (!snapshot) {
      fetchStateOrLookup();
    }
  }, [snapshot, fetchStateOrLookup]);

  // Real-time WebSocket connection with automatic reconnect recovery
  useEffect(() => {
    if (!playerToken || !snapshot) return;

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws?inviteCode=${encodeURIComponent(
        inviteCode
      )}&playerToken=${encodeURIComponent(playerToken)}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'request_sync' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as { type: string } & Partial<RoomSnapshot>;
          if (msg.type === 'kicked') {
            setLookupError(tError(lang, 'PLAYER_KICKED'));
            setSnapshot(null);
            setPlayerToken(null);
            try {
              sessionStorage.removeItem(storageKey);
            } catch {
              // Ignore
            }
            return;
          }
          if (msg.type === 'room_closed') {
            setLookupError(tError(lang, 'ROOM_CLOSED'));
            setSnapshot(null);
            setPlayerToken(null);
            try {
              sessionStorage.removeItem(storageKey);
            } catch {
              // Ignore
            }
            return;
          }
          if (msg.room && msg.players) {
            setSnapshot((prev) => ({
              playerId: prev?.playerId || msg.playerId || '',
              room: msg.room!,
              players: msg.players!,
              session: msg.session ?? null,
              gameState: msg.gameState ?? null,
            }));
          }
        } catch {
          // Ignore malformed WS message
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
    const heartbeat = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);

    return () => {
      cancelled = true;
      clearInterval(heartbeat);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [inviteCode, lang, playerToken, snapshot?.room.id, storageKey]);

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setLookupError('');
    try {
      const res = await apiFetch<RoomSnapshot & { playerToken: string }>(`/api/rooms/${inviteCode}/join`, {
        method: 'POST',
        body: JSON.stringify({
          displayName: joinName,
          password: joinPassword,
          existingPlayerToken: playerToken,
        }),
      });
      setPlayerToken(res.playerToken);
      try {
        sessionStorage.setItem(storageKey, res.playerToken);
      } catch {
        // Ignore
      }
      setSnapshot(res);
    } catch (err) {
      if (err instanceof ApiError) setLookupError(tError(lang, err.code));
      else setLookupError(tError(lang, undefined));
    } finally {
      setJoining(false);
    }
  };

  const handleAction = async (type: string, payload?: Record<string, unknown>) => {
    if (!playerToken) return;
    setActionError('');
    try {
      const res = await apiFetch<Partial<RoomSnapshot> & { ok?: boolean }>(`/api/rooms/${inviteCode}/action`, {
        method: 'POST',
        playerToken,
        body: JSON.stringify({ type, payload }),
      });
      if (type === 'leave_room' || type === 'close_room') {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore
        }
        onExitRoom();
        return;
      }
      if (res.room && res.players) {
        setSnapshot((prev) => ({
          playerId: prev?.playerId || res.playerId || '',
          room: res.room!,
          players: res.players!,
          session: res.session ?? null,
          gameState: res.gameState ?? null,
        }));
      }
    } catch (err) {
      if (err instanceof ApiError) setActionError(tError(lang, err.code));
    }
  };

  const handleCopy = async (kind: 'code' | 'link') => {
    const val = kind === 'code' ? inviteCode : `${window.location.origin}/?room=${inviteCode}`;
    await navigator.clipboard.writeText(val);
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1800);
  };

  // Join Screen if not yet inside room
  if (!snapshot) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">{t.room.joinTitle}</h1>
            <p className="text-xs font-mono-tabular text-sky-500 font-bold">{inviteCode}</p>
          </div>

          {lookupError && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
              {lookupError}
            </div>
          )}

          {lookup && (
            <>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">{lookup.name}</div>
                <div className="text-xs text-slate-500">
                  {lang === 'ar' ? lookup.game.titleAr : lookup.game.titleEn} ·{' '}
                  <span className="font-mono-tabular">
                    {lookup.playerCount}/{lookup.maxPlayers}
                  </span>
                </div>
              </div>

              <form onSubmit={handleJoinRoom} className="space-y-4">
                {!user && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.room.enterName}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={32}
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                    />
                  </div>
                )}

                {lookup.hasPassword && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        {t.room.enterPass}
                      </span>
                    </label>
                    <input
                      type="password"
                      required
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joining}
                  className="w-full py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  {joining ? '...' : t.room.joinBtn}
                </button>
              </form>
            </>
          )}

          <button
            type="button"
            onClick={onExitRoom}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {lang === 'ar' ? 'العودة للرئيسية' : 'Back to Home'}
          </button>
        </div>
      </div>
    );
  }

  const me = snapshot.players.find((p) => p.id === snapshot.playerId);
  const isHost = me?.role === 'host';
  const roomStatusLabel = t.room[snapshot.room.status];
  const isLettersGame = snapshot.room.gameId === 'zamo-letters';
  const isScrambleGame = snapshot.room.gameId === 'scrambled-word';
  const scrambleMode = snapshot.room.settings?.mode === 'solo' ? 'solo' : 'group';
  const lettersMode = snapshot.room.settings?.gameMode === 'player_mode' ? 'player_mode' : 'host_mode';
  const teamALabel =
    isLettersGame && snapshot.room.settings?.teamAName ? snapshot.room.settings.teamAName : t.room.teamA;
  const teamBLabel =
    isLettersGame && snapshot.room.settings?.teamBName ? snapshot.room.settings.teamBName : t.room.teamB;
  const top10Mode =
    snapshot.room.gameId === 'top-10'
      ? snapshot.room.settings?.mode || (snapshot.players.length <= 1 ? 'solo' : 'team')
      : null;
  const isTeamGame =
    snapshot.room.gameId === 'zamo-words' ||
    snapshot.room.gameId === 'dont-say-it' ||
    isLettersGame ||
    (snapshot.room.gameId === 'top-10' && top10Mode === 'team');

  const displayPairUrl = `${window.location.origin}/?display=${encodeURIComponent(
    inviteCode
  )}&pair=${encodeURIComponent(snapshot.room.settings?.pairingCode || '')}`;

  const handleLinkTvScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerToken || !tvScreenCode.trim()) return;
    setTvLinkErr('');
    setTvLinkMsg('');
    try {
      await apiFetch(`/api/rooms/${inviteCode}/display-link-screen`, {
        method: 'POST',
        playerToken,
        body: JSON.stringify({ screenCode: tvScreenCode.trim() }),
      });
      setTvScreenCode('');
      setTvLinkMsg(lang === 'ar' ? 'تم ربط شاشة العرض بالمسابقة بنجاح!' : 'Display screen paired successfully!');
    } catch (err) {
      if (err instanceof ApiError) setTvLinkErr(tError(lang, err.code));
      else setTvLinkErr(tError(lang, undefined));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {!wsConnected && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-200">
          <span className="inline-flex items-center gap-2">
            <WifiOff className="w-4 h-4" />
            {lang === 'ar' ? 'الاتصال ضعيف — جاري استعادة المزامنة...' : 'Weak connection — reconnecting...'}
          </span>
          <button type="button" onClick={fetchStateOrLookup} className="underline cursor-pointer">
            {lang === 'ar' ? 'تحديث الآن' : 'Sync now'}
          </button>
        </div>
      )}

      {/* Room Top Bar */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="text-sky-600 dark:text-sky-400">
              {lang === 'ar' ? snapshot.room.game.titleAr : snapshot.room.game.titleEn}
            </span>
            <span aria-hidden="true">·</span>
            <span>{roomStatusLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {snapshot.players.length}/{snapshot.room.maxPlayers}
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {snapshot.room.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleCopy('code')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono-tabular font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            {copiedType === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{inviteCode}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('link')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{copiedType === 'link' ? t.room.copied : t.room.copyLink}</span>
          </button>

          {isHost && (
            <>
              <button
                type="button"
                onClick={() => setShowSettings(!showSettings)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
              {snapshot.room.status === 'waiting' && (
                <button
                  type="button"
                  onClick={() => handleAction('start_round')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t.room.startRound}</span>
                </button>
              )}
              {(snapshot.room.status === 'playing' || snapshot.room.status === 'round_ended') && (
                <button
                  type="button"
                  onClick={() => handleAction('restart_round')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.room.restartRound}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleAction('close_room')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>{t.room.closeRoom}</span>
              </button>
            </>
          )}

          {!isHost && (
            <button
              type="button"
              onClick={() => handleAction('leave_room')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.room.leaveRoom}</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
          {actionError}
        </div>
      )}

      {showSettings && isHost && (
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{t.room.maxPlayers}</label>
            <input
              type="number"
              min={snapshot.room.game.minPlayers}
              max={snapshot.room.game.maxPlayers}
              value={editMaxPlayers}
              onChange={(e) => setEditMaxPlayers(Number(e.target.value))}
              className="w-28 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              {lang === 'ar' ? 'مدة الجولة (ثانية)' : 'Round Duration (s)'}
            </label>
            <input
              type="number"
              min={isLettersGame ? 10 : 20}
              max={300}
              value={editDuration}
              onChange={(e) => setEditDuration(Number(e.target.value))}
              className="w-32 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono-tabular"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              await handleAction('update_settings', { maxPlayers: editMaxPlayers, roundDurationSec: editDuration });
              setShowSettings(false);
            }}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 cursor-pointer"
          >
            {lang === 'ar' ? 'حفظ الإعدادات' : 'Save Settings'}
          </button>
        </div>
      )}

      {/* Main Layout: Sidebar Roster + Active Game Area */}
      <div className="grid lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {t.room.playersTitle}
              </h2>
              {isTeamGame && snapshot.room.status === 'waiting' && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => handleAction('switch_team', { team: 'A' })}
                    className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                      me?.team === 'A' ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    {isLettersGame ? teamALabel.slice(0, 12) : 'A'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction('switch_team', { team: 'B' })}
                    className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                      me?.team === 'B' ? 'bg-violet-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    {isLettersGame ? teamBLabel.slice(0, 12) : 'B'}
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {snapshot.players.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar avatarId={p.avatarId} name={p.displayName} size={36} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white truncate">
                        <span>{p.displayName}</span>
                        {p.role === 'host' && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        {p.score} pts {isTeamGame && p.team ? `· ${p.team === 'A' ? teamALabel : teamBLabel}` : ''}
                      </div>
                    </div>
                  </div>

                  {isHost && p.id !== snapshot.playerId && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title={t.room.makeHost}
                        onClick={() => handleAction('transfer_host', { targetPlayerId: p.id })}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={t.room.kick}
                        onClick={() => handleAction('kick_player', { targetPlayerId: p.id })}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>

        <main className="lg:col-span-8">
          {snapshot.room.status === 'waiting' ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-5">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? 'بانتظار بدء الجولة من صاحب الغرفة' : 'Waiting for Host to Start'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {lang === 'ar'
                  ? `شارك رمز الدعوة (${inviteCode}) أو الرابط مع أصدقائك. الحد الأدنى لبدء هذه اللعبة: ${
                      isLettersGame
                        ? lettersMode === 'player_mode'
                          ? '2 لاعبين'
                          : '1 (المقدّم يكفي للبدء)'
                        : isScrambleGame
                          ? scrambleMode === 'solo'
                            ? '1 (جاهز للبدء فوراً)'
                            : '2 لاعبين'
                          : snapshot.room.gameId === 'top-10' && top10Mode === 'team'
                            ? '2 لاعبين'
                            : `${snapshot.room.game.minPlayers} ${
                                snapshot.room.gameId === 'top-10' && top10Mode === 'solo' ? 'لاعب' : 'لاعبين'
                              }`
                    }.`
                  : `Share invite code (${inviteCode}) or invite link with friends. Minimum players to start: ${
                      isLettersGame
                        ? lettersMode === 'player_mode'
                          ? 2
                          : '1 (Host ready)'
                        : isScrambleGame
                          ? scrambleMode === 'solo'
                            ? '1 (Ready to start)'
                            : 2
                          : snapshot.room.gameId === 'top-10' && top10Mode === 'team'
                            ? 2
                            : snapshot.room.game.minPlayers
                    }.`}
              </p>

              {isScrambleGame && isHost && (
                <div className="max-w-lg mx-auto p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-start">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 text-center">
                    {lang === 'ar' ? 'إعدادات كلمة ملخبطة قبل البدء' : 'Scrambled Word Settings'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAction('update_settings', { mode: 'group' })}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        scrambleMode === 'group'
                          ? 'bg-sky-500 text-white border-sky-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'جماعي (الأسرع يفوز)' : 'Group Speed Race'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction('update_settings', { mode: 'solo' })}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        scrambleMode === 'solo'
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'فردي / مقدّم (مؤقت + فرق)' : 'Solo / Host Mode'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                    <span className="text-slate-500">{lang === 'ar' ? 'الكلمات:' : 'Words:'}</span>
                    {[6, 9, 12, 15].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => handleAction('update_settings', { totalWords: cnt })}
                        className={`px-2.5 py-1 rounded-lg font-mono-tabular font-bold border cursor-pointer ${
                          Number(snapshot.room.settings?.totalWords || 9) === cnt
                            ? 'bg-sky-500 text-white border-sky-500'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500">{lang === 'ar' ? 'المؤقت:' : 'Timer:'}</span>
                    {[15, 20, 25, 30, 45].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => handleAction('update_settings', { roundDurationSec: sec })}
                        className={`px-2 py-1 rounded-lg font-mono-tabular font-bold border cursor-pointer ${
                          Number(snapshot.room.settings?.roundDurationSec || 25) === sec
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isLettersGame && isHost && (
                <div className="max-w-xl mx-auto space-y-4 text-start">
                  {/* Dual-Screen TV Pairing Card */}
                  <div className="p-4 rounded-2xl bg-sky-500/8 border border-sky-500/25 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400">
                        <Monitor className="w-4 h-4" />
                        <span>{lang === 'ar' ? 'شاشة العرض الكبيرة (التلفزيون / البروجكتر)' : 'TV / Projector Display Screen'}</span>
                      </div>
                      <span className="text-xs font-mono-tabular font-bold text-slate-700 dark:text-slate-200">
                        {lang === 'ar' ? 'رمز الربط:' : 'Pair Code:'}{' '}
                        <span className="text-sky-600 dark:text-sky-400">{snapshot.room.settings?.pairingCode || '—'}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={displayPairUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600"
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'فتح شاشة العرض' : 'Open Display Screen'}</span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(displayPairUrl);
                          setCopiedDisplayLink(true);
                          setTimeout(() => setCopiedDisplayLink(false), 1800);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        {copiedDisplayLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedDisplayLink ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : (lang === 'ar' ? 'نسخ رابط العرض' : 'Copy Display Link')}</span>
                      </button>
                    </div>

                    <form onSubmit={handleLinkTvScreen} className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={tvScreenCode}
                        onChange={(e) => setTvScreenCode(e.target.value.toUpperCase())}
                        placeholder={lang === 'ar' ? 'أو أدخل رمز الشاشة الظاهر على التلفزيون (6 أرقام)' : 'Or enter 6-digit code shown on TV'}
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 cursor-pointer"
                      >
                        {lang === 'ar' ? 'ربط الشاشة' : 'Pair TV'}
                      </button>
                    </form>
                    {tvLinkMsg && <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{tvLinkMsg}</div>}
                    {tvLinkErr && <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">{tvLinkErr}</div>}
                  </div>

                  {/* Pre-Game Mode & Match Settings */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        {lang === 'ar' ? 'إعدادات حروف ZAMO قبل البدء' : 'ZAMO Letters Match Settings'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {lang === 'ar' ? 'النمط يُثبّت عند بدء المسابقة' : 'Mode locks once started'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleAction('update_settings', { gameMode: 'host_mode' })}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                          lettersMode === 'host_mode'
                            ? 'bg-sky-500 text-white border-sky-500'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lang === 'ar' ? 'نمط المقدّم (جماعي)' : 'Host Mode (TV)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction('update_settings', { gameMode: 'player_mode' })}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                          lettersMode === 'player_mode'
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {lang === 'ar' ? 'اللعب عبر الأجهزة' : 'Player Devices Mode'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-500">{lang === 'ar' ? 'المؤقت:' : 'Timer:'}</span>
                      {[10, 15, 20, 30, 45, 60].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => handleAction('update_settings', { roundDurationSec: sec })}
                          className={`px-2.5 py-1 rounded-lg font-mono-tabular font-bold border cursor-pointer ${
                            Number(snapshot.room.settings?.roundDurationSec || 30) === sec
                              ? 'bg-sky-500 text-white border-sky-500'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-500">{lang === 'ar' ? 'شرط الفوز:' : 'Win:'}</span>
                      {(
                        [
                          ['both', lang === 'ar' ? 'مسار أو نقاط' : 'Both'],
                          ['path', lang === 'ar' ? 'مسار متصل' : 'Path'],
                          ['points', lang === 'ar' ? 'نقاط' : 'Points'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handleAction('update_settings', { winCondition: k })}
                          className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                            (snapshot.room.settings?.winCondition || 'both') === k
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {snapshot.room.gameId === 'top-10' && isHost && (
                <div className="max-w-md mx-auto p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-start">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 text-center">
                    {lang === 'ar' ? 'إعدادات تحدي توب 10 قبل البدء' : 'Top 10 Mode & Questions'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAction('update_settings', { mode: 'team' })}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        top10Mode === 'team'
                          ? 'bg-sky-500 text-white border-sky-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'جماعي — فريقين (فاميلي فيود)' : 'Team Battle (Family Feud)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction('update_settings', { mode: 'solo' })}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                        top10Mode === 'solo'
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'ar' ? 'فردي (تحدي شخصي)' : 'Solo Challenge'}
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xs">
                    <span className="text-slate-500">{lang === 'ar' ? 'عدد الأسئلة:' : 'Questions:'}</span>
                    {[3, 5, 7, 10].map((cnt) => {
                      const activeCnt = Number(snapshot.room.settings?.questionCount || 5) === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => handleAction('update_settings', { questionCount: cnt })}
                          className={`px-2.5 py-1 rounded-lg font-mono-tabular font-bold border cursor-pointer ${
                            activeCnt
                              ? 'bg-sky-500 text-white border-sky-500'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {cnt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => handleAction('start_round')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>{t.room.startRound}</span>
                </button>
              )}
            </div>
          ) : (
            <GameBoardDispatcher
              lang={lang}
              snapshot={snapshot}
              onAction={handleAction}
              playerToken={playerToken || ''}
            />
          )}
        </main>
      </div>

      {roomLobbySponsors.length > 0 && (
        <div className="space-y-3">
          {roomLobbySponsors.map((ad) => (
            <SponsorAdBanner key={ad.id} lang={lang} ad={ad} variant="compact" />
          ))}
        </div>
      )}

      {adsense?.enabled && adsense?.roomSlot && (
        <GoogleAdSlot adsense={adsense} slotId={adsense.roomSlot} lang={lang} variant="compact" />
      )}
    </div>
  );
}
