import { createClient } from "@supabase/supabase-js";
import { writeClubWallet } from "@/lib/football/wallet";

/**
 * Brings the club's wallet row up to date.
 *
 * `club_wallets` is a snapshot the database checks a signing against (lib/football/wallet.ts), and
 * it is written when a manager starts a deal. This route covers the money that moves while he is
 * not on the page: a president's award, fine or payout is written from the president's browser, so
 * the affected club's row has to be refreshed by the server or it stays behind until that
 * manager's next signing.
 *
 * POST { club?, room? }
 *   no club      -> refresh the caller's own row
 *   club + room  -> refresh that club's manager; only a president of that room may ask
 *
 * The row is not trusted for long: the database only uses it when its stamp is under two minutes
 * old (supabase/066_server_balance.sql), so this is a catch-up, not the source of the number.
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
  const caller = auth?.user?.id;
  if (authError || !caller) return json({ error: "Sign in again." }, 401);

  let body: { club?: unknown; room?: unknown } = {};
  try {
    body = (await request.json()) as { club?: unknown; room?: unknown };
  } catch {
    body = {};
  }
  const club = typeof body.club === "string" && body.club ? body.club : null;
  const room = typeof body.room === "string" && body.room ? body.room : null;

  try {
    if (!club) return json({ balance: await writeClubWallet(db, caller) });

    if (!room) return json({ error: "Which league?" }, 400);
    const { data: seat } = await db
      .from("president_rooms")
      .select("room_id")
      .eq("president_id", caller)
      .eq("room_id", room)
      .maybeSingle();
    if (!seat) return json({ error: "Not allowed." }, 403);

    const { data: member } = await db
      .from("room_members")
      .select("user_id")
      .eq("room_id", room)
      .eq("club_id", club)
      .maybeSingle();
    const manager = (member?.user_id as string | undefined) ?? null;
    if (!manager) return json({ error: "That club is not in this league." }, 404);

    return json({ balance: await writeClubWallet(db, manager) });
  } catch {
    return json({ error: "The wallet could not be refreshed." }, 500);
  }
}
