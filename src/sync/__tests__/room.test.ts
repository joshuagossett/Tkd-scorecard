import { describe, expect, it } from 'vitest';
import { newRing } from '../../store/store';
import { createRoom, handle, joinRoom, memberOf, snapshotFor, type Member, type RoomState } from '../room';
import { toWire, type WireEvent } from '../wire';

const info = { name: 'Test Classic', date: '2026-12-12', location: 'Conroe', cls: 'A' as const };

function event(kind: 'trad-forms' | 'trad-weapons', id: string, scored = false): WireEvent {
  const r = newRing(kind, 'Ring 4', 'g1');
  r.id = id;
  r.entrants = [{ id: 'e1', name: 'Ava Smith', school: 'North' }];
  if (scored) r.performances = { e1: { scores: { A: 7 } } };
  return toWire(r, {});
}

function make(mode: 'parents' | 'official', events = [event('trad-forms', 'f'), event('trad-weapons', 'w')]) {
  const made = createRoom({ code: 'K7Q2', mode, tournament: info, events });
  if (!made) throw new Error('room not made');
  return { state: made.state, host: memberOf(made.state, made.token) as Member };
}

function join(state: RoomState, pin?: string): Member {
  const j = joinRoom(state, pin);
  if (!j.ok) throw new Error(j.reason);
  return memberOf(state, j.token) as Member;
}

const scores = (id: string, a: number) => {
  const d = event(id === 'f' ? 'trad-forms' : 'trad-weapons', id);
  d.performances = { e1: { scores: { A: a } } };
  return d;
};
const put = (state: RoomState, who: Member, id: string, baseRev: number, a: number) =>
  handle(state, who, { type: 'put', eventId: id, baseRev, data: scores(id, a) });

describe('2A: parents score together', () => {
  it('lets anyone with the code score, and gives the event to the first phone that scores it', () => {
    const { state } = make('parents');
    const mom = join(state);
    const dad = join(state);

    expect(mom.role).toBe('scorer');
    expect(put(state, mom, 'f', 1, 7).reply).toMatchObject({ type: 'ack', eventId: 'f', rev: 2, claim: 'me' });
    expect(put(state, dad, 'f', 2, 3).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
    expect(state.events.f.data.performances.e1.scores.A).toBe(7);
    expect(put(state, dad, 'w', 1, 4).reply).toMatchObject({ type: 'ack' });
  });

  it('does not give an event to a phone that only set it up or changed the order', () => {
    const { state, host } = make('parents');
    const mom = join(state);
    const reordered = event('trad-forms', 'f');

    expect(handle(state, host, { type: 'put', eventId: 'f', baseRev: 1, data: reordered }).reply).toMatchObject({ type: 'ack', claim: null });
    expect(put(state, mom, 'f', 2, 7).reply).toMatchObject({ type: 'ack', claim: 'me' });
  });

  it('lets another phone take an event over', () => {
    const { state } = make('parents');
    const mom = join(state);
    const dad = join(state);
    put(state, mom, 'f', 1, 7);

    handle(state, dad, { type: 'claim', eventId: 'f' });
    expect(handle(state, mom, { type: 'answer', from: dad.id, ok: true }).changed).toEqual(['f']);
    expect(put(state, dad, 'f', 2, 8).reply).toMatchObject({ type: 'ack', rev: 3 });
    expect(put(state, mom, 'f', 2, 7).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
  });

  it('keeps events the sharer already started with the sharer', () => {
    const { state } = make('parents', [event('trad-forms', 'f', true), event('trad-weapons', 'w')]);
    const mom = join(state);
    expect(snapshotFor(state, mom).events.map((e) => e.claim)).toEqual(['other', null]);
  });
});

describe('2B: scorekeeper only', () => {
  it('lets the sharer score and everyone else only watch', () => {
    const { state, host } = make('official');
    const parent = join(state);

    expect(parent.role).toBe('viewer');
    expect(put(state, parent, 'f', 1, 9).reply).toMatchObject({ type: 'reject', reason: 'read-only' });
    expect(handle(state, parent, { type: 'claim', eventId: null }).reply).toMatchObject({ type: 'reject', reason: 'read-only' });
    expect(put(state, host, 'f', 1, 7).reply).toMatchObject({ type: 'ack' });
    expect(snapshotFor(state, parent).events[0].data.performances.e1.scores.A).toBe(7);
  });

  it('shows the PIN to the sharer only', () => {
    const { state, host } = make('official');
    expect(snapshotFor(state, host).pin).toMatch(/^\d{6}$/);
    expect(snapshotFor(state, join(state)).pin).toBeUndefined();
  });

  it('lets a backup scorekeeper with the PIN take over every event at once', () => {
    const { state, host } = make('official');
    const backup = join(state, state.pin as string);

    expect(put(state, backup, 'f', 1, 5).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
    handle(state, backup, { type: 'claim', eventId: null });
    expect(handle(state, host, { type: 'answer', from: backup.id, ok: true }).changed).toEqual(['f', 'w']);
    expect(put(state, backup, 'f', 1, 5).reply).toMatchObject({ type: 'ack' });
    expect(put(state, host, 'f', 2, 6).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
  });

  it('refuses a wrong PIN', () => {
    const { state } = make('official');
    const wrong = state.pin === '000000' ? '000001' : '000000';
    expect(joinRoom(state, wrong)).toEqual({ ok: false, reason: 'bad-pin' });
  });
});

describe('protecting scores', () => {
  it('refuses a change built on an old copy of the event', () => {
    const { state, host } = make('parents');
    const mom = join(state);
    put(state, mom, 'f', 1, 7);
    handle(state, host, { type: 'claim', eventId: 'f' });
    handle(state, mom, { type: 'answer', from: host.id, ok: true });

    expect(put(state, host, 'f', 1, 2).reply).toMatchObject({ type: 'reject', reason: 'stale', view: { rev: 2 } });
  });

  it('accepts a resend after the answer to the first send was lost', () => {
    const { state } = make('parents');
    const mom = join(state);
    put(state, mom, 'f', 1, 7);
    expect(put(state, mom, 'f', 1, 8).reply).toMatchObject({ type: 'ack', rev: 3 });
  });

  it('refuses an event the room does not have, and data that is not an event', () => {
    const { state, host } = make('parents');
    expect(handle(state, host, { type: 'put', eventId: 'zzz', baseRev: 1, data: scores('f', 1) }).reply).toMatchObject({ reason: 'unknown' });
    expect(handle(state, host, { type: 'put', eventId: 'f', baseRev: 1, data: scores('w', 1) }).reply).toMatchObject({ reason: 'invalid' });
    expect(handle(state, host, { type: 'put', eventId: 'f', baseRev: 1, data: { nonsense: true } as never }).reply).toMatchObject({ reason: 'invalid' });
  });

  it('does not make a room from bad input', () => {
    expect(createRoom({ code: 'K7Q2', mode: 'parents', tournament: info, events: [] })).toBeNull();
    expect(createRoom({ code: 'K7Q2', mode: 'anyone' as never, tournament: info, events: [event('trad-forms', 'f')] })).toBeNull();
    expect(createRoom({ code: 'K7Q2', mode: 'parents', tournament: { ...info, cls: 'Z' as never }, events: [event('trad-forms', 'f')] })).toBeNull();
  });
});
