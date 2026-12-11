/* Which way the game lays itself out.

   "auto" follows the shape of the screen: a wide screen gets the 720-tall
   stage, an upright one gets the page laid out for a phone. The player can
   override that from the header, and the choice is remembered on the device. */

export const VIEW_KEY = "gsm-view";

export type ViewMode = "auto" | "landscape" | "portrait";

export function readViewMode(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "landscape" || v === "portrait" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function writeViewMode(mode: ViewMode) {
  try {
    localStorage.setItem(VIEW_KEY, mode);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

/** The orientation the game is showing right now, from where it is being drawn. */
export function shownOrientation(): "landscape" | "portrait" {
  const framed = window.self !== window.top;
  if (framed) return "landscape";
  return window.innerWidth >= window.innerHeight ? "landscape" : "portrait";
}
