import { useRef, useState } from 'react';
import { exportJson, importJson, replaceDb, getDb } from '../store/store';
import { liveRingsOn } from '../sync/config';
import { Banner, downloadText } from './common';
import { confirmDialog } from './confirm';

export function Settings() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ tone?: 'good' | 'warn'; text: string } | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      if (!(await confirmDialog('Replace everything in the app with this backup?', 'Restore'))) return;
      importJson(text);
      setMsg({ tone: 'good', text: 'Backup restored.' });
    } catch (e) {
      setMsg({ tone: 'warn', text: e instanceof Error ? e.message : 'Could not read that file.' });
    }
  };

  const db = getDb();

  return (
    <div className="page">
      <div className="card">
        <h2>Backup</h2>
        <div className="small muted">
          {liveRingsOn ? 'Everything is saved on this phone; only a ring you share or join goes online.' : 'Everything lives on this phone.'} Save a backup file now and then (and before you clear Safari data or switch phones). Restoring replaces what is in the app.
        </div>
        <div className="row wrap" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => downloadText(`tkd-scorecard-backup-${new Date().toISOString().slice(0, 10)}.json`, exportJson())}>
            Save backup
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Restore backup
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        {msg ? (
          <div style={{ marginTop: 10 }}>
            <Banner tone={msg.tone}>{msg.text}</Banner>
          </div>
        ) : null}
        <div className="tiny muted" style={{ marginTop: 8 }}>
          {db.tournaments.length} tournament{db.tournaments.length === 1 ? '' : 's'}, {db.competitors.length} saved competitor{db.competitors.length === 1 ? '' : 's'}.
        </div>
      </div>

      <div className="card">
        <h2>About</h2>
        <div className="small">
          Follows the 2026-27 ATA Tournament Rules: 1-9 judge scores (center judge alone may give a 0 for an incomplete form), pointing in rings of two or three, run-offs for ties in rings of four or more, weapon-drop deductions, Class AAA / AA / A+ / A / B / C points, and point sparring and combat weapons brackets with byes.
        </div>
        <div className="small muted" style={{ marginTop: 8 }}>
          This is an unofficial parent and fan tool. Official results are always the ones posted by the tournament staff.
        </div>
      </div>

      <div className="card">
        <h2>Start over</h2>
        <div className="small muted">Erase every tournament and saved competitor from this phone.</div>
        <button
          className="btn danger"
          style={{ marginTop: 10 }}
          onClick={async () => {
            if (await confirmDialog('Erase everything in the app? This cannot be undone. Save a backup first if you might want it.', 'Erase everything')) {
              replaceDb({ version: 1, deviceId: db.deviceId, competitors: [], tournaments: [] });
              setMsg({ text: 'Everything erased.' });
            }
          }}
        >
          Erase everything
        </button>
      </div>
    </div>
  );
}
