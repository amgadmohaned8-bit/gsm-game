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

## Not done: the season turn

Left out on purpose. The fixtures of a new season are already shared through `room_fixtures`
(whoever stores first wins), so two managers cannot start with different ones; what is left is the
trigger, and a wrong turn would break a live room for thirty-eight matchdays. It needs a full test
season to prove, which one night does not have.
