import { useEffect, useReducer, useRef, useState } from 'react';
import { clockSeconds, formatClock } from './clock';
import { Field } from './common';
import { Led } from './Led';

interface ClockState {
  /** Time left while stopped. */
  remainingMs: number;
  /** When the clock will hit zero, while it is running. */
  endAt: number | null;
  /** The time the clock was last set to, so Reset starts from it. */
  setSeconds: number;
  /** The clock ran down to zero. */
  expired: boolean;
}

/** Clocks live here, not in the screens, so closing and reopening a match or a score sheet does not lose the time. */
const clocks = new Map<string, ClockState>();

function clockFor(id: string, defaultSeconds: number): ClockState {
  let c = clocks.get(id);
  if (!c) {
    c = { remainingMs: defaultSeconds * 1000, endAt: null, setSeconds: defaultSeconds, expired: false };
    clocks.set(id, c);
  }
  return c;
}

const left = (c: ClockState) => (c.endAt === null ? c.remainingMs : Math.max(0, c.endAt - Date.now()));

export interface ClockReading {
  leftMs: number;
  running: boolean;
}

/** Where a clock stands, and whether anyone has used it yet. */
export function readClock(id: string, defaultSeconds = 120): ClockReading & { untouched: boolean } {
  const c = clockFor(id, defaultSeconds);
  const leftMs = left(c);
  const running = c.endAt !== null;
  return { leftMs, running, untouched: !running && !c.expired && leftMs === defaultSeconds * 1000 };
}

interface Props {
  /** Told when the clock is started, stopped, set or runs out. */
  onChange?: (clock: ClockReading) => void;
  /** Each clock keeps its own time under this id. */
  id: string;
  title?: string;
  defaultSeconds?: number;
}

/** A countdown clock: Start, Stop, and Reset, where Reset lets you type the exact minutes and seconds to set it to. */
export function Timer({ id, title, defaultSeconds = 120, onChange }: Props) {
  const c = clockFor(id, defaultSeconds);
  const tell = () => onChange?.({ leftMs: left(c), running: c.endAt !== null });
  const latest = useRef(tell);
  latest.current = tell;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [setting, setSetting] = useState(false);
  const [mins, setMins] = useState('');
  const [secs, setSecs] = useState('');
  const running = c.endAt !== null;

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => {
      if (c.endAt !== null && Date.now() >= c.endAt) {
        c.remainingMs = 0;
        c.endAt = null;
        c.expired = true;
        latest.current();
        try {
          navigator.vibrate?.([300, 150, 300, 150, 600]);
        } catch {
          // vibration is a bonus, not required
        }
      }
      redraw();
    }, 100);
    return () => clearInterval(tick);
  }, [running, c]);

  const ms = left(c);

  const start = () => {
    if (ms <= 0) return;
    c.endAt = Date.now() + ms;
    redraw();
    tell();
  };
  const stop = () => {
    c.remainingMs = left(c);
    c.endAt = null;
    redraw();
    tell();
  };
  const openReset = () => {
    stop();
    setMins(String(Math.floor(c.setSeconds / 60)));
    setSecs(String(c.setSeconds % 60).padStart(2, '0'));
    setSetting(true);
  };
  const applyReset = () => {
    const total = clockSeconds(mins, secs);
    c.setSeconds = total;
    c.remainingMs = total * 1000;
    c.endAt = null;
    c.expired = false;
    setSetting(false);
    redraw();
    tell();
  };

  return (
    <div className={`timer ${running ? 'run' : ''} ${c.expired ? 'over' : ''}`}>
      {title ? <div className="timer-title">{title}</div> : null}
      <div className="led-panel">
        <Led className="timer-led" text={formatClock(ms)} label={`Clock ${formatClock(ms)}`} />
      </div>
      {c.expired ? <div className="timer-note">Time!</div> : null}
      <div className="row">
        <button className="btn primary grow" disabled={running || ms <= 0} onClick={start}>
          Start
        </button>
        <button className="btn grow" disabled={!running} onClick={stop}>
          Stop
        </button>
        <button className="btn grow" onClick={openReset}>
          Reset
        </button>
      </div>
      {setting ? (
        <div className="timer-set">
          <div className="small muted">Set the clock to:</div>
          <div className="row">
            <Field label="Minutes">
              <input className="input" inputMode="numeric" pattern="[0-9]*" value={mins} onChange={(e) => setMins(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyReset()} />
            </Field>
            <Field label="Seconds">
              <input className="input" inputMode="numeric" pattern="[0-9]*" value={secs} onChange={(e) => setSecs(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applyReset()} />
            </Field>
          </div>
          <div className="row">
            <button className="btn primary grow" onClick={applyReset}>
              Set clock
            </button>
            <button className="btn grow" onClick={() => setSetting(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
