import { useState } from 'react';
import {
  awardPoints,
  contactWarning,
  disqualify,
  droppedWeapon,
  endRegulation,
  noncontactWarning,
  replay,
  resolvePointCall,
  setWinnerManually,
  undoLast,
  type JudgeCall,
  type MatchState,
  type Side,
} from '../engine';
import type { Entrant, Ring } from '../store/model';
import { applyMatchEvents, sparModeFor } from '../store/ops';
import { mutateRing } from '../store/store';
import { Banner, Sheet } from './common';

interface Props {
  tid: string;
  ring: Ring;
  matchId: string;
  red: Entrant;
  white: Entrant;
  roundLabel: string;
  onClose: () => void;
}

const CALLS: { value: string; label: string }[] = [
  { value: 'r1', label: '1 Red' },
  { value: 'r2', label: '2 Red' },
  { value: 'r3', label: '3 Red' },
  { value: 'w1', label: '1 White' },
  { value: 'w2', label: '2 White' },
  { value: 'w3', label: '3 White' },
  { value: 'np', label: 'No point' },
  { value: 'ns', label: 'No see' },
];

function toCall(v: string): JudgeCall {
  if (v === 'np') return { kind: 'nopoint' };
  if (v === 'ns') return { kind: 'nosee' };
  return { kind: 'point', side: v[0] === 'r' ? 'red' : 'white', value: Number(v[1]) as 1 | 2 | 3 };
}

export function MatchScorer({ tid, ring, matchId, red, white, roundLabel, onClose }: Props) {
  const mode = sparModeFor(ring.event);
  const events = ring.matches[matchId] ?? [];
  const state: MatchState = replay(mode, events);
  const [menu, setMenu] = useState<Side | null>(null);
  const [calls, setCalls] = useState<string[]>(['ns', 'ns', 'ns']);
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
  const nameOf = (s: Side) => (s === 'red' ? red.name : white.name);
  const result = resolvePointCall(calls.map(toCall));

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
      <div className="sc">{state[s].points}</div>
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

      <details className="guide">
        <summary>Calling points from the three judges</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          {['Judge 1', 'Center', 'Judge 2'].map((label, i) => (
            <div className="row" key={label}>
              <div style={{ width: 70 }} className="small strong">
                {label}
              </div>
              <select
                className="input"
                value={calls[i]}
                onChange={(e) => setCalls((c) => c.map((x, k) => (k === i ? e.target.value : x)))}
              >
                {CALLS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className="banner">
            {result ? `Result: ${result.points} point${result.points > 1 ? 's' : ''} to ${result.side === 'red' ? red.name : white.name} (${result.side})` : 'No point. There is no majority of the judges who saw it.'}
          </div>
          <button className="btn primary" disabled={done || !result} onClick={() => result && attempt(() => awardPoints(state, result.side, result.points))}>
            Apply this call
          </button>
          <div className="tiny muted">A judge who calls No See is left out of the vote. When judges call different values, the highest value that a majority reached is awarded.</div>
        </div>
      </details>

      {!done ? (
        <div className="row wrap">
          <button className="btn small" onClick={() => attempt(() => setWinnerManually(state, 'red'))}>
            Red won (enter result)
          </button>
          <button className="btn small" onClick={() => attempt(() => setWinnerManually(state, 'white'))}>
            White won (enter result)
          </button>
        </div>
      ) : (
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      )}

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
