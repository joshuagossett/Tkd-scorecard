/**
 * The online service behind live rings: one Durable Object per ring code holds the ring and keeps
 * every connected phone up to date. The rules themselves are in ../../src/sync/room.ts.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  createRoom,
  handle,
  joinRoom,
  memberOf,
  nowFor,
  pendingAsks,
  snapshotFor,
  viewFor,
  type ClientMessage,
  type CreateInput,
  type Member,
  type Outcome,
  type Role,
  type RoomState,
  type ServerMessage,
  type ShareMode,
  type Snapshot,
} from '../../src/sync/room';

export interface Env {
  ROOMS: DurableObjectNamespace<RingRoom>;
  GATE: DurableObjectNamespace<Gate>;
  ALLOWED_ORIGINS: string;
  /** Only set by the tests, to check expiry without waiting three days. */
  KEEP_MS?: string;
}

/** A ring is deleted this long after its last change. */
const KEEP_MS = 72 * 60 * 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_MESSAGE = 120_000;
const MAX_BODY = 900_000;
/** Phones say "ping" every 20 seconds. One that has been silent for two of those is not connected. */
const SILENT_MS = 45_000;
/** No 0, O, 1, I or L, the same alphabet the app uses for ring codes. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = new RegExp(`^[${ALPHABET}]{4,5}$`);

const randomCode = (length: number) =>
  Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => ALPHABET[n % ALPHABET.length]).join('');

type Joined = { status: 200; token: string; role: Role; mode: ShareMode; snapshot: Snapshot } | { status: 403 | 404 | 429 };

export class RingRoom extends DurableObject<Env> {
  private room: RoomState | null = null;
  private badPins = { start: 0, count: 0 };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<RoomState>('room')) ?? null;
      this.badPins = (await ctx.storage.get<{ start: number; count: number }>('badPins')) ?? this.badPins;
    });
  }

  private async save(changed: boolean): Promise<void> {
    await this.ctx.storage.put('room', this.room);
    if (changed) await this.ctx.storage.setAlarm(Date.now() + Number(this.env.KEEP_MS || KEEP_MS));
  }

  async create(input: CreateInput): Promise<{ status: 201; token: string; pin: string | null } | { status: 400 | 409 }> {
    if (this.room) return { status: 409 };
    const made = createRoom(input);
    if (!made) return { status: 400 };
    this.room = made.state;
    await this.save(true);
    return { status: 201, token: made.token, pin: made.state.pin };
  }

  async join(pin: string | undefined): Promise<Joined> {
    if (!this.room) return { status: 404 };
    if (Date.now() - this.badPins.start > WINDOW_MS) this.badPins = { start: Date.now(), count: 0 };
    if (pin && this.badPins.count >= 20) return { status: 429 };
    const result = joinRoom(this.room, pin);
    if (!result.ok) {
      if (result.reason === 'full') return { status: 429 };
      this.badPins.count++;
      await this.ctx.storage.put('badPins', this.badPins);
      return { status: 403 };
    }
    await this.save(false);
    const snapshot = snapshotFor(this.room, memberOf(this.room, result.token) as Member);
    return { status: 200, token: result.token, role: result.role, mode: this.room.mode, snapshot };
  }

  /** Only the phone that shared the ring can close it. */
  async end(token: string): Promise<boolean> {
    if (!this.room) return true;
    if (memberOf(this.room, token)?.role !== 'host') return false;
    await this.close();
    return true;
  }

  private async close(): Promise<void> {
    this.room = null;
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { type: 'ended' });
      ws.close(1000, 'ended');
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    await this.close();
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // the phone has gone; it gets a fresh snapshot when it comes back
    }
  }

  private memberFor(ws: WebSocket) {
    const token = (ws.deserializeAttachment() as { token?: string } | null)?.token;
    return token && this.room ? memberOf(this.room, token) : null;
  }

  /** Has this member a phone that is connected and has been heard from lately? */
  private online(memberId: string): boolean {
    return this.ctx.getWebSockets().some((ws) => {
      if (ws.readyState !== WebSocket.READY_STATE_OPEN || this.memberFor(ws)?.id !== memberId) return false;
      const spoke = (ws.deserializeAttachment() as { at?: number } | null)?.at ?? 0;
      const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      return Date.now() - Math.max(spoke, pinged) < SILENT_MS;
    });
  }

  /** Apply a member's message to the room, store it, and tell whoever needs to know. */
  private async apply(ws: WebSocket, member: Member, msg: ClientMessage): Promise<void> {
    if (!this.room) return;
    const outcome: Outcome = handle(this.room, member, msg, { now: Date.now(), online: (id) => this.online(id) });
    if (outcome.changed.length > 0) await this.save(true);
    else if (outcome.save) await this.save(false);
    if (outcome.reply) this.send(ws, outcome.reply);
    for (const other of this.ctx.getWebSockets()) {
      const to = this.memberFor(other);
      if (!to || !this.room) continue;
      for (const s of outcome.send ?? []) if (s.to === to.id) this.send(other, s.msg);
      if (other !== ws || outcome.tellSender) for (const id of outcome.changed) this.send(other, { type: 'event', ...viewFor(this.room.events[id], to) });
      if (outcome.tellNow && other !== ws) this.send(other, { type: 'now', now: nowFor(this.room, Date.now()) });
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return ws.close(1009, 'too big');
    let msg: ClientMessage | { type: 'hello'; token: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return ws.close(1003, 'not JSON');
    }

    // The first message names the member. The token stays out of the address, so it is not logged.
    if (msg?.type === 'hello') {
      const member = this.room && typeof msg.token === 'string' ? memberOf(this.room, msg.token) : null;
      if (!this.room || !member) {
        this.send(ws, { type: 'ended' });
        return ws.close(1000, 'ended');
      }
      ws.serializeAttachment({ token: msg.token, at: Date.now() });
      // A phone that was asking to take over starts afresh after reconnecting.
      await this.apply(ws, member, { type: 'cancel' });
      if (!this.room) return;
      this.send(ws, snapshotFor(this.room, member));
      for (const question of pendingAsks(this.room, member, Date.now())) this.send(ws, question);
      return;
    }

    const member = this.memberFor(ws);
    if (!this.room || !member) return ws.close(1008, 'say hello first');
    const id = (v: unknown) => v === null || typeof v === 'string';
    const valid =
      (msg?.type === 'put' && typeof msg.eventId === 'string' && typeof msg.baseRev === 'number') ||
      (msg?.type === 'claim' && id(msg.eventId)) ||
      (msg?.type === 'answer' && typeof msg.from === 'string' && typeof msg.ok === 'boolean') ||
      msg?.type === 'cancel' ||
      (msg?.type === 'now' && typeof msg.now === 'object');
    if (!valid) return ws.close(1003, 'unknown message');
    ws.serializeAttachment({ ...(ws.deserializeAttachment() as object), at: Date.now() });
    await this.apply(ws, member, msg as ClientMessage);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, 'bye');
    } catch {
      // already closed
    }
  }
}

/** Slows down guessing: one per internet address, counting wrong codes and PINs and new rings. */
export class Gate extends DurableObject<Env> {
  private async window() {
    const now = Date.now();
    const w = await this.ctx.storage.get<{ start: number; fails: number; creates: number }>('w');
    return w && now - w.start < WINDOW_MS ? w : { start: now, fails: 0, creates: 0 };
  }

  async allow(kind: 'join' | 'create'): Promise<boolean> {
    const w = await this.window();
    // A whole gym can share one address, so these are generous.
    if (kind === 'join') return w.fails < 60;
    if (w.creates >= 100) return false;
    await this.ctx.storage.put('w', { ...w, creates: w.creates + 1 });
    return true;
  }

  async fail(): Promise<void> {
    const w = await this.window();
    await this.ctx.storage.put('w', { ...w, fails: w.fails + 1 });
  }
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text || '{}');
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    // The apps served from here call from this same address; anything else has to be listed.
    if (origin && origin !== new URL(request.url).origin && !allowed.includes(origin)) return new Response('Not allowed from this address', { status: 403 });

    const cors: Record<string, string> = origin
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'content-type, authorization',
          Vary: 'Origin',
        }
      : {};
    const reply = (status: number, body?: unknown) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { ...cors, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      });
    if (request.method === 'OPTIONS') return reply(204);

    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    if (parts.length === 0) return new Response('TKD Scorecard live rings are running.', { headers: cors });
    if (parts[0] !== 'rooms') return reply(404);

    const gate = env.GATE.get(env.GATE.idFromName(request.headers.get('CF-Connecting-IP') ?? 'local'));
    const roomFor = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (parts.length === 1) {
      if (request.method !== 'POST') return reply(405);
      const body = await readJson(request);
      if (!body) return reply(400);
      if (!(await gate.allow('create'))) return reply(429);
      // Keep the code already printed on the ring when it is free.
      const wanted = typeof body.code === 'string' && CODE.test(body.code) ? body.code : null;
      for (let attempt = 0; attempt < 12; attempt++) {
        const code = attempt === 0 && wanted ? wanted : randomCode(attempt < 8 ? 4 : 5);
        const made = await roomFor(code).create({ ...(body as unknown as CreateInput), code });
        if (made.status === 201) return reply(201, { code, token: made.token, pin: made.pin });
        if (made.status === 400) return reply(400);
      }
      return reply(503);
    }

    const code = parts[1].toUpperCase();
    if (!CODE.test(code)) return reply(404);

    if (parts.length === 2 && request.method === 'DELETE') {
      const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      return reply((await roomFor(code).end(token)) ? 204 : 403);
    }
    if (parts.length === 3 && parts[2] === 'join' && request.method === 'POST') {
      if (!(await gate.allow('join'))) return reply(429);
      const body = await readJson(request);
      if (!body) return reply(400);
      const joined = await roomFor(code).join(typeof body.pin === 'string' && body.pin ? body.pin : undefined);
      if (joined.status === 404 || joined.status === 403) await gate.fail();
      if (joined.status !== 200) return reply(joined.status);
      return reply(200, { code, token: joined.token, role: joined.role, mode: joined.mode, snapshot: joined.snapshot });
    }
    if (parts.length === 3 && parts[2] === 'ws' && request.headers.get('Upgrade') === 'websocket') {
      return roomFor(code).fetch(request);
    }
    return reply(404);
  },
} satisfies ExportedHandler<Env>;
