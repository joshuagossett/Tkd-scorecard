import { useSyncExternalStore } from 'react';
import { EVENTS } from '../engine';
import { makeRingCode, takenCodes } from './codes';
import type { Db, Ring, Tournament } from './model';
import { EDITION } from '../sync/config';

const KEY = EDITION.storageKey;

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyDb(): Db {
  return { version: 1, deviceId: uid(), competitors: [], tournaments: [] };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Db;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.tournaments)) return parsed;
  } catch {
    // fall through to an empty database
  }
  return emptyDb();
}

let db: Db = load();
const listeners = new Set<() => void>();

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked: the app keeps working in memory for this session.
  }
}

export function getDb(): Db {
  return db;
}

/** Every change goes through here. Stage 2 can record each mutation and send it to the ring-code room. */
export function mutate(fn: (draft: Db) => void): void {
  const next = structuredClone(db);
  fn(next);
  db = next;
  persist();
  listeners.forEach((l) => l());
}

export function replaceDb(next: Db): void {
  db = next;
  persist();
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, getDb, getDb);
}

export function findTournament(d: Db, id: string): Tournament | undefined {
  return d.tournaments.find((t) => t.id === id);
}

export function findRing(d: Db, tournamentId: string, ringId: string): Ring | undefined {
  return findTournament(d, tournamentId)?.rings.find((r) => r.id === ringId);
}

/** Change one ring and stamp it as updated. */
export function mutateRing(tournamentId: string, ringId: string, fn: (ring: Ring, tournament: Tournament) => void): void {
  mutate((d) => {
    const t = findTournament(d, tournamentId);
    const ring = t?.rings.find((r) => r.id === ringId);
    if (!t || !ring) return;
    fn(ring, t);
    ring.updatedAt = Date.now();
  });
}

/** The ring (group of events) a record belongs to. Older single-event records are their own group. */
export function groupIdOf(ring: Ring): string {
  return ring.groupId ?? ring.id;
}

export function ringsInGroup(t: Tournament, gid: string): Ring[] {
  return t.rings.filter((r) => groupIdOf(r) === gid);
}

export interface RingGroup {
  gid: string;
  label: string;
  rings: Ring[];
}

/** The rings of a tournament, in the order they were created. */
export function groupsOf(t: Tournament): RingGroup[] {
  const groups: RingGroup[] = [];
  for (const r of t.rings) {
    const gid = groupIdOf(r);
    let g = groups.find((x) => x.gid === gid);
    if (!g) {
      g = { gid, label: r.label, rings: [] };
      groups.push(g);
    }
    g.rings.push(r);
  }
  return groups;
}

/** A new ring: one record for each of the eight events, in rulebook order. */
export function newRingGroup(label: string, earnsPoints: boolean): Ring[] {
  const groupId = uid();
  const code = makeRingCode(takenCodes(getDb()));
  return EVENTS.map((ev) => {
    const r = newRing(ev.kind, label, groupId);
    r.earnsPoints = earnsPoints;
    r.code = code;
    return r;
  });
}

/** Give a ring a code if it does not have one yet (rings made before codes existed). */
export function ensureRingCode(tournamentId: string, gid: string): void {
  const t = findTournament(getDb(), tournamentId);
  if (!t || ringsInGroup(t, gid).every((r) => r.code)) return;
  mutate((d) => {
    const tt = findTournament(d, tournamentId);
    if (!tt) return;
    const rings = ringsInGroup(tt, gid);
    const code = rings.find((r) => r.code)?.code ?? makeRingCode(takenCodes(d));
    for (const r of rings) r.code = code;
  });
}

/** Give a ring any of the eight events it does not have yet (for rings made by the first version). */
export function addMissingEvents(tournamentId: string, gid: string): void {
  mutate((d) => {
    const t = findTournament(d, tournamentId);
    if (!t) return;
    const existing = ringsInGroup(t, gid);
    const first = existing[0];
    if (!first) return;
    for (const r of existing) if (!r.groupId) r.groupId = gid;
    for (const ev of EVENTS) {
      if (existing.some((r) => r.event === ev.kind)) continue;
      const r = newRing(ev.kind, first.label, gid);
      r.earnsPoints = first.earnsPoints;
      if (first.code) r.code = first.code;
      t.rings.push(r);
    }
  });
}

export function newRing(event: Ring['event'], label: string, groupId?: string): Ring {
  const now = Date.now();
  return {
    id: uid(),
    ...(groupId ? { groupId } : {}),
    event,
    label,
    earnsPoints: true,
    pointsOverride: null,
    entrants: [],
    performances: {},
    runoffs: {},
    bracket: null,
    matches: {},
    createdAt: now,
    updatedAt: now,
  };
}

/** Live-ring memberships belong to this phone only, so they are left out of backups. */
export function exportJson(): string {
  return JSON.stringify({ ...db, shares: undefined }, null, 2);
}

export function importJson(text: string): void {
  const parsed = JSON.parse(text) as Db;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tournaments) || !Array.isArray(parsed.competitors)) {
    throw new Error('That file is not a TKD Scorecard backup.');
  }
  delete parsed.shares;
  replaceDb(parsed);
}
