// @ts-nocheck
/**
 * The room's card log, loaded before a match is simulated.
 *
 * A ban belongs to the manager whose player was sent off, but the round is played once for the
 * whole room: when another manager triggers it, the round-playing functions only had the caller's
 * own saved log in front of them, so a banned player was invisible and took the pitch. This reads
 * every member's log and hands the merged list to availability.ts, which is the one place the
 * squad, the lineup and the match all ask who can play.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { setDisciplineCards } from "./availability.ts";

const DISCIPLINE = "gsm-discipline";

type Card = { id: string; season: string; matchday: number; kind: "red" | "yellow" };

function readable(list: unknown): Card[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (c): c is Card =>
      !!c &&
      typeof c === "object" &&
      typeof (c as Card).id === "string" &&
      typeof (c as Card).season === "string" &&
      typeof (c as Card).matchday === "number" &&
      ((c as Card).kind === "red" || (c as Card).kind === "yellow")
  );
}

/**
 * Reads the card log of every manager in the room and injects it. Returns false when the room
 * could not be read, so a caller can refuse to play rather than play without the bans.
 */
export async function loadRoomDiscipline(client: SupabaseClient, roomId: string | null | undefined): Promise<boolean> {
  if (!roomId) return true; // a solo career: the caller's own saved log is the whole room
  try {
    const { data: members, error } = await client.from("room_members").select("user_id").eq("room_id", roomId);
    if (error) return false;
    const ids = ((members ?? []) as { user_id?: string | null }[]).map((m) => m.user_id).filter((id): id is string => !!id);
    if (!ids.length) return true;
    const { data: prefs, error: prefError } = await client
      .from("manager_prefs")
      .select("k, v")
      .in("user_id", ids)
      .eq("k", DISCIPLINE);
    if (prefError) return false;
    const merged: Card[] = [];
    for (const row of (prefs ?? []) as { v?: string | null }[]) {
      try {
        merged.push(...readable(JSON.parse(row.v ?? "[]")));
      } catch {
        /* one unreadable log does not lose the others */
      }
    }
    setDisciplineCards(merged);
    return true;
  } catch {
    return false;
  }
}
