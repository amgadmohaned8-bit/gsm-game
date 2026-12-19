// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: signs a contract renewal on the SERVER.
//
// The page used to write the wage and the end year itself, so a browser could renew anyone for
// almost nothing, or for seventy years. Here the player's ask, the answer to the offer and the
// length he will accept are the server's, and the row is written as the manager, so the database's
// own fee rule still applies.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { loadTransferState } from "../_shared/src/lib/football/transfers.ts";
import { askFor, replyTo } from "../_shared/src/lib/football/contracts.ts";
import { startYear } from "../_shared/src/lib/football/development.ts";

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

    const { data: u } = await asUser.auth.getUser();
    const user = u?.user;
    if (!user) return reply(401, { error: "Sign in first." });

    const body = await req.json().catch(() => ({}));
    const playerId = String(body.player_id ?? "");
    const season = String(body.season ?? "");
    const years = Number(body.years);
    const offer = Number(body.offer);
    if (!playerId || !season || !Number.isInteger(years) || !Number.isFinite(offer)) return reply(400, { error: "Bad request." });

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league")
      .eq("user_id", user.id)
      .maybeSingle();
    const club = contract?.selected_club as string | undefined;
    if (!club) return reply(403, { error: "No club." });

    // his team today, not the club's day-one squad: a bought player is not in that one
    // no real matchday here, so the bank is not allowed to act on this read
    const state = await loadTransferState(asUser, user.id, club, season, null, (contract?.selected_league as string) || "premier-league", false, false);
    const player = (state.squads[club] ?? []).find((p) => p.id === playerId);
    if (!player) return reply(403, { error: "He is not your player." });

    // the player's own terms: what he wants, whether this offer is enough, how long he will sign
    const ask = askFor(user.id, season, player);
    const answer = replyTo(ask, offer);
    if (answer.kind !== "accept") return reply(200, { kind: answer.kind, wage: answer.wage, line: answer.line, years: ask.years });
    if (!ask.years.includes(years)) return reply(200, { kind: "reject", wage: ask.wage, line: "He will not sign for that many years.", years: ask.years });

    const { error } = await asUser.from("contract_renewals").insert({
      user_id: user.id,
      club_id: club,
      player_id: playerId,
      season,
      end_year: startYear(season) + years - 1,
      wage: answer.wage,
      fee: Math.round(answer.wage * 50) / 100, // half a year's wage, as the database's own rule says
    });
    if (error) return reply(400, { error: error.message });

    return reply(200, { kind: "accept", wage: answer.wage, line: answer.line, years });
  } catch (e) {
    console.error("contract-v2 failed:", e);
    return reply(500, { error: "The contract could not be signed." });
  }
});
