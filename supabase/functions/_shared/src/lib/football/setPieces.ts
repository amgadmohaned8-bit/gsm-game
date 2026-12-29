// @ts-nocheck
/**
 * Who takes a set piece when the manager has not named anyone.
 *
 * A job left empty used to mean nobody: the free kicks and the corners were simply never taken,
 * so a manager who never opened the specialists screen lost every set piece his side won. The
 * match now falls back to the best man for the job out of the eleven actually fielded, and a job
 * the manager did hand out still wins over this default.
 *
 * The game keeps one rating per player, not a set-piece rating, so "the best man for the job" is
 * his overall rating with the men whose position suits the job lifted a little: a midfielder for
 * the delivery, a forward for the spot kick. Ties are broken by name and then by id, so the same
 * eleven always gives the same taker on every device and on the server.
 */

import type { Player } from "./squads.ts";

export type SetPieceJob = "penalty" | "freeKick" | "corner";

/** What each position adds to his overall rating at each job. A keeper takes none of them. */
const LIFT: Record<SetPieceJob, Partial<Record<Player["position"], number>>> = {
  penalty: { FW: 2, MF: 1.5, DF: 0 },
  freeKick: { MF: 2.5, FW: 2, DF: 0.5 },
  corner: { MF: 3, DF: 1, FW: 0.5 },
};

/** The man who takes the job out of this eleven: the best of them at it, or undefined for an eleven with no outfield player. */
export function defaultSpecialist(eleven: Player[], job: SetPieceJob): Player | undefined {
  const lift = LIFT[job];
  const best = eleven
    .filter((p) => p.position !== "GK")
    .map((p) => ({ p, score: p.rating + (lift[p.position] ?? 0) }))
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name) || a.p.id.localeCompare(b.p.id))[0];
  return best?.p;
}
