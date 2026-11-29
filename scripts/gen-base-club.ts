// Writes supabase/039_player_base_club_resync.sql from the squads in THIS project,
// so the server knows the club every player starts at (ids follow the order of the squad files).
// Run:  npx tsx scripts/gen-base-club.ts
import { writeFileSync } from "node:fs";
import { squads } from "../lib/football/squads";

const rows: string[] = [];
for (const [club, list] of Object.entries(squads)) for (const p of list) rows.push(`('${p.id}','${club}')`);

const sql = `-- Generated from the squads of this project (${rows.length} players). Safe to run more than once.
insert into public.player_base_club (player_id, club_id) values
${rows.join(",\n")}
on conflict (player_id) do update set club_id = excluded.club_id;
`;
writeFileSync("supabase/039_player_base_club_resync.sql", sql);
console.log(`Wrote supabase/039_player_base_club_resync.sql with ${rows.length} players.`);
