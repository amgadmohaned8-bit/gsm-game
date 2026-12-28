"use client";

/**
 * One stand of the round, rendered on the client and stored on the server.
 *
 * The round's terraces are pictures taken inside the stadium, not the uploaded artwork pasted
 * into a card, so they can only be made where the stadium can be drawn: on a manager's screen.
 * This module is the one place that does it, and it does exactly one stand per call.
 *
 * One per call is the point. The first version rendered all six stands of the room in one run,
 * so leaving the screen after the first frame threw the other five away and left the round's
 * recap with a single terrace for hours. One stand is two seconds of work, and the next visit
 * (or the end of the manager's own match) takes the next one.
 */

import { supabase } from "@/lib/supabase";
import type { StadiumSection, StadiumTifos } from "@/lib/stadiumTifo";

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

/**
 * Renders the stands the round is still missing and sends them, at most `max` of them.
 *
 * Every stand gets its own stadium mount: one mount that took several frames in a row was the
 * thing that died on the first frame of a phone and left the rest of the round empty. A stand
 * that fails ends the run instead of taking the whole round down with it, and the ones already
 * stored stay stored.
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
  const missing = manifest.clubs.filter((club) => club.need).slice(0, Math.max(1, max));
  let stored = 0;
  for (const club of missing) {
    const need = club.need;
    if (!need) continue;
    const ok = await captureOne(manifest.matchday, club, need, bearer);
    if (!ok) break;
    stored += 1;
  }
  return stored;
}

/** One stand, one mount, one frame: the whole of the work for a single picture. */
async function captureOne(
  matchday: number,
  club: RoundStand,
  need: NonNullable<RoundStand["need"]>,
  bearer: string
): Promise<boolean> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:480px;height:320px;pointer-events:none;visibility:hidden";
  document.body.appendChild(host);
  try {
    const { mountStadiumDisplay } = await import("@/components/stadium/cairoSceneAdapter");
    const view = await new Promise<ReturnType<typeof mountStadiumDisplay> | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), 20000);
      const scene = mountStadiumDisplay(host, {
        /* the Cairo mount calls this before mountStadiumDisplay has returned, so `scene` does
           not exist yet: reading it here threw and no picture was ever taken. A tick later it does. */
        ready: () => { window.clearTimeout(timer); void Promise.resolve().then(() => resolve(scene)); },
        unavailable: () => { window.clearTimeout(timer); resolve(null); },
        artError: () => undefined,
      });
    });
    if (!view) return false;
    const tifos: StadiumTifos = need.tifo
      ? { [need.section]: { section: need.section, version: need.tifo.version, imageUrl: need.tifo.imageUrl, updatedAt: new Date().toISOString(), style: need.tifo.style } }
      : {};
    view.update({ colors: club.colors, tifos, focus: need.section });
    // the camera settles and the print decodes before the frame is taken
    await new Promise((settle) => window.setTimeout(settle, 1400));
    const blob = await view.grab(need.section);
    if (!blob) { view.destroy(); return false; }
    const sent = await fetch(`/api/stadium/round?matchday=${matchday}&club=${club.id}&section=${need.section}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/octet-stream" },
      body: blob,
    });
    view.destroy();
    return sent.ok;
  } catch {
    return false;
  } finally {
    host.remove();
  }
}
