// @ts-nocheck  (this file runs on Supabase with Deno, not in the Next.js build)
// Supabase Edge Function: works out a manager's spendable money on the SERVER and stores it.
//
// The buy, the offer and the acceptance used to take the balance from the browser, so a browser
// could name its own money. From here the number is worked out from the rows the server holds -
// the results, the deals, the president's acts, the prizes and the club's own sponsor deals - and
// written with the moment the work started, so the database can add every deal made since.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { activeSeason } from "../_shared/src/lib/football/season.ts";
import { loadTransferState } from "../_shared/src/lib/football/transfers.ts";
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

    // the stamp is taken BEFORE anything is read: every deal made after this moment is added by
    // the database on top of the stored balance, so a slow read cannot lose a signing
    const startedAt = new Date().toISOString();

    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league, room_id")
      .eq("user_id", user.id)
      .maybeSingle();
    const club = contract?.selected_club as string | undefined;
    if (!club) return reply(403, { error: "No club." });
    const leagueId = (contract?.selected_league as string | undefined) || "premier-league";
    const roomId = (contract?.room_id as string | null) ?? null;

    const season = await activeSeason(admin, user.id, leagueId);
    const { data: matches } = await admin
      .from("league_matches")
      .select("*")
      .eq("user_id", user.id)
      .eq("league_id", leagueId)
      .eq("season", season);
    const rows = (matches ?? []) as { matchday: number; status: string }[];
    const matchday = currentMatchday(rows);

    // read-only: the sales are settled by "settle-sales", not by a balance check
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

    const { error } = await admin
      .from("club_wallets")
      .upsert({ user_id: user.id, league_id: leagueId, balance, stamp: startedAt }, { onConflict: "user_id,league_id" });
    if (error) return reply(500, { error: "The balance could not be saved." });

    return reply(200, { balance, season, matchday });
  } catch (e) {
    console.error("wallet-v2 failed:", e);
    return reply(500, { error: "The balance could not be worked out." });
  }
});
