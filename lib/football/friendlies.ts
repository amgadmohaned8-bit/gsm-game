/** Friendly matches: up to five before every league matchday, no money in them. */

/** friendlies that can be played in one round */
export const FRIENDLIES_PER_ROUND = 5;

import type { SupabaseClient } from "@supabase/supabase-js";
import { getTier } from "@/lib/football/finance";
import { CUP_AFTER_MATCHDAYS } from "@/lib/football/schedule";

export const friendlyIncome = (opponent: string) => {
  const t = getTier(opponent);
  return t === "elite" ? 0.5 : t === "mid" ? 0.35 : 0.2;
};

export type Friendly = {
  after_matchday: number;
  home_club: string;
  away_club: string;
  home_score: number;
  away_score: number;
  income: number;
  league_id?: string | null;
  /** the friend (a human manager) this friendly was played against, if any */
  opp_manager?: string | null;
  /** goals, cards and the two elevens, for the match statistics */
  events?: import("@/lib/football/matchSim").MatchEvent[] | null;
};

export type FriendNotice = {
  id: string;
  from_name: string | null;
  home_club: string;
  away_club: string;
  home_score: number;
  away_score: number;
  season: string;
  kind?: "friendly" | "league" | "offer";
  matchday?: number | null;
};

/**
 * A manager's friendlies. `scope` keeps one career apart from another: only
 * this league, and only matches of the club he manages now.
 */
export async function loadFriendlies(client: SupabaseClient, userId: string, season?: string, scope?: { leagueId?: string; club?: string }, opts?: { events?: boolean }): Promise<Friendly[]> {
  try {
    /* The events of a friendly are the goals, the cards and the two elevens: about 13KB a match.
       The friendlies screen needs them for the match statistics; the transfer state only needs the
       income, and it was pulling every friendly's events with it. */
    if (opts?.events === false) {
      let lq = client
        .from("friendlies")
        .select("after_matchday, home_club, away_club, home_score, away_score, income, league_id, opp_manager")
        .eq("user_id", userId);
      if (season) lq = lq.eq("season", season);
      if (scope?.leagueId) lq = lq.eq("league_id", scope.leagueId);
      const { data } = await lq;
      const lean = ((data ?? []) as unknown) as Friendly[];
      return scope?.club ? lean.filter((f) => f.home_club === scope.club || f.away_club === scope.club) : lean;
    }
    let q = client.from("friendlies").select("*").eq("user_id", userId);
    if (season) q = q.eq("season", season);
    if (scope?.leagueId) q = q.eq("league_id", scope.leagueId);
    const { data } = await q;
    const rows = (data ?? []) as Friendly[];
    return scope?.club ? rows.filter((f) => f.home_club === scope.club || f.away_club === scope.club) : rows;
  } catch {
    return [];
  }
}

/** tells a friend (a manager in the same shared league) that he was played */
export async function sendFriendNotice(
  client: SupabaseClient,
  n: { to: string; from: string; fromName: string; season: string; home: string; away: string; hs: number; as: number; kind?: "friendly" | "league" | "offer"; matchday?: number }
) {
  try {
    const kind = n.kind ?? "friendly";
    if (kind === "league") {
      // one alert per shared fixture, whichever manager plays it first: either direction counts
      const { data } = await client
        .from("friendly_notices")
        .select("id")
        .eq("kind", "league")
        .eq("season", n.season)
        .eq("matchday", n.matchday ?? -1)
        .or(`and(to_user.eq.${n.to},from_user.eq.${n.from}),and(to_user.eq.${n.from},from_user.eq.${n.to})`)
        .limit(1);
      if (data?.length) return;
    }
    const row = { to_user: n.to, from_user: n.from, from_name: n.fromName, season: n.season, home_club: n.home, away_club: n.away, home_score: n.hs, away_score: n.as };
    let { error } = await client.from("friendly_notices").insert({ ...row, kind, matchday: n.matchday ?? null });
    // the database may not have the newest columns yet: send the plain message
    if (error) ({ error } = await client.from("friendly_notices").insert(row));
    if (error) console.error("friend message not sent:", error.message);
  } catch {
    /* the friendly still counts */
  }
}

export async function unseenNotices(client: SupabaseClient, userId: string): Promise<FriendNotice[]> {
  try {
    const query = (cols: string) =>
      client.from("friendly_notices").select(cols).eq("to_user", userId).eq("seen", false).order("created_at", { ascending: true }).limit(10);
    let res = await query("id, from_name, home_club, away_club, home_score, away_score, season, kind, matchday");
    if (res.error) res = await query("id, from_name, home_club, away_club, home_score, away_score, season");
    return ((res.data ?? []) as unknown as FriendNotice[]);
  } catch {
    return [];
  }
}

export async function markNoticesSeen(client: SupabaseClient, ids: string[]) {
  if (!ids.length) return;
  try {
    await client.from("friendly_notices").update({ seen: true }).in("id", ids);
  } catch {
    /* shown again next time */
  }
}

/**
 * The cup tie that is the next match the manager plays, when there is one.
 *
 * The five friendlies belong to the match he plays next, and a cup tie is a match he plays: while
 * one is waiting it IS the next match, so the five are played before it, in a slot of their own
 * (FRIENDLY_SLOT_BASE) so a cup's five can never be spent as a league round's five. The count used
 * to be read from the league calendar alone, so a manager could spend his five and never notice
 * the cup tie sitting there - and a whole round of the cup could go by unplayed.
 *
 * The labels repeat the cup's own (`lib/football/cup.ts`) on purpose: this file is copied into the
 * edge functions, and importing the cup would drag the whole engine in with it.
 */
const CUP_LABELS = ["Qualifying round", "Round of 16", "Quarter-finals", "Semi-finals", "Final"];

/** Where a cup tie's friendlies start: 100 + the round, the same band `SLOT_BASE.cup` gives the
    analyst's report (`lib/football/nextMatch.ts`), so a cup round and a league matchday can never
    be the same number and one round's five are never counted as the other's. */
export const FRIENDLY_SLOT_BASE = { cup: 100 } as const;

/** The slot a friendly counts against: the league matchday, or 100 + the cup round. */
export const friendlySlot = (leagueMatchday: number | null, cupRoundNo?: number | null): number | null =>
  cupRoundNo === null || cupRoundNo === undefined ? leagueMatchday : FRIENDLY_SLOT_BASE.cup + cupRoundNo;

/** The day the engine counts fitness and absences against for that slot: a cup round counts at its
    own place in the season, exactly as the cup engine does when it plays the tie. */
export const friendlyDay = (slot: number): number =>
  slot >= FRIENDLY_SLOT_BASE.cup ? CUP_AFTER_MATCHDAYS[slot - FRIENDLY_SLOT_BASE.cup] ?? 1 : slot;

export type PendingTie = { label: string; roundNo: number; when: number };

/** The round the five belong to: the league matchday, or the cup's own band. One rule, read by the
    page and by the server, so the two can never count different rounds. */
export { friendlyRound, openLeagueSlot, FRIENDLY_CUP_BASE, type FriendlyRoundInput } from "@/lib/football/friendlyRound";

export async function pendingCupTie(
  client: SupabaseClient,
  opts: {
    userId: string;
    clubId: string;
    /** the season and league the tie must belong to: a tie from another season is not this round */
    season?: string;
    leagueId?: string;
    /** when the next league match kicks off: a tie after it is not the next match */
    nextLeagueWhen?: number | null;
  }
): Promise<PendingTie | null> {
  if (!opts.clubId) return null;
  try {
    let q = client
      .from("cup_matches")
      .select("round_no, kickoff_at")
      .eq("user_id", opts.userId)
      .eq("status", "scheduled");
    // a tie left scheduled in an earlier season, or in another league's cup, is not this round:
    // without these two the first stale row claimed the round for ever and the league round
    // behind it never opened
    if (opts.season) q = q.eq("season", opts.season);
    if (opts.leagueId) q = q.eq("league_id", opts.leagueId);
    const { data } = await q
      .or(`home_club.eq.${opts.clubId},away_club.eq.${opts.clubId}`)
      .order("kickoff_at", { ascending: true })
      .limit(5);
    const rows = (data ?? []) as { round_no: number; kickoff_at?: string | null }[];
    const tie = rows.find((r) => Number.isInteger(Number(r.round_no)) && Number(r.round_no) >= 0);
    if (!tie) return null;
    const when = Date.parse(tie.kickoff_at ?? "") || 0;
    // the league match comes first: the tie is not the next match and the friendlies are his
    if (opts.nextLeagueWhen && when && when > opts.nextLeagueWhen) return null;
    const roundNo = Number(tie.round_no);
    return { label: CUP_LABELS[roundNo] ?? "Cup tie", roundNo, when };
  } catch {
    // no cup table, or a read that fails: the friendlies stay as they were
    return null;
  }
}
