import { useEffect, useState } from 'react';
import { EVENTS } from '../engine';
import { ringStatus, activeEntrants } from '../store/derive';
import type { Tournament } from '../store/model';
import { addMissingEvents, ensureRingCode, mutate, ringsInGroup } from '../store/store';
import { Banner, Chip, Field, Sheet } from './common';
import { go } from './router';
import { confirmDialog } from './confirm';

/** The main menu of one ring: its eight events. Tap an event to add its competitors and score it. */
export function RingMenu({ tournament: t, gid }: { tournament: Tournament; gid: string }) {
  const [editing, setEditing] = useState(false);
  const rings = ringsInGroup(t, gid);
  const first = rings[0];
  useEffect(() => {
    ensureRingCode(t.id, gid);
  }, [t.id, gid]);
  if (!first) return null;

  // Only rings made by the first version are missing events. Rings from a spreadsheet hold just the four events of their kind.
  const legacy = rings.some((r) => !r.groupId);
  const missing = legacy ? EVENTS.filter((ev) => !rings.some((r) => r.event === ev.kind)) : [];

  return (
    <div className="page">
      <div className="card">
        <div className="row spread">
          <div className="grow">
            <div className="strong" style={{ fontSize: 18 }}>
              {first.label || 'Untitled ring'}
            </div>
            {first.division ? <div className="small muted">{first.division}</div> : null}
            <div className="small muted">
              {t.name}, Class {t.cls}
              {first.earnsPoints ? '' : ', no points'}
            </div>
          </div>
          <button className="btn small" onClick={() => setEditing(true)}>
            Ring settings
          </button>
        </div>
        {first.code ? (
          <div className="ring-code">
            <span className="small muted">Ring code</span>
            <span className="code">{first.code}</span>
          </div>
        ) : null}
      </div>

      <div className="card">
        <h2>Events</h2>
        <div className="small muted">Pick an event to add its competitors and score it, then come back here for the next one.</div>
        <div className="list" style={{ marginTop: 6 }}>
          {EVENTS.map((ev) => {
            const r = rings.find((x) => x.event === ev.kind);
            if (!r) return null;
            const st = ringStatus(r, t.cls);
            const n = activeEntrants(r).length;
            return (
              <div className={`item tap fam ${ev.family}`} key={r.id} onClick={() => go(`/t/${t.id}/r/${r.id}`)}>
                <div className="grow">
                  <div className="strong">{ev.name}</div>
                  <div className="small muted">{n === 1 ? '1 competitor' : `${n} competitors`}</div>
                </div>
                <Chip tone={st.tone}>{st.text}</Chip>
                <span className="muted">›</span>
              </div>
            );
          })}
        </div>
      </div>

      {missing.length > 0 ? (
        <div className="card">
          <Banner tone="warn">
            This ring was made before every ring held all eight events. {missing.length === 1 ? 'One event is' : `${missing.length} events are`} missing.
          </Banner>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => addMissingEvents(t.id, gid)}>
            Add the missing events
          </button>
        </div>
      ) : null}

      {editing ? <RingGroupSettings tournament={t} gid={gid} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function RingGroupSettings({ tournament, gid, onClose }: { tournament: Tournament; gid: string; onClose: () => void }) {
  const first = ringsInGroup(tournament, gid)[0];
  const [label, setLabel] = useState(first?.label ?? '');
  const [earns, setEarns] = useState(first?.earnsPoints ?? true);

  const save = () => {
    mutate((d) => {
      const t = d.tournaments.find((x) => x.id === tournament.id);
      if (!t) return;
      for (const r of ringsInGroup(t, gid)) {
        r.label = label.trim();
        r.earnsPoints = earns;
        r.updatedAt = Date.now();
      }
    });
    onClose();
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this ring and everything entered in all of its events?', 'Delete ring'))) return;
    mutate((d) => {
      const t = d.tournaments.find((x) => x.id === tournament.id);
      if (t) t.rings = t.rings.filter((r) => (r.groupId ?? r.id) !== gid);
    });
    onClose();
    go(`/t/${tournament.id}`);
  };

  return (
    <Sheet title="Ring settings" onClose={onClose}>
      <Field label="Ring or division name" hint="For example: Ring 4, Boys 8-9 Black Belt">
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={earns} onChange={(e) => setEarns(e.target.checked)} />
        Champion division (earns class points)
      </label>
      <div className="tiny muted" style={{ marginTop: -6 }}>
        Recreational divisions do not earn championship points. This applies to every event in the ring.
      </div>
      <button className="btn primary" onClick={save}>
        Save
      </button>
      <button className="btn danger" onClick={remove}>
        Delete ring
      </button>
    </Sheet>
  );
}
