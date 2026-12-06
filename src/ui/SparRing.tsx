import { useState } from 'react';
import { buildBracket, byesNeeded, eventInfo, nextPowerOfTwo, pointsTable, swapFirstRoundSlots, type Bracket, type BracketMatch, type TournamentClass } from '../engine';
import { computeSpar, ordinal } from '../store/derive';
import type { Db, Entrant, Ring } from '../store/model';
import { mutateRing } from '../store/store';
import { Banner, Chip } from './common';
import { EntrantsEditor } from './EntrantsEditor';
import { MatchScorer } from './MatchScorer';
import { confirmDialog } from './confirm';

interface Props {
  db: Db;
  tid: string;
  cls: TournamentClass;
  ring: Ring;
}

function roundLabel(b: Bracket, r: number): string {
  const fromEnd = b.rounds.length - 1 - r;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semifinal';
  if (fromEnd === 2) return 'Quarterfinal';
  return `Round ${r + 1}`;
}

export function SparRing({ db, tid, cls, ring }: Props) {
  const info = eventInfo(ring.event);
  const s = computeSpar(ring, cls);
  const active = ring.entrants.filter((e) => !e.scratched);
  const table = pointsTable(cls, s.ringSize, { override: ring.pointsOverride, earnsPoints: ring.earnsPoints });
  const [randomByes, setRandomByes] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const byId = new Map(ring.entrants.map((e) => [e.id, e]));
  const bracket = ring.bracket;
  const hasResults = !!bracket && bracket.rounds.flat().some((m) => !m.bye && m.winner);

  const build = () =>
    mutateRing(tid, ring.id, (r) => {
      r.bracket = buildBracket(
        r.entrants.filter((e) => !e.scratched).map((e) => ({ id: e.id, school: e.school, byeTier: e.byeTier, titleYear: e.titleYear })),
        { randomByesOnly: randomByes },
      );
      r.matches = {};
    });

  const redo = async () => {
    if (!(await confirmDialog('Throw away this bracket and all match results?', 'Redo bracket'))) return;
    mutateRing(tid, ring.id, (r) => {
      r.bracket = null;
      r.matches = {};
    });
    setMoving(false);
  };

  const tapSlot = (idx: number) => {
    if (slot === null) return setSlot(idx);
    if (slot !== idx) {
      try {
        mutateRing(tid, ring.id, (r) => {
          if (r.bracket) r.bracket = swapFirstRoundSlots(r.bracket, slot, idx);
        });
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not move them.');
      }
    }
    setSlot(null);
  };

  const sideRow = (m: BracketMatch, side: 'red' | 'white', slotIdx: number) => {
    const id = m[side];
    const e: Entrant | undefined = id ? byId.get(id) : undefined;
    const isWin = !!id && m.winner === id && !m.bye;
    const canMove = moving && m.round === 0;
    return (
      <div
        className={`side ${isWin ? 'win' : ''} ${canMove && slot === slotIdx ? 'pick' : ''}`}
        onClick={canMove ? () => tapSlot(slotIdx) : undefined}
      >
        <span className={`dot ${side}`} />
        <div className="grow">
          {e ? <div className="strong">{e.name}</div> : <div className="muted">{m.bye ? 'BYE' : 'Waiting for the earlier match'}</div>}
          {e?.school ? <div className="tiny muted">{e.school}</div> : null}
        </div>
        {m.score && !m.bye ? <span className="sc">{m.score[side]}</span> : null}
      </div>
    );
  };

  const matchCard = (m: BracketMatch, label: string) => {
    const ready = !!m.red && !!m.white && !m.bye;
    return (
      <div key={m.id} className={`match ${ready && !moving ? 'tap' : ''}`} onClick={ready && !moving ? () => setOpen(m.id) : undefined}>
        {sideRow(m, 'red', m.index * 2)}
        {sideRow(m, 'white', m.index * 2 + 1)}
        {ready && !moving ? (
          <div className="side" style={{ background: '#f6f8fb' }}>
            <span className="small muted">{m.winner ? 'Tap to review or correct' : `Tap to score ${label}`}</span>
          </div>
        ) : null}
      </div>
    );
  };

  const openMatch = open && bracket ? (open === 'third' ? bracket.thirdPlace : bracket.rounds.flat().find((m) => m.id === open)) : null;
  const openLabel = open === 'third' ? '3rd place match' : openMatch ? roundLabel(bracket as Bracket, openMatch.round) : '';

  return (
    <>
      <div className="card">
        <div className="row wrap spread">
          <div className="strong">{info.name}</div>
          <div className="row wrap">
            <Chip tone="blue">{s.ringSize} competitors</Chip>
            <Chip>
              Points {table[0]}/{table[1]}/{table[2]}
            </Chip>
          </div>
        </div>
        <details className="guide">
          <summary>Rules at a glance</summary>
          <ul className="small muted">
            {info.kind === 'point-sparring' ? (
              <>
                <li>First to 5 points wins. Matches are 2 minutes; a tie at time goes to sudden victory.</li>
                <li>1 point: hand techniques and non-jumping body kicks. 2 points: head kicks and jumping body kicks. 3 points: jumping head kicks.</li>
              </>
            ) : (
              <>
                <li>First to 10 points wins. Matches are 2 minutes; a tie at time goes to sudden victory.</li>
                <li>1 point for a body hit, 2 for the head or the weapon arm, plus 1 for a jumping technique, 3 at most on a single call. A dropped weapon gives the opponent a penalty point.</li>
              </>
            )}
            <li>Judges vote Point, No Point or No See by majority. The highest value a majority called is awarded.</li>
            <li>Non-contact warning: first is verbal only, each one after gives the opponent a point. Contact warning: first gives the opponent a point, a second disqualifies.</li>
            <li>Semifinal losers meet for 3rd. Finalists take 1st and 2nd.</li>
          </ul>
        </details>
      </div>

      {!bracket ? (
        <div className="card">
          <h2>Bracket</h2>
          {active.length < 1 ? (
            <div className="muted small">Add competitors below, then build the bracket.</div>
          ) : (
            <div className="stack">
              <div className="small">
                {active.length} competitor{active.length > 1 ? 's' : ''} → bracket of {Math.max(2, nextPowerOfTwo(active.length))} with {byesNeeded(active.length)} bye{byesNeeded(active.length) === 1 ? '' : 's'}.
                Byes go to World Champions, then District or Pan-Am Champions, then State Champions, then a random draw. Mark champions below before you build.
              </div>
              <label className="check">
                <input type="checkbox" checked={randomByes} onChange={(e) => setRandomByes(e.target.checked)} />
                Assign all byes at random (Recreational divisions and Districts)
              </label>
              <button className="btn primary" onClick={build}>
                Build bracket
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="card">
            <div className="row wrap spread">
              <h2 style={{ margin: 0 }}>Bracket</h2>
              <div className="row wrap">
                <button className="btn small" disabled={hasResults} onClick={() => { setMoving((m) => !m); setSlot(null); setError(null); }}>
                  {moving ? 'Done moving' : 'Move competitors'}
                </button>
                <button className="btn small danger" onClick={redo}>
                  Redo bracket
                </button>
              </div>
            </div>
            {moving ? <Banner>Tap one competitor in Round 1, then another, to swap their places. Byes are not moved.</Banner> : null}
            {error ? <Banner tone="warn">{error}</Banner> : null}
            <div className="tiny muted" style={{ marginTop: 6 }}>
              Same-school competitors are kept apart in round one where the byes allow. Before the matches start, the center judge checks the bracket with everyone lined up.
            </div>
          </div>

          {bracket.rounds.map((round, r) => (
            <div className="bracket-round card" key={r}>
              <h3>{roundLabel(bracket, r)}</h3>
              <div className="stack">
                {round.map((m) => matchCard(m, roundLabel(bracket, r).toLowerCase()))}
              </div>
            </div>
          ))}

          {bracket.thirdPlace ? (
            <div className="bracket-round card">
              <h3>3rd place match</h3>
              {matchCard(bracket.thirdPlace, '3rd place')}
            </div>
          ) : null}
        </>
      )}

      {bracket ? (
        <div className="card">
          <div className="row spread">
            <h2 style={{ margin: 0 }}>Results</h2>
            {s.complete ? <Chip tone="good">Final</Chip> : <Chip tone="warn">In progress</Chip>}
          </div>
          <table className="lb" style={{ marginTop: 6 }}>
            <tbody>
              {s.results
                .filter((r) => r.place)
                .map((r) => (
                  <tr key={r.entrant.id} className={`medal-${r.place}`}>
                    <td className="place">{ordinal(r.place as number)}</td>
                    <td>
                      <div className="nm">{r.entrant.name}</div>
                      <div className="tiny muted">{r.entrant.school}</div>
                    </td>
                    <td className="num">{s.complete ? `${r.points} pts` : ''}</td>
                  </tr>
                ))}
              {s.results.every((r) => !r.place) ? (
                <tr>
                  <td className="muted small">Places appear as the matches are decided.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}

      <EntrantsEditor db={db} tid={tid} ring={ring} showBye locked={!!bracket} />

      {openMatch && openMatch.red && openMatch.white && byId.get(openMatch.red) && byId.get(openMatch.white) ? (
        <MatchScorer
          key={openMatch.id}
          tid={tid}
          ring={ring}
          matchId={openMatch.id}
          red={byId.get(openMatch.red) as Entrant}
          white={byId.get(openMatch.white) as Entrant}
          roundLabel={openLabel}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
