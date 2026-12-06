import { ordinal } from '../store/derive';
import { Chip } from './common';

export interface ResultRow {
  id: string;
  place: number;
  name: string;
  school: string;
  points: number;
}

/** Final places and the class points awarded, shown at the bottom of an event. */
export function ResultsCard({ rows, complete, waiting }: { rows: ResultRow[]; complete: boolean; waiting: string }) {
  const placed = rows.filter((r) => r.place >= 1).sort((a, b) => a.place - b.place);
  return (
    <div className="card">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>Results and points</h2>
        {complete ? <Chip tone="good">Final</Chip> : <Chip tone="warn">In progress</Chip>}
      </div>
      <table className="lb" style={{ marginTop: 6 }}>
        <tbody>
          {placed.map((r) => (
            <tr key={r.id} className={r.place <= 3 ? `medal-${r.place}` : ''}>
              <td className="place">{ordinal(r.place)}</td>
              <td>
                <div className="nm">{r.name}</div>
                <div className="tiny muted">{r.school}</div>
              </td>
              <td className="num">{complete ? `${r.points} pts` : ''}</td>
            </tr>
          ))}
          {placed.length === 0 ? (
            <tr>
              <td className="muted small">{waiting}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {!complete && placed.length > 0 ? <div className="tiny muted" style={{ marginTop: 6 }}>{waiting}</div> : null}
    </div>
  );
}
