/**
 * The rules of a shared ring: who may join, who may change what, and when a change is refused.
 * Pure functions over plain data, so they are tested here and run unchanged in the Cloudflare service.
 */
import { TOURNAMENT_CLASSES, type TournamentClass } from '../engine';
import { isId, parseWireEvent, type WireEvent } from './wire';

/** `parents`: anyone with the code can score. `official`: only the scorekeeper; everyone else watches. */
export type ShareMode = 'parents' | 'official';
export type Role = 'host' | 'scorer' | 'viewer';
export type Claim = 'me' | 'other' | null;
export type RejectReason = 'read-only' | 'claimed' | 'stale' | 'invalid' | 'unknown';

export interface TournamentInfo {
  name: string;
  date: string;
  location: string;
  cls: TournamentClass;
}

export interface Member {
  id: string;
  role: Role;
}

export interface EventDoc {
  data: WireEvent;
  rev: number;
  /** The member now scoring this event. */
  claim: string | null;
  /** The member who made the last change. */
  by: string;
}

/** How long the scorekeeper has to answer before the person asking may take over anyway. */
export const ASK_MS = 10_000;

/** Someone waiting to take over scoring. */
export interface Ask {
  eventId: string | null;
  at: number;
}

/** What is happening on the mat, so people watching can follow it. Only rings with one scorekeeper use it. */
export interface Now {
  eventId: string;
  /** The sparring match on the mat. */
  matchId?: string;
  /** The competitor up, in forms and weapons. */
  entrantId?: string;
  /** The match or performance clock, when the scorekeeper uses the one in the app. */
  clock?: { leftMs: number; running: boolean };
}

export interface RoomState {
  code: string;
  mode: ShareMode;
  tournament: TournamentInfo;
  /** Official mode: lets a backup device act as scorekeeper. */
  pin: string | null;
  /** Secret token -> member. */
  members: Record<string, Member>;
  events: Record<string, EventDoc>;
  order: string[];
  /** Member asking to take over -> what they asked for. */
  asks?: Record<string, Ask>;
  /** Member -> the scorekeeper who told them no. */
  refused?: Record<string, string>;
  /** What is on the mat, and when (the service's clock) it was reported. */
  now?: { value: Now; at: number } | null;
}

export interface EventView {
  data: WireEvent;
  rev: number;
  claim: Claim;
  byMe: boolean;
}

export interface Snapshot {
  type: 'snapshot';
  mode: ShareMode;
  role: Role;
  tournament: TournamentInfo;
  pin?: string;
  events: EventView[];
  now?: Now | null;
}

export type ClientMessage =
  | { type: 'put'; eventId: string; baseRev: number; data: WireEvent }
  /**
   * Ask to score one event, or every event when `eventId` is null. Whoever is scoring has to agree.
   * `force` takes over without an answer, once the wait is over.
   */
  | { type: 'claim'; eventId: string | null; force?: boolean }
  /** The scorekeeper's reply to someone asking. */
  | { type: 'answer'; from: string; ok: boolean }
  /** Stop asking. */
  | { type: 'cancel' }
  /** From the scorekeeper: what is on the mat. */
  | { type: 'now'; now: Now | null };

export type ServerMessage =
  | Snapshot
  | ({ type: 'event' } & EventView)
  | { type: 'ack'; eventId: string; rev: number; claim: Claim }
  | { type: 'reject'; eventId: string | null; reason: RejectReason; view?: EventView }
  /** To the scorekeeper: someone wants to take over. */
  | { type: 'ask'; from: string; eventId: string | null }
  /** To the scorekeeper: they no longer do. */
  | { type: 'ask-off'; from: string }
  /** To the person asking: wait this long before taking over without an answer (null: only a yes will do). */
  | { type: 'asked'; eventId: string | null; waitMs: number | null }
  | { type: 'answered'; eventId: string | null; ok: boolean }
  /** To people watching. The time left is worked out at the moment of sending. */
  | { type: 'now'; now: Now | null }
  /** The room was closed or has expired. */
  | { type: 'ended' };

const MAX_MEMBERS = 1000;
const MAX_EVENTS = 8;

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}

const randomPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');

function parseTournament(t: unknown): TournamentInfo | null {
  const v = t as Partial<TournamentInfo> | null;
  if (!v || typeof v !== 'object') return null;
  const text = (s: unknown): s is string => typeof s === 'string' && s.length <= 120;
  if (!text(v.name) || !text(v.date) || !text(v.location)) return null;
  if (!TOURNAMENT_CLASSES.includes(v.cls as TournamentClass)) return null;
  return { name: v.name, date: v.date, location: v.location, cls: v.cls as TournamentClass };
}

/** Scoring has begun: scores, a run-off or a bracket. Only then does an event belong to one phone. */
export const started = (e: WireEvent) => !!e.bracket || Object.keys(e.performances).length > 0 || Object.keys(e.runoffs).length > 0;

export interface CreateInput {
  code: string;
  mode: ShareMode;
  tournament: TournamentInfo;
  events: WireEvent[];
}

export function createRoom(input: CreateInput): { state: RoomState; token: string } | null {
  const { code, mode } = input;
  if (mode !== 'parents' && mode !== 'official') return null;
  const tournament = parseTournament(input.tournament);
  if (!tournament || !Array.isArray(input.events) || input.events.length === 0 || input.events.length > MAX_EVENTS) return null;
  const events = input.events.map(parseWireEvent);
  if (events.some((e) => !e) || new Set(events.map((e) => e?.id)).size !== events.length) return null;

  const token = randomHex(24);
  const host: Member = { id: randomHex(8), role: 'host' };
  const state: RoomState = {
    code,
    mode,
    tournament,
    pin: mode === 'official' ? randomPin() : null,
    members: { [token]: host },
    events: {},
    order: [],
  };
  for (const data of events as WireEvent[]) {
    const claim = mode === 'official' || started(data) ? host.id : null;
    state.events[data.id] = { data, rev: 1, claim, by: host.id };
    state.order.push(data.id);
  }
  return { state, token };
}

export type JoinResult = { ok: true; token: string; role: Role } | { ok: false; reason: 'bad-pin' | 'full' };

export function joinRoom(state: RoomState, pin?: string): JoinResult {
  if (Object.keys(state.members).length >= MAX_MEMBERS) return { ok: false, reason: 'full' };
  let role: Role = 'scorer';
  if (state.mode === 'official') {
    if (pin && pin !== state.pin) return { ok: false, reason: 'bad-pin' };
    role = pin ? 'scorer' : 'viewer';
  }
  const token = randomHex(24);
  state.members[token] = { id: randomHex(8), role };
  return { ok: true, token, role };
}

export function memberOf(state: RoomState, token: string): Member | null {
  return Object.prototype.hasOwnProperty.call(state.members, token) ? state.members[token] : null;
}

export function viewFor(doc: EventDoc, member: Member): EventView {
  return {
    data: doc.data,
    rev: doc.rev,
    claim: doc.claim === null ? null : doc.claim === member.id ? 'me' : 'other',
    byMe: doc.by === member.id,
  };
}

/** What is on the mat, with a running clock brought up to this moment. */
export function nowFor(state: RoomState, at: number): Now | null {
  const stored = state.now;
  if (!stored) return null;
  const { clock } = stored.value;
  if (!clock?.running) return stored.value;
  return { ...stored.value, clock: { running: true, leftMs: Math.max(0, clock.leftMs - (at - stored.at)) } };
}

const MAX_CLOCK_MS = 100 * 60 * 1000;

function parseNow(v: unknown): Now | null {
  const n = v as Partial<Now> | null;
  if (!n || typeof n !== 'object' || !isId(n.eventId)) return null;
  const out: Now = { eventId: n.eventId };
  for (const key of ['matchId', 'entrantId'] as const) {
    if (n[key] === undefined) continue;
    if (!isId(n[key])) return null;
    out[key] = n[key];
  }
  if (n.clock !== undefined) {
    const { leftMs, running } = (n.clock ?? {}) as { leftMs?: unknown; running?: unknown };
    if (typeof leftMs !== 'number' || !(leftMs >= 0 && leftMs <= MAX_CLOCK_MS) || typeof running !== 'boolean') return null;
    out.clock = { leftMs: Math.round(leftMs), running };
  }
  return out;
}

export function snapshotFor(state: RoomState, member: Member, at: number = Date.now()): Snapshot {
  return {
    type: 'snapshot',
    mode: state.mode,
    role: member.role,
    tournament: state.tournament,
    ...(member.role === 'host' && state.pin ? { pin: state.pin } : {}),
    events: state.order.map((id) => viewFor(state.events[id], member)),
    now: nowFor(state, at),
  };
}

export interface Outcome {
  /** Answer for the sender only. */
  reply?: ServerMessage;
  /** Messages for particular other members. */
  send?: { to: string; msg: ServerMessage }[];
  /** Events that changed. */
  changed: string[];
  /** Whether the sender also needs the changed events (true after a take-over, not after its own change). */
  tellSender: boolean;
  /** The room itself changed and has to be stored, even though no event did. */
  save?: boolean;
  /** What is on the mat changed: tell everyone but the sender. */
  tellNow?: boolean;
}

/** What the rules need to know about the world outside the room. */
export interface Env {
  now: number;
  /** Is this member's phone connected? */
  online: (memberId: string) => boolean;
}

const anyEnv = (): Env => ({ now: Date.now(), online: () => true });

const eventsFor = (state: RoomState, eventId: string | null) => (eventId === null ? state.order : state.order.includes(eventId) ? [eventId] : []);

/** The other member scoring any of these events, if there is one. */
function holderOf(state: RoomState, ids: string[], asking: string): string | null {
  for (const id of ids) {
    const claim = state.events[id].claim;
    if (claim !== null && claim !== asking) return claim;
  }
  return null;
}

/** Questions waiting for this member, for example after their phone reconnects. Old ones are dropped. */
export function pendingAsks(state: RoomState, member: Member, now: number): ServerMessage[] {
  return Object.entries(state.asks ?? {})
    .filter(([from, a]) => now - a.at < 60_000 && holderOf(state, eventsFor(state, a.eventId), from) === member.id)
    .map(([from, a]) => ({ type: 'ask', from, eventId: a.eventId }));
}

/**
 * Give these events to a member. Everything waiting on the old scorekeeper is settled.
 * Returns true when that also takes the old scorekeeper's match off the mat.
 */
function hand(state: RoomState, ids: string[], to: string): boolean {
  const dropNow = !!state.now && ids.includes(state.now.value.eventId) && state.events[state.now.value.eventId].claim !== to;
  for (const id of ids) state.events[id].claim = to;
  delete state.asks?.[to];
  delete state.refused?.[to];
  if (dropNow) state.now = null;
  return dropNow;
}

/** Apply one message from a member. Changes `state` in place. */
export function handle(state: RoomState, member: Member, msg: ClientMessage, env: Env = anyEnv()): Outcome {
  const refuse = (eventId: string | null, reason: RejectReason, doc?: EventDoc): Outcome => ({
    reply: { type: 'reject', eventId, reason, ...(doc ? { view: viewFor(doc, member) } : {}) },
    changed: [],
    tellSender: false,
  });
  const nothing: Outcome = { changed: [], tellSender: false };
  const find = (id: string) => (state.order.includes(id) ? state.events[id] : undefined);

  if (msg.type === 'claim') {
    if (member.role === 'viewer') return refuse(msg.eventId, 'read-only');
    const ids = eventsFor(state, msg.eventId);
    if (ids.length === 0) return refuse(msg.eventId, 'unknown');
    const holder = holderOf(state, ids, member.id);
    if (holder === null) {
      const tellNow = hand(state, ids, member.id);
      return { changed: [...ids], tellSender: true, ...(tellNow ? { tellNow } : {}) };
    }

    const asks = (state.asks ??= {});
    const away = !env.online(holder);
    const toldNo = !away && state.refused?.[member.id] === holder;
    if (msg.force) {
      const ask = asks[member.id];
      const waited = !!ask && ask.eventId === msg.eventId && (away || env.now - ask.at >= ASK_MS);
      if (!waited || toldNo) return refuse(msg.eventId, 'claimed');
      const tellNow = hand(state, ids, member.id);
      return { changed: [...ids], tellSender: true, send: [{ to: holder, msg: { type: 'ask-off', from: member.id } }], ...(tellNow ? { tellNow } : {}) };
    }

    asks[member.id] = { eventId: msg.eventId, at: env.now };
    return {
      reply: { type: 'asked', eventId: msg.eventId, waitMs: away ? 0 : toldNo ? null : ASK_MS },
      send: [{ to: holder, msg: { type: 'ask', from: member.id, eventId: msg.eventId } }],
      changed: [],
      tellSender: false,
      save: true,
    };
  }

  if (msg.type === 'answer') {
    const ask = state.asks?.[msg.from];
    if (!ask) return nothing;
    const ids = eventsFor(state, ask.eventId);
    // Only the member now scoring may answer.
    if (holderOf(state, ids, msg.from) !== member.id) return nothing;
    const send: Outcome['send'] = [{ to: msg.from, msg: { type: 'answered', eventId: ask.eventId, ok: msg.ok } }];
    if (msg.ok) {
      const tellNow = hand(state, ids, msg.from);
      return { send, changed: [...ids], tellSender: true, ...(tellNow ? { tellNow } : {}) };
    }
    delete state.asks![msg.from];
    (state.refused ??= {})[msg.from] = member.id;
    return { send, changed: [], tellSender: false, save: true };
  }

  if (msg.type === 'cancel') {
    const ask = state.asks?.[member.id];
    if (!ask) return nothing;
    delete state.asks![member.id];
    const holder = holderOf(state, eventsFor(state, ask.eventId), member.id);
    return { send: holder ? [{ to: holder, msg: { type: 'ask-off', from: member.id } }] : [], changed: [], tellSender: false, save: true };
  }

  if (msg.type === 'now') {
    if (state.mode !== 'official' || member.role === 'viewer') return nothing;
    const value = msg.now === null ? null : parseNow(msg.now);
    if (msg.now !== null && !value) return nothing;
    const eventId = value ? value.eventId : state.now?.value.eventId;
    if (!eventId || find(eventId)?.claim !== member.id) return nothing;
    state.now = value ? { value, at: env.now } : null;
    return { changed: [], tellSender: false, tellNow: true, save: true };
  }

  const doc = find(msg.eventId);
  if (!doc) return refuse(msg.eventId, 'unknown');
  if (member.role === 'viewer') return refuse(msg.eventId, 'read-only', doc);
  const data = parseWireEvent(msg.data);
  if (!data || data.id !== msg.eventId || data.event !== doc.data.event) return refuse(msg.eventId, 'invalid', doc);
  if (doc.claim !== null && doc.claim !== member.id) return refuse(msg.eventId, 'claimed', doc);
  // A member whose own change was the last one may build on an older number: the answer to it was lost.
  if (msg.baseRev !== doc.rev && doc.by !== member.id) return refuse(msg.eventId, 'stale', doc);

  doc.data = data;
  doc.rev += 1;
  if (started(data)) doc.claim = member.id;
  doc.by = member.id;
  const claim: Claim = doc.claim === member.id ? 'me' : null;
  return { reply: { type: 'ack', eventId: msg.eventId, rev: doc.rev, claim }, changed: [msg.eventId], tellSender: false };
}
