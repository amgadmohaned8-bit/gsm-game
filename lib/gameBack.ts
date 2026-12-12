/** A deep link should return to a game screen rather than close the app. */
export function gameBackFallback(path: string): string | null {
  if (path === "/" || path === "/game/myteams") return null;
  if (path === "/game/contract") return "/";
  if (path === "/game/leagues") return "/game/myteams";
  if (path === "/game/team-selection") return "/game/leagues";
  if (path === "/game/final-contract") return "/game/leagues";
  if (path === "/game/dashboard" || path === "/game/manager") return "/game/myteams";
  return path.startsWith("/game/") ? "/game/dashboard" : null;
}

type NavigationEntries = { currentEntry: { index: number } | null; entries(): { url?: string | null }[] };
type WindowWithNavigation = Window & { navigation?: NavigationEntries };
export const GAME_BACK = "gsm-hardware-back";

/** Check the actual previous document when the platform exposes its history. */
export function hasGameBack(win: Window): boolean {
  const navigation = (win as WindowWithNavigation).navigation;
  const index = navigation?.currentEntry?.index ?? -1;
  const previous = index > 0 ? navigation?.entries()[index - 1]?.url : null;
  if (previous) {
    const url = new URL(previous, win.location.href);
    return url.origin === win.location.origin && (url.pathname.startsWith("/game/") || url.pathname === "/") && url.href !== win.location.href;
  }
  return false;
}
