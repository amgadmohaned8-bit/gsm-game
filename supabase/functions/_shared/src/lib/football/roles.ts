// @ts-nocheck
/**
 * Detailed positions (ST, LW, CAM, CB ...) on top of the four lines (GK, DF, MF, FW).
 *
 * A player's detailed position is worked out from his id, so it is the same on every device
 * and on the server. In a slot of his own position he plays at full strength. In another slot
 * of the same line he loses a little (a forward moving across the front three loses nothing).
 * In a slot of another line he loses the most.
 */

import type { FormationName, Player, Position } from "./squads.ts";

export type Role = "GK" | "CB" | "LB" | "RB" | "CDM" | "CM" | "CAM" | "LM" | "RM" | "LW" | "RW" | "ST";
export type Fit = "ok" | "less" | "bad";

const LINE: Record<Role, Position> = {
  GK: "GK", CB: "DF", LB: "DF", RB: "DF", CDM: "MF", CM: "MF", CAM: "MF", LM: "MF", RM: "MF", LW: "FW", RW: "FW", ST: "FW",
};

export const lineOf = (r: Role): Position => LINE[r];

function bucket(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 10;
}

/** The detailed position of a player. */
export function roleOf(p: Pick<Player, "id" | "position">): Role {
  const b = bucket(p.id);
  if (p.position === "GK") return "GK";
  if (p.position === "DF") return b < 6 ? "CB" : b < 8 ? "LB" : "RB";
  if (p.position === "MF") return b < 2 ? "CDM" : b < 4 ? "CM" : b < 6 ? "CAM" : b < 8 ? "LM" : "RM";
  return b < 5 ? "ST" : b < 8 ? "LW" : "RW";
}

const BACK4: Role[] = ["LB", "CB", "CB", "RB"];

/** The role of every slot, in lineup order (goalkeeper, defenders, midfielders, forwards; left to right). */
export const FORMATION_ROLES: Record<FormationName, Role[]> = {
  "4-3-3": ["GK", ...BACK4, "CM", "CDM", "CM", "LW", "ST", "RW"],
  "4-4-2": ["GK", ...BACK4, "LM", "CM", "CM", "RM", "ST", "ST"],
  "4-2-3-1": ["GK", ...BACK4, "LM", "CDM", "CAM", "CDM", "RM", "ST"],
  "3-5-2": ["GK", "CB", "CB", "CB", "LM", "CM", "CAM", "CM", "RM", "ST", "ST"],
  "5-3-2": ["GK", "LB", "CB", "CB", "CB", "RB", "CM", "CDM", "CM", "ST", "ST"],
  "3-4-3": ["GK", "CB", "CB", "CB", "LM", "CM", "CM", "RM", "LW", "ST", "RW"],
};

export const slotRoles = (f: FormationName): Role[] => FORMATION_ROLES[f];

/** How well a player of this role plays in this slot. */
export function roleFit(natural: Role, slot: Role): Fit {
  if (natural === slot) return "ok";
  if (LINE[natural] !== LINE[slot]) return "bad";
  return LINE[slot] === "FW" ? "ok" : "less";
}

/** Rating points lost by playing in a slot that is not the player's own. */
export function roleLoss(natural: Role, slot: Role): number {
  const f = roleFit(natural, slot);
  if (f === "ok") return 0;
  if (f === "less") return 3;
  return natural === "GK" || slot === "GK" ? 25 : 8;
}

/** Put the players of a line into the slots that suit them best (the lineup keeps its eleven; only the order changes). */
export function arrangeByRole(ids: string[], byId: Map<string, Player>, formation: FormationName): string[] {
  const slots = slotRoles(formation);
  const out: string[] = [];
  let at = 0;
  for (const g of ["GK", "DF", "MF", "FW"] as Position[]) {
    const n = slots.filter((r) => LINE[r] === g).length;
    const pool = ids.slice(at, at + n);
    at += n;
    const left = [...pool];
    const rank = (f: Fit) => (f === "ok" ? 0 : f === "less" ? 1 : 2);
    const line = slots.slice(out.length, out.length + n).map((slot) => {
      let best = 0;
      let bestRank = 9;
      left.forEach((id, i) => {
        const p = byId.get(id);
        const r = p ? rank(roleFit(roleOf(p), slot)) : 5;
        if (r < bestRank) { best = i; bestRank = r; }
      });
      return left.splice(best, 1)[0];
    });
    out.push(...line);
  }
  return out;
}
