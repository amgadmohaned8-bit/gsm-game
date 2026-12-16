/**
 * A club's registration ban — the FIFA president's act 07 (القيد).
 *
 * It is a ban on the CLUB, not on a player. While it runs the club cannot
 * register new players, so every incoming signing is refused at the same gate
 * the bank's freeze already uses (canBuy, lib/football/transfers.ts). Nobody is
 * left out of a matchday squad because of it, and selling players stays allowed.
 *
 * The game keeps the transfer window open all season (supabase/028), so a ban is
 * counted in the season's two registration windows instead of calendar dates:
 * the first runs to matchday 19, the second to matchday 38. A ban covers the
 * window it was issued in, plus the next one when the president says two.
 *
 * The row lives in president_actions (supabase/053_president.sql): an act of
 * 'suspend' with a club and no player, matches = the number of windows, and a
 * later 'lift' with the same shape ends it. A row that names a player is the old
 * player-level form and is ignored here.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/** last matchday of each registration window of a season */
export const WINDOW_ENDS = [19, 38] as const;
export const SEASON_DAYS = 38;

/** "2026-2027" -> 2026. Every day of the game is one number, so a ban can run
 *  past the end of its season without arithmetic tricks. */
export function seasonStartYear(season: string | null | undefined): number {
  const m = /^(\d{4})/.exec((season ?? "").trim());
  return m ? Number(m[1]) : 2026;
}

/** One matchday of one season, as a day on a scale that runs across seasons. */
export function dayOf(season: string | null | undefined, matchday: number | null | undefined): number {
  const md = Math.max(1, Math.min(SEASON_DAYS, Math.round(Number(matchday) || 1)));
  return seasonStartYear(season) * SEASON_DAYS + md - 1;
}

/** Which registration window a day falls in, counted from the first window of the
 *  first season: 0 and 1 are this season's two windows, 2 is next season's first. */
export function windowIndex(day: number): number {
  const start = Math.floor(day / SEASON_DAYS);
  const local = day - start * SEASON_DAYS;
  return start * 2 + (local <= WINDOW_ENDS[0] - 1 ? 0 : 1);
}

/** The last day of that window. */
export function windowEndDay(index: number): number {
  const season = Math.floor(index / 2);
  return season * SEASON_DAYS + WINDOW_ENDS[index % 2] - 1;
}

/** The last day a ban covers: the window it was issued in, plus the ones after it. */
export function banEndDay(fromDay: number, windows: number): number {
  const n = Math.max(1, Math.min(2, Math.round(windows) || 1));
  return windowEndDay(windowIndex(fromDay) + n - 1);
}

export type ClubBan = {
  clubId: string;
  /** how many registration windows the ban covers: 1 or 2 */
  windows: number;
  /** the season and matchday the ban was issued at */
  season: string;
  matchday: number;
  /** first and last day of the ban, on the scale dayOf() works in */
  fromDay: number;
  toDay: number;
  reason: string;
  createdAt: string;
  /** the president lifted it before its last day */
  lifted: boolean;
};

/** One president_actions row, as the register returns it. */
export type ClubBanRow = {
  act: string;
  club_id: string | null;
  player_id: string | null;
  matches: number | null;
  reason: string | null;
  season: string;
  matchday: number | null;
  created_at: string;
};

/** The club bans in a register, newest decision per club winning. */
export function buildClubBans(rows: ClubBanRow[]): ClubBan[] {
  const bans: ClubBan[] = [];
  const byClub = new Map<string, ClubBan>();
  const ordered = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const row of ordered) {
    // a row that names a player is the old player-level act: not a club ban
    if (!row.club_id || row.player_id) continue;
    if (row.act === "lift") {
      const open = byClub.get(row.club_id);
      if (open) open.lifted = true;
      continue;
    }
    if (row.act !== "suspend") continue;
    const fromDay = dayOf(row.season, row.matchday);
    const windows = Math.max(1, Math.min(2, Math.round(Number(row.matches) || 1)));
    const ban: ClubBan = {
      clubId: row.club_id,
      windows,
      season: row.season,
      matchday: Math.max(1, Math.min(SEASON_DAYS, Math.round(Number(row.matchday) || 1))),
      fromDay,
      toDay: banEndDay(fromDay, windows),
      reason: (row.reason ?? "").trim(),
      createdAt: row.created_at,
      lifted: false,
    };
    byClub.set(row.club_id, ban);
    bans.push(ban);
  }
  return bans;
}

/** Every club ban of one league, as the game's own screens read it. */
export async function loadClubBans(client: SupabaseClient, roomId: string): Promise<ClubBan[]> {
  const { data, error } = await client
    .from("president_actions")
    .select("act, club_id, player_id, matches, reason, season, matchday, created_at")
    .eq("room_id", roomId)
    .in("act", ["suspend", "lift"])
    .order("created_at", { ascending: true });
  if (error) return [];
  return buildClubBans((data ?? []) as ClubBanRow[]);
}

/* ---------- what the game asks ---------- */

/** Filled once per session by components/RegistrationBans.tsx. */
let registry: ClubBan[] = [];

export function setClubBans(list: ClubBan[] | null) {
  // a row that cannot be read must not block a club for ever: it is dropped and
  // the rest of the register still speaks
  registry = Array.isArray(list)
    ? list.filter(
        (b): b is ClubBan =>
          !!b && typeof b.clubId === "string" && Number.isFinite(b.toDay) && typeof b.windows === "number"
      )
    : [];
}

/** The ban in force on this club at this matchday, or null. */
export function clubBanOn(clubId: string, season: string, matchday: number | null): ClubBan | null {
  const day = dayOf(season, matchday);
  return registry.find((b) => b.clubId === clubId && !b.lifted && day <= b.toDay) ?? null;
}

/** Which registration window a ban ends in, in the words the panel uses. */
export function windowName(index: number): string {
  return index % 2 === 0 ? "مرحلة القيد الأولى" : "مرحلة القيد الثانية";
}

/** "نهاية مرحلة القيد الثانية" — and the season when it runs past this one. */
export function banEndLabel(ban: ClubBan, season: string): string {
  const index = windowIndex(ban.toDay);
  const label = windowName(index);
  // windowIndex() counts two windows per season, so half of it is the season
  return Math.floor(index / 2) === seasonStartYear(season) ? `نهاية ${label}` : `نهاية ${label} من الموسم القادم`;
}

/** The matchday the ban's last day is, for the panel's one-line summary. */
export function banEndMatchday(ban: ClubBan): number {
  return (ban.toDay % SEASON_DAYS) + 1;
}

export function windowsLabel(windows: number): string {
  return windows >= 2 ? "مرحلتان" : "مرحلة واحدة";
}

/** Why this club cannot sign right now, or null. The same sentence the bank's
 *  freeze puts in canBuy(). */
export function clubRegistrationBan(clubId: string, season: string, matchday: number | null): string | null {
  const ban = clubBanOn(clubId, season, matchday);
  if (!ban) return null;
  return `The federation has suspended this club's registration: no new signings until the end of registration window ${(windowIndex(ban.toDay) % 2) + 1}. Selling players is still allowed.`;
}
