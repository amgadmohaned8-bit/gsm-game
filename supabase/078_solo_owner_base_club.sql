-- 078: where a player is, in a career with no shared league (the table that actually has rows).
--
-- 071 added the sale ownership check and read player_base_owner for the player's starting club.
-- On this project that table is empty (0 rows) while player_base_club, the older table of the
-- same fact, has 4,403: so every solo sale of a player who has not been moved by a recorded deal
-- would have been refused with NOT_YOUR_PLAYER, and the transfer screen would have stopped
-- selling. Caught on the read-only check after 071 was applied.
--
-- solo_owner now looks at the manager's last deal for the player, then player_base_owner, then
-- player_base_club. Everything else about 071 is unchanged.
--
-- Safe to run again. Rollback: the body in supabase/071_transfers_price_guard.sql.

create or replace function public.solo_owner(p_user uuid, p_player text, p_league text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select t.to_club from public.transfers t
      where t.user_id = p_user
        and t.player_id = p_player
        and (p_league is null or t.league_id is null
             or split_part(t.league_id, '~', 1) = split_part(p_league, '~', 1))
      order by t.created_at desc, t.id desc
      limit 1),
    (select b.club_id from public.player_base_owner b where b.player_id = p_player),
    (select b.club_id from public.player_base_club b where b.player_id = p_player)
  )
$$;
revoke all on function public.solo_owner(uuid, text, text) from public, anon, authenticated;
