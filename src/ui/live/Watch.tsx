/** The watching side: the "live now" card, and the screen it opens with the score and the clock. */
import { useEffect, useReducer, useState } from 'react';
import { JUDGES, JUDGE_NAME, eventInfo, type Side } from '../../engine';
import type { Ring, Share } from '../../store/model';
import type { Watching } from '../../sync/client';
import { useLive, useLiveStatus } from '../../sync/manager';
import { formatClock } from '../clock';
import { Banner, Sheet } from '../common';
import { Led } from '../Led';
import { onMat, type OnMat } from './onMat';

/** Redraw a few times a second while `running`, for countdowns. */
export function useTick(running: boolean): void {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(redraw, 200);
    return () => clearInterval(t);
  }, [running]);
}

const summary = (s: OnMat) =>
  s.kind === 'match' ? `${s.red.name} vs ${s.white.name}` : s.kind === 'performer' ? s.entrant.name : 'Performance clock';

const where = (s: OnMat) => `${eventInfo(s.ring.event).name}${s.kind === 'match' ? ` · ${s.round}` : ''}`;

export interface Watch {
  shown: OnMat | null;
  open: () => void;
  card: React.ReactNode;
  sheet: React.ReactNode;
}

/** For a phone that is not scoring, in a ring with one scorekeeper. */
export function useWatch(share: Share | undefined, rings: Ring[]): Watch {
  const live = useLive(share?.code ?? '');
  const [isOpen, setOpen] = useState(false);
  const watching = !!share && !share.ended && share.mode === 'official' && !(share.role !== 'viewer' && Object.values(share.events).some((e) => e.claim === 'me'));
  const shown = watching ? onMat(rings, live.now) : null;
  const open = () => setOpen(true);
  return {
    shown,
    open,
    card: shown ? (
      <button className="now-card" onClick={open}>
        <span className="now-tag">
          <span className="now-dot" /> {shown.heading}
        </span>
        <span className="small muted">{where(shown)}</span>
        <span className="strong">{summary(shown)}</span>
        <span className="now-more">Tap to watch ›</span>
      </button>
    ) : null,
    sheet: watching && isOpen ? <WatchSheet code={share.code} shown={shown} now={live.now} onClose={() => setOpen(false)} /> : null,
  };
}

function WatchClock({ now }: { now: Watching }) {
  const running = now.endsAt !== null && now.endsAt > Date.now();
  useTick(running);
  const ms = now.endsAt === null ? (now.clock?.leftMs ?? 0) : Math.max(0, now.endsAt - Date.now());
  return (
    <div className={`timer ${running ? 'run' : ''} ${ms <= 0 ? 'over' : ''}`}>
      <div className="led-panel">
        <Led className="timer-led" text={formatClock(ms)} label={`Clock ${formatClock(ms)}`} />
      </div>
      <div className="timer-note">{ms <= 0 ? 'Time!' : running ? 'Running' : 'Stopped'}</div>
    </div>
  );
}

function WatchSheet({ code, shown, now, onClose }: { code: string; shown: OnMat | null; now: Watching | null; onClose: () => void }) {
  const status = useLiveStatus(code);
  return (
    <Sheet title={shown?.heading ?? 'Live'} onClose={onClose}>
      {status === 'live' ? null : <Banner tone="warn">No connection. What you see may be out of date.</Banner>}
      {!shown || !now ? (
        <div className="center muted">Nothing is on the mat right now. The next one shows here.</div>
      ) : (
        <>
          <div className="small muted" style={{ marginTop: -8 }}>
            {where(shown)}
          </div>
          {now.clock && !shown.done ? <WatchClock now={now} /> : null}
          {shown.kind === 'match' ? <WatchMatch shown={shown} /> : null}
          {shown.kind === 'performer' ? <WatchPerformer shown={shown} /> : null}
          <div className="tiny muted center">Follows the scorekeeper’s phone. Not an official clock or result.</div>
        </>
      )}
    </Sheet>
  );
}

function WatchMatch({ shown }: { shown: Extract<OnMat, { kind: 'match' }> }) {
  const { state } = shown;
  const name = (s: Side) => (s === 'red' ? shown.red.name : shown.white.name);
  const corner = (s: Side) => {
    const side = state[s];
    const flags = [
      side.noncontact ? `${side.noncontact} non-contact` : '',
      side.contact ? `${side.contact} contact` : '',
      side.disqualified ? 'disqualified' : '',
    ].filter(Boolean);
    return (
      <div className={`corner ${s} ${state.winner === s ? 'winner' : ''}`}>
        <div className="who">{s === 'red' ? 'RED' : 'WHITE'}</div>
        <div className="nm">{name(s)}</div>
        <div className="led-panel">
          <Led text={String(side.points).padStart(2, ' ')} label={`${name(s)} ${side.points} points`} />
        </div>
        <div className="flags">{flags.join(' · ')}</div>
      </div>
    );
  };
  return (
    <>
      {state.winner ? <Banner tone="good">{name(state.winner)} wins.</Banner> : null}
      {state.suddenVictory && !state.winner ? <Banner tone="warn">Sudden victory: the next point wins the match.</Banner> : null}
      <div className="corners">
        {corner('red')}
        {corner('white')}
      </div>
    </>
  );
}

function WatchPerformer({ shown }: { shown: Extract<OnMat, { kind: 'performer' }> }) {
  return (
    <>
      <div className="center">
        <div className="strong" style={{ fontSize: 24 }}>
          {shown.entrant.name}
        </div>
        <div className="small muted">{shown.entrant.school}</div>
      </div>
      <div className="judges">
        {JUDGES.map((j) => (
          <div key={j} className="judge">
            <div className="jn">{JUDGE_NAME[j]}</div>
            <div className="jv">{shown.scores[j] ?? '–'}</div>
          </div>
        ))}
      </div>
      {shown.total !== undefined ? <Banner tone="good">Total: {shown.total}</Banner> : <div className="small muted center">Scores show here once the scorekeeper saves them.</div>}
    </>
  );
}
