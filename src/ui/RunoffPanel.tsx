import { useMemo, useState } from 'react';
import {
  JUDGES,
  JUDGE_NAME,
  allowedVotes,
  chooseStepBack,
  currentPlace,
  defaultStepBack,
  lockedJudges,
  startRunoff,
  submitVotes,
  type JudgeId,
  type RunoffState,
  type Votes,
} from '../engine';
import { ordinal, type RunoffGroup } from '../store/derive';
import type { Ring } from '../store/model';
import { mutateRing } from '../store/store';
import { Banner } from './common';

interface Props {
  tid: string;
  ring: Ring;
  group: RunoffGroup;
}

/** Guided run-off. Judges point, the app enforces the "stay consistent" rules from the ATA rulebook. */
export function RunoffPanel({ tid, ring, group }: Props) {
  const rec = ring.runoffs[group.key];
  const state = rec?.state;
  const names = useMemo(() => new Map(ring.entrants.map((e) => [e.id, e.name])), [ring.entrants]);
  const nm = (id: string) => names.get(id) ?? '?';
  const [manual, setManual] = useState(false);

  const save = (next: RunoffState | undefined) =>
    mutateRing(tid, ring.id, (r) => {
      r.runoffs[group.key] = { ...(r.runoffs[group.key] ?? {}), state: next, manualOrder: undefined };
    });

  const reset = () =>
    mutateRing(tid, ring.id, (r) => {
      delete r.runoffs[group.key];
    });

  const title =
    group.kind === 'tie'
      ? `Run-off: ${group.ids.map(nm).join(', ')}`
      : group.kind === 'pointing'
        ? 'Judges point to their choice'
        : 'Incomplete forms: judges point to their choice';

  const intro =
    group.kind === 'tie'
      ? 'The tied competitors repeat the same form, one at a time. All three judges now judge the whole form and point to the best overall presentation. Two matching votes win the place.'
      : 'In a ring of two or three, judges point instead of scoring: Judge A for kicks and stances, Judge B for hand techniques and blocks, the center judge for overall presentation. Two matching votes win the place. Competitors do not repeat their forms.';

  if (rec?.manualOrder && rec.manualOrder.length > 0) {
    return (
      <div className="card">
        <h2>{title}</h2>
        <Banner tone="good">Result entered by hand: {rec.manualOrder.map((id, i) => `${ordinal(group.firstPlace + i)} ${nm(id)}`).join(', ')}</Banner>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={reset}>
            Change result
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="card">
        <h2>{title}</h2>
        <div className="small muted">{intro}</div>
        <div className="row wrap" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => save(startRunoff(group.ids, group.firstPlace, group.spots))}>
            Enter the judges' votes
          </button>
          <button className="btn" onClick={() => setManual(true)}>
            Just enter the result
          </button>
        </div>
        {manual ? <ManualOrder tid={tid} ring={ring} group={group} onDone={() => setManual(false)} /> : null}
      </div>
    );
  }

  const phase = state.phase;

  return (
    <div className="card">
      <h2>{title}</h2>

      {state.placed.length > 0 ? (
        <div className="banner good" style={{ marginBottom: 10 }}>
          {state.placed.map((id, i) => `${ordinal(group.firstPlace + i)}: ${nm(id)}`).join('  ·  ')}
        </div>
      ) : null}

      {phase.kind === 'done' ? (
        <div className="row wrap">
          <Banner tone="good">Run-off finished.</Banner>
          <button className="btn" onClick={reset}>
            Redo run-off
          </button>
        </div>
      ) : null}

      {phase.kind === 'pick-step-back' ? (
        <StepBack state={state} nm={nm} onChoose={(id) => save(chooseStepBack(state, id))} />
      ) : null}

      {phase.kind === 'vote' ? <VoteForm key={`${state.log.length}-${phase.step}-${state.placed.length}`} state={state} nm={nm} onSubmit={(v) => save(submitVotes(state, v))} /> : null}

      <details className="guide" style={{ marginTop: 10 }}>
        <summary>How this works</summary>
        <div className="small muted">{intro}</div>
        <ul className="small muted">
          <li>A judge keeps voting for the same competitor until that competitor places or is eliminated.</li>
          <li>If all three judges point to different competitors, the center judge has one step back. The other two face off and the judge whose pick stepped back breaks the tie. Then the winner faces the competitor who stepped back.</li>
          <li>When more than one place is at stake, everyone not yet placed is brought back for the next vote.</li>
        </ul>
      </details>

      {state.log.length > 0 ? (
        <details className="guide">
          <summary>Votes so far ({state.log.length})</summary>
          <ul className="small muted">
            {state.log.map((l, i) => (
              <li key={i}>
                {ordinal(l.place)}: {JUDGES.map((jd) => `${jd} → ${nm(l.votes[jd])}`).join(', ')}. Winner {nm(l.winner)}.
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {phase.kind !== 'done' ? (
        <div className="row wrap" style={{ marginTop: 6 }}>
          <button className="btn small" onClick={reset}>
            Start over
          </button>
          <button className="btn small" onClick={() => setManual(true)}>
            Just enter the result
          </button>
        </div>
      ) : null}
      {manual ? <ManualOrder tid={tid} ring={ring} group={group} onDone={() => setManual(false)} /> : null}
    </div>
  );
}

function StepBack({ state, nm, onChoose }: { state: RunoffState; nm: (id: string) => string; onChoose: (id: string) => void }) {
  const phase = state.phase;
  const [pick, setPick] = useState<string | null>(defaultStepBack(state));
  if (phase.kind !== 'pick-step-back') return null;
  return (
    <div className="stack">
      <Banner tone="warn">All three judges pointed to different competitors. The judges ask one of them to step back.</Banner>
      <div className="choices">
        {phase.candidates.map((id) => (
          <button key={id} className={`choice ${pick === id ? 'on' : ''}`} onClick={() => setPick(id)}>
            {nm(id)}
          </button>
        ))}
      </div>
      <div className="tiny muted">The rules leave the choice to the judges. Whoever steps back, the others face off first.</div>
      <button className="btn primary" disabled={!pick} onClick={() => pick && onChoose(pick)}>
        Continue
      </button>
    </div>
  );
}

function VoteForm({ state, nm, onSubmit }: { state: RunoffState; nm: (id: string) => string; onSubmit: (v: Votes) => void }) {
  const allowed = allowedVotes(state);
  const locked = new Set<JudgeId>(lockedJudges(state));
  const [votes, setVotes] = useState<Partial<Votes>>(() => {
    const init: Partial<Votes> = {};
    for (const jd of JUDGES) if (allowed[jd].length === 1) init[jd] = allowed[jd][0];
    return init;
  });
  const phase = state.phase;
  if (phase.kind !== 'vote') return null;
  const ready = JUDGES.every((jd) => votes[jd]);
  const place = currentPlace(state);

  const heading =
    phase.step === 'initial'
      ? `Judges point to the best presentation for ${ordinal(place)} place`
      : phase.step === 'duel1'
        ? `${nm(phase.stepped ?? '')} stepped back. Judges point between ${phase.participants.map(nm).join(' and ')}`
        : `${nm(phase.loser ?? '')} is out of this face-off. Judges point between ${phase.participants.map(nm).join(' and ')}`;

  return (
    <div className="stack">
      <div className="strong">{heading}</div>
      {JUDGES.map((jd) => (
        <div key={jd}>
          <div className="label">
            {JUDGE_NAME[jd]}
            {locked.has(jd) ? ' · keeps their earlier choice' : ''}
          </div>
          <div className="choices">
            {phase.participants.map((id) => {
              const ok = allowed[jd].includes(id);
              return (
                <button key={id} className={`choice ${votes[jd] === id ? 'on' : ''}`} disabled={!ok} onClick={() => setVotes((v) => ({ ...v, [jd]: id }))}>
                  {nm(id)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <button className="btn primary" disabled={!ready} onClick={() => onSubmit(votes as Votes)}>
        Record votes
      </button>
    </div>
  );
}

function ManualOrder({ tid, ring, group, onDone }: { tid: string; ring: Ring; group: RunoffGroup; onDone: () => void }) {
  const names = new Map(ring.entrants.map((e) => [e.id, e.name]));
  const [order, setOrder] = useState<string[]>([]);
  const left = group.ids.filter((id) => !order.includes(id));
  const needed = group.spots;
  const done = order.length >= needed || (left.length === 1 && order.length === group.ids.length - 1);
  const final = left.length === 1 && order.length === group.ids.length - 1 ? [...order, left[0]] : order;

  return (
    <div className="stack" style={{ marginTop: 12 }}>
      <hr className="sep" />
      <div className="strong">Who placed {ordinal(group.firstPlace + Math.min(order.length, needed - 1))}?</div>
      <div className="choices">
        {left.map((id) => (
          <button key={id} className="choice" disabled={done} onClick={() => setOrder((o) => [...o, id])}>
            {names.get(id)}
          </button>
        ))}
      </div>
      {order.length > 0 ? <div className="small muted">So far: {order.map((id, i) => `${ordinal(group.firstPlace + i)} ${names.get(id)}`).join(', ')}</div> : null}
      <div className="row">
        <button className="btn" onClick={() => setOrder([])}>
          Reset
        </button>
        <button
          className="btn primary grow"
          disabled={!done}
          onClick={() => {
            mutateRing(tid, ring.id, (r) => {
              r.runoffs[group.key] = { manualOrder: final.slice(0, Math.max(needed, 1)) };
            });
            onDone();
          }}
        >
          Save result
        </button>
      </div>
    </div>
  );
}
