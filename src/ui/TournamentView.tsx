import { useState } from 'react';
import { CLASS_LABEL, EVENTS, TOURNAMENT_CLASSES, eventInfo, type EventKind, type TournamentClass } from '../engine';
import { computeForms, computeSpar, ordinal, ringOutcomes } from '../store/derive';
import type { Db, Tournament } from '../store/model';
import { mutate, newRing } from '../store/store';
import { Chip, Field, Sheet, formatDate } from './common';
import { go } from './router';
import { confirmDialog } from './confirm';

export function TournamentView({ db, tournament: t }: { db: Db; tournament: Tournament }) {
  const [adding, setAdding] = useState<EventKind | null>(null);
  const [addPick, setAddPick] = useState(false);
  const [editing, setEditing] = useState(false);

  const mineIds = new Set(db.competitors.filter((c) => c.mine).map((c) => c.id));
  const mine: { key: string; name: string; ring: string; event: string; place: number | null; points: number; final: boolean; rid: string }[] = [];
  for (const ring of t.rings) {
    const outcomes = ringOutcomes(ring, t.cls);
    for (const e of ring.entrants) {
      if (e.competitorId && mineIds.has(e.competitorId) && !e.scratched) {
        const o = outcomes.get(e.id);
        mine.push({
          key: `${ring.id}-${e.id}`,
          name: e.name,
          ring: ring.label || 'Untitled ring',
          event: eventInfo(ring.event).name,
          place: o?.place ?? null,
          points: o?.points ?? 0,
          final: !!o?.final,
          rid: ring.id,
        });
      }
    }
  }
  const totalPoints = mine.filter((m) => m.final).reduce((s, m) => s + m.points, 0);

  const status = (ringId: string): { text: string; tone?: 'good' | 'warn' } => {
    const ring = t.rings.find((r) => r.id === ringId);
    if (!ring) return { text: '' };
    const n = ring.entrants.filter((e) => !e.scratched).length;
    if (n === 0) return { text: 'Empty' };
    if (eventInfo(ring.event).family === 'forms') {
      return computeForms(ring, t.cls).complete ? { text: 'Final', tone: 'good' } : { text: 'In progress', tone: 'warn' };
    }
    return computeSpar(ring, t.cls).complete ? { text: 'Final', tone: 'good' } : { text: ring.bracket ? 'In progress' : 'Set up', tone: 'warn' };
  };

  return (
    <div className="page">
      <div className="card">
        <div className="row spread">
          <div className="grow">
            <div className="strong" style={{ fontSize: 19 }}>
              {t.name}
            </div>
            <div className="small muted">{formatDate(t.date)}</div>
            {t.location ? <div className="small muted">{t.location}</div> : null}
          </div>
          <div className="stack" style={{ alignItems: 'flex-end', gap: 6 }}>
            <Chip tone="blue">Class {t.cls}</Chip>
            <button className="btn small" onClick={() => setEditing(true)}>
              Edit
            </button>
          </div>
        </div>
      </div>

      {mine.length > 0 ? (
        <div className="card">
          <div className="row spread">
            <h2 style={{ margin: 0 }}>My competitors</h2>
            <Chip tone="good">{totalPoints} pts</Chip>
          </div>
          <div className="list" style={{ marginTop: 6 }}>
            {mine.map((m) => (
              <div className="item tap" key={m.key} onClick={() => go(`/t/${t.id}/r/${m.rid}`)}>
                <div className="grow">
                  <div className="strong">{m.name}</div>
                  <div className="small muted">
                    {m.event} · {m.ring}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="strong">{m.place ? ordinal(m.place) : '–'}</div>
                  <div className="tiny muted">{m.final ? `${m.points} pts` : 'pending'}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {EVENTS.map((ev) => {
        const rings = t.rings.filter((r) => r.event === ev.kind);
        if (rings.length === 0) return null;
        return (
          <div className="card" key={ev.kind}>
            <h2>{ev.name}</h2>
            <div className="list">
              {rings.map((r) => {
                const st = status(r.id);
                return (
                  <div className="item tap" key={r.id} onClick={() => go(`/t/${t.id}/r/${r.id}`)}>
                    <div className="grow">
                      <div className="strong">{r.label || 'Untitled ring'}</div>
                      <div className="small muted">
                        {r.entrants.filter((e) => !e.scratched).length} competitors
                        {r.earnsPoints ? '' : ' · recreational'}
                      </div>
                    </div>
                    <Chip tone={st.tone}>{st.text}</Chip>
                    <span className="muted">›</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {t.rings.length === 0 ? (
        <div className="card center muted">
          No rings yet. Add the event you are watching, for example Traditional Forms, then enter the competitors in that ring.
        </div>
      ) : null}

      <button className="btn primary" onClick={() => setAddPick(true)}>
        + Add a ring or division
      </button>

      {addPick ? (
        <Sheet title="Which event?" onClose={() => setAddPick(false)}>
          <div className="stack">
            {EVENTS.map((ev) => (
              <button
                key={ev.kind}
                className="btn"
                onClick={() => {
                  setAddPick(false);
                  setAdding(ev.kind);
                }}
              >
                {ev.name}
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}

      {adding ? <AddRing tournament={t} event={adding} onClose={() => setAdding(null)} /> : null}
      {editing ? <EditTournament tournament={t} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function AddRing({ tournament, event, onClose }: { tournament: Tournament; event: EventKind; onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [champion, setChampion] = useState(true);
  const create = () => {
    const ring = newRing(event, label.trim());
    ring.earnsPoints = champion;
    mutate((d) => {
      d.tournaments.find((t) => t.id === tournament.id)?.rings.push(ring);
    });
    onClose();
    go(`/t/${tournament.id}/r/${ring.id}`);
  };
  return (
    <Sheet title={eventInfo(event).name} onClose={onClose}>
      <Field label="Ring or division name" hint="For example: Ring 4, Boys 8-9 Black Belt">
        <input className="input" autoFocus value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={champion} onChange={(e) => setChampion(e.target.checked)} />
        Champion division (earns class points)
      </label>
      <button className="btn primary" onClick={create}>
        Create ring
      </button>
    </Sheet>
  );
}

function EditTournament({ tournament, onClose }: { tournament: Tournament; onClose: () => void }) {
  const [name, setName] = useState(tournament.name);
  const [date, setDate] = useState(tournament.date);
  const [location, setLocation] = useState(tournament.location);
  const [cls, setCls] = useState<TournamentClass>(tournament.cls);

  const save = () => {
    mutate((d) => {
      const t = d.tournaments.find((x) => x.id === tournament.id);
      if (t) Object.assign(t, { name: name.trim() || t.name, date, location: location.trim(), cls });
    });
    onClose();
  };
  const remove = async () => {
    if (!(await confirmDialog('Delete this tournament and all of its rings?', 'Delete tournament'))) return;
    mutate((d) => {
      d.tournaments = d.tournaments.filter((t) => t.id !== tournament.id);
    });
    onClose();
    go('/');
  };

  return (
    <Sheet title="Edit tournament" onClose={onClose}>
      <Field label="Name">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Date">
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Location">
        <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
      </Field>
      <Field label="Tournament class" hint="Sets the points for 1st, 2nd and 3rd.">
        <select className="input" value={cls} onChange={(e) => setCls(e.target.value as TournamentClass)}>
          {TOURNAMENT_CLASSES.map((c) => (
            <option key={c} value={c}>
              {CLASS_LABEL[c]}
            </option>
          ))}
        </select>
      </Field>
      <button className="btn primary" onClick={save}>
        Save
      </button>
      <button className="btn danger" onClick={remove}>
        Delete tournament
      </button>
    </Sheet>
  );
}
