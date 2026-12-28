import sharp from "sharp";
import {
  CAPTURE_HEIGHT, CAPTURE_WIDTH, MAX_CAPTURE_BYTES, ROUND_BUCKET,
  Issue, capturePath, captureSection, latestRound, readRound, roundComplete, roundScope,
  type RoundScope,
} from "@/lib/stadiumRound";
import { isStadiumSection } from "@/lib/stadiumTifo";
import { ART_BUCKETS, artUrl } from "@/lib/stadiumArt";

/**
 * The round's tifos, one entry per club in the room.
 *
 *   GET  ?matchday=N   what the feed shows, and what is still missing
 *   POST ?matchday=N&club=ID&section=STAND   the picture the client just rendered
 *
 * The picture is a frame of the stadium itself, rendered on the client at a fixed size and
 * stored here, so every manager in the room sees the same round and a phone that cannot
 * render the stadium still gets the picture.
 */

const json = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Authorization", "X-Content-Type-Options": "nosniff" } });

const matchdayOf = (url: URL): number => {
  const value = Number(url.searchParams.get("matchday"));
  if (!Number.isInteger(value) || value < 1 || value > 99) throw new Issue(400, "Which round?");
  return value;
};

async function picture(request: Request): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > MAX_CAPTURE_BYTES) throw new Issue(413, "That picture is too large.");
  if (!request.body) throw new Issue(422, "No picture was sent.");
  const reader = request.body.getReader();
  const blocks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_CAPTURE_BYTES) { await reader.cancel(); throw new Issue(413, "That picture is too large."); }
      blocks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  try {
    const image = sharp(Buffer.concat(blocks, size), { limitInputPixels: CAPTURE_WIDTH * CAPTURE_HEIGHT, failOn: "warning" });
    const info = await image.metadata();
    if ((info.format !== "webp" && info.format !== "jpeg") || info.width !== CAPTURE_WIDTH || info.height !== CAPTURE_HEIGHT || (info.pages ?? 1) > 1) {
      throw new Error("not a capture");
    }
    // Re-encoded here rather than trusted: the stored file is the one every manager sees.
    return await sharp(Buffer.concat(blocks, size)).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new Issue(422, `Send a ${CAPTURE_WIDTH}x${CAPTURE_HEIGHT} WebP picture of the stand.`);
  }
}

async function scopeOf(request: Request) {
  const { db, scope } = await roundScope(request);
  const url = new URL(request.url);
  // No matchday asked for: the feed wants the newest round that has been played.
  const asked = url.searchParams.get("matchday");
  const matchday = asked === null ? await latestRound(db, scope) : matchdayOf(url);
  if (!matchday) throw new Issue(404, "No round has been played yet.");
  return { db, scope, url, matchday };
}

export async function GET(request: Request) {
  try {
    const { db, scope, matchday } = await scopeOf(request);
    return json(await readRound(db, scope, matchday));
  } catch (error) {
    if (error instanceof Issue) return json({ error: error.message }, error.status);
    return json({ error: "Couldn't read the round's tifos. Try again." }, 503);
  }
}

export async function POST(request: Request) {
  let uploaded: string | null = null;
  try {
    const { db, scope, url, matchday } = await scopeOf(request);
    const club = scope.clubs.find((candidate) => candidate.id === url.searchParams.get("club"));
    const section = url.searchParams.get("section");
    if (!club) throw new Issue(403, "That club isn't in your room.");
    if (!isStadiumSection(section)) throw new Issue(400, "Which stand is this?");
    if (!(await roundComplete(db, scope, matchday))) throw new Issue(409, "This round isn't over yet.");

    // The stand is decided by the club's own tifos, not by the caller: one picture per club.
    const manifest = await readRound(db, scope, matchday);
    const entry = manifest.clubs.find((candidate) => candidate.id === club.id);
    if (!entry) throw new Issue(403, "That club isn't in your room.");
    /* The round's picture is frozen once it is taken, on the stand it was taken on: a tifo put up
       afterwards belongs to a later round, so replacing the picture would rewrite what this round
       looked like - and could show a tifo before the match it was prepared for. A club that already
       has its picture is answered with that picture, whatever stand the caller asked for. */
    if (entry.stored) return json({ capture: entry.capture, stored: false });
    if (!entry.need) throw new Issue(409, "This club hasn't played this round yet.");
    const wanted = captureSection(entry.tifos);
    if (section !== wanted) throw new Issue(409, `This club is captured on its ${wanted.replace("_", " ")}.`);

    const bytes = await picture(request);
    uploaded = capturePath(scope.user);
    const put = await db.storage.from(ROUND_BUCKET).upload(uploaded, bytes, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
    if (put.error) { uploaded = null; throw new Issue(503, "Couldn't store the picture. Try again."); }

    const row = {
      owner_user_id: scope.room ? null : scope.user,
      room_id: scope.room,
      league_id: scope.league,
      season: scope.season,
      matchday,
      club_id: club.id,
      section,
      object_path: uploaded,
      tifo_version: entry.tifos[wanted]?.version ?? null,
      has_tifo: !!entry.tifos[wanted],
      captured_by: scope.user,
    };
    const saved = await db.from("round_tifos").insert(row).select("*").maybeSingle();
    if (saved.error) {
      // Someone else in the room was rendering the same stand at the same moment. Their
      // picture is the round's picture; drop ours rather than overwrite it.
      await db.storage.from(ROUND_BUCKET).remove([uploaded]);
      uploaded = null;
      if (saved.error.code === "23505") {
        const again = await readRound(db, scope, matchday);
        const theirs = again.clubs.find((candidate) => candidate.id === club.id)?.capture;
        if (theirs) return json({ capture: theirs, stored: false });
        throw new Issue(409, "That stand was just captured. Refresh.");
      }
      throw new Issue(503, "Couldn't save the picture. Try again.");
    }

    return json({ capture: { section, url: artUrl(ART_BUCKETS.round, uploaded) }, stored: true });
  } catch (error) {
    if (uploaded) { /* the row owns it; nothing to clean up on a thrown error after insert */ }
    if (error instanceof Issue) return json({ error: error.message }, error.status);
    return json({ error: "Couldn't store the round's picture. Try again." }, 503);
  }
}
