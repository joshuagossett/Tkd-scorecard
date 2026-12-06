import { describe, expect, it } from 'vitest';
import {
  bracketPlacements,
  buildBracket,
  byePairOrder,
  byesNeeded,
  clearResult,
  recordResult,
  seededRng,
  swapFirstRoundSlots,
  type BracketEntrant,
} from '../bracket';

const people = (n: number): BracketEntrant[] => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}` }));

describe('bye calculator (matches the printed table)', () => {
  it('matches the bye-calculator table for 2-16 competitors', () => {
    const expected: Record<number, number> = {
      2: 0, 3: 1, 4: 0, 5: 3, 6: 2, 7: 1, 8: 0, 9: 7, 10: 6, 11: 5, 12: 4, 13: 3, 14: 2, 15: 1, 16: 0,
    };
    for (const [n, byes] of Object.entries(expected)) expect(byesNeeded(Number(n))).toBe(byes);
  });
});

describe('bye placement', () => {
  it('puts the first bye on top, the second on the bottom, the third in the middle', () => {
    expect(byePairOrder(4).slice(0, 3)).toEqual([0, 3, 2]);
    const order8 = byePairOrder(8);
    expect(order8[0]).toBe(0);
    expect(order8[1]).toBe(7);
    expect(order8.slice(0, 3)).toContain(4);
    expect(new Set(order8).size).toBe(8);
  });

  it('gives byes by champion standing: world (newest first), district, state, then random', () => {
    const entrants: BracketEntrant[] = [
      { id: 'state', byeTier: 'state' },
      { id: 'world2021', byeTier: 'world', titleYear: 2021 },
      { id: 'district', byeTier: 'district' },
      { id: 'world2023', byeTier: 'world', titleYear: 2023 },
      { id: 'plain1' },
      { id: 'plain2' },
    ];
    // 6 competitors need 2 byes: the two most recent world champions
    const b = buildBracket(entrants, { rng: seededRng(1) });
    const first = b.rounds[0];
    const byeWinners = first.filter((m) => m.bye).map((m) => m.winner);
    expect(byeWinners).toHaveLength(2);
    expect(first[0].bye && first[0].winner).toBe('world2023'); // 1st bye at the top
    expect(first[first.length - 1].winner).toBe('world2021'); // 2nd bye at the bottom
  });

  it('example from the rules: 12 competitors, 4 byes, three champions then one random', () => {
    const entrants: BracketEntrant[] = [
      { id: 'bob', byeTier: 'world', titleYear: 2025 },
      { id: 'david', byeTier: 'district' },
      { id: 'james', byeTier: 'state' },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `x${i}` })),
    ];
    const b = buildBracket(entrants, { rng: seededRng(7) });
    const byes = b.rounds[0].filter((m) => m.bye).map((m) => m.winner as string);
    expect(byes).toHaveLength(4);
    expect(byes).toEqual(expect.arrayContaining(['bob', 'david', 'james']));
    expect(b.rounds[0][0].winner).toBe('bob');
  });

  it('keeps schoolmates apart in round one when possible', () => {
    const entrants: BracketEntrant[] = [
      ...Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, school: 'Alpha' })),
      ...Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, school: 'Beta' })),
    ];
    for (let seed = 1; seed <= 10; seed++) {
      const b = buildBracket(entrants, { rng: seededRng(seed) });
      for (const m of b.rounds[0]) {
        const sa = entrants.find((e) => e.id === m.red)!.school;
        const sb = entrants.find((e) => e.id === m.white)!.school;
        expect(sa).not.toBe(sb);
      }
    }
  });
});

describe('running a bracket', () => {
  it('always puts exactly four competitors into the semifinals for 4 or more', () => {
    for (let n = 4; n <= 20; n++) {
      const b = buildBracket(people(n), { rng: seededRng(n) });
      // play round 0 (and any further rounds) until the semifinal round is fully populated
      let cur = b;
      const semiRound = cur.rounds.length - 2;
      for (let r = 0; r < semiRound; r++) {
        for (const m of cur.rounds[r]) {
          if (!m.bye && m.red && m.white && !m.winner) cur = recordResult(cur, m.id, m.red);
        }
      }
      const semis = cur.rounds[semiRound];
      const names = semis.flatMap((m) => [m.red, m.white]).filter(Boolean);
      expect(names).toHaveLength(4);
    }
  });

  it('plays out 8 competitors to 1st, 2nd and 3rd with a 3rd place match', () => {
    let b = buildBracket(people(8), { rng: seededRng(3) });
    // round 0: red always wins
    for (const m of b.rounds[0]) b = recordResult(b, m.id, m.red as string);
    // semifinals
    for (const m of b.rounds[1]) b = recordResult(b, m.id, m.red as string);
    expect(b.thirdPlace).not.toBeNull();
    const third = b.thirdPlace!;
    b = recordResult(b, 'third', third.red as string);
    const final = b.rounds[2][0];
    b = recordResult(b, final.id, final.white as string);
    const places = bracketPlacements(b);
    expect(places.map((p) => p.place).sort()).toEqual([1, 2, 3]);
    const f = b.rounds[2][0];
    expect(places.find((p) => p.place === 1)!.id).toBe(f.white);
    expect(places.find((p) => p.place === 2)!.id).toBe(f.red);
    expect(places.find((p) => p.place === 3)!.id).toBe(b.thirdPlace!.red);
  });

  it('3 competitors: one bye, the semifinal loser takes 3rd without a match', () => {
    let b = buildBracket(people(3), { rng: seededRng(5) });
    expect(b.thirdPlace).toBeNull();
    const real = b.rounds[0].find((m) => !m.bye)!;
    b = recordResult(b, real.id, real.red as string);
    const final = b.rounds[1][0];
    b = recordResult(b, final.id, final.red as string);
    const places = bracketPlacements(b);
    expect(places).toHaveLength(3);
    expect(places.find((p) => p.place === 3)!.id).toBe(real.white);
  });

  it('2 competitors: a final only', () => {
    let b = buildBracket(people(2), { rng: seededRng(1) });
    expect(b.rounds).toHaveLength(1);
    b = recordResult(b, 'r0m0', 'p1');
    expect(bracketPlacements(b)).toEqual([
      { id: 'p1', place: 1 },
      { id: 'p2', place: 2 },
    ]);
  });

  it('1 competitor gets first place automatically', () => {
    const b = buildBracket(people(1));
    expect(bracketPlacements(b)).toEqual([{ id: 'p1', place: 1 }]);
  });

  it('rejects a winner who is not in the match', () => {
    const b = buildBracket(people(4), { rng: seededRng(2) });
    expect(() => recordResult(b, 'r0m0', 'nobody')).toThrow();
  });

  it('clearing a result removes everything that depended on it', () => {
    let b = buildBracket(people(4), { rng: seededRng(2) });
    for (const m of b.rounds[0]) b = recordResult(b, m.id, m.red as string);
    expect(b.rounds[1][0].red).not.toBeNull();
    b = clearResult(b, 'r0m0');
    expect(b.rounds[0][0].winner).toBeNull();
    expect(b.rounds[1][0].red).toBeNull();
    expect(b.thirdPlace?.red ?? null).toBeNull();
    // the other semifinal feeder is still decided
    expect(b.rounds[0][1].winner).not.toBeNull();
    expect(b.rounds[1][0].white).toBe(b.rounds[0][1].winner);
  });

  it('allows swapping competitors before any result is recorded', () => {
    let b = buildBracket(people(4), { rng: seededRng(2) });
    const before = [b.rounds[0][0].red, b.rounds[0][1].red];
    b = swapFirstRoundSlots(b, 0, 2);
    expect([b.rounds[0][0].red, b.rounds[0][1].red]).toEqual([before[1], before[0]]);
    b = recordResult(b, 'r0m0', b.rounds[0][0].red as string);
    expect(() => swapFirstRoundSlots(b, 0, 2)).toThrow();
  });
});
