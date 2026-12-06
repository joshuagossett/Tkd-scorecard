// Shared types and constants for the ATA scoring engine.
// Everything in src/engine is pure TypeScript with no DOM or storage access,
// so the same code can later run on a server (Stage 2 live sync) unchanged.

/** Judges in the order scores are called: A, then Center, then B (2026-27 rules). */
export type JudgeId = 'A' | 'C' | 'B';
export const JUDGES: readonly JudgeId[] = ['A', 'C', 'B'];

export const JUDGE_NAME: Record<JudgeId, string> = {
  A: 'Judge A',
  C: 'Center',
  B: 'Judge B',
};

export const JUDGE_FOCUS: Record<JudgeId, string> = {
  A: 'Kicks and stances',
  C: 'Overall presentation, memory, rhythm and timing, attitude',
  B: 'Hand techniques, blocks and strikes',
};

export type EventKind =
  | 'trad-forms'
  | 'trad-weapons'
  | 'combat-weapons'
  | 'point-sparring'
  | 'creative-forms'
  | 'creative-weapons'
  | 'xtreme-forms'
  | 'xtreme-weapons';

export interface EventInfo {
  kind: EventKind;
  name: string;
  family: 'forms' | 'sparring';
  /** Weapon events: dropped weapons / bad pickups deduct 1 point from every judge. */
  weapon: boolean;
  /** Creative and Xtreme: a penalty (illegal technique, time, etc.) means a 0 from the center judge. */
  penaltyStyle: boolean;
}

/** All eight ATA events, in the order the rules run them. */
export const EVENTS: readonly EventInfo[] = [
  { kind: 'trad-forms', name: 'Traditional Forms', family: 'forms', weapon: false, penaltyStyle: false },
  { kind: 'trad-weapons', name: 'Traditional Weapons', family: 'forms', weapon: true, penaltyStyle: false },
  { kind: 'combat-weapons', name: 'Combat Weapons Sparring', family: 'sparring', weapon: true, penaltyStyle: false },
  { kind: 'point-sparring', name: 'Traditional Point Sparring', family: 'sparring', weapon: false, penaltyStyle: false },
  { kind: 'creative-forms', name: 'Creative Forms', family: 'forms', weapon: false, penaltyStyle: true },
  { kind: 'creative-weapons', name: 'Creative Weapons', family: 'forms', weapon: true, penaltyStyle: true },
  { kind: 'xtreme-forms', name: 'Xtreme Forms', family: 'forms', weapon: false, penaltyStyle: true },
  { kind: 'xtreme-weapons', name: 'Xtreme Weapons', family: 'forms', weapon: true, penaltyStyle: true },
];

export function eventInfo(kind: EventKind): EventInfo {
  const info = EVENTS.find((e) => e.kind === kind);
  if (!info) throw new Error(`Unknown event: ${kind}`);
  return info;
}

export type TournamentClass = 'AAA' | 'AA' | 'A+' | 'A' | 'B' | 'C';
export const TOURNAMENT_CLASSES: readonly TournamentClass[] = ['AAA', 'AA', 'A+', 'A', 'B', 'C'];

export const CLASS_LABEL: Record<TournamentClass, string> = {
  AAA: 'AAA, Super 20',
  AA: 'AA, Nationals',
  'A+': 'A+, HU Lee Classic and other A+ events',
  A: 'A, Regional',
  B: 'B, Regional',
  C: 'C, In-school',
};

/** Medal positions that earn awards and class points. */
export const AWARD_PLACES = 3;
