// @ts-nocheck
/**
 * Which club a goal is credited to on the league lists.
 *
 * The club that played the fixture, taken from the side the event names. Never the club a player is
 * owned by today: `room_player_owner` holds one row per player for the whole room, and the room's
 * CAF competitions write their own clubs into it, so a league player who also appears in a CAF
 * squad has his owner row pointing at a CAF club. Reading that row threw his league goals away
 * (Lucas Ribeiro scored seven for Pyramids and was not on the Golden Boot at all) and named a player
 * who moved at the club he joined rather than the one he scored for.
 *
 * The browser's own fallback (lib/football/stats.ts, computeStats) has always credited the side the
 * event names; this is the same rule, so the served list and the fallback cannot disagree again.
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
