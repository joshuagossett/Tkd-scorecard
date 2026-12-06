import { useSyncExternalStore } from 'react';
import type { Db, Ring, Tournament } from './model';

const KEY = 'ata-scorekeeper/v1';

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

function subscribe(l: () => void): () => void {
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

export function newRing(event: Ring['event'], label: string): Ring {
  const now = Date.now();
  return {
    id: uid(),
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

export function exportJson(): string {
  return JSON.stringify(db, null, 2);
}

export function importJson(text: string): void {
  const parsed = JSON.parse(text) as Db;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tournaments) || !Array.isArray(parsed.competitors)) {
    throw new Error('That file is not an ATA Scorekeeper backup.');
  }
  replaceDb(parsed);
}
