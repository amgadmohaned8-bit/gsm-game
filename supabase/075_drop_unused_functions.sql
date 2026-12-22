-- 075: two functions nobody calls, and what they let a caller do.
--
-- buy_player_now(p_listing_id, p_buyer_id, p_buyer_club, p_season, p_matchday) writes a buy
-- row on whichever buyer it is handed: no auth.uid() check, no money check, and the seller is
-- the literal string 'UNKNOWN_SELLER_CLUB'. Any signed-in user could change another manager's
-- money and squad history with it. No client code calls it (every rpc( call site was checked),
-- so it goes.
--
-- The old 5-argument buy_manager_listing (the one with p_from_club) is still there beside the
-- 6-argument one the app calls. It skips check_buyer, room_owner and finish_deal, so a listing
-- could be bought with no money check at all. The app calls the 6-argument overload.
--
-- Safe to run again. Rollback: the bodies are in supabase/schema-baseline.sql if one is ever
-- needed again, and neither should be re-granted to a client.

drop function if exists public.buy_player_now(uuid, uuid, text, text, integer);
drop function if exists public.buy_manager_listing(uuid, text, text, text, integer);
