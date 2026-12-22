// @ts-nocheck
/**
 * Which copy of a saved lineup or tactic plays.
 *
 * The manager's eleven lives in two places: the device that made it and the table
 * (manager_prefs). The match functions used to take whatever the page sent and let it
 * overwrite the table, so an old copy left in a browser could take the pitch and then
 * be stamped as the newest one, and the eleven the manager had just saved was gone.
 *
 * Here the newer copy wins, whichever side it is on: a page that is behind the table
 * cannot replace it, and a save that never reached the table is kept. Only the copy
 * that actually plays is written back, stamped with its own time.
 */

export type PrefRow = { k: string; v: string; ts?: number | null };

export type MergedPrefs = {
  /** the copies from the page that win: these go into the store the engine reads */
  entries: [string, string][];
  /** copies the page sent that are older than the table's: they are not used */
  stale: { key: string; deviceTs: number | null; tableTs: number }[];
  /** the winning copies the table does not already hold: written back with their own time */
  writeBack: { k: string; v: string; ts: number }[];
};

/** The time the page saved a key on this device, when it sends one. */
function deviceStamp(body: Record<string, unknown>, key: string): number | null {
  const raw = body[`gsm-ts:${key}`];
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function mergeSavedPrefs(rows: PrefRow[], body: Record<string, unknown>, own: (k: string) => boolean): MergedPrefs {
  const table = new Map<string, PrefRow>();
  for (const row of rows) if (row && typeof row.k === "string" && typeof row.v === "string") table.set(row.k, row);

  const entries: [string, string][] = [];
  const stale: MergedPrefs["stale"] = [];
  const writeBack: MergedPrefs["writeBack"] = [];

  for (const [key, value] of Object.entries(body)) {
    if (!own(key) || typeof value !== "string" || value.length >= 20000) continue;
    const saved = table.get(key);
    const tableTs = Number(saved?.ts ?? 0);
    const deviceTs = deviceStamp(body, key);
    /* The page is behind the table when its copy is older, and also when it carries no stamp at
       all while the table's copy does: an unstamped copy cannot be shown to be the newer one, and
       writing it back would stamp it as the newest - which is exactly what this module is for. A
       key the table has never held still comes from the device, stamped or not. */
    if (saved && (deviceTs === null ? tableTs > 0 : deviceTs < tableTs)) {
      stale.push({ key, deviceTs, tableTs });
      continue;
    }
    entries.push([key, value]);
    // a copy the table already holds does not need writing again, but a newer one does
    if (!saved || saved.v !== value) writeBack.push({ k: key, v: value, ts: Math.max(Date.now(), deviceTs ?? 0) });
  }

  return { entries, stale, writeBack };
}
