# Rules notes

Source: **2026-2027 ATA Tournament Rules (FINAL)**. This file lists what the app implements, where, and the judgment calls made where the rulebook is silent or unclear.

## Implemented

| Rule | Where |
| --- | --- |
| Judges score 1-9; the center judge alone may give 0 for an incomplete form (champion divisions) or a Creative/Xtreme penalty; corner judges still score normally (for example 9-0-9) | `engine/forms.ts` `validateScore` |
| Score entry order is Judge A, Center, Judge B | `engine/types.ts` `JUDGES`, `ui/ScoreSheet.tsx` |
| The first three competitors perform before any scores are given | Reminder banner in `ui/FormsRing.tsx` (not enforced; scores may be entered in any order) |
| Weapons: dropped weapon or incorrect pickup is -1 from every judge's score, per occurrence; broken weapon is no deduction; lowest score is 1 | `engine/forms.ts` `effectiveScores` |
| Ring of 1: 9-9-9 (minus any deduction, or 9-0-9 for an incomplete form) | `engine/forms.ts` `singleCompetitorScores` |
| Ring of 2 or 3: judges point; 1st/2nd/3rd are recorded as 9/8/7 for all judges; all three pointing to different competitors uses the tie-break procedure without repeating forms | `engine/forms.ts` `pointingScores`, `engine/runoff.ts` |
| An incomplete form in a pointing ring is not chosen and is placed behind the complete forms | `store/derive.ts` `computeForms` |
| Rings of 4+: ties for 1st-3rd are run off, not decided in conference; multiple tied places are run off lowest place first | `engine/forms.ts` `findTieGroups` |
| Run-off: two matching votes win; three different votes use the 3-way procedure; a 4-way tie uses the 4-way procedure (the competitor with no votes sits out and returns for the next place); a judge stays consistent until their pick places or is eliminated, and keeps earlier head-to-head choices | `engine/runoff.ts` (tests reproduce both diagrams from the rulebook) |
| Class points: AAA 20/15/10, AA 15/10/8, A+ 12/8/4, A 8/5/2, B 5/3/1, C 3/2/1 | `engine/points.ts` |
| Class C reduced points for rings under 5 (4: 2/1/0, 3: 1/0/0), none under 3 | `engine/points.ts` |
| Recreational divisions earn no championship points | Ring setting "Champion division" |
| Point-calling: judges vote Point / No Point / No See; No See removes that judge; majority of those who saw it; highest value a majority called | `engine/sparring.ts` `resolvePointCall` (the four rulebook examples are tests) |
| Point sparring first to 5, combat weapons first to 10; sudden victory on a tie at time | `engine/sparring.ts` |
| Non-contact warning: first is verbal only, each after gives the opponent a point | `engine/sparring.ts` `noncontactWarning` |
| Contact warning: first gives the opponent a point; second is a disqualification | `engine/sparring.ts` `contactWarning` |
| Combat weapons: dropped weapon gives the opponent a penalty point | `engine/sparring.ts` `droppedWeapon` |
| Bye calculator (byes = next power of two minus competitors) | `engine/bracket.ts` `byesNeeded` (tested against the printed table, 2 to 16) |
| Bye priority: World (newest title first), District/Pan-Am, State, then random; equal standing drawn at random; first bye top, second bottom, third middle | `engine/bracket.ts` |
| Same-school competitors kept apart in round one where possible (earned byes take precedence) | `engine/bracket.ts` `buildBracket` |
| Brackets reach exactly four competitors in the semifinals; semifinal losers meet for 3rd | `engine/bracket.ts` |
| Awards for sparring: finalist winner 1st, finalist loser 2nd, 3rd-place match winner 3rd | `engine/bracket.ts` `bracketPlacements` |

## Spreadsheet import (`src/importer/`)

| Rule or choice | Source | Where |
| --- | --- | --- |
| A division of 12 or fewer is not split; 13 or more is split in half at random; 12 is the recommended maximum and a ring never goes over 16 | Rulebook, Competition Divisions and Ring Assignments | `importer/plan.ts` `DEFAULT_MAX_RING`, `HARD_MAX_RING`, `splitEvenly` |
| Competition age is the age on December 31 of the season (the season starts in August) | Rulebook, Competition Age | `readPeople`, `seasonYearOf` in `ui/ImportSheet.tsx` |
| Black belt age groups: 8 and under, 9-10, 11-12, 13-14, 15-17, then 18-29 and each decade; genders are never combined; black belts are never combined with color belts | Rulebook, Black Belt Divisions and Creative Divisions | `ageBand`, `planFromDivisions` |
| Black belt rank groups: juniors 1st / 2nd-3rd (8 and under: 1st-3rd together); adults 1st / 2nd-3rd / 4th-5th, plus 6th-8th as the sheet uses; 60 and over 1st-3rd together | Rulebook list, and the HU Lee Classic sheet for 6th-8th | `blackRankGroup` |
| Rings given in the sheet are followed as they are, even above 12 (flagged in the preview) | The sheet is the tournament's published assignment | `planFromCodes` |
| Recreational rings award no points | Rulebook, Recreational Divisions | `noPointsReason` |

Judgment calls in the importer (please confirm):

1. **TT and Spec-A / Spec-P / Spec-C rings award no points.** The rulebook says all Tiger divisions are recreational, but it is not confirmed that "TT" in the sheet means Tiger, or what the Spec letters stand for. Each ring's Points setting can be switched back on.
2. **Reading of the codes.** A "T" before the gender letter (TB, TG, TM, TW) is read as black belt and no "T" as color belt, because the rank part is degrees in the first case and belt colors in the second.
3. **Color belt groups** when the app builds divisions itself are White-Yellow, Camo-Purple and Blue-Rec. Black, copied from the HU Lee Classic sheet. The rulebook gives no fixed color belt groups, only "try to have no more than 3 different color belts in a ring".
4. **More than 24 in a division.** The rulebook only describes halving. The app uses the fewest equal rings of at most 12 (25 people make 3 rings).
5. **Creative and Xtreme limit of 10.** This is the tournament director's own rule, not the rulebook's (which keeps Creative/Xtreme in the same ring as the traditional events, with the same 12 and 16 limits). It is a setting on the import screen.
6. **Small divisions are not combined.** The rulebook has rules for combining small black belt rank groups; the app does not apply them yet.
7. **One-Steps entries are skipped** because One-Steps is not built.

## Randomize competitors (`src/store/randomize.ts`)

| Rule or choice | Source | Where |
| --- | --- | --- |
| The first three competitors perform before any scores are given | Rulebook (shown on the event screen) | `ui/FormsRing.tsx` |
| A competitor is in the first three of at most one traditional event (Forms, Weapons) and at most one creative/extreme event (Creative Forms, Creative Weapons, Xtreme Forms, Xtreme Weapons). One of each is allowed. | Tournament director's rule, not the rulebook's | `randomize.ts` `ORDER_GROUP`, `randomizeOrders` |

Judgment calls (please confirm):

1. **Sparring is not shuffled.** Combat Weapons and Point Sparring have no running order. The bracket is drawn at random when it is built, so the first-three rule does not apply to them.
2. **Events with scores are left alone**, and their first three still count against the rule for the other events in the group.
3. **Too few competitors.** With 3 people in both traditional events, or fewer than 12 in all four creative/extreme events, the rule cannot be met. The app uses the fewest repeats, spreads them across different people, and lists who is repeated.
4. **Scratched competitors** go to the end of the order.
5. **"The same competitor"** means the same name and school, so it works across events even if the entries were added in different ways.

## Things to confirm

1. **Class A points.** The rulebook marks "full points regardless of ring size" as `[CONFIRM]` for Class A. The app gives A (and B, A+, AA, AAA) full points in any ring size. Only Class C is reduced for small rings.
2. **Old tournament-points slide.** The earlier app's slide listed A and B as 20/15/10 and C as 8/5/2, and had no A+. The app follows the 2026-27 rulebook instead (table above). Say so if you want a different table.
3. **Who steps back in a 3-way split.** The rulebook says the judges ask one competitor to step back but not who. The app suggests the competitor Judge B pointed to (as in the rulebook's example) and lets you pick.
4. **Bye positions beyond the first three.** The rulebook shows ①, ② and ③ (top, bottom, middle). For larger brackets the app spreads further byes through the largest gaps. Use "Move competitors" to match a printed bracket sheet.
5. **Traditional Weapons minimum score.** The rulebook states a minimum of 1 for Creative Weapons; the app applies the same floor in all weapon events.
6. **Xtreme broken weapon not replaced in 30 seconds.** The Xtreme text says 0 from the center and a one-point deduction from the corner judges; the Creative text says 0 from the center and regular scores from the corners. In the app, set the center to 0 and use the deduction counter for the Xtreme case (the counter takes 1 from the corner judges and leaves the 0 alone).
7. **Combat weapons point values** (1 body, 2 head or weapon arm, +1 for jumping, 3 at most on one call) are applied through the +1/+2/+3 buttons.

## Not built yet

- Traditional One-Steps, and tie-breaks that depend on them (the rules allow one-steps in point sparring "if necessary").
- Team events and Special Abilities points (use the ring's "set the points by hand").
- The 30-second limit for Tiger and Recreational weapons, and the "top ten" forfeit rule for a bye competitor who declines to spar.
- Tournament of Champions and District seeding (a ring can use "assign all byes at random" for Districts).
- The 50% Class C matching rule across a season (that needs season totals, which a single-tournament tool does not hold).
