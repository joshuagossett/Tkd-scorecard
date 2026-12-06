import { describe, expect, it } from 'vitest';
import { buildBracket, recordResult, seededRng, startRunoff, submitVotes, chooseStepBack } from '../../engine';
import { computeForms, computeSpar, ordinal, ringOutcomes } from '../derive';
import type { Ring } from '../model';
import { newRing } from '../store';

function ringWith(event: Ring['event'], names: string[]): Ring {
  const r = newRing(event, 'Test ring');
  r.entrants = names.map((n) => ({ id: n, name: n, school: 'S' }));
  return r;
}

describe('forms ring: single competitor', () => {
  it('gets 9-9-9 = 27 and first place points', () => {
    const r = ringWith('trad-forms', ['a']);
    const s = computeForms(r, 'A+');
    expect(s.mode).toBe('single');
    expect(s.rows[0]).toMatchObject({ total: 27, place: 1, points: 12 });
  });
  it('takes the weapon deduction and an incomplete form into account', () => {
    const r = ringWith('trad-weapons', ['a']);
    r.performances.a = { scores: {}, deductions: 1, incomplete: true };
    const s = computeForms(r, 'B');
    expect(s.rows[0].scores).toEqual({ A: 8, C: 0, B: 8 });
    expect(s.rows[0].total).toBe(16);
  });
  it('scratched competitors do not count toward the ring', () => {
    const r = ringWith('trad-forms', ['a', 'b']);
    r.entrants[1].scratched = true;
    expect(computeForms(r, 'A').mode).toBe('single');
  });
});

describe('forms ring: scored (4 or more)', () => {
  const scored = (event: Ring['event'], totals: Record<string, [number, number, number]>) => {
    const r = ringWith(event, Object.keys(totals));
    for (const [id, [a, c, b]] of Object.entries(totals)) r.performances[id] = { scores: { A: a, C: c, B: b } };
    return r;
  };

  it('ranks, awards class points and finishes when there are no ties', () => {
    const r = scored('trad-forms', { a: [9, 9, 9], b: [8, 8, 8], c: [7, 7, 7], d: [6, 6, 6] });
    const s = computeForms(r, 'A+');
    expect(s.complete).toBe(true);
    expect(s.rows.map((x) => [x.entrant.id, x.place, x.points])).toEqual([
      ['a', 1, 12],
      ['b', 2, 8],
      ['c', 3, 4],
      ['d', 4, 0],
    ]);
  });

  it('is not complete until everyone is scored, and shows no points yet', () => {
    const r = scored('trad-forms', { a: [9, 9, 9], b: [8, 8, 8], c: [7, 7, 7], d: [6, 6, 6] });
    delete r.performances.d;
    const s = computeForms(r, 'A+');
    expect(s.allScored).toBe(false);
    expect(s.complete).toBe(false);
    expect(s.rows.every((x) => x.points === 0)).toBe(true);
  });

  it('applies weapon deductions before ranking', () => {
    const r = scored('trad-weapons', { a: [9, 9, 9], b: [8, 8, 8], c: [7, 7, 7], d: [6, 6, 6] });
    r.performances.a.deductions = 2; // 27 -> 21, behind b (24) and c (21 tie)
    const s = computeForms(r, 'A');
    expect(s.rows[0].entrant.id).toBe('b');
    expect(s.groups).toHaveLength(1); // a and c tied for 2nd at 21
    expect(s.groups[0].ids.sort()).toEqual(['a', 'c']);
    expect(s.complete).toBe(false);
  });

  it('finishes a tie through a recorded run-off', () => {
    const r = scored('creative-forms', { a: [9, 9, 9], b: [9, 9, 9], c: [7, 7, 7], d: [6, 6, 6] });
    const s0 = computeForms(r, 'A+');
    expect(s0.complete).toBe(false);
    const g = s0.groups[0];
    expect(g).toMatchObject({ firstPlace: 1, spots: 2 });

    let st = startRunoff(g.ids, g.firstPlace, g.spots);
    st = submitVotes(st, { A: 'b', C: 'b', B: 'a' });
    r.runoffs[g.key] = { state: st };

    const s1 = computeForms(r, 'A+');
    expect(s1.complete).toBe(true);
    expect(s1.rows.map((x) => [x.entrant.id, x.place, x.points])).toEqual([
      ['b', 1, 12],
      ['a', 2, 8],
      ['c', 3, 4],
      ['d', 4, 0],
    ]);
  });

  it('accepts a hand-entered run-off order', () => {
    const r = scored('xtreme-forms', { a: [9, 9, 9], b: [9, 9, 9], c: [7, 7, 7], d: [6, 6, 6] });
    const g = computeForms(r, 'B').groups[0];
    r.runoffs[g.key] = { manualOrder: ['a', 'b'] };
    const s = computeForms(r, 'B');
    expect(s.complete).toBe(true);
    expect(s.rows[0].entrant.id).toBe('a');
  });

  it('honors the points override and recreational divisions', () => {
    const r = scored('trad-forms', { a: [9, 9, 9], b: [8, 8, 8], c: [7, 7, 7], d: [6, 6, 6] });
    r.pointsOverride = [3, 2, 1];
    expect(computeForms(r, 'A+').rows.map((x) => x.points)).toEqual([3, 2, 1, 0]);
    r.pointsOverride = null;
    r.earnsPoints = false;
    expect(computeForms(r, 'A+').rows.map((x) => x.points)).toEqual([0, 0, 0, 0]);
  });
});

describe('forms ring: pointing (2 or 3 competitors)', () => {
  it('records 9 / 8 / 7 for every judge once the run-off is finished', () => {
    const r = ringWith('trad-forms', ['a', 'b', 'c']);
    const s0 = computeForms(r, 'B');
    expect(s0.mode).toBe('pointing');
    expect(s0.complete).toBe(false);
    const g = s0.groups[0];
    expect(g).toMatchObject({ firstPlace: 1, spots: 3 });

    let st = startRunoff(g.ids, 1, 3);
    st = submitVotes(st, { A: 'a', C: 'a', B: 'b' }); // a wins 1st
    st = submitVotes(st, { A: 'c', C: 'b', B: 'b' }); // b wins 2nd; c is last
    r.runoffs[g.key] = { state: st };

    const s1 = computeForms(r, 'B');
    expect(s1.complete).toBe(true);
    expect(s1.rows.map((x) => [x.entrant.id, x.place, x.total, x.points])).toEqual([
      ['a', 1, 27, 5],
      ['b', 2, 24, 3],
      ['c', 3, 21, 1],
    ]);
  });

  it('two competitors: first place and second place from one vote', () => {
    const r = ringWith('trad-forms', ['a', 'b']);
    const g = computeForms(r, 'A').groups[0];
    r.runoffs[g.key] = { state: submitVotes(startRunoff(g.ids, 1, 2), { A: 'b', C: 'a', B: 'b' }) };
    const s = computeForms(r, 'A');
    expect(s.rows.map((x) => [x.entrant.id, x.place])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('an incomplete form is placed behind complete forms and keeps a center 0', () => {
    const r = ringWith('trad-weapons', ['a', 'b', 'c']);
    r.performances.c = { scores: {}, incomplete: true };
    const s0 = computeForms(r, 'A');
    // a and b are the complete forms and are voted on; c is automatically last
    expect(s0.groups).toHaveLength(1);
    expect(s0.groups[0].ids.sort()).toEqual(['a', 'b']);
    r.runoffs[s0.groups[0].key] = { state: submitVotes(startRunoff(s0.groups[0].ids, 1, 2), { A: 'a', C: 'a', B: 'b' }) };
    const s1 = computeForms(r, 'A');
    expect(s1.complete).toBe(true);
    const c = s1.rows.find((x) => x.entrant.id === 'c')!;
    expect(c.place).toBe(3);
    expect(c.scores).toEqual({ A: 7, C: 0, B: 7 });
  });

  it('a 3-way split uses the step-back procedure', () => {
    const r = ringWith('trad-forms', ['C1', 'C2', 'C3']);
    const g = computeForms(r, 'A').groups[0];
    let st = startRunoff(['C1', 'C2', 'C3'], 1, 3);
    st = submitVotes(st, { A: 'C1', C: 'C2', B: 'C3' });
    st = chooseStepBack(st, 'C3');
    st = submitVotes(st, { A: 'C1', C: 'C2', B: 'C2' });
    st = submitVotes(st, { A: 'C3', C: 'C2', B: 'C3' });
    st = submitVotes(st, { A: 'C1', C: 'C2', B: 'C2' });
    r.runoffs[g.key] = { state: st };
    const s = computeForms(r, 'A');
    expect(s.rows.map((x) => [x.entrant.id, x.place])).toEqual([
      ['C3', 1],
      ['C2', 2],
      ['C1', 3],
    ]);
  });
});

describe('sparring ring results', () => {
  it('turns a finished bracket into places and class points', () => {
    const r = ringWith('point-sparring', ['a', 'b', 'c', 'd']);
    let b = buildBracket(r.entrants.map((e) => ({ id: e.id })), { rng: seededRng(4) });
    for (const m of b.rounds[0]) b = recordResult(b, m.id, m.red as string);
    const third = b.thirdPlace!;
    b = recordResult(b, 'third', third.red as string);
    const final = b.rounds[1][0];
    b = recordResult(b, final.id, final.red as string);
    r.bracket = b;
    const s = computeSpar(r, 'A+');
    expect(s.complete).toBe(true);
    expect(s.results.slice(0, 3).map((x) => [x.place, x.points])).toEqual([
      [1, 12],
      [2, 8],
      [3, 4],
    ]);
    expect(ringOutcomes(r, 'A+').size).toBe(4);
  });
});

describe('ordinal', () => {
  it('formats places', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st']);
  });
});
