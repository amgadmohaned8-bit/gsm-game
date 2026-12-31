/**
 * The highlight theatre: one saved match event, turned into a play that moves.
 *
 * The rule of this file, and the reason it exists on its own: it only ever *replays*.
 * It reads a MatchEvent that the engine already wrote and turns it into a choreography -
 * where the ball goes, who runs, when the shot leaves the foot - and it never decides a
 * score, a scorer or a minute. Nothing here is written back to the database, so the
 * result on the screen is still the result the engine played.
 *
 * Everything is a function of time: `beatAt(beat, ms)` answers where every man and the
 * ball are at that instant. That makes it deterministic (the same match draws the same
 * pictures on every device), testable without a browser, and cheap to draw: the screen
 * asks for one frame per animation frame and writes transforms, it does not re-render.
 *
 * Pitch coordinates are the ones the pitch has always used: 105 long, 68 wide, the home
 * side attacking to the right (x = 105), the away side to the left (x = 0).
 *
 * This file has no imports on purpose. The tests load it with plain node, and the same
 * functions draw the pitch in the game and the preview recording.
 */

export type Side = "home" | "away";
export type Pt = { x: number; y: number };

export type BeatKind = "goal" | "chance" | "save" | "foul" | "kickoff" | "half" | "full";
export type Outcome = "goal" | "save" | "post" | "wide" | "over" | "none";

/** a value over time, eased between the points: the ball, a run, the camera */
export type Curve = { t: number[]; x: number[]; y: number[]; z: number[] };
export type Run = { side: Side; index: number; t: number[]; x: number[]; y: number[] };

export type Beat = {
  id: number;
  kind: BeatKind;
  team: Side;
  outcome: Outcome;
  pen: boolean;
  card?: "yellow" | "red";
  /** the man on the ball: the shooter, the fouled man, the taker */
  actor?: { id?: string; name?: string };
  /** total length of the play, in ms */
  duration: number;
  /** when the ball leaves the shooter's foot (the camera and the sound hang off it) */
  shotAt: number;
  ball: Curve;
  /** where the men move from their formation slot, in pitch units */
  runs: Run[];
  /** the defending keeper's dive */
  keeper: Run | null;
  /** the shot as the goal sees it: 0-100 across the frame, 0 at the bar */
  frame: { x: number; y: number };
  camera: { t: number[]; z: number[]; x: number[]; y: number[] };
};

export type Frame = {
  ball: { x: number; y: number; z: number };
  runs: { side: Side; index: number; x: number; y: number }[];
  keeper: { x: number; y: number } | null;
  camera: { z: number; x: number; y: number };
  /** build-up, the shot itself, or what happened after it */
  phase: "build" | "shot" | "after";
};

/* ---------- the arithmetic ---------- */

/** FNV-1a, the same hash the rest of the game seeds with */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** a number in [0, 1) that is the same on every device for the same words */
export function unit(seed: string): number {
  return hash(seed) / 4294967296;
}

/** one of a list, chosen by the seed */
export function pickOne<T>(list: readonly T[], seed: string): T {
  return list[Math.floor(unit(seed) * list.length) % list.length];
}

/** a number in [from, to], chosen by the seed */
function span(from: number, to: number, seed: string): number {
  return from + unit(seed) * (to - from);
}

const smooth = (p: number) => p * p * (3 - 2 * p);

/** a value from a list of (time, value) points, eased between them */
function at(times: number[], values: number[], t: number): number {
  if (!times.length) return 0;
  if (t <= times[0]) return values[0];
  const last = times.length - 1;
  if (t >= times[last]) return values[last];
  for (let i = 1; i <= last; i++) {
    if (t <= times[i]) {
      const room = times[i] - times[i - 1] || 1;
      const p = smooth(Math.min(1, Math.max(0, (t - times[i - 1]) / room)));
      return values[i - 1] + (values[i] - values[i - 1]) * p;
    }
  }
  return values[last];
}

/** the ball at one instant */
export function ballAt(curve: Curve, t: number) {
  return { x: at(curve.t, curve.x, t), y: at(curve.t, curve.y, t), z: at(curve.t, curve.z, t) };
}

/** every man's offset from his slot at one instant */
export function runsAt(runs: Run[], t: number) {
  return runs.map((r) => ({ side: r.side, index: r.index, x: at(r.t, r.x, t), y: at(r.t, r.y, t) }));
}

/**
 * The camera at one instant. It is clamped so the frame never runs off the pitch: a
 * zoomed shot on goal keeps the goal in the picture and shows grass, not void.
 */
function cameraAt(beat: Beat, ms: number) {
  const z = at(beat.camera.t, beat.camera.z, ms);
  const halfX = 52.5 / z;
  const halfY = 34 / z;
  const x = Math.min(105 - halfX, Math.max(halfX, at(beat.camera.t, beat.camera.x, ms)));
  const y = Math.min(68 - halfY, Math.max(halfY, at(beat.camera.t, beat.camera.y, ms)));
  return { z, x, y };
}

/** the whole picture at one instant */
export function beatAt(beat: Beat, t: number): Frame {
  const ms = Math.min(beat.duration, Math.max(0, t));
  const keeper = beat.keeper
    ? { x: at(beat.keeper.t, beat.keeper.x, ms), y: at(beat.keeper.t, beat.keeper.y, ms) }
    : null;
  return {
    ball: ballAt(beat.ball, ms),
    runs: runsAt(beat.runs, ms),
    keeper,
    camera: cameraAt(beat, ms),
    phase: ms < beat.shotAt ? "build" : ms < beat.shotAt + 420 ? "shot" : "after",
  };
}

/* ---------- the choreography ---------- */

export type BeatInput = {
  /** which play of the match this is: it seeds the small variations */
  index: number;
  kind: BeatKind;
  team: Side;
  pen?: boolean;
  card?: "yellow" | "red";
  actor?: { id?: string; name?: string };
  /** the match's own seed, so the same fixture always draws the same plays */
  seed: string;
  /** how long the whole play runs; the screen keeps its commentary in step with it */
  duration?: number;
};

/** the goal mouth, in pitch units: the posts stand at 30.34 and 37.66, the bar at 2.44 high */
const POST_LOW = 30.34;
const POST_HIGH = 37.66;
const CENTRE_Y = 34;

/** how long a play takes when the caller does not say */
export function beatDuration(kind: BeatKind): number {
  if (kind === "goal") return 7000;
  if (kind === "chance" || kind === "save") return 5200;
  if (kind === "foul") return 4400;
  if (kind === "kickoff") return 2600;
  return 2400;
}

/**
 * How much of a play's length the default reel keeps.
 *
 * The reel plays the same pictures, in about two thirds of the time: a goal is the same goal,
 * it just does not sit on the screen for seven seconds. The full replay plays every play at
 * its own length, the way it always did.
 */
export const REEL_PACE = 0.62;

/**
 * The moments the default playback shows: the goals, the cards, and the whistle that splits
 * the match in two. The chances, the saves, the substitutions and the disallowed goals are
 * still in the match - they are played when the manager asks for the full replay.
 */
export function inDefaultReel(moment: { kind: string; card?: "yellow" | "red" }): boolean {
  if (moment.kind === "goal" || moment.kind === "half") return true;
  return moment.kind === "foul" && !!moment.card;
}

/** How long one play runs on the default reel: a goal, a chance and a card are played shorter. */
export function reelDuration(kind: BeatKind): number {
  if (kind === "goal" || kind === "chance" || kind === "save" || kind === "foul") return Math.round(beatDuration(kind) * REEL_PACE);
  return beatDuration(kind);
}

/**
 * How long after the result phase opens the ball actually arrives.
 *
 * The screen moves to the result phase at `shotAt`, when the ball leaves the shooter's foot, and the
 * pitch plays the rest of the shot inside that phase. A goal is called when it lands, not when the
 * phase opens, so the commentary waits this long.
 */
export function landedAt(beat: Pick<Beat, "duration" | "shotAt">): number {
  return Math.max(0, beat.duration - beat.shotAt);
}

/**
 * One play, from the event that happened to the pictures that show it.
 *
 * The ball starts in midfield, goes through two men, arrives at the shooter, and only
 * then is struck - so the eye follows a move instead of a jump. A goal ends in the net,
 * a save in the keeper's hands, a miss past the post, over the bar or wide; a foul ends
 * with the man on the ground and the card up.
 */
export function buildBeat(input: BeatInput): Beat {
  const { index, kind, team, seed } = input;
  const key = `${seed}|beat|${index}|${kind}|${team}`;
  const dir = team === "home" ? 1 : -1;
  const goalX = dir > 0 ? 105 : 0;
  const duration = input.duration ?? beatDuration(kind);
  const pen = !!input.pen;

  // where the shot is aimed: a little either side of the keeper, low or high
  const aim = span(-3.2, 3.2, `${key}|aim`);
  const high = unit(`${key}|high`) < 0.4;
  const missWay = pickOne(["wide", "over", "post"] as const, `${key}|miss`);
  const wideSide = unit(`${key}|wide`) < 0.5 ? -1 : 1;

  const outcome: Outcome =
    kind === "goal" ? "goal" : kind === "save" ? "save" : kind === "chance" ? missWay : "none";

  // the shot's end point on the grass, and how high the ball is when it gets there
  // the ball finishes just inside the line, so it reads as in the net rather than on the frame
  let endX = goalX - dir * 0.8;
  let endY = CENTRE_Y + aim;
  let endZ = high ? 1.7 : 0.7;
  let frameX = 50 + aim * 9;
  let frameY = high ? 12 : 26;
  if (outcome === "save") {
    endX = dir > 0 ? 99.4 : 5.6;
    endY = CENTRE_Y + aim;
    endZ = 0.9;
    frameX = 50 + aim * 7;
    frameY = 24;
  } else if (outcome === "post") {
    endX = goalX - dir * 0.2;
    endY = wideSide > 0 ? POST_HIGH : POST_LOW;
    endZ = 0.6;
    frameX = wideSide > 0 ? 86 : 14;
    frameY = 22;
  } else if (outcome === "wide") {
    endX = dir > 0 ? 109.5 : -4.5;
    endY = CENTRE_Y + wideSide * span(7, 10, `${key}|wy`);
    endZ = 0.3;
    frameX = wideSide > 0 ? 97 : 3;
    frameY = 20;
  } else if (outcome === "over") {
    endX = goalX - dir * 0.6;
    endY = CENTRE_Y + aim * 0.6;
    endZ = 5.4;
    frameX = 50 + aim * 8;
    frameY = -6;
  }

  // the move: two passes, then the ball to the shooter's feet
  const shotAt = kind === "foul" ? Math.round(duration * 0.78) : Math.round(duration * 0.62);
  const passAt = Math.round(shotAt * 0.45);
  const startX = dir > 0 ? span(52, 62, `${key}|sx`) : span(43, 53, `${key}|sx`);
  const startY = CENTRE_Y + span(-12, 12, `${key}|sy`);
  const wingY = CENTRE_Y + (unit(`${key}|wing`) < 0.5 ? -1 : 1) * span(12, 20, `${key}|wy2`);
  const wingX = dir > 0 ? span(66, 76, `${key}|wx`) : span(29, 39, `${key}|wx`);
  const footX = pen ? (dir > 0 ? 94 : 11) : dir > 0 ? span(82, 88, `${key}|fx`) : span(17, 23, `${key}|fx`);
  const footY = pen ? CENTRE_Y : CENTRE_Y + span(-6, 6, `${key}|fy`);

  const ball: Curve =
    kind === "foul"
      ? {
          t: [0, shotAt * 0.5, shotAt, duration],
          x: [startX, (startX + footX) / 2, footX, footX + dir * 0.6],
          y: [startY, (startY + footY) / 2, footY, footY + 0.8],
          z: [0, 0.5, 0, 0],
        }
      : {
          t: [0, passAt, shotAt * 0.92, shotAt, shotAt + 380, duration],
          x: [startX, wingX, footX, footX, endX, endX],
          y: [startY, wingY, footY, footY, endY, endY],
          z: [0, 0.4, 0, 0, endZ + (outcome === "over" ? 2.6 : 0.5), endZ],
        };

  // who moves: the men nearest the ball push up, the other side drops off
  const runs: Run[] = [];
  const attacking = [8, 9, 10, 6, 7];
  const defending = [1, 2, 3, 4];
  for (const slot of attacking) {
    const push = span(6, 13, `${key}|run|${slot}`);
    const drift = span(-4, 4, `${key}|drift|${slot}`);
    runs.push({
      side: team,
      index: slot,
      t: [0, shotAt * 0.6, shotAt, duration],
      x: [0, dir * push * 0.55, dir * push, dir * push * 0.85],
      y: [0, drift * 0.5, drift, drift],
    });
  }
  for (const slot of defending) {
    const drop = span(2, 6, `${key}|drop|${slot}`);
    runs.push({
      side: team === "home" ? "away" : "home",
      index: slot,
      t: [0, shotAt, duration],
      x: [0, -dir * drop, -dir * drop * 0.9],
      y: [0, span(-2, 2, `${key}|dd|${slot}`), 0],
    });
  }

  // the keeper: he comes for the ball, then dives the way it is going
  const keeperSide: Side = team === "home" ? "away" : "home";
  const diveY = Math.max(-3.1, Math.min(3.1, (outcome === "post" ? (wideSide > 0 ? 3.4 : -3.4) : aim) * 0.9));
  const keeper: Run | null =
    kind === "foul" || kind === "kickoff" || kind === "half" || kind === "full"
      ? null
      : {
          side: keeperSide,
          index: 0,
          t: [0, shotAt, shotAt + 260, duration],
          x: [0, 0, -dir * span(1.2, 2.4, `${key}|kx`), -dir * 1.2],
          y: [0, 0, diveY, diveY * 0.85],
        };

  // the camera: it stays wide for the move, tightens on the box as the ball is struck, then lets go
  const camera =
    kind === "foul"
      ? { t: [0, duration], z: [1, 1.06], x: [footX, footX], y: [footY, footY] }
      : {
          t: [0, shotAt * 0.75, shotAt, shotAt + 900, duration],
          z: [1, 1.12, 1.26, 1.18, 1],
          x: [(startX + footX) / 2, (footX + goalX) / 2 - dir * 6, (footX + goalX) / 2 - dir * 3, (footX + goalX) / 2 - dir * 3, 52.5],
          y: [CENTRE_Y, footY, endY, endY, CENTRE_Y],
        };

  return {
    id: index,
    kind,
    team,
    outcome,
    pen,
    card: input.card,
    actor: input.actor,
    duration,
    shotAt,
    ball,
    runs,
    keeper,
    frame: { x: frameX, y: frameY },
    camera,
  };
}

/**
 * The whole match as a list of plays: kick-off, then every moment the engine saved, in
 * the order it saved them, then the whistle. A match with no saved moments is a match
 * nobody can draw, so it says so instead of inventing one.
 */
export type Moment = {
  minute: number;
  kind: "goal" | "chance" | "save" | "foul" | "half" | "sub" | "disallowed";
  team: Side;
  player?: string;
  pid?: string;
  pen?: boolean;
  card?: "yellow" | "red";
};

export function buildBeats(moments: Moment[], seed: string): Beat[] {
  // a substitution and the half-time whistle are not plays: nothing to draw
  const plays = moments.filter(
    (m): m is Moment & { kind: "goal" | "chance" | "save" | "foul" | "disallowed" } => m.kind !== "sub" && m.kind !== "half"
  );
  return plays
    .map((m, i) =>
      buildBeat({
        index: i,
        kind: m.kind === "disallowed" ? "goal" : m.kind,
        team: m.team,
        pen: m.pen,
        card: m.card,
        actor: m.player ? { id: m.pid, name: m.player } : undefined,
        seed: `${seed}|${m.minute}`,
      })
    );
}
