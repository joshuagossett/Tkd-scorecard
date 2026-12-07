# Roadmap

## Where the data model stands

- Every record (competitor, entrant, ring, tournament) has a stable id.
- All changes go through `mutate()` / `mutateRing()` in `src/store/store.ts`.
- All standings and results are **derived** from raw entries in `src/store/derive.ts`. Nothing computed is stored, so two phones that hold the same entries always show the same leaderboard.

## Stage 2: live rings (published as TKD Parents and TKD Live)

Design and decisions: `docs/superpowers/plans/2026-12-07-live-rings.md`. Publishing the service: `server/README.md`.

Still to do:

- Try it on real iPhones and Android phones in one ring. So far it has been tested with simulated phones only.
- Decide whether schools should be shown online.
- Let ring settings and tournament edits reach phones that already joined.

## Stage 3: ATA runs its events on the app

Depends on ATA agreeing. The scorekeeper-only mode (one device per ring, parents watch) is the starting point. Still needed: a security review, load testing at tournament size, a way to import ATA's competitor registrations, and a way for tournament staff to set up and manage all the rings.

## Stage 4: video

Local video first (clips stored on the phone and tied to a competitor and ring). Livestreaming from iPads at rings should use an existing streaming service rather than a custom one. Privacy and consent for video of minors is the main design concern and needs a decision from the tournament organizers before building.
