import { describe, expect, it } from 'vitest';
import {
  effectiveScores,
  findTieGroups,
  pointingScores,
  rankScored,
  ringMode,
  singleCompetitorScores,
  totalScore,
  validateScore,
} from '../forms';

describe('score validation', () => {
  it('accepts 1-9 from every judge', () => {
    for (const j of ['A', 'B', 'C'] as const) {
      expect(validateScore(j, 1)).toBeNull();
      expect(validateScore(j, 9)).toBeNull();
    }
  });
  it('allows 0 only from the center judge', () => {
    expect(validateScore('C', 0)).toBeNull();
    expect(validateScore('A', 0)).not.toBeNull();
    expect(validateScore('B', 0)).not.toBeNull();
  });
  it('rejects out-of-range and non-integers', () => {
    expect(validateScore('A', 10)).not.toBeNull();
    expect(validateScore('A', -1)).not.toBeNull();
    expect(validateScore('A', 7.5)).not.toBeNull();
  });
});

describe('totals and deductions', () => {
  it('adds the three judges once all have scored', () => {
    expect(totalScore({ scores: { A: 8, C: 7, B: 9 } })).toBe(24);
  });
  it('is undefined until all three judges have scored', () => {
    expect(totalScore({ scores: { A: 8, C: 7 } })).toBeUndefined();
  });
  it('takes 1 point from every judge per dropped weapon or bad pickup', () => {
    expect(totalScore({ scores: { A: 8, C: 7, B: 9 }, deductions: 1 })).toBe(21);
    expect(totalScore({ scores: { A: 8, C: 7, B: 9 }, deductions: 2 })).toBe(18);
  });
  it('never takes a judge below 1', () => {
    expect(effectiveScores({ scores: { A: 1, C: 2, B: 1 }, deductions: 3 })).toEqual({ A: 1, C: 1, B: 1 });
  });
  it('leaves a center 0 at 0 and keeps the corner scores (9-0-9 style)', () => {
    expect(totalScore({ scores: { A: 9, C: 0, B: 9 } })).toBe(18);
    expect(totalScore({ scores: { A: 9, C: 0, B: 9 }, deductions: 1 })).toBe(16);
  });
});

describe('ring size modes', () => {
  it('maps the ring size to the scoring method', () => {
    expect(ringMode(0)).toBe('empty');
    expect(ringMode(1)).toBe('single');
    expect(ringMode(2)).toBe('pointing');
    expect(ringMode(3)).toBe('pointing');
    expect(ringMode(4)).toBe('scored');
    expect(ringMode(12)).toBe('scored');
  });
  it('gives a single competitor 9-9-9, or 9-0-9 for an incomplete form', () => {
    expect(singleCompetitorScores(false)).toEqual({ A: 9, C: 9, B: 9 });
    expect(singleCompetitorScores(true)).toEqual({ A: 9, C: 0, B: 9 });
  });
  it('records pointing places as 9, 8, 7 for every judge', () => {
    expect(pointingScores(1)).toEqual({ A: 9, C: 9, B: 9 });
    expect(pointingScores(2)).toEqual({ A: 8, C: 8, B: 8 });
    expect(pointingScores(3)).toEqual({ A: 7, C: 7, B: 7 });
  });
});

describe('ranking a ring of 4 or more', () => {
  it('ranks by total with no ties', () => {
    const rows = rankScored([
      { id: 'a', total: 20 },
      { id: 'b', total: 25 },
      { id: 'c', total: 22 },
      { id: 'd', total: 18 },
    ]);
    expect(rows.map((r) => [r.id, r.place])).toEqual([
      ['b', 1],
      ['c', 2],
      ['a', 3],
      ['d', 4],
    ]);
  });

  it('keeps competitors who have not been scored at the bottom with no place', () => {
    const rows = rankScored([
      { id: 'a', total: 20 },
      { id: 'b', total: undefined },
    ]);
    expect(rows[0].id).toBe('a');
    expect(rows[1]).toMatchObject({ id: 'b', place: null });
  });

  it('finds ties only for medal places and lists the lowest place first', () => {
    const groups = findTieGroups([
      { id: 'a', total: 25 },
      { id: 'b', total: 25 },
      { id: 'c', total: 22 },
      { id: 'd', total: 20 },
      { id: 'e', total: 20 },
      { id: 'f', total: 15 },
      { id: 'g', total: 15 },
    ]);
    // tie for 1st (a,b), tie for 4th (d,e) is not a medal place, tie for 6th ignored
    expect(groups.map((g) => [g.ids, g.firstPlace, g.spots])).toEqual([[['a', 'b'], 1, 2]]);
  });

  it('puts the third-place run-off before the first-place run-off', () => {
    const groups = findTieGroups([
      { id: 'a', total: 27 },
      { id: 'b', total: 27 },
      { id: 'c', total: 24 },
      { id: 'd', total: 20 },
      { id: 'e', total: 20 },
    ]);
    // a,b tied for 1st (places 1-2), c is 3rd, d,e tied for 4th (not a medal place)
    expect(groups).toHaveLength(1);
    const g2 = findTieGroups([
      { id: 'a', total: 27 },
      { id: 'b', total: 27 },
      { id: 'c', total: 24 },
      { id: 'd', total: 24 },
      { id: 'e', total: 20 },
    ]);
    expect(g2.map((g) => g.firstPlace)).toEqual([3, 1]);
  });

  it('a 4-way tie for 1st decides places 1-3 and the 4th shares place 4', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, total: 24 }));
    const [group] = findTieGroups(items);
    expect(group.spots).toBe(3);
    const done = rankScored(items, { [group.key]: ['c', 'a', 'd'] });
    expect(done.map((r) => [r.id, r.place])).toEqual([
      ['c', 1],
      ['a', 2],
      ['d', 3],
      ['b', 4],
    ]);
  });

  it('shows a tie as pending until the run-off finishes, and credits partial run-offs', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, total: 24 }));
    const [group] = findTieGroups(items);
    const none = rankScored(items);
    expect(none.every((r) => r.pendingRunoff && r.place === null)).toBe(true);
    const partial = rankScored(items, { [group.key]: ['c'] });
    expect(partial.find((r) => r.id === 'c')).toMatchObject({ place: 1, pendingRunoff: false });
    expect(partial.find((r) => r.id === 'a')).toMatchObject({ place: null, pendingRunoff: true });
  });

  it('does not require a run-off for ties below 3rd place', () => {
    const rows = rankScored([
      { id: 'a', total: 27 },
      { id: 'b', total: 25 },
      { id: 'c', total: 23 },
      { id: 'd', total: 20 },
      { id: 'e', total: 20 },
    ]);
    expect(rows.filter((r) => r.pendingRunoff)).toHaveLength(0);
    expect(rows.find((r) => r.id === 'd')).toMatchObject({ place: 4, tied: true });
  });
});
