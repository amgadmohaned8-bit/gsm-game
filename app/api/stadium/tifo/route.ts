import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { allClubs, clubsOfLeague, hasClubs } from "@/lib/football/leagueClubs";
import { clampTifoSize, isStadiumSection, isTifoSize, isTifoStyle, MAX_TIFO_UPLOAD, TIFO_SIZE_FLOOR, TIFO_SIZE_MAX, type StadiumClub, type StadiumSection, type TifoImage, type TifoStyle, type StadiumTifos } from "@/lib/stadiumTifo";
import { ART_BUCKETS, artSignature, artUrl, isArtPath } from "@/lib/stadiumArt";

// Node is the default runtime for a route handler; declaring it clashes with cacheComponents.
const BUCKET = "stadium-tifos";
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
type Scope = { user: string; league: string; club: StadiumClub; room: string | null; key: string };
type Row = { section: StadiumSection; object_path: string; version: string; updated_at: string; style?: string | null; size?: number | string | null };
class Issue extends Error { constructor(public status: number, message: string) { super(message); } }
const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization", "X-Content-Type-Options": "nosniff" } });
const hex = (x: unknown): x is string => typeof x === "string" && /^#[a-f\d]{6}$/i.test(x);

async function authorize(request: Request): Promise<{ db: SupabaseClient; scope: Scope }> {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new Issue(401, "Sign in to manage your tifos.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) throw new Issue(503, "Tifo storage is not available right now.");
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const auth = await db.auth.getUser(token);
  const user = auth.data.user?.id;
  if (!user || auth.error) throw new Issue(401, "Sign in again to manage your tifos.");
  const { data: contract, error } = await db.from("manager_contracts").select("selected_league,selected_club,room_id").eq("user_id", user).maybeSingle();
  if (error) throw new Issue(503, "Couldn't check your current career.");
  const league = contract?.selected_league as string | undefined;
  if (!league) throw new Issue(403, "Choose a club in an active career first.");
  const selected = (hasClubs(league) ? clubsOfLeague(league) : allClubs).find((candidate) => candidate.id === contract?.selected_club);
  if (!selected) throw new Issue(403, "Choose a club in an active career first.");
  const room = (contract?.room_id ?? null) as string | null;
  if (room) {
    const [member, leagueRoom] = await Promise.all([
      db.from("room_members").select("club_id").eq("room_id", room).eq("user_id", user).maybeSingle(),
      db.from("rooms").select("league_id").eq("id", room).maybeSingle(),
    ]);
    if (member.error || leagueRoom.error) throw new Issue(503, "Couldn't check your room membership.");
    if (member.data?.club_id !== selected.id || leagueRoom.data?.league_id !== league) throw new Issue(403, "This club isn't yours in the current room.");
  }
  const available = (selected as { colors?: unknown[] }).colors;
  const colors: [string, string] = selected.id === "zed" ? ["#178958", "#ffffff"] : available && hex(available[0]) && hex(available[1]) ? [available[0], available[1]] : ["#248889", "#e1f7f1"];
  const club = { id: selected.id, name: selected.name, logo: selected.logo, colors };
  return { db, scope: { user, league, club, room, key: createHash("sha256").update(JSON.stringify([user, league, club.id, room])).digest("hex") } };
}

async function imageBody(request: Request): Promise<Buffer> {
  // Limit streaming bodies too; Content-Length alone is not proof of size.
  if (Number(request.headers.get("content-length")) > MAX_TIFO_UPLOAD) throw new Issue(413, "Choose an image smaller than 4 MB.");
  if (!request.body) throw new Issue(422, "Choose a JPEG, PNG or WebP image.");
  const reader = request.body.getReader();
  const blocks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_TIFO_UPLOAD) { await reader.cancel(); throw new Issue(413, "Choose an image smaller than 4 MB."); }
      blocks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  try {
    const image = sharp(Buffer.concat(blocks, size), { limitInputPixels: 16_000_000, failOn: "warning" });
    const info = await image.metadata();
    if (!info.width || !info.height || info.width * info.height > 16_000_000 || !["jpeg", "png", "webp"].includes(info.format ?? "") || (info.pages ?? 1) > 1) throw new Error("invalid artwork");
    /* A picture that carries its own transparency keeps it: the cut-out board is cut along the
       artwork's own outline, so the stand shows through the gaps instead of a painted backdrop.
       Opaque artwork is laid on the house colour, the way it always was. */
    const keepsAlpha = Boolean(info.hasAlpha) || info.channels === 4;
    const normal = image.rotate().resize({ width: 1024, height: 768, fit: "inside", withoutEnlargement: true });
    const laid = keepsAlpha ? normal : normal.flatten({ background: "#111d24" });
    const first = await laid.clone().webp({ quality: 82 }).toBuffer();
    let final = first.length <= 280_000 ? first : await laid.webp({ quality: 62 }).toBuffer();
    if (final.length > 380_000 && keepsAlpha) final = await laid.webp({ quality: 45 }).toBuffer();
    if (final.length > 380_000) throw new Error("artwork too complex");
    return final;
  } catch { throw new Issue(422, "Use a valid, non-animated JPEG, PNG or WebP under 16 megapixels."); }
}

async function sign(db: SupabaseClient, row: Row): Promise<TifoImage> {
  /* The address is the same on every request and never points at different bytes, so the phone
     keeps the picture instead of downloading it again on each visit. */
  void db;
  /* every style the column accepts reads back as itself; anything else falls back to cloth */
  const style: TifoStyle = row.style === "cutout" ? "cutout" : row.style === "sheets" ? "sheets" : "cloth";
  /* The size is stored once per stand and read back inside the style's own floor, so a stand that
     dropped to 0.35 as a board and is switched back to a cloth shows the smallest cloth it can. */
  return { section: row.section, version: row.version, imageUrl: artUrl(ART_BUCKETS.tifos, row.object_path), updatedAt: row.updated_at, style, size: clampTifoSize(style, row.size) };
}
const COMPETITIVE_TABLES = { league: "league_matches", cup: "cup_matches", euro: "euro_matches", continental: "continental_matches", shared: "caf_ties" } as const;

/**
 * Whether a round still needs this artwork.
 *
 * A round's stand picture is taken after the match from the tifo that was up at kickoff, which the
 * round's snapshot points at. Replacing a tifo used to delete the file it replaced, which would
 * leave that round's picture with nothing to render from. Artwork a snapshot points at stays.
 * A read that fails keeps the file too: a deleted file cannot be brought back.
 */
async function stillNeeded(db: SupabaseClient, path: string): Promise<boolean> {
  const { data, error } = await db.from("stadium_tifo_rounds").select("id").eq("object_path", path).limit(1);
  if (error) return true;
  return (data ?? []).length > 0;
}
async function matchArtwork(request: Request, db: SupabaseClient, scope: Scope) {
  const params = new URL(request.url).searchParams;
  const kind = params.get("competition") as keyof typeof COMPETITIVE_TABLES | null;
  const id = params.get("fixture");
  if (!kind || !Object.hasOwn(COMPETITIVE_TABLES,kind) || !id || !UUID.test(id)) throw new Issue(400,"This is not a supported competitive fixture.");
  if (kind === "shared" && !scope.room) throw new Issue(403,"This fixture is not in your room.");
  const columns = "home_club,away_club,season" + (kind === "league" ? ",matchday" : "");
  let fixture = db.from(COMPETITIVE_TABLES[kind]).select(columns).eq("id",id).eq("status","scheduled");
  fixture = kind === "shared" ? fixture.eq("room_id",scope.room) : fixture.eq("user_id",scope.user);
  if (kind === "league" || kind === "cup") fixture=fixture.eq("league_id",scope.league);
  const {data,error}=await fixture.maybeSingle();
  if(error || !data) throw new Issue(404,"Competitive fixture unavailable.");
  const row=data as unknown as {home_club:string;away_club:string;season:string;matchday?:number};
  if(row.home_club!==scope.club.id && row.away_club!==scope.club.id) throw new Issue(403,"You do not manage a club in that fixture.");
  const opponent=row.home_club===scope.club.id ? row.away_club : row.home_club;
  let roomOpponent=kind==="shared";
  /* A cup tie in a room is two managers' clubs, exactly like a league match: the opponent's
     stand carries his own artwork instead of the house board. */
  if (scope.room && kind==="cup") {
    const {data:member,error:memberError}=await db.from("room_members").select("club_id").eq("room_id",scope.room).eq("club_id",opponent).maybeSingle();
    if(memberError)throw new Issue(503,"Couldn't check the opponent's stand.");
    roomOpponent=!!member?.club_id;
  }
  if (scope.room && kind==="league" && row.matchday!==undefined) {
    const {data:roomFixture}=await db.from("room_fixtures").select("home_club").eq("room_id",scope.room).eq("season",row.season).eq("matchday",row.matchday).eq("home_club",row.home_club).eq("away_club",row.away_club).maybeSingle();
    roomOpponent=!!roomFixture;
  }
  let read=db.from("stadium_tifos").select("*").eq("league_id",scope.league).in("club_id",roomOpponent?[scope.club.id,opponent]:[scope.club.id]);
  read=scope.room ? read.eq("room_id",scope.room) : read.is("room_id",null).eq("owner_user_id",scope.user);
  const r=await read;
  if(r.error)throw new Issue(503,"Couldn't load match artwork.");
  const mine:StadiumTifos={}, away:StadiumTifos={};
  await Promise.all((r.data as (Row&{club_id:string})[]).map(async (tifo)=>{const art=await sign(db,tifo);(tifo.club_id===scope.club.id?mine:away)[art.section]=art;}));
  return json({ mine, away });
}

async function run(request: Request, action: "read" | "set" | "remove" | "style" | "size") {
  try {
    const { db, scope } = await authorize(request);
    if (action === "read") {
      if (new URL(request.url).searchParams.has("fixture")) return await matchArtwork(request,db,scope);
      /* A friendly has no fixture row, so the entrance asks for the two clubs by id. Both must be
         in the caller's own league, and the rows are read under the same career scope. */
      const clubsParam = new URL(request.url).searchParams.get("clubs");
      if (clubsParam !== null) {
        const ids = [...new Set(clubsParam.split(",").filter(Boolean))].slice(0, 2);
        const allowed = new Set((hasClubs(scope.league) ? clubsOfLeague(scope.league) : allClubs).map((c) => c.id));
        if (!ids.length || ids.some((id) => !allowed.has(id))) throw new Issue(400, "Those clubs are not in your league.");
        let both = db.from("stadium_tifos").select("*").eq("league_id", scope.league).in("club_id", ids);
        both = scope.room ? both.eq("room_id", scope.room) : both.is("room_id", null).eq("owner_user_id", scope.user);
        const { data: rows, error: bothError } = await both;
        if (bothError) throw new Issue(503, "Couldn't load the saved tifos. Try again.");
        const mine: StadiumTifos = {}, away: StadiumTifos = {};
        await Promise.all((rows as (Row & { club_id: string })[]).map(async (tifo) => { const art = await sign(db, tifo); (tifo.club_id === scope.club.id ? mine : away)[art.section] = art; }));
        return json({ club: scope.club, mode: scope.room ? "room" : "solo", scopeKey: scope.key, tifos: mine, away });
      }
      let query = db.from("stadium_tifos").select("*").eq("league_id", scope.league).eq("club_id", scope.club.id);
      query = scope.room ? query.eq("room_id", scope.room) : query.is("room_id", null).eq("owner_user_id", scope.user);
      const { data, error } = await query;
      if (error) throw new Issue(503, "Couldn't load the saved tifos. Try again.");
      const tifos: StadiumTifos = {};
      for (const image of await Promise.all((data as Row[]).map((row) => sign(db, row)))) tifos[image.section] = image;
      return json({ club: scope.club, mode: scope.room ? "room" : "solo", scopeKey: scope.key, tifos });
    }
    const url = new URL(request.url);
    const section = url.searchParams.get("section");
    const version = url.searchParams.get("version");
    if (!isStadiumSection(section) || (version !== null && !UUID.test(version)) || (action === "remove" && !version)) throw new Issue(400, "Pick a stand and refresh its tifo before making a change.");
    if (request.headers.get("x-stadium-scope") !== scope.key) throw new Issue(409, "Your active career changed. Refresh Stadium Display before editing.");
    if (action === "style") {
      const style = url.searchParams.get("style");
      if (!isTifoStyle(style)) throw new Issue(400, "Pick cloth, cut-out or sheets for this stand.");
      // authorize() has already proved this club is the caller's in this career; the service role
      // writes only the row that belongs to it, and the version keeps two tabs from fighting.
      let update = db.from("stadium_tifos").update({ style, updated_at: new Date().toISOString(), updated_by: scope.user })
        .eq("league_id", scope.league).eq("club_id", scope.club.id).eq("section", section).eq("version", version);
      update = scope.room ? update.eq("room_id", scope.room) : update.is("room_id", null).eq("owner_user_id", scope.user);
      const saved = await update.select("*").maybeSingle();
      if (saved.error) throw new Issue(503, "Couldn't save the style. Try again.");
      if (!saved.data) throw new Issue(409, "This stand changed. Refresh before choosing its style.");
      return json({ tifo: await sign(db, saved.data as Row) });
    }
    if (action === "size") {
      /* The five stops are the screen's business; the database takes any value inside its own check,
         and this refuses anything outside it so a hand-made request cannot write a print that fills
         the stand or vanishes. */
      const raw = Number(url.searchParams.get("size"));
      if (!isTifoSize(raw)) throw new Issue(400, `Pick a size between ${Math.round(TIFO_SIZE_FLOOR * 100)}% and ${Math.round(TIFO_SIZE_MAX * 100)}%.`);
      const size = Math.round(raw * 100) / 100;
      let update = db.from("stadium_tifos").update({ size, updated_at: new Date().toISOString(), updated_by: scope.user })
        .eq("league_id", scope.league).eq("club_id", scope.club.id).eq("section", section).eq("version", version);
      update = scope.room ? update.eq("room_id", scope.room) : update.is("room_id", null).eq("owner_user_id", scope.user);
      const saved = await update.select("*").maybeSingle();
      if (saved.error) throw new Issue(503, "Couldn't save the size. Try again.");
      if (!saved.data) throw new Issue(409, "This stand changed. Refresh before resizing it.");
      return json({ tifo: await sign(db, saved.data as Row) });
    }
    let path: string | null = null;
    let hash: string | null = null;
    if (action === "set") {
      const bytes = await imageBody(request);
      path = `${scope.user}/${randomUUID()}.webp`;
      hash = createHash("sha256").update(bytes).digest("hex");
      const uploaded = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
      if (uploaded.error) throw new Issue(503, "Couldn't save the image. The last tifo hasn't changed.");
    }
    const { data, error } = await db.rpc("stadium_tifo_change", { p_user: scope.user, p_league: scope.league, p_club: scope.club.id, p_room: scope.room, p_section: section, p_version: version, p_path: path, p_hash: hash });
    if (error) {
      // Only delete on a verified rollback. A network error can arrive after commit.
      if (path && ["40001", "23505", "42501", "22023", "23514"].includes(error.code)) await db.storage.from(BUCKET).remove([path]);
      if (error.code === "23505") throw new Issue(409, "That image is already used in another stand. Choose a different one.");
      if (error.code === "40001" || error.code === "42501") throw new Issue(409, "This stand or career changed. Refresh before editing.");
      throw new Issue(503, "Couldn't confirm the change. Refresh before retrying.");
    }
    const change = data as { previous_path: string | null; row: Row | null };
    if (change.previous_path && !(await stillNeeded(db, change.previous_path))) {
      const cleanup = await db.storage.from(BUCKET).remove([change.previous_path]);
      if (cleanup.error) console.warn("Stadium Display: previous image cleanup failed", cleanup.error.name);
    }
    return json({ tifo: change.row ? await sign(db, change.row) : null });
  } catch (error) {
    if (error instanceof Issue) return json({ error: error.message }, error.status);
    return json({ error: "Stadium Display couldn't finish that request. Try again." }, 503);
  }
}
/* The picture itself. The address carries a signature, so it needs no bearer token - which is
   what lets the browser and the 3D scene keep it for good instead of fetching it every time. */
async function artwork(request: Request): Promise<Response> {
  const miss = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const params = new URL(request.url).searchParams;
  const path = params.get("image") ?? "";
  const bucket = params.get("b") === "r" ? ART_BUCKETS.round : ART_BUCKETS.tifos;
  if (!isArtPath(path) || params.get("s") !== artSignature(bucket, path)) return miss(404);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) return miss(503);
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) return miss(404);
  return new Response(await data.arrayBuffer(), { status: 200, headers: {
    "Content-Type": "image/webp",
    // One upload owns this path for good, so this exact address can never serve other bytes.
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  } });
}

export const GET = (request: Request) =>
  new URL(request.url).searchParams.has("image") ? artwork(request) : run(request, "read");
export const PUT = (request: Request) => run(request, "set");
export const DELETE = (request: Request) => run(request, "remove");
/* One verb for the two things the manager can change about a stand he has already filled. */
export const PATCH = (request: Request) =>
  run(request, new URL(request.url).searchParams.has("size") ? "size" : "style");
