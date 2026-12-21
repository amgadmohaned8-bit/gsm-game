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

import type { Player } from "@/lib/football/squads";

import { nowMs } from "@/lib/serverTime";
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

/** Rating gained by one training session. */
export function sessionGain(age: number) {
  if (age <= 19) return 1;
  if (age <= 21) return 0.75;
  if (age <= 24) return 0.4;
  if (age <= 28) return 0.2;
  if (age <= 31) return 0.1;
  return 0.05;
}

/**
 * There is no limit per season any more: a player keeps improving up to his own ceiling.
 * What he can take depends on his age, through sessionGain (the young gain a lot per session, the old almost nothing).
 */
export function seasonCap(_age: number) {
  return 1000;
}

/**
 * The ceiling a player can reach.
 *
 * Worked out from his id the way every other seeded value in the game is, so it is the same for
 * every manager of a shared league and nothing has to be stored or migrated. Most players are a
 * few points from where the data puts them, some have ten or more to find, and a small number are
 * genuine gems. A man near the end of his career has less of it left than a boy.
 *
 * The ceiling is measured from the rating the data gives him, not from the rating he has today, so
 * training can never push it up with him. It never sits below a rating he already holds: it stops
 * training, it does not take a point away from anybody.
 */
export function potentialOf(p: Player): number {
  const base = p.baseRating ?? p.rating;
  const u = unit(`${p.id}|potential`);
  const head =
    u < 0.55 ? 2 + Math.round((u / 0.55) * 2) // 2-4, most players
      : u < 0.86 ? 5 + Math.round(((u - 0.55) / 0.31) * 4) // 5-9
        : u < 0.96 ? 10 + Math.round(((u - 0.86) / 0.1) * 4) // 10-14
          : 15 + Math.round(((u - 0.96) / 0.04) * 7); // 15-22, the gems
  const room = p.age <= 20 ? 1 : p.age <= 23 ? 0.85 : p.age <= 26 ? 0.65 : p.age <= 29 ? 0.45 : 0.25;
  return Math.max(base, Math.min(MAX_RATING, base + Math.round(head * room)));
}

/** The highest rating he can hold: his ceiling, and never below the rating he already has. */
export function ceilingOf(p: Player): number {
  return Math.max(potentialOf(p), p.rating);
}

/** How many points of training he still has room for, from the rating he has now. */
export function roomToGrow(p: Player): number {
  return Math.max(0, ceilingOf(p) - p.rating);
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
  /* Training stops at his ceiling. Ageing does not: a point he has already earned by getting older
     is his, so the ceiling can only hold back what training would add, never take a point away. */
  const aged = rating;
  const ceiling = Math.max(aged, potentialOf({ ...p, age: p.age + years }));
  // a point is added only when the training adds up to a whole one (the green bar fills)
  rating = Math.max(45, Math.min(MAX_RATING, Math.min(ceiling, Math.floor(aged + gain + 1e-6))));
  return { ...p, age: p.age + years, rating, baseRating: p.baseRating ?? p.rating };
}
