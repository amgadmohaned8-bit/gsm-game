// @ts-nocheck
/**
 * Player development.
 *
 * Every new season players get a year older: the young improve, the players
 * past thirty lose a little. On top of that a manager can train three players
 * a session. Training builds the young up several times faster than the old, and a
 * player cannot gain more than a cap per season.
 *
 * Nothing is stored for ageing: it is worked out from the season, so every
 * manager of a shared league sees the same ratings.
 */

import type { Player } from "./squads.ts";

import { nowMs } from "../serverTime.ts";
export const FIRST_YEAR = 2026;
export const SLOTS = 4;
/** a session of up to three players takes this long to finish; the gains count once it is done */
export const TRAIN_HOURS = 8;
export const TRAIN_MS = TRAIN_HOURS * 3600_000;
export const MAX_RATING = 99;

export type TrainingRow = { season: string; matchday: number; player_id: string; gain: number; created_at?: string; league_id?: string | null };

/** When this session finishes (null for old rows without a time: they are done). */
export function finishesAt(r: TrainingRow): number | null {
  if (!r.created_at) return null;
  const t = Date.parse(r.created_at);
  return Number.isFinite(t) ? t + TRAIN_MS : null;
}

export function startYear(season: string) {
  const y = parseInt(season.split("-")[0], 10);
  return Number.isFinite(y) ? y : FIRST_YEAR;
}

function unit(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^= h >>> 16) >>> 0) / 4294967296;
}

/** Expected change in one year for a player of this age. */
function yearly(age: number) {
  if (age <= 19) return 3.2;
  if (age <= 21) return 2.4;
  if (age <= 23) return 1.4;
  if (age <= 25) return 0.5;
  if (age <= 28) return 0;
  if (age <= 30) return -0.8;
  if (age <= 32) return -1.8;
  if (age <= 34) return -2.6;
  return -3.4;
}

/** Where a player's career points: rising, in his prime or declining. */
export function phase(age: number): "rising" | "prime" | "declining" {
  return age <= 23 ? "rising" : age <= 29 ? "prime" : "declining";
}

/**
 * Rating gained by one training session.
 *
 * Two things decide it. The higher he already is, the less a session can add: a session is worth
 * its full amount while he is 50 or under, and falls in a straight line to almost nothing at 99.
 * And the older he is, the less he takes from a session: a 19-year-old gains several times what a
 * 33-year-old does.
 *
 * There is no ceiling and no stop: any player can reach 99. It just takes a young one several
 * seasons of training, and an older one far longer than he has left.
 */
export function sessionGain(age: number, rating: number) {
  const head = MAX_RATING - rating;
  if (head <= 0) return 0;
  const room = Math.min(1, head / 49); // full sessions until he is 50, then a little less each point
  const rate =
    age <= 19 ? 0.22 : age <= 21 ? 0.19 : age <= 23 ? 0.16 : age <= 25 ? 0.13
      : age <= 27 ? 0.1 : age <= 29 ? 0.08 : age <= 31 ? 0.06 : age <= 33 ? 0.04 : 0.03;
  // a session always leaves a trace: the last points take a hundred sessions, not forever
  return Math.max(0.01, Math.round(rate * room * 100) / 100);
}

/**
 * There is no limit per season: a player keeps improving towards 99 for as long as he is trained.
 * What he can take depends on his rating and his age, through sessionGain.
 */
export function seasonCap(_age: number) {
  return 1000;
}

/** How far a player is towards his next rating point (0 to 1), from his training total. */
export function progressOf(total: number) {
  const t = Math.max(0, total) + 1e-6;
  return Math.min(0.999, t - Math.floor(t));
}

/** Total training gain per player, counting rows up to that matchday of that season. */
export function gainsAt(rows: TrainingRow[], season: string, matchday: number, players?: Player[]) {
  const ageOf = new Map((players ?? []).map((p) => [p.id, p.age]));
  const perSeason = new Map<string, number>();
  const now = nowMs();
  for (const r of rows) {
    const end = finishesAt(r);
    if (end !== null && end > now) continue; // still training: no gain yet
    const earlier = r.season < season;
    if (!earlier && !(r.season === season && r.matchday <= matchday)) continue;
    const k = `${r.season}|${r.player_id}`;
    perSeason.set(k, (perSeason.get(k) ?? 0) + Number(r.gain));
  }
  const out: Record<string, number> = {};
  for (const [k, v] of perSeason) {
    const id = k.slice(k.indexOf("|") + 1);
    // a high coach level raises the cap; the training page keeps lower levels under it
    out[id] = (out[id] ?? 0) + Math.min(v, seasonCap(ageOf.get(id) ?? 24) * 1.4);
  }
  return out;
}

/** The player as he is in that season, with his training gains. */
export function evolve(p: Player, season: string, gain = 0): Player {
  const years = season ? Math.max(0, startYear(season) - FIRST_YEAR) : 0;
  let rating = p.rating;
  for (let y = 0; y < years; y++) {
    const age = p.age + y;
    const noise = (unit(`${p.id}|${FIRST_YEAR + y}|dev`) - 0.5) * 2; // -1 .. 1
    rating += Math.round(yearly(age) + noise * 1.1);
  }
  // a point is added only when the training adds up to a whole one (the green bar fills)
  rating = Math.max(45, Math.min(MAX_RATING, Math.floor(rating + gain + 1e-6)));
  if (rating === p.rating && years === 0) return p;
  return { ...p, age: p.age + years, rating };
}
