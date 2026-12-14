/**
 * A one-bit marker so the game routes can send the president to his own page
 * before anything paints.
 *
 * The role lives in the database (public.presidents), so asking for it on every
 * navigation would put a round trip in front of every player's page. Instead the
 * answer is written here at the moment it is actually read - at sign-in, and on
 * the gate that already checks every game route - and the proxy only reads the
 * cookie. No cookie means no work: a player's request is never held up.
 *
 * It carries no authority. The president page and every president action still
 * check the role against the database themselves.
 */
export const PRESIDENT_COOKIE = "gsm_president";

export function rememberPresident(isPresident: boolean) {
  if (typeof document === "undefined") return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = isPresident
    ? `${PRESIDENT_COOKIE}=1; Path=/; Max-Age=2592000; SameSite=Lax${secure}`
    : `${PRESIDENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}
