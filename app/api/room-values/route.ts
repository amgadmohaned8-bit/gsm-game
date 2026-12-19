import { createClient } from "@supabase/supabase-js";
import { publishRoomValues } from "@/lib/football/roomValues";
import { activeSeason } from "@/lib/football/season";

/**
 * Refreshes every published squad value in the caller's room.
 *
 * The table is written by the server, not by whichever browser happens to be open: a manager's
 * number must not wait for that manager to open a page, and it must not be one number on his
 * screen and another in the room. Called after a matchday settles, after a transfer, and when
 * anyone opens the table.
 */

const json = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });

export async function POST(request: Request) {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return json({ error: "Sign in first." }, 401);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) return json({ error: "Not available right now." }, 503);

  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data: auth, error: authError } = await db.auth.getUser(token);
  const user = auth?.user?.id;
  if (authError || !user) return json({ error: "Sign in again." }, 401);

  const { data: contract } = await db
    .from("manager_contracts")
    .select("selected_club, selected_league, room_id")
    .eq("user_id", user)
    .maybeSingle();
  if (!contract?.room_id) return json({ values: [] });

  try {
    const season = await activeSeason(db, user, (contract.selected_league as string) || "");
    const values = await publishRoomValues(db, contract.room_id as string, season);
    return json({ values });
  } catch {
    return json({ error: "The room's values could not be refreshed." }, 500);
  }
}
