// @ts-nocheck
/**
 * Plays the room fixtures nobody is left to play.
 *
 * A club whose manager has left keeps its fixtures and its record; what it does not have is
 * someone to play them. This reads the room's own membership, takes the fixtures with no official
 * result whose club has no manager (unmanagedPlan.ts), plays each one through the same engine a
 * played match goes through - the clubs as they ship, which is how a competition played on its own
 * is played - and writes the score with shareScores, the same write the played path uses.
 *
 * Two rules it cannot break:
 *   * a fixture that already has a room result is never played here, and shareScores writes with
 *     ignoreDuplicates, so a result that lands first stays the room's result;
 *   * only fixtures due by the round asked for are played, so a back-fill catches up the rounds
 *     that are already gone and a later round is played when it comes.
 *
 * Solo careers have no room and no room_members, so nothing here touches them.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { baseSim, shareScores, sharedSeason } from "./strength.ts";
import { simulateFixture } from "./matchSim.ts";
import { planUnmanaged, roomResultKey, type RoomFixture, type UnmanagedFixture } from "./unmanagedPlan.ts";
import type { MatchEvent } from "./matchSim.ts";

export type UnmanagedOutcome = {
  /** what was chosen to play, in matchday order */
  plan: UnmanagedFixture[];
  /** what was written, with the score the engine gave it */
  written: (UnmanagedFixture & { hs: number; as: number })[];
};

export type UnmanagedOptions = {
  roomId: string;
  season: string;
  leagueId: string;
  /** every round up to and including this one is due; the room's current matchday */
  uptoMatchday: number;
  /** choose and play, but write nothing */
  dryRun?: boolean;
};

export async function fillUnmanagedResults(
  client: SupabaseClient,
  opts: UnmanagedOptions
): Promise<UnmanagedOutcome> {
  const { data: members } = await client.from("room_members").select("club_id").eq("room_id", opts.roomId);
  const managed = new Set(((members ?? []) as { club_id: string | null }[]).map((m) => m.club_id).filter(Boolean) as string[]);

  const { data: fixtures } = await client
    .from("room_fixtures")
    .select("matchday, home_club, away_club")
    .eq("room_id", opts.roomId)
    .eq("season", opts.season);

  const played = await sharedSeason(client, opts.roomId, opts.season);
  const hasResult = (f: RoomFixture) => played.has(roomResultKey(f));

  const plan = planUnmanaged((fixtures ?? []) as RoomFixture[], managed, hasResult, opts.uptoMatchday);
  if (!plan.length) return { plan, written: [] };

  const rows: (UnmanagedFixture & { hs: number; as: number; events: MatchEvent[] })[] = [];
  for (const f of plan) {
    /* the clubs as they ship: an unmanaged club has no built team, no training and no saved tactic,
       so the engine plays the same squads a competition played on its own plays.
       Not replayFixture: that one replays an already-played match from its saved score, and an
       unplayed fixture has none - it would write 0-0 for every one of them. */
    const sim = baseSim([{ home_club: f.home, away_club: f.away }], f.home);
    const result = simulateFixture({
      leagueKey: opts.leagueId,
      season: opts.season,
      matchday: f.matchday,
      homeClub: f.home,
      awayClub: f.away,
      squads: sim.squads,
    });
    rows.push({ ...f, hs: result.home_score, as: result.away_score, events: result.events });
  }

  if (opts.dryRun) return { plan, written: rows.map(({ matchday, home, away, hs, as }) => ({ matchday, home, away, hs, as })) };

  /* shareScores writes a whole round at once and ignores a row that is already there, so this is
     safe to run twice and safe to run beside a manager playing his own fixture of the same round */
  const byDay = new Map<number, typeof rows>();
  for (const r of rows) {
    const list = byDay.get(r.matchday) ?? [];
    list.push(r);
    byDay.set(r.matchday, list);
  }
  for (const [matchday, list] of byDay) {
    await shareScores(
      client,
      opts.roomId,
      opts.season,
      matchday,
      list.map((r) => ({ home: r.home, away: r.away, hs: r.hs, as: r.as, events: r.events }))
    );
  }

  return { plan, written: rows.map(({ matchday, home, away, hs, as }) => ({ matchday, home, away, hs, as })) };
}
