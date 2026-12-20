import type { SupabaseClient } from "@supabase/supabase-js";

/* The picture one signing leaves behind.

   The scene draws him holding the shirt at a fixed moment and at a fixed size, so the file is
   the same on a small phone and on a desktop, and the feed can show it to the whole room. It
   goes in the social bucket the game already has, inside the manager's own folder, which is the
   only place the storage rules let him write.

   The file name carries the round, the player and the shirt number: the feed reads it back and
   prints the number the presentation actually gave him, rather than guessing one. */

const BUCKET = "social-media";

/** "2026/27" would open a folder, so the season is written flat */
const flat = (season: string) => season.replace(/[^0-9A-Za-z]+/g, "-");

export function stillName(p: { season: string; matchday: number; playerId: string; number: number }) {
  return `${flat(p.season)}_${p.matchday}_${p.playerId}_${p.number}.webp`;
}

export function stillPath(userId: string, name: string) {
  return `${userId}/signings/${name}`;
}

export function publicStillUrl(path: string) {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/${BUCKET}/${path}`;
}

/** Store the picture. A signing stands even when its picture cannot be stored, so this never throws. */
export async function uploadSigningStill(
  client: SupabaseClient,
  p: { userId: string; season: string; matchday: number; playerId: string; number: number },
  blob: Blob,
): Promise<void> {
  try {
    await client.storage
      .from(BUCKET)
      .upload(stillPath(p.userId, stillName(p)), blob, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });
  } catch {
    /* no picture: the card falls back to the club's colours */
  }
}

export type SigningStill = { url: string; number: number };

/** key: manager, season, matchday and player, the four things that make one signing */
export const stillKey = (userId: string, season: string, matchday: number, playerId: string) =>
  `${userId}|${flat(season)}|${matchday}|${playerId}`;

/**
 * Which signings of this round already have their picture.
 *
 * One listing per manager who bought, not one per move: a folder listing costs a request, and a
 * busy round has several moves from the same club. A manager who never signed anything has no
 * folder, which is not an error.
 */
export async function loadSigningStills(
  client: SupabaseClient,
  buyers: { userId: string; season: string }[],
): Promise<Map<string, SigningStill>> {
  const out = new Map<string, SigningStill>();
  const seen = new Set<string>();
  await Promise.all(
    buyers.map(async (b) => {
      const folder = `${b.userId}/signings`;
      if (seen.has(folder)) return;
      seen.add(folder);
      try {
        const { data } = await client.storage.from(BUCKET).list(folder, { limit: 200 });
        for (const file of data ?? []) {
          const m = /^(.+)_(\d+)_([^_]+)_(\d+)\.webp$/.exec(file.name);
          if (!m) continue;
          const season = m[1];
          const matchday = Number(m[2]);
          const playerId = m[3];
          const number = Number(m[4]);
          out.set(stillKey(b.userId, season.replace(/-/g, "/"), matchday, playerId), {
            url: publicStillUrl(`${folder}/${file.name}`),
            number,
          });
        }
      } catch {
        /* the card falls back to the club's colours */
      }
    }),
  );
  return out;
}
