// @ts-nocheck
/**
 * Which round the five friendlies belong to.
 *
 * A friendly is not played "for" a matchday he picks: the five belong to the next match he plays.
 * That match is the next league round, unless a cup tie comes before it - and then the five belong
 * to the cup round, in a band of its own (100 + the round), so the five played before the cup and
 * the five played before the league round behind it are two different sets.
 *
 * The browser (app/game/friendlies) and the server (supabase/functions/play-friendly) used to work
 * this out separately, and the two disagreed in the states that matter: a tie with no kickoff, or a
 * next league match with no kickoff, or a cup row left scheduled from an earlier season. A
 * disagreement is not a cosmetic bug - the page shows one round's five and the server counts
 * another's, so the page offers friendlies the server refuses, or shows none while the league round
 * is open. One function, read by both, is the only way the two can agree.
 *
 * Pure: no imports, no database, no clock. tests/friendly-round.test.mjs runs it with node.
 */

/** Where a cup tie's friendlies start: 100 + the round. */
export const FRIENDLY_CUP_BASE = 100;

/** How long a round stays open after its kickoff before the calendar moves past it. */
const ROUND_STAYS_MS = 24 * 60 * 60 * 1000;

/**
 * The league matchday that is open now, by the calendar. A fixture nobody ever played stays
 * "scheduled" for ever, so the lowest scheduled matchday alone held the five on an old round.
 * When every date has passed, the latest one left is the open round.
 */
export function openLeagueSlot(rows: readonly { matchday: number; status: string; kickoff_at?: string | null }[], now: number): number | null {
  const open = rows.filter((m) => m.status === "scheduled");
  if (!open.length) return rows.length ? null : 1;
  const current = open.filter((m) => {
    const when = Date.parse(m.kickoff_at ?? "");
    return !when || when + ROUND_STAYS_MS > now;
  });
  return current.length ? Math.min(...current.map((m) => m.matchday)) : Math.max(...open.map((m) => m.matchday));
}

/**
 * The matchday a manager is on: from his own club's fixtures and their dates, so a match nobody
 * played, his or another club's, does not hold the market, the money or training on an old round.
 * 1 before there are fixtures; null once the season is over.
 */
export function clubRound(rows: readonly { matchday: number; status: string; kickoff_at?: string | null; home_club?: string; away_club?: string }[], club: string, now: number): number | null {
  const own = rows.filter((m) => m.home_club === club || m.away_club === club);
  return openLeagueSlot(own.length ? own : rows, now);
}

export type FriendlyRoundInput = {
  /** the time now, in ms: a cup tie whose day has passed no longer holds the round */
  now?: number;
  /** the next league matchday still to be played, or null when the season is over */
  leagueSlot: number | null;
  /** when that league match kicks off, in ms; null when the calendar has no date for it */
  nextLeagueKickoff: number | null;
  /** the cup tie still to be played for his club, when there is one */
  cup: { roundNo: number; kickoff: number | null } | null;
};

/**
 * The round the five belong to.
 *
 * The cup tie only takes the round when it is known to come before the next league match. A tie
 * with no date, or a league match with no date, cannot be shown to come first, so the league round
 * keeps the five: that is the round every other screen calls "next", and it is the one the manager
 * can always play.
 */
export function friendlyRound(input: FriendlyRoundInput): number | null {
  const { leagueSlot, nextLeagueKickoff, cup } = input;
  if (leagueSlot === null) return null;
  if (!cup) return leagueSlot;
  if (input.now && cup.kickoff && cup.kickoff + ROUND_STAYS_MS <= input.now) return leagueSlot;
  const leagueWhen = nextLeagueKickoff ?? 0;
  const tieWhen = cup.kickoff ?? 0;
  if (!leagueWhen || !tieWhen) return leagueSlot;
  return tieWhen <= leagueWhen ? FRIENDLY_CUP_BASE + cup.roundNo : leagueSlot;
}

/** The day the engine counts fitness and absences against for a round: a cup round counts at its
    own place in the season, not at the league matchday behind it. */
export function friendlyDayOf(slot: number, cupDays: readonly number[]): number {
  return slot >= FRIENDLY_CUP_BASE ? cupDays[slot - FRIENDLY_CUP_BASE] ?? 1 : slot;
}
