import { createHmac } from "node:crypto";

/**
 * One address per stored picture.
 *
 * A picture's object path never changes for one upload - a new upload is a new path - so its
 * address can be cached by the browser for good, instead of being re-signed (and downloaded
 * again) on every visit the way a ten-minute signed URL had to be. The signature keeps the
 * address unguessable; the bytes still leave the private bucket through the server only.
 */
export const ART_BUCKETS = { tifos: "stadium-tifos", round: "round-tifos" } as const;
export type ArtBucket = (typeof ART_BUCKETS)[keyof typeof ART_BUCKETS];

const secret = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
export const isArtPath = (value: string) => /^[\da-f-]{36}\/[\da-f-]{36}\.webp$/i.test(value);
export const artSignature = (bucket: string, path: string) =>
  createHmac("sha256", secret()).update(`${bucket}|${path}`).digest("base64url").slice(0, 32);

export function artUrl(bucket: ArtBucket, path: string): string {
  const query = new URLSearchParams({
    image: path,
    b: bucket === ART_BUCKETS.round ? "r" : "t",
    s: artSignature(bucket, path),
  });
  return `/api/stadium/tifo?${query.toString()}`;
}
