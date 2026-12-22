# The SQL fixes, and the order they have to be run in

Eight new files in `supabase/`, plus the generated table they depend on. They were
applied to the live project on 2026-12-22 in the order below, one at a time, with a
check after each (the record is in the pull request). Each one is safe to run twice.

| Order | File | What it changes | What breaks if it is skipped |
| --- | --- | --- | --- |
| 1 | `070_player_values.sql` | New table `player_values`: the game's own value for all 5,869 players (generated). | 071 and 072 cannot check a fee without it, and refuse every deal if the table is missing. |
| 2 | `071_transfers_price_guard.sql` | A `before insert` guard on `transfers`: a buy cannot be under the game's minimum price for the player, a sell cannot be over what any club pays for him, and a sale in a career with no shared league has to be a player that club really has. | A browser can still write a sale at any fee, which credits the club money. |
| 3 | `072_sign_price_on_server.sql` | `solo_sign` and `room_sign` refuse a fee under the game's price and always use the server's wallet; `check_buyer` always prefers the server's wallet. | A direct RPC call can still sign a player for nothing. |
| 4 | `073_window_open_agrees.sql` | `_window_open` gives the same answer as `window_open` (open all season). | "Make offer" in a shared league is refused as `WINDOW_CLOSED` from matchday 11 while the screen says the window is open. |
| 5 | `074_manager_directory_security.sql` | `manager_directory` is read with the caller's rights (`security_invoker`). | Every manager in the game can read every manager's row through the view. |
| 6 | `075_drop_unused_functions.sql` | Drops `buy_player_now` and the old 5-argument `buy_manager_listing`. | A signed-in user can write a transfer on another manager's account with `buy_player_now`. |
| 7 | `076_president_join_own_league.sql` | A president can join a room only in his own league. | A president can fine or pay clubs in any league whose code he knows. |
| 8 | `077_stadium_tifo_matchday.sql` | `stadium_tifos.matchday`, written when a tifo is put up, so a tifo prepared for a later round is never part of an earlier one. | The round's picture and the feed can show a tifo before the match it was prepared for. |
| 9 | `078_solo_owner_base_club.sql` | `solo_owner` also reads `player_base_club`, the table that actually has the rows (071 read `player_base_owner`, which is empty on this project). | Every solo sale of a player who had not been moved by a recorded deal would be refused `NOT_YOUR_PLAYER`, so the transfer screen would stop selling. Found by the check after 071. |

`070_player_values.sql` is generated: after a rating, an age or a squad changes, run

```sh
node scripts/gen-player-values.mjs > supabase/070_player_values.sql
```

and apply it again (it is an `insert ... on conflict do update`, so it only rewrites the numbers).

## What only takes effect once the SQL is applied

These fixes live in the database, so the code in the same pull request is already in place but the
hole stays open until the matching file runs:

- the fee checks on a transfer (070, 071, 072, 078)
- the window agreeing with the screen (073)
- the manager directory (074)
- `buy_player_now` and the old `buy_manager_listing` (075)
- the president's rooms (076)
- a tifo belonging to its round (077): the code reads `stadium_tifos.matchday`, and until the column
  exists the query in `lib/stadiumRound.ts` fails, so **077 has to be applied before the deploy that
  carries this change**. Rows written before it carry `matchday = null` and stay in the game.

Everything else in the pull request (the engine, the Edge Functions, the routes) takes effect when
the Edge Functions are deployed and the web app is built - and the functions are only live after
`node scripts/deploy-edge.mjs` runs (docs/edge-deploy.md).
