# Egyptian Super Cup on the solo route

The shared room already plays it (`supabase/functions/play-caf/index.ts`, `supabase/058_egypt_super_cup.sql`).
This note is the plan for the same competition in a manager's own career, where there is no room and the
matches are written by the browser, not the edge function.

## Shape (decided)

- Top four of the manager's own Egyptian league table at the halfway point.
- Order: points, goal difference, goals scored, club name. Same order the league screen shows, and the
  same order `public.caf_final_table` uses for the room.
- Semi-finals 1v4 and 2v3, then the final. Semis on the day after the halfway matchday, final the day after that.
- No tile in the CUPS tab (option b, same as the room). It appears on `/game/continental` when it is time.
- Winner's trophy: `kind: continental_cup`, `league_id: egypt-super-cup`, written by the client on the solo
  route because the client owns those rows for a solo career.

## Where it goes

1. `lib/football/continental.ts` and its mirror `supabase/functions/_shared/src/lib/football/continental.ts`
   (mirror in the same commit, always):
   - `export const EGYPT_SUPER_ID = "egypt-super-cup"`.
   - `EGYPT_SUPER_ROUNDS = [{ no: 0, label: "Semi-finals" }, { no: 1, label: "Final" }]`, and teach
     `roundLabel(no, compId)` to use them.
   - `settleCont`: when `comp_id === EGYPT_SUPER_ID`, the four clubs arrive in `setup.egypt` (best first).
     With no rows, insert round 0 as `[[egypt[0], egypt[3]], [egypt[1], egypt[2]]]`. Once both round-0 ties
     are completed and round 1 has no rows, insert the final from the two winners.
   - `recordContWin`: for this comp the final is `round_no === 1`, not `round_no === 8` and not "the one
     completed match" that the CAF Super Cup uses.
   - `contStatus`: knockout shape like the cups (`next`, `last`, `final`, `champion`, `eliminated`), no groups.
2. `app/game/continental/page.tsx`: build the setup when the career is in the Egyptian league and has 19
   completed league matches. The four come from `calculateStandings` over `league_matches` cut at matchday 19,
   not from the finished-season path `qualifyFromLeague` uses. Save it with `saveContSetup` under the same
   season (the competition happens inside that season, unlike the African cups which open the next one).
3. Gating: `CONT_UNLOCK` already carries 19. The page's `ready` flag currently requires the league season to
   be over (`leagueSeasonOver`); this competition must be ready at 19, not at the end.

## Open checks before shipping

- `continental_seasons` and `continental_matches` take `comp_id` as text, so a new id should need no schema
  change. Confirm before relying on it.
- `playRoundOnServer` in `lib/football/playRound.ts` decides who simulates a match; a solo career must keep
  simulating in the browser.
- After the change, play a career to 19 league matches on the served page and confirm the bracket, the final,
  and the trophy row.
