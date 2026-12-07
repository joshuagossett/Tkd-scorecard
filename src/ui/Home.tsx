import { useState } from 'react';
import { CLASS_LABEL, TOURNAMENT_CLASSES, type TournamentClass } from '../engine';
import type { Db } from '../store/model';
import { mutate, uid } from '../store/store';
import { liveRingsOn } from '../sync/config';
import { Chip, DateTile, Field, Sheet, formatDate, todayIso } from './common';
import { JoinSheet } from './live/JoinSheet';
import { go } from './router';

export function Home({ db }: { db: Db }) {
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const sorted = [...db.tournaments].sort((a, b) => b.date.localeCompare(a.date));
  const iphone = /iPhone|iPad/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  const [hint, setHint] = useState(() => {
    try {
      return localStorage.getItem('ata-hide-install-hint') !== '1';
    } catch {
      return true;
    }
  });

  return (
    <div className="page">
      {iphone && !standalone && hint ? (
        <div className="banner">
          <div className="strong">Put this on your home screen</div>
          <div className="small">In Safari, tap the Share button, then “Add to Home Screen”. It then opens like an app and works without Wi-Fi.</div>
          <button
            className="btn ghost"
            onClick={() => {
              try {
                localStorage.setItem('ata-hide-install-hint', '1');
              } catch {
                // storage blocked: the hint simply returns next time
              }
              setHint(false);
            }}
          >
            Got it
          </button>
        </div>
      ) : null}

      <button className="btn primary" onClick={() => setCreating(true)}>
        + New tournament
      </button>
      {liveRingsOn ? (
        <button className="btn" onClick={() => setJoining(true)}>
          Join a live ring
        </button>
      ) : null}

      {sorted.length === 0 ? (
        <div className="card center muted">
          <div className="strong" style={{ color: 'var(--ink)' }}>
            No tournaments yet
          </div>
          Start with the tournament you are at. Add each ring you are following, enter the competitors, and score as the judges call it.
        </div>
      ) : (
        <div className="card">
          <div className="list">
            {sorted.map((t) => (
              <div className="item tap" key={t.id} onClick={() => go(`/t/${t.id}`)}>
                <DateTile iso={t.date} />
                <div className="grow">
                  <div className="strong">{t.name}</div>
                  <div className="small muted">
                    {formatDate(t.date)}
                    {t.location ? `, ${t.location}` : ''}
                  </div>
                </div>
                <Chip tone="blue">Class {t.cls}</Chip>
                <span className="muted">›</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="row">
        <button className="btn grow" onClick={() => go('/competitors')}>
          Competitors ({db.competitors.length})
        </button>
        <button className="btn grow" onClick={() => go('/settings')}>
          Backup &amp; about
        </button>
      </div>

      {creating ? <NewTournament onClose={() => setCreating(false)} /> : null}
      {joining ? <JoinSheet onClose={() => setJoining(false)} /> : null}
    </div>
  );
}

function NewTournament({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayIso());
  const [location, setLocation] = useState('');
  const [cls, setCls] = useState<TournamentClass>('A');

  const create = () => {
    const id = uid();
    mutate((d) => {
      d.tournaments.push({ id, name: name.trim() || 'Tournament', date, location: location.trim(), cls, rings: [], createdAt: Date.now() });
    });
    onClose();
    go(`/t/${id}`);
  };

  return (
    <Sheet title="New tournament" onClose={onClose}>
      <Field label="Name">
        <input className="input" autoFocus placeholder="2026 HU Lee Classic" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Date">
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Location">
        <input className="input" placeholder="Little Rock, AR" value={location} onChange={(e) => setLocation(e.target.value)} />
      </Field>
      <Field label="Tournament class" hint="Sets the points for 1st, 2nd and 3rd. The HU Lee Classic is Class A+.">
        <select className="input" value={cls} onChange={(e) => setCls(e.target.value as TournamentClass)}>
          {TOURNAMENT_CLASSES.map((c) => (
            <option key={c} value={c}>
              {CLASS_LABEL[c]}
            </option>
          ))}
        </select>
      </Field>
      <button className="btn primary" onClick={create}>
        Create tournament
      </button>
    </Sheet>
  );
}
