import { useState } from 'react';
import type { Competitor, Db } from '../store/model';
import { mutate, uid } from '../store/store';
import { Field, Sheet } from './common';
import { confirmDialog } from './confirm';

export function Competitors({ db }: { db: Db }) {
  const [editing, setEditing] = useState<Competitor | 'new' | null>(null);
  const sorted = [...db.competitors].sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || a.name.localeCompare(b.name));

  return (
    <div className="page">
      <div className="banner">
        Competitors you enter in any ring are saved here so you do not retype them. Star yours (★) and their results gather at the top of each tournament.
      </div>
      <button className="btn primary" onClick={() => setEditing('new')}>
        + Add a competitor
      </button>
      {sorted.length === 0 ? (
        <div className="card center muted">No saved competitors yet.</div>
      ) : (
        <div className="card">
          <div className="list">
            {sorted.map((c) => (
              <div className="item" key={c.id}>
                <button
                  className={`star ${c.mine ? 'on' : ''}`}
                  aria-label="Mark as mine"
                  onClick={() =>
                    mutate((d) => {
                      const x = d.competitors.find((y) => y.id === c.id);
                      if (x) x.mine = !x.mine;
                    })
                  }
                >
                  ★
                </button>
                <div className="grow">
                  <div className="strong">{c.name}</div>
                  <div className="small muted">{c.school || 'No school'}</div>
                </div>
                <button className="btn small" onClick={() => setEditing(c)}>
                  Edit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {editing ? <EditCompetitor competitor={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function EditCompetitor({ competitor, onClose }: { competitor: Competitor | null; onClose: () => void }) {
  const [name, setName] = useState(competitor?.name ?? '');
  const [school, setSchool] = useState(competitor?.school ?? '');

  const save = () => {
    if (!name.trim()) return;
    mutate((d) => {
      if (competitor) {
        const c = d.competitors.find((x) => x.id === competitor.id);
        if (c) Object.assign(c, { name: name.trim(), school: school.trim() });
        // keep ring entries in step with a corrected spelling
        for (const t of d.tournaments)
          for (const r of t.rings)
            for (const e of r.entrants) if (e.competitorId === competitor.id) Object.assign(e, { name: name.trim(), school: school.trim() });
      } else {
        d.competitors.push({ id: uid(), name: name.trim(), school: school.trim() });
      }
    });
    onClose();
  };

  const remove = async () => {
    if (!competitor) return;
    if (!(await confirmDialog(`Remove ${competitor.name} from the saved list? Their entries in past tournaments stay.`, 'Remove'))) return;
    mutate((d) => {
      d.competitors = d.competitors.filter((c) => c.id !== competitor.id);
    });
    onClose();
  };

  return (
    <Sheet title={competitor ? 'Edit competitor' : 'New competitor'} onClose={onClose}>
      <Field label="Name">
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="School">
        <input className="input" value={school} onChange={(e) => setSchool(e.target.value)} />
      </Field>
      <button className="btn primary" onClick={save} disabled={!name.trim()}>
        Save
      </button>
      {competitor ? (
        <button className="btn danger" onClick={remove}>
          Remove from saved list
        </button>
      ) : null}
    </Sheet>
  );
}
