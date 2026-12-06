import { beforeEach, describe, expect, it } from 'vitest';
import type { PlannedRing } from '../../importer/plan';
import { makeRingCode } from '../codes';
import type { Db, Tournament } from '../model';
import { importRings } from '../ops';
import { ensureRingCode, getDb, groupsOf, mutate, newRing, newRingGroup, replaceDb, ringsInGroup } from '../store';

const tournament = (): Tournament => ({ id: 't1', name: 'Test Classic', date: '2026-12-06', location: '', cls: 'A', rings: [], createdAt: 0 });
const freshDb = (): Db => ({ version: 1, deviceId: 'test', competitors: [], tournaments: [tournament()] });
const t = () => getDb().tournaments[0];

beforeEach(() => replaceDb(freshDb()));

function planned(key: string, over: Partial<PlannedRing> = {}): PlannedRing {
  const e = (n: string) => ({ name: n, school: '', ataId: n });
  return {
    key,
    family: 'traditional',
    code: key.split('|')[1],
    label: 'Ring 28, Sat 8:00 AM',
    division: 'Boys, 2nd-3rd degree black belt, ages 15-17 (TB/23/1517/D)',
    earnsPoints: true,
    noPointsReason: '',
    people: 3,
    events: {
      'trad-forms': [e('Test One'), e('Test Two'), e('Test Three')],
      'trad-weapons': [e('Test Two')],
      'combat-weapons': [],
      'point-sparring': [e('Test One'), e('Test Three')],
    },
    names: ['test one', 'test two', 'test three'],
    sortKey: key,
    ...over,
  };
}

describe('ring codes', () => {
  it('are four characters from a set without look-alikes, and never repeat', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 3000; i++) makeRingCode(taken);
    expect(taken.size).toBe(3000);
    for (const c of taken) expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  });

  it('are given to every new ring: one code shared by all its events, different between rings', () => {
    const a = newRingGroup('Ring A', true);
    mutate((d) => d.tournaments[0].rings.push(...a));
    const b = newRingGroup('Ring B', true);
    expect(new Set(a.map((r) => r.code)).size).toBe(1);
    expect(a[0].code).toBeTruthy();
    expect(b[0].code).not.toBe(a[0].code);
  });

  it('can be added to a ring made before codes existed', () => {
    const old = newRing('trad-forms', 'Old ring');
    mutate((d) => d.tournaments[0].rings.push(old));
    ensureRingCode('t1', old.id);
    const code = t().rings[0].code;
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    ensureRingCode('t1', old.id);
    expect(t().rings[0].code).toBe(code);
  });
});

describe('importing planned rings', () => {
  it('creates one ring per plan with its four events, a code, and the competitors entered', () => {
    const res = importRings('t1', [planned('T|TB/23/1517/D')]);
    expect(res).toEqual({ created: 1, skipped: 0 });
    const groups = groupsOf(t());
    expect(groups).toHaveLength(1);
    const rings = ringsInGroup(t(), groups[0].gid);
    expect(rings.map((r) => r.event)).toEqual(['trad-forms', 'trad-weapons', 'combat-weapons', 'point-sparring']);
    expect(new Set(rings.map((r) => r.code)).size).toBe(1);
    expect(rings[0].code).toMatch(/^[A-Z2-9]{4}$/);
    expect(rings.every((r) => r.label === 'Ring 28, Sat 8:00 AM' && r.sourceKey === 'T|TB/23/1517/D')).toBe(true);
    expect(rings[0].division).toContain('2nd-3rd degree');
    expect(rings.map((r) => r.entrants.length)).toEqual([3, 1, 0, 2]);
    expect(rings[0].entrants.map((e) => e.name)).toEqual(['Test One', 'Test Two', 'Test Three']);
  });

  it('skips a ring that was imported before, so the same file can be chosen again', () => {
    importRings('t1', [planned('T|A'), planned('T|B')]);
    const again = importRings('t1', [planned('T|A'), planned('T|B'), planned('T|C')]);
    expect(again).toEqual({ created: 1, skipped: 2 });
    expect(groupsOf(t())).toHaveLength(3);
    expect(t().rings).toHaveLength(12);
  });

  it('gives every imported ring its own code', () => {
    importRings('t1', Array.from({ length: 50 }, (_, i) => planned(`T|R${i}`)));
    const codes = new Set(groupsOf(t()).map((g) => g.rings[0].code));
    expect(codes.size).toBe(50);
  });

  it('carries the no-points setting', () => {
    importRings('t1', [planned('T|Rec-G/x/0910/A', { earnsPoints: false, noPointsReason: 'Recreational' })]);
    expect(t().rings.every((r) => !r.earnsPoints)).toBe(true);
  });

  it('links a competitor to the saved roster when the full name matches', () => {
    mutate((d) => d.competitors.push({ id: 'c1', name: 'test two', school: 'Home School', mine: true }));
    importRings('t1', [planned('T|A')]);
    const forms = t().rings[0];
    expect(forms.entrants.find((e) => e.name === 'Test Two')?.competitorId).toBe('c1');
    expect(forms.entrants.find((e) => e.name === 'Test One')?.competitorId).toBeUndefined();
  });

  it('does nothing for an unknown tournament', () => {
    expect(importRings('nope', [planned('T|A')])).toEqual({ created: 0, skipped: 0 });
  });
});
