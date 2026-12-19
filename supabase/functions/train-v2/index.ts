// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: decides a training session on the SERVER.
//
// The page used to work out the gain from the player's age and write the row itself, so a browser
// could ask for a full point for a 35-year-old who is worth a twentieth of one. Here the server
// works out the gain from the player it has on file, and writes the row as the manager, so the
// database's own rules (the eight-hour wait, one point at most) still apply.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { squadOf } from "../_shared/src/lib/football/squads.ts";
import { sessionGain } from "../_shared/src/lib/football/development.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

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
    const leagueId = String(body.league_id ?? "");
    const matchday = Number(body.matchday);
    if (!playerId || !season || !Number.isInteger(matchday)) return reply(400, { error: "Bad request." });

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league")
      .eq("user_id", user.id)
      .maybeSingle();
    const club = contract?.selected_club as string | undefined;
    if (!club) return reply(403, { error: "No club." });

    // the player has to be one of the manager's own, and the gain is his age's gain, not the page's
    const player = squadOf(club).find((p) => p.id === playerId);
    if (!player) return reply(403, { error: "He is not your player." });
    const gain = sessionGain(player.age);

    // written as the manager, so the database's own guard still sets the clock and caps the gain
    const { error } = await asUser.from("training_sessions").insert({
      user_id: user.id,
      league_id: leagueId || contract?.selected_league || "premier-league",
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
