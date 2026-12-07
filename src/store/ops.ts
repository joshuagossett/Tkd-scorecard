import {
  clearResult,
  eventInfo,
  findMatch,
  recordResult,
  replay,
  type EventKind,
  type MatchEvent,
  type SparMode,
} from '../engine';
import type { PlannedRing } from '../importer/plan';
import { makeRingCode, takenCodes } from './codes';
import type { Competitor, Db, Entrant, EntrantPerformance, Ring } from './model';
import { GROUP_NAME, ORDER_GROUP, randomizeOrders, type OrderEvent } from './randomize';
import { getDb, mutate, mutateRing, newRing, ringsInGroup, uid } from './store';

const norm = (s: string) => s.trim().toLowerCase();

function rosterMatch(db: Db, name: string, school: string) {
  return db.competitors.find((c) => norm(c.name) === norm(name) && norm(c.school) === norm(school));
}

/** Is this saved competitor already entered in the ring? */
export function isEntered(ring: Ring, comp: Competitor): boolean {
  return ring.entrants.some((e) => e.competitorId === comp.id || (norm(e.name) === norm(comp.name) && norm(e.school) === norm(comp.school)));
}

/** Save a new competitor to the roster (or find the one already saved) and return the id. */
export function addToRoster(name: string, school: string): string | null {
  const cleanName = name.trim();
  const cleanSchool = school.trim();
  if (!cleanName) return null;
  const existing = rosterMatch(getDb(), cleanName, cleanSchool);
  if (existing) return existing.id;
  const id = uid();
  mutate((d) => {
    if (!rosterMatch(d, cleanName, cleanSchool)) d.competitors.push({ id, name: cleanName, school: cleanSchool });
  });
  return id;
}

/** Enter several saved competitors in an event at once, in the order given. Anyone already entered is skipped. */
export function addEntrants(tid: string, rid: string, competitorIds: string[]): void {
  mutate((d) => {
    const ring = d.tournaments.find((x) => x.id === tid)?.rings.find((r) => r.id === rid);
    if (!ring) return;
    for (const id of competitorIds) {
      const comp = d.competitors.find((c) => c.id === id);
      if (!comp || isEntered(ring, comp)) continue;
      ring.entrants.push({ id: uid(), name: comp.name, school: comp.school, competitorId: comp.id });
    }
    ring.updatedAt = Date.now();
  });
}

/** Add a competitor to a ring and remember them in the saved roster for next time. */
export function addEntrant(tid: string, rid: string, name: string, school: string): void {
  const cleanName = name.trim();
  const cleanSchool = school.trim();
  if (!cleanName) return;
  mutate((d) => {
    const t = d.tournaments.find((x) => x.id === tid);
    const ring = t?.rings.find((r) => r.id === rid);
    if (!ring) return;
    let comp = rosterMatch(d, cleanName, cleanSchool);
    if (!comp) {
      comp = { id: uid(), name: cleanName, school: cleanSchool };
      d.competitors.push(comp);
    }
    ring.entrants.push({ id: uid(), name: cleanName, school: cleanSchool, competitorId: comp.id });
    ring.updatedAt = Date.now();
  });
}

export function removeEntrant(tid: string, rid: string, entrantId: string): void {
  mutateRing(tid, rid, (ring) => {
    ring.entrants = ring.entrants.filter((e) => e.id !== entrantId);
    delete ring.performances[entrantId];
    // any run-off that included this competitor is no longer valid
    for (const key of Object.keys(ring.runoffs)) if (key.split('|').includes(entrantId)) delete ring.runoffs[key];
  });
}

export function updateEntrant(tid: string, rid: string, entrantId: string, patch: Partial<Entrant>): void {
  mutateRing(tid, rid, (ring) => {
    const e = ring.entrants.find((x) => x.id === entrantId);
    if (e) Object.assign(e, patch);
  });
}

/** Star or unstar a competitor as "mine" (roster-wide). */
export function toggleMine(tid: string, rid: string, entrantId: string): void {
  mutate((d) => {
    const ring = d.tournaments.find((t) => t.id === tid)?.rings.find((r) => r.id === rid);
    const e = ring?.entrants.find((x) => x.id === entrantId);
    if (!ring || !e) return;
    let comp = d.competitors.find((c) => c.id === e.competitorId) ?? rosterMatch(d, e.name, e.school);
    if (!comp) {
      comp = { id: uid(), name: e.name, school: e.school };
      d.competitors.push(comp);
    }
    e.competitorId = comp.id;
    comp.mine = !comp.mine;
  });
}

export function savePerformance(tid: string, rid: string, entrantId: string, perf: EntrantPerformance | null): void {
  mutateRing(tid, rid, (ring) => {
    if (perf === null) delete ring.performances[entrantId];
    else ring.performances[entrantId] = perf;
  });
}

export function patchPerformance(tid: string, rid: string, entrantId: string, patch: Partial<EntrantPerformance>): void {
  mutateRing(tid, rid, (ring) => {
    const prev: EntrantPerformance = ring.performances[entrantId] ?? { scores: {} };
    ring.performances[entrantId] = { ...prev, ...patch };
  });
}

export function sparModeFor(event: EventKind): SparMode {
  return event === 'combat-weapons' ? 'combat' : 'point';
}

/**
 * Store a match's event log and keep the bracket in step with it:
 * a finished match records its winner, and reopening one (undo) clears it and anything after it.
 */
export function applyMatchEvents(ring: Ring, matchId: string, events: MatchEvent[]): void {
  if (!ring.bracket) return;
  const state = replay(sparModeFor(ring.event), events);
  ring.matches[matchId] = events;
  const match = findMatch(ring.bracket, matchId);
  if (!match || !match.red || !match.white) return;

  if (state.winner) {
    const winnerId = state.winner === 'red' ? match.red : match.white;
    if (match.winner && match.winner !== winnerId) ring.bracket = clearResult(ring.bracket, matchId);
    ring.bracket = recordResult(ring.bracket, matchId, winnerId, { red: state.red.points, white: state.white.points });
  } else if (match.winner) {
    ring.bracket = clearResult(ring.bracket, matchId);
  }
  pruneMatches(ring);
}

/** Drop stored match logs for matches that no longer have both competitors. */
export function pruneMatches(ring: Ring): void {
  if (!ring.bracket) {
    ring.matches = {};
    return;
  }
  for (const id of Object.keys(ring.matches)) {
    const m = findMatch(ring.bracket, id);
    if (!m || !m.red || !m.white) delete ring.matches[id];
  }
}

/**
 * Create the rings of an import. Each planned ring becomes one ring with its four events, a ring code,
 * and its competitors already entered. A ring that was imported before (same key) is skipped, so
 * choosing the same file again never makes duplicates. Returns how many rings were made and skipped.
 */
export function importRings(tid: string, planned: PlannedRing[]): { created: number; skipped: number } {
  let created = 0;
  let skipped = 0;
  mutate((d) => {
    const t = d.tournaments.find((x) => x.id === tid);
    if (!t) return;
    const have = new Set(t.rings.map((r) => r.sourceKey).filter((k): k is string => !!k));
    const taken = takenCodes(d);
    // Saved competitors with the same full name are linked, so "My competitors" works for imported people.
    const roster = new Map<string, string>();
    for (const c of d.competitors) roster.set(norm(c.name), c.id);
    for (const p of planned) {
      if (have.has(p.key)) {
        skipped++;
        continue;
      }
      have.add(p.key);
      created++;
      const groupId = uid();
      const code = makeRingCode(taken);
      for (const [kind, entrants] of Object.entries(p.events) as [Ring['event'], PlannedRing['events'][Ring['event']]][]) {
        const ring = newRing(kind, p.label, groupId);
        ring.code = code;
        ring.division = p.division;
        ring.sourceKey = p.key;
        ring.earnsPoints = p.earnsPoints;
        ring.entrants = (entrants ?? []).map((e): Entrant => {
          const linked = roster.get(norm(e.name));
          return { id: uid(), name: e.name, school: e.school, ...(linked ? { competitorId: linked } : {}) };
        });
        t.rings.push(ring);
      }
    }
  });
  return { created, skipped };
}


/** Has anything been scored in this event? Its running order is then left alone. */
export function hasStarted(ring: Ring): boolean {
  return Object.keys(ring.performances).length > 0 || Object.keys(ring.runoffs).length > 0;
}

export interface RandomizeReport {
  /** Events whose order was changed. */
  shuffled: number;
  /** Events left alone because they already have scores. */
  locked: string[];
  /** People who could not be kept out of the first three of two events in the same group. */
  clashes: { name: string; group: string; events: string[] }[];
}

/** The events of a ring that have a running order and at least two competitors, and whether each is already scored. */
export function randomizable(rings: Ring[]): { ring: Ring; locked: boolean }[] {
  return rings
    .filter((r) => ORDER_GROUP[r.event] && r.entrants.filter((e) => !e.scratched).length >= 2)
    .map((ring) => ({ ring, locked: hasStarted(ring) }));
}

const personKey = (e: Entrant) => `${norm(e.name)}|${norm(e.school)}`;

/**
 * Shuffle the running order of every event in a ring that has no scores yet, keeping each competitor in the
 * first three of at most one traditional event and at most one creative/extreme event (see `randomize.ts`).
 * Sparring events are not touched: their order is drawn when the bracket is built.
 */
export function randomizeRing(tid: string, gid: string, rng: () => number = Math.random): RandomizeReport {
  const report: RandomizeReport = { shuffled: 0, locked: [], clashes: [] };
  mutate((d) => {
    const t = d.tournaments.find((x) => x.id === tid);
    if (!t) return;
    const rings = ringsInGroup(t, gid).filter((r) => ORDER_GROUP[r.event]);
    const names = new Map<string, string>();
    const events: OrderEvent[] = rings.map((r) => {
      const active = r.entrants.filter((e) => !e.scratched);
      for (const e of active) if (!names.has(personKey(e))) names.set(personKey(e), e.name);
      return { kind: r.event, entries: active.map((e) => ({ id: e.id, who: personKey(e) })), locked: hasStarted(r) };
    });
    const result = randomizeOrders(events, rng);
    for (const r of rings) {
      const order = result.orders.get(r.event);
      const active = r.entrants.filter((e) => !e.scratched);
      if (active.length < 2) continue;
      if (!order) {
        report.locked.push(eventInfo(r.event).name);
        continue;
      }
      const byId = new Map(r.entrants.map((e) => [e.id, e]));
      r.entrants = [...order.map((id) => byId.get(id) as Entrant), ...r.entrants.filter((e) => e.scratched)];
      r.updatedAt = Date.now();
      report.shuffled++;
    }
    report.clashes = result.clashes.map((c) => ({
      name: names.get(c.who) ?? c.who,
      group: GROUP_NAME[c.group],
      events: c.events.map((k) => eventInfo(k).name),
    }));
  });
  return report;
}
