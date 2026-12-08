/** Turns "this is what is on the mat" into what a watching phone should show. */
import { effectiveScores, replay, totalScore, type Bracket, type JudgeId, type MatchState } from '../../engine';
import type { Entrant, Ring } from '../../store/model';
import { sparModeFor } from '../../store/ops';
import type { Now } from '../../sync/room';

export function roundLabel(b: Bracket, r: number): string {
  const fromEnd = b.rounds.length - 1 - r;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semifinal';
  if (fromEnd === 2) return 'Quarterfinal';
  return `Round ${r + 1}`;
}

interface Shown {
  ring: Ring;
  heading: 'Live now' | 'Up now' | 'Just finished' | 'Just scored';
  done: boolean;
}

export type OnMat = Shown &
  (
    | { kind: 'match'; matchId: string; round: string; red: Entrant; white: Entrant; state: MatchState }
    | { kind: 'performer'; entrant: Entrant; scores: Partial<Record<JudgeId, number>>; total: number | undefined }
    | { kind: 'clock' }
  );

export function onMat(rings: Ring[], now: Now | null): OnMat | null {
  const ring = now && rings.find((r) => r.id === now.eventId);
  if (!now || !ring) return null;
  const entrant = (id: string | null) => ring.entrants.find((e) => e.id === id);

  if (now.matchId) {
    const b = ring.bracket;
    if (!b) return null;
    const third = b.thirdPlace?.id === now.matchId ? b.thirdPlace : null;
    const match = third ?? b.rounds.flat().find((m) => m.id === now.matchId);
    const red = match && entrant(match.red);
    const white = match && entrant(match.white);
    if (!match || !red || !white) return null;
    const state = replay(sparModeFor(ring.event), ring.matches[match.id] ?? []);
    const done = !!state.winner || !!match.winner;
    const round = third ? '3rd place match' : roundLabel(b, match.round);
    return { kind: 'match', ring, matchId: match.id, round, red, white, state, done, heading: done ? 'Just finished' : 'Live now' };
  }

  if (now.entrantId) {
    const who = entrant(now.entrantId);
    if (!who) return null;
    const perf = ring.performances[who.id];
    const total = perf ? totalScore(perf) : undefined;
    const done = total !== undefined;
    return { kind: 'performer', ring, entrant: who, scores: perf ? effectiveScores(perf) : {}, total, done, heading: done ? 'Just scored' : 'Up now' };
  }

  return now.clock ? { kind: 'clock', ring, done: false, heading: 'Live now' } : null;
}
