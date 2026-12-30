import { createClient } from "@supabase/supabase-js";
import { LEGACY_AVATAR_BUCKET, legacyAvatarPath } from "@/lib/avatar/legacy";
import { readLegacyTicket } from "@/lib/avatar/legacyServer";

/**
 * A manager photo out of the private manager-avatars bucket.
 *
 * The bucket used to be public: anyone with an address could download a manager's picture, and
 * the addresses were manager ids. It is private now, so the only way in is this route, and the
 * only way through this route is a ticket the server signed for a signed-in manager.
 *
 * The path never changes for one upload, so the browser may keep the picture for a day; the
 * ticket is checked on every request that misses that cache.
 */

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = legacyAvatarPath(url.searchParams.get("image"));
  if (!path) return new Response("No picture.", { status: 400 });
  if (!readLegacyTicket(url.searchParams.get("t"))) return new Response("Sign in first.", { status: 401 });

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!base || !key) return new Response("Photo storage is not available right now.", { status: 503 });

  const db = createClient(base, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await db.storage.from(LEGACY_AVATAR_BUCKET).download(path);
  if (error || !data) return new Response("No picture.", { status: 404 });

  const bytes = Buffer.from(await data.arrayBuffer());
  const ext = path.split(".").pop()?.toLowerCase() ?? "png";
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": data.type || TYPES[ext] || "application/octet-stream",
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
