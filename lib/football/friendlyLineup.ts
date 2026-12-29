/**
 * Can this manager play a friendly?
 *
 * The friendlies screen used to refuse a tap unless this browser held a saved lineup whose every
 * starter was still in today's squad. A career that has never been to the Lineups screen holds no
 * such row: that screen shows the best eleven, the league match plays it, the server plays it, and
 * the dashboard plays it too. So a brand-new career could not play a single friendly, and the
 * refusal said "save a starting eleven" to a manager the game already had an eleven for.
 *
 * What a friendly needs is an eleven, not a saved file. A saved one plays the way the match fields
 * it: his own starters, with the slots of anyone who has left the club filled from today's squad.
 * With nothing saved, the best eleven the Lineups screen shows is the eleven that plays. Only a
 * squad that cannot put eleven players on the pitch has nothing to play with.
 *
 * Pure: no database, no clock. tests/friendly-lineup-guard.test.mjs runs it with node.
 */

import { bestEleven, formations, type Player } from "@/lib/football/squads";
import { savedEleven } from "@/lib/football/strength";

export type SavedLineup = { formation: string; starters: string[] };

/** A saved lineup the game can read: a formation it knows and eleven different players. */
export function savedLineupRow(saved: unknown): SavedLineup | null {
  const row = saved as { formation?: unknown; starters?: unknown } | null;
  if (!row || typeof row.formation !== "string" || !Object.hasOwn(formations, row.formation)) return null;
  if (!Array.isArray(row.starters) || row.starters.length !== 11) return null;
  if (!row.starters.every((id) => typeof id === "string" && !!id)) return null;
  if (new Set(row.starters).size !== 11) return null;
  return { formation: row.formation, starters: row.starters as string[] };
}

export type FriendlyEleven =
  | { ok: true; formation: string; starters: string[]; saved: boolean }
  | { ok: false; reason: "short-squad" };

/** The eleven a friendly fields, or why the club cannot field one. */
export function friendlyEleven(squad: Player[], saved: unknown): FriendlyEleven {
  const row = savedLineupRow(saved);
  if (row) {
    const picked = savedEleven(row, squad);
    if (picked && picked.starters.length === 11) {
      return { ok: true, formation: picked.formation, starters: picked.starters.map((p) => p.id), saved: true };
    }
  }
  const best = bestEleven(squad, "4-3-3");
  if (best.length === 11) return { ok: true, formation: "4-3-3", starters: best.map((p) => p.id), saved: false };
  return { ok: false, reason: "short-squad" };
}
