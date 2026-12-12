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

/** The orientation the game is showing right now: the shape of the box it is drawn in.
    Inside the stage frame that box is the stage itself, so a phone-shaped stage reads
    portrait and the 720-tall stage reads landscape. */
export function shownOrientation(): "landscape" | "portrait" {
  return window.innerWidth >= window.innerHeight ? "landscape" : "portrait";
}
