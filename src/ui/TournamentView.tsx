import { Suspense, lazy, useState } from 'react';
import { CLASS_LABEL, TOURNAMENT_CLASSES, eventInfo, type TournamentClass } from '../engine';
import { ordinal, ringOutcomes, ringStatus } from '../store/derive';
import type { Db, Tournament } from '../store/model';
import { groupsOf, mutate, newRingGroup } from '../store/store';
import { Chip, Field, Sheet, formatDate } from './common';
import { go } from './router';
import { confirmDialog } from './confirm';

// The spreadsheet reader is only loaded when it is used.
const ImportSheet = lazy(() => import('./ImportSheet').then((m) => ({ default: m.ImportSheet })));

export function TournamentView({ db, tournament: t }: { db: Db; tournament: Tournament }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const mineIds = new Set(db.competitors.filter((c) => c.mine).map((c) => c.id));
  const mine: { key: string; name: string; ring: string; event: string; place: number | null; points: number; final: boolean; rid: string }[] = [];
  for (const ring of t.rings) {
    if (!ring.entrants.some((e) => e.competitorId && mineIds.has(e.competitorId) && !e.scratched)) continue;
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

  const groups = groupsOf(t);
  const q = query.trim().toLowerCase();
  const matches = (g: (typeof groups)[number]) => {
    const first = g.rings[0];
    return (
      g.label.toLowerCase().includes(q) ||
      (first.division ?? '').toLowerCase().includes(q) ||
      (first.code ?? '').toLowerCase() === q ||
      g.rings.some((r) => r.entrants.some((e) => e.name.toLowerCase().includes(q)))
    );
  };
  const filtered = q ? groups.filter(matches) : groups;
  const visible = q || showAll ? filtered : filtered.slice(0, 100);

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
                    {m.event}, {m.ring}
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

      {groups.length > 0 ? (
        <div className="card">
          <h2>Rings</h2>
          {groups.length > 6 ? (
            <input
              className="input"
              type="search"
              placeholder="Search by competitor, ring number or code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ marginBottom: 8 }}
            />
          ) : null}
          {filtered.length === 0 ? <div className="muted small">No ring matches that search.</div> : null}
          <div className="list">
            {visible.map((g) => {
              const withPeople = g.rings.filter((r) => r.entrants.some((e) => !e.scratched));
              const finals = withPeople.filter((r) => ringStatus(r, t.cls).tone === 'good').length;
              const only = g.rings.length === 1 ? g.rings[0] : null;
              return (
                <div className="item tap" key={g.gid} onClick={() => go(`/t/${t.id}/g/${g.gid}`)}>
                  <div className="grow">
                    <div className="strong">
                      {g.label || 'Untitled ring'}
                      {db.shares?.some((s) => !s.ended && s.tid === t.id && g.rings.some((r) => r.id in s.events)) ? <> <Chip tone="blue">Live</Chip></> : null}
                    </div>
                    {g.rings[0].division ? <div className="small muted">{g.rings[0].division}</div> : null}
                    <div className="small muted">
                      {only ? `${eventInfo(only.event).name} only, ` : ''}
                      {withPeople.length === 0
                        ? 'No competitors yet'
                        : `${withPeople.length} of ${g.rings.length} event${g.rings.length === 1 ? '' : 's'} with competitors`}
                      {g.rings.some((r) => !r.earnsPoints) ? ', no points' : ''}
                    </div>
                  </div>
                  {withPeople.length === 0 ? (
                    <Chip>Empty</Chip>
                  ) : finals === withPeople.length ? (
                    <Chip tone="good">Final</Chip>
                  ) : (
                    <Chip tone="warn">{finals} of {withPeople.length} final</Chip>
                  )}
                  <span className="muted">›</span>
                </div>
              );
            })}
          </div>
          {!q && !showAll && filtered.length > visible.length ? (
            <button className="btn" style={{ marginTop: 8, width: '100%' }} onClick={() => setShowAll(true)}>
              Show all {filtered.length} rings
            </button>
          ) : null}
        </div>
      ) : (
        <div className="card center muted">
          No rings yet. Add a ring, for example "Ring 4, Boys 8-9 Black Belt". It comes with all eight events. Open an event, then check the competitors in it. Or import the registration spreadsheet to create the rings for you.
        </div>
      )}

      <button className="btn primary" onClick={() => setAdding(true)}>
        + Add a ring
      </button>
      <button className="btn" onClick={() => setImporting(true)}>
        Import from a spreadsheet
      </button>

      {adding ? <AddRing tournament={t} onClose={() => setAdding(false)} /> : null}
      {editing ? <EditTournament tournament={t} onClose={() => setEditing(false)} /> : null}
      {importing ? (
        <Suspense fallback={null}>
          <ImportSheet tournament={t} onClose={() => setImporting(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}

function AddRing({ tournament, onClose }: { tournament: Tournament; onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [champion, setChampion] = useState(true);
  const create = () => {
    const rings = newRingGroup(label.trim(), champion);
    mutate((d) => {
      d.tournaments.find((t) => t.id === tournament.id)?.rings.push(...rings);
    });
    onClose();
    go(`/t/${tournament.id}/g/${rings[0].groupId}`);
  };
  return (
    <Sheet title="New ring" onClose={onClose}>
      <Field label="Ring or division name" hint="For example: Ring 4, Boys 8-9 Black Belt. All eight events are added to it.">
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
