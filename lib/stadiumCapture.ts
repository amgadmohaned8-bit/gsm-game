"use client";

/**
 * One stand of the round, rendered on the client and stored on the server.
 *
 * The round's terraces are pictures taken inside the stadium, not the uploaded artwork pasted
 * into a card, so they can only be made where the stadium can be drawn: on a manager's screen.
 *
 * Two things this module is careful about, because both went wrong before:
 *
 * 1. It never runs while the manager is reading something. A capture mounts a whole 3D scene and
 *    prints a 1440x960 frame, and on a phone that is seconds of work on the one thread that also
 *    paints the screen - on a device with no GPU it is minutes. So the run waits until the screen
 *    it was started from has painted and is interactive, and it hands the thread back between
 *    stands, so a button pressed in the middle of a run answers.
 * 2. A stand that is already stored is never rendered again. The server says which stands the
 *    round still needs (`need`), and that list is empty on almost every visit, so coming back to
 *    the screen costs nothing at all.
 *
 * The pictures themselves are unchanged: the same stand, the same camera, the same 1440x960
 * WebP. Only the way the work is scheduled changed.
 */

import { supabase } from "@/lib/supabase";
import type { StadiumSection, StadiumTifos } from "@/lib/stadiumTifo";
import { planStands } from "@/lib/stadiumCapturePlan";

/** what /api/stadium/round answers, without importing the server module */
export type RoundStand = {
  id: string;
  name: string;
  logo: string;
  colors: [string, string];
  hasTifo: boolean;
  capture: { section: StadiumSection; url: string } | null;
  need: { section: StadiumSection; tifo: { version: string; imageUrl: string | null; style: "cloth" | "cutout" } | null } | null;
};
export type RoundManifest = { matchday: number; season: string; complete: boolean; clubs: RoundStand[] };

/** the stands of the round that already have a picture, in the shape the feed's post takes */
export type RoundTifos = {
  matchday: number;
  clubs: { id: string; name: string; logo: string; section: string; url: string; hasTifo: boolean }[];
};

/** how long a mounted scene gets to come up, and how long the camera gets to settle */
const MOUNT_TIMEOUT = 20000;
const SETTLE_MS = 1400;

async function token(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** the round as the server sees it, or null when it cannot be read right now */
export async function readRound(): Promise<RoundManifest | null> {
  const bearer = await token();
  if (!bearer) return null;
  try {
    const answer = await fetch("/api/stadium/round", { headers: { Authorization: `Bearer ${bearer}` }, cache: "no-store" });
    if (!answer.ok) return null;
    return (await answer.json()) as RoundManifest;
  } catch {
    return null;
  }
}

/** the pictures the round already has, for the feed's recap; undefined when there are none */
export function capturedStands(manifest: RoundManifest | null): RoundTifos | undefined {
  const done = (manifest?.clubs ?? []).filter((club) => club.capture?.url);
  if (!done.length) return undefined;
  return {
    matchday: manifest!.matchday,
    clubs: done.map((club) => ({
      id: club.id, name: club.name, logo: club.logo,
      section: club.capture!.section, url: club.capture!.url, hasTifo: club.hasTifo,
    })),
  };
}

/** whether the round still wants a picture from this screen */
export const standsMissing = (manifest: RoundManifest | null): boolean => !!manifest?.clubs.some((club) => club.need);

/* ---------- handing the thread back ---------- */

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame !== "function") return resolve();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

/** resolves when the browser is idle, or after a short cap so a busy screen still gets served */
const whenIdle = (): Promise<void> =>
  new Promise((resolve) => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof idle === "function") idle(() => resolve(), { timeout: 2000 });
    else window.setTimeout(resolve, 120);
  });

/** the last capture run's timings, for the on-screen proof: only on a page that asks for them */
type CaptureReport = { matchday: number; mountMs: number; stands: { club: string; ms: number; stored: boolean }[]; totalMs: number };
const report = (value: CaptureReport | null) => {
  if (typeof window === "undefined") return;
  if (!/[?&]capturedebug=1/.test(window.location.search)) return;
  (window as Window & { __gsmCapture?: CaptureReport | null }).__gsmCapture = value;
};

/* ---------- the run ---------- */

/**
 * Renders the stands the round is still missing and sends them, at most `max` of them.
 *
 * The feed asks for one, so leaving the screen costs nothing. The end of the manager's own match
 * asks for all of them, because that is the one moment in the day he is certain to be there.
 *
 * Returns how many pictures were stored, so the caller can read the round again.
 */
export async function captureStands(max = 1): Promise<number> {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2) return 0;
  const bearer = await token();
  if (!bearer) return 0;
  const manifest = await readRound();
  if (!manifest || !manifest.complete) return 0;
  const missing = planStands(manifest.clubs, max);
  /* every stand already has its picture: this is the common case, and it mounts nothing */
  if (!missing.length) return 0;

  /* the screen that started the run has painted and settled before any stadium is built */
  await nextPaint();
  await whenIdle();

  const startedAt = performance.now();
  const run = new CaptureRun(manifest.matchday, bearer);
  let stored = 0;
  const timings: CaptureReport["stands"] = [];
  try {
    for (const club of missing) {
      /* a manager who put the phone down, or walked to another screen, is not asked to pay for
         a stand now: the next visit takes the rest */
      if (typeof document !== "undefined" && document.hidden) break;
      const at = performance.now();
      const ok = await run.captureOne(club);
      timings.push({ club: club.id, ms: Math.round(performance.now() - at), stored: ok });
      if (ok) stored += 1;
      report({ matchday: manifest.matchday, mountMs: run.mountMs, stands: timings, totalMs: Math.round(performance.now() - startedAt) });
      if (ok) {
        /* the round has one more terrace: whoever is listening (the recap, an open feed) can show
           it now instead of waiting for the whole run */
        window.dispatchEvent(new CustomEvent("gsm:round-stand", { detail: { matchday: manifest.matchday, club: club.id, section: club.need?.section ?? null } }));
      }
      /* the thread goes back to the screen between stands, so a tap lands while the run goes on */
      await nextPaint();
    }
  } finally {
    run.dispose();
    report({ matchday: manifest.matchday, mountMs: run.mountMs, stands: timings, totalMs: Math.round(performance.now() - startedAt) });
  }
  return stored;
}

/**
 * One stadium, used for every stand of the run.
 *
 * It used to be a fresh scene per stand, because a mount that rendered several frames in a row
 * died on the first frame of a phone and left the rest of the round empty. The mount is the
 * expensive part of a capture - the geometry, the textures, the shader compile - so paying it
 * once per stand is what made the end of a match freeze. It is paid once here instead, and a
 * stand whose grab fails drops the scene and gets a new one, so the old failure is still
 * survivable: the run continues on a fresh mount rather than ending the round.
 */
class CaptureRun {
  mountMs = 0;
  private view: { update: (v: { colors: [string, string]; tifos: StadiumTifos; focus: StadiumSection }) => void; grab: (section?: StadiumSection) => Promise<Blob | null>; destroy: () => void } | null = null;
  private host: HTMLDivElement | null = null;

  constructor(private matchday: number, private bearer: string) {}

  async captureOne(club: RoundStand): Promise<boolean> {
    const need = club.need;
    if (!need) return false;
    const view = await this.ensure();
    if (!view) return false;
    const tifos: StadiumTifos = need.tifo
      ? { [need.section]: { section: need.section, version: need.tifo.version, imageUrl: need.tifo.imageUrl, updatedAt: new Date().toISOString(), style: need.tifo.style } }
      : {};
    view.update({ colors: club.colors, tifos, focus: need.section });
    // the camera settles and the print decodes before the frame is taken
    await new Promise((settle) => window.setTimeout(settle, SETTLE_MS));
    const blob = await view.grab(need.section);
    if (!blob) {
      /* the scene is no good any more: drop it, so the next stand starts from a fresh mount */
      this.dispose();
      return false;
    }
    const sent = await fetch(`/api/stadium/round?matchday=${this.matchday}&club=${club.id}&section=${need.section}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.bearer}`, "Content-Type": "application/octet-stream" },
      body: blob,
    });
    return sent.ok;
  }

  dispose(): void {
    try { this.view?.destroy(); } catch { /* a scene that is already gone is gone */ }
    this.view = null;
    this.host?.remove();
    this.host = null;
  }

  private async ensure() {
    if (this.view) return this.view;
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;left:-10000px;top:0;width:480px;height:320px;pointer-events:none;visibility:hidden";
    document.body.appendChild(host);
    this.host = host;
    const at = performance.now();
    try {
      const { mountStadiumDisplay } = await import("@/components/stadium/cairoSceneAdapter");
      const view = await new Promise<ReturnType<typeof mountStadiumDisplay> | null>((resolve) => {
        const timer = window.setTimeout(() => resolve(null), MOUNT_TIMEOUT);
        const scene = mountStadiumDisplay(host, {
          /* the Cairo mount calls this before mountStadiumDisplay has returned, so `scene` does
             not exist yet: reading it here threw and no picture was ever taken. A tick later it does. */
          ready: () => { window.clearTimeout(timer); void Promise.resolve().then(() => resolve(scene)); },
          unavailable: () => { window.clearTimeout(timer); resolve(null); },
          artError: () => undefined,
        });
      });
      if (!view) { this.host?.remove(); this.host = null; return null; }
      this.mountMs = Math.round(performance.now() - at);
      this.view = view;
      return view;
    } catch {
      this.host?.remove();
      this.host = null;
      return null;
    }
  }
}
