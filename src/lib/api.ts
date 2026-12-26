let inMemorySessionToken: string | null = null;
let inMemoryInviteToken: string | null = null;

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export function setInMemoryInviteToken(token: string | null): void {
  inMemoryInviteToken = token;
}

export function getInMemoryInviteToken(): string | null {
  return inMemoryInviteToken;
}

export function getOrCreateDeviceClaimId(): string {
  try {
    const key = 'zamo_device_claim_ref';
    let val = localStorage.getItem(key);
    if (!val) {
      val = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
      localStorage.setItem(key, val);
    }
    return val;
  } catch {
    return '';
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;

  constructor(status: number, code: string, data: Record<string, unknown>) {
    super(code);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit & { playerToken?: string } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'ZAMO-Client');

  if (inMemorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }
  if (inMemoryInviteToken && !headers.has('X-Invite-Token')) {
    headers.set('X-Invite-Token', inMemoryInviteToken);
  }
  if (options.playerToken) {
    headers.set('X-Player-Token', options.playerToken);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { error: 'INVALID_RESPONSE' };
  }

  if (!res.ok) {
    throw new ApiError(res.status, String(json.error || `HTTP_${res.status}`), json);
  }

  return json as T;
}
