import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SESSION_SECRET =
  process.env.ZAMO_SESSION_SECRET && process.env.ZAMO_SESSION_SECRET.length >= 16
    ? process.env.ZAMO_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const GAME_SIGNING_SECRET =
  process.env.ZAMO_GAME_SIGNING_SECRET && process.env.ZAMO_GAME_SIGNING_SECRET.length >= 16
    ? process.env.ZAMO_GAME_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return SESSION_SECRET;
}

export function getGameSigningSecret(): string {
  return GAME_SIGNING_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function normalizeEmail(rawEmail: string): string {
  const cleaned = rawEmail.trim().toLowerCase();
  const atIndex = cleaned.lastIndexOf('@');
  if (atIndex === -1) return cleaned;
  let local = cleaned.slice(0, atIndex);
  let domain = cleaned.slice(atIndex + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIndex = local.indexOf('+');
  if (plusIndex !== -1) {
    local = local.slice(0, plusIndex);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface SignedPayload {
  [key: string]: unknown;
  iat: number;
  exp: number;
}

export function signToken(payload: Record<string, unknown>, secret: string, ttlSeconds: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: SignedPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

export function verifyToken<T extends SignedPayload>(token: string, secret: string): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as T;
    if (typeof decoded.exp !== 'number' || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return out;
}

export function generateId(prefix = ''): string {
  const raw = crypto.randomUUID();
  return prefix ? `${prefix}_${raw}` : raw;
}

export function validateSafeUrl(rawUrl: string, allowRelative = false): boolean {
  if (!rawUrl) return false;
  if (allowRelative && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return true;
  } catch {
    return false;
  }
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSec: number;
}

export function checkRateLimit(
  db: DatabaseSync,
  key: string,
  maxAttempts: number,
  windowMs: number
): RateLimitCheck {
  const now = Date.now();
  const row = db
    .prepare('SELECT attempts, first_attempt_at, blocked_until FROM auth_rate_limits WHERE key = ?')
    .get(key) as { attempts: number; first_attempt_at: number; blocked_until: number } | undefined;

  if (!row) return { allowed: true, retryAfterSec: 0 };

  if (row.blocked_until > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((row.blocked_until - now) / 1000),
    };
  }

  if (now - row.first_attempt_at > windowMs) {
    db.prepare('DELETE FROM auth_rate_limits WHERE key = ?').run(key);
    return { allowed: true, retryAfterSec: 0 };
  }

  if (row.attempts >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((row.first_attempt_at + windowMs - now) / 1000),
    };
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function recordRateLimitFailure(
  db: DatabaseSync,
  key: string,
  maxAttempts: number,
  windowMs: number,
  blockMs: number
): void {
  const now = Date.now();
  const row = db
    .prepare('SELECT attempts, first_attempt_at FROM auth_rate_limits WHERE key = ?')
    .get(key) as { attempts: number; first_attempt_at: number } | undefined;

  if (!row || now - row.first_attempt_at > windowMs) {
    db.prepare(
      `INSERT INTO auth_rate_limits (key, attempts, first_attempt_at, blocked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET attempts = 1, first_attempt_at = excluded.first_attempt_at, blocked_until = 0`
    ).run(key, now);
    return;
  }

  const nextAttempts = row.attempts + 1;
  const blockedUntil = nextAttempts >= maxAttempts ? now + blockMs : 0;
  db.prepare('UPDATE auth_rate_limits SET attempts = ?, blocked_until = ? WHERE key = ?').run(
    nextAttempts,
    blockedUntil,
    key
  );
}

export function clearRateLimit(db: DatabaseSync, key: string): void {
  db.prepare('DELETE FROM auth_rate_limits WHERE key = ?').run(key);
}

export function logAudit(
  db: DatabaseSync,
  actorUserId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {}
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(generateId('aud'), actorUserId, action, targetType, targetId, JSON.stringify(details), new Date().toISOString());
}
