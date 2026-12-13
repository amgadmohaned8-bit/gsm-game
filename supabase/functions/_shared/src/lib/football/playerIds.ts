// @ts-nocheck
/**
 * The player id ledger.
 *
 * Player ids used to be the line number of the player in his catalog block, so inserting one
 * line silently renamed every player after it in every career that held an old id. The frozen
 * file (playerIds.frozen.ts) records what each id means, and the builders below read it instead
 * of computing an index. A catalog line that no longer matches its frozen id throws here rather
 * than renaming anybody, and a new line must carry an explicit `#id` token.
 */
import { FROZEN_IDS } from "./playerIds.frozen.ts";

export type FrozenPlayer = {
  id: string;
  index: number;
  club: string;
  name: string;
  position: string;
  age: number;
  rating: number;
  origin: string;
};

const byId = new Map<string, FrozenPlayer>();
const bySlot = new Map<string, FrozenPlayer>();

for (const line of FROZEN_IDS.trim().split("\n")) {
  if (!line) continue;
  const [id, name, position, age, rating, origin] = line.split("|");
  const cut = id.lastIndexOf("-");
  const club = id.startsWith("mk-") ? "market" : id.slice(0, cut);
  const index = Number(id.slice(cut + 1));
  const row: FrozenPlayer = {
    id,
    index,
    club,
    name,
    position,
    age: Number(age),
    rating: Number(rating),
    origin: origin || "",
  };
  if (byId.has(id)) throw new Error(`Duplicate frozen id ${id}`);
  byId.set(id, row);
  const slot = `${club}|${index}`;
  if (bySlot.has(slot)) throw new Error(`Two frozen ids at ${slot}: ${bySlot.get(slot)!.id} and ${id}`);
  bySlot.set(slot, row);
}

export const FROZEN_COUNT = byId.size;

/** The player an id means, or null when nothing has ever held it. */
export const frozenPlayer = (id: string): FrozenPlayer | null => byId.get(id) ?? null;

const explicit = (token?: string) => (token && token.startsWith("#") ? token.slice(1) : null);

/**
 * The id for one catalog line. `token` is the optional `#id` the line carries.
 * Throws with both names when the line does not match the frozen record.
 */
export function frozenIdFor(club: string, index: number, name: string, token?: string): string {
  const given = explicit(token);
  if (given) {
    const held = byId.get(given);
    if (held && held.name !== name) {
      throw new Error(`Id ${given} already belongs to ${held.name}, not ${name}`);
    }
    return given;
  }
  const row = bySlot.get(`${club}|${index}`);
  if (!row) {
    throw new Error(
      `No frozen id for ${club} line ${index} ("${name}"). A new catalog line must carry an explicit #id.`
    );
  }
  if (row.name !== name) {
    throw new Error(
      `Id ${row.id} is "${row.name}" at ${club} line ${index}, but that line now reads "${name}". ` +
        `Put the old line back, or give the new line an explicit #id.`
    );
  }
  return row.id;
}
