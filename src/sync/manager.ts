/** Holds one connection per live ring on this phone, and reconnects when the signal comes and goes. */
import { useSyncExternalStore } from 'react';
import type { Share } from '../store/model';
import { getDb, mutate, subscribe } from '../store/store';
import { endRing } from './api';
import { IDLE, RingSync, type Live, type Outgoing } from './client';
import { SYNC_URL, liveRingsOn } from './config';

export type LiveStatus = 'connecting' | 'live' | 'offline';

const statuses = new Map<string, LiveStatus>();
const listeners = new Set<() => void>();

const announce = () => listeners.forEach((l) => l());

function setStatus(code: string, status: LiveStatus): void {
  if (statuses.get(code) === status) return;
  statuses.set(code, status);
  announce();
}

const watch = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useLiveStatus(code: string): LiveStatus {
  return useSyncExternalStore(watch, () => statuses.get(code) ?? 'connecting');
}

/** Who is asking to take over, and what is on the mat. */
export function useLive(code: string): Live {
  return useSyncExternalStore(watch, () => connections.get(code)?.sync.live ?? IDLE);
}

class Connection {
  private ws: WebSocket | null = null;
  private tries = 0;
  private closed = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private deadline: ReturnType<typeof setTimeout> | undefined;
  readonly sync: RingSync;

  constructor(
    private code: string,
    readonly token: string,
  ) {
    this.sync = new RingSync({ get: getDb, mutate }, code, (msg) => this.send(msg), announce);
  }

  open(): void {
    clearTimeout(this.retry);
    if (this.closed || this.ws) return;
    setStatus(this.code, 'connecting');
    const ws = new WebSocket(`${SYNC_URL.replace(/^http/, 'ws')}/rooms/${this.code}/ws`);
    this.ws = ws;
    this.expect(ws, 10_000);
    ws.onopen = () => this.send({ type: 'hello', token: this.token });
    ws.onmessage = (e) => {
      clearTimeout(this.deadline);
      if (e.data === 'pong') return;
      const msg = JSON.parse(String(e.data));
      if (msg.type === 'snapshot') {
        this.tries = 0;
        setStatus(this.code, 'live');
      }
      this.sync.onMessage(msg);
    };
    ws.onclose = ws.onerror = () => this.drop(ws);
  }

  /** If nothing arrives in time, the connection is dead even if the phone has not noticed. */
  private expect(ws: WebSocket, ms: number): void {
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.drop(ws), ms);
  }

  private drop(ws: WebSocket): void {
    if (ws !== this.ws) return;
    this.detach();
    this.sync.disconnected();
    setStatus(this.code, 'offline');
    if (!this.closed) this.retry = setTimeout(() => this.open(), Math.min(30_000, 1000 * 2 ** this.tries++));
  }

  private detach(): void {
    clearTimeout(this.deadline);
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    ws.close();
  }

  private send(msg: Outgoing): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /** Make sure the connection is still good, or make a new one now. */
  check(): void {
    if (!this.ws) return this.open();
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send('ping');
    this.expect(this.ws, 8000);
  }

  lost(): void {
    if (this.ws) this.drop(this.ws);
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.retry);
    this.detach();
    this.sync.disconnected();
  }
}

const connections = new Map<string, Connection>();

const stillHere = (s: Share) =>
  !!getDb()
    .tournaments.find((t) => t.id === s.tid)
    ?.rings.some((r) => r.id in s.events);

function reconcile(): void {
  // A shared ring deleted from this phone stops being shared.
  const gone = (getDb().shares ?? []).filter((s) => !stillHere(s));
  if (gone.length > 0) {
    for (const s of gone) if (s.role === 'host' && !s.ended) endRing(s.code, s.token).catch(() => {});
    mutate((d) => {
      d.shares = d.shares?.filter((s) => !gone.some((g) => g.code === s.code));
    });
    return; // the change brings us back here
  }

  const wanted = new Map((getDb().shares ?? []).filter((s) => !s.ended).map((s) => [s.code, s]));
  for (const [code, c] of connections) {
    if (wanted.get(code)?.token !== c.token) {
      c.close();
      connections.delete(code);
      statuses.delete(code);
    }
  }
  for (const [code, share] of wanted) {
    let c = connections.get(code);
    if (!c) {
      c = new Connection(code, share.token);
      connections.set(code, c);
      c.open();
    }
    c.sync.flush();
  }
}

export const syncFor = (code: string): RingSync | undefined => connections.get(code)?.sync;

let started = false;

export function startLive(): void {
  if (started || !liveRingsOn) return;
  started = true;
  let queued = false;
  const soon = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      reconcile();
    });
  };
  subscribe(soon);
  window.addEventListener('online', () => connections.forEach((c) => c.check()));
  window.addEventListener('offline', () => connections.forEach((c) => c.lost()));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') connections.forEach((c) => c.check());
  });
  setInterval(() => connections.forEach((c) => c.check()), 20_000);
  soon();
}
