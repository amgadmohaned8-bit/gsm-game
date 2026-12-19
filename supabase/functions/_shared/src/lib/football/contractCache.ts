// @ts-nocheck
/**
 * One read of a manager's contract row per screen.
 *
 * Half a dozen widgets on a screen each need the same row - the room, the club, the league -
 * and each used to ask the database for it. On the dashboard that was five separate reads of
 * the same row inside the first second, all of them the same answer. This keeps the answer for
 * a short while and shares the request that is already in flight, so the row is fetched once.
 *
 * The row is small and nothing on it changes while a screen is open, so a 30 second memory is
 * safe: a screen that changes the contract (joining a league, picking a club) reloads anyway.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/* the row as supabase hands it back: the callers already treat it as their own shape */
/* eslint-disable @typescript-eslint/no-explicit-any */
export type ContractRow = any;

type Slot = { userId: string; at: number; value: Promise<{ data: ContractRow | null; error: any }> };

const TTL = 30_000;
let slot: Slot | null = null;

export function getContractRow(
  client: SupabaseClient,
  userId: string
): Promise<{ data: ContractRow | null; error: any }> {
  const now = Date.now();
  if (slot && slot.userId === userId && now - slot.at < TTL) return slot.value;
  const value = (async () => {
    try {
      const { data, error } = await client.from("manager_contracts").select("*").eq("user_id", userId).maybeSingle();
      if (error) return { data: null, error };
      return { data: (data ?? null) as ContractRow | null, error: null };
    } catch (error) {
      return { data: null, error };
    }
  })();
  slot = { userId, at: now, value };
  return value;
}

/** forget the row, so the next screen reads it fresh */
export function forgetContractRow() {
  slot = null;
}
