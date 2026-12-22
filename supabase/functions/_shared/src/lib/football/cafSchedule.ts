// @ts-nocheck
/**
 * When the room's African rounds are played.
 *
 * The room's league calendar is one matchday per day, with the cup days already inserted
 * between them (lib/football/schedule.ts). A continental round has no place of its own in
 * that list: it is a separate competition that belongs to the room, so it is dated onto the
 * room's own days rather than between them.
 *
 * The rules the game plays by, all of them here so the screen, the server and the tests read
 * the same ones:
 *  - the first round sits on the first league day after `afterMatchday` (7), so nothing opens
 *    before the league is a fifth of the way in;
 *  - the last round lands `tailDays` (10) league days before the season ends, so the final is
 *    played while the league run-in is still live;
 *  - two rounds are never on back-to-back days: consecutive rounds are at least `minGap` (2)
 *    league days apart;
 *  - a round kicks off at the hour the room's own league keeps, because the date is taken
 *    from a real league day rather than invented;
 *  - the Super Cups are played after the league is over, not inside it.
 *
 * A room whose fixtures carry no dates (built before the calendar had kickoffs) gets nulls,
 * which the gate reads as "playable": an old room keeps working exactly as it did.
 *
 * Pure: no imports, no database, no clock. tests/caf-schedule.test.mjs runs it with node.
 */

export type LeagueDay = { matchday: number; kickoff_at: string | null };

export type CafCalendarOptions = {
  /** how many rounds to place: 9 for a CAF cup, 3 for the Egyptian Super Cup, 1 for the CAF Super Cup */
  rounds: number;
  /** the first round sits on the first league day after this matchday */
  afterMatchday?: number;
  /** the last round lands this many league days before the last one */
  tailDays?: number;
  /** two rounds are never closer than this many league days */
  minGap?: number;
  /** the Super Cups: placed after the last league day instead of inside the season */
  afterSeason?: boolean;
  /** the zone the kickoff hour is kept in */
  zone?: string;
};

export const CAF_FIRST_AFTER_MATCHDAY = 7;
export const CAF_TAIL_DAYS = 10;
export const CAF_MIN_GAP_DAYS = 2;
export const CAF_ZONE = "Africa/Cairo";

/** The dated league days, one per matchday, oldest first. Undated or unreadable rows are dropped. */
export function datedDays(days: LeagueDay[]): { matchday: number; at: number; iso: string }[] {
  const byMatchday = new Map<number, { matchday: number; at: number; iso: string }>();
  for (const day of days ?? []) {
    const md = Number(day?.matchday);
    if (!Number.isFinite(md) || md <= 0) continue;
    const iso = day.kickoff_at;
    if (!iso) continue;
    const at = Date.parse(iso);
    if (!Number.isFinite(at)) continue;
    const seen = byMatchday.get(md);
    // one date per matchday: the earliest row wins, so a half-written list still gives one answer
    if (!seen || at < seen.at) byMatchday.set(md, { matchday: md, at, iso });
  }
  return [...byMatchday.values()].sort((a, b) => a.matchday - b.matchday);
}

function zoneHour(ms: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** Wall-clock time in a zone to the real instant, so a kickoff keeps its hour across a clock change. */
function zonedInstant(y: number, m: number, d: number, hour: number, minute: number, zone: string) {
  const wanted = Date.UTC(y, m - 1, d, hour, minute);
  let utc = wanted;
  for (let i = 0; i < 2; i++) {
    const p = zoneHour(utc, zone);
    utc += wanted - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return utc;
}

/** The same hour of the day, `days` later, in the zone the season keeps. */
export function sameHourDaysLater(iso: string, days: number, zone = CAF_ZONE): string {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return iso;
  const p = zoneHour(at, zone);
  return new Date(zonedInstant(p.y, p.m, p.d + days, p.h, p.min, zone)).toISOString();
}

/** The first dated matchday at or after `matchday`, or null when there is none. */
function snapUp(list: { matchday: number }[], matchday: number): number | null {
  for (const day of list) if (day.matchday >= matchday) return day.matchday;
  return null;
}

/**
 * The kickoff of each round, index = round number, as ISO strings.
 * A null means "no date for this round": the room has no dated calendar, and the gate lets it play.
 */
export function cafRoundKickoffs(days: LeagueDay[], options: CafCalendarOptions): (string | null)[] {
  const rounds = Math.max(0, Math.floor(Number(options?.rounds) || 0));
  if (!rounds) return [];
  const zone = options.zone ?? CAF_ZONE;
  const after = options.afterMatchday ?? CAF_FIRST_AFTER_MATCHDAY;
  const tail = options.tailDays ?? CAF_TAIL_DAYS;
  const gap = Math.max(1, Math.floor(options.minGap ?? CAF_MIN_GAP_DAYS));

  const dated = datedDays(days);
  if (!dated.length) return Array.from({ length: rounds }, () => null);
  const byMatchday = new Map(dated.map((d) => [d.matchday, d]));
  const lastDay = dated[dated.length - 1];

  // the Super Cups come after the league: the semi-finals the night after the last matchday,
  // then every other night, so no two of them are on back-to-back days
  if (options.afterSeason) {
    return Array.from({ length: rounds }, (_, i) => sameHourDaysLater(lastDay.iso, 1 + i * gap, zone));
  }

  const eligible = dated.filter((d) => d.matchday > after);
  if (!eligible.length) return Array.from({ length: rounds }, () => null);

  const first = eligible[0].matchday;
  const lastEligible = eligible[eligible.length - 1].matchday;
  // ten league days before the end, but never before the first round
  const end = Math.max(first, Math.min(lastDay.matchday - tail, lastEligible));
  const target = (i: number) => (rounds === 1 ? first : first + ((end - first) * i) / (rounds - 1));

  const chosen: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const floor = chosen.length ? chosen[chosen.length - 1] + gap : -Infinity;
    const want = i === rounds - 1 ? end : Math.max(target(i), floor);
    let md = snapUp(eligible, Math.max(want, floor));
    if (md === null) md = lastEligible;
    // the last round is the one that must land at the end of the season, so an earlier round
    // that the gap pushed too far is pulled back to keep the final where it belongs
    if (md > end && i < rounds - 1) md = Math.max(floor, snapUp(eligible, floor) ?? md);
    if (chosen.length && md <= chosen[chosen.length - 1]) md = Math.min(lastEligible, chosen[chosen.length - 1] + gap);
    chosen.push(md);
  }

  return chosen.map((md) => byMatchday.get(md)?.iso ?? null);
}

/* ---------- when a round may be played ---------- */

export type TieGate = {
  playable: boolean;
  /** why not, in a sentence the screen can show; null when it can be played */
  reason: string | null;
  /** the round's kickoff, when it has one */
  kickoff: string | null;
};

export type TieGateInput = {
  /** the round's kickoff (ISO), or null for a room built before the calendar had dates */
  kickoff: string | null;
  /** now, in ms */
  now: number;
  /** the previous round still has a tie to be played */
  earlierRoundOpen?: boolean;
  /** the caller's club plays in a tie of this round that is still scheduled */
  inRound?: boolean;
  /** the competition's last round, for the reason text */
  final?: boolean;
};

/**
 * The three rules, in the order a manager meets them: his club has to be in the round, the
 * earlier round has to be done, and the kickoff has to have passed. Nothing else gates it.
 * A null kickoff is playable, which is what keeps the rooms that were seeded before this
 * calendar existed working.
 */
export function tieGate(input: TieGateInput): TieGate {
  const kickoff = input.kickoff ?? null;
  if (input.inRound === false) return { playable: false, reason: "Your club is not in this round.", kickoff };
  if (input.earlierRoundOpen) return { playable: false, reason: "The earlier round is still to be played.", kickoff };
  if (kickoff) {
    const at = Date.parse(kickoff);
    if (Number.isFinite(at) && at > input.now) {
      return { playable: false, reason: `Kicks off ${shortDate(kickoff)}.`, kickoff };
    }
  }
  return { playable: true, reason: null, kickoff };
}

/** "Fri 9 Jan, 7:00 PM" in Cairo, the same voice the fixture list uses. */
export function shortDate(iso: string | null, zone = CAF_ZONE): string {
  if (!iso) return "not dated yet";
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "not dated yet";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .format(new Date(at))
      .replace(",", "")
      .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
  } catch {
    return "not dated yet";
  }
}

/**
 * The same moment split the way the scoreboard needs it: the day on its own line and the clock
 * on the next, so a card stays narrow and a round header stays one line.
 */
export function shortWhen(iso: string | null, zone = CAF_ZONE): { day: string; clock: string } {
  if (!iso) return { day: "not dated yet", clock: "" };
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return { day: "not dated yet", clock: "" };
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).formatToParts(new Date(at));
    const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const suffix = pick("dayPeriod").toUpperCase();
    return {
      day: `${pick("weekday")} ${pick("day")} ${pick("month")}`,
      clock: `${pick("hour")}:${pick("minute")}${suffix ? ` ${suffix}` : ""}`,
    };
  } catch {
    return { day: "not dated yet", clock: "" };
  }
}

/**
 * The league matchday a tie is played on: the last league day whose kickoff is at or before
 * the tie's. This is the day its injuries and bans are read at, instead of the last matchday
 * of the season. Null when the tie has no date.
 */
export function leagueDayAt(days: LeagueDay[], kickoff: string | null): number | null {
  if (!kickoff) return null;
  const at = Date.parse(kickoff);
  if (!Number.isFinite(at)) return null;
  let found: number | null = null;
  for (const day of datedDays(days)) {
    if (day.at <= at) found = day.matchday;
    else break;
  }
  return found;
}
