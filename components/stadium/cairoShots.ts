// The match entrance's camera beats, for the model's bowl.
//
// `lib/stadiumDirector.ts` holds the sequence and its timings, and its shots are framed for the
// stadium that was built in code. This bowl is a different shape - the goal ends stand further
// out and the tiers climb higher - so the same six beats are framed again here, on the model's
// own measurements: his goal end first, then his two long stands, then the other end, then up
// over the whole ground so both ends read with their prints.

import { BEAT_MINE_GOAL, BEAT_MINE_LEFT, BEAT_MINE_RIGHT, BEAT_AWAY_GOAL, BEAT_AWAY_LEFT, BEAT_AWAY_RIGHT, BEAT_RISE } from "@/lib/stadiumDirector";
import { CAIRO_DECKS, CAIRO_TOP } from "./cairoBowl";

type XYZ = [number, number, number];
type Key = { eye: XYZ; look: XYZ; fov: number };

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const between = (a: XYZ, b: XYZ, t: number): XYZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mix = (a: Key, b: Key, t: number): Key => ({ eye: between(a.eye, b.eye, t), look: between(a.look, b.look, t), fov: a.fov + (b.fov - a.fov) * t });

/* The stand faces: a goal end starts at x = aIn, a long stand at z = bIn, and both climb to the
   top of the upper tier while moving outward. Every beat is framed the way the display screen
   frames that stand, so the entrance and the screen show the print at the same size. */
const A = CAIRO_DECKS.lower.aIn;
const B = CAIRO_DECKS.lower.bIn;
const A_TOP = CAIRO_DECKS.upper.aOut;
const B_TOP = CAIRO_DECKS.upper.bOut;
const TOP = CAIRO_TOP;
const PRINT_Y = TOP * 0.46;

const build = (): Record<string, Key> => ({
  /* his goal end, opening wide then settling on the stand */
  GOAL_IN: { eye: [-A * 0.62, TOP * 1.05, 26], look: [A * 1.02, TOP * 0.5, 0], fov: 52 },
  GOAL: { eye: [-A * 0.34, TOP * 0.74, 0], look: [A * 1.06, PRINT_Y, 0], fov: 56 },
  /* his left stand, the +z side */
  LEFT_IN: { eye: [A * 0.3, TOP * 0.95, -B * 0.9], look: [-A * 0.2, TOP * 0.5, B * 1.6], fov: 52 },
  LEFT: { eye: [0, TOP * 0.74, -B * 0.52], look: [-A * 0.2, PRINT_Y, B * 1.66], fov: 56 },
  /* his right stand, the -z side */
  RIGHT_IN: { eye: [A * 0.3, TOP * 0.95, B * 0.9], look: [-A * 0.2, TOP * 0.5, -B * 1.6], fov: 52 },
  RIGHT: { eye: [0, TOP * 0.74, B * 0.52], look: [-A * 0.2, PRINT_Y, -B * 1.66], fov: 56 },
  /* the other end, from over the pitch again */
  AGOAL_IN: { eye: [A * 0.62, TOP * 1.05, -26], look: [-A * 1.02, TOP * 0.5, 0], fov: 52 },
  AGOAL: { eye: [A * 0.34, TOP * 0.74, 0], look: [-A * 1.06, PRINT_Y, 0], fov: 56 },
  /* the long stands from the other half, so the away side reads as its own side */
  ALEFT_IN: { eye: [-A * 0.3, TOP * 0.95, B * 0.9], look: [A * 0.2, TOP * 0.5, B * 1.6], fov: 52 },
  ALEFT: { eye: [0, TOP * 0.74, B * 0.52], look: [A * 0.2, PRINT_Y, B * 1.66], fov: 56 },
  ARIGHT_IN: { eye: [-A * 0.3, TOP * 0.95, -B * 0.9], look: [A * 0.2, TOP * 0.5, -B * 1.6], fov: 52 },
  ARIGHT: { eye: [0, TOP * 0.74, -B * 0.52], look: [A * 0.2, PRINT_Y, -B * 1.66], fov: 56 },
  /* up and over the whole ground for the card */
  UP: { eye: [A * 1.15, TOP * 4.2, B * 1.5], look: [0, 0, 0], fov: 48 },
  RISE: { eye: [A * 0.5, TOP * 5.6, B * 2.9], look: [0, -TOP * 0.1, 0], fov: 50 },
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
