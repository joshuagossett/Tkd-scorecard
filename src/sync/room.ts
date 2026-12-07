/**
 * The rules of a shared ring: who may join, who may change what, and when a change is refused.
 * Pure functions over plain data, so they are tested here and run unchanged in the Cloudflare service.
 */
import { TOURNAMENT_CLASSES, type TournamentClass } from '../engine';
import { parseWireEvent, type WireEvent } from './wire';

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
}

export type ClientMessage =
  | { type: 'put'; eventId: string; baseRev: number; data: WireEvent }
  /** Take over scoring one event, or every event when `eventId` is null. */
  | { type: 'claim'; eventId: string | null };

export type ServerMessage =
  | Snapshot
  | ({ type: 'event' } & EventView)
  | { type: 'ack'; eventId: string; rev: number; claim: Claim }
  | { type: 'reject'; eventId: string | null; reason: RejectReason; view?: EventView }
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

export function snapshotFor(state: RoomState, member: Member): Snapshot {
  return {
    type: 'snapshot',
    mode: state.mode,
    role: member.role,
    tournament: state.tournament,
    ...(member.role === 'host' && state.pin ? { pin: state.pin } : {}),
    events: state.order.map((id) => viewFor(state.events[id], member)),
  };
}

export interface Outcome {
  /** Answer for the sender only. */
  reply?: ServerMessage;
  /** Events that changed. */
  changed: string[];
  /** Whether the sender also needs the changed events (true after a take-over, not after its own change). */
  tellSender: boolean;
}

/** Apply one message from a member. Changes `state` in place. */
export function handle(state: RoomState, member: Member, msg: ClientMessage): Outcome {
  const refuse = (eventId: string | null, reason: RejectReason, doc?: EventDoc): Outcome => ({
    reply: { type: 'reject', eventId, reason, ...(doc ? { view: viewFor(doc, member) } : {}) },
    changed: [],
    tellSender: false,
  });
  const find = (id: string) => (state.order.includes(id) ? state.events[id] : undefined);

  if (msg.type === 'claim') {
    if (member.role === 'viewer') return refuse(msg.eventId, 'read-only');
    const ids = msg.eventId === null ? state.order : find(msg.eventId) ? [msg.eventId] : [];
    if (ids.length === 0) return refuse(msg.eventId, 'unknown');
    for (const id of ids) state.events[id].claim = member.id;
    return { changed: [...ids], tellSender: true };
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
