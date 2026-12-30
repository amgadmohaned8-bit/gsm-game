import { createClient } from "@supabase/supabase-js";
import { issueLegacyTicket } from "@/lib/avatar/legacyServer";

/**
 * One ticket per visit for the manager photos that live in the private manager-avatars bucket.
 *
 * A screen cannot sign a storage address for another manager's picture, so it asks here once
 * with the session it already holds, and draws every face from that answer. The ticket says who
 * it was issued to and when it stops working; the photo route is the only thing that reads it.
 */

const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization", "X-Content-Type-Options": "nosniff" } });

export async function GET(request: Request) {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return json({ error: "Sign in first." }, 401);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return json({ error: "Photo storage is not available right now." }, 503);

  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const auth = await db.auth.getUser(token).catch(() => null);
  const user = auth?.data?.user?.id;
  if (!user || auth?.error) return json({ error: "Sign in again to see manager photos." }, 401);

  return json(issueLegacyTicket(user));
}
