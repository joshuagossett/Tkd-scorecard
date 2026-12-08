# Watching the match on the mat, and asking before taking over

## What was asked

- TKD Live: highlight what is going on now, and let a parent tap it to watch the scoring and the timer. All events.
- Both online versions: taking over scoring asks the person scoring, who taps OK to give it up. Wait for an answer: 10 seconds.

## Decisions

- "Now on the mat" is one thing per ring, set only by the ring's scorekeeper (TKD Live).
  - Sparring: opening an undecided match puts it up. Closing one that was never touched takes it down.
  - Forms and weapons: the scorekeeper taps a name under "Who is up now?", opens that person's score sheet, or runs the performance timer.
- The clock is sent only when it starts, stops, resets or runs out, as time left. The service adjusts for people who join mid-run and each phone counts down by itself. No steady heartbeat, so the service can sleep between taps.
- Take-over rules live in `src/sync/room.ts`:
  - The holder is asked on whatever screen they are on.
  - "Keep scoring" is final while their phone is connected. The same phone asking again can only get a yes.
  - No answer in 10 seconds (`ASK_MS`): "Take over anyway".
  - A phone silent for 45 seconds counts as not connected (pings every 20), so "Take over anyway" shows at once.
- "Keep mine" after an offline clash also asks whoever holds the event now.

## Not done

- iPhones do not vibrate for the question; it appears on screen only.
- Tested with simulated phones, not real ones.
