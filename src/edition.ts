/**
 * One set of code, three apps. A build picks one with VITE_EDITION.
 * This file is also read by vite.config.ts, so it stays free of browser code.
 */
import type { ShareMode } from './sync/room';

export type EditionId = 'scorecard' | 'parents' | 'live';

export interface Edition {
  id: EditionId;
  name: string;
  /** For the header and under the home-screen icon. */
  shortName: string;
  /** Folder it is served from, under the live-ring service. '' is the original, on GitHub Pages. */
  path: string;
  /** How this version shares rings. null: it never goes online. */
  shareMode: ShareMode | null;
  /** Where it saves on the phone. Versions at the same web address must not share this. */
  storageKey: string;
  hintKey: string;
}

export const EDITIONS: Record<EditionId, Edition> = {
  scorecard: {
    id: 'scorecard',
    name: 'TKD Scorecard',
    shortName: 'TKD Scorecard',
    path: '',
    shareMode: null,
    storageKey: 'ata-scorekeeper/v1',
    hintKey: 'ata-hide-install-hint',
  },
  parents: {
    id: 'parents',
    name: 'TKD Scorecard Parents',
    shortName: 'TKD Parents',
    path: 'parents',
    shareMode: 'parents',
    storageKey: 'tkd-parents/v1',
    hintKey: 'tkd-parents/hide-install-hint',
  },
  live: {
    id: 'live',
    name: 'TKD Scorecard Live',
    shortName: 'TKD Live',
    path: 'live',
    shareMode: 'official',
    storageKey: 'tkd-live/v1',
    hintKey: 'tkd-live/hide-install-hint',
  },
};

export const editionFor = (id: unknown): Edition => (id === 'parents' || id === 'live' ? EDITIONS[id] : EDITIONS.scorecard);

/** The version made for rings shared this way. */
export const versionFor = (mode: ShareMode): Edition => (mode === 'official' ? EDITIONS.live : EDITIONS.parents);
