import { useState } from 'react';
import { JUDGES, JUDGE_NAME, effectiveScores, eventInfo, totalScore, type JudgeId } from '../engine';
import type { Entrant, EntrantPerformance, Ring } from '../store/model';
import { savePerformance } from '../store/ops';
import { Banner, Sheet } from './common';

interface Props {
  tid: string;
  ring: Ring;
  entrant: Entrant;
  onClose: () => void;
}

/** Score entry: A, then Center, then B, as the center judge calls them out. */
export function ScoreSheet({ tid, ring, entrant, onClose }: Props) {
  const info = eventInfo(ring.event);
  const existing = ring.performances[entrant.id];
  const [scores, setScores] = useState<Partial<Record<JudgeId, number>>>(existing?.scores ?? {});
  const [deductions, setDeductions] = useState(existing?.deductions ?? 0);
  const [active, setActive] = useState<JudgeId>(() => JUDGES.find((j) => existing?.scores[j] === undefined) ?? 'A');

  const perf: EntrantPerformance = { scores, deductions };
  const total = totalScore(perf);
  const eff = effectiveScores(perf);
  const ready = JUDGES.every((j) => scores[j] !== undefined);

  const press = (n: number) => {
    setScores((s) => ({ ...s, [active]: n }));
    const idx = JUDGES.indexOf(active);
    if (idx < JUDGES.length - 1) setActive(JUDGES[idx + 1]);
  };

  const save = () => {
    savePerformance(tid, ring.id, entrant.id, { scores, deductions: info.weapon ? deductions : 0 });
    onClose();
  };

  return (
    <Sheet title={entrant.name} onClose={onClose}>
      <div className="muted small" style={{ marginTop: -8 }}>
        {entrant.school || 'No school'} · enter scores in the order they are called: Judge A, Center, Judge B
      </div>

      <div className="judges">
        {JUDGES.map((jd) => (
          <button key={jd} className={`judge ${active === jd ? 'active' : ''}`} onClick={() => setActive(jd)}>
            <div className="jn">{JUDGE_NAME[jd]}</div>
            <div className="jv">{scores[jd] ?? '–'}</div>
          </button>
        ))}
      </div>

      <div className="pad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} onClick={() => press(n)}>
            {n}
          </button>
        ))}
        <button className="zero" disabled={active !== 'C'} onClick={() => press(0)}>
          {active === 'C'
            ? `0 — ${info.penaltyStyle ? 'penalty or incomplete form' : 'incomplete form'}`
            : '0 — center judge only'}
        </button>
      </div>

      {info.weapon ? (
        <div className="stack">
          <div className="row spread">
            <div>
              <div className="strong">Dropped weapon / incorrect pickup</div>
              <div className="tiny muted">Each one takes 1 point from every judge's score.</div>
            </div>
            <div className="stepper">
              <button onClick={() => setDeductions((d) => Math.max(0, d - 1))} aria-label="Fewer deductions">
                −
              </button>
              <div className="val">{deductions}</div>
              <button onClick={() => setDeductions((d) => d + 1)} aria-label="More deductions">
                +
              </button>
            </div>
          </div>
          <div className="tiny muted">A broken weapon carries no deduction.</div>
        </div>
      ) : null}

      {ready && total !== undefined ? (
        <Banner tone="good">
          {deductions > 0
            ? `After deductions: ${eff.A} + ${eff.C} + ${eff.B} = ${total}`
            : `Total: ${scores.A} + ${scores.C} + ${scores.B} = ${total}`}
        </Banner>
      ) : null}

      <div className="row">
        {existing ? (
          <button
            className="btn danger"
            onClick={() => {
              savePerformance(tid, ring.id, entrant.id, null);
              onClose();
            }}
          >
            Clear
          </button>
        ) : null}
        <button className="btn primary grow" disabled={!ready} onClick={save}>
          Save score
        </button>
      </div>
    </Sheet>
  );
}
