/**
 * The academy.
 *
 * Every club brings three young players through each season and keeps the last
 * six of them, so a squad that loses men to contracts refills itself instead of
 * thinning out season after season. Nothing is stored: a player is generated
 * from his club and the season he came through, so the same player is the same
 * player every time a squad is built, on every screen and for every manager.
 *
 * The names are ours, not real players: they are the club's youth, and the file
 * says so. Positions, ages and ratings are generated; the bands follow the
 * club's level so a small club's academy does not produce a title side.
 */

import { FIRST_YEAR, startYear } from "@/lib/football/development";
import { getTier } from "@/lib/football/finance";
import { leagueOfClub } from "@/lib/football/leagueClubs";
import type { Player, Position } from "@/lib/football/squads";

/** three a season, the last six kept */
export const INTAKE_PER_SEASON = 3;
export const ACADEMY_KEPT = 6;
/** a squad this size needs nobody from the academy */
export const INTAKE_MAX_SQUAD = 26;

/** rating band by the club's level */
const BANDS: Record<string, [number, number]> = { elite: [56, 64], mid: [50, 58], small: [44, 52] };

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

const FIRST_NAMES = ["Ahmed", "Mohamed", "Omar", "Youssef", "Karim", "Mostafa", "Ali", "Hassan", "Mahmoud", "Ibrahim", "Ziad", "Amr", "Hossam", "Tarek", "Sherif", "Nour", "Fady", "Adham", "Seif", "Ramy"];
const FAMILY_NAMES = ["El Sayed", "Abdel Rahman", "Fathy", "Kamal", "El Shenawy", "Hegazy", "Gaber", "Mansour", "El Alfy", "Ragab", "Sabry", "Zaki", "Hamdy", "Farouk", "Yassin", "Tawfik", "Emara", "El Deeb", "Sobhy", "Nabil"];

const NATIONS: Record<string, string> = {
  "egyptian-premier-league": "Egypt",
  "premier-league": "England",
  "la-liga": "Spain",
  "serie-a": "Italy",
};

/** GK every third season, then the outfield places */
const SHAPE: Position[][] = [
  ["GK", "DF", "FW"],
  ["DF", "MF", "FW"],
  ["MF", "DF", "FW"],
];

/** the season he came through, read back out of his id */
export function youthArrivalYear(id: string): number | null {
  if (!id.startsWith("youth-")) return null;
  const parts = id.split("-");
  const year = Number(parts[parts.length - 2]);
  return Number.isFinite(year) ? year : null;
}

/**
 * The academy players a club still has in the season being played: this
 * season's three and last season's three, older by a year and a little better.
 */
export function youthOf(clubId: string, season: string): Player[] {
  const now = startYear(season);
  const tier = getTier(clubId);
  const band = BANDS[tier] ?? BANDS.small;
  const nation = NATIONS[leagueOfClub(clubId)] ?? "Egypt";
  const out: Player[] = [];

  for (let back = 0; back < Math.ceil(ACADEMY_KEPT / INTAKE_PER_SEASON); back++) {
    const year = now - back;
    if (year < FIRST_YEAR) continue;
    const shape = SHAPE[((year - FIRST_YEAR) % SHAPE.length + SHAPE.length) % SHAPE.length];
    for (let i = 0; i < INTAKE_PER_SEASON; i++) {
      const id = `youth-${clubId}-${year}-${i}`;
      const seed = unit(id);
      const talent = unit(`${id}|talent`) > 0.875 ? 6 : 0; // one in eight is the one the club talks about
      const ageAtIntake = 17 + (i % 3);
      const age = ageAtIntake + back;
      // a young player grows a point a season until he is 21, then stands still
      const grown = Math.max(0, Math.min(21, age) - ageAtIntake);
      const rating = Math.round(band[0] + seed * (band[1] - band[0])) + talent + grown;
      out.push({
        id,
        club: clubId,
        number: null,
        name: `${FIRST_NAMES[Math.floor(unit(`${id}|first`) * FIRST_NAMES.length)]} ${FAMILY_NAMES[Math.floor(unit(`${id}|last`) * FAMILY_NAMES.length)]}`,
        position: shape[i],
        nationality: nation,
        age,
        rating: Math.max(40, Math.min(80, rating)),
      });
    }
  }

  return out;
}
