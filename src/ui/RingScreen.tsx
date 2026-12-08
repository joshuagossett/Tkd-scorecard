import { useState } from 'react';
import { eventInfo, pointsTable, type PointsTriple } from '../engine';
import type { Db, Ring, Tournament } from '../store/model';
import { mutate } from '../store/store';
import { Banner, Field, Sheet } from './common';
import { FormsRing } from './FormsRing';
import { LiveBoard } from './live/LiveBoard';
import { LiveEventBar, canScore } from './live/LiveRing';
import { useMat } from './live/mat';
import { useWatch } from './live/Watch';
import { go } from './router';
import { SparRing } from './SparRing';
import { confirmDialog } from './confirm';

export function RingScreen({ db, tournament, ring }: { db: Db; tournament: Tournament; ring: Ring }) {
  const info = eventInfo(ring.event);
  const [editing, setEditing] = useState(false);
  const share = db.shares?.find((s) => s.tid === tournament.id && ring.id in s.events);
  const scoring = canScore(share, ring.id);
  const mat = useMat(share, ring.id);
  const watch = useWatch(share, tournament.rings);

  return (
    <div className="page">
      <div className="card">
        <div className="row spread">
          <div className="grow">
            <div className="strong" style={{ fontSize: 18 }}>
              {ring.label || 'Untitled ring'}
            </div>
            <div className="small muted">
              {tournament.name}, Class {tournament.cls}
              {ring.earnsPoints ? '' : ', recreational (no points)'}
            </div>
          </div>
          {scoring ? (
            <button className="btn small" onClick={() => setEditing(true)}>
              {ring.groupId ? 'Points' : 'Ring settings'}
            </button>
          ) : null}
        </div>
      </div>

      {share ? <LiveEventBar share={share} eventId={ring.id} /> : null}
      {watch.card}

      {!scoring ? (
        <LiveBoard db={db} tid={tournament.id} cls={tournament.cls} ring={ring} onMat={watch.shown} onWatch={watch.open} />
      ) : info.family === 'forms' ? (
        <FormsRing db={db} tid={tournament.id} cls={tournament.cls} ring={ring} mat={mat} />
      ) : (
        <SparRing db={db} tid={tournament.id} cls={tournament.cls} ring={ring} mat={mat} />
      )}
      {watch.sheet}

      {editing && scoring ? <RingSettings tournament={tournament} ring={ring} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function RingSettings({ tournament, ring, onClose }: { tournament: Tournament; ring: Ring; onClose: () => void }) {
  const [label, setLabel] = useState(ring.label);
  const [earns, setEarns] = useState(ring.earnsPoints);
  const normal = pointsTable(tournament.cls, ring.entrants.filter((e) => !e.scratched).length, { earnsPoints: true });
  const [override, setOverride] = useState<boolean>(!!ring.pointsOverride);
  const [pts, setPts] = useState<[string, string, string]>(() => {
    const base = ring.pointsOverride ?? normal;
    return [String(base[0]), String(base[1]), String(base[2])];
  });

  const save = () => {
    mutate((d) => {
      const r = d.tournaments.find((t) => t.id === tournament.id)?.rings.find((x) => x.id === ring.id);
      if (!r) return;
      r.label = label.trim();
      r.earnsPoints = earns;
      r.pointsOverride = override ? (pts.map((p) => Math.max(0, Math.round(Number(p) || 0))) as unknown as PointsTriple) : null;
      r.updatedAt = Date.now();
    });
    onClose();
  };

  const remove = async () => {
    if (!(await confirmDialog('Delete this ring and everything entered in it?', 'Delete ring'))) return;
    mutate((d) => {
      const t = d.tournaments.find((x) => x.id === tournament.id);
      if (t) t.rings = t.rings.filter((r) => r.id !== ring.id);
    });
    onClose();
    go(`/t/${tournament.id}`);
  };

  // A ring made with all eight events keeps its name and champion setting on the ring menu; here only the points.
  const grouped = !!ring.groupId;
  return (
    <Sheet title={grouped ? 'Points for this event' : 'Ring settings'} onClose={onClose}>
      {grouped ? null : (
        <>
          <Field label="Ring or division name" hint="For example: Ring 4, Boys 8-9 Black Belt">
            <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={earns} onChange={(e) => setEarns(e.target.checked)} />
            Champion division (earns class points)
          </label>
          <div className="tiny muted" style={{ marginTop: -6 }}>
            Recreational divisions do not earn championship points.
          </div>
        </>
      )}
      <label className="check">
        <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
        Set the points by hand for this ring
      </label>
      {override ? (
        <>
          <div className="row">
            {['1st', '2nd', '3rd'].map((label2, i) => (
              <Field key={label2} label={label2}>
                <input
                  className="input"
                  inputMode="numeric"
                  value={pts[i]}
                  onChange={(e) => setPts((p) => p.map((x, k) => (k === i ? e.target.value : x)) as [string, string, string])}
                />
              </Field>
            ))}
          </div>
          <Banner>Use this when a ring is too small for normal points, or when headquarters tells you different points.</Banner>
        </>
      ) : null}
      <button className="btn primary" onClick={save}>
        Save
      </button>
      {grouped ? null : (
        <button className="btn danger" onClick={remove}>
          Delete ring
        </button>
      )}
    </Sheet>
  );
}
