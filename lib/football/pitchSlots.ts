/**
 * Where each slot of a formation stands, in the order the roles come in
 * (goalkeeper, defenders, midfielders, forwards), for a side attacking right:
 * x runs goal to goal (0-105), y across the pitch (0-68).
 *
 * It is data, and only data: the pitch that draws twenty-two men and the theatre that
 * moves them both read it here, so a formation stands in the same place in both.
 */
import type { FormationName } from "@/lib/football/squads";

export const SLOTS: Record<FormationName, [number, number][]> = {
  "4-3-3": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [34, 47], [30, 34], [34, 21], [44, 53], [46, 34], [44, 15]],
  "4-4-2": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [35, 55], [32, 43], [32, 25], [35, 13], [46, 42], [46, 26]],
  "4-2-3-1": [[6, 34], [20, 56], [17, 43], [17, 25], [20, 12], [37, 53], [30, 41], [41, 34], [30, 27], [37, 15], [47, 34]],
  "3-5-2": [[6, 34], [17, 46], [15, 34], [17, 22], [33, 55], [32, 43], [38, 34], [32, 25], [33, 13], [46, 42], [46, 26]],
  "5-3-2": [[6, 34], [20, 56], [17, 45], [15, 34], [17, 23], [20, 12], [33, 43], [30, 34], [33, 25], [46, 42], [46, 26]],
  "3-4-3": [[6, 34], [17, 46], [15, 34], [17, 22], [33, 55], [32, 42], [32, 26], [33, 13], [45, 51], [47, 34], [45, 17]],
};

/** the same eleven, attacking the other way */
export const mirror = (p: [number, number]): [number, number] => [105 - p[0], p[1]];
