"use client";

/* The picture a signing leaves in the feed, drawn away from the presentation.

   It used to be grabbed from the scene that was on screen. That tied the picture to that
   scene's life: the moment the next signing started the scene was torn down, a manager who
   skipped lost it, and a phone that was still loading the models never drew a frame at all.
   Four signings in a few minutes lost three of their four pictures that way.

   Here each signing's frame is drawn by its own short-lived scene in a host that is never on
   screen, one signing at a time. The picture no longer depends on how long the presentation
   stays up, on the next signing, or on whether the scene on screen ever became ready. */

import type { SigningSpec } from "./SigningPresentation";

type Scene = {
  ready: Promise<boolean>;
  grab: (width?: number, height?: number, at?: number) => Promise<Blob | null>;
  destroy: () => void;
};

/** The host the stills are drawn in: off screen, but a real box, because the scene reads its
    own size from the element it is mounted on. */
let host: HTMLDivElement | null = null;
const queue: SigningSpec[] = [];
/** a signing already waiting or being drawn, so the same picture is never taken twice */
const asked = new Set<string>();
let running = false;
/** when the presentation on screen started, so the picture never competes with the walk-in */
let showStartedAt = 0;
/** how long the presentation gets on its own before the still draws beside it */
const COURTESY = 3000;

function pause(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function makeHost() {
  if (host && host.isConnected) return host;
  host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:540px;height:675px;overflow:hidden;opacity:0;pointer-events:none";
  document.body.appendChild(host);
  return host;
}

/** the presentation says when it is on screen and when it is done */
export function presentationStarted() {
  showStartedAt = Date.now();
}
export function presentationEnded() {
  showStartedAt = 0;
}

/** Ask for one signing's picture. Safe to call while the presentation is playing, after it has
    closed, or with no presentation at all: the frame is drawn by this workshop either way. */
export function queueSigningStill(spec: SigningSpec) {
  if (typeof document === "undefined" || !spec.onStill) return;
  const key = `${spec.clubId}|${spec.name}|${spec.number}`;
  if (asked.has(key)) return;
  asked.add(key);
  queue.push(spec);
  void drain();
}

async function drain() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const spec = queue.shift()!;
      /* While the walk-in is on screen it has the phone to itself for a moment: two scenes at
         once is one more than a phone needs to keep the entrance smooth. A presentation that is
         still loading has not started, so it does not hold the picture back. */
      while (showStartedAt && Date.now() - showStartedAt < COURTESY) await pause(250);
      let blob = await draw(spec);
      /* one retry: a lost context or a frame that failed on the first try costs only a moment */
      if (!blob) {
        await pause(1200);
        blob = await draw(spec);
      }
      if (blob) {
        try {
          spec.onStill?.(blob);
        } catch {
          /* the signing stands without its picture */
        }
      }
    }
  } finally {
    running = false;
    asked.clear();
  }
}

async function draw(spec: SigningSpec): Promise<Blob | null> {
  const node = makeHost();
  let scene: Scene | null = null;
  try {
    const { mountSigningScene } = await import("./signingScene");
    scene = mountSigningScene(
      node,
      {
        player: { name: spec.name, number: spec.number },
        club: { id: spec.clubId, name: spec.clubName, colors: spec.colors, crest: spec.crest, pattern: "plain" },
        sponsors: spec.sponsors,
        copy: { kicker: spec.kicker ?? "NEW SIGNING" },
      },
      { shadows: true, shadowSize: 1024, dpr: 1.5 },
    ) as Scene;
    const ready = await Promise.race([scene.ready, pause(25_000).then(() => false)]);
    if (!ready) return null;
    return await scene.grab();
  } catch (e) {
    console.warn("signing still", e);
    return null;
  } finally {
    try {
      scene?.destroy();
    } catch {
      /* a scene that cannot be disposed is not a reason to lose the picture */
    }
  }
}
