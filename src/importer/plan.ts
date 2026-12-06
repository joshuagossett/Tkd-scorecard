import type { EventKind } from '../engine';
import type { Table } from './table';

/**
 * Turns a registration spreadsheet into rings.
 *
 * Two ways in:
 *  1. The sheet already says which ring each person is in (a ring code column such as TB/23/1517/D).
 *     The app follows it.
 *  2. It does not. The app builds the divisions itself from gender, age and rank using the 2026-27
 *     ATA rules and the limits chosen on screen.
 *
 * Pure TypeScript with no DOM or storage access, so it can be tested on its own.
 */

export type Family = 'traditional' | 'creative';

/** A ring made from a spreadsheet holds the four events of its family. */
export const FAMILY_EVENTS: Record<Family, EventKind[]> = {
  traditional: ['trad-forms', 'trad-weapons', 'combat-weapons', 'point-sparring'],
  creative: ['creative-forms', 'creative-weapons', 'xtreme-forms', 'xtreme-weapons'],
};

/** Rulebook (Competition Divisions and Ring Assignments): 12 or fewer is not split; 13 or more is split in half at random. */
export const DEFAULT_MAX_RING = 12;
/** The user's own rule for Creative and Xtreme: pool them in one ring, split evenly above 10. */
export const DEFAULT_MAX_CREATIVE = 10;
/** The rulebook never allows more than 16 in a ring. */
export const HARD_MAX_RING = 16;

export interface Person {
  /** Row number in the sheet (the heading row is 1). */
  row: number;
  ataId: string;
  name: string;
  gender: string;
  school: string;
  events: Set<EventKind>;
  oneSteps: boolean;
  tradCode: string;
  tradAssign: string;
  cxCode: string;
  cxAssign: string;
  /** Competition age, when the sheet has an age or a birth date. */
  age: number | null;
  rank: string;
}

export interface Columns {
  hasName: boolean;
  hasRingCodes: boolean;
  hasGender: boolean;
  hasAge: boolean;
  hasRank: boolean;
}

export interface PlannedEntrant {
  name: string;
  school: string;
  ataId: string;
}

export interface PlannedRing {
  /** Stable key (family and ring code). A ring that was already imported is recognised by it. */
  key: string;
  family: Family;
  /** The division/ring code, as in the sheet, or built by the app. */
  code: string;
  /** What the ring is called in the app, for example "Ring 28, Sat 8:00 AM". */
  label: string;
  /** Plain-English reading of the code. */
  division: string;
  earnsPoints: boolean;
  /** Why the ring was set to no points, shown in the preview. */
  noPointsReason: string;
  /** People entered in at least one event of the ring. */
  people: number;
  events: Partial<Record<EventKind, PlannedEntrant[]>>;
  /** Lower-case names, for the search box. */
  names: string[];
  sortKey: string;
}

export interface ImportPlan {
  mode: 'codes' | 'divisions';
  rings: PlannedRing[];
  stats: { people: number; judgeOnly: number; oneSteps: number; unplaced: number };
  /** Things worth knowing before importing. */
  warnings: string[];
  /** Why nothing can be imported at all. */
  problems: string[];
}

// ---------------------------------------------------------------------------------------------
// Reading the sheet

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const EVENT_HEADINGS: Record<EventKind, string[]> = {
  'trad-forms': ['traditionalforms', 'tradforms', 'forms'],
  'trad-weapons': ['traditionalweapons', 'tradweapons', 'weapons'],
  'combat-weapons': ['combat', 'combatweapons', 'combatweaponssparring'],
  'point-sparring': ['sparring', 'pointsparring', 'traditionalpointsparring', 'traditionalsparring', 'freesparring'],
  'creative-forms': ['creativeforms', 'atacreativeforms'],
  'creative-weapons': ['creativeweapons', 'atacreativeweapons'],
  'xtreme-forms': ['xtremeforms', 'ataxtremeforms'],
  'xtreme-weapons': ['xtremeweapons', 'ataxtremeweapons'],
};
const ONE_STEP_HEADINGS = ['onesteps', 'onestep'];

const who = (n: number) => (n === 1 ? '1 person has' : `${n} people have`);

const isJudgeOnly = (s: string) => /^\s*judge\s*only\s*$/i.test(s);

function ticked(cell: string | undefined): boolean {
  const v = (cell ?? '').trim();
  return v !== '' && !/^(no|n|false|0|-|none)$/i.test(v);
}

function genderLetter(s: string): 'M' | 'F' | '' {
  const v = s.trim().toLowerCase();
  if (/^(m|male|boy|boys|man|men)$/.test(v)) return 'M';
  if (/^(f|female|girl|girls|woman|women)$/.test(v)) return 'F';
  return '';
}

/** The year someone was born in, from a date in a few common formats (or an Excel date number). */
function birthYear(cell: string): number | null {
  const v = cell.trim();
  if (!v) return null;
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    const serial = parseFloat(v);
    if (serial > 1000 && serial < 80000) return new Date(Math.round((serial - 25569) * 86400000)).getUTCFullYear();
  }
  const m = /(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/.exec(v);
  return m ? parseInt(m[1], 10) : null;
}

export function readPeople(table: Table, seasonYear: number): { people: Person[]; columns: Columns } {
  const empty: Columns = { hasName: false, hasRingCodes: false, hasGender: false, hasAge: false, hasRank: false };
  const header = table[0];
  if (!header) return { people: [], columns: empty };
  const heads = header.map(norm);
  const find = (pred: (n: string) => boolean) => heads.findIndex(pred);

  const first = find((n) => ['firstname', 'first', 'givenname'].includes(n));
  const last = find((n) => ['lastname', 'last', 'surname', 'familyname'].includes(n));
  const full = find((n) => ['name', 'fullname', 'competitor', 'competitorname', 'student', 'studentname'].includes(n));
  const gender = find((n) => n === 'gender' || n === 'sex');
  const school = find((n) => n.includes('school') || n === 'club' || n === 'dojang');
  const ata = find((n) => ['ata', 'atanumber', 'ataid', 'atamember', 'membernumber'].includes(n));
  const age = find((n) => n === 'age' || n === 'competitionage');
  const dob = find((n) => n === 'dob' || n.includes('birth'));
  const rank = find((n) => ['rank', 'belt', 'beltrank', 'level'].includes(n));
  const cxHead = (n: string) => n.includes('creative') || n.includes('xtreme');
  const tradCode = find((n) => n.includes('ringidentifier') && !cxHead(n));
  const tradAssign = find((n) => n.includes('competitionassignment') && !cxHead(n));
  const cxCode = find((n) => n.includes('ringidentifier') && cxHead(n));
  const cxAssign = find((n) => n.includes('competitionassignment') && cxHead(n));

  const eventCols: [EventKind, number][] = [];
  for (const [kind, names] of Object.entries(EVENT_HEADINGS) as [EventKind, string[]][]) {
    const i = find((n) => names.includes(n));
    if (i >= 0) eventCols.push([kind, i]);
  }
  const oneStep = find((n) => ONE_STEP_HEADINGS.includes(n));

  const columns: Columns = {
    hasName: (first >= 0 && last >= 0) || full >= 0,
    hasRingCodes: tradCode >= 0 || cxCode >= 0,
    hasGender: gender >= 0,
    hasAge: age >= 0 || dob >= 0,
    hasRank: rank >= 0,
  };

  const people: Person[] = [];
  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const cell = (i: number) => (i >= 0 ? (row[i] ?? '').trim() : '');
    const name =
      first >= 0 || last >= 0
        ? `${cell(first)} ${cell(last)}`.replace(/\s+/g, ' ').trim()
        : cell(full).replace(/\s+/g, ' ');
    if (!name) continue;
    const events = new Set<EventKind>();
    for (const [kind, i] of eventCols) if (ticked(row[i])) events.add(kind);
    let years: number | null = age >= 0 && /^\d{1,2}$/.test(cell(age)) ? parseInt(cell(age), 10) : null;
    if (years === null && dob >= 0) {
      const y = birthYear(cell(dob));
      if (y !== null) years = seasonYear - y;
    }
    people.push({
      row: r + 1,
      ataId: cell(ata),
      name,
      gender: cell(gender),
      school: cell(school),
      events,
      oneSteps: oneStep >= 0 && ticked(row[oneStep]),
      tradCode: cell(tradCode),
      tradAssign: cell(tradAssign),
      cxCode: cell(cxCode),
      cxAssign: cell(cxAssign),
      age: years,
      rank: cell(rank),
    });
  }
  return { people, columns };
}

// ---------------------------------------------------------------------------------------------
// Names for rings

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** "SATURDAY - RING 28 @ 8:00AM" becomes "Ring 28, Sat 8:00 AM". Returns null if it is not in that shape. */
export function parseAssignment(text: string): { label: string; sortKey: string } | null {
  const m = /^\s*([A-Za-z]+)\b[\s\-–—:,]*ring\s*#?\s*(\d+)\s*@?\s*(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]?\.?/i.exec(text);
  if (!m) return null;
  const day = m[1].slice(0, 3).toLowerCase();
  const hour = parseInt(m[3], 10);
  const pm = m[5].toLowerCase() === 'p';
  const minutes = ((hour % 12) + (pm ? 12 : 0)) * 60 + parseInt(m[4], 10);
  const dayIndex = DAY_ORDER.indexOf(day);
  const ringNo = parseInt(m[2], 10);
  return {
    label: `Ring ${ringNo}, ${day[0].toUpperCase()}${day.slice(1)} ${hour}:${m[4]} ${pm ? 'PM' : 'AM'}`,
    sortKey: `${String(dayIndex < 0 ? 9 : dayIndex)}-${String(minutes).padStart(4, '0')}-${String(ringNo).padStart(3, '0')}`,
  };
}

const ORD = ['th', 'st', 'nd', 'rd'];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (ORD[n % 10] ?? 'th')}`;

const GENDER_WORD: Record<string, string> = { B: 'Boys', G: 'Girls', M: 'Men', W: 'Women', 'B&G': 'Boys and girls' };

function describeToken(tok: string, black: boolean): string {
  if (/^\d{4}$/.test(tok)) {
    const a = parseInt(tok.slice(0, 2), 10);
    const b = parseInt(tok.slice(2), 10);
    if (a === 0) return `ages ${b} and under`;
    if (b === 0) return `ages ${a}+`;
    return `ages ${a}-${b}`;
  }
  if (/^\d+\+$/.test(tok)) return `ages ${tok}`;
  if (black && /^\d{1,5}$/.test(tok)) {
    const lo = parseInt(tok[0], 10);
    const hi = parseInt(tok[tok.length - 1], 10);
    return lo === hi ? `${ordinal(lo)} degree black belt` : `${ordinal(lo)}-${ordinal(hi)} degree black belt`;
  }
  if (/^[A-Za-z]/.test(tok) && tok.length > 1) return `${tok} belts`;
  return tok;
}

/** A plain-English reading of a ring code such as TB/23/1517/D. Parts that are not understood are shown as they are. */
export function describeCode(rawCode: string): string {
  const parts = rawCode.trim().replace(/^CX-/i, '').split('/');
  let prefix = parts[0] ?? '';
  const tags: string[] = [];
  if (/^Rec-/i.test(prefix)) {
    tags.push('recreational');
    prefix = prefix.slice(4);
  }
  const spec = /^Spec-([A-Za-z])-/i.exec(prefix);
  if (spec) {
    tags.push(`special ${spec[1].toUpperCase()}`);
    prefix = prefix.slice(spec[0].length);
  }
  const g = /^(T?)(B&G|B|G|M|W)$/i.exec(prefix);
  const black = !!g && g[1] !== '';
  const lead = g ? GENDER_WORD[g[2].toUpperCase()] : prefix;
  const tokens = parts.slice(1).filter((p, i, all) => !(i === all.length - 1 && /^[A-E]$/i.test(p) && all.length > 1));
  return [lead, ...tags, ...tokens.map((t) => describeToken(t, black))].filter(Boolean).join(', ');
}

/** Recreational, Tiger and special-abilities divisions do not award points. */
export function noPointsReason(rawCode: string): string {
  const c = rawCode.trim().replace(/^CX-/i, '');
  if (/^Rec-/i.test(c)) return 'recreational';
  if (/^TT\b/i.test(c)) return 'Tiger';
  if (/^Spec-/i.test(c)) return 'special abilities';
  return '';
}

// ---------------------------------------------------------------------------------------------
// Following the sheet's own ring codes

function entrantsFor(members: Person[], kind: EventKind): PlannedEntrant[] {
  return members.filter((p) => p.events.has(kind)).map((p) => ({ name: p.name, school: p.school, ataId: p.ataId }));
}

function makeRing(family: Family, code: string, assignText: string, members: Person[]): PlannedRing | null {
  const events: Partial<Record<EventKind, PlannedEntrant[]>> = {};
  for (const kind of FAMILY_EVENTS[family]) events[kind] = entrantsFor(members, kind);
  const entered = members.filter((p) => FAMILY_EVENTS[family].some((k) => p.events.has(k)));
  if (entered.length === 0) return null;
  const parsed = parseAssignment(assignText);
  const reason = noPointsReason(code);
  const sizeSort = parsed?.sortKey ?? `8-9999-${code}`;
  const description = describeCode(code);
  return {
    key: `${family === 'traditional' ? 'T' : 'C'}|${code}`,
    family,
    code,
    label: parsed?.label ?? `${family === 'creative' ? 'Creative/Xtreme, ' : ''}${description}`,
    division: `${family === 'creative' ? 'Creative and Xtreme: ' : ''}${description} (${code})`,
    earnsPoints: reason === '',
    noPointsReason: reason,
    people: entered.length,
    events,
    names: entered.map((p) => p.name.toLowerCase()),
    sortKey: `${sizeSort}-${family}-${code}`,
  };
}

function planFromCodes(people: Person[]): ImportPlan {
  const groups = new Map<string, { family: Family; code: string; assign: string; members: Person[] }>();
  const add = (family: Family, code: string, assign: string, p: Person) => {
    const key = `${family}|${code}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { family, code, assign, members: [] }));
    g.members.push(p);
  };
  let judgeOnly = 0;
  let oneSteps = 0;
  let unplaced = 0;
  for (const p of people) {
    if (isJudgeOnly(p.tradCode) || (p.tradCode === '' && isJudgeOnly(p.cxCode))) {
      judgeOnly++;
      continue;
    }
    if (p.oneSteps) oneSteps++;
    const tradEvents = FAMILY_EVENTS.traditional.some((k) => p.events.has(k));
    const cxEvents = FAMILY_EVENTS.creative.some((k) => p.events.has(k));
    let missing = false;
    if (p.tradCode) add('traditional', p.tradCode, p.tradAssign, p);
    else if (tradEvents) missing = true;
    if (p.cxCode && !isJudgeOnly(p.cxCode)) add('creative', p.cxCode, p.cxAssign, p);
    else if (cxEvents && !isJudgeOnly(p.cxCode)) missing = true;
    if (missing) unplaced++;
  }
  const rings: PlannedRing[] = [];
  for (const g of groups.values()) {
    const ring = makeRing(g.family, g.code, g.assign, g.members);
    if (ring) rings.push(ring);
  }
  rings.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const warnings: string[] = [];
  if (judgeOnly) warnings.push(`${judgeOnly === 1 ? '1 row is' : `${judgeOnly} rows are`} marked "judge only" and ${judgeOnly === 1 ? 'was' : 'were'} skipped.`);
  if (oneSteps) warnings.push(`${who(oneSteps)} a One-Steps entry. One-Steps is not in the app yet, so ${oneSteps === 1 ? 'that entry was' : 'those entries were'} skipped.`);
  if (unplaced) warnings.push(`${unplaced === 1 ? '1 person ticked' : `${unplaced} people ticked`} events but ${unplaced === 1 ? 'has' : 'have'} no ring code for them, so ${unplaced === 1 ? 'is' : 'are'} not in any ring.`);
  return { mode: 'codes', rings, stats: { people: people.length - judgeOnly, judgeOnly, oneSteps, unplaced }, warnings, problems: [] };
}

// ---------------------------------------------------------------------------------------------
// Building divisions when the sheet has no ring codes

export interface DivisionOptions {
  maxRing: number;
  maxCreative: number;
  /** Random numbers for the random split. Pass a seeded function in tests. */
  random: () => number;
}

/** Small deterministic random number generator, so a split can be repeated in tests. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type RankInfo = { black: true; degree: number } | { black: false; group: string };

/** Color belt groups as the HU Lee Classic sheet uses them. "Rec. Black" is a Recommended black belt, who competes with the color belts. */
export function classifyRank(text: string): RankInfo | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/\brec(ommended|\.)?\s*black|red\s*[\/-]?\s*black|\bred\b/.test(t) && !/\d\s*(st|nd|rd|th)?\s*degree/.test(t)) return { black: false, group: 'Blue-Rec. Black' };
  if (/black|degree|\bdan\b/.test(t) || /^\d$/.test(t)) {
    const d = /(\d)/.exec(t);
    return { black: true, degree: d ? parseInt(d[1], 10) : 1 };
  }
  if (/white|orange|yellow/.test(t)) return { black: false, group: 'White-Yellow' };
  if (/camo|green|purple/.test(t)) return { black: false, group: 'Camo-Purple' };
  if (/blue|brown/.test(t)) return { black: false, group: 'Blue-Rec. Black' };
  return null;
}

function ageBand(age: number): { code: string; junior: boolean } {
  if (age <= 8) return { code: '0008', junior: true };
  if (age <= 10) return { code: '0910', junior: true };
  if (age <= 12) return { code: '1112', junior: true };
  if (age <= 14) return { code: '1314', junior: true };
  if (age <= 17) return { code: '1517', junior: true };
  if (age <= 29) return { code: '1829', junior: false };
  if (age <= 39) return { code: '3039', junior: false };
  if (age <= 49) return { code: '4049', junior: false };
  if (age <= 59) return { code: '5059', junior: false };
  if (age <= 69) return { code: '6069', junior: false };
  return { code: '70+', junior: false };
}

function blackRankGroup(degree: number, band: { code: string; junior: boolean }): string {
  if (band.junior) return band.code === '0008' ? '123' : degree === 1 ? '1' : '23';
  if (degree >= 6) return '678';
  if (degree >= 4) return '45';
  if (band.code === '6069' || band.code === '70+') return '123';
  return degree === 1 ? '1' : '23';
}

/** Split `people` into the fewest equal rings of at most `max`, mixing them at random. */
export function splitEvenly<T>(people: T[], max: number, random: () => number): T[][] {
  const n = people.length;
  if (n === 0) return [];
  const k = Math.max(1, Math.ceil(n / Math.max(1, max)));
  const pool = [...people];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const base = Math.floor(n / k);
  const extra = n % k;
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < k; i++) {
    const size = base + (i < extra ? 1 : 0);
    out.push(pool.slice(at, at + size));
    at += size;
  }
  return out;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function planFromDivisions(people: Person[], opts: DivisionOptions): ImportPlan {
  const divisions = new Map<string, { trad: Person[]; cx: Person[] }>();
  let unplaced = 0;
  let oneSteps = 0;
  for (const p of people) {
    if (p.oneSteps) oneSteps++;
    const anyTrad = FAMILY_EVENTS.traditional.some((k) => p.events.has(k));
    const anyCx = FAMILY_EVENTS.creative.some((k) => p.events.has(k));
    if (!anyTrad && !anyCx) continue;
    const gl = genderLetter(p.gender);
    const rank = classifyRank(p.rank);
    if (!gl || p.age === null || !rank) {
      unplaced++;
      continue;
    }
    const band = ageBand(p.age);
    const letter = band.junior ? (gl === 'M' ? 'B' : 'G') : gl === 'M' ? 'M' : 'W';
    const rankKey = rank.black ? blackRankGroup(rank.degree, band) : rank.group;
    const code = `${rank.black ? 'T' : ''}${letter}/${rankKey}/${band.code}`;
    let d = divisions.get(code);
    if (!d) divisions.set(code, (d = { trad: [], cx: [] }));
    if (anyTrad) d.trad.push(p);
    if (anyCx) d.cx.push(p);
  }
  const rings: PlannedRing[] = [];
  for (const [divCode, d] of divisions) {
    const lanes: [Family, Person[], number][] = [
      ['traditional', d.trad, opts.maxRing],
      ['creative', d.cx, opts.maxCreative],
    ];
    for (const [family, pool, max] of lanes) {
      splitEvenly(pool, max, opts.random).forEach((members, i) => {
        const code = `${family === 'creative' ? 'CX-' : ''}${divCode}/${LETTERS[i] ?? String(i + 1)}`;
        const ring = makeRing(family, code, '', members);
        if (ring) {
          const prefix = family === 'creative' ? 'Creative/Xtreme, ' : '';
          rings.push({ ...ring, label: `${prefix}${describeCode(code)}, ring ${LETTERS[i] ?? i + 1}`, division: `${family === 'creative' ? 'Creative and Xtreme: ' : ''}${code}`, sortKey: `${divCode}-${family}-${i}` });
        }
      });
    }
  }
  rings.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const warnings = [
    'This file has no ring codes, so the rings were built from gender, age and rank using the 2026-27 rules. Divisions with only a few people are not combined yet.',
  ];
  if (oneSteps) warnings.push(`${who(oneSteps)} a One-Steps entry. One-Steps is not in the app yet, so ${oneSteps === 1 ? 'that entry was' : 'those entries were'} skipped.`);
  if (unplaced) warnings.push(`${unplaced === 1 ? '1 person' : `${unplaced} people`} could not be placed because their gender, age or rank was missing or not understood.`);
  return { mode: 'divisions', rings, stats: { people: people.length, judgeOnly: 0, oneSteps, unplaced }, warnings, problems: [] };
}

// ---------------------------------------------------------------------------------------------

export function buildPlan(table: Table, opts: { seasonYear: number } & Partial<DivisionOptions>): ImportPlan {
  const { people, columns } = readPeople(table, opts.seasonYear);
  const none = (problems: string[]): ImportPlan => ({ mode: 'codes', rings: [], stats: { people: 0, judgeOnly: 0, oneSteps: 0, unplaced: 0 }, warnings: [], problems });
  if (!columns.hasName) return none(['I could not find the names. The sheet needs "First name" and "Last name" columns (or one "Name" column) in its first row.']);
  if (people.length === 0) return none(['I could not find any competitors below the headings.']);
  if (columns.hasRingCodes) return planFromCodes(people);
  const missing: string[] = [];
  if (!columns.hasGender) missing.push('gender');
  if (!columns.hasAge) missing.push('age or birth date');
  if (!columns.hasRank) missing.push('rank or belt');
  if (missing.length > 0) {
    return none([`This sheet has no ring codes, and to build rings myself I also need columns for ${missing.join(', ')}.`]);
  }
  return planFromDivisions(people, {
    maxRing: opts.maxRing ?? DEFAULT_MAX_RING,
    maxCreative: opts.maxCreative ?? DEFAULT_MAX_CREATIVE,
    random: opts.random ?? Math.random,
  });
}
