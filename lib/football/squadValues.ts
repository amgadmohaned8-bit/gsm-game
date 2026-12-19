import type { SupabaseClient } from "@supabase/supabase-js";
import { marketValue, type Player } from "@/lib/football/squads";
import { getContractRow } from "@/lib/football/contractCache";

const sent = new Map<string, string>();

/**
 * Publishes the value and size of the manager's real squad for his room, so every manager reads the same number.
 * Quiet and cheap: it only writes when the number changed, and it never stops a page from loading.
 */
export async function publishSquadValue(client: SupabaseClient, userId: string, clubId: string, squad: Player[]) {
  try {
    if (!clubId || !squad.length) return;
    const value = Math.round(squad.reduce((n, p) => n + marketValue(p), 0) * 10) / 10;
    const stamp = `${clubId}|${squad.length}|${value}`;
    if (sent.get(userId) === stamp) return;
    const { data } = await getContractRow(client, userId);
    if (!data?.room_id) { sent.set(userId, stamp); return; }
    const { error } = await client.from("room_squad_values").upsert({ room_id: data.room_id, club_id: clubId, user_id: userId, players: squad.length, value, updated_at: new Date().toISOString() });
    if (!error) sent.set(userId, stamp);
  } catch { /* the page does not depend on it */ }
}
