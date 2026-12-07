/** An event as someone watching sees it: leaderboard or bracket, and results. Nothing here changes a score. */
import { eventInfo, replay, type BracketMatch, type TournamentClass } from '../../engine';
import { computeForms, computeSpar } from '../../store/derive';
import type { Db, Ring } from '../../store/model';
import { sparModeFor, toggleMine } from '../../store/ops';
import { Leaderboard } from '../FormsRing';
import { ResultsCard } from '../ResultsCard';

interface Props {
  db: Db;
  tid: string;
  cls: TournamentClass;
  ring: Ring;
}

export function LiveBoard({ db, tid, cls, ring }: Props) {
  const forms = eventInfo(ring.event).family === 'forms';
  return (
    <>
      {forms ? <FormsBoard cls={cls} ring={ring} /> : <SparBoard cls={cls} ring={ring} />}
      <Competitors db={db} tid={tid} ring={ring} />
    </>
  );
}

function FormsBoard({ cls, ring }: { cls: TournamentClass; ring: Ring }) {
  const s = computeForms(ring, cls);
  if (s.mode === 'empty') return <div className="card center muted">No competitors in this event yet.</div>;
  return (
    <>
      <Leaderboard rows={s.rows} complete={s.complete} mode={s.mode} />
      <ResultsCard
        complete={s.complete}
        waiting="Places and points are final once everyone is scored and any ties are run off."
        rows={s.rows
          .filter((r) => r.place && r.place <= 3)
          .map((r) => ({ id: r.entrant.id, place: r.place as number, name: r.entrant.name, school: r.entrant.school, points: r.points }))}
      />
    </>
  );
}

function SparBoard({ cls, ring }: { cls: TournamentClass; ring: Ring }) {
  const s = computeSpar(ring, cls);
  const bracket = ring.bracket;
  if (!bracket) return <div className="card center muted">The bracket has not been drawn yet.</div>;
  const names = new Map(ring.entrants.map((e) => [e.id, e.name]));

  const match = (m: BracketMatch) => {
    const log = ring.matches[m.id];
    const running = log?.length ? replay(sparModeFor(ring.event), log) : null;
    return (
      <div key={m.id} className="match">
        {(['red', 'white'] as const).map((side) => {
          const id = m[side];
          return (
            <div key={side} className={`side ${id && m.winner === id && !m.bye ? 'win' : ''}`}>
              <span className={`dot ${side}`} />
              <div className="grow">{id ? <div className="strong">{names.get(id)}</div> : <div className="muted">{m.bye ? 'BYE' : 'Waiting'}</div>}</div>
              {!m.bye && (m.score || running) ? <span className="sc">{m.score ? m.score[side] : running![side].points}</span> : null}
            </div>
          );
        })}
      </div>
    );
  };

  const title = (r: number) => ['Final', 'Semifinal', 'Quarterfinal'][bracket.rounds.length - 1 - r] ?? `Round ${r + 1}`;

  return (
    <>
      {bracket.rounds.map((round, r) => (
        <div className="bracket-round card" key={r}>
          <h3>{title(r)}</h3>
          <div className="stack">{round.map(match)}</div>
        </div>
      ))}
      {bracket.thirdPlace ? (
        <div className="bracket-round card">
          <h3>3rd place match</h3>
          {match(bracket.thirdPlace)}
        </div>
      ) : null}
      <ResultsCard
        complete={s.complete}
        waiting="Places appear as the matches are decided."
        rows={s.results.filter((r) => r.place).map((r) => ({ id: r.entrant.id, place: r.place as number, name: r.entrant.name, school: r.entrant.school, points: r.points }))}
      />
    </>
  );
}

/** The running order, with a star to follow your own competitor. */
function Competitors({ db, tid, ring }: { db: Db; tid: string; ring: Ring }) {
  if (ring.entrants.length === 0) return null;
  const mine = new Set(db.competitors.filter((c) => c.mine).map((c) => c.id));
  return (
    <div className="card">
      <h2>Competitors</h2>
      <div className="tiny muted">Tap the star to follow your competitor.</div>
      <div className="list">
        {ring.entrants.map((e, i) => (
          <div className="item" key={e.id} style={{ opacity: e.scratched ? 0.5 : 1 }}>
            <button className={`star ${e.competitorId && mine.has(e.competitorId) ? 'on' : ''}`} aria-label={`Follow ${e.name}`} onClick={() => toggleMine(tid, ring.id, e.id)}>
              ★
            </button>
            <div className="grow">
              <div className="strong">
                {i + 1}. {e.name}
              </div>
              <div className="small muted">{e.school}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
