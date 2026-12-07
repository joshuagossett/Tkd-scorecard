import type { Bracket, ByeTier, MatchEvent } from '../engine';
import type { EventKind, FormsPerformance, PointsTriple, RunoffState, TournamentClass } from '../engine';
import type { Claim, Role, ShareMode } from '../sync/room';
import type { WireEvent } from '../sync/wire';

/**
 * Data model. Every record has a stable id so Stage 2 (ring-code live sync) can merge records
 * from several phones: entities are keyed by id, and ring contents are plain data that can be
 * sent over the wire as they are.
 */

/** Saved roster, reused across tournaments. */
export interface Competitor {
  id: string;
  name: string;
  school: string;
  /** Marks "my" competitors so their results float to the top of the tournament summary. */
  mine?: boolean;
}

/** A competitor entered in one ring. */
export interface Entrant {
  id: string;
  name: string;
  school: string;
  /** Link back to the saved roster when picked from it. */
  competitorId?: string;
  /** Did not show. Not counted toward ring size. */
  scratched?: boolean;
  /** Champion dobok bye preference (sparring brackets). */
  byeTier?: ByeTier;
  titleYear?: number;
}

export interface EntrantPerformance extends FormsPerformance {
  /** Single or pointing ring: the form was incomplete (center judge 0). */
  incomplete?: boolean;
}

export interface RunoffRecord {
  state?: RunoffState;
  /** Order entered by hand when the run-off was seen at the ring but not voted on in the app. */
  manualOrder?: string[];
}

export interface Ring {
  id: string;
  /**
   * A ring created in the app holds all eight events: the eight records share one `groupId`.
   * Records made by the first version have no `groupId` and stand alone (see `groupIdOf`).
   */
  groupId?: string;
  event: EventKind;
  /** For example "Ring 4, Boys 8-9 Black Belt". */
  label: string;
  /** Short code for this ring (all events of a ring share it). Stage 2 uses it to join a ring from another phone. */
  code?: string;
  /** Plain-English division, for rings made from a spreadsheet. */
  division?: string;
  /** Where an imported ring came from (family and ring code in the sheet), so importing the same file again skips it. */
  sourceKey?: string;
  /** Champion divisions earn points. Recreational divisions do not. */
  earnsPoints: boolean;
  pointsOverride: PointsTriple | null;
  entrants: Entrant[];

  // Forms-style events
  performances: Record<string, EntrantPerformance>;
  runoffs: Record<string, RunoffRecord>;

  // Sparring events
  bracket: Bracket | null;
  matches: Record<string, MatchEvent[]>;

  createdAt: number;
  updatedAt: number;
}

export interface Tournament {
  id: string;
  name: string;
  /** ISO date, yyyy-mm-dd */
  date: string;
  location: string;
  cls: TournamentClass;
  rings: Ring[];
  createdAt: number;
}

/** Where one event of a shared ring stands against the online copy. */
export interface SharedEvent {
  rev: number;
  /** The online data as this phone last saw it. A local record that differs has changes still to send. */
  synced: string;
  claim: Claim;
  /** Another phone's version, held until the person here chooses between it and their own. */
  conflict?: { data: WireEvent; rev: number };
}

/** This phone's membership of one live ring. */
export interface Share {
  tid: string;
  gid: string;
  code: string;
  /** Secret that identifies this phone to the service. Left out of backups. */
  token: string;
  role: Role;
  mode: ShareMode;
  pin?: string;
  /** Full name and school -> the name used online. */
  aliases: Record<string, string>;
  events: Record<string, SharedEvent>;
  /** The ring was closed or expired online. */
  ended?: boolean;
}

export interface Db {
  version: 1;
  /** Random id for this phone. Stage 2 uses it to tell devices apart when merging. */
  deviceId: string;
  competitors: Competitor[];
  tournaments: Tournament[];
  shares?: Share[];
}
