# QA findings: squads and league structure

Recorded from the ten-season QA run. Nothing here is built. The user's decision
(relayed 12 December 2026) was to leave this whole area as it is: no youth
intake, no relegation, no change to how squads age or fill. This file exists so
the work and the evidence are not lost if that changes.

## 1. There is no relegation, and finishing last costs nothing

A league's membership is a constant in code: `clubsOfLeague()` reads a fixed list
per league (`LEAGUE_CLUBS` in `lib/football/leagueClubs.ts`), and that list feeds
the fixture generator, the table, the board's strength ranking, the continental
entry and the prize tiers. The same twenty clubs are the league in every season
because the code has no concept of a season's membership.

Observed: Al Masry finished 20th of 20 for five seasons running and started the
next season in the same league against the same twenty clubs every time.

What a manager feels when he ends 20th, plainly: nothing. No relegation, no
points deduction, no budget cut, no board action beyond the season's objective
verdict (which, with a top-3 objective, he would have failed long before), and
the same twenty opponents in August. The only consequences of a bad season are
the board's confidence, the prize money for the finishing position, and the
trophies he does not win.

### The design that was ready but not built

- A named second division of ten real clubs, sourced (the Egyptian Second
  Division A promoted Al Qanah 1st with 72 points, Petrol Asyut 2nd with 60 and
  Abu Qir Fertilizers 3rd with 58 in 2026/27; source misrconnect.com, 14 May
  2026), with real cities and colours and the file header saying the squads are
  ours.
- Membership stored per season instead of read from a constant.
- Three down, three up at the rollover, promoted clubs carrying generated
  squads (18 players, ages 19 to 30, ratings 44 to 58 scaled by where they
  finished below), and a promoted side strong enough to survive its first
  season sometimes, or the league is still static with different names.
- Cost: fixtures, standings, board ranks, continental entry and prize tiers all
  read the static list, so this is two to three working sessions, not one.

## 2. Squads decay and never recover

Observed over ten seasons: 27 players at the end of season one, 24 by season
three, 20 by season four, then stuck at 18 for six seasons, with ages climbing
from 25-35 to 32-43 and players over 40 still playing.

Why: contracts expire (a player whose last season has passed leaves unless the
squad would drop below 18 or a position below its minimum), and nothing ever
adds a player. The floor that keeps a squad playable is also the floor that
freezes it: once it reaches 18 the exits stop and the same men age in place.

### The design that was built, tested, and reverted

Built on branch `bench-sheet` as `f0de387`, reverted in `cfb3243`.

- `lib/football/youth.ts`: three players a season per club, the last six kept,
  only while the squad is under 26, ages 17-19, ratings 56-64 elite / 50-58 mid
  / 44-52 small with one in eight carrying six extra points, generated
  deterministically from the club and the season so nothing is stored and the
  same player is the same player everywhere. Every club gets them, not just the
  manager's.
- `RETIRE_AGE = 36` in `lib/football/transfers.ts`: a player that old retires,
  unless the club would be left short (a goalkeeper always keeps the floor).
- Departures processed oldest first, so when the floor stops the exits the men
  kept are the young ones. Without that ordering the floor protected the oldest
  players and released the youngest, which is the worst possible outcome.

Measured over eight seasons for one club, with the academy and retirement in
place:

| season | squad | mean age | oldest | academy |
| --- | --- | --- | --- | --- |
| 2026-2027 | 27 | 26.3 | 33 | 0 |
| 2027-2028 | 27 | 27.3 | 34 | 0 |
| 2028-2029 | 26 | 26.0 | 35 | 6 |
| 2029-2030 | 24 | 25.7 | 34 | 6 |
| 2030-2031 | 24 | 26.4 | 35 | 6 |
| 2031-2032 | 24 | 27.0 | 32 | 6 |
| 2032-2033 | 24 | 27.7 | 33 | 6 |
| 2033-2034 | 24 | 28.5 | 34 | 6 |

Compare with the run without it: 18 players, mean age over 32, oldest 43.

### The one gap that design did not close

Generated players have no row in `player_base_owner`, so the database's squad
count (`room_squad_count`, used by `_buyer_checks` with a 35 cap) cannot see
them, while the browser's count does. Closing it honestly means redefining
`_buyer_checks` so the base cap is 29 and the academy's six make the 35, and
testing that against a live purchase. It was not done, because the feature was
stopped first.
