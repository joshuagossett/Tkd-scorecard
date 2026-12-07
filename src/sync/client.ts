/**
 * Keeps one shared ring on this phone in step with the online copy. It knows nothing about the network:
 * `send` hands a message to whatever connection exists, and `onMessage` is fed what comes back.
 *
 * The rule that matters: scores that have not reached the service are never overwritten without asking.
 */
import type { Db, Share, SharedEvent } from '../store/model';
import type { ClientMessage, EventView, ServerMessage } from './room';
import { applyWire, assignAliases, stableString, toWire, type WireEvent } from './wire';

export type Outgoing = ClientMessage | { type: 'hello'; token: string };

export interface StoreLike {
  get(): Db;
  mutate(fn: (draft: Db) => void): void;
}

const findShare = (d: Db, code: string) => d.shares?.find((s) => s.code === code);
const ringsOf = (d: Db, share: Share) => d.tournaments.find((t) => t.id === share.tid)?.rings.filter((r) => r.id in share.events) ?? [];

export class RingSync {
  private online = false;
  /** Event id -> the data sent and not yet answered. */
  private inflight = new Map<string, string>();
  /** Data the service refused as unreadable; not resent until it changes. */
  private refused = new Map<string, string>();

  constructor(
    private store: StoreLike,
    private code: string,
    private send: (msg: Outgoing) => boolean,
  ) {}

  disconnected(): void {
    this.online = false;
    this.inflight.clear();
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
    } else if (msg.type === 'event') {
      this.take(msg);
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
      if (msg.eventId === null) return;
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

  /** Become the phone that scores this event, or every event when `eventId` is null. */
  takeOver(eventId: string | null): void {
    this.send({ type: 'claim', eventId });
  }

  /** Settle a conflict by sending this phone's version over the other one. */
  keepMine(eventId: string): void {
    if (!this.online) return;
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
