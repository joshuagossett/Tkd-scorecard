import { describe, expect, it } from 'vitest';
import type { Ring } from '../../store/model';
import { newRing } from '../../store/store';
import { applyWire, assignAliases, parseWireEvent, sameWire, shortName, toWire } from '../wire';

const ringWith = (names: [string, string][]): Ring => {
  const r = newRing('trad-forms', 'Ring 4', 'g1');
  r.entrants = names.map(([name, school], i) => ({ id: `e${i}`, name, school, competitorId: `c${i}` }));
  return r;
};

describe('names sent online', () => {
  it.each([
    ['Ava Smith', 'Ava S.'],
    ['Mary Jane Watson', 'Mary W.'],
    ['Smith, Ava', 'Ava S.'],
    ['John Smith Jr.', 'John S.'],
    ['Sam Lee III', 'Sam L.'],
    ['Rhy', 'Rhy'],
    ['  ava   smith  ', 'ava S.'],
    ['Ava S.', 'Ava S.'],
    ['Ava S. (2)', 'Ava S. (2)'],
  ])('%s becomes %s', (full, short) => {
    expect(shortName(full)).toBe(short);
  });

  it('keeps two different people with the same short name apart, and the same person the same across events', () => {
    const forms = ringWith([['Ava Smith', 'North'], ['Ava Stone', 'South']]);
    const weapons = ringWith([['Ava Stone', 'South'], ['Ava Smith', 'North']]);
    const aliases = assignAliases([forms, weapons], {});
    expect(toWire(forms, aliases).entrants.map((e) => e.name)).toEqual(['Ava S.', 'Ava S. (2)']);
    expect(toWire(weapons, aliases).entrants.map((e) => e.name)).toEqual(['Ava S. (2)', 'Ava S.']);
  });

  it('does not rename someone already assigned when a new look-alike joins', () => {
    const first = assignAliases([ringWith([['Ava Stone', 'South']])], {});
    const later = assignAliases([ringWith([['Ava Smith', 'North'], ['Ava Stone', 'South']])], first);
    expect(toWire(ringWith([['Ava Stone', 'South']]), later).entrants[0].name).toBe('Ava S.');
  });

  it('sends no full last name and no link to the saved roster', () => {
    const ring = ringWith([['Ava Smith', 'North']]);
    const text = JSON.stringify(toWire(ring, assignAliases([ring], {})));
    expect(text).not.toContain('Smith');
    expect(text).not.toContain('competitorId');
  });
});

describe('merging what comes back', () => {
  it('keeps the full name and roster link on the phone that has them, and takes the new scores', () => {
    const local = ringWith([['Ava Smith', 'North']]);
    const aliases = assignAliases([local], {});
    const remote = toWire(local, aliases);
    remote.performances = { e0: { scores: { A: 7, C: 8, B: 7 } } };

    const merged = applyWire(local, remote, aliases);

    expect(merged.entrants[0]).toMatchObject({ name: 'Ava Smith', competitorId: 'c0' });
    expect(merged.performances.e0.scores).toEqual({ A: 7, C: 8, B: 7 });
    expect(sameWire(toWire(merged, aliases), remote)).toBe(true);
  });

  it('takes the new name when the scoring phone renamed someone', () => {
    const local = ringWith([['Ava Smith', 'North']]);
    const aliases = assignAliases([local], {});
    const remote = toWire(local, aliases);
    remote.entrants[0].name = 'Bea T.';
    expect(applyWire(local, remote, aliases).entrants[0].name).toBe('Bea T.');
  });

  it('stays in step when another phone adds someone whose short name is already taken', () => {
    const local = ringWith([['Ava Smith', 'North']]);
    const aliases = assignAliases([local], {});
    const remote = toWire(local, aliases);
    remote.entrants.push({ id: 'walkin', name: 'Ava S.', school: 'West' });

    const merged = applyWire(local, remote, aliases);

    expect(sameWire(toWire(merged, assignAliases([merged], aliases)), remote)).toBe(true);
  });

  it('keeps a last initial that looks like a name suffix', () => {
    expect(shortName('Ava V.')).toBe('Ava V.');
  });

  it('treats the same data with keys in another order as the same', () => {
    const a = toWire(ringWith([['Ava Smith', 'North']]), {});
    a.performances = { e0: { scores: { A: 1, C: 2, B: 3 }, deductions: 0 } };
    const b = structuredClone(a);
    b.performances = { e0: { deductions: 0, scores: { B: 3, C: 2, A: 1 } } };
    expect(sameWire(a, b)).toBe(true);
  });
});

describe('checking data from the network', () => {
  const good = () => toWire(ringWith([['Ava Smith', 'North']]), {});

  it('accepts what the app sends', () => {
    expect(parseWireEvent(good())).not.toBeNull();
  });

  it('accepts a ring whose school or ring name is unusually long, so its scores still sync', () => {
    const ring = ringWith([['Ava Smith', 'S'.repeat(200)], ['B'.repeat(200), 'North']]);
    ring.label = 'L'.repeat(300);
    ring.division = 'D'.repeat(300);
    expect(parseWireEvent(toWire(ring, assignAliases([ring], {})))).not.toBeNull();
  });

  it('shortens a full name even if a client sent one', () => {
    const bad = good();
    bad.entrants[0].name = 'Ava Smith';
    expect(parseWireEvent(bad)?.entrants[0].name).toBe('Ava S.');
  });

  it.each([
    ['not an object', () => 'hello'],
    ['unknown event', () => ({ ...good(), event: 'juggling' })],
    ['entrants missing', () => ({ ...good(), entrants: undefined })],
    ['odd id', () => ({ ...good(), id: '__proto__ x' })],
    ['too many entrants', () => ({ ...good(), entrants: Array.from({ length: 65 }, (_, i) => ({ id: `e${i}`, name: 'A', school: '' })) })],
    ['bracket of the wrong shape', () => ({ ...good(), bracket: { rounds: 'no' } })],
    ['far too big', () => ({ ...good(), matches: { m: Array.from({ length: 5000 }, () => ({ type: 'x'.repeat(40) })) } })],
  ])('rejects %s', (_label, make) => {
    expect(parseWireEvent(make())).toBeNull();
  });
});
