# Live rings (Stage 2) design and plan

Joshua approved building this on 2026-12-07.

## What it does

- **2A, parents score together** (`parents` mode): anyone who joins with the ring code can score. One phone
  scores an event at a time; another phone can take the event over.
- **2B, scorekeeper only** (`official` mode): the ring's scorekeeper enters scores on one device. Everyone else
  who joins with the code sees the live leaderboard and cannot change it. A 6-digit PIN lets a backup device
  take over.

## Decisions

- Cloudflare Worker with one SQLite-backed Durable Object per ring code (`server/`).
- Each event of a ring is one document with a revision number. The phone holding the event sends the whole
  event. A phone with unsent scores never has them silently overwritten: the person picks "keep mine" or "use theirs".
- Competitor names go online as first name and last initial. The phone that shared the ring keeps full names.
- A room is deleted 72 hours after its last change.
- Wrong codes and PINs are rate limited.
- Three builds from one codebase (`src/edition.ts`): the original scorecard (GitHub Pages, never online), Parents and Live
  (served by the Worker at `/parents/` and `/live/`). Joshua asked for the three to be kept separate. They are on the Worker's
  address, not in folders under the original, so the original's offline copy and testers' installs are not touched.
- No "ATA" in the new names: ATA has not approved the app.
- An event belongs to one phone only once scoring starts (a score, run-off or bracket). Setting it up or reordering does not lock it.

## Tasks

1. `src/sync/wire.ts`: online format, short names, merge back into the local ring, validation.
2. `src/sync/room.ts` (pure room rules) and `server/` (Worker and Durable Object).
3. `src/sync/client.ts` and `manager.ts`: connect, send, receive, offline catch-up, conflicts.
4. Screens: share, join, live board, status bar.
5. Tests, build, browser walk-through with several phones against a local Worker.

## Not in this version

Before an ATA rollout: security review, load test at tournament size, import of ATA registrations, and ATA's approval.
Match clocks are not shared.
