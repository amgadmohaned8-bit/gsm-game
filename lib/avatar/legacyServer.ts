import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The ticket that lets a screen read a manager photo from the private bucket.
 *
 * The bucket has no public address any more, and a browser cannot sign a storage URL for a
 * photo that belongs to another manager. So the server signs one short string per visit:
 * it names the manager it was issued to and the moment it stops working, and it is the whole
 * access check for the legacy photo route. It carries no permission beyond reading a photo,
 * so a leaked ticket costs nothing but a face.
 *
 * Server only: it holds the secret, so no client component may import it.
 */

const TICKET_HOURS = 12;

const secret = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const sign = (user: string, exp: number) => createHmac("sha256", secret()).update(`legacy-avatar|${user}|${exp}`).digest("base64url").slice(0, 32);

export function issueLegacyTicket(user: string): { ticket: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + TICKET_HOURS * 3600;
  return { ticket: `${user}.${exp}.${sign(user, exp)}`, exp };
}

/** The manager a ticket was issued to, or null when it is forged, expired or malformed. */
export function readLegacyTicket(ticket: string | null | undefined): string | null {
  const raw = typeof ticket === "string" ? ticket.trim() : "";
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [user, expText, given] = parts;
  const exp = Number(expText);
  if (!/^[0-9a-f-]{36}$/i.test(user) || !Number.isFinite(exp)) return null;
  if (exp * 1000 < Date.now()) return null;
  const want = sign(user, exp);
  if (want.length !== given.length) return null;
  try {
    if (!timingSafeEqual(Buffer.from(want), Buffer.from(given))) return null;
  } catch {
    return null;
  }
  return user;
}
