import { useState } from 'react';
import type { ByeTier } from '../engine';
import type { Db, Ring } from '../store/model';
import { addEntrant, removeEntrant, toggleMine, updateEntrant } from '../store/ops';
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
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');

  const onName = (v: string) => {
    setName(v);
    const match = db.competitors.find((c) => c.name.toLowerCase() === v.trim().toLowerCase());
    if (match && !school) setSchool(match.school);
  };

  const submit = () => {
    if (!name.trim()) return;
    addEntrant(tid, ring.id, name, school);
    setName('');
    setSchool('');
  };

  const mineOf = (competitorId?: string) => !!db.competitors.find((c) => c.id === competitorId)?.mine;

  return (
    <div className="card">
      <h2>Competitors ({ring.entrants.filter((e) => !e.scratched).length})</h2>

      {ring.entrants.length === 0 ? <div className="muted small">Add each competitor in the order they will perform.</div> : null}

      <div className="list">
        {ring.entrants.map((e, i) => (
          <div className="item" key={e.id} style={{ opacity: e.scratched ? 0.5 : 1 }}>
            <button className={`star ${mineOf(e.competitorId) ? 'on' : ''}`} aria-label="Mark as mine" onClick={() => toggleMine(tid, ring.id, e.id)}>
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
                    onChange={(ev) => updateEntrant(tid, ring.id, e.id, { byeTier: (ev.target.value || undefined) as ByeTier | undefined })}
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
          <div className="stack">
            <div className="row">
              <input
                className="input"
                placeholder="Competitor name"
                list="roster-names"
                value={name}
                autoCapitalize="words"
                onChange={(e) => onName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
              <datalist id="roster-names">
                {db.competitors.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div className="row">
              <input
                className="input"
                placeholder="School"
                value={school}
                autoCapitalize="words"
                onChange={(e) => setSchool(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
              <button className="btn primary" onClick={submit} disabled={!name.trim()}>
                Add
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="tiny muted" style={{ marginTop: 8 }}>
          The bracket is built. To change who is competing, redo the bracket first.
        </div>
      )}
    </div>
  );
}
