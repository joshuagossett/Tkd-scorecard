import { describe, expect, it } from 'vitest';
import {
  allowedVotes,
  chooseStepBack,
  defaultStepBack,
  isDone,
  lockedJudges,
  runoffPlaces,
  startRunoff,
  submitVotes,
} from '../runoff';

const v = (A: string, C: string, B: string) => ({ A, C, B });

describe('run-off: majority', () => {
  it('two matching votes win the place; a two-way tie for 1st gives 1st and 2nd', () => {
    let s = startRunoff(['x', 'y'], 1, 2);
    s = submitVotes(s, v('x', 'y', 'x'));
    expect(isDone(s)).toBe(true);
    expect(runoffPlaces(s)).toEqual([
      { id: 'x', place: 1 },
      { id: 'y', place: 2 },
    ]);
  });

  it('a two-way tie for 3rd only decides one place', () => {
    let s = startRunoff(['p', 'q'], 3, 1);
    s = submitVotes(s, v('q', 'q', 'p'));
    expect(runoffPlaces(s)).toEqual([{ id: 'q', place: 3 }]);
  });

  it('unanimous vote also works', () => {
    let s = startRunoff(['x', 'y', 'z'], 1, 1);
    s = submitVotes(s, v('z', 'z', 'z'));
    expect(runoffPlaces(s)).toEqual([{ id: 'z', place: 1 }]);
  });
});

describe('run-off: 3-way tie, the rules diagram', () => {
  // Round 1: JA->C1, JC->C2, JB->C3. Round 2: C3 steps back, JB breaks C1/C2 for C2.
  // Round 3: C1 steps back, C3 steps forward, JA breaks C2/C3 for C3. C3 wins 1st.
  // Round 4: JA->C1, JC->C2 locked, JB stays consistent with C2. C2 2nd, C1 3rd.
  it('reproduces the published example exactly', () => {
    let s = startRunoff(['C1', 'C2', 'C3'], 1, 3);

    s = submitVotes(s, v('C1', 'C2', 'C3'));
    expect(s.phase.kind).toBe('pick-step-back');
    expect(defaultStepBack(s)).toBe('C3');

    s = chooseStepBack(s, 'C3');
    expect(s.phase).toMatchObject({ kind: 'vote', step: 'duel1', participants: ['C1', 'C2'], stepped: 'C3' });
    expect(lockedJudges(s).sort()).toEqual(['A', 'C']);
    const duel1 = allowedVotes(s);
    expect(duel1.A).toEqual(['C1']);
    expect(duel1.C).toEqual(['C2']);
    expect(duel1.B.sort()).toEqual(['C1', 'C2']);

    s = submitVotes(s, v('C1', 'C2', 'C2'));
    expect(s.phase).toMatchObject({ kind: 'vote', step: 'duel2', participants: ['C2', 'C3'] });
    // Judges C and B are locked to C2 and C3, Judge A is free
    const duel2 = allowedVotes(s);
    expect(duel2.C).toEqual(['C2']);
    expect(duel2.B).toEqual(['C3']);
    expect(duel2.A.sort()).toEqual(['C2', 'C3']);

    s = submitVotes(s, v('C3', 'C2', 'C3'));
    expect(runoffPlaces(s)).toEqual([{ id: 'C3', place: 1 }]);

    // Round 4 for 2nd place: C1 vs C2
    expect(s.phase).toMatchObject({ kind: 'vote', step: 'initial', participants: ['C1', 'C2'] });
    const r4 = allowedVotes(s);
    expect(r4.A).toEqual(['C1']);
    expect(r4.C).toEqual(['C2']);
    // Judge B chose C2 over C1 in round 2 and must stay consistent
    expect(r4.B).toEqual(['C2']);

    s = submitVotes(s, v('C1', 'C2', 'C2'));
    expect(isDone(s)).toBe(true);
    expect(runoffPlaces(s)).toEqual([
      { id: 'C3', place: 1 },
      { id: 'C2', place: 2 },
      { id: 'C1', place: 3 },
    ]);
  });

  it('rejects a vote that breaks the consistency rule', () => {
    let s = startRunoff(['C1', 'C2', 'C3'], 1, 3);
    s = submitVotes(s, v('C1', 'C2', 'C3'));
    s = chooseStepBack(s, 'C3');
    expect(() => submitVotes(s, v('C2', 'C2', 'C1'))).toThrow(); // A and C are locked
  });

  it('only a competitor who got a vote can step back', () => {
    let s = startRunoff(['C1', 'C2', 'C3', 'C4'], 1, 3);
    s = submitVotes(s, v('C1', 'C2', 'C3'));
    expect(() => chooseStepBack(s, 'C4')).toThrow();
  });
});

describe('run-off: 4-way tie, the rules diagram', () => {
  it('reproduces the published example through the 3-way process for 2nd place', () => {
    let s = startRunoff(['C1', 'C2', 'C3', 'C4'], 1, 3);

    // Round 1: C4 gets no votes and is out of consideration for 1st
    s = submitVotes(s, v('C1', 'C2', 'C3'));
    expect(s.phase).toMatchObject({ kind: 'pick-step-back', candidates: ['C1', 'C2', 'C3'] });
    s = chooseStepBack(s, 'C3');
    s = submitVotes(s, v('C1', 'C2', 'C2')); // C2 beats C1
    s = submitVotes(s, v('C3', 'C2', 'C3')); // C3 beats C2 for first
    expect(runoffPlaces(s)).toEqual([{ id: 'C3', place: 1 }]);

    // Round 4: C4 comes back for 2nd with C1 and C2. A and C are locked, B is free.
    expect(s.phase).toMatchObject({ kind: 'vote', step: 'initial' });
    expect((s.phase as { participants: string[] }).participants.sort()).toEqual(['C1', 'C2', 'C4']);
    const r4 = allowedVotes(s);
    expect(r4.A).toEqual(['C1']);
    expect(r4.C).toEqual(['C2']);
    // B chose C2 over C1 earlier, so C1 is no longer open to B, but C4 is
    expect(r4.B.sort()).toEqual(['C2', 'C4']);

    // Judge B points at C4: a three-way split for 2nd
    s = submitVotes(s, v('C1', 'C2', 'C4'));
    expect(s.phase.kind).toBe('pick-step-back');
    s = chooseStepBack(s, 'C4');
    s = submitVotes(s, v('C1', 'C2', 'C2')); // C2 beats C1, judge B (free) chooses C2
    expect(s.phase).toMatchObject({ step: 'duel2', participants: ['C2', 'C4'] });
    // C is locked to C2 and B to C4. A's pick (C1) lost, so A is free and breaks the tie.
    const duel2 = allowedVotes(s);
    expect(duel2.C).toEqual(['C2']);
    expect(duel2.B).toEqual(['C4']);
    expect(() => submitVotes(s, v('C1', 'C2', 'C4'))).toThrow(); // C1 is not in this face-off
    s = submitVotes(s, v('C4', 'C2', 'C4'));
    expect(runoffPlaces(s)).toEqual([
      { id: 'C3', place: 1 },
      { id: 'C4', place: 2 },
    ]);

    // 3rd place: C1 and C2 are left. A and C are locked to their picks, B keeps C2 over C1.
    const r5 = allowedVotes(s);
    expect(r5.A).toEqual(['C1']);
    expect(r5.C).toEqual(['C2']);
    expect(r5.B).toEqual(['C2']);
    s = submitVotes(s, v('C1', 'C2', 'C2'));
    expect(isDone(s)).toBe(true);
    expect(runoffPlaces(s)).toEqual([
      { id: 'C3', place: 1 },
      { id: 'C4', place: 2 },
      { id: 'C2', place: 3 },
    ]);
  });
});
