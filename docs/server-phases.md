# The server work, stage by stage, and how to undo each one

Every stage went out under a new name with the old path still live, so undoing a stage is
undeploying the new function or changing one line - never a data migration.

## 1. One door for results (master dfe9730)

The page no longer plays a league matchday, a cup tie, a European or CAF tie, a friendly or a
half-time change itself when the server cannot answer. It shows the server's words, or "press
play again", and the fixture stays unplayed.

- New: `play-matchday-v2` (a copy of `play-matchday` at the time, asked first).
- Old: `play-matchday` (v83), still live and untouched; asked only when v2 is not deployed.
- Undo: undeploy `play-matchday-v2`. The page asks `play-matchday` exactly as before.

## 2. The day settles with the match (master b231a89)

The manager's card log and the eleven that played are saved by the server inside the same request
that plays the matchday, not only by the phone.

- Where: inside `play-matchday-v2`.
- Undo: the same as stage 1 - undeploy `play-matchday-v2`.

## 3. The server names the club and the fee for a computer sale (master e2355fb, SQL 065)

The browser used to name both, and the only check was against the asking price the same browser
had set. The page now asks `settle-sales`, which works the sale out and makes it with the service
role.

- Undo: `grant execute on function public.listing_sell_to_computer(uuid, text, numeric, text, int) to authenticated;`

## 4. The buyer's money is the server's number (master c9cc84a, SQL 066)

`wallet-v2` works the spendable balance out from the rows the server holds and stores it with the
moment the work started; `check_buyer` and `offer_send` use it while it is under two minutes old,
and fall back to the page's figure when it is not.

- Undo: undeploy `wallet-v2`. Wallets go stale within two minutes and the page's own figure is
  used again, exactly as before. The revoked `report_balance` is harmless and can stay revoked.

## 5. The computer's day

Nothing was built: the scheduled job `gsm-settle-sales` already runs every ten minutes and settles
listings with the service role. Verified, not changed.

## 6. Training on the server (master e30d5dd)

`train-v2` takes the gain from the player's age and writes the session as the manager.

- Undo: undeploy `train-v2`. The training page starts the session itself again (404 fallback).

## 7. Contracts on the server (master 5b3b533)

`contract-v2` takes the player's ask, answers the offer, checks the length and writes the renewal
as the manager.

- Undo: undeploy `contract-v2`. The contracts page signs locally again (404 fallback).

## 8. A signing in your own career is checked on the server (master 9ce90fa, SQL 068)

`signFromClub` wrote the deal straight from the page when the manager had no room, so the only
thing that stopped a club spending money it did not have was the page's own sum. `solo_sign` now
checks the window, the squad, the bank and the fee against the wallet the server holds, then writes
the deal.

- Undo: `revoke execute on function public.solo_sign(text, text, numeric, text, int, numeric, int) from authenticated;`
  The page sees the function gone and signs the old way.

## 9. The server names the price (master 159423d)

The page worked the price out and sent it with the deal. `sign-v2` now works it out from the game's
rules - the seller's asking price for a club's player, the base value for the world market - and the
money from the server's wallet, then writes the deal through `room_sign` or `solo_sign`. A price the
manager agreed with the seller is the only number the page still sends, and the server refuses
anything under its own price.

- Undo: undeploy `sign-v2`. The page prices the signing itself again, exactly as before.

## 10. The season turn on the server (SQL 067)

`season-turn-v2` closes a finished season: it checks the season is really finished on its own rows,
claims the turn with a row that can only be written once, takes the room's fixture list or writes it,
writes the manager's 380 rows and saves the trophies. The fixtures page asks it first and keeps the
old code as the fallback.

- Undo: undeploy `season-turn-v2`. The page builds the new season itself again. `season_turns` is
  inert without the function.

## 10b. The turn banks the prize money and the awards (season-turn-v2 v3)

The prize money and the season awards used to be written only when the awards screen was opened,
so a manager who pressed "start the new season" first lost that season's money for good. The turn
now works out the finish, the prizes (league places, cup, CAF, Super Cup) and the awards itself, in
the same request, before it returns. The awards screen still reads them and still fills any season
that has none.

The same money also sat on the awards row in millions and was added to the club's balance a second
time; the balance now counts it once, from `season_prizes`.

The turn also moves the room's own season forward, so a member joining later is put into the season
the room is playing rather than the one it was created in.

- Undo: deploy `season-turn-v2` from the commit before this one. The old build writes no prizes and
  leaves the room's season where it was; the awards screen pays as it did before.

## 11. The federation's ban is checked by the database (SQL 069)

The president's act 07 stopped a club signing players, but only the page enforced it. The ban is now
read from `president_actions` inside the three places a registration is written: `room_sign` (a
signing from a computer club), `finish_deal` (a deal between two managers) and `solo_sign` (a
manager's own career).

- Undo: `create or replace function public.assert_can_register(p_club text, p_season text, p_matchday int, p_room uuid) returns void language sql as $f$ select null $f$;`
  The checks become no-ops and every path signs exactly as it did before.

## Not done: the season turn

Built and proved on 20 December: a solo career and a room with two managers both turned with the
function, and the two managers ended up with identical fixture lists. What is left is watching it
turn in a live room on a real night.
