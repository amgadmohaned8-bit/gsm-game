/**
 * A club's registration ban — the FIFA president's act 07 (القيد).
 *
 * It is a ban on the CLUB, not on a player. While it runs the club cannot
 * register new players, so every incoming signing is refused at the same gate
 * the bank's freeze already uses (canBuy, lib/football/transfers.ts). Nobody is
 * left out of a matchday squad because of it, and selling players stays allowed.
 *
 * Its length is counted in matches, the way the panel's «عدد المباريات» reads: a
 * ban of N matches starts at the matchday it was issued at and ends N matchdays
 * later, and it runs on into the next season if the season ends first.
 *
 * The row lives in president_actions (supabase/053_president.sql): an act of
 * 'suspend' with a club and no player, matches = the number of matches, and a
 * later 'lift' with the same shape ends it. A row that names a player is the old
 * player-level form and is ignored here.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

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

/** The season a day falls in, as "2026-2027". */
export function seasonOfDay(day: number): string {
  const start = Math.floor(day / SEASON_DAYS);
  return `${start}-${start + 1}`;
}

/** The matchday a day is. */
export function matchdayOfDay(day: number): number {
  return (day % SEASON_DAYS) + 1;
}

export type ClubBan = {
  clubId: string;
  /** how many matches the ban covers */
  matches: number;
  /** the season and matchday the ban was issued at */
  season: string;
  matchday: number;
  /** first and last day of the ban, on the scale dayOf() works in */
  fromDay: number;
  toDay: number;
  reason: string;
  createdAt: string;
  /** the president lifted it before its last matchday */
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
    const matches = Math.max(1, Math.round(Number(row.matches) || 1));
    const ban: ClubBan = {
      clubId: row.club_id,
      matches,
      season: row.season,
      matchday: Math.max(1, Math.min(SEASON_DAYS, Math.round(Number(row.matchday) || 1))),
      fromDay,
      toDay: fromDay + matches - 1,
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
          !!b && typeof b.clubId === "string" && Number.isFinite(b.toDay) && typeof b.matches === "number"
      )
    : [];
}

/** The ban in force on this club at this matchday, or null. A ban starts the day it
 *  is issued, so only its last matchday can end it. */
export function clubBanOn(clubId: string, season: string, matchday: number | null): ClubBan | null {
  const day = dayOf(season, matchday);
  return registry.find((b) => b.clubId === clubId && !b.lifted && day <= b.toDay) ?? null;
}

/** "مباراة واحدة" / "مباراتان" / "3 مباريات" — the panel says the count the way Arabic does. */
export function matchesLabel(n: number): string {
  if (n === 1) return "مباراة واحدة";
  if (n === 2) return "مباراتان";
  if (n <= 10) return `${n} مباريات`;
  return `${n} مباراة`;
}

/** The last matchday a ban covers, as the panel writes it: «الجولة 22». */
export function banEndText(ban: ClubBan, season: string): string {
  const md = matchdayOfDay(ban.toDay);
  return seasonOfDay(ban.toDay) === season ? `الجولة ${md}` : `الجولة ${md} من الموسم القادم`;
}

/** Why this club cannot sign right now, or null. The same sentence the bank's
 *  freeze puts in canBuy(). */
export function clubRegistrationBan(clubId: string, season: string, matchday: number | null): string | null {
  const ban = clubBanOn(clubId, season, matchday);
  if (!ban) return null;
  const end = matchdayOfDay(ban.toDay);
  const later = seasonOfDay(ban.toDay) !== season ? ", next season" : "";
  return `The federation has suspended this club's registration: no new signings for ${ban.matches} match${ban.matches === 1 ? "" : "es"} (until matchday ${end}${later}). Selling players is still allowed.`;
}
