import type { SupabaseClient } from "@supabase/supabase-js";
import { isPresident } from "@/lib/football/fifa";
import { rememberPresident } from "@/lib/presidentCookie";

/**
 * Where a signed-in account belongs:
 * - the league's president         -> the president page, never the club side
 * - no signed contract yet        -> contract
 * - contract signed, no club yet  -> league choice
 * - club chosen                   -> my teams home (never repeat the steps)
 */
export async function nextRoute(client: SupabaseClient, userId: string): Promise<string> {
  // whoever runs the league signs in to run the league
  try {
    if (await isPresident(client)) {
      // Leave the marker the game routes read, so the next navigation to the
      // club side is redirected before it paints.
      rememberPresident(true);
      return "/president";
    }
    rememberPresident(false);
  } catch {
    /* the club side still works if the check fails, and the marker is left alone */
  }
  const { data, error } = await client
    .from("manager_contracts")
    .select("signed_at, signature_data, selected_club")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  if (!data?.signed_at || !data?.signature_data) return "/game/contract";
  if (!data.selected_club) return "/game/leagues";
  return "/game/myteams";
}
