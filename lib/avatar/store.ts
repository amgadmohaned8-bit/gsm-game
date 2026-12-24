import { createHmac } from "node:crypto";

/**
 * Where an avatar lives, and how it is addressed.
 *
 * The bucket is private and has no public URL, so a picture is only ever handed out through
 * /api/avatar, at an address this server signed. The path never changes for one upload, so the
 * address can be cached for good instead of being re-signed every visit.
 */

export const AVATAR_BUCKET = "manager-avatar-assets";
export const AVATAR_PATH = /^[\da-f-]{36}\/[\da-f-]{36}-(source|avatar|thumb)\.(png|jpg)$/i;

const secret = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export const avatarSignature = (path: string) => createHmac("sha256", secret()).update(`avatar|${path}`).digest("base64url").slice(0, 32);

export const avatarUrl = (path: string) => `/api/avatar?image=${encodeURIComponent(path)}&s=${avatarSignature(path)}`;
