/**
 * The form a ring's event takes online, and the rules for moving between it and the local record.
 *
 * Pure TypeScript with no browser code: the phone app and the Cloudflare service both use this file.
 * Competitors are minors as often as not, so only a first name and last initial ever leave the phone.
 */
import { EVENTS, type Bracket, type ByeTier, type EventKind, type MatchEvent, type PointsTriple } from '../engine';
import type { Entrant, EntrantPerformance, Ring, RunoffRecord } from '../store/model';

export interface WireEntrant {
  id: string;
  name: string;
  school: string;
  scratched?: boolean;
  byeTier?: ByeTier;
  titleYear?: number;
}

export interface WireEvent {
  /** The id of the ring record, the same on every phone. */
  id: string;
  event: EventKind;
  label: string;
  division?: string;
  earnsPoints: boolean;
  pointsOverride: PointsTriple | null;
  entrants: WireEntrant[];
  performances: Record<string, EntrantPerformance>;
  runoffs: Record<string, RunoffRecord>;
  bracket: Bracket | null;
  matches: Record<string, MatchEvent[]>;
}

/** Full name and school of a person on this phone -> the name used online. */
export type Aliases = Record<string, string>;

const norm = (s: string) => s.trim().toLowerCase();
const personKey = (e: { name: string; school: string }) => `${norm(e.name)}|${norm(e.school)}`;

// "V" is left out on purpose: it is far more often a last initial than "the fifth".
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

/** "Ava Smith" or "Smith, Ava" -> "Ava S.". A name that is already short is returned unchanged. */
export function shortName(full: string): string {
  let s = full.replace(/\s+/g, ' ').trim();
  const tag = / \(\d+\)$/.exec(s)?.[0] ?? '';
  s = s.slice(0, s.length - tag.length);
  const comma = s.indexOf(',');
  if (comma >= 0) {
    const before = s.slice(0, comma).trim();
    const after = s.slice(comma + 1).trim();
    s = SUFFIX.test(after) ? before : `${after} ${before}`.trim();
  }
  const words = s.split(' ');
  while (words.length > 1 && SUFFIX.test(words[words.length - 1])) words.pop();
  if (words.length === 1) return words[0] + tag;
  const initial = Array.from(words[words.length - 1])[0].toUpperCase();
  return `${words[0]} ${initial}.${tag}`;
}

const nameFor = (e: Entrant, aliases: Aliases) => aliases[personKey(e)] ?? shortName(e.name);

/** Give everyone in these records an online name. Names already given never change. */
export function assignAliases(rings: Ring[], existing: Aliases): Aliases {
  const out: Aliases = { ...existing };
  const used = new Set(Object.values(out).map(norm));
  for (const ring of rings) {
    for (const e of ring.entrants) {
      const key = personKey(e);
      if (out[key] !== undefined) continue;
      const base = shortName(e.name);
      let name = base;
      for (let n = 2; used.has(norm(name)); n++) name = `${base} (${n})`;
      out[key] = name;
      used.add(norm(name));
    }
  }
  return out;
}

/** The longest text the service accepts. Anything longer is cut before sending. */
const LIMIT = { name: 80, school: 80, label: 120, division: 200 };

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function toWire(ring: Ring, aliases: Aliases): WireEvent {
  return plain({
    id: ring.id,
    event: ring.event,
    label: ring.label.slice(0, LIMIT.label),
    division: ring.division?.slice(0, LIMIT.division),
    earnsPoints: ring.earnsPoints,
    pointsOverride: ring.pointsOverride,
    entrants: ring.entrants.map((e) => ({
      id: e.id,
      name: nameFor(e, aliases).slice(0, LIMIT.name),
      school: e.school.slice(0, LIMIT.school),
      scratched: e.scratched || undefined,
      byeTier: e.byeTier,
      titleYear: e.titleYear,
    })),
    performances: ring.performances,
    runoffs: ring.runoffs,
    bracket: ring.bracket,
    matches: ring.matches,
  });
}

/**
 * Bring a local record up to date with what came from the network. A person this phone knows by full name
 * keeps it. `aliases` is updated so that `toWire` of the result gives back exactly what was received.
 */
export function applyWire(local: Ring, wire: WireEvent, aliases: Aliases): Ring {
  const have = new Map(local.entrants.map((e) => [e.id, e]));
  const entrants = wire.entrants.map((w): Entrant => {
    const mine = have.get(w.id);
    const same = !!mine && nameFor(mine, aliases) === w.name;
    const entrant: Entrant = {
      id: w.id,
      name: same ? mine.name : w.name,
      school: w.school,
      ...(same && mine.competitorId ? { competitorId: mine.competitorId } : {}),
      ...(w.scratched ? { scratched: true } : {}),
      ...(w.byeTier ? { byeTier: w.byeTier } : {}),
      ...(w.titleYear ? { titleYear: w.titleYear } : {}),
    };
    aliases[personKey(entrant)] = w.name;
    return entrant;
  });
  const next: Ring = {
    ...local,
    label: wire.label,
    earnsPoints: wire.earnsPoints,
    pointsOverride: wire.pointsOverride,
    entrants,
    performances: plain(wire.performances),
    runoffs: plain(wire.runoffs),
    bracket: plain(wire.bracket),
    matches: plain(wire.matches),
    updatedAt: Date.now(),
  };
  if (wire.division) next.division = wire.division;
  else delete next.division;
  return next;
}

function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, sorted(o[k])]));
  }
  return v;
}

/** The same data always gives the same text, whatever order its keys are in. */
export const stableString = (v: unknown): string => JSON.stringify(sorted(plain(v)));
export const sameWire = (a: WireEvent, b: WireEvent): boolean => stableString(a) === stableString(b);

// ---------------------------------------------------------------------------
// Checking what arrives from the network

const MAX_EVENT_CHARS = 100_000;
const MAX_ENTRANTS = 64;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
export const isId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !['__proto__', 'constructor', 'prototype'].includes(v);
const isRunoffKey = (k: string) => k.length <= 600 && k.split('|').every(isId);
const entries = (v: unknown, max: number): [string, unknown][] | null => {
  if (!isObj(v)) return null;
  const list = Object.entries(v);
  return list.length <= max ? list : null;
};

function parseEntrant(v: unknown): WireEntrant | null {
  if (!isObj(v) || !isId(v.id) || !isText(v.name, LIMIT.name) || !v.name.trim() || !isText(v.school, LIMIT.school)) return null;
  const e: WireEntrant = { id: v.id, name: shortName(v.name), school: v.school };
  if (v.scratched === true) e.scratched = true;
  if (v.byeTier === 'world' || v.byeTier === 'district' || v.byeTier === 'state') e.byeTier = v.byeTier;
  if (typeof v.titleYear === 'number' && Number.isFinite(v.titleYear)) e.titleYear = v.titleYear;
  return e;
}

const validPerformance = (v: unknown) =>
  isObj(v) &&
  isObj(v.scores) &&
  Object.entries(v.scores).every(([j, n]) => ['A', 'C', 'B'].includes(j) && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 9);

const validRunoff = (v: unknown) => {
  if (!isObj(v)) return false;
  if (v.manualOrder !== undefined && !(Array.isArray(v.manualOrder) && v.manualOrder.every(isId))) return false;
  const s = v.state;
  if (s === undefined) return true;
  return isObj(s) && isObj(s.phase) && isObj(s.prefs) && isObj(s.picks) && [s.contenders, s.placed, s.pool, s.log].every(Array.isArray);
};

const validMatch = (m: unknown) =>
  isObj(m) && isText(m.id, 64) && (m.red === null || isId(m.red)) && (m.white === null || isId(m.white));

const validBracket = (b: unknown) =>
  b === null ||
  (isObj(b) &&
    typeof b.size === 'number' &&
    Array.isArray(b.entrants) &&
    Array.isArray(b.rounds) &&
    b.rounds.every((r) => Array.isArray(r) && r.every(validMatch)) &&
    (b.thirdPlace === null || validMatch(b.thirdPlace)));

const MATCH_KINDS = ['points', 'noncontact-warning', 'contact-warning', 'dropped-weapon', 'disqualification', 'time', 'manual-winner'];
const validLog = (v: unknown) =>
  Array.isArray(v) && v.length <= 200 && v.every((e) => isObj(e) && MATCH_KINDS.includes(e.kind as string) && (e.side === 'red' || e.side === 'white'));

/** Returns a clean copy of an event received from the network, or null if it is not one. */
export function parseWireEvent(v: unknown): WireEvent | null {
  if (!isObj(v) || JSON.stringify(v).length > MAX_EVENT_CHARS) return null;
  if (!isId(v.id) || !EVENTS.some((e) => e.kind === v.event) || !isText(v.label, LIMIT.label)) return null;
  if (v.division !== undefined && !isText(v.division, LIMIT.division)) return null;
  if (typeof v.earnsPoints !== 'boolean') return null;
  const o = v.pointsOverride;
  if (o !== null && !(Array.isArray(o) && o.length === 3 && o.every((n) => Number.isFinite(n)))) return null;

  if (!Array.isArray(v.entrants) || v.entrants.length > MAX_ENTRANTS) return null;
  const entrants = v.entrants.map(parseEntrant);
  if (entrants.some((e) => !e) || new Set(entrants.map((e) => e?.id)).size !== entrants.length) return null;

  const performances = entries(v.performances, MAX_ENTRANTS);
  if (!performances || !performances.every(([k, p]) => isId(k) && validPerformance(p))) return null;
  const runoffs = entries(v.runoffs, MAX_ENTRANTS);
  if (!runoffs || !runoffs.every(([k, r]) => isRunoffKey(k) && validRunoff(r))) return null;
  const matches = entries(v.matches, MAX_ENTRANTS * 2);
  if (!matches || !matches.every(([k, log]) => isId(k) && validLog(log))) return null;
  if (!validBracket(v.bracket)) return null;

  return plain({
    id: v.id,
    event: v.event as EventKind,
    label: v.label,
    division: v.division as string | undefined,
    earnsPoints: v.earnsPoints,
    pointsOverride: o as PointsTriple | null,
    entrants: entrants as WireEntrant[],
    performances: v.performances as Record<string, EntrantPerformance>,
    runoffs: v.runoffs as Record<string, RunoffRecord>,
    bracket: v.bracket as Bracket | null,
    matches: v.matches as Record<string, MatchEvent[]>,
  });
}
