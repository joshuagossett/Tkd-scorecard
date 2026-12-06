import type { TournamentClass } from './types';

/** Placement points (1st, 2nd, 3rd) by tournament class, from the 2026-27 ATA Tournament Rules. */
export const CLASS_POINTS: Record<TournamentClass, readonly [number, number, number]> = {
  AAA: [20, 15, 10],
  AA: [15, 10, 8],
  'A+': [12, 8, 4],
  A: [8, 5, 2], // rules marked "[CONFIRM]": full points regardless of ring size
  B: [5, 3, 1],
  C: [3, 2, 1], // divisions of 5 or more; see CLASS_C_SMALL_RING
};

/** Class C only: reduced points for divisions with fewer than 5 competitors. */
export const CLASS_C_SMALL_RING: Record<number, readonly [number, number, number]> = {
  4: [2, 1, 0],
  3: [1, 0, 0],
  2: [0, 0, 0],
  1: [0, 0, 0],
};

export type PointsTriple = readonly [number, number, number];

export interface PointsOptions {
  /** Hand-entered 1st/2nd/3rd points for this ring (for example a ring too small for normal points). */
  override?: PointsTriple | null;
  /** Recreational divisions do not earn championship points. */
  earnsPoints?: boolean;
}

/** The (1st, 2nd, 3rd) points for a ring of `ringSize` competitors at a tournament of class `cls`. */
export function pointsTable(cls: TournamentClass, ringSize: number, opts: PointsOptions = {}): PointsTriple {
  if (opts.earnsPoints === false) return [0, 0, 0];
  if (opts.override) return opts.override;
  if (cls === 'C') {
    if (ringSize >= 5) return CLASS_POINTS.C;
    return CLASS_C_SMALL_RING[Math.max(0, ringSize)] ?? [0, 0, 0];
  }
  return CLASS_POINTS[cls];
}

/** Points earned for a final place (1-3). Anything else earns 0. */
export function pointsFor(
  cls: TournamentClass,
  place: number | null | undefined,
  ringSize: number,
  opts: PointsOptions = {},
): number {
  if (place == null || place < 1 || place > 3) return 0;
  return pointsTable(cls, ringSize, opts)[place - 1];
}
