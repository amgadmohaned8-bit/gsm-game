/**
 * Season calendar.
 *
 * Every matchday has its own date and kicks off at the hour of matchday 1
 * (7 PM Cairo for a season started now), one matchday per day. The same
 * kickoff applies to every match of that matchday, so all managers in the
 * same league play at the same minute, and the cup days keep that hour.
 */

import { clubsOfLeague } from "@/lib/football/leagueClubs";
import { CONT_AFTER_MATCHDAYS, CONT_KICKOFF_HOUR } from "@/lib/football/leagueGate";

import { nowMs } from "@/lib/serverTime";
export const KICKOFF_TIME_ZONE = "Africa/Cairo";
export const KICKOFF_HOUR = 19;
/** The kickoff hour as it reads on screen, 19 -> "7:00 PM". */
export const KICKOFF_CLOCK = `${((KICKOFF_HOUR + 11) % 12) + 1}:00 ${KICKOFF_HOUR < 12 ? "AM" : "PM"}`;
export const MATCHDAYS = 38;


export type ScheduledFixture = {
  user_id: string;
  league_id: string;
  season: string;
  matchday: number;
  home_club: string;
  away_club: string;
  status: "scheduled" | "completed";
  home_score: number | null;
  away_score: number | null;
  kickoff_at: string;
};

function zoneParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(date);

  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    y: get("year"),
    m: get("month"),
    d: get("day"),
    h: get("hour"),
    min: get("minute"),
    s: get("second"),
  };
}

/** Wall-clock time in a time zone -> the real instant (handles daylight saving). */
export function zonedTimeToUtc(
  y: number,
  m: number,
  d: number,
  hour: number,
  minute: number,
  timeZone = KICKOFF_TIME_ZONE
): Date {
  const wanted = Date.UTC(y, m - 1, d, hour, minute);
  let utc = wanted;

  for (let i = 0; i < 2; i++) {
    const p = zoneParts(new Date(utc), timeZone);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    utc += wanted - shown;
  }

  return new Date(utc);
}

/** The next 7 PM (Cairo) that is at least five minutes away. */
export function firstKickoff(now = new Date(nowMs())): Date {
  const p = zoneParts(now, KICKOFF_TIME_ZONE);
  const today = zonedTimeToUtc(p.y, p.m, p.d, KICKOFF_HOUR, 0);

  return today.getTime() > now.getTime() + 5 * 60_000
    ? today
    : zonedTimeToUtc(p.y, p.m, p.d + 1, KICKOFF_HOUR, 0);
}

/**
 * The cup has its own days. One cup round is played after league matchdays
 * 6, 12, 18, 24 and 30, so a season runs 43 days: six league days, a cup day,
 * and again.
 */
export const CUP_AFTER_MATCHDAYS = [6, 12, 18, 24, 30];

/**
 * The same wall-clock time as matchday 1, `days` days later. League days and
 * cup days both keep the hour of matchday 1, so the cup is played at the
 * league's time and a season built earlier keeps its own kickoff hour.
 */
function atDayOffsetHour(first: Date, days: number, hour: number): Date {
  const p = zoneParts(first, KICKOFF_TIME_ZONE);
  return zonedTimeToUtc(p.y, p.m, p.d + days, hour, 0);
}

/** Kickoff of continental round N (0 is the first group matchday), 17:00 Cairo on the day after
 *  the league round it follows. Every cup day and continental day before it has already pushed
 *  the league's own days along, so both are counted. */
export function continentalKickoff(first: Date, roundNo: number): Date {
  const after = CONT_AFTER_MATCHDAYS[roundNo];
  if (after === undefined) return atDayOffsetHour(first, 0, CONT_KICKOFF_HOUR);
  const cupDays = CUP_AFTER_MATCHDAYS.filter((m) => m < after).length;
  const contDays = CONT_AFTER_MATCHDAYS.filter((m) => m < after).length;
  return atDayOffsetHour(first, after - 1 + cupDays + contDays + 1, CONT_KICKOFF_HOUR);
}

/** How many days from the day of league matchday `played` to the continental round, one round a
 *  day, counting the cup days and the other continental days that sit in between. 0 once it is open. */
export function daysToContinental(played: number, roundNo: number): number {
  const after = CONT_AFTER_MATCHDAYS[roundNo];
  if (after === undefined || played >= after) return 0;
  let days = after - played;
  for (const m of CUP_AFTER_MATCHDAYS) if (m > played && m <= after) days += 1;
  for (const m of CONT_AFTER_MATCHDAYS) if (m > played && m < after) days += 1;
  return days;
}

/** The continental day that follows a league kickoff: the next calendar day, at 17:00 Cairo.
 *  The league's own days already step around the continental and cup days, so the continental
 *  round always sits on the day right after the league matchday it follows. */
export function continentalDayAfter(leagueKickoff: Date): Date {
  return atDayOffsetHour(leagueKickoff, 1, CONT_KICKOFF_HOUR);
}

/**
 * The Egyptian Super Cup sits on the days after the league's last matchday, not on a continental
 * round: the semi-finals the day after matchday 38, the final and the third-place match the day
 * after that, all at the continental hour of 17:00 Cairo.
 */
export function egyptSuperKickoff(lastMatchdayKickoff: Date, roundNo: number): Date {
  return atDayOffsetHour(lastMatchdayKickoff, roundNo === 0 ? 1 : 2, CONT_KICKOFF_HOUR);
}

function atDayOffset(first: Date, days: number): Date {
  const p = zoneParts(first, KICKOFF_TIME_ZONE);
  return zonedTimeToUtc(p.y, p.m, p.d + days, p.h, p.min);
}

/** Kickoff of matchday N, given the kickoff of matchday 1. */
export function matchdayKickoff(first: Date, matchday: number): Date {
  const cupDaysBefore = CUP_AFTER_MATCHDAYS.filter((m) => m < matchday).length;
  // a continental day is a rest day for the league, so every league round after one moves on
  const contDaysBefore = CONT_AFTER_MATCHDAYS.filter((m) => m < matchday).length;
  return atDayOffset(first, matchday - 1 + cupDaysBefore + contDaysBefore);
}

/**
 * Rounds the game moved off the season's own hour by hand. A move is the night it was
 * moved to, not an offset, and it sits here so the page and the server read the same
 * minute: the cup screen, the fixtures card, the round's stored row and the server's
 * own kickoff check all take their hour from cupKickoff.
 */
export const CUP_KICKOFF_MOVES: { season: string; leagueId: string; roundNo: number; at: string }[] = [
  // the Egypt Cup semi-finals were moved to 9 PM on 22 Dec 2026, for the whole room
  { season: "2026-2027", leagueId: "egyptian-premier-league", roundNo: 3, at: "2026-12-22T21:00:00+02:00" },
];

/** Kickoff of cup round 0-4 (qualifying ... final), given matchday 1. */
export function cupKickoff(
  first: Date,
  roundNo: number,
  season?: string | null,
  leagueId?: string | null
): Date {
  const move =
    season && leagueId
      ? CUP_KICKOFF_MOVES.find(
          (m) => m.season === season && m.leagueId === leagueId && m.roundNo === roundNo
        )
      : undefined;
  return move ? new Date(move.at) : atDayOffset(first, 7 * (roundNo + 1) - 1);
}

/**
 * Builds a season's fixtures for any even number of clubs (circle method), each
 * with its kickoff. The first half is every club against every other once; the
 * second half repeats those pairings with the venues swapped, so a twenty-club
 * league is 38 matchdays and an eighteen-club league is 34.
 *
 * Who hosts alternates per club. A club that played away last time hosts the
 * next one, and when both clubs of a pairing want to host, the club with fewer
 * home matches so far takes it. So nobody is left with a long run of home or
 * away matches, and no club is home (or away) every week.
 */
export function buildFixturesForTeams(
  teams: string[],
  userId: string,
  leagueId: string,
  season: string,
  first: Date = firstKickoff()
): ScheduledFixture[] {
  const n = teams.length;
  if (n < 4 || n % 2 !== 0 || new Set(teams).size !== n) {
    throw new Error("لازم يكون عدد الأندية زوجياً ومختلف.");
  }
  /** rounds in the first half: 19 for twenty clubs, 17 for eighteen */
  const half = n - 1;
  /** matches in one matchday: 10 for twenty clubs, 9 for eighteen */
  const perRound = n / 2;

  const rotation = [...teams];
  const firstHalf: ScheduledFixture[] = [];
  const homes = new Map<string, number>();
  const lastWasHome = new Map<string, boolean>();

  for (const id of teams) homes.set(id, 0);

  /** The club of a pairing that hosts this matchday. */
  const host = (a: string, b: string) => {
    const wantsA = lastWasHome.get(a) !== true;
    const wantsB = lastWasHome.get(b) !== true;

    if (wantsA !== wantsB) return wantsA ? a : b;

    const diff = (homes.get(a) ?? 0) - (homes.get(b) ?? 0);
    if (diff !== 0) return diff < 0 ? a : b;

    return teams.indexOf(a) <= teams.indexOf(b) ? a : b;
  };

  for (let round = 1; round <= half; round++) {
    const kickoff = matchdayKickoff(first, round).toISOString();

    for (let i = 0; i < perRound; i++) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      const home = host(a, b);
      const away = home === a ? b : a;

      homes.set(home, (homes.get(home) ?? 0) + 1);
      lastWasHome.set(home, true);
      lastWasHome.set(away, false);

      firstHalf.push({
        user_id: userId,
        league_id: leagueId,
        season,
        matchday: round,
        home_club: home,
        away_club: away,
        status: "scheduled",
        home_score: null,
        away_score: null,
        kickoff_at: kickoff,
      });
    }

    const last = rotation.pop()!;
    rotation.splice(1, 0, last);
  }

  const secondHalf = firstHalf.map((match) => ({
    ...match,
    matchday: match.matchday + half,
    home_club: match.away_club,
    away_club: match.home_club,
    kickoff_at: matchdayKickoff(first, match.matchday + half).toISOString(),
  }));

  return [...firstHalf, ...secondHalf];
}

/**
 * A league's own season, from the clubs the league says it has.
 *
 * `clubs` is the season's own list when the season is not made of the league's fixed twenty: the
 * clubs that went down are gone and the ones that came up took their places (see
 * lib/football/divisions). Without it the league's list is used, which is the first season of a
 * career and every league with no division below it.
 */
export function buildSeasonFixtures(
  userId: string,
  leagueId: string,
  season: string,
  first: Date = firstKickoff(),
  clubs?: string[]
): ScheduledFixture[] {
  const teams = clubs?.length ? clubs : clubsOfLeague(leagueId).map((club) => club.id);
  return buildFixturesForTeams(teams, userId, leagueId, season, first);
}

/** "Sat 8 Nov, 8:00 pm" in Cairo time. */
export function formatKickoff(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KICKOFF_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

/** "9:00 PM" from a kickoff, for a line that already carries the day. */
export function formatKickoffClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KICKOFF_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(iso))
    .toUpperCase()
    .replace(/\s+/g, " ");
}

export function formatKickoffDay(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: KICKOFF_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export function splitDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/**
 * The hour a season actually kicks off, read from its own matchday 1 rather than from
 * the constant: a season built when the game played at another hour keeps that hour.
 */
export function seasonKickoffHour(iso: string | null | undefined): number {
  if (!iso) return KICKOFF_HOUR;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: KICKOFF_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    return Number.isFinite(hour) ? hour : KICKOFF_HOUR;
  } catch {
    return KICKOFF_HOUR;
  }
}

/** The season's kickoff on the day of `iso`: the day it was stored, the hour the season keeps. */
export function seasonKickoffIso(iso: string, hour: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KICKOFF_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return zonedTimeToUtc(get("year"), get("month"), get("day"), hour, 0).toISOString();
}

/** "7:00 pm" from an hour, for a sentence rather than a clock face. */
export function kickoffClockText(hour = KICKOFF_HOUR): string {
  return `${((hour + 11) % 12) + 1}:00 ${hour < 12 ? "am" : "pm"}`;
}
