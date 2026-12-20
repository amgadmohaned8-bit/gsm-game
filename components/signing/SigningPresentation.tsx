"use client";

/* The signing presentation: after a manager signs a player, the new signing walks in holding
   his own shirt - his name, his number, his club's colours - turns once each way for the
   cameras and holds. It is the same scene the design was approved on, run live rather than
   played back as a video, so any player the game produces can be presented without a render.

   Two things keep it smooth on a phone: it runs on its own frame budget (30 draws a second,
   which is all a slow camera move needs) and it mounts a lighter tier on small screens - no
   shadow map, capped pixel ratio, canvas scaled up by CSS instead of shaded at full size. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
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
/** How long the scene has to put its first frame up before the card takes over. */
const READY_DEADLINE = 10_000;
/** The picture for the feed never holds the walk-in up. */
const STILL_DEADLINE = 1_200;
/** The overlay never outlives this, whatever the scene does. */
const HARD_STOP = DURATION + 5_000;
/** A card that took over from the scene closes itself, so nothing is left on the page. */
const CARD_LIFE = 8_000;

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
  /* true once the first frame is drawn: until then the overlay says what it is waiting for */
  const [playing, setPlaying] = useState(false);
  const clip = useRef<{ stop: () => void } | null>(null);
  const startedAt = useRef(0);
  const soundRef = useRef(true);
  const pathname = usePathname();
  const oldPath = useRef(pathname);

  const close = useCallback(() => {
    cancelAnimationFrame(frame.current);
    clip.current?.stop();
    clip.current = null;
    core.current?.destroy();
    core.current = null;
    setSpec(null);
    setFailed(false);
    setPlaying(false);
  }, []);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  /* The overlay is fixed above every page, so leaving the screen has to take it down: a route
     change closes the presentation instead of leaving it over the next page. */
  useEffect(() => {
    if (pathname === oldPath.current) return;
    oldPath.current = pathname;
    close();
  }, [pathname, close]);

  /* Off-screen the frames stop, so the timeline would freeze with the overlay still up. A
     presentation nobody is watching ends rather than waiting on top of the page. */
  useEffect(() => {
    if (!spec) return;
    const onVisibility = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [spec, close]);

  /* The card is the fallback for a scene that cannot draw; it does not stay on the page either. */
  useEffect(() => {
    if (!spec || !failed) return;
    const timer = window.setTimeout(close, CARD_LIFE);
    return () => window.clearTimeout(timer);
  }, [spec, failed, close]);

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
     pays for the engine, the models or the room. However the scene behaves, the presentation
     ends: if its first frame has not arrived by the deadline the card takes over, a frame that
     throws hands over to the card too, and a hard stop always takes the overlay down. A phone
     that cannot draw the scene still completes the signing. */
  useEffect(() => {
    if (!spec) return;
    const node = host.current;
    if (!node) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    let late = false;
    const light = phone();
    let previous = 0;
    const deadline = window.setTimeout(() => {
      if (cancelled) return;
      /* The card is up and this scene has missed its moment: it does not start playing over it. */
      late = true;
      setFailed(true);
    }, READY_DEADLINE);
    const hardStop = window.setTimeout(() => {
      if (!cancelled) close();
    }, HARD_STOP);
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
      void scene.ready
        .then(async (ok) => {
          if (cancelled) return;
          if (!ok) {
            setFailed(true);
            return;
          }
          window.clearTimeout(deadline);
          if (late) return;
          const started = performance.now();
          startedAt.current = started;
          /* The sound starts with the picture, from the same tap that completed the signing - the
             gesture a phone needs before it will play anything. */
          if (soundRef.current) void playClip(SOUND).then((handle) => { if (!cancelled) clip.current = handle; });
          const tick = (now: number) => {
            if (cancelled) return;
            const t = (now - started) / 1000;
            /* A slow camera move does not need 60 draws a second: 30 holds it smooth and halves
               the work the GPU does. */
            if (now - previous >= 32) {
              previous = now;
              try {
                scene.renderAt(Math.min(t, DURATION / 1000));
              } catch (e) {
                console.error("signing frame", e);
                setFailed(true);
                return;
              }
            }
            if (t * 1000 < DURATION) frame.current = requestAnimationFrame(tick);
            else close();
          };
          setPlaying(true);
          frame.current = requestAnimationFrame(tick);
          /* The picture for the feed is the hold, drawn at a fixed size, so it is the same on his
             phone and on a desktop. It is taken once the presentation is already drawing - never
             in front of it - so a slow still costs the walk-in nothing, and a still that cannot be
             taken costs only the picture. */
          if (spec.onStill) {
            const still = spec.onStill;
            window.setTimeout(() => {
              if (cancelled) return;
              void Promise.race([
                scene.grab().catch(() => null),
                new Promise<null>((resolve) => window.setTimeout(() => resolve(null), STILL_DEADLINE)),
              ]).then((blob) => {
                if (blob && !cancelled) {
                  try {
                    still(blob);
                  } catch {
                    /* the signing stands without its picture */
                  }
                }
              });
            }, 400);
          }
        })
        .catch((e) => {
          console.error("signing scene", e);
          if (!cancelled) setFailed(true);
        });
    }).catch((e) => {
      console.error("signing scene could not load", e);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
      window.clearTimeout(hardStop);
      cancelAnimationFrame(frame.current);
      core.current?.destroy();
      core.current = null;
    };
  }, [spec, close]);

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
            {!failed && !playing && (
              /* Between the tap and the first frame the overlay is not blank: it says who has
                 signed and that the scene is coming, which is what the black screen was missing. */
              <div className="signing-show-loading" role="status">
                <span className="signing-show-kicker">{spec.kicker ?? "NEW SIGNING"}</span>
                <strong>{spec.name}</strong>
                <span className="signing-show-num">{spec.number}</span>
                <em>Loading the presentation…</em>
              </div>
            )}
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
