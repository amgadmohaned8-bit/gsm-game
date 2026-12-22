# The room's African competition, on the calendar

What this change does, what it does not do, and what has to be run for it to go live.

## What changed

**The rounds have dates.** A room's `caf_ties` used to be written with `kickoff_at: null` and
nothing ever filled it in, so the competition had no place in the season at all. Now every round is
placed on the room's own league calendar, derived from `room_fixtures` exactly the way the national
cup is derived from matchday 1:

- the first round sits on the first league day after matchday 7;
- the last round lands ten league days before the season ends;
- two rounds are never on back-to-back days (at least two league days apart);
- every round kicks off at the hour the room's league keeps, because the date is taken from a real
  league day rather than invented;
- the Egyptian Super Cup and the CAF Super Cup are played after the last matchday instead, every
  other night, because what they are drawn from does not exist until the league is over.

The rule lives in one pure file, `lib/football/cafSchedule.ts`, so the screen, the server and the
tests read the same numbers. `tests/caf-schedule.test.mjs` runs it with nothing but node.

**Three gates, and nothing else.** A round can be played when the caller's club is in one of its
scheduled ties, the earlier round is finished, and the round's kickoff has passed. A tie with no
date is playable, which is what keeps the rooms seeded before this change working: the server
backfills their dates on the next visit instead of a migration re-implementing the placement in SQL.

**The competition has its own eleven and style.** Saved under `gsm-lineup:<user>:<club>:caf` and
`gsm-tactic:<user>:<club>:caf`, beside the league copies and carried to the manager's other devices
by the existing sync. The squad, the player strength and the transfers are the league's, so a
signing appears here at once. The server lays the continental copy over the league keys in its
per-request store before it plays a tie (`lib/football/cafPrefs.ts`), so the engine is untouched
and the league copy stands in when the manager has not set one.

**A tab in My Team**, named for the competition he is in, in the cup's own clothes and short: a
header carrying the competition's own cup (whole, uncropped) beside its name, with the competition's
emblem standing behind it and its own colours in the wash - the same files the continental screen
shows, `/trophies/<comp>.png` and `/league-logos/<comp>.png`, taken from `leagueOf(compId)` - then
where he is in it, the next tie on the cup's scoreboard with its date, one Play button under it, two
buttons that open Lineups and Tactics, and the bracket. The tab is the competition of the career he
has selected on My Team: switching a team there remounts it for that club. Nothing else is
on the page, so a first look answers "who am I playing, when, and can I play". A manager who did not
qualify sees the bracket and no Play button, and the server refuses his call as well.

The two buttons open the game's own screens over the tab, not copies:
`components/TacticsBoard.tsx` is the body of `/game/tactics` and `components/SquadBoard.tsx` the
body of `/game/squad`, both now used by their page and by this tab. Each takes a `scope`, which is
what makes the cup's saved eleven and style a second copy rather than the league's:
`lib/football/tactics.ts` reads and writes `gsm-tactic:<user>:<club><scope>`, and the squad board
writes `gsm-lineup:<user>:<club><scope>`. The Play button still opens the pre-match team sheet, as
the cup's does.

**Two defects this exposed are fixed:**

- `qualifyFromLeague` gave a room manager a *personal* copy of the same continental competition on
  top of the room's, so he could play two draws for one trophy. It now has the same room guard
  `egyptSuperSetup` already had.
- `play-caf` read injuries and bans at `leagueRounds(leagueId)` (always the last matchday). It now
  reads them at the league day the tie is actually played on, worked out from the tie's kickoff.

## What has to run, in this order

1. `node scripts/build-edge.mjs` — regenerates `supabase/functions/_shared/src` from `lib/`. It
   **is** part of this change: `cafSchedule.ts`, `cafPrefs.ts` and the new helpers in `cafShared.ts`
   are new files in that tree. Commit the result with the change.
2. Deploy **`play-caf`** only, with `node scripts/deploy-edge.mjs play-caf` (docs/edge-deploy.md
   has the sequence and the `verify_jwt` note). No other function imports the new files, and no
   other function's behaviour changed: `currentLineup` grew an optional `scope` that defaults to
   the league copy, so every existing call is the same call.
3. Ship the web app as usual. The tab is a new client component; nothing in it is needed by the
   server.

## No SQL

There is no migration with this change, on purpose:

- `caf_ties.kickoff_at` already exists in the live schema (supabase/schema-baseline.sql:152); it
  was simply never written.
- The continental eleven and style live in `manager_prefs`, which already holds the league copies
  under the same shape of key. No new table, column, index or policy.
- The dates for rooms seeded before this change are backfilled lazily by `play-caf` on the next
  open, using the same function the seeding uses. A SQL backfill would have had to re-implement the
  placement (league days, cup days, the ten-day tail, the two-day gap) in plpgsql, which is a second
  copy of the rule waiting to drift from the first.

If a future change does need SQL, it starts at `supabase/079_*.sql`: 078 is the highest number in
the repo today.

## What is deliberately left alone

- The old Cups panel in `/game/leagues` (components/RoomCups.tsx) still works and still plays the
  same competitions. The tab is the new place to play from; the panel is retired in a later,
  smaller change once the tab has been used.
- The career path (`/game/continental`, `play-round`) is unchanged. It already required the league
  season to be over; a manager in a room no longer gets that personal entry at all.

## Known edges

- If the four qualified managers all stop playing, a room's competition stalls: only a manager whose
  club is in the round can advance it. That is what the specification asked for, and the panel says
  so by showing no Play button to anyone else.
- A room whose fixtures carry no kickoffs at all (very old rooms) keeps its rounds undated and
  therefore always playable, exactly as before.
