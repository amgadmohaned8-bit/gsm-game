// @ts-nocheck
/**
 * One-time backfill: a match that was played before the game saved its events gets them now.
 *
 * The rule, and it is the whole point of this file: the events written for a match must reconcile
 * to the score that is already stored - exactly that many goals, on the right side - or the match
 * is left alone and reported. A backfill that invents a different scoreline is inventing results,
 * and the table would move because of it.
 *
 * The seed is the fixture and nothing else: the same match generates the same events on every run,
 * on every machine, for every manager. Running it twice writes the same rows, never twice.
 */

import { simulateFixture, type MatchEvent } from "./matchSim.ts";

export type BackfillMatch = {
  season: string;
  matchday: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  events?: MatchEvent[] | null;
};

export type BackfillResult =
  | { ok: true; events: MatchEvent[]; goals: { home: number; away: number } }
  | { ok: false; reason: string };

/** The seed every backfilled match is generated with. Not the room, not the manager: the fixture. */
export const backfillKey = (m: Pick<BackfillMatch, "season" | "matchday" | "home_club" | "away_club">) =>
  `backfill|${m.season}|${m.matchday}|${m.home_club}|${m.away_club}`;

/** A cup tie's seed: the round stands in for the matchday, so the cup and the league never collide. */
export const backfillCupKey = (t: { season: string; round_no: number; home_club: string; away_club: string }) =>
  `backfill-cup|${t.season}|${t.round_no}|${t.home_club}|${t.away_club}`;

export type BackfillTie = {
  season: string;
  round_no: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  events?: MatchEvent[] | null;
};

/**
 * The events for one cup tie, under the same rule: the 90-minute score that is already stored, and
 * nothing else. A tie that went to penalties keeps its shoot-out in the pens columns; what is
 * generated here is the match before them, which is what the stored home_score/away_score is.
 */
export function backfillCupTie(tie: BackfillTie): BackfillResult {
  return generate({ ...tie, matchday: tie.round_no }, backfillCupKey(tie), "already has events");
}

/**
 * The events for one match, or the reason it cannot be done honestly.
 *
 * `already` is a match that has events: those are the record, and a record is never replaced.
 */
export function backfillEvents(match: BackfillMatch): BackfillResult {
  return generate(match, backfillKey(match), "already has events");
}

function generate(
  match: { season: string; matchday: number; home_club: string; away_club: string; home_score: number | null; away_score: number | null; events?: MatchEvent[] | null },
  key: string,
  already: string
): BackfillResult {
  if (Array.isArray(match.events) && match.events.length) return { ok: false, reason: already };
  if (match.home_score === null || match.away_score === null) return { ok: false, reason: "no score to reconcile to" };
  const home = Number(match.home_score);
  const away = Number(match.away_score);
  if (!Number.isFinite(home) || !Number.isFinite(away) || home < 0 || away < 0) return { ok: false, reason: "unreadable score" };

  const sim = simulateFixture({
    leagueKey: key,
    season: match.season,
    matchday: match.matchday,
    homeClub: match.home_club,
    awayClub: match.away_club,
    fixed: { home, away },
  });
  const events = sim.events ?? [];

  // the events have to be the match that was played: same goals, same side, or nothing is written
  const counted = { home: 0, away: 0 };
  for (const e of events) {
    if (e.type !== "goal") continue;
    if (e.team === "home") counted.home += 1;
    else if (e.team === "away") counted.away += 1;
  }
  if (counted.home !== home || counted.away !== away) {
    return { ok: false, reason: `generated ${counted.home}-${counted.away} for a ${home}-${away} match` };
  }
  const lineups = events.find((e) => e.lineups)?.lineups;
  if (!lineups?.home?.ids?.length || !lineups?.away?.ids?.length) return { ok: false, reason: "no lineups in the generated events" };
  return { ok: true, events, goals: counted };
}
