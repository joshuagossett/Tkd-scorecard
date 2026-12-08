/** The scorekeeper's side: saying what is on the mat so that people watching can follow it. */
import type { Share } from '../../store/model';
import type { Watching } from '../../sync/client';
import { syncFor, useLive } from '../../sync/manager';
import type { Now } from '../../sync/room';

export interface Mat {
  now: Watching | null;
  set: (now: Now | null) => void;
}

/** Null unless this phone is the scorekeeper of this event in a ring with one scorekeeper. */
export function useMat(share: Share | undefined, eventId: string): Mat | null {
  const live = useLive(share?.code ?? '');
  if (!share || share.ended || share.mode !== 'official' || share.role === 'viewer' || share.events[eventId]?.claim !== 'me') return null;
  return { now: live.now, set: (now) => syncFor(share.code)?.setNow(now) };
}
