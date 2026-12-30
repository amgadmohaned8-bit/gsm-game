// @ts-nocheck
/**
 * Which room fixtures a club with no manager still has to play.
 *
 * A room's table is built from the room's official results, so a club whose manager left keeps
 * its fixtures in the list and its record in the table - but nobody is there to play them. The
 * plan here is only the choice of fixtures: no result yet, due by the round being played, and
 * neither club with a manager in the room. A fixture with a manager on one side is his to play,
 * whoever is missing on the other. The playing and the writing live in
 * autoResults.ts, and they use the same engine and the same write the played path uses.
 *
 * A fixture that already has an official result is never in the plan, whoever manages the clubs
 * now: the first recorded result is the room's result.
 */
export type RoomFixture = { matchday: number; home_club: string; away_club: string };

export type UnmanagedFixture = { matchday: number; home: string; away: string };

export function planUnmanaged(
  fixtures: RoomFixture[],
  managed: Set<string>,
  hasResult: (fixture: RoomFixture) => boolean,
  uptoMatchday: number
): UnmanagedFixture[] {
  return fixtures
    .filter((f) => f.matchday <= uptoMatchday)
    /* both clubs, not either: a fixture with a manager on one side is that manager's to play,
       even when the other club has nobody. */
    .filter((f) => !managed.has(f.home_club) && !managed.has(f.away_club))
    .filter((f) => !hasResult(f))
    .slice()
    .sort((a, b) => a.matchday - b.matchday || a.home_club.localeCompare(b.home_club))
    .map((f) => ({ matchday: f.matchday, home: f.home_club, away: f.away_club }));
}

/** The key the room's results are stored under: matchday, home, away. */
export const roomResultKey = (f: { matchday: number; home_club: string; away_club: string }) =>
  `${f.matchday}|${f.home_club}|${f.away_club}`;
