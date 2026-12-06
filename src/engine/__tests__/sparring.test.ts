import { describe, expect, it } from 'vitest';
import {
  awardPoints,
  contactWarning,
  disqualify,
  droppedWeapon,
  endRegulation,
  newMatch,
  noncontactWarning,
  resolvePointCall,
  undoLast,
  type JudgeCall,
} from '../sparring';

const red = (value: 1 | 2 | 3): JudgeCall => ({ kind: 'point', side: 'red', value });
const white = (value: 1 | 2 | 3): JudgeCall => ({ kind: 'point', side: 'white', value });
const nosee: JudgeCall = { kind: 'nosee' };
const nopoint: JudgeCall = { kind: 'nopoint' };

describe('calling points: the four examples in the rules', () => {
  it('Ex 1: No See, 1 Red, No See gives 1 Red', () => {
    expect(resolvePointCall([nosee, red(1), nosee])).toEqual({ side: 'red', points: 1 });
  });
  it('Ex 2: No See, 1 Red, No Point gives no point', () => {
    expect(resolvePointCall([nosee, red(1), nopoint])).toBeNull();
  });
  it('Ex 3: 1 Red, 1 Red, 2 Red gives 1 Red', () => {
    expect(resolvePointCall([red(1), red(1), red(2)])).toEqual({ side: 'red', points: 1 });
  });
  it('Ex 4: 1 Red, 2 Red, 3 Red gives 2 Red', () => {
    expect(resolvePointCall([red(1), red(2), red(3)])).toEqual({ side: 'red', points: 2 });
  });
  it('2 Red, 3 Red, No Point gives 2 Red? No: only two judges point, so there is no majority of three', () => {
    // two of three judges saw a point for red: majority of 3 is 2, highest value both reached is 2
    expect(resolvePointCall([red(2), red(3), nopoint])).toEqual({ side: 'red', points: 2 });
  });
  it('one judge for each side and one No See gives no point', () => {
    expect(resolvePointCall([red(1), white(1), nosee])).toBeNull();
  });
  it('everyone No See gives no point', () => {
    expect(resolvePointCall([nosee, nosee, nosee])).toBeNull();
  });
  it('a majority can be for white', () => {
    expect(resolvePointCall([white(3), white(3), red(1)])).toEqual({ side: 'white', points: 3 });
  });
});

describe('a point-sparring match (first to 5)', () => {
  it('ends the instant a competitor reaches 5', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'red', 3);
    m = awardPoints(m, 'red', 1);
    expect(m.winner).toBeNull();
    m = awardPoints(m, 'red', 1);
    expect(m.winner).toBe('red');
    expect(m.endedBy).toBe('score');
    expect(() => awardPoints(m, 'white', 1)).toThrow();
  });

  it('a combat match runs to 10', () => {
    let m = newMatch('combat');
    for (let i = 0; i < 3; i++) m = awardPoints(m, 'white', 3);
    expect(m.winner).toBeNull();
    m = awardPoints(m, 'white', 1);
    expect(m.winner).toBe('white');
  });

  it('higher score wins when time runs out', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'white', 2);
    m = awardPoints(m, 'red', 1);
    m = endRegulation(m);
    expect(m.winner).toBe('white');
    expect(m.endedBy).toBe('time');
  });

  it('a tie at time goes to sudden victory and the next point wins', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'white', 2);
    m = awardPoints(m, 'red', 2);
    m = endRegulation(m);
    expect(m.winner).toBeNull();
    expect(m.suddenVictory).toBe(true);
    m = awardPoints(m, 'red', 1);
    expect(m.winner).toBe('red');
    expect(m.endedBy).toBe('sudden');
  });

  it('undo removes the last event', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'red', 2);
    m = awardPoints(m, 'white', 1);
    m = undoLast(m);
    expect(m.red.points).toBe(2);
    expect(m.white.points).toBe(0);
  });

  it('undo can reopen a match that just ended', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'red', 3);
    m = awardPoints(m, 'red', 2);
    expect(m.winner).toBe('red');
    m = undoLast(m);
    expect(m.winner).toBeNull();
    expect(m.red.points).toBe(3);
  });
});

describe('warnings and penalties', () => {
  it('first non-contact warning is verbal only, each additional one gives the opponent a point', () => {
    let m = newMatch('point');
    m = noncontactWarning(m, 'red');
    expect(m.white.points).toBe(0);
    m = noncontactWarning(m, 'red');
    expect(m.white.points).toBe(1);
    m = noncontactWarning(m, 'red');
    expect(m.white.points).toBe(2);
  });

  it('first contact warning gives the opponent a point and the second disqualifies', () => {
    let m = newMatch('point');
    m = contactWarning(m, 'white');
    expect(m.red.points).toBe(1);
    expect(m.winner).toBeNull();
    m = contactWarning(m, 'white');
    expect(m.winner).toBe('red');
    expect(m.endedBy).toBe('disqualification');
    expect(m.white.disqualified).toBe(true);
  });

  it('a penalty point can win the match', () => {
    let m = newMatch('point');
    m = awardPoints(m, 'white', 3);
    m = awardPoints(m, 'white', 1);
    m = contactWarning(m, 'red');
    expect(m.winner).toBe('white');
  });

  it('a dropped weapon gives the opponent a point in combat sparring only', () => {
    let m = newMatch('combat');
    m = droppedWeapon(m, 'red');
    expect(m.white.points).toBe(1);
    expect(() => droppedWeapon(newMatch('point'), 'red')).toThrow();
  });

  it('disqualification ends the match', () => {
    const m = disqualify(newMatch('combat'), 'red', 'unsportsmanlike conduct');
    expect(m.winner).toBe('white');
  });

  it('undo replays warnings correctly', () => {
    let m = newMatch('point');
    m = noncontactWarning(m, 'red');
    m = noncontactWarning(m, 'red');
    m = undoLast(m);
    expect(m.white.points).toBe(0);
    expect(m.red.noncontact).toBe(1);
  });
});
