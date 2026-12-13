"use client";

import PlayerFace from "@/components/PlayerFace";
import PlayerPortrait from "@/components/PlayerPortrait";
import { photoOf } from "@/lib/football/playerPhotos";
import type { Player } from "@/lib/football/squads";

/**
 * A player's picture: his photograph when the game has one, the drawn portrait when it does not.
 * Every screen that shows a player uses this, so the lookup lives in one place and cannot drift.
 */
export default function PlayerPhoto({ player, className = "" }: { player: Pick<Player, "id" | "name">; className?: string }) {
  return photoOf(player) ? <PlayerFace player={player} className={className} /> : <PlayerPortrait player={player} className={className} />;
}
