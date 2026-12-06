import { beforeEach, describe, expect, it } from 'vitest';
import { EVENTS } from '../../engine';
import type { Db, Tournament } from '../model';
import { addEntrants, addToRoster, isEntered } from '../ops';
import { addMissingEvents, getDb, groupIdOf, groupsOf, mutate, newRing, newRingGroup, replaceDb, ringsInGroup } from '../store';

const tournament = (): Tournament => ({ id: 't1', name: 'Test Classic', date: '2026-12-06', location: '', cls: 'A', rings: [], createdAt: 0 });

function freshDb(): Db {
  return { version: 1, deviceId: 'test', competitors: [], tournaments: [tournament()] };
}

const t = () => getDb().tournaments[0];

beforeEach(() => replaceDb(freshDb()));

describe('a ring holds all eight events', () => {
  it('creates one record per event, in rulebook order, sharing a group id and the ring name', () => {
    const rings = newRingGroup('Ring 4, Boys 8-9', true);
    expect(rings.map((r) => r.event)).toEqual(EVENTS.map((e) => e.kind));
    expect(new Set(rings.map((r) => r.groupId)).size).toBe(1);
    expect(new Set(rings.map((r) => r.id)).size).toBe(8);
    expect(rings.every((r) => r.label === 'Ring 4, Boys 8-9' && r.earnsPoints)).toBe(true);
  });

  it('applies the recreational setting to every event', () => {
    expect(newRingGroup('Rec', false).every((r) => !r.earnsPoints)).toBe(true);
  });

  it('lists rings in the order they were made, and an old single-event ring stands alone', () => {
    const legacy = newRing('trad-forms', 'Old ring');
    mutate((d) => {
      d.tournaments[0].rings.push(legacy, ...newRingGroup('Ring 1', true), ...newRingGroup('Ring 2', true));
    });
    const groups = groupsOf(t());
    expect(groups.map((g) => g.label)).toEqual(['Old ring', 'Ring 1', 'Ring 2']);
    expect(groups.map((g) => g.rings.length)).toEqual([1, 8, 8]);
    expect(groupIdOf(legacy)).toBe(legacy.id);
  });

  it('adds the events an older ring is missing without touching what is already entered', () => {
    const legacy = newRing('trad-forms', 'Old ring');
    legacy.entrants = [{ id: 'e1', name: 'Rhy', school: 'S' }];
    mutate((d) => {
      d.tournaments[0].rings.push(legacy);
    });
    addMissingEvents('t1', legacy.id);
    const rings = ringsInGroup(t(), legacy.id);
    expect(rings).toHaveLength(8);
    expect(rings.every((r) => r.label === 'Old ring' && r.groupId === legacy.id)).toBe(true);
    expect(rings.find((r) => r.id === legacy.id)?.entrants).toHaveLength(1);
    expect(new Set(rings.map((r) => r.event)).size).toBe(8);
  });
});

describe('adding competitors from the checklist', () => {
  const setup = () => {
    const rings = newRingGroup('Ring 1', true);
    mutate((d) => {
      d.tournaments[0].rings.push(...rings);
    });
    return rings;
  };

  it('saves a new competitor once, however the name is typed', () => {
    const a = addToRoster('  Rhyland  ', 'Cox Martial Arts');
    const b = addToRoster('rhyland', 'cox martial arts');
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(getDb().competitors).toHaveLength(1);
    expect(addToRoster('   ', 'x')).toBeNull();
  });

  it('adds everyone checked, in the order given', () => {
    const rings = setup();
    const ids = ['Cara', 'Ana', 'Ben'].map((n) => addToRoster(n, 'School') as string);
    addEntrants('t1', rings[0].id, ids);
    expect(t().rings[0].entrants.map((e) => e.name)).toEqual(['Cara', 'Ana', 'Ben']);
    expect(t().rings[0].entrants.map((e) => e.competitorId)).toEqual(ids);
  });

  it('skips anyone already in the event and ignores unknown ids', () => {
    const rings = setup();
    const [ana, ben] = ['Ana', 'Ben'].map((n) => addToRoster(n, 'School') as string);
    addEntrants('t1', rings[0].id, [ana]);
    addEntrants('t1', rings[0].id, [ben, ana, 'nobody']);
    expect(t().rings[0].entrants.map((e) => e.name)).toEqual(['Ana', 'Ben']);
  });

  it('keeps each event separate: the same person can be in several events of one ring', () => {
    const rings = setup();
    const ana = addToRoster('Ana', 'School') as string;
    addEntrants('t1', rings[0].id, [ana]);
    addEntrants('t1', rings[1].id, [ana]);
    expect(t().rings[0].entrants).toHaveLength(1);
    expect(t().rings[1].entrants).toHaveLength(1);
    expect(t().rings[2].entrants).toHaveLength(0);
    expect(isEntered(t().rings[0], getDb().competitors[0])).toBe(true);
    expect(isEntered(t().rings[2], getDb().competitors[0])).toBe(false);
  });

  it('recognises someone entered by name even without a link to the saved list', () => {
    const rings = setup();
    rings[0].entrants.push({ id: 'x', name: 'Ana', school: 'School' });
    const ana = addToRoster('ana', 'school') as string;
    mutate((d) => {
      d.tournaments[0].rings = rings;
    });
    addEntrants('t1', rings[0].id, [ana]);
    expect(t().rings[0].entrants).toHaveLength(1);
  });
});
