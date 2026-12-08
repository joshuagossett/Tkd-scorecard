# TKD Scorecard

A phone-friendly score keeper for ATA Songahm Taekwondo tournaments. Parents enter the competitors in a ring, score them as the judges call the scores, and the app keeps the leaderboard, runs the tie-break procedure, and works out placements and class points. It follows the **2026-27 ATA Tournament Rules**.

It is a web app that installs on the home screen (a PWA), so one codebase works on iPhone and Android with no app store. After the first visit it works without Wi-Fi, which matters in a gym.

> Unofficial parent and fan tool. Official results are always the ones posted by tournament staff.

## Three versions

One set of code, three apps. Each installs separately and keeps its own saved tournaments.

| Version | For | Address |
| --- | --- | --- |
| **TKD Scorecard** | One phone. Nothing goes online. | https://joshuagossett.github.io/Tkd-scorecard/ |
| **TKD Parents** | Parents score a ring together | https://tkd-scorecard-sync.joshua-gossett.workers.dev/parents/ |
| **TKD Live** | One scorekeeper per ring, everyone else watches | https://tkd-scorecard-sync.joshua-gossett.workers.dev/live/ |

To move tournaments from one version to another, save a backup in one and restore it in the other.

## Local scorekeeping

In all three, everything is stored on the phone. Nothing is sent anywhere unless you share or join a live ring (below).

- **Tournaments** with a date, location and class (AAA, AA, A+, A, B, C). The class sets the 1st/2nd/3rd points.
- **Rings with all eight events**: Traditional Forms, Traditional Weapons, Combat Weapons Sparring, Traditional Point Sparring, Creative Forms, Creative Weapons, Xtreme Forms, Xtreme Weapons. Creating a ring adds every event to it. Open an event, check everyone competing in it from the list of saved competitors, tap Add, then go back to the ring and do the next event. People are entered in the order they are checked.
- **Forms-style events** (six of them)
  - Score entry in the order the center judge calls it: Judge A, Center, Judge B (1-9; the center judge alone may give a 0 for an incomplete form or a Creative/Xtreme penalty).
  - Weapon events: a counter for dropped weapons and incorrect pickups (each takes 1 point from every judge; the lowest score is 1).
  - Rings of 4 or more: leaderboard sorted by total, ties for 1st-3rd run off with the guided tie-break (the 2-way, 3-way and 4-way procedures from the rulebook, including the "judge stays consistent" rule).
  - Rings of 2 or 3: judges point instead of scoring. 1st, 2nd and 3rd are recorded as 9, 8 and 7 from every judge.
  - A ring of 1: 9-9-9.
- **Sparring events**
  - Bracket builder with the ATA bye calculator and bye priority (World, District/Pan-Am, State champions, then random), same-school separation in round one, and a way to swap competitors by hand.
  - Match scoring: +1/+2/+3 on scoreboard-style digits, a match clock (start, stop, reset to any minutes and seconds), warnings (non-contact and contact), dropped weapons in combat sparring, disqualification, sudden victory, undo.
  - First to 5 (point sparring) or 10 (combat weapons). Finalists take 1st and 2nd, and the semifinal losers meet for 3rd.
- **Import from a spreadsheet.** On a tournament, choose the registration sheet (.xlsx or .csv). It is read on the phone and not uploaded. If the sheet has a ring code for each person (as the HU Lee Classic sheet does), the app follows it: one ring per code, Creative/Xtreme as their own rings, each person entered only in the events they ticked, and a preview where you search by name and check just the rings you want. If the sheet has no ring codes, the app builds the divisions from gender, age and rank (12 or fewer in a ring, a random equal split above that, and Creative/Xtreme pooled into one ring per division until it passes 10). Importing the same file again skips rings already added.
- **Randomize competitors** at the top of a ring. It mixes up the running order of the six forms-style events and keeps each competitor in the first three of at most one traditional event (Forms or Weapons) and at most one creative/extreme event. Events that already have scores are left alone. If a ring is too small to keep everyone apart, it says who is repeated.
- **A ring code on every ring** (for example `K7Q2`), made automatically and used to share the ring live.
- **Class points** for each placement, with a hand-entered override for a ring that needs different points.
- **Saved competitors** that carry from tournament to tournament. Star yours (★) and their results collect at the top of each tournament.
- **Backup and restore** as a file, because the data lives only on the phone.

## Live rings

Share a ring and others join it with the ring code, using the same version:

- **TKD Parents.** Anyone with the code can score. One phone scores an event at a time. Another phone has to ask to take it over.
- **TKD Live.** One device per ring scores. Everyone else watches the leaderboard, bracket and results live and cannot change them. The match or competitor on the mat is highlighted; tapping it follows the points, judges' scores and clock. A 6-digit PIN lets a backup device ask to take over.

A code from one version entered in the other points the person to the right one.

**Taking over.** The phone that is scoring gets a "Hand over scoring?" question and chooses. Keeping control is final while that phone is connected. If there is no answer in 10 seconds, or the phone is not connected, the person asking may take over anyway.

What goes online: tournament details, the ring, its scores, and each competitor's first name, last initial and school. Anyone with the code can see it. The online copy is deleted 3 days after the last change, or when the person who shared it stops sharing.

With no signal, scoring carries on and catches up later. If two phones changed the same event, the app asks which version to keep.

While a ring is shared its settings cannot be changed, and edits to the tournament itself do not reach phones that already joined. TKD Parents does not share the clock. In TKD Live the watched clock follows the scorekeeper's phone and is not an official clock; if that phone loses signal, the clock others see can be wrong.

## Using it on a phone

1. Open the app address in Safari (iPhone) or Chrome (Android).
2. iPhone: Share, then **Add to Home Screen**. Android: menu, then **Install app**.
3. Open it from the home screen. After the first visit it also works offline.

## Roadmap

| Stage | What | Status |
| --- | --- | --- |
| 1 | Local scorekeeping on one phone | **Built** |
| 2 | A code per ring: parents score together, or a ring scorekeeper scores and everyone else watches live | **Published** as TKD Parents and TKD Live |
| 3 | ATA runs its events on the app (needs ATA to be on board) | The scorekeeper-only mode is a start; see `docs/ROADMAP.md` |
| 4 | Video: local clips tied to competitors, then iPads at the rings for livestreaming | Not started |

## Rules the app applies

See `docs/RULES_NOTES.md` for each rule, where it lives in the code, and the places where the rulebook is unclear and a judgment call was made. Please read the "Things to confirm" list there.

## For developers

```bash
npm install
npm run dev        # local dev server
npm test           # tests of the scoring engine, results, ring setup and live-ring sync
npm run build      # production build in dist/
```

- `src/engine/` is plain TypeScript with no browser code: forms scoring, the run-off state machine, class points, sparring matches, brackets and byes. It is tested against the examples in the rulebook (the four point-calling examples, the 3-way and 4-way tie-break diagrams, the bye calculator table).
- `src/store/` is the data model, local storage, and the functions that turn raw entries into standings.
- `src/sync/` is live rings: the online format, the room rules, and the code that keeps a phone in step.
- `src/ui/` is the React screens.
- `server/` is the live-ring service.
- Every change to the data goes through `mutate()` in `src/store/store.ts`, and every record has a stable id. Live rings hang off that.

### Publishing

A push to `main` publishes everything: `.github/workflows/deploy.yml` tests and publishes TKD Scorecard to GitHub Pages, and Cloudflare publishes the service with TKD Parents and TKD Live (`server/README.md`). `.github/workflows/check-live.yml` then checks that the published service works.

For GitHub Pages: In the repository settings, set **Pages → Source** to **GitHub Actions**. Note: GitHub Pages from a private repository needs a paid GitHub plan; on a free plan the repository has to be public (the app contains no secrets) or the build can be hosted elsewhere (Cloudflare Pages, Netlify, Vercel).
