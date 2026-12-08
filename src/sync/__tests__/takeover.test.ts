import { describe, expect, it } from 'vitest';
import { newRing } from '../../store/store';
import { ASK_MS, createRoom, handle, joinRoom, memberOf, pendingAsks, type ClientMessage, type Member, type RoomState } from '../room';
import { toWire } from '../wire';

const info = { name: 'Test Classic', date: '2026-12-12', location: '', cls: 'A' as const };
const event = (id: string) => {
  const r = newRing('trad-forms', 'Ring 4', 'g1');
  r.id = id;
  r.entrants = [{ id: 'e1', name: 'Ava Smith', school: 'North' }];
  return toWire(r, {});
};

function ring() {
  const made = createRoom({ code: 'K7Q2', mode: 'official', tournament: info, events: [event('f'), event('w')] })!;
  const state: RoomState = made.state;
  const keeper = memberOf(state, made.token)!;
  const j = joinRoom(state, state.pin!);
  if (!j.ok) throw new Error(j.reason);
  const backup = memberOf(state, j.token)!;
  const away = new Set<string>();
  const send = (who: Member, msg: ClientMessage, now = 1000) => handle(state, who, msg, { now, online: (id) => !away.has(id) });
  const holder = () => state.order.map((id) => state.events[id].claim);
  return { state, keeper, backup, away, send, holder };
}

const ask: ClientMessage = { type: 'claim', eventId: null };
const force: ClientMessage = { type: 'claim', eventId: null, force: true };

describe('taking over scoring needs the scorekeeper’s OK', () => {
  it('asks the scorekeeper instead of handing over at once', () => {
    const { keeper, backup, send, holder } = ring();
    const out = send(backup, ask);
    expect(holder()).toEqual([keeper.id, keeper.id]);
    expect(out.changed).toEqual([]);
    expect(out.reply).toEqual({ type: 'asked', eventId: null, waitMs: ASK_MS });
    expect(out.send).toEqual([{ to: keeper.id, msg: { type: 'ask', from: backup.id, eventId: null } }]);
  });

  it('hands over when the scorekeeper says OK', () => {
    const { keeper, backup, send, holder } = ring();
    send(backup, ask);
    const out = send(keeper, { type: 'answer', from: backup.id, ok: true });
    expect(holder()).toEqual([backup.id, backup.id]);
    expect(out.changed).toEqual(['f', 'w']);
    expect(out.send).toEqual([{ to: backup.id, msg: { type: 'answered', eventId: null, ok: true } }]);
  });

  it('keeps the scorekeeper in charge when they say no, even after the ten seconds', () => {
    const { keeper, backup, send, holder } = ring();
    send(backup, ask);
    const out = send(keeper, { type: 'answer', from: backup.id, ok: false });
    expect(out.send).toEqual([{ to: backup.id, msg: { type: 'answered', eventId: null, ok: false } }]);
    expect(send(backup, force, 99_000).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
    // asking again is allowed, but only a yes will do it
    expect(send(backup, ask, 100_000).reply).toEqual({ type: 'asked', eventId: null, waitMs: null });
    expect(send(backup, force, 200_000).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
    expect(holder()).toEqual([keeper.id, keeper.id]);
  });

  it('lets the person asking take over after ten seconds of silence, and not before', () => {
    const { backup, send, holder } = ring();
    expect(ASK_MS).toBe(10_000);
    send(backup, ask, 1000);
    expect(send(backup, force, 10_999).reply).toMatchObject({ type: 'reject' });
    expect(send(backup, force, 11_000).changed).toEqual(['f', 'w']);
    expect(holder()).toEqual([backup.id, backup.id]);
  });

  it('does not make anyone wait for a scorekeeper whose phone is not connected, even one who said no earlier', () => {
    const { keeper, backup, away, send, holder } = ring();
    send(backup, ask);
    send(keeper, { type: 'answer', from: backup.id, ok: false });
    away.add(keeper.id);
    expect(send(backup, ask, 2000).reply).toEqual({ type: 'asked', eventId: null, waitMs: 0 });
    expect(send(backup, force, 2000).changed).toEqual(['f', 'w']);
    expect(holder()).toEqual([backup.id, backup.id]);
  });

  it('cannot be skipped by forcing without asking first', () => {
    const { keeper, backup, send, holder } = ring();
    expect(send(backup, force, 99_000).reply).toMatchObject({ type: 'reject', reason: 'claimed' });
    expect(holder()).toEqual([keeper.id, keeper.id]);
  });

  it('takes the question back when the person asking cancels, so a late OK changes nothing', () => {
    const { keeper, backup, send, holder } = ring();
    send(backup, ask);
    expect(send(backup, { type: 'cancel' }).send).toEqual([{ to: keeper.id, msg: { type: 'ask-off', from: backup.id } }]);
    expect(send(keeper, { type: 'answer', from: backup.id, ok: true }).changed).toEqual([]);
    expect(holder()).toEqual([keeper.id, keeper.id]);
  });

  it('only lets the scorekeeper answer', () => {
    const { state, backup, send, holder, keeper } = ring();
    send(backup, ask);
    expect(send(backup, { type: 'answer', from: backup.id, ok: true }).changed).toEqual([]);
    expect(holder()).toEqual([keeper.id, keeper.id]);
    expect(pendingAsks(state, keeper, 1000)).toEqual([{ type: 'ask', from: backup.id, eventId: null }]);
    expect(pendingAsks(state, backup, 1000)).toEqual([]);
  });

  it('gives an event nobody holds to whoever asks, with no question', () => {
    const made = createRoom({ code: 'K7Q2', mode: 'parents', tournament: info, events: [event('f')] })!;
    const j = joinRoom(made.state);
    if (!j.ok) throw new Error(j.reason);
    const mom = memberOf(made.state, j.token)!;
    expect(handle(made.state, mom, { type: 'claim', eventId: 'f' }).changed).toEqual(['f']);
  });
});
