import { AWARD_PLACES, JUDGES, type JudgeId } from './types';

export const MIN_SCORE = 1;
export const MAX_SCORE = 9;

/** One competitor's form as called by the judges. */
export interface FormsPerformance {
  /** Scores as the judges called them, before any weapon deductions. */
  scores: Partial<Record<JudgeId, number>>;
  /** Dropped weapons plus incorrect pickups. Each takes 1 point from every judge's score. */
  deductions?: number;
}

/** A score from the center judge of 0 means an incomplete form (or a Creative/Xtreme penalty). */
export function isCenterZero(perf: FormsPerformance): boolean {
  return perf.scores.C === 0;
}

/** Returns an error message, or null when the score is allowed. */
export function validateScore(judge: JudgeId, value: number): string | null {
  if (!Number.isInteger(value)) return 'Scores are whole numbers.';
  if (value === 0) {
    return judge === 'C' ? null : 'Only the center judge can give a 0 (incomplete form).';
  }
  if (value < MIN_SCORE || value > MAX_SCORE) return 'Scores run from 1 to 9.';
  return null;
}

/** Scores after weapon deductions. A 0 stays 0, and any other score never drops below 1. */
export function effectiveScores(perf: FormsPerformance): Partial<Record<JudgeId, number>> {
  const d = Math.max(0, perf.deductions ?? 0);
  const out: Partial<Record<JudgeId, number>> = {};
  for (const j of JUDGES) {
    const s = perf.scores[j];
    if (s === undefined) continue;
    out[j] = s === 0 ? 0 : Math.max(MIN_SCORE, s - d);
  }
  return out;
}

/** Total of all three judges after deductions, or undefined until all three have scored. */
export function totalScore(perf: FormsPerformance): number | undefined {
  const eff = effectiveScores(perf);
  if (JUDGES.some((j) => eff[j] === undefined)) return undefined;
  return JUDGES.reduce((sum, j) => sum + (eff[j] as number), 0);
}

export type RingMode = 'empty' | 'single' | 'pointing' | 'scored';

/** 1 competitor gets 9-9-9, 2 or 3 competitors are pointed instead of scored, 4 or more are scored 1-9. */
export function ringMode(competitors: number): RingMode {
  if (competitors <= 0) return 'empty';
  if (competitors === 1) return 'single';
  if (competitors <= 3) return 'pointing';
  return 'scored';
}

/** A single competitor in a ring is the best in the ring that day: 9, 9, 9 unless a deduction applies. */
export function singleCompetitorScores(incomplete: boolean): Partial<Record<JudgeId, number>> {
  return { A: 9, C: incomplete ? 0 : 9, B: 9 };
}

/** In a ring of 2 or 3, placement is recorded as 9 for 1st, 8 for 2nd and 7 for 3rd from every judge. */
export function pointingScores(place: number, incomplete = false): Partial<Record<JudgeId, number>> {
  const s = Math.max(7, 10 - place);
  return { A: s, C: incomplete ? 0 : s, B: s };
}

// ---------------------------------------------------------------------------
// Ranking in rings of 4 or more

export interface RankInput {
  id: string;
  /** Undefined until all three judges have scored. */
  total: number | undefined;
}

export interface TieGroup {
  /** Stable key for the group, used to store its run-off result. */
  key: string;
  ids: string[];
  total: number;
  /** First place the group is competing for (1-based). */
  firstPlace: number;
  /** How many of places 1-3 the group's run-off must decide. */
  spots: number;
}

export function tieKey(ids: string[]): string {
  return [...ids].sort().join('|');
}

function sortedByTotal(items: RankInput[]): RankInput[] {
  return items
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.total !== undefined)
    .sort((a, b) => (b.x.total as number) - (a.x.total as number) || a.i - b.i)
    .map(({ x }) => x);
}

/** Groups of competitors tied on total for a medal place. Lowest place first, as the rules require. */
export function findTieGroups(items: RankInput[]): TieGroup[] {
  const sorted = sortedByTotal(items);
  const groups: TieGroup[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1].total === sorted[i].total) j++;
    const size = j - i + 1;
    const firstPlace = i + 1;
    if (size > 1 && firstPlace <= AWARD_PLACES) {
      const ids = sorted.slice(i, j + 1).map((x) => x.id);
      groups.push({
        key: tieKey(ids),
        ids,
        total: sorted[i].total as number,
        firstPlace,
        spots: Math.min(size, AWARD_PLACES - firstPlace + 1),
      });
    }
    i = j + 1;
  }
  return groups.sort((a, b) => b.firstPlace - a.firstPlace);
}

export interface RankRow {
  id: string;
  total: number | undefined;
  /** Final place, or null while a run-off or a score is still outstanding. */
  place: number | null;
  /** Place to display. Tied competitors share the better place until the run-off is done. */
  displayPlace: number | null;
  tied: boolean;
  /** The run-off that must be completed before this competitor's place is final. */
  pendingRunoff: boolean;
}

/**
 * Ranks a ring of 4 or more. `runoffOrders` holds, per tie group key, the competitors in the order
 * the run-off placed them (best first). A partially finished run-off still counts for the places it decided.
 */
export function rankScored(items: RankInput[], runoffOrders: Record<string, string[]> = {}): RankRow[] {
  const sorted = sortedByTotal(items);
  const rows: RankRow[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1].total === sorted[i].total) j++;
    const size = j - i + 1;
    const firstPlace = i + 1;
    const group = sorted.slice(i, j + 1);

    if (size === 1) {
      rows.push({ id: group[0].id, total: group[0].total, place: firstPlace, displayPlace: firstPlace, tied: false, pendingRunoff: false });
    } else if (firstPlace > AWARD_PLACES) {
      for (const g of group) rows.push({ id: g.id, total: g.total, place: firstPlace, displayPlace: firstPlace, tied: true, pendingRunoff: false });
    } else {
      const spots = Math.min(size, AWARD_PLACES - firstPlace + 1);
      const order = (runoffOrders[tieKey(group.map((g) => g.id))] ?? []).filter((id) => group.some((g) => g.id === id));
      const placed = order.slice(0, spots);
      // emit run-off winners in the order they were placed so the list stays sorted by place
      placed.forEach((id, idx) => {
        rows.push({ id, total: group[0].total, place: firstPlace + idx, displayPlace: firstPlace + idx, tied: false, pendingRunoff: false });
      });
      const rest = group.filter((g) => !placed.includes(g.id));
      const decided = placed.length >= spots;
      for (const g of rest) {
        rows.push({
          id: g.id,
          total: g.total,
          // once every medal place is decided, the others share the next place
          place: decided ? firstPlace + spots : null,
          displayPlace: decided ? firstPlace + spots : firstPlace + placed.length,
          tied: true,
          pendingRunoff: !decided,
        });
      }
    }
    i = j + 1;
  }
  // competitors still waiting for a score go last
  for (const it of items) {
    if (it.total === undefined) {
      rows.push({ id: it.id, total: undefined, place: null, displayPlace: null, tied: false, pendingRunoff: false });
    }
  }
  return rows;
}
