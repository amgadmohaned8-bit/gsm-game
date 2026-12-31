/**
 * Playing a matchday: the manager's match and the other nine are decided
 * together, so the table is always in step with what the manager saw.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { simulateFixture, type MatchEvent, type SimulationResult } from "@/lib/football/matchSim";
import { aiStyle, matchup, recordStyle } from "@/lib/football/tactics";
import { recordCards } from "@/lib/football/availability";
import { scoreKey, sharedScores, shareScores, type SimContext } from "@/lib/football/strength";

import { nowMs } from "@/lib/serverTime";
export type StoredMatch = {
  id: string;
  user_id: string;
  league_id: string;
  season: string;
  matchday: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: "scheduled" | "completed";
  kickoff_at: string | null;
  played_at?: string | null;
  /** what happened in the match, saved when it was played: every page and every manager sees the same goals */
  events?: MatchEvent[] | null;
};

export type PlayedMatchday = {
  mine: { match: StoredMatch; result: SimulationResult } | null;
  others: { match: StoredMatch; result: SimulationResult }[];
};

export function canKickOff(match: StoredMatch, now = nowMs()) {
  return !match.kickoff_at || new Date(match.kickoff_at).getTime() <= now;
}

/**
 * The engine call for one fixture.
 *
 * Every manager in the room plays with his own saved plan: the eleven he picked, the style and the
 * cards he set up, the jobs he handed out. A club with no manager is a computer club and plays the
 * way its style says, exactly as before. The style match-up is folded into both clubs' points,
 * each from the style it really plays, so it is a duel between two styles and not a one-sided
 * bonus for whoever happens to have a manager.
 */
function runner(leagueKey: string, sim?: SimContext) {
  const bonus = sim?.bonus ?? {};
  const planOf = (club: string) => sim?.plans?.[club];
  const human = (club: string) => !!planOf(club) || sim?.myClub === club;
  const styleOf = (club: string) => planOf(club)?.style ?? (sim?.myClub === club ? sim?.style : undefined);
  const cardsOf = (club: string) => planOf(club)?.cards ?? (sim?.myClub === club ? sim?.cards : undefined);
  const xiOf = (club: string) => planOf(club)?.xi ?? (sim?.myClub === club ? sim?.xi : undefined);
  const jobOf = (club: string, key: "penalty" | "captain" | "freeKick" | "corner") =>
    planOf(club)?.[key] ?? (sim?.myClub === club ? sim?.[key] : undefined);

  /** the style a club actually plays: a manager's saved one, or the one a computer club always uses */
  const plays = (club: string) => styleOf(club) ?? aiStyle(club);
  /**
   * The club's own points with the style match-up folded in. Both sides carry it, from the style
   * each of them really plays: a computer club's style used to be left out of its own number, so
   * only the manager in the tie ever felt the match-up, and his -6 against a countering shape had
   * no answering +6 on the other side. The match-up is a duel, so both clubs are in it.
   */
  const withMatchup = (_m: StoredMatch, club: string, opp: string, base: number | undefined) => {
    if (base === undefined) return base;
    return base + matchup(plays(club), plays(opp));
  };
  const styles = (m: StoredMatch) => {
    const out: Record<string, unknown> = {};
    if (human(m.home_club)) {
      const st = styleOf(m.home_club);
      const cd = cardsOf(m.home_club);
      if (st) out.homeStyle = st;
      if (cd) out.homeCards = cd;
    }
    if (human(m.away_club)) {
      const st = styleOf(m.away_club);
      const cd = cardsOf(m.away_club);
      if (st) out.awayStyle = st;
      if (cd) out.awayCards = cd;
    }
    return out;
  };
  const side = (match: StoredMatch, club: string, prefix: "home" | "away") => {
    const out: Record<string, unknown> = {};
    const xi = xiOf(club);
    if (xi) out[`${prefix}Xi`] = xi;
    const pen = jobOf(club, "penalty");
    if (pen) out[`${prefix}Pen`] = pen;
    const fk = jobOf(club, "freeKick");
    if (fk) out[`${prefix}FK`] = fk;
    const co = jobOf(club, "corner");
    if (co) out[`${prefix}CO`] = co;
    void match;
    return out;
  };
  return (match: StoredMatch, fixed?: { home: number; away: number; events?: MatchEvent[] }) => {
    const r = simulateFixture({
      leagueKey,
      season: match.season,
      matchday: match.matchday,
      homeClub: match.home_club,
      awayClub: match.away_club,
      homeBonus: withMatchup(match, match.home_club, match.away_club, bonus[match.home_club]),
      awayBonus: withMatchup(match, match.away_club, match.home_club, bonus[match.away_club]),
      ...styles(match),
      ...side(match, match.home_club, "home"),
      ...side(match, match.away_club, "away"),
      fixed: fixed ? { home: fixed.home, away: fixed.away } : undefined,
      squads: sim?.squads,
    });
    // a match that was already played keeps the events it was played with
    return fixed?.events?.length ? { ...r, events: fixed.events } : r;
  };
}

/** a match already played, drawn again with its saved score (the events of the first half, for the half-time changes) */
export function replayFixture(match: StoredMatch, leagueKey: string, sim?: SimContext): SimulationResult {
  return runner(leagueKey, sim)(match, { home: match.home_score ?? 0, away: match.away_score ?? 0 });
}

export async function playMatchday(
  client: SupabaseClient,
  all: StoredMatch[],
  matchday: number,
  myClub: string,
  leagueKey: string,
  sim?: SimContext,
  /** scores the server already decided and saved: they are shown, nothing is rolled or written here */
  authority?: { scores: Map<string, { home: number; away: number; events?: MatchEvent[] }>; playedAt: string },
  /** called the moment the round is decided, before the rows are written: the screen can show the
      score while the ten updates are still going up. The writes are unchanged and still awaited. */
  opts?: { onSimulated?: (out: PlayedMatchday) => void }
): Promise<PlayedMatchday> {
  const round = all.filter(
    (match) => match.matchday === matchday && match.status === "scheduled"
  );

  const playedAt = authority?.playedAt ?? new Date().toISOString();
  /* When each row is stamped. A round belongs to its own date, not to the moment someone got round to
     it: a manager who joined mid-season, or who was away, catches up rounds the room played days ago,
     and a row stamped tonight would tell the board he played them tonight - the board reads played_at
     to tell a result he played from one played before he took the club. The league calendar has the
     round's date; where a fixture has none, the room's own record of it is the next best truth. */
  const stamps = new Map<string, string>();
  const stampOf = (match: StoredMatch, sharedAt?: string) =>
    match.kickoff_at ? new Date(match.kickoff_at).toISOString() : (sharedAt ?? playedAt);
  const out: PlayedMatchday = { mine: null, others: [] };
  const run = runner(leagueKey, sim);

  // results: a score another manager of this shared league already saved wins
  const results = new Map<string, SimulationResult>();
  if (authority) {
    for (const match of round) {
      const fixed = authority.scores.get(scoreKey(match.home_club, match.away_club));
      if (fixed) {
        results.set(match.id, run(match, fixed));
        stamps.set(match.id, stampOf(match));
      }
    }
  } else if (round.length) {
    const season = round[0].season;
    const stored = sim?.roomId ? await sharedScores(client, sim.roomId, season, matchday) : new Map();
    /* The other managers' clubs. In a shared league one client used to play the whole round, so a
       manager who was not the first to press start had his fixture decided for him and never saw it.
       Their fixtures are left unplayed here: the result that counts is the one their own manager
       plays. A fixture the room already holds is used as it is, and the fixtures between computer
       clubs - which belong to nobody - are still played by whoever gets there first. */
    const humans = new Set((sim?.humans ?? []).filter((club) => club && club !== myClub));
    const fresh: StoredMatch[] = [];
    for (const match of round) {
      const key = scoreKey(match.home_club, match.away_club);
      const fixed = stored.get(key);
      // his own fixture he plays - against a manager or a computer club alike; a fixture between two
      // other managers is theirs, and waits for whichever of them presses start first
      const mineToPlay = match.home_club === myClub || match.away_club === myClub;
      if (!fixed && !mineToPlay && humans.size && (humans.has(match.home_club) || humans.has(match.away_club))) continue;
      results.set(match.id, run(match, fixed));
      stamps.set(match.id, stampOf(match, fixed?.at));
      if (!fixed) fresh.push(match);
    }
    if (sim?.roomId && fresh.length) {
      await shareScores(
        client,
        sim.roomId,
        season,
        matchday,
        fresh.map((m) => ({ home: m.home_club, away: m.away_club, hs: results.get(m.id)!.home_score, as: results.get(m.id)!.away_score, events: results.get(m.id)!.events }))
      );
      // two managers can start at the same moment: whoever saved first decides
      const winner = await sharedScores(client, sim.roomId, season, matchday);
      for (const match of fresh) {
        const saved = winner.get(scoreKey(match.home_club, match.away_club));
        if (saved) results.set(match.id, run(match, saved));
      }
    }
  }

  /* The round is decided here: every score and every event of the ten fixtures is in `results`.
     The entries are built first so the caller can draw them, and only then are the rows written. */
  for (const match of round) {
    const result = results.get(match.id);
    if (!result) continue;
    const entry = {
      match: {
        ...match,
        home_score: result.home_score,
        away_score: result.away_score,
        status: "completed" as const,
        played_at: playedAt,
        events: result.events,
      },
      result,
    };
    if (match.home_club === myClub || match.away_club === myClub) out.mine = entry;
    else out.others.push(entry);
  }
  opts?.onSimulated?.(out);

  await Promise.all(
    round.map(async (match) => {
      const result = results.get(match.id);
      if (!result) return;

      const write = (withEvents: boolean) =>
        client
          .from("league_matches")
          .update({
            home_score: result.home_score,
            away_score: result.away_score,
            status: "completed",
            played_at: stamps.get(match.id) ?? playedAt,
            ...(withEvents ? { events: result.events } : {}),
          })
          .eq("id", match.id);
      let error: unknown = null;
      if (!authority) {
        // the events column comes with supabase/039_match_events.sql: without it the score is still saved
        const first = await write(true);
        error = first.error;
        if (first.error) error = (await write(false)).error;
      }

      if (error) throw error;
    })
  );

  // the cards my club's players got count for the next matches
  if (out.mine) {
    if (sim?.style) recordStyle(out.mine.match.season, out.mine.match.matchday, myClub, sim.style);
    const mySide = out.mine.match.home_club === myClub ? "home" : "away";
    recordCards(
      out.mine.match.season,
      out.mine.match.matchday,
      out.mine.result.events.filter((e) => e.type === "foul" && e.team && e.team !== mySide)
    );
  }

  return out;
}
