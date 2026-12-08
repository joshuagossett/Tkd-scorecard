import { describe, expect, it } from 'vitest';
import { newRing } from '../../store/store';
import { createRoom, handle, joinRoom, memberOf, nowFor, snapshotFor, type ClientMessage, type Member, type Now } from '../room';
import { toWire } from '../wire';

const info = { name: 'Test Classic', date: '2026-12-12', location: '', cls: 'A' as const };
const event = (id: string) => {
  const r = newRing('point-sparring', 'Ring 4', 'g1');
  r.id = id;
  return toWire(r, {});
};

function ring() {
  const made = createRoom({ code: 'K7Q2', mode: 'official', tournament: info, events: [event('s')] })!;
  const state = made.state;
  const keeper = memberOf(state, made.token)!;
  const member = (pin?: string) => {
    const j = joinRoom(state, pin);
    if (!j.ok) throw new Error(j.reason);
    return memberOf(state, j.token)!;
  };
  const send = (who: Member, msg: ClientMessage, now = 1000) => handle(state, who, msg, { now, online: () => true });
  return { state, keeper, member, send };
}

const match: Now = { eventId: 's', matchId: 'r0m0', clock: { leftMs: 120_000, running: true } };

describe('the match on the mat', () => {
  it('is kept from the scorekeeper and counted down for whoever looks later', () => {
    const { state, keeper, member, send } = ring();
    const out = send(keeper, { type: 'now', now: match });
    expect(out).toMatchObject({ tellNow: true, save: true });
    expect(nowFor(state, 51_000)).toEqual({ ...match, clock: { leftMs: 70_000, running: true } });
    expect(nowFor(state, 999_000)!.clock!.leftMs).toBe(0);
    expect(snapshotFor(state, member(), 51_000).now!.clock!.leftMs).toBe(70_000);
  });

  it('cannot be set or cleared by a parent, or by a backup who is not scoring', () => {
    const { state, keeper, member, send } = ring();
    send(keeper, { type: 'now', now: match });
    for (const who of [member(), member(state.pin!)]) {
      expect(send(who, { type: 'now', now: null }).tellNow).toBeUndefined();
      expect(send(who, { type: 'now', now: { eventId: 's', matchId: 'zz' } }).tellNow).toBeUndefined();
    }
    expect(nowFor(state, 1000)!.matchId).toBe('r0m0');
  });

  it('ignores nonsense', () => {
    const { state, keeper, send } = ring();
    const bad = [{ eventId: 'nope' }, { eventId: 's', matchId: '__proto__' }, { eventId: 's', clock: { leftMs: -1, running: true } }, { eventId: 's', clock: { leftMs: 1e12, running: false } }, 7];
    for (const now of bad) send(keeper, { type: 'now', now: now as Now });
    expect(nowFor(state, 1000)).toBeNull();
  });

  it('is dropped when someone else takes over', () => {
    const { state, keeper, member, send } = ring();
    send(keeper, { type: 'now', now: match });
    const backup = member(state.pin!);
    send(backup, { type: 'claim', eventId: null });
    expect(send(keeper, { type: 'answer', from: backup.id, ok: true }).tellNow).toBe(true);
    expect(nowFor(state, 1000)).toBeNull();
  });
});
