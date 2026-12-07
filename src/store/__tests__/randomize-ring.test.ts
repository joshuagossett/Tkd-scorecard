import { beforeEach, describe, expect, it } from 'vitest';
import { seededRandom } from '../../importer/plan';
import type { Tournament } from '../model';
import { addEntrants, addToRoster, hasStarted, randomizable, randomizeRing, updateEntrant } from '../ops';
import { getDb, mutate, newRingGroup, replaceDb, ringsInGroup } from '../store';

const tournament = (): Tournament => ({ id: 't1', name: 'Test Classic', date: '2026-12-06', location: '', cls: 'A', rings: [], createdAt: 0 });
const t = () => getDb().tournaments[0];

beforeEach(() => replaceDb({ version: 1, deviceId: 'test', competitors: [], tournaments: [tournament()] }));

/** A ring with `n` made-up competitors entered in the given events. */
function makeRing(n: number, kinds: string[]) {
  const rings = newRingGroup('Ring 1', true);
  mutate((d) => d.tournaments[0].rings.push(...rings));
  const ids = Array.from({ length: n }, (_, i) => addToRoster(`Test Person${i + 1}`, 'Test School') as string);
  const gid = rings[0].groupId as string;
  for (const r of ringsInGroup(t(), gid)) if (kinds.includes(r.event)) addEntrants('t1', r.id, ids);
  return gid;
}
const ev = (gid: string, kind: string) => ringsInGroup(t(), gid).find((r) => r.event === kind)!;
const names = (gid: string, kind: string) => ev(gid, kind).entrants.map((e) => e.name);
const top3 = (gid: string, kind: string) => names(gid, kind).slice(0, 3);

describe('randomizeRing', () => {
  it('reorders the six forms-style events and leaves sparring alone', () => {
    const all = ['trad-forms', 'trad-weapons', 'combat-weapons', 'point-sparring', 'creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'];
    const gid = makeRing(14, all);
    const before = Object.fromEntries(all.map((k) => [k, names(gid, k)]));
    const report = randomizeRing('t1', gid, seededRandom(5));
    expect(report.shuffled).toBe(6);
    expect(report.clashes).toEqual([]);
    expect(report.locked).toEqual([]);
    expect(names(gid, 'combat-weapons')).toEqual(before['combat-weapons']);
    expect(names(gid, 'point-sparring')).toEqual(before['point-sparring']);
    for (const k of all) expect([...names(gid, k)].sort()).toEqual([...before[k]].sort());
    // At least one forms event ended up in a different order (14 people: the chance of six unchanged orders is nil).
    expect(all.some((k) => names(gid, k).join() !== before[k].join())).toBe(true);
  });

  it('never puts one person in the first three of two traditional or two creative/extreme events', () => {
    const forms = ['trad-forms', 'trad-weapons', 'creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'];
    for (let seed = 1; seed <= 30; seed++) {
      replaceDb({ version: 1, deviceId: 'test', competitors: [], tournaments: [tournament()] });
      const gid = makeRing(13, forms);
      const report = randomizeRing('t1', gid, seededRandom(seed));
      expect(report.clashes).toEqual([]);
      const trad = [...top3(gid, 'trad-forms'), ...top3(gid, 'trad-weapons')];
      const creative = ['creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'].flatMap((k) => top3(gid, k));
      expect(new Set(trad).size).toBe(6);
      expect(new Set(creative).size).toBe(12);
    }
  });

  it('keeps entrant ids, so scores and runoffs still belong to the right person', () => {
    const gid = makeRing(6, ['trad-forms']);
    const before = new Map(ev(gid, 'trad-forms').entrants.map((e) => [e.id, e.name]));
    randomizeRing('t1', gid, seededRandom(2));
    for (const e of ev(gid, 'trad-forms').entrants) expect(before.get(e.id)).toBe(e.name);
  });

  it('skips an event that already has scores, and says so', () => {
    const gid = makeRing(8, ['trad-forms', 'trad-weapons']);
    const forms = ev(gid, 'trad-forms');
    mutate((d) => {
      const r = d.tournaments[0].rings.find((x) => x.id === forms.id)!;
      r.performances[r.entrants[0].id] = { scores: { A: 8, C: 8, B: 8 } };
    });
    expect(hasStarted(ev(gid, 'trad-forms'))).toBe(true);
    const before = names(gid, 'trad-forms');
    const lockedTop = before.slice(0, 3);
    const report = randomizeRing('t1', gid, seededRandom(4));
    expect(names(gid, 'trad-forms')).toEqual(before);
    expect(report.locked).toEqual(['Traditional Forms']);
    expect(report.shuffled).toBe(1);
    for (const n of top3(gid, 'trad-weapons')) expect(lockedTop).not.toContain(n);
  });

  it('moves scratched competitors to the end and keeps them out of the first three', () => {
    const gid = makeRing(6, ['trad-forms']);
    const first = ev(gid, 'trad-forms').entrants[0];
    updateEntrant('t1', ev(gid, 'trad-forms').id, first.id, { scratched: true });
    randomizeRing('t1', gid, seededRandom(9));
    const order = ev(gid, 'trad-forms').entrants;
    expect(order[order.length - 1].id).toBe(first.id);
    expect(order.slice(0, 3).some((e) => e.scratched)).toBe(false);
  });

  it('reports who could not be kept apart when the ring is too small', () => {
    const gid = makeRing(3, ['trad-forms', 'trad-weapons']);
    const report = randomizeRing('t1', gid, seededRandom(1));
    expect(report.clashes.length).toBe(3);
    expect(report.clashes[0].group).toBe('traditional events');
    expect(report.clashes[0].events).toEqual(['Traditional Forms', 'Traditional Weapons']);
    // Listed in the order the people were entered.
    expect(report.clashes.map((c) => c.name)).toEqual(['Test Person1', 'Test Person2', 'Test Person3']);
  });

  it('works in a ring from the spreadsheet that holds only the creative/extreme events', () => {
    const gid = makeRing(0, []);
    // Replace the ring with one holding just the four creative/extreme events.
    mutate((d) => {
      d.tournaments[0].rings = d.tournaments[0].rings.filter((r) => ['creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'].includes(r.event));
    });
    const ids = Array.from({ length: 12 }, (_, i) => addToRoster(`Test Person${i + 1}`, '') as string);
    for (const r of ringsInGroup(t(), gid)) addEntrants('t1', r.id, ids);
    expect(randomizable(ringsInGroup(t(), gid)).length).toBe(4);
    const report = randomizeRing('t1', gid, seededRandom(3));
    expect(report.shuffled).toBe(4);
    expect(report.clashes).toEqual([]);
  });

  it('has nothing to do with fewer than two competitors in every event', () => {
    const gid = makeRing(1, ['trad-forms']);
    expect(randomizable(ringsInGroup(t(), gid))).toEqual([]);
    const report = randomizeRing('t1', gid, seededRandom(1));
    expect(report).toEqual({ shuffled: 0, locked: [], clashes: [] });
  });
});
