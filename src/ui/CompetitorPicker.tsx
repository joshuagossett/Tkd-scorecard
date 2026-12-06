import { useState } from 'react';
import { eventInfo } from '../engine';
import type { Db, Ring } from '../store/model';
import { addEntrants, addToRoster, isEntered } from '../store/ops';
import { Chip, Field, Sheet } from './common';

interface Props {
  db: Db;
  tid: string;
  ring: Ring;
  onClose: () => void;
}

/**
 * Pick everyone who is competing in this event from the saved competitors, then add them all at once.
 * They are entered in the order they were checked, which is the order they will perform.
 */
export function CompetitorPicker({ db, tid, ring, onClose }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [showNew, setShowNew] = useState(db.competitors.length === 0);
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');

  const q = query.trim().toLowerCase();
  const people = [...db.competitors]
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.school.toLowerCase().includes(q))
    .sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || a.name.localeCompare(b.name));

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const addNew = () => {
    const id = addToRoster(name, school);
    if (!id) return;
    const comp = db.competitors.find((c) => c.id === id);
    // someone already in this event is saved but not selected again
    if (!(comp && isEntered(ring, comp))) setSelected((s) => (s.includes(id) ? s : [...s, id]));
    setName('');
    setSchool('');
    setQuery('');
    setShowNew(false);
  };

  const add = () => {
    addEntrants(tid, ring.id, selected);
    onClose();
  };

  const n = selected.length;
  return (
    <Sheet
      title={`Add to ${eventInfo(ring.event).name}`}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={add} disabled={n === 0}>
          {n === 0 ? 'Check the competitors to add' : `Add ${n} competitor${n === 1 ? '' : 's'}`}
        </button>
      }
    >
      <div className="small muted">Check everyone competing in this event. They are added in the order you check them.</div>

      {db.competitors.length > 0 ? (
        <input className="input" type="search" placeholder="Search by name or school" value={query} onChange={(e) => setQuery(e.target.value)} />
      ) : null}

      {showNew ? (
        <div className="card flat">
          <div className="strong">New competitor</div>
          <Field label="Name">
            <input className="input" value={name} autoCapitalize="words" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addNew()} />
          </Field>
          <Field label="School">
            <input className="input" value={school} autoCapitalize="words" onChange={(e) => setSchool(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addNew()} />
          </Field>
          <div className="row">
            <button className="btn primary grow" onClick={addNew} disabled={!name.trim()}>
              Add to list and check
            </button>
            {db.competitors.length > 0 ? (
              <button className="btn" onClick={() => setShowNew(false)}>
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => setShowNew(true)}>
          + New competitor
        </button>
      )}

      {db.competitors.length === 0 ? (
        <div className="muted small">No saved competitors yet. Add the first one above. Everyone you add is saved here for every event and tournament.</div>
      ) : people.length === 0 ? (
        <div className="muted small">Nobody matches that search.</div>
      ) : (
        <div className="list">
          {people.map((c) => {
            const already = isEntered(ring, c);
            const order = selected.indexOf(c.id) + 1;
            return (
              <label className="item pick" key={c.id} style={{ opacity: already ? 0.6 : 1 }}>
                <input type="checkbox" checked={already || order > 0} disabled={already} onChange={() => toggle(c.id)} />
                <div className="grow">
                  <div className="strong">
                    {c.mine ? <span className="gold">★ </span> : null}
                    {c.name}
                  </div>
                  <div className="small muted">{c.school || 'No school entered'}</div>
                </div>
                {already ? <Chip>Added</Chip> : order > 0 ? <span className="order">{order}</span> : null}
              </label>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
