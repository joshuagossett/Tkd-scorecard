import { useEffect, useRef, useState } from 'react';
import {
  awardPoints,
  contactWarning,
  disqualify,
  droppedWeapon,
  endRegulation,
  noncontactWarning,
  replay,
  undoLast,
  type MatchState,
  type Side,
} from '../engine';
import type { Entrant, Ring } from '../store/model';
import { applyMatchEvents, sparModeFor } from '../store/ops';
import { mutateRing } from '../store/store';
import { Banner, Sheet } from './common';
import { Led } from './Led';
import type { Mat } from './live/mat';
import { Timer, readClock, type ClockReading } from './Timer';

interface Props {
  tid: string;
  ring: Ring;
  matchId: string;
  red: Entrant;
  white: Entrant;
  roundLabel: string;
  onClose: () => void;
  /** Set when people are watching: this match is then shown to them as the one on the mat. */
  mat: Mat | null;
}

export function MatchScorer({ tid, ring, matchId, red, white, roundLabel, onClose, mat }: Props) {
  const mode = sparModeFor(ring.event);
  const events = ring.matches[matchId] ?? [];
  const state: MatchState = replay(mode, events);
  const [menu, setMenu] = useState<Side | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const commit = (next: MatchState) => {
    setNotice(null);
    mutateRing(tid, ring.id, (r) => applyMatchEvents(r, matchId, next.events));
  };
  const attempt = (fn: () => MatchState) => {
    try {
      commit(fn());
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not work.');
    }
  };

  const done = !!state.winner;

  // Opening a match that is not yet decided puts it on the mat. Looking back at a finished one does not.
  const clockId = `match:${ring.id}:${matchId}`;
  const [review] = useState(done);
  const report = ({ leftMs, running }: ClockReading) => {
    if (!review) mat?.set({ eventId: ring.id, matchId, clock: { leftMs, running } });
  };
  const played = useRef(false);
  played.current = events.length > 0;
  useEffect(() => {
    report(readClock(clockId, 120));
    // Closed again without anything happening: it was only a look.
    return () => {
      if (!review && !played.current && readClock(clockId, 120).untouched) mat?.set(null);
    };
  }, []);
  const nameOf = (s: Side) => (s === 'red' ? red.name : white.name);

  const flags = (s: Side) => {
    const side = state[s];
    const bits: string[] = [];
    if (side.noncontact) bits.push(`${side.noncontact} non-contact`);
    if (side.contact) bits.push(`${side.contact} contact`);
    if (side.disqualified) bits.push('disqualified');
    return bits.join(' · ');
  };

  const corner = (s: Side) => (
    <div className={`corner ${s} ${state.winner === s ? 'winner' : ''}`}>
      <div className="who">{s === 'red' ? 'RED' : 'WHITE'}</div>
      <div className="nm">{nameOf(s)}</div>
      <div className="led-panel">
        <Led text={String(state[s].points).padStart(2, ' ')} label={`${nameOf(s)} ${state[s].points} points`} />
      </div>
      <div className="flags">{flags(s)}</div>
      <div className="addpts">
        {[1, 2, 3].map((n) => (
          <button key={n} disabled={done} onClick={() => attempt(() => awardPoints(state, s, n))}>
            +{n}
          </button>
        ))}
      </div>
      <button className="btn small block" style={{ marginTop: 6 }} disabled={done} onClick={() => setMenu(s)}>
        Warning / penalty
      </button>
    </div>
  );

  return (
    <Sheet title={roundLabel} onClose={onClose}>
      <div className="small muted" style={{ marginTop: -8 }}>
        First to {state.target} wins. 2-minute match; a tie at time goes to sudden victory (next point wins).
      </div>

      <Timer id={clockId} title="Match clock" defaultSeconds={120} onChange={report} />

      {state.suddenVictory && !done ? <Banner tone="warn">Sudden victory: the next point wins the match.</Banner> : null}
      {done ? (
        <Banner tone="good">
          {nameOf(state.winner as Side)} wins
          {state.endedBy === 'disqualification' ? ' by disqualification' : state.endedBy === 'sudden' ? ' in sudden victory' : state.endedBy === 'time' ? ' on points at time' : state.endedBy === 'manual' ? ' (result entered by hand)' : ''}.
        </Banner>
      ) : null}
      {notice ? <Banner tone="warn">{notice}</Banner> : null}

      <div className="corners">
        {corner('red')}
        {corner('white')}
      </div>

      <div className="row wrap">
        <button className="btn grow" disabled={done} onClick={() => attempt(() => endRegulation(state))}>
          Time is up
        </button>
        <button className="btn grow" disabled={events.length === 0} onClick={() => commit(undoLast(state))}>
          Undo last
        </button>
      </div>

      {done ? (
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      ) : null}

      {menu ? (
        <Sheet title={`${nameOf(menu)} (${menu})`} onClose={() => setMenu(null)}>
          <div className="stack">
            <button
              className="btn"
              onClick={() => {
                attempt(() => noncontactWarning(state, menu));
                setMenu(null);
              }}
            >
              Non-contact warning
              <div className="tiny muted" style={{ fontWeight: 400 }}>
                First is a warning only. Each one after gives {nameOf(menu === 'red' ? 'white' : 'red')} a point.
              </div>
            </button>
            <button
              className="btn"
              onClick={() => {
                attempt(() => contactWarning(state, menu));
                setMenu(null);
              }}
            >
              Contact warning
              <div className="tiny muted" style={{ fontWeight: 400 }}>
                First gives {nameOf(menu === 'red' ? 'white' : 'red')} a point. A second disqualifies.
              </div>
            </button>
            {mode === 'combat' ? (
              <button
                className="btn"
                onClick={() => {
                  attempt(() => droppedWeapon(state, menu));
                  setMenu(null);
                }}
              >
                Dropped weapon
                <div className="tiny muted" style={{ fontWeight: 400 }}>
                  Gives {nameOf(menu === 'red' ? 'white' : 'red')} a penalty point.
                </div>
              </button>
            ) : null}
            <button
              className="btn danger"
              onClick={() => {
                attempt(() => disqualify(state, menu, 'excessive contact or unsportsmanlike conduct'));
                setMenu(null);
              }}
            >
              Disqualify
              <div className="tiny muted" style={{ fontWeight: 400 }}>
                Excessive contact or unsportsmanlike conduct. The opponent wins the match.
              </div>
            </button>
          </div>
        </Sheet>
      ) : null}
    </Sheet>
  );
}
