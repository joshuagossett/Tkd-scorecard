import type { EventKind } from '../engine';

/**
 * Randomizing the running order of a ring.
 *
 * The rule (from the tournament director): a competitor may be in the first three of one traditional
 * event (Traditional Forms or Traditional Weapons) and one creative/extreme event, but not in the first
 * three of two traditional events, and not in the first three of two creative/extreme events.
 *
 * Sparring events are not part of this. Their order is drawn when the bracket is built.
 *
 * This file is pure (no storage, no screens) so it can be tested on its own.
 */

export type OrderGroup = 'traditional' | 'creative';

/** Events that have a running order, and the group each one counts in for the first-three rule. */
export const ORDER_GROUP: Partial<Record<EventKind, OrderGroup>> = {
  'trad-forms': 'traditional',
  'trad-weapons': 'traditional',
  'creative-forms': 'creative',
  'creative-weapons': 'creative',
  'xtreme-forms': 'creative',
  'xtreme-weapons': 'creative',
};

export const GROUP_NAME: Record<OrderGroup, string> = {
  traditional: 'traditional events',
  creative: 'creative/extreme events',
};

/** How many competitors perform first, before any scores are given. */
export const FIRST_UP = 3;

export interface OrderEntry {
  /** Entrant id in this event. */
  id: string;
  /** The person, the same in every event (name and school). */
  who: string;
}

export interface OrderEvent {
  kind: EventKind;
  /** Competitors who are competing (not scratched), in their current order. */
  entries: OrderEntry[];
  /** Already scored: the order stays as it is, and its first three still count against the rule. */
  locked: boolean;
}

export interface Clash {
  who: string;
  group: OrderGroup;
  events: EventKind[];
}

export interface OrderResult {
  /** New order of entrant ids for every event that was not locked. */
  orders: Map<EventKind, string[]>;
  /** People who had to be in the first three of two events of the same group because there was no other way. */
  clashes: Clash[];
}

type Rng = () => number;

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface GroupPlan {
  /** Entrant ids to perform first, for each event that is being shuffled. */
  firstUp: Map<EventKind, string[]>;
  clashes: Clash[];
}

/** Choose who goes first in each shuffled event of one group, trying many random orders and keeping the best. */
function planGroup(group: OrderGroup, events: OrderEvent[], rng: Rng, attempts: number): GroupPlan {
  const locked = events.filter((e) => e.locked);
  const open = events.filter((e) => !e.locked && e.entries.length > 0);

  const lockedUse = new Map<string, EventKind[]>();
  for (const ev of locked) {
    for (const who of new Set(ev.entries.slice(0, FIRST_UP).map((x) => x.who))) {
      lockedUse.set(who, [...(lockedUse.get(who) ?? []), ev.kind]);
    }
  }

  let best: { firstUp: Map<EventKind, string[]>; use: Map<string, EventKind[]>; cost: number } | null = null;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const use = new Map(Array.from(lockedUse, ([who, kinds]) => [who, [...kinds]]));
    const firstUp = new Map<EventKind, string[]>();
    const sequence = shuffle(open, rng);
    sequence.forEach((ev, position) => {
      // People who appear in events still to come have those events to be first in too, so spend the others first.
      const later = new Map<string, number>();
      for (const next of sequence.slice(position + 1)) for (const x of next.entries) later.set(x.who, (later.get(x.who) ?? 0) + 1);
      const ranked = shuffle(ev.entries, rng)
        .map((x) => ({ x, used: use.get(x.who)?.length ?? 0, later: later.get(x.who) ?? 0 }))
        .sort((a, b) => a.used - b.used || a.later - b.later);
      const chosen = ranked.slice(0, Math.min(FIRST_UP, ev.entries.length)).map((r) => r.x);
      firstUp.set(ev.kind, chosen.map((x) => x.id));
      for (const who of new Set(chosen.map((x) => x.who))) use.set(who, [...(use.get(who) ?? []), ev.kind]);
    });
    let cost = 0;
    // Squared, so two repeats on two people cost less than three on one.
    for (const kinds of use.values()) if (kinds.length > 1) cost += (kinds.length - 1) ** 2;
    if (!best || cost < best.cost) best = { firstUp, use, cost };
    if (cost === 0) break;
  }

  // Report people and events in the order they appear in the ring, not in the order they were drawn.
  const kindRank = new Map(events.map((e, i) => [e.kind, i]));
  const whoRank = new Map<string, number>();
  for (const e of events) for (const x of e.entries) if (!whoRank.has(x.who)) whoRank.set(x.who, whoRank.size);
  const clashes: Clash[] = [];
  if (best) {
    for (const [who, kinds] of best.use) {
      if (kinds.length > 1) clashes.push({ who, group, events: [...kinds].sort((a, b) => (kindRank.get(a) ?? 0) - (kindRank.get(b) ?? 0)) });
    }
  }
  clashes.sort((a, b) => (whoRank.get(a.who) ?? 0) - (whoRank.get(b.who) ?? 0));
  return { firstUp: best?.firstUp ?? new Map(), clashes };
}

/**
 * Shuffle every event that has not started. In each one, the first three are chosen so that nobody is
 * first in more than one event of the same group where that can be avoided; the rest follow at random.
 * If it cannot be avoided (a ring of 3 people with two traditional events, for example), the fewest
 * possible repeats are used and reported in `clashes`.
 */
export function randomizeOrders(events: OrderEvent[], rng: Rng = Math.random, attempts = 400): OrderResult {
  const orders = new Map<EventKind, string[]>();
  const clashes: Clash[] = [];
  for (const group of ['traditional', 'creative'] as const) {
    const inGroup = events.filter((e) => ORDER_GROUP[e.kind] === group);
    const plan = planGroup(group, inGroup, rng, attempts);
    clashes.push(...plan.clashes);
    for (const ev of inGroup) {
      if (ev.locked) continue;
      const top = new Set(plan.firstUp.get(ev.kind) ?? []);
      const first = shuffle(ev.entries.filter((x) => top.has(x.id)), rng).map((x) => x.id);
      const rest = shuffle(ev.entries.filter((x) => !top.has(x.id)), rng).map((x) => x.id);
      orders.set(ev.kind, [...first, ...rest]);
    }
  }
  return { orders, clashes };
}
