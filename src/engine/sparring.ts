/**
 * Match scoring for Traditional Point Sparring (first to 5) and Combat Weapons Sparring (first to 10),
 * 2026-27 ATA rules. Matches run 2 minutes. A tie at time is decided by sudden victory.
 */

export type Side = 'red' | 'white';
export type SparMode = 'point' | 'combat';

export const TARGET_SCORE: Record<SparMode, number> = { point: 5, combat: 10 };

export function otherSide(side: Side): Side {
  return side === 'red' ? 'white' : 'red';
}

// --- Calling points from the three judges ---------------------------------

export type JudgeCall =
  | { kind: 'point'; side: Side; value: 1 | 2 | 3 }
  | { kind: 'nopoint' }
  | { kind: 'nosee' };

export interface PointCall {
  side: Side;
  points: number;
}

/**
 * Applies the "making a call" rules. A judge who calls No See is removed from the vote.
 * Points go to the side that a majority of the judges who saw it pointed to, at the highest
 * value that a majority called. Returns null when there is no majority (no points).
 */
export function resolvePointCall(calls: JudgeCall[]): PointCall | null {
  const seen = calls.filter((c) => c.kind !== 'nosee');
  if (seen.length === 0) return null;
  const needed = Math.floor(seen.length / 2) + 1;
  for (const side of ['red', 'white'] as Side[]) {
    const values = seen.flatMap((c) => (c.kind === 'point' && c.side === side ? [c.value] : []));
    if (values.length < needed) continue;
    for (const v of [3, 2, 1]) {
      if (values.filter((x) => x >= v).length >= needed) return { side, points: v };
    }
  }
  return null;
}

// --- Match state -------------------------------------------------------------

export interface SideState {
  points: number;
  /** Non-contact warnings. The first is a warning only, each additional one gives the opponent a point. */
  noncontact: number;
  /** Contact warnings. The first gives the opponent a point, the second is a disqualification. */
  contact: number;
  disqualified: boolean;
}

export type MatchEventKind =
  | 'points'
  | 'noncontact-warning'
  | 'contact-warning'
  | 'dropped-weapon'
  | 'disqualification'
  | 'time'
  | 'manual-winner';

export interface MatchEvent {
  kind: MatchEventKind;
  side: Side;
  /** Points added to `side` (for warnings and drops this is the opponent being credited). */
  points?: number;
  note?: string;
}

export interface MatchState {
  mode: SparMode;
  target: number;
  red: SideState;
  white: SideState;
  /** Set when regulation ends tied: the next point wins. */
  suddenVictory: boolean;
  winner: Side | null;
  endedBy: 'score' | 'time' | 'sudden' | 'disqualification' | 'manual' | null;
  events: MatchEvent[];
}

const freshSide = (): SideState => ({ points: 0, noncontact: 0, contact: 0, disqualified: false });

export function newMatch(mode: SparMode): MatchState {
  return {
    mode,
    target: TARGET_SCORE[mode],
    red: freshSide(),
    white: freshSide(),
    suddenVictory: false,
    winner: null,
    endedBy: null,
    events: [],
  };
}

function cloneMatch(m: MatchState): MatchState {
  return { ...m, red: { ...m.red }, white: { ...m.white }, events: [...m.events] };
}

function creditPoints(m: MatchState, side: Side, points: number): void {
  if (m.winner || points <= 0) return;
  m[side].points += points;
  if (m.suddenVictory) {
    m.winner = side;
    m.endedBy = 'sudden';
  } else if (m[side].points >= m.target) {
    m.winner = side;
    m.endedBy = 'score';
  }
}

function assertOpen(m: MatchState): void {
  if (m.winner) throw new Error('This match is already finished.');
}

/** Points called by the judges (+1, +2 or +3). */
export function awardPoints(prev: MatchState, side: Side, points: number): MatchState {
  assertOpen(prev);
  if (![1, 2, 3].includes(points)) throw new Error('A single call is worth 1, 2 or 3 points.');
  const m = cloneMatch(prev);
  m.events.push({ kind: 'points', side, points });
  creditPoints(m, side, points);
  return m;
}

/**
 * A non-contact warning against `side`. The first is a verbal warning only.
 * Each additional one gives a penalty point to the opponent.
 */
export function noncontactWarning(prev: MatchState, side: Side): MatchState {
  assertOpen(prev);
  const m = cloneMatch(prev);
  m[side].noncontact += 1;
  const penalty = m[side].noncontact >= 2;
  m.events.push({ kind: 'noncontact-warning', side, points: penalty ? 1 : 0 });
  if (penalty) creditPoints(m, otherSide(side), 1);
  return m;
}

/**
 * A contact warning against `side`. The first gives the opponent a point.
 * A second contact warning disqualifies `side` and they lose the match.
 */
export function contactWarning(prev: MatchState, side: Side): MatchState {
  assertOpen(prev);
  const m = cloneMatch(prev);
  m[side].contact += 1;
  if (m[side].contact >= 2) {
    m[side].disqualified = true;
    m.winner = otherSide(side);
    m.endedBy = 'disqualification';
    m.events.push({ kind: 'contact-warning', side, note: 'second contact warning, disqualified' });
    return m;
  }
  m.events.push({ kind: 'contact-warning', side, points: 1 });
  creditPoints(m, otherSide(side), 1);
  return m;
}

/** Combat Weapons Sparring: a dropped weapon gives the opponent a penalty point. */
export function droppedWeapon(prev: MatchState, side: Side): MatchState {
  assertOpen(prev);
  if (prev.mode !== 'combat') throw new Error('Dropped weapons only apply to Combat Weapons Sparring.');
  const m = cloneMatch(prev);
  m.events.push({ kind: 'dropped-weapon', side, points: 1 });
  creditPoints(m, otherSide(side), 1);
  return m;
}

/** Disqualify `side` (excessive contact, unsportsmanlike conduct). The opponent wins the match. */
export function disqualify(prev: MatchState, side: Side, note?: string): MatchState {
  assertOpen(prev);
  const m = cloneMatch(prev);
  m[side].disqualified = true;
  m.winner = otherSide(side);
  m.endedBy = 'disqualification';
  m.events.push({ kind: 'disqualification', side, note });
  return m;
}

/**
 * Regulation time is up. The higher score wins. A tie goes to sudden victory,
 * where the first point wins and there is no time limit.
 */
export function endRegulation(prev: MatchState): MatchState {
  assertOpen(prev);
  const m = cloneMatch(prev);
  m.events.push({ kind: 'time', side: 'red' });
  if (m.red.points > m.white.points) {
    m.winner = 'red';
    m.endedBy = 'time';
  } else if (m.white.points > m.red.points) {
    m.winner = 'white';
    m.endedBy = 'time';
  } else {
    m.suddenVictory = true;
  }
  return m;
}

/** Record a winner directly (for example when the result was seen at the ring but not scored point by point). */
export function setWinnerManually(prev: MatchState, side: Side): MatchState {
  const m = cloneMatch(prev);
  m.winner = side;
  m.endedBy = 'manual';
  m.events.push({ kind: 'manual-winner', side });
  return m;
}

/** Remove the last event and replay the rest, so a mis-tap can be undone. */
export function undoLast(prev: MatchState): MatchState {
  if (prev.events.length === 0) return prev;
  return replay(prev.mode, prev.events.slice(0, -1));
}

export function replay(mode: SparMode, events: MatchEvent[]): MatchState {
  let m = newMatch(mode);
  for (const e of events) {
    if (m.winner && e.kind !== 'manual-winner') break;
    switch (e.kind) {
      case 'points':
        m = awardPoints(m, e.side, e.points ?? 0);
        break;
      case 'noncontact-warning':
        m = noncontactWarning(m, e.side);
        break;
      case 'contact-warning':
        m = contactWarning(m, e.side);
        break;
      case 'dropped-weapon':
        m = droppedWeapon(m, e.side);
        break;
      case 'disqualification':
        m = disqualify(m, e.side, e.note);
        break;
      case 'time':
        m = endRegulation(m);
        break;
      case 'manual-winner':
        m = setWinnerManually(m, e.side);
        break;
    }
  }
  return m;
}
