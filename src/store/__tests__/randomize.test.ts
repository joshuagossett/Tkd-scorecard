import { describe, expect, it } from 'vitest';
import type { EventKind } from '../../engine';
import { seededRandom } from '../../importer/plan';
import { FIRST_UP, ORDER_GROUP, randomizeOrders, type OrderEvent } from '../randomize';

const TRAD: EventKind[] = ['trad-forms', 'trad-weapons'];
const CREATIVE: EventKind[] = ['creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'];
const people = (n: number) => Array.from({ length: n }, (_, i) => `person${i + 1}`);

/** Every listed person in every listed event, in their listed order. Ids are "<event>:<person>". */
function everyone(kinds: EventKind[], names: string[], locked: EventKind[] = []): OrderEvent[] {
  return kinds.map((kind) => ({ kind, locked: locked.includes(kind), entries: names.map((who) => ({ id: `${kind}:${who}`, who })) }));
}
const firstThree = (order: string[]) => order.slice(0, FIRST_UP).map((id) => id.split(':')[1]);

/** For each person, in how many events of the group are they in the first three? */
function usage(orders: Map<EventKind, string[]>, kinds: EventKind[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const k of kinds) for (const who of firstThree(orders.get(k) ?? [])) m.set(who, (m.get(who) ?? 0) + 1);
  return m;
}

describe('randomizeOrders', () => {
  it('keeps everyone out of the first three of both traditional events when there are enough people', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = randomizeOrders(everyone(TRAD, people(8)), seededRandom(seed));
      expect(r.clashes).toEqual([]);
      for (const n of usage(r.orders, TRAD).values()) expect(n).toBe(1);
    }
  });

  it('keeps everyone out of the first three of two creative/extreme events when there are enough people', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = randomizeOrders(everyone(CREATIVE, people(13)), seededRandom(seed));
      expect(r.clashes).toEqual([]);
      for (const n of usage(r.orders, CREATIVE).values()) expect(n).toBeLessThanOrEqual(1);
    }
  });

  it('allows one traditional and one creative/extreme first-three slot for the same person', () => {
    // Only three people: all of them are first in the one traditional event and the one creative event. That is allowed.
    const events = everyone(['trad-forms', 'creative-forms'], people(3));
    const r = randomizeOrders(events, seededRandom(1));
    expect(r.clashes).toEqual([]);
    expect(firstThree(r.orders.get('trad-forms') as string[]).sort()).toEqual(people(3));
    expect(firstThree(r.orders.get('creative-forms') as string[]).sort()).toEqual(people(3));
  });

  it('treats the two groups separately across all six events', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = randomizeOrders(everyone([...TRAD, ...CREATIVE], people(13)), seededRandom(seed));
      expect(r.clashes).toEqual([]);
      for (const n of usage(r.orders, TRAD).values()) expect(n).toBeLessThanOrEqual(1);
      for (const n of usage(r.orders, CREATIVE).values()) expect(n).toBeLessThanOrEqual(1);
    }
  });

  it('puts everybody in every event, once, and never invents or drops anyone', () => {
    const names = people(11);
    const r = randomizeOrders(everyone([...TRAD, ...CREATIVE], names), seededRandom(7));
    for (const k of [...TRAD, ...CREATIVE]) {
      const order = r.orders.get(k) as string[];
      expect(order.length).toBe(names.length);
      expect(new Set(order).size).toBe(names.length);
      expect(order.every((id) => id.startsWith(`${k}:`))).toBe(true);
    }
  });

  it('works with different people in different events', () => {
    const events: OrderEvent[] = [
      { kind: 'trad-forms', locked: false, entries: people(7).map((who) => ({ id: `trad-forms:${who}`, who })) },
      { kind: 'trad-weapons', locked: false, entries: people(7).slice(2).map((who) => ({ id: `trad-weapons:${who}`, who })) },
    ];
    for (let seed = 1; seed <= 100; seed++) {
      const r = randomizeOrders(events, seededRandom(seed));
      expect(r.clashes).toEqual([]);
      expect(r.orders.get('trad-weapons')?.length).toBe(5);
    }
  });

  it('does the best it can and reports who is repeated when there are not enough people', () => {
    // Three people, two traditional events: all three are first in both. Nothing else is possible.
    const r = randomizeOrders(everyone(TRAD, people(3)), seededRandom(3));
    expect(r.clashes.map((c) => c.who).sort()).toEqual(people(3));
    expect(r.clashes.every((c) => c.group === 'traditional' && c.events.length === 2)).toBe(true);
  });

  it('spreads the repeats instead of piling them on one person', () => {
    // 9 people and four creative/extreme events need 12 first-three slots, so 3 repeats are unavoidable.
    for (let seed = 1; seed <= 50; seed++) {
      const r = randomizeOrders(everyone(CREATIVE, people(9)), seededRandom(seed));
      const counts = [...usage(r.orders, CREATIVE).values()];
      expect(Math.max(...counts)).toBe(2);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(12);
      expect(r.clashes.length).toBe(3);
    }
  });

  it('leaves a locked event alone and still counts its first three', () => {
    const names = people(8);
    const events = everyone(TRAD, names, ['trad-forms']);
    const lockedFirst = firstThree(events[0].entries.map((e) => e.id));
    for (let seed = 1; seed <= 100; seed++) {
      const r = randomizeOrders(events, seededRandom(seed));
      expect(r.orders.has('trad-forms')).toBe(false);
      expect(r.clashes).toEqual([]);
      const weaponsFirst = firstThree(r.orders.get('trad-weapons') as string[]);
      for (const who of weaponsFirst) expect(lockedFirst).not.toContain(who);
    }
  });

  it('ignores sparring events and handles empty or one-person events', () => {
    const events: OrderEvent[] = [
      { kind: 'point-sparring', locked: false, entries: people(5).map((who) => ({ id: `point-sparring:${who}`, who })) },
      { kind: 'trad-forms', locked: false, entries: [] },
      { kind: 'trad-weapons', locked: false, entries: [{ id: 'trad-weapons:person1', who: 'person1' }] },
    ];
    const r = randomizeOrders(events, seededRandom(1));
    expect(r.orders.has('point-sparring')).toBe(false);
    expect(r.orders.get('trad-weapons')).toEqual(['trad-weapons:person1']);
    expect(r.clashes).toEqual([]);
    expect(ORDER_GROUP['point-sparring']).toBeUndefined();
    expect(ORDER_GROUP['combat-weapons']).toBeUndefined();
  });

  it('is random: orders change between runs, and every person can be first or last', () => {
    const names = people(9);
    const firstSpot = new Map<string, number>();
    const lastSpot = new Map<string, number>();
    const topThree = new Map<string, number>();
    const runs = 900;
    for (let seed = 1; seed <= runs; seed++) {
      const r = randomizeOrders(everyone(TRAD, names), seededRandom(seed * 7919));
      const order = r.orders.get('trad-forms') as string[];
      const who = (id: string) => id.split(':')[1];
      firstSpot.set(who(order[0]), (firstSpot.get(who(order[0])) ?? 0) + 1);
      lastSpot.set(who(order[8]), (lastSpot.get(who(order[8])) ?? 0) + 1);
      for (const w of firstThree(order)) topThree.set(w, (topThree.get(w) ?? 0) + 1);
    }
    for (const n of names) {
      expect(firstSpot.get(n) ?? 0).toBeGreaterThan(runs / 9 / 2);
      expect(lastSpot.get(n) ?? 0).toBeGreaterThan(runs / 9 / 2);
      // Each person should be in the first three of Traditional Forms about a third of the time.
      const share = (topThree.get(n) ?? 0) / runs;
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.42);
    }
  });
});
