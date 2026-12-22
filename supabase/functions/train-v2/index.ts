// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: decides a training session on the SERVER.
//
// The page used to work out the gain from the player's age and write the row itself, so a browser
// could ask for a full point for a 35-year-old who is worth a twentieth of one. Here the server
// works out the gain from the player it has on file, and writes the row as the manager, so the
// database's own rules (the eight-hour wait, one point at most) still apply.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { loadTransferState } from "../_shared/src/lib/football/transfers.ts";
import { sessionGain } from "../_shared/src/lib/football/development.ts";
import { levelOf, trainingBoost, xpOf } from "../_shared/src/lib/football/badges.ts";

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

    const body = await req.json().catch(() => ({}));
    const playerId = String(body.player_id ?? "");
    const season = String(body.season ?? "");
    if (!playerId || !season) return reply(400, { error: "Bad request." });

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league")
      .eq("user_id", user.id)
      .maybeSingle();
    const club = contract?.selected_club as string | undefined;
    if (!club) return reply(403, { error: "No club." });
    // the league and the matchday are the server's own: the caller cannot name either
    const leagueId = (contract?.selected_league as string | undefined) || "premier-league";
    const { data: fixtures } = await asUser
      .from("league_matches")
      .select("matchday, status")
      .eq("user_id", user.id)
      .eq("league_id", leagueId)
      .eq("season", season);
    const matchday = currentMatchday((fixtures ?? []) as { matchday: number; status: string }[]);
    if (matchday === null) return reply(409, { error: "The season is over: there is no matchday to train for." });

    // the player has to be one of the manager's own TODAY: the club's day-one squad is not enough,
    // because a manager's team is his squad after every signing and sale (a bought player is not in it)
    const state = await loadTransferState(asUser, user.id, club, season, matchday, leagueId, true, false);
    const player = (state.squads[club] ?? []).find((p) => p.id === playerId);
    if (!player) return reply(403, { error: "He is not your player." });

    /* The coach level the achievements screen promises him. "Training works X% better" is worth
       +2% a level, so the session the server writes has to carry it: the page used to add it and
       the server threw it away, and what he gained was never what the screen said. */
    const { data: badges } = await asUser.from("achievements_unlocked").select("id").eq("user_id", user.id);
    const level = levelOf(xpOf(((badges ?? []) as { id: string }[]).map((r) => r.id)));
    const boost = trainingBoost(level);

    /* No player-potential ceiling and no rating curve. Every player below 99 follows the same
       original age bands, scaled by 0.74; the coach boost remains applied here. */
    const gain = Math.round(sessionGain(player.age, player.rating) * boost * 100) / 100;

    // written as the manager, so the database's own guard still sets the clock and caps the gain
    const { error } = await asUser.from("training_sessions").insert({
      user_id: user.id,
      league_id: leagueId,
      season,
      matchday,
      player_id: playerId,
      gain,
    });
    if (error) return reply(400, { error: error.message });

    return reply(200, { player_id: playerId, gain });
  } catch (e) {
    console.error("train-v2 failed:", e);
    return reply(500, { error: "The session could not be started." });
  }
});
