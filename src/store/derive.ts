import {
  bracketPlacements,
  effectiveScores,
  eventInfo,
  findTieGroups,
  pointingScores,
  pointsFor,
  rankScored,
  ringMode,
  singleCompetitorScores,
  tieKey,
  totalScore,
  type JudgeId,
  type RingMode,
  type TournamentClass,
} from '../engine';
import type { Entrant, Ring, RunoffRecord } from './model';

/** Entrants who are actually competing (not scratched). */
export function activeEntrants(ring: Ring): Entrant[] {
  return ring.entrants.filter((e) => !e.scratched);
}

/** Order a run-off has placed competitors so far, best first. A hand-entered order wins. */
export function runoffOrder(rec: RunoffRecord | undefined): string[] {
  if (!rec) return [];
  if (rec.manualOrder && rec.manualOrder.length > 0) return rec.manualOrder;
  return rec.state?.placed ?? [];
}

export interface RunoffGroup {
  key: string;
  ids: string[];
  firstPlace: number;
  spots: number;
  /** Where the group came from, for the screen title. */
  kind: 'tie' | 'pointing' | 'pointing-incomplete';
  /** True once every place this group decides has been assigned. */
  decided: boolean;
}

export interface FormsRow {
  entrant: Entrant;
  /** Scores after deductions (what counts toward the total). */
  scores: Partial<Record<JudgeId, number>>;
  deductions: number;
  incomplete: boolean;
  total: number | undefined;
  place: number | null;
  displayPlace: number | null;
  tied: boolean;
  pendingRunoff: boolean;
  /** Class points. Zero until the ring is complete. */
  points: number;
}

export interface FormsStandings {
  mode: RingMode;
  ringSize: number;
  rows: FormsRow[];
  groups: RunoffGroup[];
  allScored: boolean;
  /** Everyone is scored and every run-off is finished. */
  complete: boolean;
}

export function computeForms(ring: Ring, cls: TournamentClass): FormsStandings {
  const active = activeEntrants(ring);
  const n = active.length;
  const mode = ringMode(n);
  const pointsOpts = { override: ring.pointsOverride, earnsPoints: ring.earnsPoints };
  const perf = (id: string) => ring.performances[id] ?? { scores: {} };

  if (mode === 'empty') return { mode, ringSize: 0, rows: [], groups: [], allScored: false, complete: false };

  if (mode === 'single') {
    const e = active[0];
    const p = perf(e.id);
    const incomplete = !!p.incomplete;
    const scores = effectiveScores({ scores: singleCompetitorScores(incomplete), deductions: p.deductions });
    const total = totalScore({ scores: singleCompetitorScores(incomplete), deductions: p.deductions });
    const row: FormsRow = {
      entrant: e,
      scores,
      deductions: p.deductions ?? 0,
      incomplete,
      total,
      place: 1,
      displayPlace: 1,
      tied: false,
      pendingRunoff: false,
      points: pointsFor(cls, 1, n, pointsOpts),
    };
    return { mode, ringSize: n, rows: [row], groups: [], allScored: true, complete: true };
  }

  if (mode === 'pointing') {
    const complete = active.filter((e) => !perf(e.id).incomplete);
    const incomplete = active.filter((e) => perf(e.id).incomplete);
    const groups: RunoffGroup[] = [];
    const placeOf = new Map<string, number>();

    const handle = (list: Entrant[], firstPlace: number, kind: RunoffGroup['kind']) => {
      if (list.length === 0) return;
      if (list.length === 1) {
        placeOf.set(list[0].id, firstPlace);
        return;
      }
      const ids = list.map((e) => e.id);
      const key = tieKey(ids);
      const order = runoffOrder(ring.runoffs[key]).filter((id) => ids.includes(id));
      order.forEach((id, i) => placeOf.set(id, firstPlace + i));
      groups.push({ key, ids, firstPlace, spots: ids.length, kind, decided: order.length >= ids.length - 1 && order.length > 0 });
    };
    handle(complete, 1, 'pointing');
    handle(incomplete, complete.length + 1, 'pointing-incomplete');

    // A group is only decided when everyone is placed (the last one is placed automatically).
    const rows: FormsRow[] = active.map((e) => {
      const place = placeOf.get(e.id) ?? null;
      const inc = !!perf(e.id).incomplete;
      const scores = place ? pointingScores(place, inc) : {};
      return {
        entrant: e,
        scores,
        deductions: 0,
        incomplete: inc,
        total: place ? totalScore({ scores }) : undefined,
        place,
        displayPlace: place,
        tied: false,
        pendingRunoff: place === null,
        points: pointsFor(cls, place, n, pointsOpts),
      };
    });
    rows.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
    const done = rows.every((r) => r.place !== null);
    return {
      mode,
      ringSize: n,
      rows: done ? rows : rows.map((r) => ({ ...r, points: 0 })),
      groups: groups.map((g) => ({ ...g, decided: g.ids.every((id) => placeOf.has(id)) })),
      allScored: done,
      complete: done,
    };
  }

  // 4 or more competitors: judges score 1-9
  const items = active.map((e) => ({ id: e.id, total: totalScore(perf(e.id)) }));
  const allScored = items.every((i) => i.total !== undefined);
  const tieGroups = findTieGroups(items);
  const orders: Record<string, string[]> = {};
  for (const g of tieGroups) orders[g.key] = runoffOrder(ring.runoffs[g.key]).filter((id) => g.ids.includes(id));
  const ranked = rankScored(items, orders);
  const groups: RunoffGroup[] = tieGroups.map((g) => ({
    key: g.key,
    ids: g.ids,
    firstPlace: g.firstPlace,
    spots: g.spots,
    kind: 'tie',
    decided: (orders[g.key]?.length ?? 0) >= g.spots,
  }));
  const complete = allScored && groups.every((g) => g.decided);
  const byId = new Map(active.map((e) => [e.id, e]));
  const rows: FormsRow[] = ranked.map((r) => {
    const p = perf(r.id);
    return {
      entrant: byId.get(r.id) as Entrant,
      scores: effectiveScores(p),
      deductions: p.deductions ?? 0,
      incomplete: p.scores.C === 0,
      total: r.total,
      place: r.place,
      displayPlace: r.displayPlace,
      tied: r.tied,
      pendingRunoff: r.pendingRunoff,
      points: complete ? pointsFor(cls, r.place, n, pointsOpts) : 0,
    };
  });
  return { mode, ringSize: n, rows, groups, allScored, complete };
}

// ---------------------------------------------------------------------------
// Sparring

export interface SparResult {
  entrant: Entrant;
  place: number | null;
  points: number;
}

export interface SparStandings {
  ringSize: number;
  results: SparResult[];
  complete: boolean;
}

export function computeSpar(ring: Ring, cls: TournamentClass): SparStandings {
  const active = activeEntrants(ring);
  const n = active.length;
  const pointsOpts = { override: ring.pointsOverride, earnsPoints: ring.earnsPoints };
  const byId = new Map(ring.entrants.map((e) => [e.id, e]));
  const placements = ring.bracket ? bracketPlacements(ring.bracket) : [];
  const placeOf = new Map(placements.map((p) => [p.id, p.place as number]));
  const wanted = Math.min(3, n);
  const complete = placements.length >= wanted && n > 0;
  const results: SparResult[] = active.map((e) => {
    const place = placeOf.get(e.id) ?? null;
    return { entrant: byId.get(e.id) as Entrant, place, points: complete ? pointsFor(cls, place, n, pointsOpts) : 0 };
  });
  results.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
  return { ringSize: n, results, complete };
}

/** Final place and points for each entrant in a ring, whichever event it is. */
export function ringOutcomes(ring: Ring, cls: TournamentClass): Map<string, { place: number | null; points: number; final: boolean }> {
  const out = new Map<string, { place: number | null; points: number; final: boolean }>();
  if (eventInfo(ring.event).family === 'forms') {
    const s = computeForms(ring, cls);
    for (const r of s.rows) out.set(r.entrant.id, { place: r.place, points: r.points, final: s.complete });
  } else {
    const s = computeSpar(ring, cls);
    for (const r of s.results) out.set(r.entrant.id, { place: r.place, points: r.points, final: s.complete });
  }
  return out;
}

/** One-word state of an event in a ring, for the lists. */
export function ringStatus(ring: Ring, cls: TournamentClass): { text: string; tone?: 'good' | 'warn' } {
  if (activeEntrants(ring).length === 0) return { text: 'Empty' };
  if (eventInfo(ring.event).family === 'forms') {
    return computeForms(ring, cls).complete ? { text: 'Final', tone: 'good' } : { text: 'In progress', tone: 'warn' };
  }
  return computeSpar(ring, cls).complete ? { text: 'Final', tone: 'good' } : { text: ring.bracket ? 'In progress' : 'Set up', tone: 'warn' };
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
