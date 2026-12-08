/**
 * Keeps one shared ring on this phone in step with the online copy. It knows nothing about the network:
 * `send` hands a message to whatever connection exists, and `onMessage` is fed what comes back.
 *
 * The rule that matters: scores that have not reached the service are never overwritten without asking.
 */
import type { Db, Share, SharedEvent } from '../store/model';
import { ASK_MS, type ClientMessage, type EventView, type Now, type ServerMessage } from './room';
import { applyWire, assignAliases, stableString, toWire, type WireEvent } from './wire';

export type Outgoing = ClientMessage | { type: 'hello'; token: string };

export interface StoreLike {
  get(): Db;
  mutate(fn: (draft: Db) => void): void;
}

/** This phone is asking to take over scoring. */
export interface TakeOver {
  eventId: string | null;
  status: 'waiting' | 'refused';
  /** When it may take over without an answer. Null while that is not known, or when only a yes will do. */
  forceAt: number | null;
  /** The scorekeeper's phone is not connected. */
  away: boolean;
}

/** Someone is asking this phone to hand scoring over. */
export interface Asking {
  from: string;
  eventId: string | null;
  /** When they may take over if there is no answer. */
  until: number;
}

/** What is on the mat, as a watching phone sees it. `endsAt` is this phone's time for a running clock. */
export type Watching = Now & { endsAt: number | null };

/** The passing state of a live ring. It is never saved: the service sends it again after a reconnect. */
export interface Live {
  takeover: TakeOver | null;
  asking: Asking | null;
  now: Watching | null;
}

export const IDLE: Live = { takeover: null, asking: null, now: null };

const watching = (now: Now | null | undefined): Watching | null =>
  now ? { ...now, endsAt: now.clock?.running ? Date.now() + now.clock.leftMs : null } : null;

const findShare = (d: Db, code: string) => d.shares?.find((s) => s.code === code);
const ringsOf = (d: Db, share: Share) => d.tournaments.find((t) => t.id === share.tid)?.rings.filter((r) => r.id in share.events) ?? [];

export class RingSync {
  private online = false;
  /** Event id -> the data sent and not yet answered. */
  private inflight = new Map<string, string>();
  /** Data the service refused as unreadable; not resent until it changes. */
  private refused = new Map<string, string>();
  /** Events whose conflict is to be settled with this phone's version, once the other phone agrees. */
  private keeping = new Set<string>();
  /** What this phone, as scorekeeper, says is on the mat, and when it said so. */
  private mat: { now: Now | null; at: number } = { now: null, at: 0 };
  live: Live = IDLE;

  constructor(
    private store: StoreLike,
    private code: string,
    private send: (msg: Outgoing) => boolean,
    private changed: () => void = () => {},
  ) {}

  disconnected(): void {
    this.online = false;
    this.inflight.clear();
    this.keeping.clear();
    // The question and the request are both asked for again once connected. What was on the mat stays on screen.
    this.setLive({ takeover: null, asking: null });
  }

  private setLive(patch: Partial<Live>): void {
    const next = { ...this.live, ...patch };
    if (next.takeover === this.live.takeover && next.asking === this.live.asking && next.now === this.live.now) return;
    this.live = next;
    this.changed();
  }

  /** Send every event that has changes the service has not seen. */
  flush(): void {
    const db = this.store.get();
    const share = findShare(db, this.code);
    if (!share || share.ended || share.role === 'viewer') return;
    const rings = ringsOf(db, share);
    const aliases = assignAliases(rings, share.aliases);

    const outgoing: { id: string; text: string; rev: number }[] = [];
    const clashes: string[] = [];
    for (const ring of rings) {
      const ev = share.events[ring.id];
      if (ev.conflict || this.inflight.has(ring.id)) continue;
      const text = stableString(toWire(ring, aliases));
      if (text === ev.synced || text === this.refused.get(ring.id)) continue;
      if (ev.claim === 'other') clashes.push(ring.id);
      else if (this.online) outgoing.push({ id: ring.id, text, rev: ev.rev });
    }

    if (clashes.length > 0 || Object.keys(aliases).length !== Object.keys(share.aliases).length) {
      this.update((s) => {
        s.aliases = aliases;
        for (const id of clashes) {
          const ev = s.events[id];
          ev.conflict = { data: JSON.parse(ev.synced) as WireEvent, rev: ev.rev };
        }
      });
    }
    for (const o of outgoing) {
      this.inflight.set(o.id, o.text);
      if (!this.send({ type: 'put', eventId: o.id, baseRev: o.rev, data: JSON.parse(o.text) as WireEvent })) this.inflight.delete(o.id);
    }
  }

  onMessage(msg: ServerMessage): void {
    if (msg.type === 'snapshot') {
      this.online = true;
      this.inflight.clear();
      this.update((s) => {
        s.role = msg.role;
        s.mode = msg.mode;
        if (msg.pin) s.pin = msg.pin;
      });
      for (const view of msg.events) this.take(view);
      this.settle();
      if (this.keeper()) this.sendNow();
      else this.setLive({ now: watching(msg.now) });
    } else if (msg.type === 'event') {
      this.take(msg);
      this.settle();
    } else if (msg.type === 'now') {
      if (!this.keeper()) this.setLive({ now: watching(msg.now) });
    } else if (msg.type === 'ask') {
      this.setLive({ asking: { from: msg.from, eventId: msg.eventId, until: Date.now() + ASK_MS } });
    } else if (msg.type === 'ask-off') {
      if (this.live.asking?.from === msg.from) this.setLive({ asking: null });
    } else if (msg.type === 'asked') {
      const forceAt = msg.waitMs === null ? null : Date.now() + msg.waitMs;
      if (this.live.takeover) this.setLive({ takeover: { eventId: msg.eventId, status: 'waiting', forceAt, away: msg.waitMs === 0 } });
    } else if (msg.type === 'answered') {
      if (msg.ok) this.setLive({ takeover: null });
      else {
        this.keeping.clear();
        this.setLive({ takeover: { eventId: msg.eventId, status: 'refused', forceAt: null, away: false } });
      }
    } else if (msg.type === 'ack') {
      const text = this.inflight.get(msg.eventId);
      this.inflight.delete(msg.eventId);
      if (text === undefined) return;
      this.update((s) => {
        const ev = s.events[msg.eventId];
        if (!ev) return;
        ev.rev = msg.rev;
        ev.synced = text;
        ev.claim = msg.claim;
      });
    } else if (msg.type === 'reject') {
      if (msg.eventId === null) {
        this.setLive({ takeover: null });
        return;
      }
      const text = this.inflight.get(msg.eventId);
      this.inflight.delete(msg.eventId);
      if (msg.reason === 'invalid' || msg.reason === 'unknown') {
        if (text !== undefined) this.refused.set(msg.eventId, text);
      } else if (msg.view) {
        this.take(msg.view);
      }
    } else if (msg.type === 'ended') {
      this.online = false;
      this.update((s) => {
        s.ended = true;
      });
      return;
    }
    this.flush();
  }

  /** Ask to score this event, or every event when `eventId` is null. The phone scoring now has to agree. */
  takeOver(eventId: string | null): void {
    if (this.send({ type: 'claim', eventId })) this.setLive({ takeover: { eventId, status: 'waiting', forceAt: null, away: false } });
  }

  /** Take over without an answer. The service only allows it once the wait is over. */
  forceTakeOver(): void {
    const t = this.live.takeover;
    if (t) this.send({ type: 'claim', eventId: t.eventId, force: true });
  }

  cancelTakeOver(): void {
    if (this.live.takeover?.status === 'waiting') this.send({ type: 'cancel' });
    this.keeping.clear();
    this.setLive({ takeover: null });
  }

  /** Reply to the phone asking to take over. */
  answer(ok: boolean): void {
    const asking = this.live.asking;
    if (!asking) return;
    this.send({ type: 'answer', from: asking.from, ok });
    this.setLive({ asking: null });
  }

  /** Tell people watching what is on the mat. Kept, and sent again after a reconnect. */
  setNow(now: Now | null): void {
    this.mat = { now, at: Date.now() };
    this.setLive({ now: watching(now) });
    this.sendNow();
  }

  private sendNow(): void {
    if (!this.online || !this.keeper()) return;
    let { now } = this.mat;
    if (now?.clock?.running) now = { ...now, clock: { running: true, leftMs: Math.max(0, now.clock.leftMs - (Date.now() - this.mat.at)) } };
    this.send({ type: 'now', now });
  }

  /** Is this the scorekeeper's phone, in a ring that has one? */
  private keeper(): boolean {
    const share = findShare(this.store.get(), this.code);
    return !!share && share.mode === 'official' && share.role !== 'viewer' && Object.values(share.events).some((e) => e.claim === 'me');
  }

  /** Once events change hands, requests and questions about them are over, and so is a pick on the mat. */
  private settle(): void {
    const share = findShare(this.store.get(), this.code);
    if (!share) return;
    const claimOf = (id: string | null) => (id === null ? Object.values(share.events) : [share.events[id]]).map((e) => e?.claim);
    const { takeover, asking } = this.live;
    if (takeover && claimOf(takeover.eventId).every((c) => c === 'me')) this.setLive({ takeover: null });
    if (asking && claimOf(asking.eventId).every((c) => c !== 'me')) this.setLive({ asking: null });
    if (this.mat.now && share.events[this.mat.now.eventId]?.claim !== 'me') {
      this.mat = { now: null, at: 0 };
      this.setLive({ now: null });
    }
    // Having just become the scorekeeper, what the last one had on the mat is no longer news.
    if (this.keeper() && !this.mat.now && this.live.now) this.setLive({ now: null });
  }

  /** Settle a conflict by sending this phone's version over the other one. */
  keepMine(eventId: string): void {
    if (!this.online) return;
    const current = findShare(this.store.get(), this.code)?.events[eventId];
    if (!current?.conflict) return;
    if (current.claim === 'other') {
      // Someone else is scoring it now, so they have to agree first.
      this.keeping.add(eventId);
      const share = findShare(this.store.get(), this.code)!;
      this.takeOver(share.mode === 'official' ? null : eventId);
      return;
    }
    this.update((s) => {
      const ev = s.events[eventId];
      if (!ev?.conflict) return;
      ev.rev = ev.conflict.rev;
      ev.synced = stableString(ev.conflict.data);
      ev.claim = 'me';
      delete ev.conflict;
    });
    this.takeOver(eventId);
    this.flush();
  }

  /** Settle a conflict by dropping this phone's version. */
  useTheirs(eventId: string): void {
    const conflict = findShare(this.store.get(), this.code)?.events[eventId]?.conflict;
    if (conflict) this.replace(eventId, conflict.data, conflict.rev);
  }

  private update(fn: (share: Share, draft: Db) => void): void {
    this.store.mutate((d) => {
      const share = findShare(d, this.code);
      if (share) fn(share, d);
    });
  }

  /** Make the local record match the online data. */
  private replace(eventId: string, data: WireEvent, rev: number): void {
    this.update((s, d) => {
      const rings = d.tournaments.find((t) => t.id === s.tid)?.rings;
      const i = rings?.findIndex((r) => r.id === eventId) ?? -1;
      const ev: SharedEvent | undefined = s.events[eventId];
      if (!rings || i < 0 || !ev) return;
      rings[i] = applyWire(rings[i], data, s.aliases);
      ev.synced = stableString(data);
      ev.rev = rev;
      delete ev.conflict;
    });
  }

  /** The service says how an event stands. Work out what that means for the local copy. */
  private take(view: EventView): void {
    const id = view.data.id;
    const db = this.store.get();
    const share = findShare(db, this.code);
    const ring = share && ringsOf(db, share).find((r) => r.id === id);
    if (!share || !ring) return;
    if (this.keeping.has(id) && view.claim === 'me') {
      // The other phone agreed: ours goes over theirs.
      this.keeping.delete(id);
      this.update((s) => {
        const e = s.events[id];
        e.claim = 'me';
        e.rev = view.rev;
        e.synced = stableString(view.data);
        delete e.conflict;
      });
      return;
    }
    const ev = share.events[id];
    const mine = stableString(toWire(ring, assignAliases([ring], share.aliases)));
    const theirs = stableString(view.data);
    const unsent = share.role !== 'viewer' && mine !== ev.synced && mine !== theirs;

    const note = (fn: (e: SharedEvent) => void) =>
      this.update((s) => {
        const e = s.events[id];
        e.claim = view.claim;
        fn(e);
      });

    if (mine === theirs) {
      note((e) => {
        e.synced = theirs;
        e.rev = view.rev;
        delete e.conflict;
      });
    } else if (!unsent) {
      note(() => {});
      this.replace(id, view.data, view.rev);
    } else if (view.rev === ev.rev && view.claim !== 'other' && !ev.conflict) {
      note(() => {}); // nothing new online: the local changes are simply waiting to be sent
    } else if (view.byMe && view.claim !== 'other') {
      note((e) => {
        // an earlier send of ours arrived; what came after it still has to go
        e.synced = theirs;
        e.rev = view.rev;
      });
    } else {
      note((e) => {
        e.conflict = { data: view.data, rev: view.rev };
      });
    }
  }
}
