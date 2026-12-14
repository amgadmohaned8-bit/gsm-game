import { NextResponse, type NextRequest } from "next/server";
import { PRESIDENT_COOKIE } from "./lib/presidentCookie";

/**
 * The president account never belongs on the club side, and the club shell
 * should not paint for him first. Deciding that here means the redirect happens
 * before any of the game layout reaches the screen.
 *
 * The role itself cannot be read here: it is a row in the database, and asking
 * for it would put a round trip in front of every player. So this reads only the
 * marker the sign-in writes (lib/presidentCookie.ts). A signed-out visitor, and
 * every ordinary player, has nothing to match and is passed straight through
 * with no network call at all.
 */
export function proxy(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith("/game")) return NextResponse.next();

  // No session, no redirect: a signed-out visitor keeps browsing the club side
  // (and the sign-in form) exactly as before, even if a stale marker is present.
  const signedIn = req.cookies.getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  if (!signedIn) return NextResponse.next();

  if (req.cookies.get(PRESIDENT_COOKIE)?.value !== "1") return NextResponse.next();

  return NextResponse.redirect(new URL("/president", req.url));
}

export const config = { matcher: ["/game/:path*"] };
