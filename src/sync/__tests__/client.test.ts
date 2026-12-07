// Several phones talking to one room: the real sync code and the real room rules, joined by a pretend network.
import { describe, expect, it } from 'vitest';
import type { Db, Ring, Tournament } from '../../store/model';
import { newRing } from '../../store/store';
import { RingSync, type Outgoing } from '../client';
import { prepareShare, recordJoin, recordShare } from '../local';
import { createRoom, handle, joinRoom, memberOf, snapshotFor, viewFor, type Member, type RoomState, type ServerMessage, type ShareMode } from '../room';

const emptyDb = (): Db => ({ version: 1, deviceId: 'd', competitors: [], tournaments: [] });

class Phone {
  db = emptyDb();
  online = false;
  puts = 0;
  token = '';
  sync!: RingSync;
  constructor(private net: Net) {}
  store = {
    get: () => this.db,
    mutate: (fn: (d: Db) => void) => {
      const next = structuredClone(this.db);
      fn(next);
      this.db = next;
    },
  };
  start(code: string, token: string) {
    this.token = token;
    this.sync = new RingSync(this.store, code, (msg) => this.net.fromPhone(this, msg));
  }
  connect() {
    this.online = true;
    this.net.fromPhone(this, { type: 'hello', token: this.token });
    this.net.run();
  }
  disconnect() {
    this.online = false;
    this.sync.disconnected();
  }
  ring(id: string): Ring {
    return this.db.tournaments.flatMap((t) => t.rings).find((r) => r.id === id) as Ring;
  }
  state(id: string) {
    return this.db.shares![0].events[id];
  }
  score(id: string, a: number) {
    this.store.mutate((d) => {
      const r = d.tournaments.flatMap((t) => t.rings).find((x) => x.id === id)!;
      r.performances.e1 = { scores: { A: a } };
    });
    this.sync.flush();
  }
  a(id: string) {
    return this.ring(id).performances.e1?.scores.A;
  }
}

class Net {
  queue: (() => void)[] = [];
  phones: Phone[] = [];
  room!: RoomState;

  fromPhone(phone: Phone, msg: Outgoing): boolean {
    if (!phone.online) return false;
    if (msg.type === 'put') phone.puts++;
    const copy = structuredClone(msg);
    this.queue.push(() => {
      const member = memberOf(this.room, phone.token) as Member;
      if (copy.type === 'hello') return this.toPhone(phone, snapshotFor(this.room, member));
      const out = handle(this.room, member, copy);
      if (out.reply) this.toPhone(phone, out.reply);
      for (const id of out.changed)
        for (const p of this.phones) {
          if (p === phone && !out.tellSender) continue;
          this.toPhone(p, { type: 'event', ...viewFor(this.room.events[id], memberOf(this.room, p.token) as Member) });
        }
    });
    return true;
  }
  toPhone(phone: Phone, msg: ServerMessage) {
    const copy = structuredClone(msg);
    this.queue.push(() => {
      if (phone.online) phone.sync.onMessage(copy);
    });
  }
  step() {
    this.queue.shift()?.();
  }
  run() {
    for (let i = 0; this.queue.length > 0; i++) {
      if (i > 500) throw new Error('phones keep talking: sync loop');
      this.step();
    }
  }
}

function setup(mode: ShareMode) {
  const net = new Net();
  const host = new Phone(net);
  const rings = (['trad-forms', 'trad-weapons'] as const).map((kind, i) => {
    const r = newRing(kind, 'Ring 4', 'g1');
    r.id = i === 0 ? 'f' : 'w';
    r.code = 'K7Q2';
    r.entrants = [{ id: 'e1', name: 'Ava Smith', school: 'North' }];
    return r;
  });
  const t: Tournament = { id: 't1', name: 'Test Classic', date: '2026-12-12', location: '', cls: 'A', rings, createdAt: 0 };
  host.db.tournaments.push(t);

  const prepared = prepareShare(host.db, 't1', 'g1', mode)!;
  const made = createRoom(prepared.input)!;
  net.room = made.state;
  host.store.mutate((d) => recordShare(d, prepared, { code: 'K7Q2', token: made.token, pin: made.state.pin }));
  host.start('K7Q2', made.token);

  const join = (pin?: string, db?: Db) => {
    const phone = new Phone(net);
    if (db) phone.db = db;
    const j = joinRoom(net.room, pin);
    if (!j.ok) throw new Error(j.reason);
    const snapshot = snapshotFor(net.room, memberOf(net.room, j.token)!);
    phone.store.mutate((d) => void recordJoin(d, { code: 'K7Q2', token: j.token, snapshot }));
    phone.start('K7Q2', j.token);
    net.phones.push(phone);
    phone.connect();
    return phone;
  };
  net.phones.push(host);
  host.connect();
  return { net, host, join };
}

describe('2B: the scorekeeper scores and parents watch', () => {
  it('shows the score on a parent phone, with the short name there and the full name kept by the scorekeeper', () => {
    const { net, host, join } = setup('official');
    const parent = join();

    host.score('f', 8);
    net.run();

    expect(parent.a('f')).toBe(8);
    expect(parent.ring('f').entrants[0].name).toBe('Ava S.');
    expect(host.ring('f').entrants[0].name).toBe('Ava Smith');
    expect(parent.db.tournaments[0]).toMatchObject({ name: 'Test Classic', date: '2026-12-12', cls: 'A' });
    expect(parent.db.shares![0]).toMatchObject({ role: 'viewer', code: 'K7Q2' });
    expect(parent.puts).toBe(0);
    expect(host.puts).toBe(1);
  });
});

describe('2A: parents score together', () => {
  it('sends each change once and never echoes it back', () => {
    const { net, host, join } = setup('parents');
    const mom = join();
    const dad = join();

    mom.score('f', 7);
    net.run();

    expect([host.a('f'), dad.a('f')]).toEqual([7, 7]);
    expect([host.puts, mom.puts, dad.puts]).toEqual([0, 1, 0]);
    expect(dad.state('f').claim).toBe('other');
    expect(mom.state('f').claim).toBe('me');
  });

  it('leaves an event open to anyone after the sharer only changed the running order', () => {
    const { net, host, join } = setup('parents');
    const mom = join();
    host.store.mutate((d) => {
      d.tournaments[0].rings[0].entrants[0].scratched = true;
    });
    host.sync.flush();
    net.run();
    expect([host.state('f').claim, mom.state('f').claim]).toEqual([null, null]);
    expect(mom.ring('f').entrants[0].scratched).toBe(true);
  });

  it('sends several quick changes in order without calling them a conflict', () => {
    const { net, join } = setup('parents');
    const mom = join();
    mom.score('f', 1);
    mom.score('f', 2);
    mom.score('f', 3);
    net.run();
    expect(net.room.events.f.data.performances.e1.scores.A).toBe(3);
    expect(mom.state('f').conflict).toBeUndefined();
  });

  it('catches up after scoring with no signal', () => {
    const { host, join } = setup('parents');
    const mom = join();
    mom.disconnect();
    mom.score('f', 4);
    mom.score('f', 5);
    mom.connect();
    expect(host.a('f')).toBe(5);
    expect(mom.state('f').conflict).toBeUndefined();
  });

  it('is not confused when the answer to a change is lost', () => {
    const { net, host, join } = setup('parents');
    const mom = join();
    mom.score('f', 4);
    net.step(); // the service takes the change...
    mom.disconnect(); // ...and the signal drops before the answer arrives
    net.run();
    mom.score('f', 6);
    mom.connect();
    expect(host.a('f')).toBe(6);
    expect(mom.state('f').conflict).toBeUndefined();
  });

  function clash() {
    const s = setup('parents');
    const mom = s.join();
    const dad = s.join();
    mom.score('f', 4);
    s.net.run();
    mom.disconnect();
    mom.score('f', 5);
    dad.sync.takeOver('f');
    s.net.run();
    dad.score('f', 9);
    s.net.run();
    mom.connect();
    return { ...s, mom, dad };
  }

  it('never overwrites unsent scores without asking', () => {
    const { host, mom } = clash();
    expect(mom.a('f')).toBe(5);
    expect(mom.state('f').conflict?.data.performances.e1.scores.A).toBe(9);
    expect(host.a('f')).toBe(9);
  });

  it('sends this phone’s version when the person keeps theirs', () => {
    const { net, host, mom, dad } = clash();
    mom.sync.keepMine('f');
    net.run();
    expect([mom.a('f'), dad.a('f'), host.a('f')]).toEqual([5, 5, 5]);
    expect(mom.state('f').conflict).toBeUndefined();
    expect(dad.state('f').claim).toBe('other');
  });

  it('takes the other version when the person chooses it', () => {
    const { net, mom } = clash();
    mom.sync.useTheirs('f');
    mom.sync.flush();
    net.run();
    expect(mom.a('f')).toBe(9);
    expect(mom.state('f').conflict).toBeUndefined();
    expect(net.room.events.f.data.performances.e1.scores.A).toBe(9);
  });

  it('asks as well when a score is saved just after someone else took the event over', () => {
    const { net, join } = setup('parents');
    const mom = join();
    const dad = join();
    mom.score('f', 4);
    net.run();
    dad.sync.takeOver('f');
    net.run();
    mom.score('f', 5); // her score sheet was already open
    net.run();
    expect(mom.state('f').conflict).toBeDefined();
    expect(net.room.events.f.data.performances.e1.scores.A).toBe(4);
  });
});

describe('joining and ending', () => {
  it('links a shared competitor to one already saved on the parent phone', () => {
    const { join } = setup('official');
    const db = emptyDb();
    db.competitors.push({ id: 'mine', name: 'Ava Smith', school: 'North', mine: true });
    const parent = join(undefined, db);
    expect(parent.ring('f').entrants[0].competitorId).toBe('mine');
  });

  it('does not make a second copy when the same ring is joined again', () => {
    const { join } = setup('parents');
    const first = join();
    first.db.shares = [];
    const again = join(undefined, first.db);
    expect(again.db.tournaments).toHaveLength(1);
    expect(again.db.tournaments[0].rings).toHaveLength(2);
    expect(again.db.shares).toHaveLength(1);
  });

  it('remembers that the ring ended', () => {
    const { join } = setup('parents');
    const mom = join();
    mom.sync.onMessage({ type: 'ended' });
    expect(mom.db.shares![0].ended).toBe(true);
  });
});
