// The club stadium's 3D display, on the procedural Cairo bowl.
//
// The manager's screen shows one ground: this one. The model that used to stand here has been
// replaced by a Cairo stadium built in code - a 105 x 68 pitch, an eight-lane track, two tiers, a
// roof over the west stand and the city around it - and everything the screen does is drawn on it:
// the seats and the crowd wear the club's colours, his print hangs on the stand he picked, and the
// camera moves between three views - from the pitch, from the air, and from the top of the stand
// he is looking at - in one eased move each time, then holds still.

import type { StadiumSection, StadiumTifos, TifoStyle } from "@/lib/stadiumTifo";
import { BASE, DIM, type CameraPreset } from "./cairo3d/constants";
import { StadiumScene } from "./cairo3d/StadiumScene";
import type { TifoSection } from "./cairo3d/tifo";
import { cairoShot } from "./cairoShots";

export type CameraView = "pitch" | "air" | "stand";

export type View = {
  colors: [string, string];
  tifos: StadiumTifos;
  focus: StadiumSection | null;
  sheets?: boolean;
  view?: CameraView;
};

/* Where the screen looks from. Every ring of the bowl is a capsule: straight sides at
   |x| = BASE.W + d for |z| <= BASE.L - BASE.W, and arcs of radius BASE.W + d centred on
   (0, +-BASE.L -+ BASE.W) at the two ends. A fan in the top tier of a stand sits on that offset
   curve, so a "from the stand" shot is a point on it, a few rows below the very top, at the height
   an eye up there clears the row in front. */
const SIDE_X = BASE.W + DIM.upperBackD - 6;
const END_Z = BASE.L + DIM.upperBackD - 6;
const ROW_D = 46; // radial offset of the top rows of the upper tier
const ROW_R = BASE.W + ROW_D;
const ARC_Z = BASE.L - BASE.W; // centre of the two end arcs, at any offset
const ROW_Y =
  DIM.upperY + ((ROW_D - DIM.upperFrontD) / DIM.upperTread) * DIM.upperRiser + 1.15;
const onEndArc = (deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [ROW_R * Math.sin(a), ARC_Z + ROW_R * Math.cos(a)];
};
const endPose = onEndArc(22);

/* Up in the top tier of the stand opposite the one he picked, never square on: from there the
   pitch is under the eye and the print on his stand is across it, in frame. */
const STAND_POSE: Record<StadiumSection, CameraPreset> = {
  goal_end: { id: "stand-goal", label: "From the stand", hint: "", position: [-endPose[0], ROW_Y, -endPose[1]], target: [4, 7, 72], fov: 54 },
  left_sideline: { id: "stand-left", label: "From the stand", hint: "", position: [ROW_R, ROW_Y, -30], target: [-46, 7, 14], fov: 54 },
  right_sideline: { id: "stand-right", label: "From the stand", hint: "", position: [-ROW_R, ROW_Y, 30], target: [46, 7, -14], fov: 54 },
};

/* The air shot stays close enough that the two long stands fill the frame, rather than the whole
   city around them. */
const AIR_POSE: CameraPreset = {
  id: "air-close",
  label: "From the air",
  hint: "",
  position: [128, 96, 150],
  target: [0, 6, 0],
  fov: 50,
};

const PITCH_POSE: CameraPreset = {
  id: "pitch",
  label: "From the pitch",
  hint: "",
  position: [26, 4.2, 68],
  target: [-6, 3.4, -10],
  fov: 46,
};

/* From the pitch, the shot looks at the stand he is working on, so a stand he picks comes to him
   rather than leaving him looking the other way. */
const PITCH_ON_STAND: Record<StadiumSection, CameraPreset> = {
  goal_end: { id: "pitch-goal", label: "From the pitch", hint: "", position: [0, 5.5, -34], target: [0, 13, END_Z], fov: 52 },
  left_sideline: { id: "pitch-left", label: "From the pitch", hint: "", position: [-34, 5.5, 0], target: [SIDE_X, 13, 0], fov: 52 },
  right_sideline: { id: "pitch-right", label: "From the pitch", hint: "", position: [34, 5.5, 0], target: [-SIDE_X, 13, 0], fov: 52 },
};

/* From the air, the shot tips toward the stand he picked, so his print is read from above
   instead of sitting on the edge of the frame. */
const AIR_ON_STAND: Record<StadiumSection, CameraPreset> = {
  goal_end: { id: "air-goal", label: "From the air", hint: "", position: [-62, 98, -158], target: [0, 8, 22], fov: 50 },
  left_sideline: { id: "air-left", label: "From the air", hint: "", position: [-158, 98, 62], target: [22, 8, 0], fov: 50 },
  right_sideline: { id: "air-right", label: "From the air", hint: "", position: [-158, 98, -62], target: [22, 8, 0], fov: 50 },
};

const poseFor = (view: CameraView, focus: StadiumSection | null): CameraPreset => {
  if (view === "air") return focus ? AIR_ON_STAND[focus] : AIR_POSE;
  if (view === "stand") return STAND_POSE[focus ?? "goal_end"];
  return focus ? PITCH_ON_STAND[focus] : PITCH_POSE;
};

type SectionArt = { url: string; style: TifoStyle; size: number };

export function mountCairoDisplay(
  host: HTMLDivElement,
  callbacks: { ready: () => void; unavailable: () => void }
) {
  let scene: StadiumScene;
  try {
    scene = new StadiumScene({
      container: host,
      presetId: "pitch",
      moodIndex: 3,
      colors: ["#178958", "#ffffff"],
      onError: () => callbacks.unavailable(),
    });
  } catch {
    callbacks.unavailable();
    return null as never;
  }

  const images = new Map<string, HTMLImageElement>();
  const art = new Map<StadiumSection, SectionArt | null>();
  let colors: [string, string] = ["#178958", "#ffffff"];
  let poseId = "pitch";
  let alive = true;
  /* prints still on their way, and whether one of them never arrived */
  const pending = new Set<Promise<void>>();
  let broken = false;

  const draw = (section: StadiumSection, spec: SectionArt | null, img: HTMLImageElement | null) => {
    scene.setTifo(section as TifoSection, spec && img ? { style: spec.style, size: spec.size, image: img } : null);
  };

  const load = (section: StadiumSection, spec: SectionArt | null) => {
    const before = art.get(section) ?? null;
    if (before?.url === spec?.url && before?.style === spec?.style && before?.size === spec?.size) return;
    art.set(section, spec);
    if (!spec) {
      draw(section, null, null);
      return;
    }
    const hit = images.get(spec.url);
    if (hit) {
      draw(section, spec, hit);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settle = () => {};
    const arriving = new Promise<void>((resolve) => { settle = resolve; });
    pending.add(arriving);
    void arriving.then(() => pending.delete(arriving));
    img.onload = () => {
      settle();
      if (!alive) return;
      images.set(spec.url, img);
      const now = art.get(section);
      if (now?.url === spec.url) draw(section, now, img);
    };
    img.onerror = () => {
      broken = true;
      settle();
      if (!alive) return;
      art.set(section, null);
      draw(section, null, null);
    };
    img.src = spec.url;
  };

  /* a test hook, only on a page that asks for it, so the render harness can drive the camera */
  if (typeof window !== "undefined" && /[?&]debug=1/.test(window.location.search)) {
    (window as unknown as Record<string, unknown>).__cairo = scene;
  }
  callbacks.ready();

  return {
    update(next: View) {
      if (!alive) return;
      if (next.colors[0] !== colors[0] || next.colors[1] !== colors[1]) {
        colors = next.colors;
        scene.setClubColors(colors);
      }
      for (const section of ["goal_end", "left_sideline", "right_sideline"] as StadiumSection[]) {
        const tifo = next.tifos[section];
        const style: TifoStyle = next.sheets ? "sheets" : ((tifo?.style as TifoStyle) ?? "cloth");
        load(
          section,
          tifo?.imageUrl ? { url: tifo.imageUrl, style, size: Math.max(0.5, Math.min(1, tifo.size ?? 1)) } : null
        );
      }
      const view = next.view ?? (next.focus ? "stand" : "pitch");
      const pose = poseFor(view, next.focus);
      if (pose.id !== poseId) {
        poseId = pose.id;
        scene.setPreset(pose, false);
      }
    },
    /* the entrance's director: a frame at a given point in the match sequence */
    cinematicFrame(ms: number) {
      const portrait = host.clientHeight > host.clientWidth;
      const shot = cairoShot(ms, portrait);
      scene.shoot(shot.eye, shot.look, shot.fov);
    },
    /* one frame at a fixed size, for the round's recap picture */
    async grab(section?: StadiumSection, width = 1440, height = 960): Promise<Blob | null> {
      if (!alive) return null;
      /* a round's picture is stored for good, so it is not taken before its print is up */
      await Promise.race([Promise.all([...pending]), new Promise((resolve) => setTimeout(resolve, 10000))]);
      if (!alive || broken || pending.size) return null;
      const pose = section ? STAND_POSE[section] : PITCH_POSE;
      return scene.grab(pose, width, height);
    },
    destroy() {
      alive = false;
      scene.dispose();
    },
  };
}
