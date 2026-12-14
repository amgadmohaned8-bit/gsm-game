// @ts-nocheck
/**
 * Injuries and suspensions.
 *
 * Whether a player is out in a given matchday is a pure function of the
 * league, season and player, so everybody in a shared league sees the same
 * injury list and the scorers of an old match can be worked out again.
 */

import { bestEleven, squadOf, type Player } from "./squads.ts";
import { pushPref } from "../prefsSync.ts";

export type Absence = { kind: "injury" | "ban"; from: number; to: number; label: string };

/* ---------- bans the FIFA president issued ----------
   A registration suspension means one thing: the player cannot be named in the
   matchday squad while it runs. This registry is filled once per session from
   supabase/053_president.sql (see components/PresidentBans.tsx) and read by
   absenceOn, which is the one place the squad, the lineup and the match result
   all ask who is available. */
export type PresidentBan = { playerId: string; from: number; to: number; label: string };
let presidentBans: PresidentBan[] = [];

export function setPresidentBans(list: PresidentBan[]) {
  // a row that cannot be read must not make every player's availability throw: it is
  // dropped, and the rest of the registry still bans who it should
  presidentBans = Array.isArray(list)
    ? list
        .filter((b): b is PresidentBan => !!b && typeof b.playerId === "string" && typeof b.from === "number" && typeof b.to === "number")
        .map((b) => ({ ...b, label: typeof b.label === "string" && b.label.trim() ? b.label : "إيقاف قيد من الاتحاد" }))
    : [];
}

export function presidentBanOn(playerId: string, matchday: number): PresidentBan | null {
  return presidentBans.find((b) => b.playerId === playerId && matchday >= b.from && matchday <= b.to) ?? null;
}

const INJURY = 0.015;
const BAN = 0; // bans now come from real cards (see recordCards)
const SCALE = 2.5;
const MAX_BONUS = 10;
const LAST_DAY = 38;
const LABELS = ["Hamstring strain", "Ankle sprain", "Knee knock", "Muscle strain", "Groin strain", "Calf injury"];

function hash(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
const unit = (text: string) => hash(text) / 4294967296;

const cache = new Map<string, Absence[]>();

/** Every spell out of the team this season for one player. */
export function absences(key: string, season: string, playerId: string): Absence[] {
  const k = `${key}|${season}|${playerId}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const list: Absence[] = [];
  let md = 1;
  while (md <= LAST_DAY) {
    const r = unit(`${k}|${md}`);
    if (r < INJURY) {
      const len = 1 + Math.floor(unit(`${k}|${md}|len`) * 6);
      const label = LABELS[Math.floor(unit(`${k}|${md}|what`) * LABELS.length)];
      list.push({ kind: "injury", from: md + 1, to: md + len, label });
      md += len + 1;
    } else if (r < INJURY + BAN) {
      list.push({ kind: "ban", from: md + 1, to: md + 1, label: "Red card ban" });
      md += 2;
    } else md += 1;
  }
  cache.set(k, list);
  return list;
}

/* ---------- cards the manager's own players really got ---------- */

type Card = { id: string; season: string; matchday: number; kind: "red" | "yellow" };
const DISCIPLINE = "gsm-discipline";
export const YELLOWS_FOR_BAN = 5;

/** Cards read from the room and handed in before a match is simulated (the server has no browser storage). */
let injectedCards: Card[] | null = null;

export function setDisciplineCards(list: Card[] | null) {
  injectedCards = Array.isArray(list) ? list : null;
}

function readCards(): Card[] {
  try {
    if (injectedCards) return injectedCards;
    if (typeof localStorage === "undefined") return [];
    const raw = JSON.parse(localStorage.getItem(DISCIPLINE) ?? "[]");
    if (!Array.isArray(raw)) return [];
    // one unreadable entry must not cost the rest of the season's cards
    return raw.filter(
      (c): c is Card =>
        !!c &&
        typeof c === "object" &&
        typeof (c as Card).id === "string" &&
        typeof (c as Card).season === "string" &&
        typeof (c as Card).matchday === "number" &&
        ((c as Card).kind === "red" || (c as Card).kind === "yellow")
    );
  } catch {
    return [];
  }
}

/** Matchdays a player misses because of cards: the match after a red, and after every fifth yellow of the season. */
function banDays(playerId: string, season: string): number[] {
  const cards = readCards().filter((c) => c.id === playerId && c.season === season).sort((a, b) => a.matchday - b.matchday);
  const days: number[] = [];
  let yellows = 0;
  for (const c of cards) {
    if (c.kind === "red") days.push(c.matchday + 1);
    else if (++yellows % YELLOWS_FOR_BAN === 0) days.push(c.matchday + 1);
  }
  return days;
}

/** Yellow cards a player has this season (for the squad list). */
export const yellowsOf = (playerId: string, season: string) => readCards().filter((c) => c.id === playerId && c.season === season && c.kind === "yellow").length;

/**
 * Called once a match of the manager's club is played: its cards become real.
 * A sent-off player misses the next match; the fifth yellow of a season is a ban too.
 */
export function recordCards(season: string, matchday: number, cards: { playerId?: string; card?: "yellow" | "red" }[]) {
  try {
    const all = readCards();
    for (const c of cards) {
      if (!c.playerId || !c.card) continue;
      if (all.some((x) => x.id === c.playerId && x.season === season && x.matchday === matchday)) continue; // already counted
      all.push({ id: c.playerId, season, matchday, kind: c.card });
    }
    localStorage.setItem(DISCIPLINE, JSON.stringify(all.slice(-400)));
    pushPref(DISCIPLINE);
  } catch {
    /* the cards just do not carry over */
  }
}

const warned = new Set<string>();

export function absenceOn(key: string, season: string, playerId: string, matchday: number): Absence | null {
  try {
    const ban = presidentBanOn(playerId, matchday);
    if (ban) return { kind: "ban", from: matchday, to: matchday, label: ban.label };
    if (banDays(playerId, season).includes(matchday)) {
      const red = readCards().some((c) => c.id === playerId && c.season === season && c.kind === "red" && c.matchday + 1 === matchday);
      return { kind: "ban", from: matchday, to: matchday, label: red ? "Red card ban" : `Yellow card ban (${YELLOWS_FOR_BAN} yellows)` };
    }
    return absences(key, season, playerId).find((a) => matchday >= a.from && matchday <= a.to) ?? null;
  } catch (error) {
    // availability is a decoration on a screen and a rule on the pitch, so a surprise here
    // is said out loud once and then treated as "nothing known" rather than taking a page down
    const message = error instanceof Error ? error.message : String(error);
    if (!warned.has(message)) {
      warned.add(message);
      console.warn("availability: could not work out an absence:", error);
    }
    return null;
  }
}

/** Players who can play that matchday. Always leaves a goalkeeper and enough outfield players. */
export function availableSquad(squad: Player[], key: string, season: string, matchday: number): Player[] {
  const ok = squad.filter((p) => !absenceOn(key, season, p.id, matchday));
  if (ok.length < 14) return squad;
  if (!ok.some((p) => p.position === "GK")) {
    const gk = squad.filter((p) => p.position === "GK").sort((a, b) => b.rating - a.rating)[0];
    if (gk) ok.push(gk);
  }
  return ok;
}

/** Rating points a club loses (or keeps) with today's injuries, against its starting eleven. */
export function injuryBonus(clubId: string, squad: Player[], key: string, season: string, matchday: number) {
  const start = bestEleven(squadOf(clubId), "4-3-3");
  const now = bestEleven(availableSquad(squad.length ? squad : squadOf(clubId), key, season, matchday), "4-3-3");
  if (!start.length || !now.length) return 0;
  const avg = (l: Player[]) => l.reduce((s, p) => s + p.rating, 0) / l.length;
  const raw = (avg(now) - avg(start)) * SCALE;
  return Math.max(-MAX_BONUS, Math.min(MAX_BONUS, Math.round(raw * 10) / 10));
}
