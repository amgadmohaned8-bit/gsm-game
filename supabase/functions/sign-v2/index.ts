// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: names the price of a signing on the SERVER.
//
// The page used to work the price out itself and send it with the deal, so a browser could name a
// cheap price for an expensive player. From here the price comes from the game's own rules - the
// seller's asking price for a club's player, the base value for the world market - and the money
// from the wallet the server holds. The page sends a player and the club he plays for, nothing else.
//
// The deal itself is written by the function the path already uses: room_sign in a shared league,
// solo_sign in a manager's own career, both called as the manager so their own checks run too.
// The old page code stays as the fallback: if this function is not deployed the page prices the
// signing itself and signs exactly as before.
//
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { activeSeason } from "../_shared/src/lib/football/season.ts";
import { loadTransferState, askingPrice, worldPrice, MARKET } from "../_shared/src/lib/football/transfers.ts";
import { clubMoney } from "../_shared/src/lib/football/fifa.ts";
import { spendable } from "../_shared/src/lib/football/bank.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

/** the first matchday not played yet; null once the season is over (same rule as the game) */
const currentMatchday = (rows: { matchday: number; status: string }[]) => {
  if (rows.length === 0) return 1;
  const open = rows.filter((m) => m.status === "scheduled").map((m) => m.matchday);
  return open.length ? Math.min(...open) : null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: u } = await asUser.auth.getUser();
    const user = u?.user;
    if (!user) return reply(401, { error: "Sign in first." });

    // the stamp is taken BEFORE anything is read, the same way wallet-v2 takes it: every deal made
    // after this moment is added on top of the balance written below
    const startedAt = new Date().toISOString();

    const body = await req.json().catch(() => ({}));
    const playerId = String(body.player_id ?? "");
    const fromClub = String(body.from_club ?? "");
    // what the manager agreed with the seller, if anything: the server's price is the floor, never the ceiling
    const offer = Number(body.offer ?? NaN);
    if (!playerId || !fromClub) return reply(400, { error: "Bad request." });

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league, room_id")
      .eq("user_id", user.id)
      .maybeSingle();
    const club = contract?.selected_club as string | undefined;
    if (!club) return reply(403, { error: "No club." });
    const leagueId = (contract?.selected_league as string | undefined) || "premier-league";
    const roomId = (contract?.room_id as string | null) ?? null;

    // the season is the one the manager is actually playing: a season from the body could move the
    // fee out of the season the finance and the prize maths read
    const season = await activeSeason(admin, user.id, leagueId);
    // every column the balance needs: a score-less row is read as a draw, which under-counts
    // the club's money and refuses signings it can afford (the wallet function reads them all)
    const { data: matches } = await admin
      .from("league_matches")
      .select("matchday, status, home_club, away_club, home_score, away_score, played_at")
      .eq("user_id", user.id)
      .eq("league_id", leagueId)
      .eq("season", season);
    const rows = (matches ?? []) as { matchday: number; status: string }[];
    const matchday = currentMatchday(rows);

    // read-only: the sales are settled by "settle-sales", not by a signing
    const state = await loadTransferState(admin, user.id, club, season, matchday, leagueId, true, false);
    const finance = await clubMoney(admin, {
      userId: user.id,
      clubId: club,
      roomId,
      season,
      matches: rows as never,
      transfersNet: state.net * 1_000_000,
    });
    const balance = Math.round(spendable(finance.balance / 1_000_000, state.bank) * 10) / 10;

    const squads = state.squads as Record<string, any[]>;
    const sellerSquad = squads[fromClub] ?? [];
    const player = sellerSquad.find((p) => p.id === playerId);
    if (!player) return reply(404, { error: "That player is not there any more." });

    // the price is the game's own: the world market pays the base value, a club asks its price
    const price = fromClub === MARKET ? worldPrice(user.id, season, player) : askingPrice(user.id, season, player, sellerSquad);
    const squadSize = (squads[club] ?? []).length;

    const { data: windowOpen } = await admin.rpc("window_open", { p_matchday: matchday ?? 0 });
    if (windowOpen === false) return reply(409, { error: "The transfer window is closed.", price, balance, season, matchday });
    if (squadSize >= 35) return reply(409, { error: "Your squad is full (35 players). Sell someone first.", price, balance, season, matchday });
    if (Number.isFinite(offer) && offer < price) {
      return reply(409, { error: `The price of this player is ${price}M.`, price, balance, season, matchday });
    }
    // a negotiated price above the asking price is the manager's own money, so it stands
    const charge = Number.isFinite(offer) && offer >= price ? Math.round(offer * 10) / 10 : price;
    if (charge > balance) return reply(409, { error: `${charge}M is more than the ${balance}M your club has.`, price: charge, balance, season, matchday });

    /* The database's own money check (check_buyer -> _affordable) reads the club_wallets row and takes
       the smaller of it and the figure passed here. That row is a snapshot only some screens refresh,
       and it leaves out every pound that moves without a deal - a played matchday, a season prize, a
       president's award - so a row older than the balance worked out above can refuse a fee the club
       can pay, with "your club cannot afford this fee" while the page shows the money. Write the same
       number this function is about to spend against, stamped before the reads, exactly as wallet-v2
       does; the min() then compares the balance with itself. */
    if (Number.isFinite(balance)) {
      const { error: walletError } = await admin
        .from("club_wallets")
        .upsert({ user_id: user.id, league_id: leagueId, balance, stamp: startedAt }, { onConflict: "user_id,league_id" });
      if (walletError) console.error("sign-v2 could not write the wallet:", walletError.message);
    }

    const { error: dealError } = roomId
      ? await asUser.rpc("room_sign", {
          p_room: roomId,
          p_player: playerId,
          p_from_club: fromClub,
          p_fee: charge,
          p_season: season,
          p_matchday: matchday ?? 0,
          p_balance: balance,
          p_squad: squadSize,
        })
      : await asUser.rpc("solo_sign", {
          p_player: playerId,
          p_from_club: fromClub,
          p_fee: charge,
          p_season: season,
          p_matchday: matchday ?? 0,
          p_balance: balance,
          p_squad: squadSize,
        });
    if (dealError) return reply(409, { error: dealError.message, price, balance, season, matchday });

    return reply(200, { price: charge, asking: price, balance, season, matchday, club, room: !!roomId });
  } catch (e) {
    console.error("sign-v2 failed:", e);
    return reply(500, { error: "The signing could not be made." });
  }
});
