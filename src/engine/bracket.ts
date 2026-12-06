/**
 * Single-elimination bracket with the ATA bye system.
 *
 * - Byes needed = next power of two minus competitors (the "bye calculator" on the bracket sheet).
 * - Byes go to World Champions (most recent title first), then District / Pan-Am Champions,
 *   then State Champions, then a random draw. Equal standing is drawn at random.
 * - The first bye goes to the top of the bracket, the second to the bottom, the third to the middle, and so on.
 * - Everyone else is placed at random, trying to keep schoolmates apart in round one.
 * - Semifinal losers meet for 3rd place. Finalists take 1st and 2nd.
 */

export type ByeTier = 'world' | 'district' | 'state';

export interface BracketEntrant {
  id: string;
  school?: string;
  /** Champion dobok / title that earns bye preference. */
  byeTier?: ByeTier;
  /** Year a World title was won; more recent earns a higher seed. */
  titleYear?: number;
}

export interface BracketMatch {
  id: string;
  /** 0 is the first round. */
  round: number;
  index: number;
  red: string | null;
  white: string | null;
  /** True when one side is empty and the other advances automatically. */
  bye: boolean;
  winner: string | null;
  loser: string | null;
  /** Final score for display, when known. */
  score?: { red: number; white: number };
}

export interface Bracket {
  size: number;
  rounds: BracketMatch[][];
  /** 3rd place match between the semifinal losers (only when both semifinals are real matches). */
  thirdPlace: BracketMatch | null;
  entrants: string[];
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** The bye calculator: byes needed for `n` competitors. */
export function byesNeeded(n: number): number {
  if (n < 2) return 0;
  return nextPowerOfTwo(n) - n;
}

// Small seeded RNG so brackets can be reproduced in tests (mulberry32).
export type Rng = () => number;
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Order in which match "pairs" (first-round matches) receive byes: top, bottom, middle, then spreading out. */
export function byePairOrder(pairs: number): number[] {
  if (pairs <= 1) return [0];
  const order = [0, pairs - 1];
  while (order.length < pairs) {
    const sorted = [...order].sort((a, b) => a - b);
    let bestGap = 0;
    let at = -1;
    for (let k = 0; k + 1 < sorted.length; k++) {
      const gap = sorted[k + 1] - sorted[k];
      if (gap > bestGap) {
        bestGap = gap;
        at = Math.ceil((sorted[k] + sorted[k + 1]) / 2);
      }
    }
    if (at < 0 || order.includes(at)) at = [...Array(pairs).keys()].find((p) => !order.includes(p)) as number;
    order.push(at);
  }
  return order;
}

/** Who gets the byes, best claim first. */
export function orderByeRecipients(entrants: BracketEntrant[], rng: Rng): BracketEntrant[] {
  const tierRank = (e: BracketEntrant) => (e.byeTier === 'world' ? 0 : e.byeTier === 'district' ? 1 : e.byeTier === 'state' ? 2 : 3);
  const groups = new Map<string, BracketEntrant[]>();
  for (const e of entrants) {
    const key = e.byeTier === 'world' ? `0-${e.titleYear ?? 0}` : String(tierRank(e));
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const keys = [...groups.keys()].sort((a, b) => {
    const [ta, ya] = a.split('-').map(Number);
    const [tb, yb] = b.split('-').map(Number);
    return ta - tb || (yb || 0) - (ya || 0);
  });
  return keys.flatMap((k) => shuffle(groups.get(k) as BracketEntrant[], rng));
}

function sameSchoolOpening(slots: (string | null)[], schools: Map<string, string | undefined>): number {
  let n = 0;
  for (let i = 0; i < slots.length; i += 2) {
    const a = slots[i];
    const b = slots[i + 1];
    if (a && b) {
      const sa = schools.get(a);
      const sb = schools.get(b);
      if (sa && sb && sa.trim().toLowerCase() === sb.trim().toLowerCase()) n++;
    }
  }
  return n;
}

export interface BuildOptions {
  rng?: Rng;
  /** Recreational divisions and Districts use random byes only. */
  randomByesOnly?: boolean;
  /** Attempts at keeping schoolmates apart in round one. */
  attempts?: number;
}

export function buildBracket(entrants: BracketEntrant[], opts: BuildOptions = {}): Bracket {
  const rng = opts.rng ?? Math.random;
  const n = entrants.length;
  if (n < 1) throw new Error('A bracket needs at least one competitor.');
  const size = Math.max(2, nextPowerOfTwo(n));
  const slots: (string | null)[] = Array(size).fill(null);
  const schools = new Map(entrants.map((e) => [e.id, e.school]));

  if (n === 1) {
    slots[0] = entrants[0].id;
  } else {
    const byes = size - n;
    const recipients = (opts.randomByesOnly ? shuffle(entrants, rng) : orderByeRecipients(entrants, rng)).slice(0, byes);
    const pairOrder = byePairOrder(size / 2);
    recipients.forEach((e, k) => {
      slots[pairOrder[k] * 2] = e.id; // opponent slot stays empty: that is the bye
    });
    const byeIds = new Set(recipients.map((e) => e.id));
    const rest = entrants.filter((e) => !byeIds.has(e.id)).map((e) => e.id);
    const open: number[] = [];
    for (let s = 0; s < size; s++) {
      const partner = s % 2 === 0 ? s + 1 : s - 1;
      const isByeSlot = slots[s] !== null || (slots[partner] !== null && byeIds.has(slots[partner] as string));
      if (slots[s] === null && !isByeSlot) open.push(s);
    }
    let best: string[] = rest;
    let bestScore = Infinity;
    const attempts = opts.attempts ?? 200;
    for (let t = 0; t < attempts; t++) {
      const trial = shuffle(rest, rng);
      const trialSlots = [...slots];
      open.forEach((s, k) => (trialSlots[s] = trial[k] ?? null));
      const score = sameSchoolOpening(trialSlots, schools);
      if (score < bestScore) {
        bestScore = score;
        best = trial;
        if (score === 0) break;
      }
    }
    open.forEach((s, k) => (slots[s] = best[k] ?? null));
  }
  return bracketFromSlots(slots);
}

/** Build the full tree from first-round slots (pairs of 2). Resolves byes immediately. */
export function bracketFromSlots(slots: (string | null)[]): Bracket {
  const size = slots.length;
  const rounds: BracketMatch[][] = [];
  const roundCount = Math.log2(size);
  for (let r = 0; r < roundCount; r++) {
    const count = size / 2 ** (r + 1);
    rounds.push(
      Array.from({ length: count }, (_, i) => ({
        id: `r${r}m${i}`,
        round: r,
        index: i,
        red: null,
        white: null,
        bye: false,
        winner: null,
        loser: null,
      })),
    );
  }
  rounds[0].forEach((m, i) => {
    m.red = slots[i * 2];
    m.white = slots[i * 2 + 1];
  });
  const bracket: Bracket = {
    size,
    rounds,
    thirdPlace: null,
    entrants: slots.filter((s): s is string => !!s),
  };
  settle(bracket);
  return bracket;
}

/** Push winners forward, resolve byes, and create the 3rd place match once both semifinals are known. */
function settle(b: Bracket): void {
  let changed = true;
  while (changed) {
    changed = false;
    b.rounds.forEach((round, r) => {
      round.forEach((m) => {
        // Both sides empty: nothing to play (can happen deep in a bracket with byes).
        if (!m.winner && (m.red === null) !== (m.white === null)) {
          const present = (m.red ?? m.white) as string;
          // only a bye if the feeders are complete (first round, or both feeder matches are decided)
          const feedersDone =
            r === 0 || [b.rounds[r - 1][m.index * 2], b.rounds[r - 1][m.index * 2 + 1]].every((f) => f.winner !== null || f.bye);
          if (feedersDone) {
            m.bye = true;
            m.winner = present;
            changed = true;
          }
        }
        if (m.winner && r + 1 < b.rounds.length) {
          const next = b.rounds[r + 1][Math.floor(m.index / 2)];
          const side = m.index % 2 === 0 ? 'red' : 'white';
          if (next[side] !== m.winner) {
            next[side] = m.winner;
            changed = true;
          }
        }
      });
    });
  }
  // third place
  const semis = b.rounds.length >= 2 ? b.rounds[b.rounds.length - 2] : [];
  if (semis.length === 2 && semis.every((m) => !m.bye && m.red && m.white)) {
    if (!b.thirdPlace) {
      b.thirdPlace = { id: 'third', round: b.rounds.length - 1, index: 1, red: null, white: null, bye: false, winner: null, loser: null };
    }
    b.thirdPlace.red = semis[0].loser;
    b.thirdPlace.white = semis[1].loser;
  } else {
    b.thirdPlace = null;
  }
}

function cloneBracket(b: Bracket): Bracket {
  return {
    ...b,
    rounds: b.rounds.map((r) => r.map((m) => ({ ...m, score: m.score ? { ...m.score } : undefined }))),
    thirdPlace: b.thirdPlace ? { ...b.thirdPlace } : null,
    entrants: [...b.entrants],
  };
}

export function findMatch(b: Bracket, matchId: string): BracketMatch | undefined {
  if (b.thirdPlace?.id === matchId) return b.thirdPlace;
  return b.rounds.flat().find((m) => m.id === matchId);
}

/** Record the winner of a real match. Clears nothing downstream: use `clearResult` to correct an earlier match. */
export function recordResult(prev: Bracket, matchId: string, winner: string, score?: { red: number; white: number }): Bracket {
  const b = cloneBracket(prev);
  const m = findMatch(b, matchId);
  if (!m) throw new Error('No such match.');
  if (!m.red || !m.white) throw new Error('This match is not ready yet.');
  if (m.bye) throw new Error('A bye is not a match.');
  if (winner !== m.red && winner !== m.white) throw new Error('The winner must be one of the two competitors.');
  m.winner = winner;
  m.loser = winner === m.red ? m.white : m.red;
  m.score = score;
  settle(b);
  return b;
}

/** Undo a recorded result and everything that depended on it. */
export function clearResult(prev: Bracket, matchId: string): Bracket {
  const b = cloneBracket(prev);
  const m = findMatch(b, matchId);
  if (!m) throw new Error('No such match.');
  const wipe = (x: BracketMatch) => {
    x.winner = null;
    x.loser = null;
    x.score = undefined;
  };
  if (b.thirdPlace && m.id === b.thirdPlace.id) {
    wipe(m);
    return b;
  }
  wipe(m);
  // clear downstream matches that include participants from this one
  for (let r = m.round + 1; r < b.rounds.length; r++) {
    const idx = Math.floor(m.index / 2 ** (r - m.round));
    const next = b.rounds[r][idx];
    if (!next.bye) {
      next.red = null;
      next.white = null;
    }
    wipe(next);
  }
  if (b.thirdPlace) {
    b.thirdPlace.red = null;
    b.thirdPlace.white = null;
    wipe(b.thirdPlace);
  }
  // rebuild first-round participants and re-run settle to refill what is still decided
  settle(rebuildFromRoundZero(b));
  return b;
}

function rebuildFromRoundZero(b: Bracket): Bracket {
  // Re-feed every round from decided winners so cleared slots stay empty and decided ones refill.
  for (let r = 1; r < b.rounds.length; r++) {
    for (const m of b.rounds[r]) {
      if (m.bye) {
        m.bye = false;
        m.winner = null;
      }
      const feederA = b.rounds[r - 1][m.index * 2];
      const feederB = b.rounds[r - 1][m.index * 2 + 1];
      m.red = feederA.winner;
      m.white = feederB.winner;
      if (m.winner && m.winner !== m.red && m.winner !== m.white) {
        m.winner = null;
        m.loser = null;
        m.score = undefined;
      }
    }
  }
  return b;
}

/** Swap two first-round slots by position (only while no result has been recorded). */
export function swapFirstRoundSlots(prev: Bracket, slotA: number, slotB: number): Bracket {
  const anyResult = prev.rounds.flat().some((m) => !m.bye && m.winner);
  if (anyResult) throw new Error('Clear match results before moving competitors.');
  const slots: (string | null)[] = [];
  prev.rounds[0].forEach((m) => slots.push(m.red, m.white));
  [slots[slotA], slots[slotB]] = [slots[slotB], slots[slotA]];
  return bracketFromSlots(slots);
}

export interface BracketPlacement {
  id: string;
  place: 1 | 2 | 3;
}

/** Final placings once the bracket is decided. Returns whatever places are known so far. */
export function bracketPlacements(b: Bracket): BracketPlacement[] {
  const out: BracketPlacement[] = [];
  const final = b.rounds[b.rounds.length - 1][0];
  if (final.winner) {
    out.push({ id: final.winner, place: 1 });
    if (final.loser) out.push({ id: final.loser, place: 2 });
    else {
      const other = final.red === final.winner ? final.white : final.red;
      if (other) out.push({ id: other, place: 2 });
    }
  }
  if (b.thirdPlace?.winner) {
    out.push({ id: b.thirdPlace.winner, place: 3 });
  } else if (!b.thirdPlace && b.rounds.length >= 2 && final.red && final.white) {
    // Only one real semifinal (3 competitors): its loser takes 3rd.
    const semis = b.rounds[b.rounds.length - 2];
    const real = semis.filter((m) => !m.bye && m.loser);
    if (real.length === 1 && semis.filter((m) => !m.bye).length === 1) out.push({ id: real[0].loser as string, place: 3 });
  }
  return out;
}
