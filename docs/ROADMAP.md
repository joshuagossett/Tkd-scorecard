# Roadmap and Stage 2 design

## Where the data model stands

- Every record (competitor, entrant, ring, tournament) has a stable id.
- Every ring has `updatedAt`, and the database has a random `deviceId`.
- All changes go through `mutate()` / `mutateRing()` in `src/store/store.ts`.
- All standings and results are **derived** from raw entries in `src/store/derive.ts`. Nothing computed is stored, so two phones that hold the same entries always show the same leaderboard.

## Stage 2: a code per ring

Every ring already has a short code (`Ring.code`, four characters from an alphabet without 0, O, 1, I and L). New rings and imported rings get one when they are made; older rings get one the first time their menu is opened. All the events of a ring share its code, and codes are unique on the phone. Stage 2 will register the code with the online service when a ring is shared.

Goal: several parents in one ring enter scores together and all see the same live leaderboard.

Suggested approach (small, cheap, and no accounts for parents):

1. A tiny online service holds "rooms". A room is created from a ring and gets a short code (for example `K7Q2`). The creator becomes the room's host.
2. Other phones join with the code and receive the ring's entrants and scores.
3. Each score is written as a small record keyed by ring, competitor and judge, with a timestamp and `deviceId`. The latest write wins; the host can lock a ring when it is final.
4. Phones keep working offline and send queued changes when they reconnect (the app already stores everything locally).
5. Fit for the job: a Cloudflare Worker with a Durable Object per room, or a hosted realtime database. Either needs only a few hundred lines.

Open questions before building:

- Should anyone with the code be able to enter scores, or only the host, with others viewing? (Collaborative entry means two parents may enter conflicting scores for the same judge; the usual fix is "host approves" or "most common value wins".)
- How long should a room live after the tournament?
- Whether to show parents' entries as unofficial until the host confirms.

## Stage 3: replace ATA's scorekeeping

Depends on ATA agreeing. Needs: judge devices (tablets) with the entry flow, an offline fallback, a security review, load testing, and a way to import ATA's competitor registrations. The scoring engine is built to be reusable on a server for this.

## Stage 4: video

Local video first (clips stored on the phone and tied to a competitor and ring). Livestreaming from iPads at rings should use an existing streaming service rather than a custom one. Privacy and consent for video of minors is the main design concern and needs a decision from the tournament organizers before building.
