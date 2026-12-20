"use client";

/* The signing presentation: after a manager signs a player, the new signing walks in holding
   his own shirt - his name, his number, his club's colours - turns once each way for the
   cameras and holds. It is the same scene the design was approved on, run live rather than
   played back as a video, so any player the game produces can be presented without a render.

   Two things keep it smooth on a phone: it runs on its own frame budget (30 draws a second,
   which is all a slow camera move needs) and it mounts a lighter tier on small screens - no
   shadow map, capped pixel ratio, canvas scaled up by CSS instead of shaded at full size. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { readSettings } from "@/lib/settings";
import { playClip } from "@/lib/sound";
import "./signingPresentation.css";

export type SigningSpec = {
  name: string;
  number: number;
  clubId: string;
  clubName: string;
  colors: [string, string];
  crest: string;
  sponsors: { name: string; logo: string }[];
  kicker?: string;
  /** called once with the frame of the hold, so the signing can leave a picture in the feed */
  onStill?: (blob: Blob) => void;
};

type Scene = {
  ready: Promise<boolean>;
  renderAt: (t: number) => void;
  grab: (width?: number, height?: number, at?: number) => Promise<Blob | null>;
  stats: () => { calls: number; triangles: number };
  destroy: () => void;
};

type Controller = { present: (spec: SigningSpec) => void };
const Ctx = createContext<Controller | null>(null);

/** the authored timeline: walk in, raise, hold, two small turns, back to centre */
const DURATION = 10_400;
/** the mixed track for that timeline: hall, cameras, applause */
const SOUND = "/signing/signing-sound.m4a";
/** his own choice for this scene, kept on the device */
const SOUND_KEY = "gsm-signing-sound";

function phone() {
  if (typeof window === "undefined") return false;
  const narrow = window.matchMedia("(max-width: 820px)").matches;
  return narrow || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function SigningPresentationProvider({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const core = useRef<Scene | null>(null);
  const frame = useRef(0);
  const [spec, setSpec] = useState<SigningSpec | null>(null);
  const [failed, setFailed] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const clip = useRef<{ stop: () => void } | null>(null);
  const startedAt = useRef(0);

  const close = useCallback(() => {
    cancelAnimationFrame(frame.current);
    clip.current?.stop();
    clip.current = null;
    core.current?.destroy();
    core.current = null;
    setSpec(null);
    setFailed(false);
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SOUND_KEY);
      if (stored === "0") setSoundOn(false);
      else if (stored !== "1" && !readSettings().sound) setSoundOn(false);
    } catch {
      /* no storage: sound stays on */
    }
  }, []);

  /* The scene is imported only when a signing actually happens: a manager who never signs never
     pays for the engine, the models or the room. */
  useEffect(() => {
    if (!spec || !host.current) return;
    let cancelled = false;
    const node = host.current;
    const light = phone();
    let previous = 0;
    void import("./signingScene").then(({ mountSigningScene }) => {
      if (cancelled) return;
      const scene = mountSigningScene(
        node,
        {
          player: { name: spec.name, number: spec.number },
          club: { id: spec.clubId, name: spec.clubName, colors: spec.colors, crest: spec.crest, pattern: "plain" },
          sponsors: spec.sponsors,
          copy: { kicker: spec.kicker ?? "NEW SIGNING" },
        },
        {
          shadows: !light,
          shadowSize: 1024,
          dpr: light ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2),
        },
      ) as Scene;
      core.current = scene;
      void scene.ready.then(async (ok) => {
        if (cancelled) return;
        if (!ok) {
          setFailed(true);
          return;
        }
        /* The picture for the feed is taken before the walk-in starts, from the same hold the
           presentation ends on: a manager who skips the scene still leaves his signing in the
           feed, and the still is identical on every device. */
        if (spec.onStill) {
          try {
            const blob = await scene.grab();
            if (blob && !cancelled) spec.onStill(blob);
          } catch {
            /* the signing stands without its picture */
          }
        }
        if (cancelled) return;
        const started = performance.now();
        startedAt.current = started;
        /* The sound starts with the picture, from the same tap that completed the signing - the
           gesture a phone needs before it will play anything. */
        if (soundOn) void playClip(SOUND).then((handle) => { clip.current = handle; });
        const tick = (now: number) => {
          const t = (now - started) / 1000;
          /* A slow camera move does not need 60 draws a second: 30 holds it smooth and halves
             the work the GPU does. */
          if (now - previous >= 32) {
            previous = now;
            scene.renderAt(Math.min(t, DURATION / 1000));
          }
          if (t * 1000 < DURATION) frame.current = requestAnimationFrame(tick);
          else close();
        };
        frame.current = requestAnimationFrame(tick);
      });
    }).catch((e) => {
      console.error("signing scene could not load", e);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame.current);
      core.current?.destroy();
      core.current = null;
    };
  }, [spec, close, soundOn]);

  /* The controller identity must be stable: a fresh object every render would re-fire the
     effect that starts a presentation, and each firing would set state again. */
  const controller = useMemo(() => ({ present: setSpec }), []);
  return (
    <Ctx.Provider value={controller}>
      {children}
      <section className={`signing-show${spec ? " is-active" : ""}`} aria-hidden={!spec} aria-label={spec ? `${spec.name} signing presentation` : undefined} role={spec ? "dialog" : undefined}>
        <div className="signing-show-canvas" ref={host} aria-hidden="true" />
        {spec && (
          <>
            <div className="signing-show-top">
              <span>{spec.clubName}</span>
              <div className="signing-show-actions">
                <button
                  type="button"
                  aria-pressed={soundOn}
                  onClick={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    try {
                      localStorage.setItem(SOUND_KEY, next ? "1" : "0");
                    } catch {
                      /* private mode: the choice lasts this session */
                    }
                    if (!next) {
                      clip.current?.stop();
                      clip.current = null;
                    } else {
                      const offset = (performance.now() - startedAt.current) / 1000;
                      void playClip(SOUND, offset).then((handle) => { clip.current = handle; });
                    }
                  }}
                >
                  {soundOn ? "Sound off" : "Sound on"}
                </button>
                <button type="button" onClick={close}>
                  Skip
                </button>
              </div>
            </div>
            {failed && (
              <div className="signing-show-card">
                <span className="signing-show-kicker">{spec.kicker ?? "NEW SIGNING"}</span>
                <strong>{spec.name}</strong>
                <span className="signing-show-num">{spec.number}</span>
                <button type="button" onClick={close}>
                  Continue
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </Ctx.Provider>
  );
}

/** Warm the engine and the three models while the manager is still browsing the transfer market,
    so the signing that follows does not wait on 2 MB of downloads. Safe to call more than once:
    the browser serves the files from its cache the second time. */
let warmed = false;
export function preloadSigningPresentation() {
  if (warmed) return;
  warmed = true;
  void import("./signingScene");
  void fetch(SOUND, { cache: "force-cache" }).catch(() => {});
  for (const file of ["agent.glb", "jersey-b.glb", "wall.glb"]) {
    void fetch(`/signing/${file}`, { cache: "force-cache" }).catch(() => {});
  }
}

/** Present a completed signing. Does nothing outside the provider. */
export function useSigningPresentation() {
  const controller = useContext(Ctx);
  return useCallback(
    (spec: SigningSpec) => {
      controller?.present(spec);
    },
    [controller],
  );
}
