import { redirect } from "next/navigation";

/**
 * The old manager-trophies route. Its cabinet was drawn from lib/trophies/catalog.ts,
 * whose image paths (league_title.png, domestic_cup.png, super_cup.png and the rest)
 * were never in public/trophies, so every shelf rendered a broken image, and the table
 * behind it (manager_trophies) has never had a row written to it. The game's cabinet is
 * /game/trophies, built from lib/football/trophyCatalog.ts, so this URL goes there.
 */
export default function TrophiesRedirect() {
  redirect("/game/trophies");
}
