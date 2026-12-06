import { JUDGES, type JudgeId } from './types';

/**
 * Run-off (tie-break) procedure from the ATA rules, "Resolving Ties" plus the
 * 3-way and 4-way diagrams. A run-off decides one or more places among a group
 * of competitors. The same procedure runs a whole ring of 2 or 3 competitors,
 * where judges point instead of scoring.
 *
 * The rules this implements:
 *  - Judges point to the best overall presentation. Two matching votes win the place.
 *  - If all three judges point to different competitors, the center judge has one of the
 *    three step back. The other two face off. The judge whose pick stepped back breaks the tie.
 *    The winner of that face-off stays, the loser steps back, and the competitor who stepped
 *    back first steps forward. The judge whose pick lost is now the tie-breaker. Whoever wins
 *    this second face-off takes the place.
 *  - A judge stays consistent: once a judge points to a competitor, that judge keeps voting
 *    for that competitor until the competitor places or is eliminated from that face-off.
 *    A judge also keeps any earlier head-to-head choice between the same two competitors.
 *  - When more than one place is at stake, the winner steps out and the judges vote again
 *    among everyone not yet placed, including anyone eliminated by the first vote.
 */

export type RunoffPhase =
  | { kind: 'vote'; step: 'initial' | 'duel1' | 'duel2'; participants: string[]; stepped?: string; loser?: string }
  | { kind: 'pick-step-back'; candidates: string[] }
  | { kind: 'done' };

export interface RunoffLogEntry {
  step: 'initial' | 'duel1' | 'duel2';
  place: number;
  participants: string[];
  votes: Record<JudgeId, string>;
  winner: string;
}

export interface RunoffState {
  contenders: string[];
  firstPlace: number;
  /** How many places this run-off decides. */
  spots: number;
  /** Competitor ids in the order they were placed. Index 0 gets `firstPlace`. */
  placed: string[];
  /** Competitors still waiting for a place. */
  pool: string[];
  /** Each judge's current pick, held until that pick places. */
  picks: Partial<Record<JudgeId, string>>;
  /** Head-to-head choices each judge has made: [chosen, passedOver]. */
  prefs: Record<JudgeId, [string, string][]>;
  phase: RunoffPhase;
  log: RunoffLogEntry[];
}

export type Votes = Record<JudgeId, string>;

export function startRunoff(contenders: string[], firstPlace: number, spots: number): RunoffState {
  const unique = Array.from(new Set(contenders));
  if (unique.length < 2) throw new Error('A run-off needs at least two competitors.');
  if (spots < 1 || spots > unique.length) throw new Error('Invalid number of places for run-off.');
  const state: RunoffState = {
    contenders: unique,
    firstPlace,
    spots,
    placed: [],
    pool: [...unique],
    picks: {},
    prefs: { A: [], C: [], B: [] },
    phase: { kind: 'vote', step: 'initial', participants: [...unique] },
    log: [],
  };
  return state;
}

/** The place currently being decided (absolute place number). */
export function currentPlace(state: RunoffState): number {
  return state.firstPlace + state.placed.length;
}

/** Which competitors each judge may point to in the current vote. */
export function allowedVotes(state: RunoffState): Record<JudgeId, string[]> {
  if (state.phase.kind !== 'vote') return { A: [], C: [], B: [] };
  const participants = state.phase.participants;
  const out = {} as Record<JudgeId, string[]>;
  for (const j of JUDGES) {
    const pick = state.picks[j];
    if (pick && participants.includes(pick)) {
      out[j] = [pick];
      continue;
    }
    const free = participants.filter(
      (x) => !state.prefs[j].some(([chosen, passed]) => passed === x && participants.includes(chosen)),
    );
    out[j] = free.length > 0 ? free : [...participants];
  }
  return out;
}

/** Which judges are locked to an earlier pick in the current vote. */
export function lockedJudges(state: RunoffState): JudgeId[] {
  if (state.phase.kind !== 'vote') return [];
  const participants = state.phase.participants;
  return JUDGES.filter((j) => {
    const pick = state.picks[j];
    return !!pick && participants.includes(pick);
  });
}

function tally(votes: Votes): Map<string, number> {
  const counts = new Map<string, number>();
  for (const j of JUDGES) counts.set(votes[j], (counts.get(votes[j]) ?? 0) + 1);
  return counts;
}

function majority(votes: Votes): string | null {
  for (const [id, n] of tally(votes)) if (n >= 2) return id;
  return null;
}

function clone(state: RunoffState): RunoffState {
  return {
    ...state,
    placed: [...state.placed],
    pool: [...state.pool],
    picks: { ...state.picks },
    prefs: { A: [...state.prefs.A], C: [...state.prefs.C], B: [...state.prefs.B] },
    log: [...state.log],
    phase: { ...state.phase } as RunoffPhase,
  };
}

function validate(state: RunoffState, votes: Votes): void {
  if (state.phase.kind !== 'vote') throw new Error('No vote is expected right now.');
  const allowed = allowedVotes(state);
  for (const j of JUDGES) {
    if (!votes[j]) throw new Error(`Judge ${j} has not voted.`);
    if (!allowed[j].includes(votes[j])) {
      throw new Error(`Judge ${j} must continue to vote for an earlier choice or stay consistent.`);
    }
  }
}

function placeWinner(state: RunoffState, winner: string): void {
  state.placed.push(winner);
  state.pool = state.pool.filter((x) => x !== winner);
  for (const j of JUDGES) if (state.picks[j] === winner) delete state.picks[j];
  if (state.placed.length >= state.spots) {
    state.phase = { kind: 'done' };
  } else if (state.pool.length === 1) {
    state.placed.push(state.pool[0]);
    state.pool = [];
    state.phase = { kind: 'done' };
  } else {
    state.phase = { kind: 'vote', step: 'initial', participants: [...state.pool] };
  }
}

/** Submit one round of pointing. Throws if a vote breaks the consistency rules. */
export function submitVotes(prev: RunoffState, votes: Votes): RunoffState {
  validate(prev, votes);
  const state = clone(prev);
  const phase = state.phase;
  if (phase.kind !== 'vote') throw new Error('No vote is expected right now.');
  const participants = phase.participants;
  const place = currentPlace(state);

  // Remember head-to-head choices so judges stay consistent later.
  if (participants.length === 2) {
    for (const j of JUDGES) {
      const other = participants.find((x) => x !== votes[j]);
      if (other) state.prefs[j].push([votes[j], other]);
    }
  }

  const winner = majority(votes);

  if (phase.step === 'initial') {
    for (const j of JUDGES) state.picks[j] = votes[j];
    if (winner) {
      state.log.push({ step: 'initial', place, participants: [...participants], votes, winner });
      placeWinner(state, winner);
      return state;
    }
    // Three different picks. The center judge chooses who steps back.
    state.phase = { kind: 'pick-step-back', candidates: Array.from(new Set(JUDGES.map((j) => votes[j]))) };
    return state;
  }

  if (!winner) throw new Error('A face-off between two competitors always has a winner.');
  state.log.push({ step: phase.step, place, participants: [...participants], votes, winner });

  if (phase.step === 'duel1') {
    const loser = participants.find((x) => x !== winner)!;
    state.phase = {
      kind: 'vote',
      step: 'duel2',
      participants: [winner, phase.stepped!],
      stepped: phase.stepped,
      loser,
    };
    return state;
  }

  // duel2 decides the place
  placeWinner(state, winner);
  return state;
}

/** The competitor the judges ask to step back, then the remaining two face off. */
export function chooseStepBack(prev: RunoffState, id: string): RunoffState {
  if (prev.phase.kind !== 'pick-step-back') throw new Error('Nobody needs to step back right now.');
  if (!prev.phase.candidates.includes(id)) throw new Error('Only a competitor who received a vote can step back.');
  const state = clone(prev);
  const participants = prev.phase.candidates.filter((x) => x !== id);
  state.phase = { kind: 'vote', step: 'duel1', participants, stepped: id };
  return state;
}

/** Sensible default for who steps back: the competitor Judge B pointed to, as in the rules' example. */
export function defaultStepBack(state: RunoffState): string | null {
  if (state.phase.kind !== 'pick-step-back') return null;
  return state.picks.B && state.phase.candidates.includes(state.picks.B)
    ? state.picks.B
    : state.phase.candidates[state.phase.candidates.length - 1];
}

export function isDone(state: RunoffState): boolean {
  return state.phase.kind === 'done';
}

/** Placed competitors with absolute place numbers. */
export function runoffPlaces(state: RunoffState): { id: string; place: number }[] {
  return state.placed.map((id, i) => ({ id, place: state.firstPlace + i }));
}
