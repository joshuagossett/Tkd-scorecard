import { describe, expect, it } from 'vitest';
import { buildBracket } from '../../engine';
import type { Ring } from '../../store/model';
import { newRing } from '../../store/store';
import { onMat } from '../live/onMat';

function sparring(): Ring {
  const r = newRing('point-sparring', 'Ring 4', 'g1');
  r.id = 's';
  r.entrants = ['Ava S.', 'Ben B.', 'Cara C.', 'Dev D.'].map((name, i) => ({ id: `e${i}`, name, school: `School ${i}` }));
  r.bracket = buildBracket(r.entrants.map((e) => ({ id: e.id, school: e.school })));
  return r;
}

function forms(): Ring {
  const r = newRing('creative-forms', 'Ring 4', 'g1');
  r.id = 'f';
  r.entrants = [{ id: 'e1', name: 'Ava S.', school: 'North' }];
  return r;
}

describe('what a watcher is shown', () => {
  it('names the round and both competitors of a match, with the score as it stands', () => {
    const ring = sparring();
    const m = ring.bracket!.rounds[0][0];
    ring.matches[m.id] = [{ kind: 'points', side: 'red', points: 3 }];
    const shown = onMat([ring], { eventId: 's', matchId: m.id });
    expect(shown).toMatchObject({ kind: 'match', round: 'Semifinal', heading: 'Live now', done: false });
    if (shown?.kind !== 'match') throw new Error('not a match');
    expect([shown.state.red.points, shown.state.white.points]).toEqual([3, 0]);
    expect([shown.red.id, shown.white.id]).toEqual([m.red, m.white]);
  });

  it('says a decided match has finished', () => {
    const ring = sparring();
    const m = ring.bracket!.rounds[0][0];
    ring.matches[m.id] = [{ kind: 'manual-winner', side: 'white' }];
    expect(onMat([ring], { eventId: 's', matchId: m.id })).toMatchObject({ heading: 'Just finished', done: true });
  });

  it('shows who is up in forms, then their scores once saved', () => {
    const ring = forms();
    const now = { eventId: 'f', entrantId: 'e1' };
    expect(onMat([ring], now)).toMatchObject({ kind: 'performer', heading: 'Up now', total: undefined, entrant: { name: 'Ava S.' } });
    ring.performances.e1 = { scores: { A: 8, C: 9, B: 8 } };
    expect(onMat([ring], now)).toMatchObject({ heading: 'Just scored', total: 25, done: true });
  });

  it('shows a performance clock even when nobody is picked', () => {
    expect(onMat([forms()], { eventId: 'f', clock: { leftMs: 60_000, running: true } })).toMatchObject({ kind: 'clock', heading: 'Live now' });
  });

  it('shows nothing when there is nothing it can name', () => {
    const rings = [sparring(), forms()];
    expect(onMat(rings, null)).toBeNull();
    expect(onMat(rings, { eventId: 'zz' })).toBeNull();
    expect(onMat(rings, { eventId: 's', matchId: 'gone' })).toBeNull();
    expect(onMat(rings, { eventId: 'f', entrantId: 'gone' })).toBeNull();
    expect(onMat(rings, { eventId: 'f' })).toBeNull();
  });
});
