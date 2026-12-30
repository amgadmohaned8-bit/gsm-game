/**
 * The manager photos that were stored before the bucket was private.
 *
 * manager_contracts.avatar holds a public storage address written when the manager-avatars
 * bucket was public. The bucket is private now, so that address answers 404. Nothing stored
 * changes: the same value is read, the object path is taken out of it, and the picture is
 * fetched through /api/avatar/legacy, which is the only way in.
 *
 * The route needs a ticket: a short string this server signed for a signed-in manager. One
 * ticket covers every photo and lives in sessionStorage for the visit, so a screen with a list
 * of friends asks for it once and then draws every face.
 */

export const LEGACY_AVATAR_BUCKET = "manager-avatars";

/** the shape of an object in the bucket: one folder per manager, one file in it */
export const LEGACY_AVATAR_PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9._% -]+\.(png|jpe?g|webp)$/i;

const PUBLIC_PREFIX = `/storage/v1/object/public/${LEGACY_AVATAR_BUCKET}/`;

/**
 * The object path inside the bucket, from the address the row holds.
 *
 * A full public address, a bare path, or a path with a query string all resolve; anything else
 * (an empty value, a data: URL from the upload preview, a picture from somewhere else) is not a
 * legacy avatar and comes back as null so the caller can leave it alone.
 */
export function legacyAvatarPath(value: string | null | undefined): string | null {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  let path = raw;
  const cut = path.indexOf(PUBLIC_PREFIX);
  if (cut >= 0) path = path.slice(cut + PUBLIC_PREFIX.length);
  path = path.split("?")[0].split("#")[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  /* a decoded name may carry a space; it may never climb out of its folder */
  if (path.includes("..")) return null;
  return LEGACY_AVATAR_PATH.test(path) ? path : null;
}

/** Is this value a manager photo from the old public bucket? */
export const isLegacyAvatar = (value: string | null | undefined): boolean => legacyAvatarPath(value) !== null;

/** The address a screen draws, with the ticket this visit holds. */
export function legacyAvatarUrl(path: string, ticket: string): string {
  return `/api/avatar/legacy?image=${encodeURIComponent(path)}&t=${encodeURIComponent(ticket)}`;
}

/** The picture to draw for a stored value: the legacy route when it is one, the value itself otherwise. */
export function legacyAvatarSrc(value: string | null | undefined, ticket: string | null | undefined): string | null {
  const path = legacyAvatarPath(value);
  if (!path) return typeof value === "string" && value.trim() ? value.trim() : null;
  return ticket ? legacyAvatarUrl(path, ticket) : null;
}

/* ---------- the ticket, once per visit ---------- */

const TICKET_KEY = "gsm-avatar-ticket";
let pending: Promise<string | null> | null = null;

function stored(): { t: string; exp: number } | null {
  try {
    const raw = sessionStorage.getItem(TICKET_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { t?: string; exp?: number };
    if (!value?.t || !value.exp) return null;
    if (value.exp * 1000 < Date.now() + 60_000) return null;
    return { t: value.t, exp: value.exp };
  } catch {
    return null;
  }
}

/**
 * A ticket for this visit, or null when the server would not give one.
 *
 * Held for the whole visit and shared by every screen, so a feed, a friends list and a profile
 * cost one request between them. A failure is not cached: the next screen tries again.
 */
export function legacyAvatarTicket(fetchTicket: () => Promise<{ ticket?: string; exp?: number } | null>): Promise<string | null> {
  const held = stored();
  if (held) return Promise.resolve(held.t);
  if (pending) return pending;
  pending = (async () => {
    try {
      const answer = await fetchTicket();
      const ticket = typeof answer?.ticket === "string" ? answer.ticket : "";
      const exp = Number(answer?.exp);
      if (!ticket || !Number.isFinite(exp)) return null;
      try {
        sessionStorage.setItem(TICKET_KEY, JSON.stringify({ t: ticket, exp }));
      } catch {
        /* a shut store only means the next screen asks again */
      }
      return ticket;
    } catch {
      return null;
    } finally {
      pending = null;
    }
  })();
  return pending;
}
