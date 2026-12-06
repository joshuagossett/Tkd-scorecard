import { describe, expect, it } from 'vitest';
import { buildPlan, classifyRank, describeCode, noPointsReason, parseAssignment, seededRandom, splitEvenly, type PlannedRing } from '../plan';
import type { Table } from '../table';

// Every name below is made up.
const HEAD = [
  'ATA #', 'LAST NAME', 'FIRST NAME', 'Gender', 'Traditional Forms', 'Traditional Weapons', 'One-Steps', 'Combat', 'Sparring',
  'Creative Forms', 'Creative Weapons', 'Xtreme Forms', 'Xtreme Weapons', 'TRADITIONAL RING IDENTIFIER', 'TRADITIONAL COMPETITION ASSIGNMENT',
  'CREATIVE/XTREME RING IDENTIFIERS', 'CREATIVE/XTREME COMPETITION ASSIGNMENT', 'JUDGING ASSIGNMENT # 1',
];

function row(n: number, o: Partial<Record<string, string>>): string[] {
  const base: Record<string, string> = {
    'ATA #': `T-${n}`, 'LAST NAME': `Person${n}`, 'FIRST NAME': 'Test', Gender: 'Male',
  };
  const v = { ...base, ...o };
  return HEAD.map((h) => v[h] ?? '');
}

const ring = (plan: { rings: PlannedRing[] }, code: string) => plan.rings.find((r) => r.code === code)!;

describe('reading the assignment text', () => {
  it('turns the three shapes in the real sheet into a short label', () => {
    expect(parseAssignment('SATURDAY - RING 28 @ 8:00AM')?.label).toBe('Ring 28, Sat 8:00 AM');
    expect(parseAssignment('FRIDAY - RING 05 @ 6:00PM')?.label).toBe('Ring 5, Fri 6:00 PM');
    expect(parseAssignment('SATURDAY RING 20 @ 10:00AM')?.label).toBe('Ring 20, Sat 10:00 AM');
  });
  it('sorts Friday before Saturday, then by time, then by ring', () => {
    const k = (s: string) => parseAssignment(s)!.sortKey;
    expect(k('FRIDAY - RING 34 @ 6:00PM') < k('SATURDAY - RING 1 @ 8:00AM')).toBe(true);
    expect(k('SATURDAY - RING 40 @ 8:00AM') < k('SATURDAY - RING 2 @ 11:00AM')).toBe(true);
    expect(k('SATURDAY - RING 2 @ 8:00AM') < k('SATURDAY - RING 10 @ 8:00AM')).toBe(true);
    expect(k('SATURDAY - RING 1 @ 12:30PM') < k('SATURDAY - RING 1 @ 1:30PM')).toBe(true);
  });
  it('returns null for anything else', () => {
    expect(parseAssignment('JUDGE ONLY')).toBeNull();
    expect(parseAssignment('')).toBeNull();
  });
});

describe('reading a ring code', () => {
  it('spells out gender, degrees and ages', () => {
    expect(describeCode('TB/23/1517/D')).toBe('Boys, 2nd-3rd degree black belt, ages 15-17');
    expect(describeCode('TW/678/3039/A')).toBe('Women, 6th-8th degree black belt, ages 30-39');
    expect(describeCode('TM/1/0008/A')).toBe('Men, 1st degree black belt, ages 8 and under');
    expect(describeCode('TG/123/0910/B')).toBe('Girls, 1st-3rd degree black belt, ages 9-10');
  });
  it('reads Creative/Xtreme codes the same way', () => {
    expect(describeCode('CX-TG/1/1112/A')).toBe('Girls, 1st degree black belt, ages 11-12');
  });
  it('shows color belt ranges as they are written, and adds the recreational tag', () => {
    expect(describeCode('G/Blue-Rec. Black/0910/A')).toBe('Girls, Blue-Rec. Black belts, ages 9-10');
    expect(describeCode('Rec-B/Camo-Rec. Black/1112/A')).toBe('Boys, recreational, Camo-Rec. Black belts, ages 11-12');
  });
  it('leaves parts it does not understand as they are', () => {
    expect(describeCode('TT/White-Yellow/0008/A')).toBe('TT, White-Yellow belts, ages 8 and under');
    expect(describeCode('M/Camo-Purple/40+/A')).toBe('Men, Camo-Purple belts, ages 40+');
  });
  it('knows which ring types award no points', () => {
    expect(noPointsReason('Rec-B/White-Yellow/0910/A')).toBe('recreational');
    expect(noPointsReason('CX-Rec-G/White-Rec. Black/0910/A')).toBe('recreational');
    expect(noPointsReason('TT/White-Yellow/0008/A')).toBe('Tiger');
    expect(noPointsReason('Spec-A-TB/123/0912A')).toBe('special abilities');
    expect(noPointsReason('TB/23/1517/D')).toBe('');
  });
});

describe('following the sheet ring codes', () => {
  const table: Table = [
    HEAD,
    // ring TB/23/1517/D: three people, different events
    row(1, { 'Traditional Forms': 'Forms', Combat: 'Combat', Sparring: 'Sparring', 'TRADITIONAL RING IDENTIFIER': 'TB/23/1517/D', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 28 @ 8:00AM', 'Creative Forms': 'ATA-CF', 'CREATIVE/XTREME RING IDENTIFIERS': 'CX-TB/23/1517/B', 'CREATIVE/XTREME COMPETITION ASSIGNMENT': 'FRIDAY - RING 34 @ 6:00PM' }),
    row(2, { 'Traditional Forms': 'Forms', 'Traditional Weapons': 'Weapons', 'TRADITIONAL RING IDENTIFIER': 'TB/23/1517/D', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 28 @ 8:00AM' }),
    row(3, { Sparring: 'Sparring', 'TRADITIONAL RING IDENTIFIER': 'TB/23/1517/D', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 28 @ 8:00AM' }),
    // a recreational ring in the same slot as nothing else, with a one-step entry
    row(4, { Gender: 'Female', 'Traditional Forms': 'Forms', 'One-Steps': 'One-Steps', 'TRADITIONAL RING IDENTIFIER': 'Rec-G/White-Rec. Black/0910/A', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 05 @ 2:00PM' }),
    // judge only
    row(5, { 'TRADITIONAL RING IDENTIFIER': 'JUDGE ONLY', 'TRADITIONAL COMPETITION ASSIGNMENT': 'JUDGE ONLY', 'CREATIVE/XTREME RING IDENTIFIERS': 'JUDGE ONLY' }),
    // ticked a Creative event but has no Creative/Xtreme ring code
    row(6, { 'Traditional Forms': 'Forms', 'Creative Weapons': 'ATA-CW', 'TRADITIONAL RING IDENTIFIER': 'TB/23/1517/D', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 28 @ 8:00AM' }),
  ];
  const plan = buildPlan(table, { seasonYear: 2026 });

  it('makes one ring per code, with Creative/Xtreme as its own rings', () => {
    expect(plan.mode).toBe('codes');
    expect(plan.rings.map((r) => r.code).sort()).toEqual(['CX-TB/23/1517/B', 'Rec-G/White-Rec. Black/0910/A', 'TB/23/1517/D']);
  });

  it('enters each person only in the events they ticked', () => {
    const r = ring(plan, 'TB/23/1517/D');
    expect(r.family).toBe('traditional');
    expect(r.events['trad-forms']!.map((e) => e.name)).toEqual(['Test Person1', 'Test Person2', 'Test Person6']);
    expect(r.events['trad-weapons']!.map((e) => e.name)).toEqual(['Test Person2']);
    expect(r.events['combat-weapons']!.map((e) => e.name)).toEqual(['Test Person1']);
    expect(r.events['point-sparring']!.map((e) => e.name)).toEqual(['Test Person1', 'Test Person3']);
    expect(Object.keys(r.events)).toHaveLength(4);
    expect(r.people).toBe(4);
  });

  it('labels a ring by its physical ring and time, and keeps the division in plain English', () => {
    const r = ring(plan, 'TB/23/1517/D');
    expect(r.label).toBe('Ring 28, Sat 8:00 AM');
    expect(r.division).toBe('Boys, 2nd-3rd degree black belt, ages 15-17 (TB/23/1517/D)');
    const cx = ring(plan, 'CX-TB/23/1517/B');
    expect(cx.label).toBe('Ring 34, Fri 6:00 PM');
    expect(cx.division.startsWith('Creative and Xtreme: ')).toBe(true);
    expect(cx.events['creative-forms']!.map((e) => e.name)).toEqual(['Test Person1']);
  });

  it('puts Friday rings first and marks recreational rings as no points', () => {
    expect(plan.rings[0].code).toBe('CX-TB/23/1517/B');
    expect(ring(plan, 'Rec-G/White-Rec. Black/0910/A').earnsPoints).toBe(false);
    expect(ring(plan, 'Rec-G/White-Rec. Black/0910/A').noPointsReason).toBe('recreational');
    expect(ring(plan, 'TB/23/1517/D').earnsPoints).toBe(true);
  });

  it('skips judge-only rows and One-Steps, and reports people with no ring for an event', () => {
    expect(plan.stats).toMatchObject({ judgeOnly: 1, oneSteps: 1, unplaced: 1 });
    expect(plan.warnings.join(' ')).toMatch(/judge only/);
    expect(plan.warnings.join(' ')).toMatch(/One-Steps/);
    expect(plan.warnings.join(' ')).toMatch(/no ring code/);
  });

  it('does not split a ring the sheet made, even when it is big', () => {
    const big: Table = [HEAD];
    for (let i = 0; i < 15; i++) big.push(row(i, { 'Traditional Forms': 'Forms', 'TRADITIONAL RING IDENTIFIER': 'TG/1/1112/A', 'TRADITIONAL COMPETITION ASSIGNMENT': 'SATURDAY - RING 1 @ 8:00AM' }));
    const p = buildPlan(big, { seasonYear: 2026 });
    expect(p.rings).toHaveLength(1);
    expect(p.rings[0].people).toBe(15);
  });
});

describe('problems', () => {
  it('asks for names when there are none', () => {
    expect(buildPlan([['Rank', 'Age'], ['1', '9']], { seasonYear: 2026 }).problems[0]).toMatch(/names/);
  });
  it('says what is missing when there are no ring codes and not enough to build rings', () => {
    const p = buildPlan([['First name', 'Last name', 'Forms'], ['Test', 'Person', 'Y']], { seasonYear: 2026 });
    expect(p.problems[0]).toMatch(/gender, age or birth date, rank or belt/);
  });
});

describe('splitting evenly', () => {
  const people = Array.from({ length: 25 }, (_, i) => i);
  it('keeps 12 or fewer in one ring', () => {
    expect(splitEvenly(people.slice(0, 12), 12, seededRandom(1))).toHaveLength(1);
  });
  it('splits 13 in half (7 and 6)', () => {
    const rings = splitEvenly(people.slice(0, 13), 12, seededRandom(1));
    expect(rings.map((r) => r.length)).toEqual([7, 6]);
  });
  it('uses the fewest rings of at most 12 for bigger groups (25 makes 3)', () => {
    expect(splitEvenly(people, 12, seededRandom(1)).map((r) => r.length)).toEqual([9, 8, 8]);
  });
  it('keeps everyone exactly once and mixes them at random', () => {
    const a = splitEvenly(people, 12, seededRandom(1));
    const b = splitEvenly(people, 12, seededRandom(2));
    expect(a.flat().sort((x, y) => x - y)).toEqual(people);
    expect(a).not.toEqual(b);
  });
  it('gives the same split for the same seed', () => {
    expect(splitEvenly(people, 12, seededRandom(7))).toEqual(splitEvenly(people, 12, seededRandom(7)));
  });
});

describe('ranks', () => {
  it('reads black belt degrees', () => {
    expect(classifyRank('1st Degree Black Belt')).toEqual({ black: true, degree: 1 });
    expect(classifyRank('3rd degree')).toEqual({ black: true, degree: 3 });
    expect(classifyRank('2')).toEqual({ black: true, degree: 2 });
  });
  it('puts color belts in the three groups the sheet uses, and a Recommended black belt with the top group', () => {
    expect(classifyRank('Orange')).toEqual({ black: false, group: 'White-Yellow' });
    expect(classifyRank('Camouflage')).toEqual({ black: false, group: 'Camo-Purple' });
    expect(classifyRank('Purple')).toEqual({ black: false, group: 'Camo-Purple' });
    expect(classifyRank('Brown')).toEqual({ black: false, group: 'Blue-Rec. Black' });
    expect(classifyRank('Red/Black')).toEqual({ black: false, group: 'Blue-Rec. Black' });
    expect(classifyRank('Recommended Black')).toEqual({ black: false, group: 'Blue-Rec. Black' });
  });
  it('returns null for anything else', () => {
    expect(classifyRank('')).toBeNull();
    expect(classifyRank('mystery')).toBeNull();
  });
});

describe('building rings when the sheet has no ring codes', () => {
  const HEADERS = ['First name', 'Last name', 'Gender', 'Birth date', 'Rank', 'Forms', 'Sparring', 'Creative Forms'];
  const person = (i: number, o: Partial<{ gender: string; dob: string; rank: string; forms: string; creative: string }> = {}) => [
    'Test', `Person${i}`, o.gender ?? 'Male', o.dob ?? '2012-05-04', o.rank ?? '2nd Degree Black Belt', o.forms ?? 'Y', '', o.creative ?? '',
  ];
  const table = (rows: string[][]): Table => [HEADERS, ...rows];
  const opts = { seasonYear: 2026, random: seededRandom(3) };

  it('groups by gender, age (as of Dec 31 of the season) and rank', () => {
    const plan = buildPlan(
      table([
        person(1), // 14 in 2026: boys 13-14, 2nd/3rd degree
        person(2, { rank: '3rd Degree' }),
        person(3, { gender: 'Female' }),
        person(4, { dob: '2008-01-02' }), // 18: men 18-29
        person(5, { rank: 'Blue' }),
      ]),
      opts,
    );
    expect(plan.mode).toBe('divisions');
    expect(plan.rings.map((r) => r.code).sort()).toEqual(['B/Blue-Rec. Black/1314/A', 'TB/23/1314/A', 'TG/23/1314/A', 'TM/23/1829/A']);
    expect(plan.rings.find((r) => r.code === 'TB/23/1314/A')!.people).toBe(2);
  });

  it('reads Excel date numbers for birth dates', () => {
    // 41032 is 4 May 2012
    const plan = buildPlan(table([person(1, { dob: '41032' })]), opts);
    expect(plan.rings[0].code).toBe('TB/23/1314/A');
  });

  it('splits a division of 13 in half and keeps 12 together', () => {
    const thirteen = buildPlan(table(Array.from({ length: 13 }, (_, i) => person(i))), opts);
    expect(thirteen.rings.map((r) => r.people).sort()).toEqual([6, 7]);
    expect(thirteen.rings.map((r) => r.code).sort()).toEqual(['TB/23/1314/A', 'TB/23/1314/B']);
    const twelve = buildPlan(table(Array.from({ length: 12 }, (_, i) => person(i))), opts);
    expect(twelve.rings).toHaveLength(1);
  });

  it('puts Creative and Xtreme competitors of a division in one ring, and splits evenly above 10', () => {
    const ten = buildPlan(table(Array.from({ length: 10 }, (_, i) => person(i, { forms: '', creative: 'Y' }))), opts);
    expect(ten.rings).toHaveLength(1);
    expect(ten.rings[0].family).toBe('creative');
    const eleven = buildPlan(table(Array.from({ length: 11 }, (_, i) => person(i, { forms: '', creative: 'Y' }))), opts);
    expect(eleven.rings.map((r) => r.people).sort()).toEqual([5, 6]);
    expect(eleven.rings.every((r) => r.code.startsWith('CX-TB/23/1314/'))).toBe(true);
  });

  it('lets the limits be changed', () => {
    const plan = buildPlan(table(Array.from({ length: 10 }, (_, i) => person(i))), { ...opts, maxRing: 8 });
    expect(plan.rings.map((r) => r.people)).toEqual([5, 5]);
  });

  it('reports people it cannot place', () => {
    const plan = buildPlan(table([person(1), person(2, { rank: 'mystery' }), person(3, { gender: '' })]), opts);
    expect(plan.stats.unplaced).toBe(2);
    expect(plan.rings).toHaveLength(1);
  });
});
