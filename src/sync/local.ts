/** Turning rings on this phone into shared rings, and shared rings from the service into local ones. */
import type { Db, Ring, Share, SharedEvent, Tournament } from '../store/model';
import { newRing, ringsInGroup, uid } from '../store/store';
import { started, type CreateInput, type ShareMode, type Snapshot } from './room';
import { applyWire, assignAliases, shortName, stableString, toWire, type Aliases } from './wire';

export interface Prepared {
  tid: string;
  gid: string;
  aliases: Aliases;
  input: CreateInput;
}

/** Everything the service needs to start a live ring, with names already shortened. */
export function prepareShare(db: Db, tid: string, gid: string, mode: ShareMode): Prepared | null {
  const t = db.tournaments.find((x) => x.id === tid);
  const rings = t ? ringsInGroup(t, gid) : [];
  if (!t || rings.length === 0) return null;
  const aliases = assignAliases(rings, {});
  return {
    tid,
    gid,
    aliases,
    input: {
      code: rings[0].code ?? '',
      mode,
      tournament: { name: t.name, date: t.date, location: t.location, cls: t.cls },
      events: rings.map((r) => toWire(r, aliases)),
    },
  };
}

const addShare = (d: Db, share: Share) => {
  d.shares = [...(d.shares ?? []).filter((s) => s.code !== share.code && !(s.tid === share.tid && s.gid === share.gid)), share];
};

export function recordShare(d: Db, prepared: Prepared, made: { code: string; token: string; pin: string | null }): void {
  const { tid, gid, input } = prepared;
  const t = d.tournaments.find((x) => x.id === tid);
  if (!t) return;
  for (const r of ringsInGroup(t, gid)) r.code = made.code;
  const events: Record<string, SharedEvent> = {};
  for (const data of input.events) {
    events[data.id] = { rev: 1, synced: stableString(data), claim: input.mode === 'official' || started(data) ? 'me' : null };
  }
  addShare(d, {
    tid,
    gid,
    code: made.code,
    token: made.token,
    role: 'host',
    mode: input.mode,
    ...(made.pin ? { pin: made.pin } : {}),
    aliases: prepared.aliases,
    events,
  });
}

const norm = (s: string) => s.trim().toLowerCase();

/** Add a ring that someone else shared. Returns where to find it. */
export function recordJoin(d: Db, joined: { code: string; token: string; snapshot: Snapshot }): { tid: string; gid: string } | null {
  const { code, token, snapshot } = joined;
  const info = snapshot.tournament;
  const ids = new Set(snapshot.events.map((v) => v.data.id));

  // Joined before and left again: reuse that copy rather than making a second one.
  let tournament: Tournament | undefined = d.tournaments.find((t) => t.rings.some((r) => ids.has(r.id)));
  let gid = tournament?.rings.find((r) => ids.has(r.id))?.groupId;
  tournament ??= d.tournaments.find((t) => t.name === info.name && t.date === info.date && t.cls === info.cls);
  if (!tournament) {
    tournament = { id: uid(), name: info.name, date: info.date, location: info.location, cls: info.cls, rings: [], createdAt: Date.now() };
    d.tournaments.push(tournament);
  }
  gid ??= uid();

  const aliases: Aliases = {};
  const events: Record<string, SharedEvent> = {};
  for (const view of snapshot.events) {
    const { data } = view;
    let i = tournament.rings.findIndex((r) => r.id === data.id);
    if (i < 0) {
      const blank: Ring = { ...newRing(data.event, data.label, gid), id: data.id, code };
      i = tournament.rings.push(blank) - 1;
    }
    const ring = applyWire(tournament.rings[i], data, aliases);
    ring.code = code;
    // Link to people already saved here, so a starred child shows up under "My competitors".
    for (const e of ring.entrants) {
      if (e.competitorId) continue;
      const saved = d.competitors.find((c) => shortName(c.name) === shortName(e.name) && norm(c.school) === norm(e.school));
      if (saved) e.competitorId = saved.id;
    }
    tournament.rings[i] = ring;
    events[data.id] = { rev: view.rev, synced: stableString(data), claim: view.claim };
  }
  addShare(d, {
    tid: tournament.id,
    gid,
    code,
    token,
    role: snapshot.role,
    mode: snapshot.mode,
    ...(snapshot.pin ? { pin: snapshot.pin } : {}),
    aliases,
    events,
  });
  return { tid: tournament.id, gid };
}
