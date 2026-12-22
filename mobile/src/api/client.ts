/**
 * REST client for the Boss (employee API: src/services/http/HttpRelayService.ts on the desktop app).
 * Every call carries `Authorization: Bearer <token>`. A 401 triggers one silent re-login with the saved credentials, then the call is retried.
 */

export interface Session {
  bossUrl: string;
  token: string;
}

let session: Session = { bossUrl: '', token: '' };
let reloginHandler: (() => Promise<string | null>) | null = null;
let relogin: Promise<string | null> | null = null;

export function setSession(next: Session): void {
  session = { bossUrl: next.bossUrl.replace(/\/+$/, ''), token: next.token };
}

export function getSession(): Session {
  return session;
}

/** Called on a 401: must log in again and return the new token (null = credentials no longer valid). */
export function setReloginHandler(fn: (() => Promise<string | null>) | null): void {
  reloginHandler = fn;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function buildUrl(path: string, query?: Query): string {
  const qs = Object.entries(query || {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${session.bossUrl}${path}${qs ? `?${qs}` : ''}`;
}

export function authHeaders(): Record<string, string> {
  return session.token ? { Authorization: `Bearer ${session.token}` } : {};
}

async function send(path: string, init: { method?: string; query?: Query; body?: unknown; headers?: Record<string, string>; raw?: BodyInit }): Promise<Response> {
  const isJson = init.body !== undefined;
  return fetch(buildUrl(path, init.query), {
    method: init.method || 'GET',
    headers: {
      ...(isJson ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders(),
      ...(init.headers || {}),
    },
    body: isJson ? JSON.stringify(init.body) : init.raw,
  });
}

export async function api<T = any>(path: string, init: { method?: string; query?: Query; body?: unknown; headers?: Record<string, string>; raw?: BodyInit } = {}): Promise<T> {
  let res = await send(path, init);
  if (res.status === 401 && reloginHandler) {
    relogin = relogin || reloginHandler().finally(() => { relogin = null; });
    const token = await relogin;
    if (token) res = await send(path, init);
  }
  let json: any = null;
  try { json = await res.json(); } catch { /* empty / not JSON */ }
  if (!res.ok || json?.success === false) {
    throw new ApiError(json?.error || json?.message || `HTTP ${res.status}`, res.status, json?.code);
  }
  return json as T;
}
