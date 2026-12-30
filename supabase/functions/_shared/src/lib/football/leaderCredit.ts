// @ts-nocheck
/**
 * Which club a goal is credited to on the league lists, and which club a player is listed at.
 *
 * The goal itself is credited to the club that played the fixture, taken from the side the event
 * names. Never to the club a player is owned by today: `room_player_owner` holds one row per player
 * for the whole room, and the room's CAF competitions write their own clubs into it, so a league
 * player who also appears in a CAF squad has his owner row pointing at a CAF club. Reading that row
 * to credit goals threw them away (Lucas Ribeiro scored seven for Pyramids and was not on the
 * Golden Boot at all).
 *
 * The name beside his goals is a different question, and it is answered by `listedClub` below: a man
 * who moved is shown at the club that holds him now, because that is where he plays and where the
 * manager who bought him looks for him. The owner row is read for that label only, and only when the
 * club it names plays in this league, so the CAF rows still cannot pull a league player out of it.
 *
 * The browser's own fallback (lib/football/stats.ts, computeStats) credits the side the event names
 * and relabels with the same owner rows; this is the same rule, so the served list and the fallback
 * cannot disagree again.
 */

export type CreditEvent = {
  type?: string;
  team?: string;
  playerId?: string;
  player?: string;
  assistId?: string;
  assist?: string;
};

export type Credit = { id: string; name: string; club: string; key: "goals" | "assists" };

/** The club that played one side of a fixture: the side the event names, home when it names none. */
export function sideClub(event: { team?: string }, homeClub: string, awayClub: string): string {
  return event.team === "home" ? homeClub : awayClub;
}

/** Who one goal event is credited to, and at which club: the scorer, and the man who set him up. */
export function goalCredits(event: CreditEvent, homeClub: string, awayClub: string): Credit[] {
  if (event?.type !== "goal" || !event.playerId) return [];
  const club = sideClub(event, homeClub, awayClub);
  const out: Credit[] = [{ id: String(event.playerId), name: event.player ?? "", club, key: "goals" }];
  if (event.assistId) out.push({ id: String(event.assistId), name: event.assist ?? "", club, key: "assists" });
  return out;
}

/**
 * The club a player is listed at: the club that holds him in this room today, when that club plays
 * in this league; otherwise the club he last played for.
 *
 * `held` is the room's owner rows, player id to club id. A row naming a club outside the league (a
 * CAF side) is ignored, and a player nobody has moved has no row: both keep the club he played for,
 * so no goal is moved or dropped by this.
 */
export function listedClub(playedFor: string, id: string, held: Map<string, string> | undefined, inLeague: Set<string>): string {
  const club = held?.get(String(id));
  return club && inLeague.has(club) ? club : playedFor;
}
