// The match entrance's camera beats, framed on the procedural Cairo bowl.
//
// `lib/stadiumDirector.ts` holds the sequence and its timings. This bowl is a real Cairo-shaped
// ground - a 105 x 68 pitch, an eight-lane track, two tiers and a roof over the west stand - so
// the six beats are framed again on its own measurements: his goal end first (the south arc,
// where his print hangs), then his two long stands, then the other end, then up over the whole
// ground so both ends read with their prints.

import { BEAT_MINE_GOAL, BEAT_MINE_LEFT, BEAT_MINE_RIGHT, BEAT_AWAY_GOAL, BEAT_AWAY_LEFT, BEAT_AWAY_RIGHT, BEAT_RISE } from "@/lib/stadiumDirector";
import { BASE, DIM } from "./cairo3d/constants";

type XYZ = [number, number, number];
type Key = { eye: XYZ; look: XYZ; fov: number };

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const between = (a: XYZ, b: XYZ, t: number): XYZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mix = (a: Key, b: Key, t: number): Key => ({ eye: between(a.eye, b.eye, t), look: between(a.look, b.look, t), fov: a.fov + (b.fov - a.fov) * t });

/* The faces of the bowl. A goal end sits at z = ±(BASE.L + d), a long stand at x = ±(BASE.W + d),
   and a stand climbs from the track to the top of the upper tier. */
const END = BASE.L + DIM.upperBackD * 0.55; // ~120 m out, on the stand
const SIDE = BASE.W + DIM.upperBackD * 0.55;
const PRINT_Y = DIM.lowerY + DIM.lowerRows * DIM.lowerRiser * 0.55; // middle of the lower tier
const TOP = DIM.upperTopY;
const WIDE = DIM.upperBackD * 1.15;

const build = (): Record<string, Key> => ({
  /* his goal end, the south arc */
  GOAL_IN: { eye: [26, TOP * 1.0, END * 0.42], look: [0, PRINT_Y, END * 1.02], fov: 52 },
  GOAL: { eye: [0, TOP * 0.86, END * 0.28], look: [0, PRINT_Y, END * 1.04], fov: 56 },
  /* his left stand, the east straight */
  LEFT_IN: { eye: [-SIDE * 0.34, TOP * 1.0, 34], look: [SIDE * 1.04, PRINT_Y, 0], fov: 52 },
  LEFT: { eye: [-SIDE * 0.2, TOP * 0.86, 0], look: [SIDE * 1.06, PRINT_Y, 0], fov: 56 },
  /* his right stand, the west straight under the roof */
  RIGHT_IN: { eye: [SIDE * 0.34, TOP * 1.0, 34], look: [-SIDE * 1.04, PRINT_Y, 0], fov: 52 },
  RIGHT: { eye: [SIDE * 0.2, TOP * 0.86, 0], look: [-SIDE * 1.06, PRINT_Y, 0], fov: 56 },
  /* the other end */
  AGOAL_IN: { eye: [-26, TOP * 1.0, -END * 0.42], look: [0, PRINT_Y, -END * 1.02], fov: 52 },
  AGOAL: { eye: [0, TOP * 0.86, -END * 0.28], look: [0, PRINT_Y, -END * 1.04], fov: 56 },
  /* the long stands from the other half */
  ALEFT_IN: { eye: [SIDE * 0.34, TOP * 1.0, -34], look: [-SIDE * 1.04, PRINT_Y, 0], fov: 52 },
  ALEFT: { eye: [SIDE * 0.2, TOP * 0.86, 0], look: [-SIDE * 1.06, PRINT_Y, 0], fov: 56 },
  ARIGHT_IN: { eye: [-SIDE * 0.34, TOP * 1.0, -34], look: [SIDE * 1.04, PRINT_Y, 0], fov: 52 },
  ARIGHT: { eye: [-SIDE * 0.2, TOP * 0.86, 0], look: [SIDE * 1.06, PRINT_Y, 0], fov: 56 },
  /* up and over the whole ground for the card */
  UP: { eye: [WIDE, TOP * 2.6, WIDE * 0.9], look: [0, 0, 0], fov: 48 },
  RISE: { eye: [WIDE * 1.5, TOP * 3.6, WIDE * 1.6], look: [0, -TOP * 0.1, 0], fov: 50 },
});

/* A phone crops the sides of the same shot, so its beats pull back and open the lens rather than
   cut the stand in half. */
const shots = (portrait: boolean): Record<string, Key> => {
  const all = build();
  if (!portrait) return all;
  const out: Record<string, Key> = {};
  for (const [name, key] of Object.entries(all)) {
    const open = name === "UP" || name === "RISE";
    const pull = open ? 1.1 : 1.34;
    out[name] = {
      eye: [key.eye[0] * pull, key.eye[1] * (open ? 1.05 : 1.12), key.eye[2] * pull],
      look: [key.look[0], key.look[1], key.look[2]],
      fov: Math.min(86, key.fov + (open ? 22 : 24)),
    };
  }
  return out;
};

/* Each stand gets a short travel and then holds, so the print is settled before the cut. */
const settle = (from: Key, to: Key, into: number, travel: number): Key => ({ ...mix(from, to, ease(Math.min(1, into / travel))) });

export function cairoShot(ms: number, portrait: boolean): { eye: XYZ; look: XYZ; fov: number; beat: 0 | 1 | 2 | 3 | 4 | 5 | 6 } {
  const k = shots(portrait);
  if (ms < BEAT_MINE_GOAL) return { ...settle(k.GOAL_IN, k.GOAL, ms, 900), beat: 0 };
  if (ms < BEAT_MINE_LEFT) return { ...settle(k.LEFT_IN, k.LEFT, ms - BEAT_MINE_GOAL, 700), beat: 1 };
  if (ms < BEAT_MINE_RIGHT) return { ...settle(k.RIGHT_IN, k.RIGHT, ms - BEAT_MINE_LEFT, 700), beat: 2 };
  if (ms < BEAT_AWAY_GOAL) return { ...settle(k.AGOAL_IN, k.AGOAL, ms - BEAT_MINE_RIGHT, 800), beat: 3 };
  if (ms < BEAT_AWAY_LEFT) return { ...settle(k.ALEFT_IN, k.ALEFT, ms - BEAT_AWAY_GOAL, 700), beat: 4 };
  if (ms < BEAT_AWAY_RIGHT) return { ...settle(k.ARIGHT_IN, k.ARIGHT, ms - BEAT_AWAY_LEFT, 700), beat: 5 };
  if (ms < 13_600) return { ...mix(k.ARIGHT, k.UP, ease((ms - BEAT_RISE) / 1_000)), beat: 6 };
  return { ...mix(k.UP, k.RISE, ease((ms - 13_600) / (26_000 - 13_600))), beat: 6 };
}
