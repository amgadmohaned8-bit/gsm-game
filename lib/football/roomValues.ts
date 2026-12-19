/**
 * The market value of every squad in a room, published from the squads themselves.
 *
 * A club's number used to refresh only when that club's manager opened the table (or made a
 * transfer), so a room could show a figure from days ago - and the same club could be worth one
 * number on the manager's own screen and another in the table. This recomputes the whole room in
 * one pass, from the rows the server holds, so no manager's number waits for that manager to
 * open a page.
 *
 * The number is the same one his own pages show: the starting squad, his deals, his training
 * gains and the players whose contract ran out, priced by marketValue.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { applyDeals, type Deal } from "@/lib/football/transfers";
import { marketValue, type Player } from "@/lib/football/squads";
import { inCareer } from "@/lib/football/leagueIds";
import type { TrainingRow } from "@/lib/football/development";
import type { Renewal } from "@/lib/football/contracts";

export type PublishedValue = { club: string; players: number; value: number };

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The squad a manager holds at a club, read from the rows on the server. */
async function squadAt(db: SupabaseClient, user: string, club: string, league: string | null, season: string): Promise<Player[]> {
  const [deals, training, renewals] = await Promise.all([
    db.from("transfers").select("*").eq("user_id", user),
    db.from("training_sessions").select("season, matchday, player_id, gain, created_at, league_id").eq("user_id", user),
    db.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", user).order("created_at", { ascending: true }),
  ]);
  const dealsIn = ((deals.data ?? []) as Deal[]).filter((row) => inCareer(row.league_id, league));
  const trainingIn = ((training.data ?? []) as TrainingRow[]).filter((row) => inCareer(row.league_id, league));
  const renewalsIn = (renewals.data ?? []) as Renewal[];
  return applyDeals(dealsIn, { season, training: trainingIn, matchday: 999, own: { club, renewals: renewalsIn } })[club] ?? [];
}

/**
 * Publishes every member's squad value for one room. Called by the server after a matchday settles,
 * after a transfer, and when anyone opens the table: whoever is looking, every club is current.
 */
export async function publishRoomValues(db: SupabaseClient, roomId: string, season: string): Promise<PublishedValue[]> {
  const [{ data: members }, { data: room }] = await Promise.all([
    db.from("room_members").select("user_id, club_id").eq("room_id", roomId),
    db.from("rooms").select("league_id").eq("id", roomId).maybeSingle(),
  ]);
  const league = (room?.league_id as string | undefined) ?? null;
  const out: PublishedValue[] = [];
  for (const member of (members ?? []) as { user_id: string; club_id: string }[]) {
    try {
      const squad = await squadAt(db, member.user_id, member.club_id, league, season);
      if (!squad.length) continue;
      const value = round1(squad.reduce((n, p) => n + marketValue(p), 0));
      const { error } = await db.from("room_squad_values").upsert({
        room_id: roomId,
        club_id: member.club_id,
        user_id: member.user_id,
        players: squad.length,
        value,
        updated_at: new Date().toISOString(),
      });
      if (!error) out.push({ club: member.club_id, players: squad.length, value });
    } catch {
      /* a club that cannot be read keeps its last published number */
    }
  }
  return out;
}
