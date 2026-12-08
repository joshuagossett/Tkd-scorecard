import { useState } from 'react';
import { JUDGE_FOCUS, JUDGE_NAME, JUDGES, eventInfo, pointsTable, type TournamentClass } from '../engine';
import { computeForms, type FormsRow } from '../store/derive';
import type { Db, Entrant, Ring } from '../store/model';
import { patchPerformance } from '../store/ops';
import { Banner, Chip } from './common';
import { EntrantsEditor } from './EntrantsEditor';
import { ResultsCard } from './ResultsCard';
import type { Mat } from './live/mat';
import { RunoffPanel } from './RunoffPanel';
import { ScoreSheet } from './ScoreSheet';
import { Timer, readClock, type ClockReading } from './Timer';

interface Props {
  db: Db;
  tid: string;
  cls: TournamentClass;
  ring: Ring;
}

export function FormsRing({ db, tid, cls, ring, mat }: Props & { mat: Mat | null }) {
  const info = eventInfo(ring.event);
  const s = computeForms(ring, cls);
  const [scoring, setScoring] = useState<Entrant | null>(null);
  const scoredCount = s.rows.filter((r) => r.total !== undefined).length;
  const table = pointsTable(cls, s.ringSize, { override: ring.pointsOverride, earnsPoints: ring.earnsPoints });

  // What people watching are shown for this event: who is up, and the performance clock if it has one.
  const clockId = `perf:${ring.id}`;
  const up = mat?.now?.eventId === ring.id ? mat.now.entrantId : undefined;
  const show = (entrantId: string | undefined, clock?: ClockReading) => {
    const used = clock ?? (info.penaltyStyle ? readClock(clockId, 120) : undefined);
    const shownClock = used && used.leftMs > 0 ? { leftMs: used.leftMs, running: used.running } : clock && { leftMs: 0, running: false };
    mat?.set(entrantId || shownClock?.running || clock ? { eventId: ring.id, entrantId, clock: shownClock } : null);
  };

  return (
    <>
      <div className="card">
        <div className="row wrap spread">
          <div className="row wrap">
            <Chip tone="blue">
              {s.mode === 'single' ? '1 competitor' : s.mode === 'pointing' ? `${s.ringSize} competitors, pointing` : s.mode === 'scored' ? `${s.ringSize} competitors, scored 1-9` : 'No competitors yet'}
            </Chip>
            {s.mode !== 'empty' ? (
              <Chip>
                Points {table[0]}/{table[1]}/{table[2]}
              </Chip>
            ) : null}
          </div>
        </div>
        <JudgeGuide ring={ring} />
      </div>

      {mat && s.mode !== 'empty' ? (
        <div className="card">
          <h2>Who is up now?</h2>
          <div className="small muted">Parents watching see this name. Tap again to clear it.</div>
          <div className="row wrap" style={{ marginTop: 8 }}>
            {ring.entrants
              .filter((e) => !e.scratched)
              .map((e) => (
                <button key={e.id} className={`btn small ${up === e.id ? 'primary' : ''}`} aria-pressed={up === e.id} onClick={() => show(up === e.id ? undefined : e.id)}>
                  {e.name}
                </button>
              ))}
          </div>
        </div>
      ) : null}

      {info.penaltyStyle ? <Timer id={clockId} title="Performance timer (2-minute limit)" defaultSeconds={120} onChange={(clock) => show(up, clock)} /> : null}

      {s.mode === 'scored' && scoredCount < 3 ? (
        <Banner tone="warn">The first three competitors perform before any scores are given. That gives the judges a basis for their scores. Scores can be entered in any order.</Banner>
      ) : null}

      {s.mode !== 'empty' ? <Leaderboard rows={s.rows} complete={s.complete} mode={s.mode} /> : null}

      <EntrantsEditor db={db} tid={tid} ring={ring} />

      {s.mode === 'single' ? <SingleCard tid={tid} ring={ring} row={s.rows[0]} /> : null}

      {s.mode === 'scored' ? (
        <div className="card">
          <h2>Scores</h2>
          <div className="list">
            {ring.entrants
              .filter((e) => !e.scratched)
              .map((e, i) => {
                const row = s.rows.find((r) => r.entrant.id === e.id);
                return (
                  <div className="item" key={e.id}>
                    <div className="grow">
                      <div className="strong">
                        {i + 1}. {e.name}
                      </div>
                      <div className="small muted">
                        {row?.total !== undefined
                          ? `${row.scores.A} · ${row.scores.C} · ${row.scores.B} = ${row.total}${row.deductions ? ` (−${row.deductions} weapon)` : ''}`
                          : 'Not scored yet'}
                      </div>
                    </div>
                    <button
                      className={`btn ${row?.total === undefined ? 'primary' : ''}`}
                      onClick={() => {
                        if (row?.total === undefined && up !== e.id) show(e.id);
                        setScoring(e);
                      }}
                    >
                      {row?.total === undefined ? 'Score' : 'Edit'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      ) : null}

      {s.mode === 'pointing' ? <PointingIncompleteToggles tid={tid} ring={ring} /> : null}

      {s.groups.map((g) =>
        s.mode === 'scored' && !s.allScored ? null : (
          <RunoffPanel key={g.key} tid={tid} ring={ring} group={g} />
        ),
      )}

      {s.mode !== 'empty' ? (
        <ResultsCard
          complete={s.complete}
          waiting="Places and points are final once everyone is scored and any ties are run off."
          rows={s.rows
            .filter((r) => r.place && r.place <= 3)
            .map((r) => ({ id: r.entrant.id, place: r.place as number, name: r.entrant.name, school: r.entrant.school, points: r.points }))}
        />
      ) : null}

      {scoring ? <ScoreSheet key={scoring.id} tid={tid} ring={ring} entrant={scoring} onClose={() => setScoring(null)} /> : null}
    </>
  );
}

function JudgeGuide({ ring }: { ring: Ring }) {
  const info = eventInfo(ring.event);
  return (
    <details className="guide">
      <summary>Who scores what</summary>
      {info.penaltyStyle ? (
        <ul className="small muted">
          <li>All three judges score the whole performance: technique and weapon control, creativity, difficulty, presentation, attitude and precision.{ring.event.startsWith('xtreme') ? ' Xtreme also considers tricks.' : ''}</li>
          <li>Penalties (illegal technique, illegal weapon release, over the time limit, under 50% original) no longer disqualify. The center judge gives a 0 and the corner judges score as normal, for example 9-0-9.</li>
          {info.weapon ? <li>A dropped weapon or incorrect pickup takes 1 point from all three judges. The lowest score is 1.</li> : null}
        </ul>
      ) : (
        <ul className="small muted">
          {JUDGES.map((j) => (
            <li key={j}>
              <strong>{JUDGE_NAME[j]}:</strong> {JUDGE_FOCUS[j]}
            </li>
          ))}
          <li>Scores run 1 to 9 and compare competitors in this ring, on this day. The center judge alone gives a 0 for an incomplete form in champion divisions.</li>
          {info.weapon ? <li>A dropped weapon or an incorrect pickup takes 1 point from every judge. A broken weapon carries no deduction.</li> : null}
        </ul>
      )}
    </details>
  );
}

function SingleCard({ tid, ring, row }: { tid: string; ring: Ring; row: FormsRow }) {
  const info = eventInfo(ring.event);
  const id = row.entrant.id;
  return (
    <div className="card">
      <h2>{row.entrant.name} is alone in this ring</h2>
      <div className="small muted">A single competitor is the best in the ring that day and receives 9, 9, 9 unless a deduction applies.</div>
      <label className="check">
        <input type="checkbox" checked={row.incomplete} onChange={(e) => patchPerformance(tid, ring.id, id, { incomplete: e.target.checked })} />
        Incomplete form (center judge gives a 0)
      </label>
      {info.weapon ? (
        <div className="row spread">
          <div className="small">Dropped weapon / bad pickup</div>
          <div className="stepper">
            <button onClick={() => patchPerformance(tid, ring.id, id, { deductions: Math.max(0, row.deductions - 1) })}>−</button>
            <div className="val">{row.deductions}</div>
            <button onClick={() => patchPerformance(tid, ring.id, id, { deductions: row.deductions + 1 })}>+</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PointingIncompleteToggles({ tid, ring }: { tid: string; ring: Ring }) {
  const active = ring.entrants.filter((e) => !e.scratched);
  return (
    <div className="card">
      <h2>Incomplete forms</h2>
      <div className="small muted">An incomplete form (center judge 0) should not be chosen in the vote. Mark it here and it is placed behind the complete forms.</div>
      {active.map((e) => (
        <label className="check" key={e.id}>
          <input type="checkbox" checked={!!ring.performances[e.id]?.incomplete} onChange={(ev) => patchPerformance(tid, ring.id, e.id, { incomplete: ev.target.checked })} />
          {e.name}
        </label>
      ))}
    </div>
  );
}

export function Leaderboard({ rows, complete, mode }: { rows: FormsRow[]; complete: boolean; mode: string }) {
  return (
    <div className="card">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>Leaderboard</h2>
        {complete ? <Chip tone="good">Final</Chip> : <Chip tone="warn">In progress</Chip>}
      </div>
      <table className="lb" style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th></th>
            <th>Competitor</th>
            {JUDGES.map((j) => (
              <th key={j} className="num">
                {j === 'C' ? 'C' : j}
              </th>
            ))}
            <th className="total">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const shown = r.displayPlace;
            const medal = r.place && r.place <= 3 ? `medal-${r.place}` : '';
            return (
              <tr key={r.entrant.id} className={medal}>
                <td className="place">{shown ? (r.tied && !r.place ? `T${shown}` : shown) : '–'}</td>
                <td>
                  <div className="nm">{r.entrant.name}</div>
                  <div className="tiny muted">
                    {r.entrant.school}
                  </div>
                  {r.pendingRunoff ? <div className="tiny runoff-flag">Run-off needed</div> : null}
                </td>
                {JUDGES.map((j) => (
                  <td key={j} className="num">
                    {r.scores[j] ?? ''}
                  </td>
                ))}
                <td className="total">{r.total ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {mode === 'scored' && !complete ? <div className="tiny muted" style={{ marginTop: 6 }}>Places are final once everyone is scored and any ties are run off.</div> : null}
    </div>
  );
}
