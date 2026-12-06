import { useState } from 'react';
import type { ByeTier } from '../engine';
import type { Db, Ring } from '../store/model';
import { removeEntrant, toggleMine, updateEntrant } from '../store/ops';
import { CompetitorPicker } from './CompetitorPicker';
import { confirmDialog } from './confirm';

interface Props {
  db: Db;
  tid: string;
  ring: Ring;
  /** Sparring: show champion-bye preference for each competitor. */
  showBye?: boolean;
  /** Sparring after the bracket is built: names can no longer be added or removed. */
  locked?: boolean;
}

export function EntrantsEditor({ db, tid, ring, showBye, locked }: Props) {
  const [picking, setPicking] = useState(false);
  // Closed by default so the list does not fill the page; open when the event has nobody yet.
  const [open, setOpen] = useState(ring.entrants.length === 0);
  const count = ring.entrants.filter((e) => !e.scratched).length;

  const mineOf = (competitorId?: string) => !!db.competitors.find((c) => c.id === competitorId)?.mine;

  return (
    <div className="card">
      <h2 style={{ margin: 0 }}>
        <button className="collapse" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span>Competitors ({count})</span>
          <span className="chev">{open ? 'Hide ▲' : 'Show ▼'}</span>
        </button>
      </h2>

      {open ? (
        <>
          {ring.entrants.length === 0 ? (
            <div className="muted small">No competitors in this event yet. Tap Add competitors, then check everyone who is competing.</div>
          ) : null}

          <div className="list">
            {ring.entrants.map((e, i) => (
              <div className="item" key={e.id} style={{ opacity: e.scratched ? 0.5 : 1 }}>
                <button
                  className={`star ${mineOf(e.competitorId) ? 'on' : ''}`}
                  aria-label="Mark as mine"
                  onClick={() => toggleMine(tid, ring.id, e.id)}
                >
                  ★
                </button>
                <div className="grow">
                  <div className="strong">
                    {i + 1}. {e.name} {e.scratched ? <span className="chip warn">Did not compete</span> : null}
                  </div>
                  <div className="small muted">{e.school || 'No school entered'}</div>
                  {showBye && !e.scratched ? (
                    <div className="row wrap" style={{ marginTop: 6 }}>
                      <select
                        className="input"
                        style={{ width: 'auto', minHeight: 36, padding: '2px 8px', fontSize: 14 }}
                        value={e.byeTier ?? ''}
                        disabled={locked}
                        onChange={(ev) =>
                          updateEntrant(tid, ring.id, e.id, { byeTier: (ev.target.value || undefined) as ByeTier | undefined })
                        }
                      >
                        <option value="">No champion bye</option>
                        <option value="world">World Champion</option>
                        <option value="district">District / Pan-Am Champion</option>
                        <option value="state">State Champion</option>
                      </select>
                      {e.byeTier === 'world' ? (
                        <input
                          className="input"
                          style={{ width: 96, minHeight: 36, padding: '2px 8px', fontSize: 14 }}
                          inputMode="numeric"
                          placeholder="Title year"
                          disabled={locked}
                          value={e.titleYear ?? ''}
                          onChange={(ev) => updateEntrant(tid, ring.id, e.id, { titleYear: Number(ev.target.value) || undefined })}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="stack" style={{ gap: 4 }}>
                  {!locked ? (
                    <>
                      <button className="btn small" onClick={() => updateEntrant(tid, ring.id, e.id, { scratched: !e.scratched })}>
                        {e.scratched ? 'Back in' : 'No show'}
                      </button>
                      <button
                        className="btn small danger"
                        onClick={async () => {
                          if (await confirmDialog(`Remove ${e.name} from this ring?`, 'Remove')) removeEntrant(tid, ring.id, e.id);
                        }}
                      >
                        Remove
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {!locked ? (
            <>
              <hr className="sep" />
              <button className="btn primary" onClick={() => setPicking(true)}>
                + Add competitors
              </button>
              {picking ? <CompetitorPicker db={db} tid={tid} ring={ring} onClose={() => setPicking(false)} /> : null}
            </>
          ) : (
            <div className="tiny muted" style={{ marginTop: 8 }}>
              The bracket is built. To change who is competing, redo the bracket first.
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
