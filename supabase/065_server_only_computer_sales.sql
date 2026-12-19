-- Run once in the Supabase SQL editor, after the page that asks the server to settle sales is live.
--
-- A computer club buying a listed player was the one place a manager could create money: the browser
-- named the club and the fee, and the only check was that the fee was not above the asking price the
-- same browser had set. A listed player at 500M could be sold to a computer club for 500M.
--
-- From here the sale is made by the server only: Edge Function "settle-sales" works out the club and
-- the fee from the league's own rules and calls listing_sell_to_computer_as with the service role.
-- Safe to run again. To undo it: grant execute on function public.listing_sell_to_computer(uuid, text, numeric, text, int) to authenticated;
revoke execute on function public.listing_sell_to_computer(uuid, text, numeric, text, int) from public, anon, authenticated;
