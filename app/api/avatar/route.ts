import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { allClubs, clubsOfLeague, hasClubs } from "@/lib/football/leagueClubs";
import { cutHead } from "@/lib/avatar/cutout";
import { BudgetSpent, ProviderUnconfigured, cartoonHead, loadProvider } from "@/lib/avatar/generate";
import { composeAvatar } from "@/lib/avatar/compose";
import { AVATAR_BUCKET as BUCKET, AVATAR_PATH as PATH, avatarSignature as signature, avatarUrl as imageUrl } from "@/lib/avatar/store";

/**
 * The manager avatar, made and served on the server.
 *
 * Two jobs, one route:
 *   POST  takes a picture, cuts the head out of it, composites it onto a body in the club's own
 *         colours and stores the result in a private bucket. With ?generate the head is drawn by
 *         the image service first; without it the head is the one in the picture. When the image
 *         service is not connected the route says so and draws nothing, rather than passing the
 *         photo off as a cartoon.
 *   GET   hands the stored picture back, but only to an address this server signed. The bucket is
 *         private and has no public URL, so the signature is the whole access check for an <img>.
 *
 * The bucket is one folder per manager and the policies let nobody else in, so a second account
 * cannot list it and cannot fetch a path even if it learns one.
 */

const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;

class Issue extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization", "X-Content-Type-Options": "nosniff" } });

const secret = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();


type Scope = { db: SupabaseClient; user: string; club: { id: string; name: string; colors: [string, string] } };

async function authorize(request: Request): Promise<Scope> {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new Issue(401, "Sign in to change your avatar.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = secret();
  if (!url || !key) throw new Issue(503, "Avatar storage is not available right now.");
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const auth = await db.auth.getUser(token);
  const user = auth.data.user?.id;
  if (!user || auth.error) throw new Issue(401, "Sign in again to change your avatar.");

  const { data: contract, error } = await db
    .from("manager_contracts")
    .select("selected_league,selected_club")
    .eq("user_id", user)
    .maybeSingle();
  if (error) throw new Issue(503, "Couldn't check your current club.");
  const league = contract?.selected_league as string | undefined;
  const clubId = contract?.selected_club as string | undefined;
  if (!clubId) throw new Issue(403, "Choose a club first: the manager wears its shirt.");

  const found = (hasClubs(league ?? "") ? clubsOfLeague(league) : allClubs).find((candidate) => candidate.id === clubId);
  if (!found) throw new Issue(403, "Choose a club first: the manager wears its shirt.");
  const pair = (found as unknown as { colors?: unknown }).colors;
  const hex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  const colors: [string, string] = Array.isArray(pair) && hex(pair[0]) && hex(pair[1]) ? [pair[0], pair[1]] : ["#1f4d46", "#ffffff"];

  return { db, user, club: { id: found.id, name: found.name, colors } };
}

async function photo(request: Request): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD) throw new Issue(413, "Choose a picture smaller than 8 MB.");
  const form = await request.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof Blob)) throw new Issue(422, "Choose a picture to use.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) throw new Issue(422, "That picture is empty.");
  if (bytes.length > MAX_UPLOAD) throw new Issue(413, "Choose a picture smaller than 8 MB.");
  try {
    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS) throw new Error("too large");
    if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) throw new Error("wrong format");
    if ((meta.pages ?? 1) > 1) throw new Error("animated");
  } catch {
    throw new Issue(422, "Use a JPEG, PNG or WebP picture under 20 megapixels.");
  }
  return bytes;
}

async function compose(request: Request, cartoon: boolean) {
  const scope = await authorize(request);
  const bytes = await photo(request);

  const id = randomUUID();
  const sourcePath = `${scope.user}/${id}-source.jpg`;
  const avatarPath = `${scope.user}/${id}-avatar.png`;
  const thumbPath = `${scope.user}/${id}-thumb.png`;

  const normal = await sharp(bytes)
    .rotate()
    .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();

  /* The cartoon head is drawn from the picture before anything is cut, so the cutout and the
     compositor downstream see the same kind of input either way. */
  let drawn = normal;
  if (cartoon) {
    const provider = await loadProvider(scope.db);
    if (!provider) throw new ProviderUnconfigured();
    drawn = await cartoonHead(scope.db, scope.user, normal, provider);
  }

  const head = await cutHead(drawn);
  const made = await composeAvatar(head.png, { primary: scope.club.colors[0], secondary: scope.club.colors[1], neck: head.neckColor });

  const uploads: { path: string; body: Buffer; type: string }[] = [
    { path: sourcePath, body: normal, type: "image/jpeg" },
    { path: avatarPath, body: made.avatar, type: "image/png" },
    { path: thumbPath, body: made.thumb, type: "image/png" },
  ];
  for (const item of uploads) {
    const { error } = await scope.db.storage.from(BUCKET).upload(item.path, item.body, { contentType: item.type, upsert: false, cacheControl: "31536000" });
    if (error) {
      await scope.db.storage.from(BUCKET).remove(uploads.map((u) => u.path));
      throw new Issue(503, "Couldn't store your avatar. Try again.");
    }
  }

  const { data: previous } = await scope.db
    .from("manager_contracts")
    .select("avatar_head_path,avatar_body_path,avatar_thumb_path")
    .eq("user_id", scope.user)
    .maybeSingle();

  const { error: saveError } = await scope.db
    .from("manager_contracts")
    .update({
      avatar_head_path: sourcePath,
      avatar_body_path: avatarPath,
      avatar_thumb_path: thumbPath,
      avatar_status: "ready",
      avatar_updated_at: new Date().toISOString(),
    })
    .eq("user_id", scope.user);
  if (saveError) {
    await scope.db.storage.from(BUCKET).remove([sourcePath, avatarPath, thumbPath]);
    throw new Issue(503, "Couldn't save your avatar. Try again.");
  }

  const stale = [previous?.avatar_head_path, previous?.avatar_body_path, previous?.avatar_thumb_path].filter(
    (path): path is string => typeof path === "string" && PATH.test(path) && path !== sourcePath && path !== avatarPath && path !== thumbPath
  );
  if (stale.length) await scope.db.storage.from(BUCKET).remove(stale);

  return json({
    ok: true,
    avatar: avatarPath,
    thumb: thumbPath,
    avatarUrl: imageUrl(avatarPath),
    thumbUrl: imageUrl(thumbPath),
    club: { id: scope.club.id, name: scope.club.name, colors: scope.club.colors },
    head: { width: head.width, height: head.height, neckRow: head.neckRow },
    cartoon,
  });
}

async function status(request: Request) {
  const scope = await authorize(request);
  const { data, error } = await scope.db
    .from("manager_contracts")
    .select("avatar_body_path,avatar_thumb_path,avatar_status,avatar_updated_at,avatar")
    .eq("user_id", scope.user)
    .maybeSingle();
  if (error) throw new Issue(503, "Couldn't read your avatar.");
  const body = typeof data?.avatar_body_path === "string" && PATH.test(data.avatar_body_path) ? data.avatar_body_path : null;
  const thumb = typeof data?.avatar_thumb_path === "string" && PATH.test(data.avatar_thumb_path) ? data.avatar_thumb_path : null;
  return json({
    status: data?.avatar_status ?? "none",
    updatedAt: data?.avatar_updated_at ?? null,
    avatarUrl: body ? imageUrl(body) : null,
    thumbUrl: thumb ? imageUrl(thumb) : null,
    photoUrl: data?.avatar ?? null,
    club: { id: scope.club.id, name: scope.club.name, colors: scope.club.colors },
  });
}

async function approve(request: Request) {
  const scope = await authorize(request);
  const { error } = await scope.db
    .from("manager_contracts")
    .update({ avatar_status: "approved", avatar_updated_at: new Date().toISOString() })
    .eq("user_id", scope.user);
  if (error) throw new Issue(503, "Couldn't save your choice.");
  return json({ ok: true, status: "approved" });
}

async function image(request: Request) {
  const params = new URL(request.url).searchParams;
  const path = params.get("image") ?? "";
  if (!PATH.test(path) || params.get("s") !== signature(path)) return new Response("Not found", { status: 404 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = secret();
  if (!url || !key) return new Response("Unavailable", { status: 503 });
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) return new Response("Not found", { status: 404 });
  return new Response(await data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": path.endsWith(".png") ? "image/png" : "image/jpeg",
      // One upload owns this path for good: the address can never serve different bytes.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function run(request: Request, action: "compose" | "generate" | "status" | "approve") {
  try {
    if (action === "compose") return await compose(request, false);
    if (action === "generate") return await compose(request, true);
    if (action === "approve") return await approve(request);
    return await status(request);
  } catch (error) {
    if (error instanceof Issue) return json({ error: error.message }, error.status);
    if (error instanceof ProviderUnconfigured) return json({ error: error.message, code: error.code }, 503);
    if (error instanceof BudgetSpent) return json({ error: error.message, code: error.code }, 429);
    console.error("avatar route:", error);
    return json({ error: "The cartoon step did not finish. Try again, or use the photo as it is.", code: "AVATAR_GENERATION_FAILED" }, 502);
  }
}

export const GET = (request: Request) =>
  new URL(request.url).searchParams.has("image") ? image(request) : run(request, "status");
export const POST = (request: Request) => {
  const params = new URL(request.url).searchParams;
  if (params.has("approve")) return run(request, "approve");
  return run(request, params.has("generate") ? "generate" : "compose");
};
