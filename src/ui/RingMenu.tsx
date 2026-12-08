import { useEffect, useState } from 'react';
import { EVENTS } from '../engine';
import { ringStatus, activeEntrants } from '../store/derive';
import type { Db, Tournament } from '../store/model';
import { randomizable, randomizeRing, type RandomizeReport } from '../store/ops';
import { addMissingEvents, ensureRingCode, mutate, ringsInGroup } from '../store/store';
import { liveRingsOn } from '../sync/config';
import { Banner, Chip, Field, Sheet } from './common';
import { LiveCard } from './live/LiveRing';
import { useWatch } from './live/Watch';
import { ShareSheet } from './live/ShareSheet';
import { go } from './router';
import { confirmDialog } from './confirm';

/** The main menu of one ring: its eight events. Tap an event to add its competitors and score it. */
export function RingMenu({ db, tournament: t, gid }: { db: Db; tournament: Tournament; gid: string }) {
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [report, setReport] = useState<RandomizeReport | null>(null);
  const rings = ringsInGroup(t, gid);
  const first = rings[0];
  const watch = useWatch(db.shares?.find((s) => s.tid === t.id && rings.some((r) => r.id in s.events)), rings);
  useEffect(() => {
    ensureRingCode(t.id, gid);
  }, [t.id, gid]);
  if (!first) return null;

  const share = db.shares?.find((s) => s.tid === t.id && rings.some((r) => r.id in s.events));
  const shared = !!share && !share.ended;
  // In a live ring, only the sharer may reorder, and only while nobody else is scoring.
  const mayReorder = !shared || (share.role === 'host' && Object.values(share.events).every((e) => e.claim !== 'other'));

  // Only rings made by the first version are missing events. Rings from a spreadsheet hold just the four events of their kind.
  const legacy = rings.some((r) => !r.groupId);
  const missing = legacy ? EVENTS.filter((ev) => !rings.some((r) => r.event === ev.kind)) : [];

  const shufflable = randomizable(rings);
  const toShuffle = shufflable.filter((x) => !x.locked).length;
  const randomize = async () => {
    const scored = shufflable.length - toShuffle;
    const message =
      `Mix up the order of competitors in ${toShuffle === 1 ? '1 event' : `${toShuffle} events`}? This replaces the order you set.` +
      (scored > 0 ? ` ${scored === 1 ? '1 event already has scores and is' : `${scored} events already have scores and are`} left as it is.` : '');
    if (!(await confirmDialog(message, 'Randomize'))) return;
    setReport(randomizeRing(t.id, gid));
  };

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
          {shared ? null : (
            <button className="btn small" onClick={() => setEditing(true)}>
              Ring settings
            </button>
          )}
        </div>
        {first.code && !liveRingsOn ? (
          <div className="ring-code">
            <span className="small muted">Ring code</span>
            <span className="code">{first.code}</span>
          </div>
        ) : null}
      </div>

      {watch.card}
      {share ? <LiveCard share={share} /> : null}
      {liveRingsOn && !share ? (
        <button className="btn primary block" onClick={() => setSharing(true)}>
          Share this ring live
        </button>
      ) : null}

      {mayReorder ? (
        <button className="btn block" disabled={toShuffle === 0} onClick={randomize}>
          Randomize competitors
        </button>
      ) : null}
      {mayReorder && toShuffle === 0 && !report ? <div className="small muted">Add at least two competitors to an event to randomize its order.</div> : null}
      {report ? <RandomizeResult report={report} /> : null}

      <div className="card">
        <h2>Events</h2>
        <div className="small muted">
          {shared && share.role === 'viewer' ? 'Pick an event to see it live.' : 'Pick an event to add its competitors and score it, then come back here for the next one.'}
        </div>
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
                  <div className="small muted">
                    {n === 1 ? '1 competitor' : `${n} competitors`}
                    {shared && share.mode === 'parents' && share.events[r.id]?.claim === 'me' ? ', you are scoring' : ''}
                    {shared && share.mode === 'parents' && share.events[r.id]?.claim === 'other' ? ', another phone is scoring' : ''}
                  </div>
                </div>
                {watch.shown?.ring.id === r.id ? <Chip tone="red">● {watch.shown.heading}</Chip> : <Chip tone={st.tone}>{st.text}</Chip>}
                <span className="muted">›</span>
              </div>
            );
          })}
        </div>
      </div>

      {missing.length > 0 && !shared ? (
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
      {sharing ? <ShareSheet tid={t.id} gid={gid} onClose={() => setSharing(false)} /> : null}
      {watch.sheet}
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


function RandomizeResult({ report }: { report: RandomizeReport }) {
  const events = report.shuffled === 1 ? '1 event' : `${report.shuffled} events`;
  return (
    <Banner tone={report.clashes.length > 0 ? 'warn' : 'good'}>
      <div className="strong">Randomized {events}.</div>
      {report.clashes.length === 0 ? (
        <div>Nobody is in the first three of more than one traditional event or more than one creative/extreme event.</div>
      ) : (
        <>
          <div>There are not enough competitors to keep everyone apart. These people are in the first three of more than one event:</div>
          <ul className="plain">
            {report.clashes.map((c) => (
              <li key={`${c.name}|${c.group}`}>
                {c.name}: {c.events.join(' and ')}
              </li>
            ))}
          </ul>
        </>
      )}
      {report.locked.length > 0 ? <div>Left as it was because it already has scores: {report.locked.join(', ')}.</div> : null}
    </Banner>
  );
}
