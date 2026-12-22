// @ts-nocheck
/**
 * The continental competition's own saved plan.
 *
 * A room's African tie is played with the same squad, the same player strength and the same
 * transfers as the league, but a manager may want a different eleven and a different style for
 * it: a knockout night is not a league afternoon. So the game keeps a second copy of the eleven
 * and the tactic beside the league ones, and the engine still reads the keys it always read.
 *
 * The copies live in the same key space with a `:caf` scope on the end, which is why the
 * existing sync (lib/prefsSync) carries them to the manager's other devices for free:
 *   gsm-lineup:<user>:<club>        the league eleven        gsm-lineup:<user>:<club>:caf   the cup eleven
 *   gsm-tactic:<user>:<club>        the league style         gsm-tactic:<user>:<club>:caf   the cup style
 *
 * Two directions, one place:
 *  - the browser reads and saves the `:caf` copies (the pre-match team sheet, and the tactics
 *    board and squad board embedded in the competition tab, each given the `:caf` scope);
 *  - the server puts the continental copy into the per-request store under the league key before
 *    it plays a tie, so the unmodified engine fields it. The league copy stands in when the
 *    manager has not set a continental one, so a tie is never played with nobody's plan.
 */

/** The scope on the end of a key: "" for the league, ":caf" for the African competition. */
export const CAF_SCOPE = ":caf";

export const cafLineupKey = (userId: string, clubId: string) => `gsm-lineup:${userId}:${clubId}${CAF_SCOPE}`;
export const cafTacticKey = (userId: string, clubId: string) => `gsm-tactic:${userId}:${clubId}${CAF_SCOPE}`;
export const leagueLineupKey = (userId: string, clubId: string) => `gsm-lineup:${userId}:${clubId}`;
export const leagueTacticKey = (userId: string, clubId: string) => `gsm-tactic:${userId}:${clubId}`;

/** The continental copy and the engine key it stands in for. */
export function cafOverrides(userId: string, clubId: string): { from: string; to: string }[] {
  return [
    { from: cafLineupKey(userId, clubId), to: leagueLineupKey(userId, clubId) },
    { from: cafTacticKey(userId, clubId), to: leagueTacticKey(userId, clubId) },
  ];
}

type Store = { set: (key: string, value: string) => void };

/**
 * Fills the request store for one manager: every saved copy he has, with his continental eleven
 * and tactic laid over the league ones where he set them.
 */
export function seedCafPrefs(store: Store, rows: Map<string, string>, userId: string, clubId: string) {
  for (const [key, value] of rows) {
    // the scoped copies are not engine keys: they only arrive through the override below
    if (!key.endsWith(CAF_SCOPE)) store.set(key, value);
  }
  for (const { from, to } of cafOverrides(userId, clubId)) {
    const value = rows.get(from);
    if (value) store.set(to, value);
  }
}

/* ---------- the browser side ---------- */

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function push(key: string) {
  try {
    const mod = await import("../prefsSync.ts");
    mod.pushPref(key);
  } catch {
    /* the next visit tries again */
  }
}

/** The eleven the competition will field: his continental copy, or his league one. */
export function cafLineupValue(userId: string, clubId: string): string | null {
  return read(cafLineupKey(userId, clubId)) ?? read(leagueLineupKey(userId, clubId));
}

/** The tactic the competition will play: his continental copy, or his league one. */
export function cafTacticValue(userId: string, clubId: string): string | null {
  return read(cafTacticKey(userId, clubId)) ?? read(leagueTacticKey(userId, clubId));
}

/** True when he has actually set a continental eleven, so the screen can say which one plays. */
export const hasOwnCafLineup = (userId: string, clubId: string) => read(cafLineupKey(userId, clubId)) !== null;
export const hasOwnCafTactic = (userId: string, clubId: string) => read(cafTacticKey(userId, clubId)) !== null;

export function saveCafLineup(userId: string, clubId: string, value: string) {
  try {
    const key = cafLineupKey(userId, clubId);
    localStorage.setItem(key, value);
    void push(key);
  } catch {
    /* it still applies on this device for this visit */
  }
}

export function saveCafTactic(userId: string, clubId: string, value: string) {
  try {
    const key = cafTacticKey(userId, clubId);
    localStorage.setItem(key, value);
    void push(key);
  } catch {
    /* the league tactic stands in */
  }
}
