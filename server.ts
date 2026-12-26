import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import 'dotenv/config';

import { getDb } from './server/db.ts';
import {
  checkRateLimit,
  clearRateLimit,
  generateId,
  generateInviteCode,
  getGameSigningSecret,
  getSessionSecret,
  hashPassword,
  logAudit,
  normalizeEmail,
  recordRateLimitFailure,
  sha256,
  signToken,
  validateSafeUrl,
  verifyPassword,
  verifyToken,
  type SignedPayload,
} from './server/security.ts';
import {
  createMoyasarInvoice,
  fetchMoyasarPaymentFromGateway,
  getPaymentGatewayStatus,
  verifyAndFulfillOrder,
  verifyBankWebhookSignature,
  verifyMoyasarWebhookSignature,
} from './server/payments.ts';
import {
  applyGameAction,
  createInitialGameState,
  persistRoundResults,
  sanitizeStateForDisplay,
  sanitizeStateForPlayer,
  type PlayerRow,
} from './server/gameEngine.ts';
import { TOP_10_POINTS_BY_DIFFICULTY } from './server/top10Bank.ts';
import type { Top10Difficulty } from './server/top10Bank.ts';
import {
  ARABIC_LETTERS,
  LETTERS_CATEGORIES,
  normalizeArabicLetter,
  type LettersCategory,
  type LettersDifficulty,
  type LettersQuestion,
} from './server/lettersBank/index.ts';
import {
  exportLettersToCsv,
  exportLettersToXlsx,
  findDuplicateLettersQuestions,
  normalizeParsedLettersRecords,
  parseCsvRecords,
  parseXlsxRecords,
} from './server/lettersCsvXlsx.ts';
import { isMailerConfigured, sendTransactionalEmail } from './server/mailer.ts';

interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  avatar_id: string;
  avatar_url: string;
  email_verified: number;
  status: string;
  free_game_claimed: number;
  isAdmin: boolean;
  adminRole: string | null;
}

interface AuthedRequest extends Request {
  user?: AuthUser | null;
  rawBody?: Buffer;
}

interface RoomSocketClient {
  ws: WebSocket;
  playerId: string;
  roomId: string;
}

interface DisplaySocketClient {
  ws: WebSocket;
  roomId: string;
}

const PORT = Number(process.env.PORT || 3000);
const db = getDb();

const roomSockets = new Map<string, Set<RoomSocketClient>>();
const displaySockets = new Map<string, Set<DisplaySocketClient>>();
const pendingDisplays = new Map<string, { ws: WebSocket; screenCode: string; createdAt: number }>();

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getUserById(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.avatar_id, u.avatar_url,
              u.email_verified, u.status, u.free_game_claimed,
              a.role as admin_role
       FROM users u
       LEFT JOIN admin_users a ON a.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        display_name: string;
        avatar_id: string;
        avatar_url: string;
        email_verified: number;
        status: string;
        free_game_claimed: number;
        admin_role: string | null;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    display_name: row.display_name,
    avatar_id: row.avatar_id,
    avatar_url: row.avatar_url || '',
    email_verified: row.email_verified,
    status: row.status,
    free_game_claimed: row.free_game_claimed,
    isAdmin: Boolean(row.admin_role),
    adminRole: row.admin_role || null,
  };
}

function extractSessionUser(req: AuthedRequest): AuthUser | null {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies.zamo_session || '';
  }
  if (!token) return null;
  const decoded = verifyToken<{ sub: string; iat: number; exp: number }>(token, getSessionSecret());
  if (!decoded || !decoded.sub) return null;
  const user = getUserById(decoded.sub);
  if (!user || user.status !== 'active') return null;
  return user;
}

function setSessionCookie(res: Response, token: string): void {
  const isHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https'));
  const parts = [
    `zamo_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response): void {
  const isHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https'));
  const parts = [
    'zamo_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function setBetaAccessCookie(res: Response, token: string): void {
  const isHttps = process.env.NODE_ENV === 'production' || Boolean(process.env.APP_URL?.startsWith('https'));
  const parts = [
    `zamo_beta_access=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${30 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function attachAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  req.user = extractSessionUser(req);
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Authentication required' });
    return;
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Authentication required' });
    return;
  }
  if (!req.user.isAdmin) {
    res.status(403).json({ error: 'ADMIN_REQUIRED', message: 'Owner or admin access required' });
    return;
  }
  next();
}

function csrfCheck(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (req.path.startsWith('/api/webhooks/') || req.path === '/api/integration/verify-token') {
    next();
    return;
  }
  const hasCookie = Boolean(req.headers.cookie?.includes('zamo_session='));
  const hasAuthHeader = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (hasCookie && !hasAuthHeader) {
    const requestedWith = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const originMatches = origin && host && origin.includes(String(host));
    if (requestedWith !== 'ZAMO-Client' && !originMatches) {
      res.status(403).json({ error: 'CSRF_BLOCKED', message: 'Missing CSRF header' });
      return;
    }
  }
  next();
}

function getRoomSnapshotForPlayer(roomId: string, playerId: string | null) {
  const room = db
    .prepare(
      `SELECT r.id, r.game_id, r.host_user_id, r.name, r.invite_code, r.max_players,
              r.has_password, r.status, r.settings_json, r.created_at, r.closed_at,
              g.title_ar as game_title_ar, g.title_en as game_title_en,
              g.min_players, g.max_players as game_max_players, g.round_duration_sec,
              g.integration_type, g.integration_verified, g.game_url, g.cover_image,
              COALESCE(g.version_bump, 1) as version_bump,
              COALESCE(g.last_refreshed_at, '') as last_refreshed_at
       FROM rooms r
       JOIN games g ON g.id = r.game_id
       WHERE r.id = ?`
    )
    .get(roomId) as Record<string, unknown> | undefined;

  if (!room) return null;

  const players = db
    .prepare(
      `SELECT id, room_id, user_id, display_name, avatar_id, role, team, score, is_connected
       FROM room_players
       WHERE room_id = ? AND is_kicked = 0
       ORDER BY joined_at ASC`
    )
    .all(roomId) as unknown as PlayerRow[];

  const session = db
    .prepare(
      `SELECT id, round_number, status, server_state_json, started_at, ended_at
       FROM game_sessions
       WHERE room_id = ?
       ORDER BY round_number DESC
       LIMIT 1`
    )
    .get(roomId) as
    | {
        id: string;
        round_number: number;
        status: string;
        server_state_json: string;
        started_at: string;
        ended_at: string | null;
      }
    | undefined;

  const me = players.find((p) => p.id === playerId) || players[0];
  let gameState: Record<string, unknown> | null = null;
  if (session && me) {
    try {
      const parsed = JSON.parse(session.server_state_json) as Record<string, unknown>;
      gameState = sanitizeStateForPlayer(parsed, me);
    } catch {
      gameState = null;
    }
  }

  return {
    room: {
      id: room.id,
      gameId: room.game_id,
      hostUserId: room.host_user_id,
      name: room.name,
      inviteCode: room.invite_code,
      maxPlayers: room.max_players,
      hasPassword: Boolean(room.has_password),
      status: room.status,
      settings: JSON.parse(String(room.settings_json || '{}')),
      createdAt: room.created_at,
      closedAt: room.closed_at,
      game: {
        id: room.game_id,
        titleAr: room.game_title_ar,
        titleEn: room.game_title_en,
        minPlayers: room.min_players,
        maxPlayers: room.game_max_players,
        roundDurationSec: room.round_duration_sec,
        integrationType: room.integration_type,
        integrationVerified: Boolean(room.integration_verified),
        gameUrl: room.game_url,
        coverImage: room.cover_image,
        versionBump: Number(room.version_bump || 1),
        lastRefreshedAt: String(room.last_refreshed_at || ''),
      },
    },
    players: players.map((p) => ({
      id: p.id,
      userId: p.user_id,
      displayName: p.display_name,
      avatarId: p.avatar_id,
      role: p.role,
      team: p.team,
      score: p.score,
      isConnected: Boolean(p.is_connected),
    })),
    session: session
      ? {
          id: session.id,
          roundNumber: session.round_number,
          status: session.status,
          startedAt: session.started_at,
          endedAt: session.ended_at,
        }
      : null,
    gameState,
  };
}

function getDisplaySnapshotForRoom(roomId: string) {
  const room = db
    .prepare(
      `SELECT r.id, r.game_id, r.name, r.invite_code, r.max_players,
              r.status, r.settings_json, r.created_at, r.closed_at,
              g.title_ar as game_title_ar, g.title_en as game_title_en,
              g.round_duration_sec, g.cover_image,
              COALESCE(g.version_bump, 1) as version_bump
       FROM rooms r
       JOIN games g ON g.id = r.game_id
       WHERE r.id = ?`
    )
    .get(roomId) as Record<string, unknown> | undefined;

  if (!room) return null;

  const players = db
    .prepare(
      `SELECT id, display_name, avatar_id, role, team, score, is_connected
       FROM room_players
       WHERE room_id = ? AND is_kicked = 0
       ORDER BY joined_at ASC`
    )
    .all(roomId) as Array<{
      id: string;
      display_name: string;
      avatar_id: string;
      role: 'host' | 'player';
      team: 'A' | 'B' | null;
      score: number;
      is_connected: number;
    }>;

  const session = db
    .prepare(
      `SELECT id, round_number, status, server_state_json, started_at, ended_at
       FROM game_sessions
       WHERE room_id = ?
       ORDER BY round_number DESC
       LIMIT 1`
    )
    .get(roomId) as
    | {
        id: string;
        round_number: number;
        status: string;
        server_state_json: string;
        started_at: string;
        ended_at: string | null;
      }
    | undefined;

  let gameState: Record<string, unknown> | null = null;
  if (session) {
    try {
      const parsed = JSON.parse(session.server_state_json) as Record<string, unknown>;
      gameState = sanitizeStateForDisplay(parsed);
    } catch {
      gameState = null;
    }
  }

  return {
    readOnly: true,
    room: {
      id: room.id,
      gameId: room.game_id,
      name: room.name,
      inviteCode: room.invite_code,
      maxPlayers: room.max_players,
      status: room.status,
      settings: JSON.parse(String(room.settings_json || '{}')),
      createdAt: room.created_at,
      closedAt: room.closed_at,
      game: {
        id: room.game_id,
        titleAr: room.game_title_ar,
        titleEn: room.game_title_en,
        roundDurationSec: room.round_duration_sec,
        coverImage: room.cover_image,
        versionBump: Number(room.version_bump || 1),
      },
    },
    players: players.map((p) => ({
      id: p.id,
      displayName: p.display_name,
      avatarId: p.avatar_id,
      role: p.role,
      team: p.team,
      score: p.score,
      isConnected: Boolean(p.is_connected),
    })),
    session: session
      ? {
          id: session.id,
          roundNumber: session.round_number,
          status: session.status,
          startedAt: session.started_at,
          endedAt: session.ended_at,
        }
      : null,
    gameState,
  };
}

function broadcastRoomUpdate(roomId: string, eventType = 'room_state'): void {
  const clients = roomSockets.get(roomId);
  if (clients && clients.size > 0) {
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const payload = getRoomSnapshotForPlayer(roomId, client.playerId);
      if (payload) {
        client.ws.send(JSON.stringify({ type: eventType, ...payload }));
      }
    }
  }

  const dClients = displaySockets.get(roomId);
  if (dClients && dClients.size > 0) {
    const dPayload = getDisplaySnapshotForRoom(roomId);
    if (dPayload) {
      const encoded = JSON.stringify({ type: eventType, ...dPayload });
      for (const dc of dClients) {
        if (dc.ws.readyState === WebSocket.OPEN) {
          dc.ws.send(encoded);
        }
      }
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '4mb',
      verify: (req: AuthedRequest, _res, buf) => {
        if (req.originalUrl.startsWith('/api/webhooks/')) {
          req.rawBody = buf;
        }
      },
    })
  );
  app.use(csrfCheck);
  app.use(attachAuth);

  function getSettingValue(k: string, fallback = ''): string {
    return (
      (db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(k) as { value: string } | undefined)?.value ??
      fallback
    );
  }

  function isAllGamesFreeEnabled(): boolean {
    return getSettingValue('all_games_free', '1') === '1';
  }

  function getAdsenseConfig() {
    const raw = getSettingValue('adsense_config', '');
    try {
      const p = JSON.parse(raw || '{}') as Record<string, unknown>;
      return {
        enabled: Boolean(p.enabled),
        clientId: String(p.clientId || '').trim(),
        homeTopSlot: String(p.homeTopSlot || '').trim(),
        homeBottomSlot: String(p.homeBottomSlot || '').trim(),
        roomSlot: String(p.roomSlot || '').trim(),
      };
    } catch {
      return { enabled: false, clientId: '', homeTopSlot: '', homeBottomSlot: '', roomSlot: '' };
    }
  }

  function getWelcomeAdConfig() {
    const raw = getSettingValue('welcome_ad_config', '');
    try {
      const p = JSON.parse(raw || '{}') as Record<string, unknown>;
      return {
        enabled: Boolean(p.enabled),
        titleAr: String(p.titleAr || ''),
        titleEn: String(p.titleEn || ''),
        bodyAr: String(p.bodyAr || ''),
        bodyEn: String(p.bodyEn || ''),
        imageUrl: String(p.imageUrl || ''),
        ctaTextAr: String(p.ctaTextAr || ''),
        ctaTextEn: String(p.ctaTextEn || ''),
        ctaUrl: String(p.ctaUrl || ''),
        displayFrequency: p.displayFrequency === 'every_visit' ? ('every_visit' as const) : ('once_per_session' as const),
        version: Number(p.version || 1),
      };
    } catch {
      return {
        enabled: false,
        titleAr: '',
        titleEn: '',
        bodyAr: '',
        bodyEn: '',
        imageUrl: '',
        ctaTextAr: '',
        ctaTextEn: '',
        ctaUrl: '',
        displayFrequency: 'once_per_session' as const,
        version: 1,
      };
    }
  }

  const VALID_SPONSOR_PLACEMENTS = new Set([
    'home_popup',
    'hero_top',
    'home_mid',
    'home_bottom',
    'room_lobby',
  ]);

  function getSponsorAds(includePrivate = false) {
    const raw = getSettingValue('sponsor_ads_config', '[]');
    try {
      const parsed = JSON.parse(raw || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const placements = Array.isArray(item.placements)
            ? item.placements
                .map((p) => String(p))
                .filter((p) => VALID_SPONSOR_PLACEMENTS.has(p))
            : [];
          const base = {
            id: String(item.id || generateId('ad')),
            enabled: Boolean(item.enabled),
            sponsorTagAr: String(item.sponsorTagAr || ''),
            sponsorTagEn: String(item.sponsorTagEn || ''),
            titleAr: String(item.titleAr || ''),
            titleEn: String(item.titleEn || ''),
            bodyAr: String(item.bodyAr || ''),
            bodyEn: String(item.bodyEn || ''),
            imageUrl: String(item.imageUrl || ''),
            ctaTextAr: String(item.ctaTextAr || ''),
            ctaTextEn: String(item.ctaTextEn || ''),
            ctaUrl: String(item.ctaUrl || ''),
            placements,
            displayFrequency:
              item.displayFrequency === 'every_visit'
                ? ('every_visit' as const)
                : ('once_per_session' as const),
            updatedAt: String(item.updatedAt || ''),
          };
          if (includePrivate) {
            return {
              ...base,
              dealPriceSar: Math.max(0, Number(item.dealPriceSar || 0)),
            };
          }
          return base;
        });
    } catch {
      return [];
    }
  }

  // Google AdSense ads.txt dynamic verification route
  app.get('/ads.txt', (_req: Request, res: Response) => {
    const cfg = getAdsenseConfig();
    const match = cfg.clientId.match(/^ca-(pub-\d{10,20})$/);
    res.type('text/plain');
    if (match) {
      res.send(`google.com, ${match[1]}, DIRECT, f08c47fec0942fa0\n`);
      return;
    }
    res.send('# Google AdSense Publisher ID is not configured yet.\n');
  });

  function getSiteAccessConfig() {
    const fallback = {
      mode: 'beta' as 'live' | 'beta' | 'closed',
      betaTitleAr: 'انتظرونا',
      betaTitleEn: 'Coming Soon',
      betaSubtitleAr: 'فترة تجريبية علشان تظهر بأفضل حلة',
      betaSubtitleEn: 'We are in a private beta phase to launch at our very best',
      closedTitleAr: 'الموقع مغلق مؤقتاً',
      closedTitleEn: 'Temporarily Closed',
      closedReasonAr: 'نعمل حالياً على تحسينات وتجربة داخلية علشان تظهر المنصة بأفضل حلة. شكراً لصبركم!',
      closedReasonEn: 'We are currently running improvements and testing to launch at our best. Thank you for your patience!',
      updatedAt: '',
    };
    const raw = getSettingValue('site_access_config', '');
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const mode = parsed.mode === 'live' || parsed.mode === 'closed' ? parsed.mode : 'beta';
      return {
        mode,
        betaTitleAr: String(parsed.betaTitleAr || fallback.betaTitleAr).slice(0, 120),
        betaTitleEn: String(parsed.betaTitleEn || fallback.betaTitleEn).slice(0, 120),
        betaSubtitleAr: String(parsed.betaSubtitleAr || fallback.betaSubtitleAr).slice(0, 260),
        betaSubtitleEn: String(parsed.betaSubtitleEn || fallback.betaSubtitleEn).slice(0, 260),
        closedTitleAr: String(parsed.closedTitleAr || fallback.closedTitleAr).slice(0, 120),
        closedTitleEn: String(parsed.closedTitleEn || fallback.closedTitleEn).slice(0, 120),
        closedReasonAr: String(parsed.closedReasonAr || fallback.closedReasonAr).slice(0, 500),
        closedReasonEn: String(parsed.closedReasonEn || fallback.closedReasonEn).slice(0, 500),
        updatedAt: String(parsed.updatedAt || ''),
      };
    } catch {
      return fallback;
    }
  }

  function hasValidBetaInviteAccess(req: AuthedRequest): boolean {
    const headerToken = String(req.headers['x-invite-token'] || '').trim();
    const cookies = parseCookies(req.headers.cookie);
    const token = headerToken || cookies.zamo_beta_access || '';
    if (!token) return false;
    const decoded = verifyToken<SignedPayload & { kind?: string; codeId?: string }>(token, getSessionSecret());
    if (!decoded || decoded.kind !== 'beta_invite' || !decoded.codeId) return false;
    const row = db
      .prepare('SELECT id, is_active, expires_at FROM invite_codes WHERE id = ?')
      .get(decoded.codeId) as { id: string; is_active: number; expires_at: string } | undefined;
    if (!row || row.is_active !== 1) return false;
    if (row.expires_at) {
      const exp = Date.parse(row.expires_at);
      if (!Number.isNaN(exp) && exp < Date.now()) return false;
    }
    return true;
  }

  function sanitizeSupportUrl(raw: unknown): string {
    const str = String(raw || '').trim();
    if (!str) return '';
    try {
      const parsed = new URL(str);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.toString().slice(0, 500);
    } catch {
      return '';
    }
  }

  function getSupportLinkConfig() {
    const fallback = {
      enabled: false,
      labelAr: 'ادعمنا علشان نستمر',
      labelEn: 'Support Us to Keep Going',
      descriptionAr: 'المنصة مجانية بالكامل للجميع، دعمكم يساعدنا نطوّر ألعاب أكثر ونستمر.',
      descriptionEn: 'The platform is 100% free for everyone. Your support helps us build more games.',
      url: '',
      updatedAt: '',
    };
    const raw = getSettingValue('support_link_config', '');
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        enabled: Boolean(parsed.enabled),
        labelAr: String(parsed.labelAr || fallback.labelAr).trim().slice(0, 80) || fallback.labelAr,
        labelEn: String(parsed.labelEn || fallback.labelEn).trim().slice(0, 80) || fallback.labelEn,
        descriptionAr: String(parsed.descriptionAr || '').trim().slice(0, 260),
        descriptionEn: String(parsed.descriptionEn || '').trim().slice(0, 260),
        url: sanitizeSupportUrl(parsed.url),
        updatedAt: String(parsed.updatedAt || ''),
      };
    } catch {
      return fallback;
    }
  }

  // ------------------------------------------------------------------
  // Public Config
  // ------------------------------------------------------------------
  app.get('/api/config/public', (req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const logoRow = db.prepare("SELECT value FROM platform_settings WHERE key = 'custom_logo_url'").get() as
      | { value: string }
      | undefined;
    const freeRow = db.prepare("SELECT value FROM platform_settings WHERE key = 'default_free_game_id'").get() as
      | { value: string }
      | undefined;
    const ownerCount = db.prepare('SELECT COUNT(*) as count FROM admin_users').get() as { count: number };

    const gw = getPaymentGatewayStatus();
    const activationStatus = gw.configured
      ? 'active'
      : getSettingValue('moyasar_activation_status', 'pending_activation');
    const allFree = isAllGamesFreeEnabled();
    const siteAccess = getSiteAccessConfig();
    const betaAccessGranted = Boolean(
      siteAccess.mode === 'live' ||
        req.user?.isAdmin ||
        (siteAccess.mode === 'beta' && hasValidBetaInviteAccess(req))
    );

    const freeGameRows = db
      .prepare(
        allFree
          ? 'SELECT id FROM games WHERE is_archived = 0 AND is_published = 1'
          : 'SELECT id FROM games WHERE is_archived = 0 AND is_published = 1 AND (is_free_default = 1 OR price_sar = 0)'
      )
      .all() as Array<{ id: string }>;

    res.json({
      customLogoUrl: logoRow?.value || '',
      defaultFreeGameId: freeRow?.value || 'zamo-words',
      freeGameIds: freeGameRows.map((r) => r.id),
      allGamesFree: allFree,
      siteAccess,
      betaAccessGranted,
      supportLink: getSupportLinkConfig(),
      adsense: getAdsenseConfig(),
      welcomeAd: getWelcomeAdConfig(),
      sponsorAds: getSponsorAds(false).filter((a) => a.enabled),
      paymentGateway: gw,
      moyasarActivationStatus: activationStatus,
      moyasarPendingInstructionsAr: getSettingValue('moyasar_pending_instructions_ar'),
      moyasarPendingInstructionsEn: getSettingValue('moyasar_pending_instructions_en'),
      bankTransfer: {
        enabled: getSettingValue('bank_transfer_enabled', '1') === '1',
        bankName: getSettingValue('bank_name', ''),
        accountHolder: getSettingValue('bank_account_holder', ''),
        iban: getSettingValue('bank_iban', ''),
        extraNote: getSettingValue('bank_extra_note', ''),
      },
      hasOwnerAccount: ownerCount.count > 0,
      emailDeliveryConfigured: isMailerConfigured(),
    });
  });

  // ------------------------------------------------------------------
  // Auth Routes
  // ------------------------------------------------------------------
  app.post('/api/auth/register', async (req: AuthedRequest, res: Response) => {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(db, `reg:${ip}`, 10, 15 * 60 * 1000);
      if (!rate.allowed) {
        res.status(429).json({ error: 'RATE_LIMITED', retryAfterSec: rate.retryAfterSec });
        return;
      }

      const email = String(req.body?.email || '').trim();
      const password = String(req.body?.password || '');
      const displayName = String(req.body?.displayName || '').trim();
      const avatarId = String(req.body?.avatarId || 'avatar-1').trim();
      const deviceClaimId = String(req.body?.deviceClaimId || '').trim();

      if (!email || !email.includes('@') || email.length > 160) {
        res.status(400).json({ error: 'INVALID_EMAIL' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'WEAK_PASSWORD' });
        return;
      }
      if (displayName.length < 2 || displayName.length > 40) {
        res.status(400).json({ error: 'INVALID_NAME' });
        return;
      }

      const normEmail = normalizeEmail(email);
      const existing = db
        .prepare('SELECT id FROM users WHERE normalized_email = ? OR email = ?')
        .get(normEmail, email.toLowerCase()) as { id: string } | undefined;

      if (existing) {
        recordRateLimitFailure(db, `reg:${ip}`, 10, 15 * 60 * 1000, 10 * 60 * 1000);
        res.status(409).json({ error: 'EMAIL_EXISTS' });
        return;
      }

      const userId = generateId('usr');
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);
      const rawVerifyToken = generateId('vrf');
      const verifyTokenHash = sha256(rawVerifyToken);
      const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const ua = String(req.headers['user-agent'] || '');
      const fpRaw = deviceClaimId ? `${deviceClaimId}|${normEmail.split('@')[1] || ''}` : `${ip}|${ua.slice(0, 64)}`;
      const fpHash = sha256(fpRaw);

      let freeGameGranted: string | null = null;
      let duplicateFreeClaimBlocked = false;

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare(
          `INSERT INTO users (
            id, email, normalized_email, password_hash, display_name, avatar_id,
            email_verified, verification_token_hash, verification_expires_at,
            status, free_game_claimed, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'active', 0, ?, ?)`
        ).run(
          userId,
          email.toLowerCase(),
          normEmail,
          passwordHash,
          displayName,
          avatarId,
          verifyTokenHash,
          verifyExpires,
          now,
          now
        );

        const priorClaim = db
          .prepare("SELECT normalized_email FROM free_game_claims WHERE normalized_email = ? OR (fingerprint_hash != '' AND fingerprint_hash = ?)")
          .get(normEmail, deviceClaimId ? fpHash : '') as { normalized_email: string } | undefined;

        const freeGamesList = db
          .prepare('SELECT id FROM games WHERE is_archived = 0 AND is_published = 1 AND (is_free_default = 1 OR price_sar = 0) ORDER BY display_order ASC')
          .all() as Array<{ id: string }>;

        if (!priorClaim && freeGamesList.length > 0) {
          for (const fg of freeGamesList) {
            db.prepare(
              `INSERT OR IGNORE INTO user_games (id, user_id, game_id, acquisition_type, granted_at)
               VALUES (?, ?, ?, 'free_signup', ?)`
            ).run(generateId('ug'), userId, fg.id, now);
          }

          db.prepare(
            `INSERT INTO free_game_claims (normalized_email, fingerprint_hash, user_id, game_id, claimed_at)
             VALUES (?, ?, ?, ?, ?)`
          ).run(normEmail, deviceClaimId ? fpHash : '', userId, freeGamesList[0].id, now);

          db.prepare('UPDATE users SET free_game_claimed = 1 WHERE id = ?').run(userId);
          freeGameGranted = freeGamesList[0].id;
        } else if (priorClaim) {
          duplicateFreeClaimBlocked = true;
          db.prepare('UPDATE users SET free_game_claimed = 1 WHERE id = ?').run(userId);
          logAudit(db, userId, 'free_game_duplicate_blocked', 'user', userId, {
            normalizedEmail: normEmail,
          });
        }

        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      const verifyUrl = `${getBaseUrl(req)}/?verifyToken=${encodeURIComponent(rawVerifyToken)}`;
      const mailResult = await sendTransactionalEmail({
        to: email,
        subject: 'ZAMO — تأكيد البريد الإلكتروني | Verify your email',
        html: `<p>مرحباً ${displayName}، اضغط لتأكيد حسابك في ZAMO: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
        text: `Verify your ZAMO account: ${verifyUrl}`,
      });

      const sessionToken = signToken({ sub: userId }, getSessionSecret(), 7 * 24 * 60 * 60);
      setSessionCookie(res, sessionToken);
      const user = getUserById(userId);

      res.status(201).json({
        user,
        sessionToken,
        freeGameGranted,
        duplicateFreeClaimBlocked,
        emailDeliveryMode: mailResult.mode,
      });
    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({ error: 'REGISTER_FAILED' });
    }
  });

  app.post('/api/auth/login', (req: AuthedRequest, res: Response) => {
    const ip = getClientIp(req);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rlKey = `login:${ip}:${email}`;

    const rate = checkRateLimit(db, rlKey, 6, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'RATE_LIMITED', retryAfterSec: rate.retryAfterSec });
      return;
    }

    const row = db
      .prepare('SELECT id, password_hash, status, suspended_reason FROM users WHERE email = ? OR normalized_email = ?')
      .get(email, normalizeEmail(email)) as
      | { id: string; password_hash: string; status: string; suspended_reason: string }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      recordRateLimitFailure(db, rlKey, 6, 10 * 60 * 1000, 15 * 60 * 1000);
      res.status(401).json({ error: 'INVALID_CREDENTIALS' });
      return;
    }

    if (row.status === 'suspended') {
      res.status(403).json({ error: 'ACCOUNT_SUSPENDED', reason: row.suspended_reason });
      return;
    }

    clearRateLimit(db, rlKey);
    const sessionToken = signToken({ sub: row.id }, getSessionSecret(), 7 * 24 * 60 * 60);
    setSessionCookie(res, sessionToken);
    const user = getUserById(row.id);

    res.json({ user, sessionToken });
  });

  app.post('/api/auth/logout', (_req: AuthedRequest, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    if (!req.user) {
      res.json({ user: null, ownedGames: [], orders: [] });
      return;
    }

    const explicitOwned = db
      .prepare(
        `SELECT ug.game_id, ug.acquisition_type, ug.granted_at,
                g.title_ar, g.title_en, g.cover_image, g.price_sar, g.min_players, g.max_players
         FROM user_games ug
         JOIN games g ON g.id = ug.game_id
         WHERE ug.user_id = ? AND g.is_published = 1 AND g.is_archived = 0
         ORDER BY ug.granted_at DESC`
      )
      .all(req.user.id) as Array<Record<string, unknown>>;

    const ownedIds = new Set(explicitOwned.map((g) => String(g.game_id)));
    const allFree = isAllGamesFreeEnabled();
    const freePublished = db
      .prepare(
        allFree
          ? `SELECT id as game_id, 'free_signup' as acquisition_type, created_at as granted_at,
                    title_ar, title_en, cover_image, price_sar, min_players, max_players
             FROM games WHERE is_published = 1 AND is_archived = 0 ORDER BY display_order ASC`
          : `SELECT id as game_id, 'free_signup' as acquisition_type, created_at as granted_at,
                    title_ar, title_en, cover_image, price_sar, min_players, max_players
             FROM games WHERE is_published = 1 AND is_archived = 0 AND (is_free_default = 1 OR price_sar = 0)
             ORDER BY display_order ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const ownedGames = [...explicitOwned];
    for (const fg of freePublished) {
      if (!ownedIds.has(String(fg.game_id))) {
        ownedGames.push(fg);
      }
    }

    const orders = db
      .prepare(
        `SELECT o.id, o.game_id, o.amount_sar, o.currency, o.status, o.created_at,
                g.title_ar, g.title_en,
                p.provider_payment_id, p.payment_method, p.verified_at,
                bt.status as bank_transfer_status, bt.reference_number as bank_reference, bt.sender_name as bank_sender_name
         FROM orders o
         JOIN games g ON g.id = o.game_id
         LEFT JOIN payments p ON p.order_id = o.id
         LEFT JOIN bank_transfers bt ON bt.order_id = o.id
         WHERE o.user_id = ?
         ORDER BY o.created_at DESC`
      )
      .all(req.user.id);

    const sessionToken = signToken({ sub: req.user.id }, getSessionSecret(), 7 * 24 * 60 * 60);

    res.json({
      user: req.user,
      sessionToken,
      ownedGames,
      orders,
    });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const displayName = String(req.body?.displayName || '').trim();
    const avatarId = String(req.body?.avatarId || 'avatar-1').trim();
    const avatarUrl = String(req.body?.avatarUrl || '').trim();

    if (displayName.length < 2 || displayName.length > 40) {
      res.status(400).json({ error: 'INVALID_NAME' });
      return;
    }
    if (avatarUrl && !validateSafeUrl(avatarUrl, false)) {
      res.status(400).json({ error: 'INVALID_AVATAR_URL' });
      return;
    }

    db.prepare('UPDATE users SET display_name = ?, avatar_id = ?, avatar_url = ?, updated_at = ? WHERE id = ?').run(
      displayName,
      avatarId,
      avatarUrl,
      new Date().toISOString(),
      req.user!.id
    );

    res.json({ user: getUserById(req.user!.id) });
  });

  app.delete('/api/auth/account', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    // Notice: free_game_claims row is intentionally kept so deleting & re-registering cannot grant a second free game.
    logAudit(db, userId, 'user_account_deleted', 'user', userId, {});
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/auth/verify-email', (req: AuthedRequest, res: Response) => {
    const token = String(req.body?.token || '').trim();
    if (!token) {
      res.status(400).json({ error: 'MISSING_TOKEN' });
      return;
    }
    const tokenHash = sha256(token);
    const user = db
      .prepare('SELECT id, verification_expires_at FROM users WHERE verification_token_hash = ?')
      .get(tokenHash) as { id: string; verification_expires_at: string } | undefined;

    if (!user || new Date(user.verification_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
      return;
    }

    db.prepare(
      'UPDATE users SET email_verified = 1, verification_token_hash = NULL, verification_expires_at = NULL, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), user.id);

    res.json({ ok: true });
  });

  app.post('/api/auth/resend-verification', requireAuth, async (req: AuthedRequest, res: Response) => {
    const rawVerifyToken = generateId('vrf');
    const verifyTokenHash = sha256(rawVerifyToken);
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.prepare('UPDATE users SET verification_token_hash = ?, verification_expires_at = ? WHERE id = ?').run(
      verifyTokenHash,
      verifyExpires,
      req.user!.id
    );

    const verifyUrl = `${getBaseUrl(req)}/?verifyToken=${encodeURIComponent(rawVerifyToken)}`;
    const mailResult = await sendTransactionalEmail({
      to: req.user!.email,
      subject: 'ZAMO — تأكيد البريد الإلكتروني | Verify your email',
      html: `<p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
      text: verifyUrl,
    });

    res.json({ ok: true, emailDeliveryMode: mailResult.mode });
  });

  app.post('/api/auth/forgot-password', async (req: AuthedRequest, res: Response) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(db, `reset:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'RATE_LIMITED', retryAfterSec: rate.retryAfterSec });
      return;
    }
    recordRateLimitFailure(db, `reset:${ip}`, 5, 15 * 60 * 1000, 15 * 60 * 1000);

    const email = String(req.body?.email || '').trim().toLowerCase();
    const user = db
      .prepare('SELECT id, email, display_name FROM users WHERE email = ? OR normalized_email = ?')
      .get(email, normalizeEmail(email)) as { id: string; email: string; display_name: string } | undefined;

    let emailDeliveryMode: 'resend' | 'unconfigured' = isMailerConfigured() ? 'resend' : 'unconfigured';
    if (user) {
      const rawReset = generateId('rst');
      const resetHash = sha256(rawReset);
      const resetExpires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?').run(
        resetHash,
        resetExpires,
        user.id
      );

      const resetUrl = `${getBaseUrl(req)}/?resetToken=${encodeURIComponent(rawReset)}`;
      const mailRes = await sendTransactionalEmail({
        to: user.email,
        subject: 'ZAMO — استعادة كلمة المرور | Password Reset',
        html: `<p>رابط استعادة كلمة المرور: <a href="${resetUrl}">${resetUrl}</a></p>`,
        text: resetUrl,
      });
      emailDeliveryMode = mailRes.mode;
    }

    res.json({ ok: true, emailDeliveryMode });
  });

  app.post('/api/auth/reset-password', (req: AuthedRequest, res: Response) => {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 8) {
      res.status(400).json({ error: 'INVALID_RESET_PAYLOAD' });
      return;
    }

    const tokenHash = sha256(token);
    const user = db
      .prepare('SELECT id, reset_expires_at FROM users WHERE reset_token_hash = ?')
      .get(tokenHash) as { id: string; reset_expires_at: string } | undefined;

    if (!user || new Date(user.reset_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
      return;
    }

    db.prepare(
      'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = ? WHERE id = ?'
    ).run(hashPassword(newPassword), new Date().toISOString(), user.id);

    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Public Games Catalog
  // ------------------------------------------------------------------
  app.get('/api/games', (req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const games = db
      .prepare(
        `SELECT id, slug, title_ar, title_en, description_ar, description_en,
                rules_ar, rules_en, cover_image, thumb_image, price_sar,
                min_players, max_players, round_duration_sec, game_url,
                integration_type, integration_verified, is_published,
                is_free_default, is_developed, display_order,
                play_count, purchase_count,
                COALESCE(version_bump, 1) as version_bump,
                COALESCE(last_refreshed_at, '') as last_refreshed_at,
                created_at
         FROM games
         WHERE is_published = 1 AND is_archived = 0
         ORDER BY display_order ASC, created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const ownedSet = new Set<string>();
    if (req.user) {
      const owned = db.prepare('SELECT game_id FROM user_games WHERE user_id = ?').all(req.user.id) as Array<{
        game_id: string;
      }>;
      for (const row of owned) ownedSet.add(row.game_id);
    }

    const allFree = isAllGamesFreeEnabled();
    const contentCounts = new Map<string, number>();
    const countRows = db
      .prepare('SELECT game_id, COUNT(*) as cnt FROM game_content_items WHERE is_active = 1 GROUP BY game_id')
      .all() as Array<{ game_id: string; cnt: number }>;
    for (const r of countRows) contentCounts.set(r.game_id, Number(r.cnt || 0));

    res.json({
      games: games.map((g) => {
        const isFreeGame = allFree || Number(g.is_free_default) === 1 || Number(g.price_sar) === 0;
        return {
          ...g,
          price_sar: allFree ? 0 : g.price_sar,
          is_free_default: isFreeGame ? 1 : g.is_free_default,
          contentCount: contentCounts.get(String(g.id)) || 0,
          isOwned: Boolean(req.user && (ownedSet.has(String(g.id)) || isFreeGame)),
        };
      }),
    });
  });

  app.get('/api/games/:id', (req: AuthedRequest, res: Response) => {
    const game = db
      .prepare(
        `SELECT * FROM games WHERE (id = ? OR slug = ?) AND is_published = 1 AND is_archived = 0`
      )
      .get(req.params.id, req.params.id) as Record<string, unknown> | undefined;

    if (!game) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const allFree = isAllGamesFreeEnabled();
    const isFreeGame = allFree || Number(game.is_free_default) === 1 || Number(game.price_sar) === 0;
    let isOwned = false;
    if (req.user) {
      if (isFreeGame) {
        isOwned = true;
      } else {
        const owned = db
          .prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?')
          .get(req.user.id, String(game.id));
        isOwned = Boolean(owned);
      }
    }

    const contentCountRow = db
      .prepare('SELECT COUNT(*) as cnt FROM game_content_items WHERE game_id = ? AND is_active = 1')
      .get(String(game.id)) as { cnt: number };

    res.json({
      game: {
        ...game,
        price_sar: allFree ? 0 : game.price_sar,
        is_free_default: isFreeGame ? 1 : game.is_free_default,
        contentCount: Number(contentCountRow?.cnt || 0),
        isOwned,
      },
    });
  });

  app.post('/api/games/:id/claim-free', requireAuth, (req: AuthedRequest, res: Response) => {
    const game = db
      .prepare('SELECT id, price_sar, is_free_default, is_published, is_archived FROM games WHERE id = ? OR slug = ?')
      .get(req.params.id, req.params.id) as
      | { id: string; price_sar: number; is_free_default: number; is_published: number; is_archived: number }
      | undefined;

    if (!game || !game.is_published || game.is_archived) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const allFree = isAllGamesFreeEnabled();
    if (!allFree && game.is_free_default !== 1 && game.price_sar > 0) {
      res.status(403).json({ error: 'GAME_NOT_FREE' });
      return;
    }

    const alreadyOwned = db
      .prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?')
      .get(req.user!.id, game.id);
    if (alreadyOwned) {
      res.json({ ok: true, alreadyOwned: true });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO user_games (id, user_id, game_id, acquisition_type, granted_at)
       VALUES (?, ?, ?, 'free_signup', ?)`
    ).run(generateId('ug'), req.user!.id, game.id, now);
    db.prepare('UPDATE users SET free_game_claimed = 1 WHERE id = ?').run(req.user!.id);
    logAudit(db, req.user!.id, 'free_game_claimed', 'game', game.id, {});

    res.json({ ok: true, gameId: game.id });
  });

  // ------------------------------------------------------------------
  // Orders & Real Saudi Payment Gateway Verification
  // ------------------------------------------------------------------
  app.post('/api/orders', requireAuth, (req: AuthedRequest, res: Response) => {
    const gameId = String(req.body?.gameId || '').trim();
    const game = db
      .prepare('SELECT id, title_ar, title_en, price_sar, is_published, is_archived FROM games WHERE id = ?')
      .get(gameId) as
      | { id: string; title_ar: string; title_en: string; price_sar: number; is_published: number; is_archived: number }
      | undefined;

    if (!game || !game.is_published || game.is_archived) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const owned = db
      .prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?')
      .get(req.user!.id, game.id);
    if (owned) {
      res.status(409).json({ error: 'ALREADY_OWNED' });
      return;
    }

    // Reuse existing pending order for the same user + game + price if present to preserve idempotency
    const existingPending = db
      .prepare("SELECT * FROM orders WHERE user_id = ? AND game_id = ? AND status = 'pending' AND amount_sar = ?")
      .get(req.user!.id, game.id, game.price_sar) as Record<string, unknown> | undefined;

    if (existingPending) {
      res.json({ order: existingPending, game, gateway: getPaymentGatewayStatus() });
      return;
    }

    const orderId = generateId('ord');
    const now = new Date().toISOString();
    const idempotencyKey = `${req.user!.id}:${game.id}:${Date.now()}`;

    db.prepare(
      `INSERT INTO orders (id, user_id, game_id, amount_sar, currency, status, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'SAR', 'pending', ?, ?, ?)`
    ).run(orderId, req.user!.id, game.id, game.price_sar, idempotencyKey, now, now);

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.status(201).json({ order, game, gateway: getPaymentGatewayStatus() });
  });

  app.post('/api/orders/:id/initiate-payment', requireAuth, async (req: AuthedRequest, res: Response) => {
    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as
      | { id: string; game_id: string; amount_sar: number; status: string }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }
    if (order.status === 'paid') {
      res.status(409).json({ error: 'ORDER_ALREADY_PAID' });
      return;
    }

    const gateway = getPaymentGatewayStatus();
    if (!gateway.configured) {
      res.status(503).json({
        error: 'GATEWAY_NOT_CONFIGURED',
        message: 'Moyasar merchant credentials are not configured on the server.',
        missingSecrets: gateway.missingSecrets,
      });
      return;
    }

    const game = db.prepare('SELECT title_en, title_ar FROM games WHERE id = ?').get(order.game_id) as {
      title_en: string;
      title_ar: string;
    };

    try {
      const baseUrl = getBaseUrl(req);
      const invoice = await createMoyasarInvoice({
        orderId: order.id,
        amountSar: order.amount_sar,
        description: `ZAMO Game Unlock: ${game.title_en}`,
        callbackUrl: `${baseUrl}/api/webhooks/moyasar`,
        successUrl: `${baseUrl}/?checkoutOrderId=${encodeURIComponent(order.id)}`,
      });
      res.json({ checkoutUrl: invoice.checkoutUrl, invoiceId: invoice.invoiceId });
    } catch (err) {
      console.error('Payment initiation error:', err);
      res.status(502).json({ error: 'GATEWAY_ERROR' });
    }
  });

  app.get('/api/orders/:id/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as
      | { id: string; user_id: string; game_id: string; amount_sar: number; currency: string; status: string }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }

    if (order.status === 'paid') {
      res.json({ verified: true, status: 'paid', order });
      return;
    }

    const providerPaymentId = String(req.query.paymentId || '').trim();
    if (providerPaymentId && getPaymentGatewayStatus().configured) {
      const gwPayment = await fetchMoyasarPaymentFromGateway(providerPaymentId);
      if (gwPayment && gwPayment.status === 'paid') {
        const gwOrderId = String(gwPayment.metadata?.order_id || '');
        if (gwOrderId === order.id) {
          const result = verifyAndFulfillOrder(db, {
            orderId: order.id,
            providerPaymentId: gwPayment.id,
            amountHalalas: gwPayment.amount,
            currency: gwPayment.currency,
            paymentMethod: gwPayment.method || 'mada',
            rawPayload: JSON.stringify(gwPayment),
            source: 'gateway_api_check',
          });
          if (result.fulfilled) {
            const updatedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
            res.json({ verified: true, status: 'paid', order: updatedOrder });
            return;
          }
        }
      }
    }

    res.json({ verified: false, status: order.status, order });
  });

  app.post('/api/webhooks/moyasar', (req: AuthedRequest, res: Response) => {
    const sigHeader = req.headers['x-moyasar-signature'] as string | undefined;
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    if (!verifyMoyasarWebhookSignature(rawBody, sigHeader)) {
      res.status(401).json({ error: 'INVALID_WEBHOOK_SIGNATURE' });
      return;
    }

    const eventData = (req.body?.data || req.body) as {
      id?: string;
      status?: string;
      amount?: number;
      currency?: string;
      source?: { type?: string };
      metadata?: { order_id?: string };
    };

    const orderId = String(eventData?.metadata?.order_id || '');
    const providerPaymentId = String(eventData?.id || '');

    if (!orderId || !providerPaymentId) {
      res.status(400).json({ error: 'MISSING_ORDER_OR_PAYMENT_ID' });
      return;
    }

    if (eventData.status !== 'paid') {
      db.prepare("UPDATE orders SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'").run(
        new Date().toISOString(),
        orderId
      );
      res.json({ received: true, status: eventData.status });
      return;
    }

    const result = verifyAndFulfillOrder(db, {
      orderId,
      providerPaymentId,
      amountHalalas: Number(eventData.amount || 0),
      currency: String(eventData.currency || 'SAR'),
      paymentMethod: String(eventData.source?.type || 'mada'),
      rawPayload: typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
      source: 'webhook',
    });

    if (!result.fulfilled) {
      res.status(400).json({ error: result.reason || 'FULFILLMENT_FAILED' });
      return;
    }

    res.json({ received: true, fulfilled: true, alreadyPaid: result.alreadyPaid });
  });

  app.post('/api/orders/:id/submit-bank-transfer', requireAuth, (req: AuthedRequest, res: Response) => {
    const order = db
      .prepare('SELECT id, user_id, game_id, amount_sar, status FROM orders WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user!.id) as
      | { id: string; user_id: string; game_id: string; amount_sar: number; status: string }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }
    if (order.status === 'paid') {
      res.status(409).json({ error: 'ORDER_ALREADY_PAID' });
      return;
    }

    const enabledRow = db
      .prepare("SELECT value FROM platform_settings WHERE key = 'bank_transfer_enabled'")
      .get() as { value: string } | undefined;
    if (enabledRow && enabledRow.value === '0') {
      res.status(403).json({ error: 'BANK_TRANSFER_DISABLED' });
      return;
    }

    const senderName = String(req.body?.senderName || '').trim();
    const bankName = String(req.body?.bankName || '').trim();
    const referenceNumber = String(req.body?.referenceNumber || '').trim();
    const notes = String(req.body?.notes || '').trim();

    if (senderName.length < 2 || senderName.length > 80) {
      res.status(400).json({ error: 'INVALID_SENDER_NAME' });
      return;
    }
    if (referenceNumber.length < 3 || referenceNumber.length > 80) {
      res.status(400).json({ error: 'INVALID_REFERENCE_NUMBER' });
      return;
    }

    const now = new Date().toISOString();
    const transferId = generateId('btf');
    db.prepare(
      `INSERT INTO bank_transfers (
        id, order_id, user_id, sender_name, bank_name, reference_number, notes, status, reviewed_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', '', ?, ?)
      ON CONFLICT(order_id) DO UPDATE SET
        sender_name = excluded.sender_name,
        bank_name = excluded.bank_name,
        reference_number = excluded.reference_number,
        notes = excluded.notes,
        status = 'submitted',
        reviewed_by = '',
        updated_at = excluded.updated_at`
    ).run(transferId, order.id, req.user!.id, senderName, bankName.slice(0, 80), referenceNumber, notes.slice(0, 300), now, now);

    logAudit(db, req.user!.id, 'bank_transfer_submitted', 'order', order.id, {
      senderName,
      referenceNumber,
    });

    const transfer = db.prepare('SELECT * FROM bank_transfers WHERE order_id = ?').get(order.id);
    res.status(201).json({ ok: true, transfer });
  });

  // Automated Open Banking / Corporate Bank Transfer Webhook (HMAC-SHA256 verified)
  app.post('/api/webhooks/bank-transfer', (req: AuthedRequest, res: Response) => {
    const sigHeader = (req.headers['x-bank-signature'] || req.headers['x-zamo-bank-signature']) as string | undefined;
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    const sig = verifyBankWebhookSignature(rawBody, sigHeader);

    if (!sig.configured) {
      res.status(503).json({
        error: 'BANK_WEBHOOK_NOT_CONFIGURED',
        message: 'Set BANK_WEBHOOK_SECRET and connect a corporate/Open Banking webhook provider.',
      });
      return;
    }
    if (!sig.valid) {
      res.status(401).json({ error: 'INVALID_BANK_WEBHOOK_SIGNATURE' });
      return;
    }

    const body = (req.body || {}) as {
      orderId?: string;
      referenceNumber?: string;
      transactionId?: string;
      amountSar?: number;
      amountHalalas?: number;
      currency?: string;
      senderName?: string;
    };

    const txId = String(body.transactionId || '').trim();
    if (!txId) {
      res.status(400).json({ error: 'MISSING_TRANSACTION_ID' });
      return;
    }

    let orderId = String(body.orderId || '').trim();
    if (!orderId && body.referenceNumber) {
      const matched = db
        .prepare("SELECT order_id FROM bank_transfers WHERE reference_number = ? AND status = 'submitted'")
        .get(String(body.referenceNumber).trim()) as { order_id: string } | undefined;
      if (matched) orderId = matched.order_id;
    }

    if (!orderId) {
      res.status(404).json({ error: 'MATCHING_ORDER_NOT_FOUND' });
      return;
    }

    const amountHalalas =
      body.amountHalalas !== undefined
        ? Math.round(Number(body.amountHalalas))
        : Math.round(Number(body.amountSar || 0) * 100);

    const result = verifyAndFulfillOrder(db, {
      orderId,
      providerPaymentId: `bank_webhook_${txId}`,
      amountHalalas,
      currency: String(body.currency || 'SAR'),
      paymentMethod: 'bank_transfer_auto_webhook',
      rawPayload: typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
      source: 'webhook',
    });

    if (!result.fulfilled) {
      res.status(400).json({ error: result.reason || 'FULFILLMENT_FAILED' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE bank_transfers SET status = 'confirmed', reviewed_by = 'bank_webhook', updated_at = ? WHERE order_id = ?`
    ).run(now, orderId);

    res.json({ received: true, fulfilled: true, alreadyPaid: result.alreadyPaid });
  });

  // ------------------------------------------------------------------
  // Private Rooms (Invite-Only) & Real-Time Multiplayer
  // ------------------------------------------------------------------
  app.post('/api/rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const siteAccess = getSiteAccessConfig();
    if (siteAccess.mode === 'closed' && !req.user?.isAdmin) {
      res.status(403).json({ error: 'SITE_CLOSED' });
      return;
    }
    if (siteAccess.mode === 'beta' && !req.user?.isAdmin && !hasValidBetaInviteAccess(req)) {
      res.status(403).json({ error: 'INVITE_CODE_REQUIRED' });
      return;
    }

    const gameId = String(req.body?.gameId || '').trim();
    const roomName = String(req.body?.name || '').trim();
    const requestedMax = Number(req.body?.maxPlayers || 8);
    const password = String(req.body?.password || '').trim();

    if (!roomName || roomName.length < 2 || roomName.length > 48) {
      res.status(400).json({ error: 'INVALID_ROOM_NAME' });
      return;
    }

    const game = (
      req.user?.isAdmin
        ? db.prepare('SELECT * FROM games WHERE id = ? AND is_archived = 0').get(gameId)
        : db.prepare('SELECT * FROM games WHERE id = ? AND is_published = 1 AND is_archived = 0').get(gameId)
    ) as
      | {
          id: string;
          min_players: number;
          max_players: number;
          price_sar: number;
          is_free_default: number;
          is_developed: number;
          integration_type: string;
        }
      | undefined;

    if (!game) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    // Free games (or global all_games_free mode) can be hosted seamlessly by any authenticated user.
    const isFreeToHost = isAllGamesFreeEnabled() || game.price_sar === 0 || game.is_free_default === 1;
    let ownership = req.user?.isAdmin
      ? { id: 'admin_override' }
      : db.prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?').get(req.user!.id, game.id);

    if (!ownership && isFreeToHost) {
      db.prepare(
        `INSERT OR IGNORE INTO user_games (id, user_id, game_id, acquisition_type, granted_at)
         VALUES (?, ?, ?, 'free_signup', ?)`
      ).run(generateId('ug'), req.user!.id, game.id, new Date().toISOString());
      ownership = { id: 'free_auto_grant' };
    }

    if (!ownership) {
      res.status(403).json({ error: 'GAME_OWNERSHIP_REQUIRED' });
      return;
    }

    const maxPlayers = Math.max(game.min_players, Math.min(game.max_players, requestedMax));
    const roomId = generateId('rm');
    let inviteCode = generateInviteCode(8);
    while (db.prepare('SELECT id FROM rooms WHERE invite_code = ?').get(inviteCode)) {
      inviteCode = generateInviteCode(8);
    }

    const initialSettings: Record<string, unknown> = {};
    if (game.id === 'top-10') {
      initialSettings.mode = req.body?.mode === 'solo' ? 'solo' : 'team';
      initialSettings.questionCount = Math.max(1, Math.min(10, Math.round(Number(req.body?.questionCount || 5))));
    }
    if (game.id === 'scrambled-word') {
      const allowedDurations = [15, 20, 25, 30, 45];
      const dur = Number(req.body?.roundDurationSec || 25);
      const reqWords = Number(req.body?.totalWords || 9);
      initialSettings.mode = req.body?.mode === 'solo' ? 'solo' : 'group';
      initialSettings.totalWords = [6, 9, 12, 15].includes(reqWords) ? reqWords : 9;
      initialSettings.roundDurationSec = allowedDurations.includes(dur) ? dur : 25;
      initialSettings.teamAName =
        String(req.body?.teamAName || 'الفريق الأول').trim().slice(0, 32) || 'الفريق الأول';
      initialSettings.teamBName =
        String(req.body?.teamBName || 'الفريق الثاني').trim().slice(0, 32) || 'الفريق الثاني';
      initialSettings.soundsEnabled = req.body?.soundsEnabled !== false;
    }
    if (game.id === 'zamo-letters') {
      const allowedDurations = [10, 15, 20, 30, 45, 60];
      const dur = Number(req.body?.roundDurationSec || 30);
      initialSettings.pairingCode = generateInviteCode(6);
      initialSettings.gameMode = req.body?.gameMode === 'player_mode' ? 'player_mode' : 'host_mode';
      initialSettings.teamAName =
        String(req.body?.teamAName || 'الفريق السماوي').trim().slice(0, 32) || 'الفريق السماوي';
      initialSettings.teamBName =
        String(req.body?.teamBName || 'الفريق البنفسجي').trim().slice(0, 32) || 'الفريق البنفسجي';
      initialSettings.roundDurationSec = allowedDurations.includes(dur) ? dur : 30;
      initialSettings.difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(String(req.body?.difficulty))
        ? String(req.body?.difficulty)
        : 'mixed';
      initialSettings.categories = Array.isArray(req.body?.categories)
        ? (req.body.categories as unknown[]).map(String).filter((c) => (LETTERS_CATEGORIES as readonly string[]).includes(c))
        : [];
      const reqRounds = Number(req.body?.totalRounds || 1);
      initialSettings.totalRounds = [1, 3, 5].includes(reqRounds) ? reqRounds : 1;
      initialSettings.winCondition = ['path', 'points', 'both'].includes(String(req.body?.winCondition))
        ? String(req.body?.winCondition)
        : 'path';
      initialSettings.answerRule = req.body?.answerRule === 'per_team' ? 'per_team' : 'per_player';
      initialSettings.soundsEnabled = req.body?.soundsEnabled !== false;
    }

    const now = new Date().toISOString();
    const passwordHash = password ? hashPassword(password) : '';
    const hasPassword = password ? 1 : 0;
    const hostPlayerId = generateId('ply');
    const guestToken = generateId('gt');

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(
        `INSERT INTO rooms (
          id, game_id, host_user_id, name, invite_code, max_players,
          password_hash, has_password, status, settings_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?)`
      ).run(
        roomId,
        game.id,
        req.user!.id,
        roomName,
        inviteCode,
        maxPlayers,
        passwordHash,
        hasPassword,
        JSON.stringify(initialSettings),
        now
      );

      db.prepare(
        `INSERT INTO room_players (
          id, room_id, user_id, guest_token, display_name, avatar_id,
          role, team, score, is_connected, joined_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'host', 'A', 0, 1, ?, ?)`
      ).run(hostPlayerId, roomId, req.user!.id, guestToken, req.user!.display_name, req.user!.avatar_id, now, now);

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const playerToken = signToken(
      { roomId, playerId: hostPlayerId, role: 'host' },
      getSessionSecret(),
      12 * 60 * 60
    );

    const snapshot = getRoomSnapshotForPlayer(roomId, hostPlayerId);
    res.status(201).json({
      inviteCode,
      inviteUrl: `${getBaseUrl(req)}/?room=${inviteCode}`,
      playerToken,
      playerId: hostPlayerId,
      ...snapshot,
    });
  });

  app.get('/api/rooms/lookup/:inviteCode', (req: AuthedRequest, res: Response) => {
    const code = String(req.params.inviteCode || '').trim().toUpperCase();
    const room = db
      .prepare(
        `SELECT r.id, r.name, r.invite_code, r.max_players, r.has_password, r.status,
                g.id as game_id, g.title_ar, g.title_en, g.cover_image, g.min_players
         FROM rooms r
         JOIN games g ON g.id = r.game_id
         WHERE r.invite_code = ?`
      )
      .get(code) as Record<string, unknown> | undefined;

    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      return;
    }

    if (room.status === 'closed') {
      res.status(410).json({ error: 'ROOM_CLOSED' });
      return;
    }

    const countRow = db
      .prepare('SELECT COUNT(*) as count FROM room_players WHERE room_id = ? AND is_kicked = 0')
      .get(String(room.id)) as { count: number };

    res.json({
      room: {
        id: room.id,
        name: room.name,
        inviteCode: room.invite_code,
        maxPlayers: room.max_players,
        hasPassword: Boolean(room.has_password),
        status: room.status,
        playerCount: countRow.count,
        game: {
          id: room.game_id,
          titleAr: room.title_ar,
          titleEn: room.title_en,
          coverImage: room.cover_image,
          minPlayers: room.min_players,
        },
      },
    });
  });

  app.post('/api/rooms/:inviteCode/join', (req: AuthedRequest, res: Response) => {
    const code = String(req.params.inviteCode || '').trim().toUpperCase();
    const ip = getClientIp(req);
    const rlKey = `room_pw:${code}:${ip}`;

    const rate = checkRateLimit(db, rlKey, 5, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'ROOM_PASSWORD_RATE_LIMITED', retryAfterSec: rate.retryAfterSec });
      return;
    }

    const room = db
      .prepare('SELECT * FROM rooms WHERE invite_code = ?')
      .get(code) as
      | {
          id: string;
          game_id: string;
          host_user_id: string;
          max_players: number;
          password_hash: string;
          has_password: number;
          status: string;
        }
      | undefined;

    if (!room) {
      res.status(404).json({ error: 'ROOM_NOT_FOUND' });
      return;
    }
    if (room.status === 'closed') {
      res.status(410).json({ error: 'ROOM_CLOSED' });
      return;
    }

    const password = String(req.body?.password || '');
    if (room.has_password && !verifyPassword(password, room.password_hash)) {
      recordRateLimitFailure(db, rlKey, 5, 10 * 60 * 1000, 10 * 60 * 1000);
      db.prepare('UPDATE rooms SET failed_pw_attempts = failed_pw_attempts + 1 WHERE id = ?').run(room.id);
      res.status(401).json({ error: 'INVALID_ROOM_PASSWORD' });
      return;
    }

    clearRateLimit(db, rlKey);

    const existingToken = String(req.body?.existingPlayerToken || '');
    if (existingToken) {
      const verified = verifyToken<{ roomId: string; playerId: string; iat: number; exp: number }>(
        existingToken,
        getSessionSecret()
      );
      if (verified && verified.roomId === room.id) {
        const existingPlayer = db
          .prepare('SELECT id, is_kicked FROM room_players WHERE id = ? AND room_id = ?')
          .get(verified.playerId, room.id) as { id: string; is_kicked: number } | undefined;
        if (existingPlayer && !existingPlayer.is_kicked) {
          db.prepare('UPDATE room_players SET is_connected = 1, last_seen_at = ? WHERE id = ?').run(
            new Date().toISOString(),
            existingPlayer.id
          );
          const snapshot = getRoomSnapshotForPlayer(room.id, existingPlayer.id);
          broadcastRoomUpdate(room.id);
          res.json({ playerToken: existingToken, playerId: existingPlayer.id, ...snapshot });
          return;
        }
      }
    }

    // Check if logged-in user already in room
    if (req.user) {
      const existingUserPlayer = db
        .prepare('SELECT id, role, is_kicked FROM room_players WHERE room_id = ? AND user_id = ?')
        .get(room.id, req.user.id) as { id: string; role: string; is_kicked: number } | undefined;
      if (existingUserPlayer) {
        if (existingUserPlayer.is_kicked) {
          res.status(403).json({ error: 'PLAYER_KICKED' });
          return;
        }
        db.prepare('UPDATE room_players SET is_connected = 1, last_seen_at = ? WHERE id = ?').run(
          new Date().toISOString(),
          existingUserPlayer.id
        );
        const playerToken = signToken(
          { roomId: room.id, playerId: existingUserPlayer.id, role: existingUserPlayer.role },
          getSessionSecret(),
          12 * 60 * 60
        );
        const snapshot = getRoomSnapshotForPlayer(room.id, existingUserPlayer.id);
        broadcastRoomUpdate(room.id);
        res.json({ playerToken, playerId: existingUserPlayer.id, ...snapshot });
        return;
      }
    }

    const activeCount = db
      .prepare('SELECT COUNT(*) as count FROM room_players WHERE room_id = ? AND is_kicked = 0')
      .get(room.id) as { count: number };

    if (activeCount.count >= room.max_players) {
      res.status(409).json({ error: 'ROOM_FULL' });
      return;
    }

    const playerName = req.user?.display_name || String(req.body?.displayName || '').trim();
    const avatarId = req.user?.avatar_id || String(req.body?.avatarId || 'avatar-2').trim();

    if (!playerName || playerName.length < 2 || playerName.length > 32) {
      res.status(400).json({ error: 'DISPLAY_NAME_REQUIRED' });
      return;
    }

    const playerId = generateId('ply');
    const now = new Date().toISOString();
    const team = activeCount.count % 2 === 0 ? 'A' : 'B';

    db.prepare(
      `INSERT INTO room_players (
        id, room_id, user_id, guest_token, display_name, avatar_id,
        role, team, score, is_connected, joined_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'player', ?, 0, 1, ?, ?)`
    ).run(playerId, room.id, req.user?.id || null, generateId('gt'), playerName, avatarId, team, now, now);

    const playerToken = signToken(
      { roomId: room.id, playerId, role: 'player' },
      getSessionSecret(),
      12 * 60 * 60
    );

    const snapshot = getRoomSnapshotForPlayer(room.id, playerId);
    broadcastRoomUpdate(room.id);
    res.status(201).json({ playerToken, playerId, ...snapshot });
  });

  function resolveRoomPlayer(req: AuthedRequest, inviteCode: string): { roomId: string; player: PlayerRow } | null {
    const pToken =
      String(req.headers['x-player-token'] || '') || String(req.query.playerToken || '') || String(req.body?.playerToken || '');
    if (!pToken) return null;
    const decoded = verifyToken<{ roomId: string; playerId: string; iat: number; exp: number }>(
      pToken,
      getSessionSecret()
    );
    if (!decoded) return null;
    const room = db
      .prepare('SELECT id FROM rooms WHERE id = ? AND invite_code = ?')
      .get(decoded.roomId, inviteCode.toUpperCase()) as { id: string } | undefined;
    if (!room) return null;
    const player = db
      .prepare('SELECT * FROM room_players WHERE id = ? AND room_id = ? AND is_kicked = 0')
      .get(decoded.playerId, room.id) as PlayerRow | undefined;
    if (!player) return null;
    return { roomId: room.id, player };
  }

  app.get('/api/rooms/:inviteCode/state', (req: AuthedRequest, res: Response) => {
    const resolved = resolveRoomPlayer(req, req.params.inviteCode);
    if (!resolved) {
      res.status(401).json({ error: 'PLAYER_TOKEN_INVALID' });
      return;
    }
    const snapshot = getRoomSnapshotForPlayer(resolved.roomId, resolved.player.id);
    res.json({ playerId: resolved.player.id, ...snapshot });
  });

  function resolveDisplayToken(req: Request): { roomId: string; inviteCode: string } | null {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const dToken =
      String(req.headers['x-display-token'] || '') ||
      String(req.query.displayToken || '') ||
      String((req.body as Record<string, unknown> | undefined)?.displayToken || '') ||
      bearer;
    if (!dToken) return null;
    const decoded = verifyToken<SignedPayload & { kind?: string; roomId?: string; inviteCode?: string }>(
      dToken,
      getSessionSecret()
    );
    if (!decoded || decoded.kind !== 'display' || !decoded.roomId || !decoded.inviteCode) {
      return null;
    }
    return { roomId: decoded.roomId, inviteCode: decoded.inviteCode };
  }

  app.post('/api/rooms/display/pair', (req: AuthedRequest, res: Response) => {
    const pairingCode = String(req.body?.pairingCode || '').trim().toUpperCase();
    const inviteCode = String(req.body?.inviteCode || '').trim().toUpperCase();
    if (!pairingCode || pairingCode.length < 4) {
      res.status(400).json({ error: 'INVALID_PAIRING_CODE' });
      return;
    }

    let matchedRoom: { id: string; invite_code: string; status: string; settings_json: string } | undefined;
    if (inviteCode) {
      matchedRoom = db
        .prepare("SELECT id, invite_code, status, settings_json FROM rooms WHERE invite_code = ? AND status != 'closed'")
        .get(inviteCode) as typeof matchedRoom;
      if (matchedRoom) {
        const s = JSON.parse(matchedRoom.settings_json || '{}') as { pairingCode?: string };
        if (String(s.pairingCode || '').toUpperCase() !== pairingCode) {
          res.status(401).json({ error: 'INVALID_PAIRING_CODE' });
          return;
        }
      }
    } else {
      const candidates = db
        .prepare("SELECT id, invite_code, status, settings_json FROM rooms WHERE status != 'closed' ORDER BY created_at DESC LIMIT 200")
        .all() as Array<{ id: string; invite_code: string; status: string; settings_json: string }>;
      matchedRoom = candidates.find((r) => {
        try {
          const s = JSON.parse(r.settings_json || '{}') as { pairingCode?: string };
          return String(s.pairingCode || '').toUpperCase() === pairingCode;
        } catch {
          return false;
        }
      });
    }

    if (!matchedRoom) {
      res.status(404).json({ error: 'PAIRING_ROOM_NOT_FOUND' });
      return;
    }

    const displayToken = signToken(
      { kind: 'display', roomId: matchedRoom.id, inviteCode: matchedRoom.invite_code },
      getSessionSecret(),
      24 * 60 * 60
    );

    const snapshot = getDisplaySnapshotForRoom(matchedRoom.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      displayToken,
      inviteCode: matchedRoom.invite_code,
      ...snapshot,
    });
  });

  app.post('/api/rooms/:inviteCode/display-link-screen', (req: AuthedRequest, res: Response) => {
    const resolved = resolveRoomPlayer(req, req.params.inviteCode);
    if (!resolved) {
      res.status(401).json({ error: 'PLAYER_TOKEN_INVALID' });
      return;
    }
    if (resolved.player.role !== 'host') {
      res.status(403).json({ error: 'HOST_ONLY_ACTION' });
      return;
    }

    const screenCode = String(req.body?.screenCode || '').trim().toUpperCase();
    const pending = pendingDisplays.get(screenCode);
    if (!pending || pending.ws.readyState !== WebSocket.OPEN) {
      pendingDisplays.delete(screenCode);
      res.status(404).json({ error: 'DISPLAY_SCREEN_NOT_FOUND' });
      return;
    }

    const inviteCode = req.params.inviteCode.toUpperCase();
    const displayToken = signToken(
      { kind: 'display', roomId: resolved.roomId, inviteCode },
      getSessionSecret(),
      24 * 60 * 60
    );

    pendingDisplays.delete(screenCode);
    const dClient: DisplaySocketClient = { ws: pending.ws, roomId: resolved.roomId };
    if (!displaySockets.has(resolved.roomId)) {
      displaySockets.set(resolved.roomId, new Set());
    }
    displaySockets.get(resolved.roomId)!.add(dClient);

    pending.ws.on('close', () => {
      const set = displaySockets.get(resolved.roomId);
      if (set) {
        set.delete(dClient);
        if (set.size === 0) displaySockets.delete(resolved.roomId);
      }
    });

    const snapshot = getDisplaySnapshotForRoom(resolved.roomId);
    pending.ws.send(
      JSON.stringify({
        type: 'display_paired',
        displayToken,
        inviteCode,
        ...snapshot,
      })
    );

    res.json({ linked: true, inviteCode, screenCode });
  });

  app.post('/api/rooms/:inviteCode/rotate-pairing', (req: AuthedRequest, res: Response) => {
    const resolved = resolveRoomPlayer(req, req.params.inviteCode);
    if (!resolved) {
      res.status(401).json({ error: 'PLAYER_TOKEN_INVALID' });
      return;
    }
    if (resolved.player.role !== 'host') {
      res.status(403).json({ error: 'HOST_ONLY_ACTION' });
      return;
    }
    const room = db.prepare('SELECT settings_json, invite_code FROM rooms WHERE id = ?').get(resolved.roomId) as {
      settings_json: string;
      invite_code: string;
    };
    const settings = JSON.parse(room.settings_json || '{}') as Record<string, unknown>;
    const nextCode = generateInviteCode(6);
    settings.pairingCode = nextCode;
    db.prepare('UPDATE rooms SET settings_json = ? WHERE id = ?').run(JSON.stringify(settings), resolved.roomId);
    broadcastRoomUpdate(resolved.roomId);
    res.json({
      pairingCode: nextCode,
      displayUrl: `${getBaseUrl(req)}/?display=${room.invite_code}&pair=${nextCode}`,
    });
  });

  app.get('/api/rooms/:inviteCode/display-state', (req: AuthedRequest, res: Response) => {
    const displayAuth = resolveDisplayToken(req);
    const code = req.params.inviteCode.toUpperCase();
    if (displayAuth && displayAuth.inviteCode === code) {
      const snap = getDisplaySnapshotForRoom(displayAuth.roomId);
      if (!snap || (snap.room as { status: string }).status === 'closed') {
        res.status(410).json({ error: 'ROOM_CLOSED' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
      return;
    }

    const playerAuth = resolveRoomPlayer(req, code);
    if (playerAuth) {
      const snap = getDisplaySnapshotForRoom(playerAuth.roomId);
      res.setHeader('Cache-Control', 'no-store');
      res.json(snap);
      return;
    }

    res.status(401).json({ error: 'DISPLAY_TOKEN_INVALID' });
  });

  app.post('/api/rooms/:inviteCode/launch-token', (req: AuthedRequest, res: Response) => {
    const resolved = resolveRoomPlayer(req, req.params.inviteCode);
    if (!resolved) {
      res.status(401).json({ error: 'PLAYER_TOKEN_INVALID' });
      return;
    }
    const room = db.prepare('SELECT id, game_id, host_user_id, status FROM rooms WHERE id = ?').get(resolved.roomId) as {
      id: string;
      game_id: string;
      host_user_id: string;
      status: string;
    };
    const game = db
      .prepare(
        'SELECT game_url, integration_type, integration_verified, price_sar, is_free_default, COALESCE(version_bump, 1) as version_bump FROM games WHERE id = ?'
      )
      .get(room.game_id) as {
      game_url: string;
      integration_type: string;
      integration_verified: number;
      price_sar: number;
      is_free_default: number;
      version_bump: number;
    };
    const hostOwns =
      isAllGamesFreeEnabled() ||
      game.price_sar === 0 ||
      game.is_free_default === 1 ||
      Boolean(db.prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?').get(room.host_user_id, room.game_id));
    if (!hostOwns || room.status === 'closed') {
      res.status(403).json({ error: 'ROOM_NOT_AUTHORIZED' });
      return;
    }

    const signedLaunchToken = signToken(
      {
        roomId: room.id,
        gameId: room.game_id,
        playerId: resolved.player.id,
        displayName: resolved.player.display_name,
        role: resolved.player.role,
        hostVerifiedOwner: true,
        versionBump: Number(game.version_bump || 1),
      },
      getGameSigningSecret(),
      15 * 60
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      launchToken: signedLaunchToken,
      integrationType: game.integration_type,
      integrationVerified: Boolean(game.integration_verified),
      gameUrl: game.game_url,
      versionBump: Number(game.version_bump || 1),
    });
  });

  app.post('/api/integration/verify-token', (req: Request, res: Response) => {
    const token = String(req.body?.token || '');
    const decoded = verifyToken(token, getGameSigningSecret());
    if (!decoded) {
      res.status(401).json({ valid: false, error: 'INVALID_OR_EXPIRED_LAUNCH_TOKEN' });
      return;
    }
    res.json({ valid: true, claims: decoded });
  });

  app.post('/api/rooms/:inviteCode/action', (req: AuthedRequest, res: Response) => {
    // Explicitly reject any attempt from a read-only TV display token
    const attemptedDisplayToken =
      String(req.headers['x-display-token'] || '') ||
      String(req.body?.displayToken || '') ||
      String(req.headers['x-player-token'] || '');
    if (attemptedDisplayToken) {
      const maybeDisplay = verifyToken<SignedPayload & { kind?: string }>(attemptedDisplayToken, getSessionSecret());
      if (maybeDisplay?.kind === 'display') {
        res.status(403).json({ error: 'READ_ONLY_DISPLAY' });
        return;
      }
    }
    if (req.headers.authorization?.startsWith('Bearer ') && !req.headers['x-player-token'] && !req.body?.playerToken) {
      const bearerDecoded = verifyToken<SignedPayload & { kind?: string }>(req.headers.authorization.slice(7).trim(), getSessionSecret());
      if (bearerDecoded?.kind === 'display') {
        res.status(403).json({ error: 'READ_ONLY_DISPLAY' });
        return;
      }
    }

    const resolved = resolveRoomPlayer(req, req.params.inviteCode);
    if (!resolved) {
      res.status(401).json({ error: 'PLAYER_TOKEN_INVALID' });
      return;
    }

    const { roomId, player } = resolved;
    const actionType = String(req.body?.type || '');
    const payload = (req.body?.payload || {}) as Record<string, unknown>;

    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId) as {
      id: string;
      game_id: string;
      host_user_id: string;
      max_players: number;
      status: string;
      settings_json: string;
    };

    if (room.status === 'closed') {
      res.status(410).json({ error: 'ROOM_CLOSED' });
      return;
    }

    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(room.game_id) as {
      id: string;
      min_players: number;
      max_players: number;
      round_duration_sec: number;
    };

    const allPlayers = db
      .prepare('SELECT * FROM room_players WHERE room_id = ? AND is_kicked = 0 ORDER BY joined_at ASC')
      .all(roomId) as unknown as PlayerRow[];

    const now = new Date().toISOString();

    if (actionType === 'leave_room') {
      db.prepare('DELETE FROM room_players WHERE id = ?').run(player.id);
      if (player.role === 'host') {
        const remaining = allPlayers.filter((p) => p.id !== player.id);
        const nextHost = remaining.find((p) => p.user_id) || remaining[0];
        if (nextHost) {
          db.prepare("UPDATE room_players SET role = 'host' WHERE id = ?").run(nextHost.id);
          if (nextHost.user_id) {
            db.prepare('UPDATE rooms SET host_user_id = ? WHERE id = ?').run(nextHost.user_id, roomId);
          }
        } else {
          db.prepare("UPDATE rooms SET status = 'closed', closed_at = ? WHERE id = ?").run(now, roomId);
        }
      }
      broadcastRoomUpdate(roomId);
      res.json({ ok: true });
      return;
    }

    if (actionType === 'switch_team') {
      const nextTeam = payload.team === 'B' ? 'B' : 'A';
      db.prepare('UPDATE room_players SET team = ? WHERE id = ?').run(nextTeam, player.id);
      broadcastRoomUpdate(roomId);
      res.json(getRoomSnapshotForPlayer(roomId, player.id));
      return;
    }

    // Host-only management actions
    if (
      actionType === 'start_round' ||
      actionType === 'restart_round' ||
      actionType === 'close_room' ||
      actionType === 'kick_player' ||
      actionType === 'transfer_host' ||
      actionType === 'update_settings'
    ) {
      if (player.role !== 'host') {
        res.status(403).json({ error: 'HOST_ONLY_ACTION' });
        return;
      }

      if (actionType === 'close_room') {
        db.prepare("UPDATE rooms SET status = 'closed', closed_at = ? WHERE id = ?").run(now, roomId);
        broadcastRoomUpdate(roomId, 'room_closed');
        res.json({ ok: true });
        return;
      }

      if (actionType === 'kick_player') {
        const targetId = String(payload.targetPlayerId || '');
        if (targetId && targetId !== player.id) {
          db.prepare('UPDATE room_players SET is_kicked = 1, is_connected = 0 WHERE id = ? AND room_id = ?').run(
            targetId,
            roomId
          );
          const clients = roomSockets.get(roomId);
          if (clients) {
            for (const c of clients) {
              if (c.playerId === targetId && c.ws.readyState === WebSocket.OPEN) {
                c.ws.send(JSON.stringify({ type: 'kicked' }));
                c.ws.close();
              }
            }
          }
          broadcastRoomUpdate(roomId);
        }
        res.json(getRoomSnapshotForPlayer(roomId, player.id));
        return;
      }

      if (actionType === 'transfer_host') {
        const targetId = String(payload.targetPlayerId || '');
        const target = allPlayers.find((p) => p.id === targetId && p.id !== player.id);
        if (!target) {
          res.status(400).json({ error: 'TARGET_PLAYER_NOT_FOUND' });
          return;
        }
        db.exec('BEGIN IMMEDIATE;');
        try {
          db.prepare("UPDATE room_players SET role = 'player' WHERE id = ?").run(player.id);
          db.prepare("UPDATE room_players SET role = 'host' WHERE id = ?").run(target.id);
          if (target.user_id) {
            db.prepare('UPDATE rooms SET host_user_id = ? WHERE id = ?').run(target.user_id, roomId);
          }
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        broadcastRoomUpdate(roomId);
        res.json(getRoomSnapshotForPlayer(roomId, player.id));
        return;
      }

      if (actionType === 'update_settings') {
        const nextMax = Math.max(
          game.min_players,
          Math.min(game.max_players, Number(payload.maxPlayers || room.max_players))
        );
        const nextName = String(payload.name || '').trim();
        const existingSettings = JSON.parse(room.settings_json || '{}') as Record<string, unknown>;

        if (
          game.id === 'zamo-letters' &&
          (payload.gameMode === 'host_mode' || payload.gameMode === 'player_mode') &&
          payload.gameMode !== existingSettings.gameMode &&
          room.status === 'playing'
        ) {
          res.status(409).json({ error: 'CANNOT_SWITCH_MODE_WHILE_PLAYING' });
          return;
        }

        const lettersPatch: Record<string, unknown> = {};
        if (game.id === 'zamo-letters') {
          if (payload.gameMode === 'host_mode' || payload.gameMode === 'player_mode') {
            lettersPatch.gameMode = payload.gameMode;
          }
          if (typeof payload.teamAName === 'string' && payload.teamAName.trim()) {
            lettersPatch.teamAName = payload.teamAName.trim().slice(0, 32);
          }
          if (typeof payload.teamBName === 'string' && payload.teamBName.trim()) {
            lettersPatch.teamBName = payload.teamBName.trim().slice(0, 32);
          }
          if ([10, 15, 20, 30, 45, 60].includes(Number(payload.roundDurationSec))) {
            lettersPatch.roundDurationSec = Number(payload.roundDurationSec);
          }
          if (['easy', 'medium', 'hard', 'mixed'].includes(String(payload.difficulty))) {
            lettersPatch.difficulty = String(payload.difficulty);
          }
          if (Array.isArray(payload.categories)) {
            lettersPatch.categories = (payload.categories as unknown[])
              .map(String)
              .filter((c) => (LETTERS_CATEGORIES as readonly string[]).includes(c));
          }
          if ([1, 3, 5].includes(Number(payload.totalRounds))) {
            lettersPatch.totalRounds = Number(payload.totalRounds);
          }
          if (['path', 'points', 'both'].includes(String(payload.winCondition))) {
            lettersPatch.winCondition = String(payload.winCondition);
          }
          if (payload.answerRule === 'per_player' || payload.answerRule === 'per_team') {
            lettersPatch.answerRule = payload.answerRule;
          }
          if (typeof payload.soundsEnabled === 'boolean') {
            lettersPatch.soundsEnabled = payload.soundsEnabled;
          }
        }

        const scramblePatch: Record<string, unknown> = {};
        if (game.id === 'scrambled-word') {
          if (payload.mode === 'solo' || payload.mode === 'group') {
            scramblePatch.mode = payload.mode;
          }
          if ([6, 9, 12, 15].includes(Number(payload.totalWords))) {
            scramblePatch.totalWords = Number(payload.totalWords);
          }
          if ([15, 20, 25, 30, 45].includes(Number(payload.roundDurationSec))) {
            scramblePatch.roundDurationSec = Number(payload.roundDurationSec);
          }
          if (typeof payload.teamAName === 'string' && payload.teamAName.trim()) {
            scramblePatch.teamAName = payload.teamAName.trim().slice(0, 32);
          }
          if (typeof payload.teamBName === 'string' && payload.teamBName.trim()) {
            scramblePatch.teamBName = payload.teamBName.trim().slice(0, 32);
          }
          if (typeof payload.soundsEnabled === 'boolean') {
            scramblePatch.soundsEnabled = payload.soundsEnabled;
          }
        }

        const nextSettings = {
          ...existingSettings,
          roundDurationSec: Number(payload.roundDurationSec || existingSettings.roundDurationSec || game.round_duration_sec),
          ...(payload.mode === 'solo' || payload.mode === 'team' || payload.mode === 'group' ? { mode: payload.mode } : {}),
          ...(payload.questionCount !== undefined
            ? { questionCount: Math.max(1, Math.min(10, Math.round(Number(payload.questionCount)))) }
            : {}),
          ...lettersPatch,
          ...scramblePatch,
        };
        if (nextName.length >= 2 && nextName.length <= 48) {
          db.prepare('UPDATE rooms SET name = ?, max_players = ?, settings_json = ? WHERE id = ?').run(
            nextName,
            nextMax,
            JSON.stringify(nextSettings),
            roomId
          );
        } else {
          db.prepare('UPDATE rooms SET max_players = ?, settings_json = ? WHERE id = ?').run(
            nextMax,
            JSON.stringify(nextSettings),
            roomId
          );
        }
        broadcastRoomUpdate(roomId);
        res.json(getRoomSnapshotForPlayer(roomId, player.id));
        return;
      }

      // start_round or restart_round
      const roomSettings = JSON.parse(room.settings_json || '{}') as {
        roundDurationSec?: number;
        mode?: 'solo' | 'team' | 'group';
        gameMode?: 'host_mode' | 'player_mode';
        questionCount?: number;
        totalWords?: number;
      };
      const effectiveMin =
        game.id === 'top-10' && roomSettings.mode === 'team'
          ? 2
          : game.id === 'scrambled-word'
          ? roomSettings.mode === 'solo'
            ? 1
            : 2
          : game.id === 'zamo-letters'
          ? roomSettings.gameMode === 'player_mode'
            ? 2
            : 1
          : game.min_players;
      if (allPlayers.length < effectiveMin) {
        res.status(400).json({
          error: 'NOT_ENOUGH_PLAYERS',
          minPlayers: effectiveMin,
          currentPlayers: allPlayers.length,
        });
        return;
      }

      const lastSession = db
        .prepare('SELECT MAX(round_number) as maxRound FROM game_sessions WHERE room_id = ?')
        .get(roomId) as { maxRound: number | null };
      const roundNumber = (lastSession?.maxRound || 0) + 1;
      const duration = roomSettings.roundDurationSec || game.round_duration_sec || 75;

      const contentRows = db
        .prepare('SELECT payload_json FROM game_content_items WHERE game_id = ? AND is_active = 1')
        .all(game.id) as Array<{ payload_json: string }>;
      const customPayloads = contentRows
        .map((r) => {
          try {
            return JSON.parse(r.payload_json) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .filter((x): x is Record<string, unknown> => x !== null);

      const initialState = createInitialGameState(game.id, allPlayers, roundNumber, duration, customPayloads, roomSettings);
      const sessionId = generateId('ses');

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare("UPDATE game_sessions SET status = 'completed', ended_at = ? WHERE room_id = ? AND status = 'active'").run(
          now,
          roomId
        );
        db.prepare(
          `INSERT INTO game_sessions (id, room_id, game_id, round_number, status, server_state_json, started_at)
           VALUES (?, ?, ?, ?, 'active', ?, ?)`
        ).run(sessionId, roomId, game.id, roundNumber, JSON.stringify(initialState), now);
        db.prepare("UPDATE rooms SET status = 'playing' WHERE id = ?").run(roomId);
        db.prepare('UPDATE games SET play_count = play_count + 1 WHERE id = ?').run(game.id);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }

      broadcastRoomUpdate(roomId);
      res.json(getRoomSnapshotForPlayer(roomId, player.id));
      return;
    }

    // Active gameplay action
    const session = db
      .prepare("SELECT * FROM game_sessions WHERE room_id = ? AND status = 'active' ORDER BY round_number DESC LIMIT 1")
      .get(roomId) as { id: string; server_state_json: string } | undefined;

    if (!session) {
      res.status(400).json({ error: 'NO_ACTIVE_SESSION' });
      return;
    }

    const currentState = JSON.parse(session.server_state_json) as Record<string, unknown>;
    const result = applyGameAction(currentState, player, allPlayers, { type: actionType, payload });

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const [pid, delta] of Object.entries(result.scoreDeltas)) {
        if (delta !== 0) {
          db.prepare('UPDATE room_players SET score = score + ? WHERE id = ?').run(delta, pid);
        }
      }

      if (result.roundEnded) {
        db.prepare(
          "UPDATE game_sessions SET server_state_json = ?, status = 'completed', ended_at = ? WHERE id = ?"
        ).run(JSON.stringify(result.updatedState), now, session.id);
        db.prepare("UPDATE rooms SET status = 'round_ended' WHERE id = ?").run(roomId);
        const updatedPlayers = db
          .prepare('SELECT * FROM room_players WHERE room_id = ? AND is_kicked = 0')
          .all(roomId) as unknown as PlayerRow[];
        persistRoundResults(db, session.id, roomId, updatedPlayers);
      } else {
        db.prepare('UPDATE game_sessions SET server_state_json = ? WHERE id = ?').run(
          JSON.stringify(result.updatedState),
          session.id
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    broadcastRoomUpdate(roomId);
    res.json(getRoomSnapshotForPlayer(roomId, player.id));
  });

  // ------------------------------------------------------------------
  // Support Tickets
  // ------------------------------------------------------------------
  app.post('/api/support/tickets', (req: AuthedRequest, res: Response) => {
    const email = req.user?.email || String(req.body?.email || '').trim();
    const category = String(req.body?.category || 'other');
    const subject = String(req.body?.subject || '').trim();
    const description = String(req.body?.description || '').trim();

    const validCats = ['payment', 'room', 'account', 'game_bug', 'other'];
    if (!email || !email.includes('@') || !validCats.includes(category) || subject.length < 3 || description.length < 5) {
      res.status(400).json({ error: 'INVALID_TICKET_DATA' });
      return;
    }

    const id = generateId('tkt');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO support_tickets (id, user_id, email, category, subject, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    ).run(id, req.user?.id || null, email, category, subject, description, now, now);

    const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
    res.status(201).json({ ticket });
  });

  app.get('/api/support/tickets', requireAuth, (req: AuthedRequest, res: Response) => {
    const tickets = db
      .prepare('SELECT * FROM support_tickets WHERE user_id = ? OR email = ? ORDER BY created_at DESC')
      .all(req.user!.id, req.user!.email);
    res.json({ tickets });
  });

  // ------------------------------------------------------------------
  // Owner & Admin Panel Routes
  // ------------------------------------------------------------------
  app.get('/api/admin/bootstrap-status', (_req: AuthedRequest, res: Response) => {
    const ownerCount = db.prepare('SELECT COUNT(*) as count FROM admin_users').get() as { count: number };
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || '';
    res.json({
      needsBootstrap: ownerCount.count === 0,
      requiresPasscode: Boolean(envPasscode),
    });
  });

  app.post('/api/admin/bootstrap', requireAuth, (req: AuthedRequest, res: Response) => {
    const ownerCount = db.prepare('SELECT COUNT(*) as count FROM admin_users').get() as { count: number };
    if (ownerCount.count > 0) {
      res.status(403).json({ error: 'ADMIN_ALREADY_CLAIMED' });
      return;
    }

    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || '';
    if (envPasscode) {
      const provided = String(req.body?.passcode || '');
      const a = Buffer.from(provided);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'INVALID_BOOTSTRAP_PASSCODE' });
        return;
      }
    }

    const now = new Date().toISOString();
    db.prepare("INSERT INTO admin_users (id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)").run(
      generateId('adm'),
      req.user!.id,
      now
    );
    logAudit(db, req.user!.id, 'owner_claimed', 'admin', req.user!.id, {});
    res.json({ ok: true, user: getUserById(req.user!.id) });
  });

  app.get('/api/admin/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const activeUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }).c;
    const totalGames = (db.prepare('SELECT COUNT(*) as c FROM games WHERE is_archived = 0').get() as { c: number }).c;
    const freeGames = (
      db.prepare('SELECT COUNT(*) as c FROM games WHERE is_archived = 0 AND (is_free_default = 1 OR price_sar = 0)').get() as {
        c: number;
      }
    ).c;
    const paidGames = totalGames - freeGames;
    const totalPurchases = (db.prepare("SELECT COUNT(*) as c FROM orders WHERE status = 'paid'").get() as { c: number }).c;
    const revenueRow = db
      .prepare('SELECT COALESCE(SUM(amount_sar), 0) as total FROM revenue_entries')
      .get() as { total: number };
    const totalRevenueSar = Math.round(Number(revenueRow.total || 0) * 100) / 100;
    const totalRooms = (db.prepare('SELECT COUNT(*) as c FROM rooms').get() as { c: number }).c;
    const activeRooms = (
      db.prepare("SELECT COUNT(*) as c FROM rooms WHERE status != 'closed'").get() as { c: number }
    ).c;
    const totalSessions = (db.prepare('SELECT COUNT(*) as c FROM game_sessions').get() as { c: number }).c;
    const openTickets = (
      db.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status IN ('open', 'in_progress')").get() as {
        c: number;
      }
    ).c;

    const auditLogs = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30')
      .all();

    res.json({
      stats: {
        totalUsers,
        activeUsers,
        totalGames,
        freeGames,
        paidGames,
        totalPurchases,
        totalRevenueSar,
        totalRooms,
        activeRooms,
        totalSessions,
        openTickets,
      },
      auditLogs,
    });
  });

  app.get('/api/admin/games', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const games = db
      .prepare(
        `SELECT games.*,
          (SELECT COUNT(*) FROM game_content_items c WHERE c.game_id = games.id AND c.is_active = 1) as content_count
         FROM games
         ORDER BY display_order ASC, created_at DESC`
      )
      .all();
    res.json({ games });
  });

  app.post('/api/admin/games', requireAdmin, (req: AuthedRequest, res: Response) => {
    const titleAr = String(req.body?.titleAr || '').trim();
    const titleEn = (String(req.body?.titleEn || '').trim() || titleAr).trim();
    const descAr = String(req.body?.descriptionAr || '').trim();
    const descEn = String(req.body?.descriptionEn || '').trim();
    const coverImage = String(req.body?.coverImage || '').trim();
    const gameUrl = String(req.body?.gameUrl || '').trim();
    const priceSar = Math.max(0, Math.round(Number(req.body?.priceSar ?? 0)));
    const minPlayers = Math.max(1, Math.min(20, Math.round(Number(req.body?.minPlayers ?? 2))));
    const maxPlayers = Math.max(minPlayers, Math.min(30, Math.round(Number(req.body?.maxPlayers ?? 10))));
    const roundDurationSec = Math.max(15, Math.min(600, Math.round(Number(req.body?.roundDurationSec ?? 60))));
    const integrationType =
      req.body?.integrationType === 'native_builtin' ? 'native_builtin' : 'external_signed_iframe';
    const isPublished = req.body?.isPublished ? 1 : 0;
    const isFreeDefault = priceSar === 0 || req.body?.isFreeDefault ? 1 : 0;
    const displayOrder = Math.round(Number(req.body?.displayOrder ?? 99));

    if (!titleAr || !gameUrl || !validateSafeUrl(gameUrl, true)) {
      res.status(400).json({ error: 'INVALID_GAME_DATA' });
      return;
    }
    if (coverImage && !coverImage.startsWith('svg:') && !validateSafeUrl(coverImage, true)) {
      res.status(400).json({ error: 'INVALID_COVER_IMAGE' });
      return;
    }

    const slugBase = titleEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'game';
    const id = `${slugBase}-${generateInviteCode(4).toLowerCase()}`;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      if (isFreeDefault) {
        db.prepare(
          `INSERT INTO platform_settings (key, value, updated_at) VALUES ('default_free_game_id', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        ).run(id, now);
      }

      db.prepare(
        `INSERT INTO games (
          id, slug, title_ar, title_en, description_ar, description_en,
          rules_ar, rules_en, cover_image, thumb_image, price_sar,
          min_players, max_players, round_duration_sec, game_url,
          integration_type, integration_verified, is_published, is_archived,
          is_free_default, is_developed, display_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).run(
        id,
        id,
        titleAr,
        titleEn,
        descAr || titleAr,
        descEn || titleEn,
        String(req.body?.rulesAr || ''),
        String(req.body?.rulesEn || ''),
        coverImage || 'svg:whos-the-liar',
        coverImage || 'svg:whos-the-liar',
        priceSar,
        minPlayers,
        maxPlayers,
        roundDurationSec,
        gameUrl,
        integrationType,
        integrationType === 'native_builtin' ? 1 : Number(Boolean(req.body?.integrationVerified)),
        isPublished,
        isFreeDefault,
        integrationType === 'native_builtin' ? 1 : Number(Boolean(req.body?.integrationVerified)),
        displayOrder,
        now
      );

      logAudit(db, req.user!.id, 'admin_game_created', 'game', id, { titleEn, priceSar, integrationType });
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    res.status(201).json({ game });
  });

  app.patch('/api/admin/games/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const now = new Date().toISOString();
    const isFreeDefault =
      req.body?.isFreeDefault !== undefined ? (req.body.isFreeDefault ? 1 : 0) : Number(existing.is_free_default);
    const isPublished =
      req.body?.isPublished !== undefined ? (req.body.isPublished ? 1 : 0) : Number(existing.is_published);
    const isArchived =
      req.body?.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : Number(existing.is_archived);
    const integrationVerified =
      req.body?.integrationVerified !== undefined
        ? req.body.integrationVerified
          ? 1
          : 0
        : Number(existing.integration_verified);
    const isDeveloped =
      String(existing.integration_type) === 'native_builtin' ? 1 : integrationVerified;
    const priceSar =
      req.body?.priceSar !== undefined ? Math.max(0, Math.round(Number(req.body.priceSar))) : Number(existing.price_sar);
    const minPlayers =
      req.body?.minPlayers !== undefined
        ? Math.max(1, Math.min(20, Math.round(Number(req.body.minPlayers))))
        : Number(existing.min_players);
    const maxPlayers =
      req.body?.maxPlayers !== undefined
        ? Math.max(minPlayers, Math.min(30, Math.round(Number(req.body.maxPlayers))))
        : Math.max(minPlayers, Number(existing.max_players));
    const roundDurationSec =
      req.body?.roundDurationSec !== undefined
        ? Math.max(15, Math.min(600, Math.round(Number(req.body.roundDurationSec))))
        : Number(existing.round_duration_sec);
    const displayOrder =
      req.body?.displayOrder !== undefined ? Math.round(Number(req.body.displayOrder)) : Number(existing.display_order);
    const gameUrl = req.body?.gameUrl !== undefined ? String(req.body.gameUrl).trim() : String(existing.game_url);
    const coverImage =
      req.body?.coverImage !== undefined ? String(req.body.coverImage).trim() : String(existing.cover_image);

    if (!validateSafeUrl(gameUrl, true)) {
      res.status(400).json({ error: 'INVALID_GAME_URL' });
      return;
    }
    if (coverImage && !coverImage.startsWith('svg:') && !validateSafeUrl(coverImage, true)) {
      res.status(400).json({ error: 'INVALID_COVER_IMAGE' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      if (isFreeDefault === 1) {
        db.prepare(
          `INSERT INTO platform_settings (key, value, updated_at) VALUES ('default_free_game_id', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
        ).run(req.params.id, now);
      }

      db.prepare(
        `UPDATE games SET
          title_ar = ?, title_en = ?, description_ar = ?, description_en = ?,
          rules_ar = ?, rules_en = ?,
          cover_image = ?, thumb_image = ?, price_sar = ?,
          min_players = ?, max_players = ?, round_duration_sec = ?,
          game_url = ?, integration_verified = ?, is_developed = ?,
          is_published = ?, is_archived = ?, is_free_default = ?, display_order = ?
         WHERE id = ?`
      ).run(
        String(req.body?.titleAr ?? existing.title_ar).trim() || String(existing.title_ar),
        String(req.body?.titleEn ?? existing.title_en).trim() || String(existing.title_en),
        String(req.body?.descriptionAr ?? existing.description_ar).trim(),
        String(req.body?.descriptionEn ?? existing.description_en).trim(),
        String(req.body?.rulesAr ?? existing.rules_ar).trim(),
        String(req.body?.rulesEn ?? existing.rules_en).trim(),
        coverImage || String(existing.cover_image),
        coverImage || String(existing.thumb_image),
        priceSar,
        minPlayers,
        maxPlayers,
        roundDurationSec,
        gameUrl,
        integrationVerified,
        isDeveloped,
        isPublished,
        isArchived,
        isFreeDefault,
        displayOrder,
        req.params.id
      );

      logAudit(db, req.user!.id, 'admin_game_updated', 'game', req.params.id, {
        priceSar,
        isPublished,
        isFreeDefault,
        integrationVerified,
        minPlayers,
        maxPlayers,
        roundDurationSec,
      });
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const updated = db
      .prepare(
        `SELECT games.*,
          (SELECT COUNT(*) FROM game_content_items c WHERE c.game_id = games.id AND c.is_active = 1) as content_count
         FROM games WHERE id = ?`
      )
      .get(req.params.id);
    res.json({ game: updated });
  });

  app.post('/api/admin/games/:id/refresh-version', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = Number(existing.version_bump || 1) + 1;
    db.prepare('UPDATE games SET version_bump = ?, last_refreshed_at = ? WHERE id = ?').run(
      nextVersion,
      now,
      req.params.id
    );

    logAudit(db, req.user!.id, 'admin_game_version_refreshed', 'game', req.params.id, {
      versionBump: nextVersion,
    });

    const activeRooms = db
      .prepare("SELECT id FROM rooms WHERE game_id = ? AND status IN ('waiting', 'playing', 'round_ended')")
      .all(req.params.id) as Array<{ id: string }>;
    for (const r of activeRooms) {
      broadcastRoomUpdate(r.id, 'game_version_updated');
    }

    const updated = db
      .prepare(
        `SELECT games.*,
          (SELECT COUNT(*) FROM game_content_items c WHERE c.game_id = games.id AND c.is_active = 1) as content_count
         FROM games WHERE id = ?`
      )
      .get(req.params.id);
    res.json({ ok: true, versionBump: nextVersion, lastRefreshedAt: now, game: updated });
  });

  const normalizeContentItem = (
    gameId: string,
    raw: Record<string, unknown> | undefined
  ): { itemType: string; payload: Record<string, unknown> } | null => {
    if (!raw || typeof raw !== 'object') return null;

    if (gameId === 'zamo-words' || gameId === 'draw-and-guess') {
      const ar = String(raw.ar || '').trim().slice(0, 80);
      const en = (String(raw.en || '').trim() || ar).slice(0, 80);
      if (!ar) return null;
      return {
        itemType: gameId === 'zamo-words' ? 'word' : 'draw_word',
        payload: { ar, en },
      };
    }

    if (gameId === 'odd-one-out') {
      const catAr = String(raw.catAr || '').trim().slice(0, 80);
      const catEn = (String(raw.catEn || '').trim() || catAr).slice(0, 80);
      const majorityAr = String(raw.majorityAr || '').trim().slice(0, 80);
      const majorityEn = (String(raw.majorityEn || '').trim() || majorityAr).slice(0, 80);
      const oddAr = String(raw.oddAr || '').trim().slice(0, 80);
      const oddEn = (String(raw.oddEn || '').trim() || oddAr).slice(0, 80);
      if (!catAr || !majorityAr || !oddAr) return null;
      return {
        itemType: 'pair',
        payload: { catAr, catEn, majorityAr, majorityEn, oddAr, oddEn },
      };
    }

    if (gameId === 'quick-answer') {
      const qAr = String(raw.qAr || '').trim().slice(0, 240);
      const qEn = (String(raw.qEn || '').trim() || qAr).slice(0, 240);
      const rawOptsAr = Array.isArray(raw.optsAr) ? raw.optsAr : [];
      const rawOptsEn = Array.isArray(raw.optsEn) ? raw.optsEn : [];
      const optsAr = rawOptsAr.slice(0, 4).map((o) => String(o || '').trim().slice(0, 100));
      if (!qAr || optsAr.length !== 4 || optsAr.some((o) => !o)) return null;
      const optsEn = optsAr.map((arVal, idx) => String(rawOptsEn[idx] || '').trim().slice(0, 100) || arVal);
      const correct = Math.round(Number(raw.correct));
      if (!Number.isFinite(correct) || correct < 0 || correct > 3) return null;
      return {
        itemType: 'trivia',
        payload: { qAr, qEn, optsAr, optsEn, correct },
      };
    }

    if (gameId === 'dont-say-it') {
      const targetAr = String(raw.targetAr || '').trim().slice(0, 80);
      const targetEn = (String(raw.targetEn || '').trim() || targetAr).slice(0, 80);
      const forbiddenAr = (Array.isArray(raw.forbiddenAr) ? raw.forbiddenAr : [])
        .map((w) => String(w || '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 6);
      if (!targetAr || forbiddenAr.length === 0) return null;
      const rawForbEn = Array.isArray(raw.forbiddenEn) ? raw.forbiddenEn : [];
      const forbiddenEn = forbiddenAr.map((arVal, idx) => String(rawForbEn[idx] || '').trim().slice(0, 60) || arVal);
      return {
        itemType: 'taboo',
        payload: { targetAr, targetEn, forbiddenAr, forbiddenEn },
      };
    }

    if (gameId === 'whos-the-liar') {
      const catAr = String(raw.catAr || '').trim().slice(0, 80);
      const catEn = (String(raw.catEn || '').trim() || catAr).slice(0, 80);
      const wordAr = String(raw.wordAr || '').trim().slice(0, 80);
      const wordEn = (String(raw.wordEn || '').trim() || wordAr).slice(0, 80);
      if (!catAr || !wordAr) return null;
      return {
        itemType: 'liar_topic',
        payload: { catAr, catEn, wordAr, wordEn },
      };
    }

    if (gameId === 'top-10') {
      const qAr = String(raw.qAr || '').trim().slice(0, 200);
      const qEn = (String(raw.qEn || '').trim() || qAr).slice(0, 200);
      const diffRaw = String(raw.difficulty || 'medium');
      const difficulty: Top10Difficulty =
        diffRaw === 'easy' || diffRaw === 'hard' ? diffRaw : 'medium';
      const defaultPts = TOP_10_POINTS_BY_DIFFICULTY[difficulty];
      const rawAnswers = Array.isArray(raw.answers) ? raw.answers : [];
      const answers = rawAnswers
        .slice(0, 10)
        .map((a, idx) => {
          const item = (a || {}) as Record<string, unknown>;
          const ar = String(item.ar || '').trim().slice(0, 90);
          const en = (String(item.en || '').trim() || ar).slice(0, 90);
          const aliases = (Array.isArray(item.aliases) ? item.aliases : [])
            .map((al) => String(al || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 8);
          const points = Math.max(
            5,
            Math.min(500, Math.round(Number(item.points || defaultPts[idx] || 15)))
          );
          return { rank: idx + 1, ar, en, aliases, points };
        })
        .filter((a) => a.ar.length > 0)
        .map((a, idx) => ({ ...a, rank: idx + 1 }));

      if (!qAr || answers.length < 3) return null;
      return {
        itemType: 'top10',
        payload: { qAr, qEn, difficulty, answers },
      };
    }

    const ar = String(raw.ar || '').trim().slice(0, 120);
    const en = (String(raw.en || '').trim() || ar).slice(0, 120);
    if (!ar) return null;
    return { itemType: 'word', payload: { ar, en } };
  };

  app.get('/api/admin/games/:id/content', requireAdmin, (req: AuthedRequest, res: Response) => {
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM game_content_items WHERE game_id = ? ORDER BY created_at DESC, id ASC')
      .all(req.params.id) as Array<{
      id: string;
      game_id: string;
      item_type: string;
      payload_json: string;
      is_active: number;
      created_at: string;
    }>;

    const items = rows.map((r) => ({
      id: r.id,
      game_id: r.game_id,
      item_type: r.item_type,
      payload: JSON.parse(r.payload_json) as Record<string, unknown>,
      is_active: r.is_active,
      created_at: r.created_at,
    }));

    res.json({ game, items });
  });

  app.post('/api/admin/games/:id/content', requireAdmin, (req: AuthedRequest, res: Response) => {
    const game = db.prepare('SELECT id FROM games WHERE id = ?').get(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }

    const normalized = normalizeContentItem(req.params.id, req.body?.payload as Record<string, unknown> | undefined);
    if (!normalized) {
      res.status(400).json({ error: 'INVALID_CONTENT_ITEM' });
      return;
    }

    const id = generateId('gci');
    const now = new Date().toISOString();
    const isActive = req.body?.isActive === false ? 0 : 1;

    db.prepare(
      `INSERT INTO game_content_items (id, game_id, item_type, payload_json, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.params.id, normalized.itemType, JSON.stringify(normalized.payload), isActive, now);

    logAudit(db, req.user!.id, 'admin_game_content_added', 'game_content', id, {
      gameId: req.params.id,
      itemType: normalized.itemType,
    });

    res.status(201).json({
      item: {
        id,
        game_id: req.params.id,
        item_type: normalized.itemType,
        payload: normalized.payload,
        is_active: isActive,
        created_at: now,
      },
    });
  });

  app.patch('/api/admin/games/:id/content/:itemId', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db
      .prepare('SELECT * FROM game_content_items WHERE id = ? AND game_id = ?')
      .get(req.params.itemId, req.params.id) as
      | {
          id: string;
          game_id: string;
          item_type: string;
          payload_json: string;
          is_active: number;
          created_at: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'CONTENT_ITEM_NOT_FOUND' });
      return;
    }

    let payload = JSON.parse(existing.payload_json) as Record<string, unknown>;
    if (req.body?.payload !== undefined) {
      const normalized = normalizeContentItem(req.params.id, req.body.payload as Record<string, unknown>);
      if (!normalized) {
        res.status(400).json({ error: 'INVALID_CONTENT_ITEM' });
        return;
      }
      payload = normalized.payload;
    }

    const isActive =
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

    db.prepare('UPDATE game_content_items SET payload_json = ?, is_active = ? WHERE id = ?').run(
      JSON.stringify(payload),
      isActive,
      existing.id
    );

    logAudit(db, req.user!.id, 'admin_game_content_updated', 'game_content', existing.id, {
      gameId: req.params.id,
      isActive,
    });

    res.json({
      item: {
        id: existing.id,
        game_id: existing.game_id,
        item_type: existing.item_type,
        payload,
        is_active: isActive,
        created_at: existing.created_at,
      },
    });
  });

  app.delete('/api/admin/games/:id/content/:itemId', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db
      .prepare('SELECT id FROM game_content_items WHERE id = ? AND game_id = ?')
      .get(req.params.itemId, req.params.id) as { id: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'CONTENT_ITEM_NOT_FOUND' });
      return;
    }

    db.prepare('DELETE FROM game_content_items WHERE id = ?').run(existing.id);
    logAudit(db, req.user!.id, 'admin_game_content_deleted', 'game_content', existing.id, {
      gameId: req.params.id,
    });

    res.json({ deleted: true, id: existing.id });
  });

  app.get('/api/admin/users', requireAdmin, (req: AuthedRequest, res: Response) => {
    const q = `%${String(req.query.q || '').trim()}%`;
    // Strictly select ONLY non-sensitive columns (never password_hash or tokens!)
    const users = db
      .prepare(
        `SELECT id, email, display_name, avatar_id, email_verified, status, suspended_reason, free_game_claimed, created_at
         FROM users
         WHERE email LIKE ? OR display_name LIKE ?
         ORDER BY created_at DESC
         LIMIT 100`
      )
      .all(q, q) as Array<Record<string, unknown>>;

    const enriched = users.map((u) => {
      const ownedGames = db
        .prepare(
          `SELECT ug.game_id, ug.acquisition_type, ug.granted_at, g.title_ar, g.title_en
           FROM user_games ug JOIN games g ON g.id = ug.game_id
           WHERE ug.user_id = ?`
        )
        .all(String(u.id));
      const purchases = db
        .prepare('SELECT id, game_id, amount_sar, status, created_at FROM orders WHERE user_id = ?')
        .all(String(u.id));
      return { ...u, ownedGames, purchases };
    });

    res.json({ users: enriched });
  });

  app.post('/api/admin/users/:id/suspend', requireAdmin, (req: AuthedRequest, res: Response) => {
    const status = req.body?.status === 'active' ? 'active' : 'suspended';
    const reason = String(req.body?.reason || '').trim();
    if (req.params.id === req.user!.id) {
      res.status(400).json({ error: 'CANNOT_SUSPEND_SELF' });
      return;
    }
    db.prepare('UPDATE users SET status = ?, suspended_reason = ?, updated_at = ? WHERE id = ?').run(
      status,
      reason,
      new Date().toISOString(),
      req.params.id
    );
    logAudit(db, req.user!.id, `admin_user_${status}`, 'user', req.params.id, { reason });
    res.json({ ok: true });
  });

  app.post('/api/admin/users/:id/grant-game', requireAdmin, (req: AuthedRequest, res: Response) => {
    const gameId = String(req.body?.gameId || '').trim();
    const game = db.prepare('SELECT id FROM games WHERE id = ?').get(gameId);
    if (!game) {
      res.status(404).json({ error: 'GAME_NOT_FOUND' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO user_games (id, user_id, game_id, acquisition_type, granted_at)
       VALUES (?, ?, ?, 'admin_grant', ?)`
    ).run(generateId('ug'), req.params.id, gameId, now);

    logAudit(db, req.user!.id, 'admin_grant_game', 'user', req.params.id, { gameId });
    res.json({ ok: true });
  });

  app.get('/api/admin/rooms', requireAdmin, (_req: AuthedRequest, res: Response) => {
    // Never expose room passwords or password_hash!
    const rooms = db
      .prepare(
        `SELECT r.id, r.name, r.invite_code, r.max_players, r.has_password, r.status, r.created_at, r.closed_at,
                g.title_ar as game_title_ar, g.title_en as game_title_en,
                u.display_name as host_name,
                (SELECT COUNT(*) FROM room_players rp WHERE rp.room_id = r.id AND rp.is_kicked = 0) as player_count
         FROM rooms r
         JOIN games g ON g.id = r.game_id
         JOIN users u ON u.id = r.host_user_id
         ORDER BY r.created_at DESC
         LIMIT 100`
      )
      .all();
    res.json({ rooms });
  });

  app.post('/api/admin/rooms/:id/close', requireAdmin, (req: AuthedRequest, res: Response) => {
    const now = new Date().toISOString();
    db.prepare("UPDATE rooms SET status = 'closed', closed_at = ? WHERE id = ?").run(now, req.params.id);
    logAudit(db, req.user!.id, 'admin_room_closed', 'room', req.params.id, {});
    broadcastRoomUpdate(req.params.id, 'room_closed');
    res.json({ ok: true });
  });

  app.get('/api/admin/sales', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const orders = db
      .prepare(
        `SELECT o.id, o.amount_sar, o.currency, o.status, o.created_at,
                u.email as buyer_email, u.display_name as buyer_name,
                g.title_ar, g.title_en,
                p.provider_payment_id, p.payment_method, p.verified_at
         FROM orders o
         JOIN users u ON u.id = o.user_id
         JOIN games g ON g.id = o.game_id
         LEFT JOIN payments p ON p.order_id = o.id
         ORDER BY o.created_at DESC
         LIMIT 100`
      )
      .all();
    const totalRevenueSar = (
      db.prepare("SELECT COALESCE(SUM(amount_sar), 0) as total FROM orders WHERE status = 'paid'").get() as {
        total: number;
      }
    ).total;
    res.json({ orders, totalRevenueSar });
  });

  app.get('/api/admin/payments-gateway', requireAdmin, (req: AuthedRequest, res: Response) => {
    const getSetting = (k: string, fallback = '') =>
      (db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(k) as { value: string } | undefined)?.value ??
      fallback;
    const gw = getPaymentGatewayStatus();
    const pendingOrders = db
      .prepare(
        `SELECT o.id, o.amount_sar, o.currency, o.status, o.created_at,
                u.email as buyer_email, u.display_name as buyer_name,
                g.title_ar, g.title_en,
                bt.id as transfer_id, bt.sender_name, bt.bank_name as transfer_bank_name,
                bt.reference_number, bt.notes as transfer_notes, bt.status as transfer_status,
                bt.created_at as transfer_submitted_at
         FROM orders o
         JOIN users u ON u.id = o.user_id
         JOIN games g ON g.id = o.game_id
         LEFT JOIN bank_transfers bt ON bt.order_id = o.id
         WHERE o.status = 'pending'
         ORDER BY CASE WHEN bt.status = 'submitted' THEN 0 ELSE 1 END, o.created_at DESC
         LIMIT 50`
      )
      .all();

    res.json({
      gateway: gw,
      webhookUrl: `${getBaseUrl(req)}/api/webhooks/moyasar`,
      bankWebhookUrl: `${getBaseUrl(req)}/api/webhooks/bank-transfer`,
      bankWebhookConfigured: Boolean(process.env.BANK_WEBHOOK_SECRET?.trim()),
      activationStatus: gw.configured ? 'active' : getSetting('moyasar_activation_status', 'pending_activation'),
      merchantRef: getSetting('moyasar_merchant_ref', ''),
      pendingInstructionsAr: getSetting('moyasar_pending_instructions_ar', ''),
      pendingInstructionsEn: getSetting('moyasar_pending_instructions_en', ''),
      bankTransfer: {
        enabled: getSetting('bank_transfer_enabled', '1') === '1',
        bankName: getSetting('bank_name', ''),
        accountHolder: getSetting('bank_account_holder', ''),
        iban: getSetting('bank_iban', ''),
        extraNote: getSetting('bank_extra_note', ''),
      },
      pendingOrders,
    });
  });

  app.patch('/api/admin/payments-gateway', requireAdmin, (req: AuthedRequest, res: Response) => {
    const now = new Date().toISOString();
    const upsert = db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );

    const status = String(req.body?.activationStatus || 'pending_activation');
    if (['pending_activation', 'in_review', 'active'].includes(status)) {
      upsert.run('moyasar_activation_status', status, now);
    }
    if (req.body?.merchantRef !== undefined) {
      upsert.run('moyasar_merchant_ref', String(req.body.merchantRef).trim().slice(0, 120), now);
    }
    if (req.body?.pendingInstructionsAr !== undefined) {
      upsert.run('moyasar_pending_instructions_ar', String(req.body.pendingInstructionsAr).trim().slice(0, 500), now);
    }
    if (req.body?.pendingInstructionsEn !== undefined) {
      upsert.run('moyasar_pending_instructions_en', String(req.body.pendingInstructionsEn).trim().slice(0, 500), now);
    }

    if (req.body?.bankTransfer !== undefined && typeof req.body.bankTransfer === 'object') {
      const bt = req.body.bankTransfer as Record<string, unknown>;
      if (bt.enabled !== undefined) {
        upsert.run('bank_transfer_enabled', bt.enabled ? '1' : '0', now);
      }
      if (bt.bankName !== undefined) {
        upsert.run('bank_name', String(bt.bankName).trim().slice(0, 120), now);
      }
      if (bt.accountHolder !== undefined) {
        upsert.run('bank_account_holder', String(bt.accountHolder).trim().slice(0, 120), now);
      }
      if (bt.iban !== undefined) {
        upsert.run('bank_iban', String(bt.iban).trim().slice(0, 64), now);
      }
      if (bt.extraNote !== undefined) {
        upsert.run('bank_extra_note', String(bt.extraNote).trim().slice(0, 300), now);
      }
    }

    logAudit(db, req.user!.id, 'admin_moyasar_settings_updated', 'platform_settings', 'payments', { status });
    res.json({ ok: true });
  });

  app.post('/api/admin/orders/:id/confirm-manual', requireAdmin, (req: AuthedRequest, res: Response) => {
    const order = db
      .prepare('SELECT id, user_id, game_id, amount_sar, currency, status FROM orders WHERE id = ?')
      .get(req.params.id) as
      | { id: string; user_id: string; game_id: string; amount_sar: number; currency: string; status: string }
      | undefined;

    if (!order) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }
    if (order.status === 'paid') {
      res.json({ ok: true, alreadyPaid: true });
      return;
    }

    const transferRow = db
      .prepare('SELECT reference_number FROM bank_transfers WHERE order_id = ?')
      .get(order.id) as { reference_number: string } | undefined;

    const ref = String(req.body?.reference || transferRow?.reference_number || '').trim() || `ADMIN-${Date.now()}`;
    const result = verifyAndFulfillOrder(db, {
      orderId: order.id,
      providerPaymentId: `manual_${order.id}_${ref}`,
      amountHalalas: Math.round(order.amount_sar * 100),
      currency: order.currency,
      paymentMethod: transferRow ? 'bank_transfer_manual_verified' : 'manual_transfer_pending_moyasar',
      rawPayload: JSON.stringify({ confirmedBy: req.user!.email, reference: ref }),
      source: 'gateway_api_check',
    });

    if (!result.fulfilled) {
      res.status(400).json({ error: result.reason || 'MANUAL_CONFIRM_FAILED' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE bank_transfers SET status = 'confirmed', reviewed_by = ?, updated_at = ? WHERE order_id = ?`
    ).run(req.user!.email, now, order.id);

    logAudit(db, req.user!.id, 'admin_manual_order_confirmed', 'order', order.id, { reference: ref });
    res.json({ ok: true });
  });

  app.post('/api/admin/orders/:id/reject-bank-transfer', requireAdmin, (req: AuthedRequest, res: Response) => {
    const now = new Date().toISOString();
    const result = db
      .prepare(`UPDATE bank_transfers SET status = 'rejected', reviewed_by = ?, updated_at = ? WHERE order_id = ?`)
      .run(req.user!.email, now, req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'TRANSFER_NOT_FOUND' });
      return;
    }
    logAudit(db, req.user!.id, 'admin_bank_transfer_rejected', 'order', req.params.id, {});
    res.json({ ok: true });
  });

  app.get('/api/admin/tickets', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const tickets = db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100').all();
    res.json({ tickets });
  });

  app.post('/api/admin/tickets/:id/reply', requireAdmin, (req: AuthedRequest, res: Response) => {
    const reply = String(req.body?.reply || '').trim();
    const status = ['open', 'in_progress', 'resolved', 'closed'].includes(String(req.body?.status))
      ? String(req.body?.status)
      : 'resolved';
    db.prepare(
      'UPDATE support_tickets SET admin_reply = ?, replied_by = ?, status = ?, updated_at = ? WHERE id = ?'
    ).run(reply, req.user!.display_name, status, new Date().toISOString(), req.params.id);
    logAudit(db, req.user!.id, 'admin_ticket_replied', 'support_ticket', req.params.id, { status });
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
    const now = new Date().toISOString();
    if (req.body?.customLogoUrl !== undefined) {
      const url = String(req.body.customLogoUrl).trim();
      if (url && !validateSafeUrl(url, true)) {
        res.status(400).json({ error: 'INVALID_LOGO_URL' });
        return;
      }
      db.prepare(
        `INSERT INTO platform_settings (key, value, updated_at) VALUES ('custom_logo_url', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).run(url, now);
    }
    if (Array.isArray(req.body?.defaultFreeGameIds)) {
      const ids = (req.body.defaultFreeGameIds as unknown[]).map((x) => String(x).trim()).filter(Boolean);
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare('UPDATE games SET is_free_default = 0').run();
        for (const gid of ids) {
          db.prepare('UPDATE games SET is_free_default = 1 WHERE id = ?').run(gid);
        }
        if (ids.length > 0) {
          db.prepare(
            `INSERT INTO platform_settings (key, value, updated_at) VALUES ('default_free_game_id', ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
          ).run(ids[0], now);
        }
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    } else if (req.body?.defaultFreeGameId !== undefined) {
      const gid = String(req.body.defaultFreeGameId).trim();
      const exists = db.prepare('SELECT id FROM games WHERE id = ?').get(gid);
      if (!exists) {
        res.status(404).json({ error: 'GAME_NOT_FOUND' });
        return;
      }
      db.prepare('UPDATE games SET is_free_default = 1 WHERE id = ?').run(gid);
      db.prepare(
        `INSERT INTO platform_settings (key, value, updated_at) VALUES ('default_free_game_id', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).run(gid, now);
    }
    logAudit(db, req.user!.id, 'admin_settings_updated', 'platform_settings', 'global', {});
    res.json({ ok: true });
  });

  app.get('/api/admin/ads', requireAdmin, (req: AuthedRequest, res: Response) => {
    const gamesStats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN price_sar = 0 OR is_free_default = 1 THEN 1 ELSE 0 END) as freeCount
         FROM games WHERE is_archived = 0`
      )
      .get() as { total: number; freeCount: number };

    res.json({
      allGamesFree: isAllGamesFreeEnabled(),
      totalGames: gamesStats.total || 0,
      freeGamesCount: gamesStats.freeCount || 0,
      adsense: getAdsenseConfig(),
      welcomeAd: getWelcomeAdConfig(),
      sponsorAds: getSponsorAds(true),
      adsTxtUrl: `${getBaseUrl(req)}/ads.txt`,
    });
  });

  app.patch('/api/admin/ads', requireAdmin, (req: AuthedRequest, res: Response) => {
    const now = new Date().toISOString();
    const upsert = db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );

    if (req.body?.makeAllGamesFree === true || req.body?.allGamesFree !== undefined) {
      const makeFree = req.body?.makeAllGamesFree === true || Boolean(req.body.allGamesFree);
      upsert.run('all_games_free', makeFree ? '1' : '0', now);
      if (makeFree) {
        db.prepare('UPDATE games SET price_sar = 0, is_free_default = 1').run();
      }
      logAudit(db, req.user!.id, 'admin_all_games_free_toggled', 'platform_settings', 'all_games_free', { makeFree });
    }

    if (req.body?.adsense && typeof req.body.adsense === 'object') {
      const raw = req.body.adsense as Record<string, unknown>;
      const clientId = String(raw.clientId || '').trim();
      if (clientId && !/^ca-pub-\d{10,20}$/.test(clientId)) {
        res.status(400).json({ error: 'INVALID_ADSENSE_CLIENT_ID' });
        return;
      }
      const sanitizeSlot = (v: unknown) =>
        String(v || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 40);

      const nextAdsense = {
        enabled: Boolean(raw.enabled),
        clientId,
        homeTopSlot: sanitizeSlot(raw.homeTopSlot),
        homeBottomSlot: sanitizeSlot(raw.homeBottomSlot),
        roomSlot: sanitizeSlot(raw.roomSlot),
      };
      upsert.run('adsense_config', JSON.stringify(nextAdsense), now);
      logAudit(db, req.user!.id, 'admin_adsense_updated', 'platform_settings', 'adsense', {
        enabled: nextAdsense.enabled,
        hasClientId: Boolean(nextAdsense.clientId),
      });
    }

    if (req.body?.welcomeAd && typeof req.body.welcomeAd === 'object') {
      const raw = req.body.welcomeAd as Record<string, unknown>;
      const imageUrl = String(raw.imageUrl || '').trim();
      const ctaUrl = String(raw.ctaUrl || '').trim();
      if (imageUrl && !validateSafeUrl(imageUrl, true)) {
        res.status(400).json({ error: 'INVALID_WELCOME_AD_IMAGE_URL' });
        return;
      }
      if (ctaUrl && !validateSafeUrl(ctaUrl, true)) {
        res.status(400).json({ error: 'INVALID_WELCOME_AD_CTA_URL' });
        return;
      }
      const prev = getWelcomeAdConfig();
      const nextWelcome = {
        enabled: Boolean(raw.enabled),
        titleAr: String(raw.titleAr || '').trim().slice(0, 120),
        titleEn: String(raw.titleEn || '').trim().slice(0, 120),
        bodyAr: String(raw.bodyAr || '').trim().slice(0, 600),
        bodyEn: String(raw.bodyEn || '').trim().slice(0, 600),
        imageUrl,
        ctaTextAr: String(raw.ctaTextAr || '').trim().slice(0, 60),
        ctaTextEn: String(raw.ctaTextEn || '').trim().slice(0, 60),
        ctaUrl,
        displayFrequency: raw.displayFrequency === 'every_visit' ? 'every_visit' : 'once_per_session',
        version: (prev.version || 1) + 1,
      };
      upsert.run('welcome_ad_config', JSON.stringify(nextWelcome), now);
      logAudit(db, req.user!.id, 'admin_welcome_ad_updated', 'platform_settings', 'welcome_ad', {
        enabled: nextWelcome.enabled,
        displayFrequency: nextWelcome.displayFrequency,
      });
    }

    if (Array.isArray(req.body?.sponsorAds)) {
      const sanitizedList = [];
      for (const rawItem of req.body.sponsorAds as Array<Record<string, unknown>>) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const imageUrl = String(rawItem.imageUrl || '').trim();
        const ctaUrl = String(rawItem.ctaUrl || '').trim();
        if (imageUrl && !validateSafeUrl(imageUrl, true)) {
          res.status(400).json({ error: 'INVALID_WELCOME_AD_IMAGE_URL' });
          return;
        }
        if (ctaUrl && !validateSafeUrl(ctaUrl, true)) {
          res.status(400).json({ error: 'INVALID_WELCOME_AD_CTA_URL' });
          return;
        }
        const placements = Array.isArray(rawItem.placements)
          ? Array.from(
              new Set(
                rawItem.placements
                  .map((p) => String(p))
                  .filter((p) => VALID_SPONSOR_PLACEMENTS.has(p))
              )
            )
          : [];
        sanitizedList.push({
          id: String(rawItem.id || generateId('ad')).slice(0, 60),
          enabled: Boolean(rawItem.enabled),
          sponsorTagAr: String(rawItem.sponsorTagAr || '').trim().slice(0, 60),
          sponsorTagEn: String(rawItem.sponsorTagEn || '').trim().slice(0, 60),
          titleAr: String(rawItem.titleAr || '').trim().slice(0, 120),
          titleEn: String(rawItem.titleEn || '').trim().slice(0, 120),
          bodyAr: String(rawItem.bodyAr || '').trim().slice(0, 500),
          bodyEn: String(rawItem.bodyEn || '').trim().slice(0, 500),
          imageUrl,
          ctaTextAr: String(rawItem.ctaTextAr || '').trim().slice(0, 60),
          ctaTextEn: String(rawItem.ctaTextEn || '').trim().slice(0, 60),
          ctaUrl,
          placements,
          displayFrequency: rawItem.displayFrequency === 'every_visit' ? 'every_visit' : 'once_per_session',
          dealPriceSar: (() => {
            const n = Number(rawItem.dealPriceSar || 0);
            return Number.isFinite(n) ? Math.max(0, Math.min(100_000_000, Math.round(n * 100) / 100)) : 0;
          })(),
          updatedAt: String(rawItem.updatedAt || now),
        });
      }
      upsert.run('sponsor_ads_config', JSON.stringify(sanitizedList), now);
      syncSponsorAdsRevenue(sanitizedList, req.user!.id);
      logAudit(db, req.user!.id, 'admin_sponsor_ads_updated', 'platform_settings', 'sponsor_ads', {
        count: sanitizedList.length,
        activeCount: sanitizedList.filter((a) => a.enabled).length,
      });
    }

    res.json({
      ok: true,
      allGamesFree: isAllGamesFreeEnabled(),
      adsense: getAdsenseConfig(),
      welcomeAd: getWelcomeAdConfig(),
      sponsorAds: getSponsorAds(true),
    });
  });

  // ------------------------------------------------------------------
  // Admin: ZAMO Letters Question Bank (CRUD, Duplicate Scan, CSV/XLSX)
  // ------------------------------------------------------------------
  function parseLettersDbRows() {
    const rows = db
      .prepare("SELECT id, payload_json, is_active, created_at FROM game_content_items WHERE game_id = 'zamo-letters' ORDER BY created_at DESC, id ASC")
      .all() as Array<{ id: string; payload_json: string; is_active: number; created_at: string }>;

    return rows
      .map((r) => {
        try {
          const payload = JSON.parse(r.payload_json) as LettersQuestion;
          return {
            id: r.id,
            payload,
            isActive: Boolean(r.is_active),
            createdAt: r.created_at,
          };
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  app.get('/api/admin/letters-questions', requireAdmin, (req: AuthedRequest, res: Response) => {
    const all = parseLettersDbRows();
    const search = String(req.query.search || '').trim().toLowerCase();
    const letter = String(req.query.letter || '').trim();
    const category = String(req.query.category || '').trim();
    const difficulty = String(req.query.difficulty || '').trim();
    const status = String(req.query.status || 'all').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.max(10, Math.min(100, Number(req.query.limit || 25)));

    const byLetter: Record<string, { total: number; published: number }> = {};
    for (const l of ARABIC_LETTERS) byLetter[l] = { total: 0, published: 0 };

    let publishedCount = 0;
    let hiddenCount = 0;
    for (const row of all) {
      if (row.isActive) publishedCount++;
      else hiddenCount++;
      if (!byLetter[row.payload.letter]) byLetter[row.payload.letter] = { total: 0, published: 0 };
      byLetter[row.payload.letter].total += 1;
      if (row.isActive) byLetter[row.payload.letter].published += 1;
    }

    const filtered = all.filter((row) => {
      if (letter && row.payload.letter !== letter) return false;
      if (category && row.payload.category !== category) return false;
      if (difficulty && row.payload.difficulty !== difficulty) return false;
      if (status === 'published' && !row.isActive) return false;
      if (status === 'hidden' && row.isActive) return false;
      if (search) {
        const hay = `${row.payload.questionAr} ${row.payload.answerAr} ${(row.payload.altAnswers || []).join(' ')} ${row.payload.category}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    res.json({
      items: paged.map((r) => ({
        ...r.payload,
        id: r.id,
        isActive: r.isActive,
        createdAt: r.createdAt,
      })),
      totalFiltered: filtered.length,
      page,
      limit,
      stats: {
        totalCount: all.length,
        publishedCount,
        hiddenCount,
        byLetter,
      },
      letters: ARABIC_LETTERS,
      categories: LETTERS_CATEGORIES,
    });
  });

  app.post('/api/admin/letters-questions', requireAdmin, (req: AuthedRequest, res: Response) => {
    const rawLetter = String(req.body?.letter || '').trim();
    const mappedLetter = rawLetter === 'ه' || rawLetter === 'هـ' ? 'هـ' : rawLetter === 'ا' ? 'أ' : rawLetter;
    if (!(ARABIC_LETTERS as readonly string[]).includes(mappedLetter)) {
      res.status(400).json({ error: 'INVALID_LETTER' });
      return;
    }
    const questionAr = String(req.body?.questionAr || '').trim().slice(0, 320);
    const answerAr = String(req.body?.answerAr || '').trim().slice(0, 120);
    if (questionAr.length < 6 || answerAr.length < 1) {
      res.status(400).json({ error: 'INVALID_QUESTION_OR_ANSWER' });
      return;
    }
    if (normalizeArabicLetter(answerAr.charAt(0)) !== normalizeArabicLetter(mappedLetter)) {
      res.status(400).json({ error: 'ANSWER_MUST_START_WITH_LETTER' });
      return;
    }

    const rawCat = String(req.body?.category || 'معلومات عامة').trim();
    const category = ((LETTERS_CATEGORIES as readonly string[]).includes(rawCat)
      ? rawCat
      : 'معلومات عامة') as LettersCategory;
    const difficulty = (['easy', 'medium', 'hard'].includes(String(req.body?.difficulty))
      ? String(req.body?.difficulty)
      : 'medium') as LettersDifficulty;
    const altAnswers = Array.isArray(req.body?.altAnswers)
      ? (req.body.altAnswers as unknown[]).map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
      : String(req.body?.altAnswers || '')
          .split(/[|،,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8);
    const explanationAr = String(req.body?.explanationAr || '').trim().slice(0, 260);
    const isActive = req.body?.isActive === false ? 0 : 1;

    const id = generateId('zlq');
    const payload: LettersQuestion = {
      id,
      letter: mappedLetter,
      category,
      difficulty,
      questionAr,
      answerAr,
      altAnswers,
      explanationAr,
    };

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO game_content_items (id, game_id, item_type, payload_json, is_active, created_at)
       VALUES (?, 'zamo-letters', 'letters_q', ?, ?, ?)`
    ).run(id, JSON.stringify(payload), isActive, now);

    logAudit(db, req.user!.id, 'admin_letters_q_created', 'game_content', id, { letter: mappedLetter });
    res.status(201).json({ item: { ...payload, isActive: Boolean(isActive), createdAt: now } });
  });

  app.patch('/api/admin/letters-questions/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db
      .prepare("SELECT * FROM game_content_items WHERE id = ? AND game_id = 'zamo-letters'")
      .get(req.params.id) as { id: string; payload_json: string; is_active: number; created_at: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'QUESTION_NOT_FOUND' });
      return;
    }

    const current = JSON.parse(existing.payload_json) as LettersQuestion;
    const rawLetter = req.body?.letter !== undefined ? String(req.body.letter).trim() : current.letter;
    const mappedLetter = rawLetter === 'ه' || rawLetter === 'هـ' ? 'هـ' : rawLetter === 'ا' ? 'أ' : rawLetter;
    if (!(ARABIC_LETTERS as readonly string[]).includes(mappedLetter)) {
      res.status(400).json({ error: 'INVALID_LETTER' });
      return;
    }

    const questionAr =
      req.body?.questionAr !== undefined ? String(req.body.questionAr).trim().slice(0, 320) : current.questionAr;
    const answerAr =
      req.body?.answerAr !== undefined ? String(req.body.answerAr).trim().slice(0, 120) : current.answerAr;
    if (questionAr.length < 6 || answerAr.length < 1) {
      res.status(400).json({ error: 'INVALID_QUESTION_OR_ANSWER' });
      return;
    }
    if (normalizeArabicLetter(answerAr.charAt(0)) !== normalizeArabicLetter(mappedLetter)) {
      res.status(400).json({ error: 'ANSWER_MUST_START_WITH_LETTER' });
      return;
    }

    const rawPatchCat = req.body?.category !== undefined ? String(req.body.category).trim() : current.category;
    const patchCategory = ((LETTERS_CATEGORIES as readonly string[]).includes(rawPatchCat)
      ? rawPatchCat
      : current.category) as LettersCategory;
    const nextPayload: LettersQuestion = {
      id: existing.id,
      letter: mappedLetter,
      category: patchCategory,
      difficulty: (['easy', 'medium', 'hard'].includes(String(req.body?.difficulty))
        ? String(req.body.difficulty)
        : current.difficulty) as LettersDifficulty,
      questionAr,
      answerAr,
      altAnswers:
        req.body?.altAnswers !== undefined
          ? Array.isArray(req.body.altAnswers)
            ? (req.body.altAnswers as unknown[]).map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
            : String(req.body.altAnswers || '')
                .split(/[|،,;]+/)
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 8)
          : current.altAnswers || [],
      explanationAr:
        req.body?.explanationAr !== undefined
          ? String(req.body.explanationAr).trim().slice(0, 260)
          : current.explanationAr || '',
    };

    const isActive =
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

    db.prepare('UPDATE game_content_items SET payload_json = ?, is_active = ? WHERE id = ?').run(
      JSON.stringify(nextPayload),
      isActive,
      existing.id
    );

    logAudit(db, req.user!.id, 'admin_letters_q_updated', 'game_content', existing.id, { isActive });
    res.json({ item: { ...nextPayload, isActive: Boolean(isActive), createdAt: existing.created_at } });
  });

  app.delete('/api/admin/letters-questions/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const existing = db
      .prepare("SELECT id FROM game_content_items WHERE id = ? AND game_id = 'zamo-letters'")
      .get(req.params.id) as { id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'QUESTION_NOT_FOUND' });
      return;
    }
    db.prepare('DELETE FROM game_content_items WHERE id = ?').run(existing.id);
    logAudit(db, req.user!.id, 'admin_letters_q_deleted', 'game_content', existing.id, {});
    res.json({ deleted: true, id: existing.id });
  });

  app.post('/api/admin/letters-questions/duplicates', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const all = parseLettersDbRows();
    const groups = findDuplicateLettersQuestions(all);
    res.json({ groups, totalScanned: all.length });
  });

  app.post('/api/admin/letters-questions/import', requireAdmin, (req: AuthedRequest, res: Response) => {
    const format = req.body?.format === 'xlsx' ? 'xlsx' : 'csv';
    const rawData = String(req.body?.data || '');
    const skipDuplicates = req.body?.skipDuplicates !== false;
    if (!rawData) {
      res.status(400).json({ error: 'EMPTY_IMPORT_DATA' });
      return;
    }

    let records: string[][];
    try {
      if (format === 'xlsx') {
        const cleanB64 = rawData.replace(/^data:[^;]+;base64,/, '');
        records = parseXlsxRecords(Buffer.from(cleanB64, 'base64'));
      } else {
        records = parseCsvRecords(rawData);
      }
    } catch {
      res.status(400).json({ error: 'FAILED_TO_PARSE_FILE' });
      return;
    }

    const { valid, errors } = normalizeParsedLettersRecords(records);
    const existing = parseLettersDbRows();
    const existingNormSet = new Set(existing.map((e) => e.payload.questionAr.trim().replace(/\s+/g, ' ')));

    const now = new Date().toISOString();
    const insertStmt = db.prepare(
      `INSERT INTO game_content_items (id, game_id, item_type, payload_json, is_active, created_at)
       VALUES (?, 'zamo-letters', 'letters_q', ?, ?, ?)`
    );

    let importedCount = 0;
    let skippedDuplicates = 0;

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const row of valid) {
        const normQ = row.questionAr.trim().replace(/\s+/g, ' ');
        if (skipDuplicates && existingNormSet.has(normQ)) {
          skippedDuplicates++;
          continue;
        }
        existingNormSet.add(normQ);
        const id = generateId('zlq');
        const payload: LettersQuestion = {
          id,
          letter: row.letter,
          category: ((LETTERS_CATEGORIES as readonly string[]).includes(row.category)
            ? row.category
            : 'معلومات عامة') as LettersCategory,
          difficulty: row.difficulty,
          questionAr: row.questionAr,
          answerAr: row.answerAr,
          altAnswers: row.altAnswers,
          explanationAr: row.explanationAr,
        };
        insertStmt.run(id, JSON.stringify(payload), row.isActive ? 1 : 0, now);
        importedCount++;
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    logAudit(db, req.user!.id, 'admin_letters_q_imported', 'game_content', 'zamo-letters', {
      format,
      importedCount,
      skippedDuplicates,
      errorCount: errors.length,
    });

    res.json({
      importedCount,
      skippedDuplicates,
      errorCount: errors.length,
      errors: errors.slice(0, 40),
    });
  });

  app.get('/api/admin/letters-questions/export', requireAdmin, (req: AuthedRequest, res: Response) => {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    const all = parseLettersDbRows();
    if (format === 'xlsx') {
      const buf = exportLettersToXlsx(all);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="zamo-letters-questions.xlsx"');
      res.send(buf);
      return;
    }
    const csv = exportLettersToCsv(all);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="zamo-letters-questions.csv"');
    res.send(csv);
  });

  // ------------------------------------------------------------------
  // Site Access Gate & Invite Codes (Beta / Closed / Live)
  // ------------------------------------------------------------------
  app.post('/api/site/verify-invite-code', (req: AuthedRequest, res: Response) => {
    const ip = getClientIp(req);
    const rlKey = `invite:${ip}`;
    const rate = checkRateLimit(db, rlKey, 20, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS', retryAfterSec: rate.retryAfterSec });
      return;
    }

    const rawCode = String(req.body?.code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!rawCode || rawCode.length < 3 || rawCode.length > 32) {
      recordRateLimitFailure(db, rlKey, 20, 15 * 60 * 1000, 10 * 60 * 1000);
      res.status(400).json({ error: 'INVALID_CODE' });
      return;
    }

    const row = db
      .prepare('SELECT id, code, label, max_uses, used_count, is_active, expires_at FROM invite_codes WHERE UPPER(code) = ?')
      .get(rawCode) as
      | {
          id: string;
          code: string;
          label: string;
          max_uses: number;
          used_count: number;
          is_active: number;
          expires_at: string;
        }
      | undefined;

    if (!row || row.is_active !== 1) {
      recordRateLimitFailure(db, rlKey, 20, 15 * 60 * 1000, 10 * 60 * 1000);
      res.status(404).json({ error: 'CODE_NOT_FOUND' });
      return;
    }

    if (row.expires_at) {
      const exp = Date.parse(row.expires_at);
      if (!Number.isNaN(exp) && exp < Date.now()) {
        res.status(410).json({ error: 'CODE_EXPIRED' });
        return;
      }
    }

    const updateRes = db
      .prepare(
        'UPDATE invite_codes SET used_count = used_count + 1 WHERE id = ? AND is_active = 1 AND (max_uses = 0 OR used_count < max_uses)'
      )
      .run(row.id);

    if (Number(updateRes.changes || 0) === 0) {
      res.status(409).json({ error: 'CODE_EXHAUSTED' });
      return;
    }

    const token = signToken(
      { kind: 'beta_invite', codeId: row.id, code: row.code },
      getSessionSecret(),
      30 * 24 * 60 * 60
    );
    setBetaAccessCookie(res, token);
    res.json({
      ok: true,
      betaAccessToken: token,
      code: row.code,
      label: row.label,
    });
  });

  app.get('/api/admin/site-access', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const totalCodes = (db.prepare('SELECT COUNT(*) as c FROM invite_codes').get() as { c: number }).c;
    const activeCodes = (db.prepare('SELECT COUNT(*) as c FROM invite_codes WHERE is_active = 1').get() as { c: number }).c;
    const totalUses = (db.prepare('SELECT COALESCE(SUM(used_count), 0) as s FROM invite_codes').get() as { s: number }).s;
    const newSuggestions = (db.prepare("SELECT COUNT(*) as c FROM suggestions WHERE status = 'new'").get() as { c: number }).c;
    res.json({
      siteAccess: getSiteAccessConfig(),
      stats: {
        totalInviteCodes: totalCodes,
        activeInviteCodes: activeCodes,
        totalCodeUses: totalUses,
        newSuggestions,
      },
    });
  });

  app.patch('/api/admin/site-access', requireAdmin, (req: AuthedRequest, res: Response) => {
    const current = getSiteAccessConfig();
    const rawMode = String(req.body?.mode ?? current.mode);
    if (rawMode !== 'beta' && rawMode !== 'closed' && rawMode !== 'live') {
      res.status(400).json({ error: 'INVALID_SITE_MODE' });
      return;
    }
    const now = new Date().toISOString();
    const next = {
      mode: rawMode as 'beta' | 'closed' | 'live',
      betaTitleAr: String(req.body?.betaTitleAr ?? current.betaTitleAr).trim().slice(0, 120) || 'انتظرونا',
      betaTitleEn: String(req.body?.betaTitleEn ?? current.betaTitleEn).trim().slice(0, 120) || 'Coming Soon',
      betaSubtitleAr:
        String(req.body?.betaSubtitleAr ?? current.betaSubtitleAr).trim().slice(0, 260) ||
        'فترة تجريبية علشان تظهر بأفضل حلة',
      betaSubtitleEn:
        String(req.body?.betaSubtitleEn ?? current.betaSubtitleEn).trim().slice(0, 260) ||
        'We are in a private beta phase to launch at our very best',
      closedTitleAr: String(req.body?.closedTitleAr ?? current.closedTitleAr).trim().slice(0, 120) || 'الموقع مغلق مؤقتاً',
      closedTitleEn: String(req.body?.closedTitleEn ?? current.closedTitleEn).trim().slice(0, 120) || 'Temporarily Closed',
      closedReasonAr: String(req.body?.closedReasonAr ?? current.closedReasonAr).trim().slice(0, 500),
      closedReasonEn: String(req.body?.closedReasonEn ?? current.closedReasonEn).trim().slice(0, 500),
      updatedAt: now,
    };

    db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES ('site_access_config', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(JSON.stringify(next), now);

    logAudit(db, req.user!.id, 'site_access_updated', 'platform_settings', 'site_access_config', { mode: next.mode });
    res.json({ ok: true, siteAccess: next });
  });

  app.get('/api/admin/invite-codes', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM invite_codes ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    res.json({ inviteCodes: rows });
  });

  app.post('/api/admin/invite-codes', requireAdmin, (req: AuthedRequest, res: Response) => {
    let code = String(req.body?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!code) {
      code = `ZAMO-${generateInviteCode(6)}`;
    }
    if (code.length < 3 || code.length > 32) {
      res.status(400).json({ error: 'INVALID_CODE_LENGTH' });
      return;
    }

    const exists = db.prepare('SELECT id FROM invite_codes WHERE UPPER(code) = ?').get(code);
    if (exists) {
      res.status(409).json({ error: 'CODE_ALREADY_EXISTS' });
      return;
    }

    const label = String(req.body?.label || '').trim().slice(0, 100);
    const notes = String(req.body?.notes || '').trim().slice(0, 300);
    const maxUses = Math.max(0, Math.min(100000, Math.floor(Number(req.body?.maxUses || 0))));
    const expiresAtRaw = String(req.body?.expiresAt || '').trim();
    const expiresAt = expiresAtRaw && !Number.isNaN(Date.parse(expiresAtRaw)) ? expiresAtRaw : '';
    const id = generateId('inv');
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO invite_codes (id, code, label, notes, max_uses, used_count, is_active, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`
    ).run(id, code, label, notes, maxUses, expiresAt, req.user!.id, now);

    const created = db.prepare('SELECT * FROM invite_codes WHERE id = ?').get(id);
    logAudit(db, req.user!.id, 'invite_code_created', 'invite_code', id, { code, label, maxUses });
    res.status(201).json({ ok: true, inviteCode: created });
  });

  app.patch('/api/admin/invite-codes/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const existing = db.prepare('SELECT * FROM invite_codes WHERE id = ?').get(id) as
      | { id: string; label: string; notes: string; max_uses: number; is_active: number; expires_at: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'CODE_NOT_FOUND' });
      return;
    }

    const label = req.body?.label !== undefined ? String(req.body.label).trim().slice(0, 100) : existing.label;
    const notes = req.body?.notes !== undefined ? String(req.body.notes).trim().slice(0, 300) : existing.notes;
    const maxUses =
      req.body?.maxUses !== undefined
        ? Math.max(0, Math.min(100000, Math.floor(Number(req.body.maxUses || 0))))
        : existing.max_uses;
    const isActive =
      req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;
    const expiresAtRaw =
      req.body?.expiresAt !== undefined ? String(req.body.expiresAt || '').trim() : existing.expires_at;
    const expiresAt = expiresAtRaw && !Number.isNaN(Date.parse(expiresAtRaw)) ? expiresAtRaw : '';

    db.prepare(
      'UPDATE invite_codes SET label = ?, notes = ?, max_uses = ?, is_active = ?, expires_at = ? WHERE id = ?'
    ).run(label, notes, maxUses, isActive, expiresAt, id);

    const updated = db.prepare('SELECT * FROM invite_codes WHERE id = ?').get(id);
    logAudit(db, req.user!.id, 'invite_code_updated', 'invite_code', id, { isActive, maxUses });
    res.json({ ok: true, inviteCode: updated });
  });

  app.delete('/api/admin/invite-codes/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const r = db.prepare('DELETE FROM invite_codes WHERE id = ?').run(id);
    if (Number(r.changes || 0) === 0) {
      res.status(404).json({ error: 'CODE_NOT_FOUND' });
      return;
    }
    logAudit(db, req.user!.id, 'invite_code_deleted', 'invite_code', id, {});
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Suggestions (Public Submit + Admin Manage)
  // ------------------------------------------------------------------
  app.post('/api/suggestions', (req: AuthedRequest, res: Response) => {
    const ip = getClientIp(req);
    const rlKey = `suggest:${ip}`;
    const rate = checkRateLimit(db, rlKey, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS', retryAfterSec: rate.retryAfterSec });
      return;
    }

    const type = String(req.body?.type || '').trim();
    if (type !== 'game' && type !== 'questions' && type !== 'other') {
      res.status(400).json({ error: 'INVALID_SUGGESTION_TYPE' });
      return;
    }

    const gameId = String(req.body?.gameId || '').trim().slice(0, 64);
    const gameName = String(req.body?.gameName || '').trim().slice(0, 120);
    const title = String(req.body?.title || '').trim().slice(0, 140);
    const details = String(req.body?.details || '').trim().slice(0, 2500);
    const senderName = String(req.body?.senderName || req.user?.display_name || '').trim().slice(0, 80);
    const senderContact = String(req.body?.senderContact || req.user?.email || '').trim().slice(0, 120);

    const rawQa = Array.isArray(req.body?.qaItems) ? req.body.qaItems : [];
    const qaItems = rawQa
      .slice(0, 25)
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return null;
        const obj = item as Record<string, unknown>;
        const q = String(obj.question || '').trim().slice(0, 400);
        const a = String(obj.answer || '').trim().slice(0, 300);
        if (!q || !a) return null;
        return { question: q, answer: a };
      })
      .filter((x: { question: string; answer: string } | null): x is { question: string; answer: string } => Boolean(x));

    if (type === 'game' && (!title || !details)) {
      res.status(400).json({ error: 'GAME_NAME_AND_DETAILS_REQUIRED' });
      return;
    }
    if (type === 'questions' && qaItems.length === 0) {
      res.status(400).json({ error: 'AT_LEAST_ONE_QUESTION_REQUIRED' });
      return;
    }
    if (type === 'other' && !details) {
      res.status(400).json({ error: 'DETAILS_REQUIRED' });
      return;
    }

    const id = generateId('sug');
    const now = new Date().toISOString();
    recordRateLimitFailure(db, rlKey, 15, 15 * 60 * 1000, 10 * 60 * 1000);

    db.prepare(
      `INSERT INTO suggestions (id, type, game_id, game_name, title, details, qa_items_json, sender_name, sender_contact, status, admin_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '', ?, ?)`
    ).run(id, type, gameId, gameName, title, details, JSON.stringify(qaItems), senderName, senderContact, now, now);

    res.status(201).json({ ok: true, id });
  });

  app.get('/api/admin/suggestions', requireAdmin, (req: AuthedRequest, res: Response) => {
    const typeFilter = String(req.query.type || '').trim();
    const statusFilter = String(req.query.status || '').trim();
    const clauses: string[] = [];
    const params: string[] = [];
    if (typeFilter === 'game' || typeFilter === 'questions' || typeFilter === 'other') {
      clauses.push('type = ?');
      params.push(typeFilter);
    }
    if (statusFilter === 'new' || statusFilter === 'reviewed' || statusFilter === 'accepted' || statusFilter === 'rejected') {
      clauses.push('status = ?');
      params.push(statusFilter);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM suggestions ${whereSql} ORDER BY created_at DESC LIMIT 300`)
      .all(...params) as Array<Record<string, unknown>>;

    const suggestions = rows.map((r) => {
      let qaItems: Array<{ question: string; answer: string }> = [];
      try {
        const parsed = JSON.parse(String(r.qa_items_json || '[]'));
        if (Array.isArray(parsed)) qaItems = parsed;
      } catch {
        qaItems = [];
      }
      return {
        ...r,
        qaItems,
      };
    });

    res.json({ suggestions });
  });

  app.patch('/api/admin/suggestions/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const existing = db.prepare('SELECT id, status, admin_note FROM suggestions WHERE id = ?').get(id) as
      | { id: string; status: string; admin_note: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'SUGGESTION_NOT_FOUND' });
      return;
    }

    const rawStatus = String(req.body?.status ?? existing.status);
    if (!['new', 'reviewed', 'accepted', 'rejected'].includes(rawStatus)) {
      res.status(400).json({ error: 'INVALID_STATUS' });
      return;
    }
    const adminNote =
      req.body?.adminNote !== undefined ? String(req.body.adminNote).trim().slice(0, 500) : existing.admin_note;
    const now = new Date().toISOString();

    db.prepare('UPDATE suggestions SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').run(
      rawStatus,
      adminNote,
      now,
      id
    );
    logAudit(db, req.user!.id, 'suggestion_updated', 'suggestion', id, { status: rawStatus });
    res.json({ ok: true });
  });

  app.delete('/api/admin/suggestions/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const r = db.prepare('DELETE FROM suggestions WHERE id = ?').run(id);
    if (Number(r.changes || 0) === 0) {
      res.status(404).json({ error: 'SUGGESTION_NOT_FOUND' });
      return;
    }
    logAudit(db, req.user!.id, 'suggestion_deleted', 'suggestion', id, {});
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Support Link Config (Admin)
  // ------------------------------------------------------------------
  app.get('/api/admin/support-link', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ supportLink: getSupportLinkConfig() });
  });

  app.patch('/api/admin/support-link', requireAdmin, (req: AuthedRequest, res: Response) => {
    const current = getSupportLinkConfig();
    const rawUrl = req.body?.url !== undefined ? String(req.body.url || '').trim() : current.url;
    const cleanUrl = sanitizeSupportUrl(rawUrl);
    if (rawUrl && !cleanUrl) {
      res.status(400).json({ error: 'INVALID_SUPPORT_URL' });
      return;
    }
    const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : current.enabled;
    const now = new Date().toISOString();
    const next = {
      enabled,
      labelAr: String(req.body?.labelAr ?? current.labelAr).trim().slice(0, 80) || 'ادعمنا علشان نستمر',
      labelEn: String(req.body?.labelEn ?? current.labelEn).trim().slice(0, 80) || 'Support Us to Keep Going',
      descriptionAr: String(req.body?.descriptionAr ?? current.descriptionAr).trim().slice(0, 260),
      descriptionEn: String(req.body?.descriptionEn ?? current.descriptionEn).trim().slice(0, 260),
      url: cleanUrl,
      updatedAt: now,
    };

    db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES ('support_link_config', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(JSON.stringify(next), now);

    logAudit(db, req.user!.id, 'support_link_updated', 'platform_settings', 'support_link_config', {
      enabled: next.enabled,
      hasUrl: Boolean(next.url),
    });
    res.json({ ok: true, supportLink: next });
  });

  // ------------------------------------------------------------------
  // Revenue Ledger (Admin — auto-synced sponsor ads + AdSense + Support)
  // ------------------------------------------------------------------
  const VALID_REVENUE_SOURCES = new Set(['sponsor_ad', 'adsense', 'support_link']);

  function roundSar(value: number): number {
    return Math.round(value * 100) / 100;
  }

  function getRevenueSummary() {
    const rows = db
      .prepare(
        `SELECT source, COALESCE(SUM(amount_sar), 0) as total, COUNT(*) as cnt
         FROM revenue_entries
         GROUP BY source`
      )
      .all() as Array<{ source: string; total: number; cnt: number }>;

    let sponsorAdsSar = 0;
    let adsenseSar = 0;
    let supportLinksSar = 0;
    let count = 0;
    for (const r of rows) {
      const t = Number(r.total || 0);
      count += Number(r.cnt || 0);
      if (r.source === 'sponsor_ad') sponsorAdsSar = t;
      else if (r.source === 'adsense') adsenseSar = t;
      else if (r.source === 'support_link') supportLinksSar = t;
    }
    return {
      totalSar: roundSar(sponsorAdsSar + adsenseSar + supportLinksSar),
      sponsorAdsSar: roundSar(sponsorAdsSar),
      adsenseSar: roundSar(adsenseSar),
      supportLinksSar: roundSar(supportLinksSar),
      count,
    };
  }

  function syncSponsorAdsRevenue(
    adsList: Array<{
      id: string;
      sponsorTagAr?: string;
      sponsorTagEn?: string;
      titleAr?: string;
      titleEn?: string;
      dealPriceSar?: number;
      updatedAt?: string;
    }>,
    actorUserId: string
  ): void {
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const findExisting = db.prepare(
      "SELECT id FROM revenue_entries WHERE source = 'sponsor_ad' AND source_ref = ?"
    );
    const updateStmt = db.prepare(
      'UPDATE revenue_entries SET title = ?, notes = ?, amount_sar = ?, updated_at = ? WHERE id = ?'
    );
    const insertStmt = db.prepare(
      `INSERT INTO revenue_entries
        (id, source, source_ref, title, notes, amount_sar, recorded_date, created_by, created_at, updated_at)
       VALUES (?, 'sponsor_ad', ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const deleteStmt = db.prepare(
      "DELETE FROM revenue_entries WHERE source = 'sponsor_ad' AND source_ref = ?"
    );

    for (const ad of adsList) {
      const adId = String(ad.id || '').trim();
      if (!adId) continue;
      const amount = Number(ad.dealPriceSar || 0);
      const cleanAmount = Number.isFinite(amount) ? roundSar(Math.max(0, amount)) : 0;
      const existing = findExisting.get(adId) as { id: string } | undefined;

      if (cleanAmount > 0) {
        const title =
          String(ad.sponsorTagAr || ad.titleAr || ad.sponsorTagEn || ad.titleEn || '')
            .trim()
            .slice(0, 160) || 'إعلان راعي';
        const noteParts = [ad.titleAr || ad.titleEn || ''].filter(Boolean).join(' ').trim();
        const notes = noteParts && noteParts !== title ? noteParts.slice(0, 400) : 'حفظ تلقائي من قسم الإعلانات';
        if (existing) {
          updateStmt.run(title, notes, cleanAmount, now, existing.id);
        } else {
          const recordedDate =
            ad.updatedAt && /^\d{4}-\d{2}-\d{2}/.test(ad.updatedAt) ? ad.updatedAt.slice(0, 10) : today;
          insertStmt.run(
            generateId('rev'),
            adId,
            title,
            notes,
            cleanAmount,
            recordedDate,
            actorUserId,
            now,
            now
          );
        }
      } else if (existing) {
        deleteStmt.run(adId);
      }
    }
  }

  // Ensure any pre-existing sponsor ads with a dealPriceSar > 0 appear in revenue_entries
  syncSponsorAdsRevenue(getSponsorAds(true), 'system');

  app.get('/api/admin/revenue', requireAdmin, (req: AuthedRequest, res: Response) => {
    const sourceFilter = String(req.query.source || '').trim();
    const entries =
      sourceFilter && VALID_REVENUE_SOURCES.has(sourceFilter)
        ? db
            .prepare(
              'SELECT * FROM revenue_entries WHERE source = ? ORDER BY recorded_date DESC, created_at DESC'
            )
            .all(sourceFilter)
        : db
            .prepare('SELECT * FROM revenue_entries ORDER BY recorded_date DESC, created_at DESC')
            .all();

    res.json({ entries, summary: getRevenueSummary() });
  });

  app.post('/api/admin/revenue', requireAdmin, (req: AuthedRequest, res: Response) => {
    const source = String(req.body?.source || '').trim();
    if (!VALID_REVENUE_SOURCES.has(source)) {
      res.status(400).json({ error: 'INVALID_REVENUE_SOURCE' });
      return;
    }

    const rawAmount = Number(req.body?.amountSar);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 100_000_000) {
      res.status(400).json({ error: 'INVALID_REVENUE_AMOUNT' });
      return;
    }
    const amountSar = roundSar(rawAmount);

    const defaultTitleBySource: Record<string, string> = {
      adsense: 'أرباح إعلانات قوقل',
      support_link: 'دعم عبر رابط الدعم',
      sponsor_ad: 'إعلان راعي',
    };
    const title =
      String(req.body?.title || '').trim().slice(0, 160) || defaultTitleBySource[source] || 'إيراد';
    const notes = String(req.body?.notes || '').trim().slice(0, 400);
    const now = new Date().toISOString();
    const rawDate = String(req.body?.recordedDate || '').trim();
    const recordedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : now.slice(0, 10);
    const id = generateId('rev');

    db.prepare(
      `INSERT INTO revenue_entries
        (id, source, source_ref, title, notes, amount_sar, recorded_date, created_by, created_at, updated_at)
       VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, source, title, notes, amountSar, recordedDate, req.user!.id, now, now);

    const entry = db.prepare('SELECT * FROM revenue_entries WHERE id = ?').get(id);
    logAudit(db, req.user!.id, 'revenue_entry_created', 'revenue_entries', id, { source, amountSar });
    res.status(201).json({ ok: true, entry, summary: getRevenueSummary() });
  });

  app.delete('/api/admin/revenue/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const existing = db.prepare('SELECT id, source, amount_sar FROM revenue_entries WHERE id = ?').get(id) as
      | { id: string; source: string; amount_sar: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'REVENUE_ENTRY_NOT_FOUND' });
      return;
    }
    db.prepare('DELETE FROM revenue_entries WHERE id = ?').run(id);
    logAudit(db, req.user!.id, 'revenue_entry_deleted', 'revenue_entries', id, {
      source: existing.source,
      amountSar: existing.amount_sar,
    });
    res.json({ ok: true, summary: getRevenueSummary() });
  });

  // ------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Assets (Prod)
  // ------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // ------------------------------------------------------------------
  // HTTP + WebSocket Server on Port 3000
  // ------------------------------------------------------------------
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws, req) => {
    try {
      const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
      const mode = String(url.searchParams.get('mode') || '').trim();
      const displayToken = String(url.searchParams.get('displayToken') || '').trim();

      // Mode 1: Pending TV screen waiting for Host to enter its screenCode
      if (mode === 'pending_display') {
        let screenCode = generateInviteCode(6);
        while (pendingDisplays.has(screenCode)) {
          screenCode = generateInviteCode(6);
        }
        pendingDisplays.set(screenCode, { ws, screenCode, createdAt: Date.now() });
        ws.send(JSON.stringify({ type: 'screen_code', screenCode }));

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type?: string };
            if (msg.type === 'ping') {
              ws.send(JSON.stringify({ type: 'pong' }));
            }
          } catch {
            // Ignore malformed ping frames
          }
        });

        ws.on('close', () => {
          const cur = pendingDisplays.get(screenCode);
          if (cur && cur.ws === ws) {
            pendingDisplays.delete(screenCode);
          }
        });
        return;
      }

      // Mode 2: Paired read-only Display Screen
      if (displayToken) {
        const decodedDisplay = verifyToken<SignedPayload & { kind?: string; roomId?: string; inviteCode?: string }>(
          displayToken,
          getSessionSecret()
        );
        if (!decodedDisplay || decodedDisplay.kind !== 'display' || !decodedDisplay.roomId) {
          ws.close(4001, 'Unauthorized Display');
          return;
        }
        const room = db
          .prepare('SELECT id, status FROM rooms WHERE id = ?')
          .get(decodedDisplay.roomId) as { id: string; status: string } | undefined;
        if (!room || room.status === 'closed') {
          ws.close(4004, 'Room closed or not found');
          return;
        }

        const dClient: DisplaySocketClient = { ws, roomId: room.id };
        if (!displaySockets.has(room.id)) {
          displaySockets.set(room.id, new Set());
        }
        displaySockets.get(room.id)!.add(dClient);

        const snap = getDisplaySnapshotForRoom(room.id);
        if (snap) {
          ws.send(JSON.stringify({ type: 'room_state', ...snap }));
        }

        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type?: string };
            if (msg.type === 'ping') {
              ws.send(JSON.stringify({ type: 'pong' }));
            } else if (msg.type === 'request_sync') {
              const latest = getDisplaySnapshotForRoom(room.id);
              if (latest) ws.send(JSON.stringify({ type: 'room_state', ...latest }));
            }
          } catch {
            // Ignore malformed frames; display sockets are strictly read-only
          }
        });

        ws.on('close', () => {
          const set = displaySockets.get(room.id);
          if (set) {
            set.delete(dClient);
            if (set.size === 0) displaySockets.delete(room.id);
          }
        });
        return;
      }

      // Mode 3: Player / Host connection
      const inviteCode = String(url.searchParams.get('inviteCode') || '').trim().toUpperCase();
      const playerToken = String(url.searchParams.get('playerToken') || '').trim();

      const decoded = verifyToken<{ roomId: string; playerId: string; iat: number; exp: number }>(
        playerToken,
        getSessionSecret()
      );
      if (!decoded) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const room = db
        .prepare('SELECT id, status FROM rooms WHERE id = ? AND invite_code = ?')
        .get(decoded.roomId, inviteCode) as { id: string; status: string } | undefined;

      if (!room || room.status === 'closed') {
        ws.close(4004, 'Room closed or not found');
        return;
      }

      const player = db
        .prepare('SELECT id FROM room_players WHERE id = ? AND room_id = ? AND is_kicked = 0')
        .get(decoded.playerId, room.id) as { id: string } | undefined;

      if (!player) {
        ws.close(4003, 'Not in room');
        return;
      }

      db.prepare('UPDATE room_players SET is_connected = 1, last_seen_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        player.id
      );

      const client: RoomSocketClient = { ws, playerId: player.id, roomId: room.id };
      if (!roomSockets.has(room.id)) {
        roomSockets.set(room.id, new Set());
      }
      roomSockets.get(room.id)!.add(client);

      const initial = getRoomSnapshotForPlayer(room.id, player.id);
      if (initial) {
        ws.send(JSON.stringify({ type: 'room_state', ...initial }));
      }
      broadcastRoomUpdate(room.id);

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string };
          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
          } else if (msg.type === 'request_sync') {
            const snap = getRoomSnapshotForPlayer(room.id, player.id);
            if (snap) ws.send(JSON.stringify({ type: 'room_state', ...snap }));
          }
        } catch {
          // Ignore malformed ping frames
        }
      });

      ws.on('close', () => {
        const set = roomSockets.get(room.id);
        if (set) {
          set.delete(client);
          if (set.size === 0) roomSockets.delete(room.id);
        }
        db.prepare('UPDATE room_players SET is_connected = 0, last_seen_at = ? WHERE id = ?').run(
          new Date().toISOString(),
          player.id
        );
        broadcastRoomUpdate(room.id);
      });
    } catch {
      ws.close();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ZAMO platform listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZAMO server:', err);
  process.exit(1);
});
