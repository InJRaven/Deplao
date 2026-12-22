/**
 * Live events from the Boss over Socket.IO (path /socket.io, auth { token }).
 * Catch-up protocol v2 (desktop: src/services/socket/catchUpProtocol.ts): after every connect the client sends
 * 'catch-up' { proto: 2, lastSeqId, bootId } and the Boss replays what was missed, or answers mode 'reset' → reload over REST.
 */
import { io, Socket } from 'socket.io-client';
import { getSession } from './client';

export type EventHandler = (channel: string, data: any) => void;

let socket: Socket | null = null;
let position: { bootId: string | null; lastSeqId: number } = { bootId: null, lastSeqId: 0 };
const handlers = new Set<EventHandler>();
let onResync: (() => void) | null = null;
let onStatus: ((connected: boolean) => void) | null = null;
let onAuthError: (() => void) | null = null;

export function onSocketEvent(fn: EventHandler): () => void {
  handlers.add(fn);
  return () => handlers.delete(fn);
}

export function setSocketCallbacks(cb: { resync?: () => void; status?: (connected: boolean) => void; authError?: () => void }): void {
  onResync = cb.resync ?? null;
  onStatus = cb.status ?? null;
  onAuthError = cb.authError ?? null;
}

function track(bootId: unknown, seqId: unknown): void {
  if (typeof seqId !== 'number') return;
  if (typeof bootId === 'string' && bootId !== position.bootId) {
    position = { bootId, lastSeqId: seqId };
    return;
  }
  if (seqId > position.lastSeqId) position.lastSeqId = seqId;
}

export function connectSocket(): void {
  disconnectSocket();
  const { bossUrl, token } = getSession();
  if (!bossUrl || !token) return;
  // React Native's URL is incomplete (no pathname): split origin / sub-path by hand
  const m = bossUrl.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
  const origin = m ? m[1] : bossUrl;
  const basePath = (m?.[2] || '').replace(/\/+$/, '');
  socket = io(origin, {
    path: `${basePath}/socket.io`,
    transports: ['websocket'],
    auth: { token },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
  });

  socket.on('connect', () => {
    onStatus?.(true);
    const hadPosition = position.bootId !== null;
    socket?.emit('catch-up', { proto: 2, lastSeqId: position.lastSeqId, bootId: position.bootId }, (result: any) => {
      if (!result || typeof result !== 'object') { if (hadPosition) onResync?.(); return; }
      if (typeof result.bootId === 'string') position = { bootId: result.bootId, lastSeqId: Number(result.headSeqId) || 0 };
      if (result.mode === 'reset' && hadPosition) onResync?.();
    });
  });
  socket.on('disconnect', () => onStatus?.(false));
  socket.on('connect_error', (err: Error) => {
    onStatus?.(false);
    if (/token|unauthor|xác thực|hết hạn/i.test(err.message)) onAuthError?.();
  });
  socket.on('seq', (w: any) => track(w?.bootId, w?.seqId));
  socket.on('event', (env: { seqId?: number; channel: string; data: any; bootId?: string }) => {
    track(env.bootId, env.seqId);
    for (const fn of handlers) {
      try { fn(env.channel, env.data); } catch (e) { console.warn('[socket] handler error', e); }
    }
  });
}

export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

/** New login (other account / employee): forget the catch-up position. */
export function resetSocketPosition(): void {
  position = { bootId: null, lastSeqId: 0 };
}
