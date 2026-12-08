/** Asks the scorekeeper before another phone takes over, on whatever screen they are on. */
import { useEffect, useState } from 'react';
import { eventInfo } from '../../engine';
import type { Db, Share } from '../../store/model';
import type { Asking } from '../../sync/client';
import { syncFor, useLive } from '../../sync/manager';
import { Sheet } from '../common';
import { useTick } from './Watch';

export function AskHost({ db }: { db: Db }) {
  return (
    <>
      {(db.shares ?? [])
        .filter((s) => !s.ended)
        .map((s) => (
          <AskFor key={s.code} db={db} share={s} />
        ))}
    </>
  );
}

function AskFor({ db, share }: { db: Db; share: Share }) {
  const { asking } = useLive(share.code);
  return asking ? <Question key={`${asking.from}:${asking.until}`} db={db} share={share} asking={asking} /> : null;
}

function Question({ db, share, asking }: { db: Db; share: Share; asking: Asking }) {
  // The buttons wake up a moment late, so a tap meant for the score underneath does not answer.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 700);
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      // vibration is a bonus, not required
    }
    return () => clearTimeout(t);
  }, []);
  const seconds = Math.max(0, Math.ceil((asking.until - Date.now()) / 1000));
  useTick(seconds > 0);

  const ring = db.tournaments.find((t) => t.id === share.tid)?.rings.find((r) => r.id === (asking.eventId ?? Object.keys(share.events)[0]));
  const what = asking.eventId && ring ? eventInfo(ring.event).name : ring?.label || 'this ring';
  const answer = (ok: boolean) => ready && syncFor(share.code)?.answer(ok);

  return (
    <Sheet title="Hand over scoring?" onClose={() => answer(false)}>
      <div>
        Another phone is asking to take over scoring <strong>{what}</strong>.
      </div>
      <div className="small muted">
        {seconds > 0 ? `If you do not answer, they can take over in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.` : 'They can now take over without your answer.'}
      </div>
      <button className="btn primary" disabled={!ready} onClick={() => answer(false)}>
        Keep scoring
      </button>
      <button className="btn" disabled={!ready} onClick={() => answer(true)}>
        OK, hand it over
      </button>
    </Sheet>
  );
}
