import type { Mood, VisemeKey } from "@/lib/football/president";

/**
 * The brain of the animation. It knows nothing about three.js: every frame it turns the mood and the speech
 * into plain numbers (face shapes, head and body angles, where the hands are) and the 3D side only applies them.
 * Face shapes use the ARKit names, so any avatar that has them works as it is.
 */

export type Vec = { x: number; y: number; z: number };

export type Frame = {
  /** ARKit blend shapes and the Oculus visemes, 0..1 */
  morphs: Record<string, number>;
  /** the mouth opening on its own, for avatars without visemes */
  jaw: number;
  /** the width of the smile (positive) or the frown (negative), for the simple face */
  smile: number;
  head: { yaw: number; pitch: number; roll: number };
  /** body lean forward (positive) and sideways, and breathing 0..1 */
  spine: { lean: number; side: number; twist: number; breath: number };
  eyes: { x: number; y: number };
  /** where the hands are, as a distance from their place on the desk, in metres */
  handL: Vec;
  handR: Vec;
  /** a bang on the desk: the camera shakes with it */
  shake: number;
  speaking: boolean;
};

type Look = {
  morphs: Record<string, number>;
  smile: number;
  /** body language */
  headPitch: number;
  headRoll: number;
  lean: number;
  breath: number;
  gesture: number;
  rate: number;
  blink: number;
  jawIdle: number;
};

const sym = (name: string, v: number) => ({ [`${name}Left`]: v, [`${name}Right`]: v });

const LOOK: Record<Mood, Look> = {
  NEUTRAL: {
    morphs: { ...sym("mouthSmile", 0.08), browInnerUp: 0.05 },
    smile: 0.08, headPitch: 0, headRoll: 0, lean: 0, breath: 0.4, gesture: 0.5, rate: 1, blink: 1, jawIdle: 0,
  },
  HAPPY: {
    morphs: { ...sym("mouthSmile", 0.75), ...sym("cheekSquint", 0.45), ...sym("eyeSquint", 0.25), browInnerUp: 0.15, ...sym("browOuterUp", 0.2) },
    smile: 0.8, headPitch: -0.04, headRoll: 0.04, lean: 0.03, breath: 0.5, gesture: 1, rate: 1.2, blink: 1, jawIdle: 0.04,
  },
  ANGRY: {
    morphs: { ...sym("browDown", 0.9), ...sym("eyeSquint", 0.5), ...sym("noseSneer", 0.4), ...sym("mouthFrown", 0.45), ...sym("mouthPress", 0.35), ...sym("mouthUpperUp", 0.12) },
    smile: -0.45, headPitch: 0.08, headRoll: -0.02, lean: 0.1, breath: 0.9, gesture: 1.4, rate: 1.5, blink: 0.4, jawIdle: 0,
  },
  DISAPPOINTED: {
    morphs: { browInnerUp: 0.7, ...sym("browDown", 0.1), ...sym("mouthFrown", 0.6), ...sym("mouthLowerDown", 0.1), mouthShrugLower: 0.25, ...sym("eyeLookDown", 0.3), ...sym("eyeBlink", 0.14) },
    smile: -0.6, headPitch: 0.16, headRoll: 0.06, lean: -0.02, breath: 0.75, gesture: 0.3, rate: 0.6, blink: 1.2, jawIdle: 0,
  },
  SERIOUS: {
    morphs: { ...sym("browDown", 0.32), ...sym("mouthPress", 0.4), ...sym("eyeSquint", 0.14), ...sym("mouthFrown", 0.1) },
    smile: -0.12, headPitch: 0.03, headRoll: 0, lean: 0.05, breath: 0.35, gesture: 0.5, rate: 0.9, blink: 0.6, jawIdle: 0,
  },
  SURPRISED: {
    morphs: { browInnerUp: 0.85, ...sym("browOuterUp", 0.85), ...sym("eyeWide", 0.9), jawOpen: 0.3, mouthFunnel: 0.15 },
    smile: 0.05, headPitch: -0.07, headRoll: 0, lean: -0.1, breath: 0.9, gesture: 1, rate: 1.3, blink: 0.2, jawIdle: 0.3,
  },
};

const VISEME_OPEN: Record<string, number> = {
  sil: 0, PP: 0, FF: 0.08, TH: 0.18, DD: 0.22, kk: 0.25, CH: 0.2, SS: 0.12, nn: 0.15, RR: 0.25, aa: 0.7, E: 0.45, I: 0.3, O: 0.5, U: 0.3,
};

const zero = (): Vec => ({ x: 0, y: 0, z: 0 });
const damp = (cur: number, target: number, k: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-k * dt));
const ease = (t: number) => t * t * (3 - 2 * t);
/** goes up to 1 and back to 0: a gesture */
const bell = (t: number) => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 1.4);

/** a small seeded random, so the president moves the same way every time a given line is said */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Beat = { start: number; len: number; kind: number; side: number };

export class Director {
  private mood: Mood = "NEUTRAL";
  private morphs: Record<string, number> = {};
  private smile = 0.08;
  private pitch = 0;
  private roll = 0;
  private lean = 0;
  private breathAmp = 0.4;
  private time = 0;
  private rand = rng(7);

  private nextBlink = 1.5;
  private blinkAt = -1;
  private nextLook = 1;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };

  private track: VisemeKey[] = [];
  private speechT = -1;
  private visemeW: Record<string, number> = {};
  private jaw = 0;

  private beats: Beat[] = [];
  private nextBeat = 0.6;
  private handL = zero();
  private handR = zero();
  private shake = 0;
  private reaction: { start: number; len: number; kind: Mood } | null = null;
  private slamAt = -1;

  setMood(m: Mood, instant = false) {
    if (m === this.mood && !instant) return;
    const from = this.mood;
    this.mood = m;
    if (instant) {
      this.morphs = { ...LOOK[m].morphs };
      this.smile = LOOK[m].smile;
    } else if (from !== m) {
      this.reaction = { start: this.time, len: 1.1, kind: m };
      if (m === "ANGRY") this.slamAt = this.time + 0.35;
    }
  }

  get current() {
    return this.mood;
  }

  speak(track: VisemeKey[]) {
    this.track = track;
    this.speechT = 0;
    this.beats = [];
    this.nextBeat = 0.25;
  }

  stop() {
    this.track = [];
    this.speechT = -1;
  }

  get speaking() {
    return this.speechT >= 0;
  }

  update(dt: number): Frame {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const t = this.time;
    const look = LOOK[this.mood];

    // face: every shape eases towards the mood
    const names = new Set([...Object.keys(this.morphs), ...Object.keys(look.morphs)]);
    for (const n of names) {
      const target = look.morphs[n] ?? 0;
      const next = damp(this.morphs[n] ?? 0, target, 7, dt);
      if (next < 0.002 && target === 0) delete this.morphs[n];
      else this.morphs[n] = next;
    }
    this.smile = damp(this.smile, look.smile, 6, dt);
    this.pitch = damp(this.pitch, look.headPitch, 3, dt);
    this.roll = damp(this.roll, look.headRoll, 3, dt);
    this.lean = damp(this.lean, look.lean, 2.5, dt);
    this.breathAmp = damp(this.breathAmp, look.breath, 2, dt);

    // speech
    const speaking = this.speechT >= 0;
    let target: { v: string; w: number } = { v: "sil", w: 0 };
    if (speaking) {
      this.speechT += dt;
      const tr = this.track;
      let k = 0;
      while (k + 1 < tr.length && tr[k + 1].t <= this.speechT) k++;
      if (this.speechT >= (tr[tr.length - 1]?.t ?? 0)) this.stop();
      else target = tr[k] ?? target;
    }
    let open = 0;
    const allV = new Set([...Object.keys(this.visemeW), target.v]);
    for (const v of allV) {
      const goal = v === target.v && speaking ? target.w : 0;
      const nw = damp(this.visemeW[v] ?? 0, goal, 26, dt);
      this.visemeW[v] = nw < 0.003 ? 0 : nw;
      open += (VISEME_OPEN[v] ?? 0) * this.visemeW[v];
    }
    this.jaw = Math.min(1, damp(this.jaw, open + look.jawIdle, 24, dt));

    // blinking
    let blink = 0;
    if (t >= this.nextBlink && this.blinkAt < 0) this.blinkAt = t;
    if (this.blinkAt >= 0) {
      const p = (t - this.blinkAt) / 0.16;
      blink = p >= 1 ? 0 : Math.sin(Math.PI * p);
      if (p >= 1) {
        this.blinkAt = -1;
        this.nextBlink = t + (1.8 + this.rand() * 3.4) / Math.max(0.2, look.blink);
      }
    }

    // eyes wander a little, and look at the manager while speaking
    if (t >= this.nextLook) {
      this.nextLook = t + 0.7 + this.rand() * 1.8;
      const down = this.mood === "DISAPPOINTED" ? 0.12 : 0;
      this.look.tx = speaking ? (this.rand() - 0.5) * 0.12 : (this.rand() - 0.5) * 0.4;
      this.look.ty = (this.rand() - 0.5) * 0.14 + down;
    }
    this.look.x = damp(this.look.x, this.look.tx, 14, dt);
    this.look.y = damp(this.look.y, this.look.ty, 14, dt);

    // body
    const breath = Math.sin(t * (this.mood === "ANGRY" ? 2.6 : 1.5)) * 0.5 + 0.5;
    const sway = Math.sin(t * 0.37) * 0.5 + Math.sin(t * 0.91) * 0.5;
    let yaw = Math.sin(t * 0.43) * 0.05 + (speaking ? Math.sin(t * 1.7) * 0.05 : 0);
    let pitch = this.pitch + (speaking ? Math.sin(t * 3.1) * 0.025 : 0);
    let lean = this.lean;
    const roll = this.roll + sway * 0.015;

    // a nod for SERIOUS, a slow shake for DISAPPOINTED
    if (this.mood === "SERIOUS" && speaking) pitch += Math.max(0, Math.sin(t * 1.4)) * 0.05;
    if (this.mood === "DISAPPOINTED") yaw += Math.sin(t * 1.1) * 0.07;

    // the reaction when the mood changes
    let reactionHands = 0;
    if (this.reaction) {
      const p = (t - this.reaction.start) / this.reaction.len;
      if (p >= 1) this.reaction = null;
      else {
        const b = bell(p);
        reactionHands = b;
        if (this.reaction.kind === "SURPRISED") lean -= 0.14 * b;
        if (this.reaction.kind === "HAPPY") pitch -= 0.06 * b;
        if (this.reaction.kind === "DISAPPOINTED") pitch += 0.08 * b;
        if (this.reaction.kind === "ANGRY") lean += 0.1 * b;
      }
    }

    // hands: gestures while speaking, small drifts when not
    const g = look.gesture;
    const tgtL = zero();
    const tgtR = zero();
    const mood = this.mood;
    if (mood === "SERIOUS" || mood === "DISAPPOINTED") {
      // hands together in front of him
      const pull = mood === "SERIOUS" ? 1 : 0.8;
      tgtL.x = 0.2 * pull; tgtR.x = -0.2 * pull; tgtL.z = tgtR.z = 0.04; tgtL.y = tgtR.y = mood === "SERIOUS" ? 0.07 : 0.01;
    } else if (mood === "SURPRISED") {
      tgtL.y = tgtR.y = 0.12 * reactionHands + 0.03; tgtL.x = -0.1 * reactionHands; tgtR.x = 0.1 * reactionHands;
    }
    if (speaking) {
      if (t >= this.nextBeat) {
        const len = (0.8 + this.rand() * 0.6) / look.rate;
        this.beats.push({ start: t, len, kind: Math.floor(this.rand() * 3), side: this.rand() < 0.5 ? -1 : 1 });
        this.nextBeat = t + len * (0.8 + this.rand() * 0.5) / Math.max(0.3, look.rate * 0.8);
      }
    }
    this.beats = this.beats.filter((b) => t - b.start < b.len);
    for (const b of this.beats) {
      const p = bell((t - b.start) / b.len) * g;
      const hand = b.side < 0 ? tgtL : tgtR;
      const other = b.side < 0 ? tgtR : tgtL;
      if (mood === "ANGRY") {
        hand.y += 0.16 * p; hand.z += 0.12 * p; // a pointing hand
        other.y += 0.05 * p;
      } else if (mood === "HAPPY") {
        tgtL.y += 0.12 * p; tgtR.y += 0.12 * p; tgtL.x -= 0.1 * p; tgtR.x += 0.1 * p; tgtL.z += 0.06 * p; tgtR.z += 0.06 * p;
      } else if (mood === "DISAPPOINTED") {
        tgtL.y += 0.04 * p; tgtR.y += 0.04 * p;
      } else if (b.kind === 0) {
        hand.y += 0.13 * p; hand.z += 0.08 * p; hand.x += 0.05 * p * b.side;
      } else if (b.kind === 1) {
        hand.y += 0.09 * p; hand.z += 0.15 * p;
      } else {
        tgtL.y += 0.07 * p; tgtR.y += 0.07 * p; tgtL.x -= 0.06 * p; tgtR.x += 0.06 * p;
      }
    }
    // a fist on the desk
    if (this.slamAt >= 0) {
      const p = (t - this.slamAt) / 0.7;
      if (p < 0) { tgtR.y += 0.2 * ease(Math.min(1, (t - (this.slamAt - 0.35)) / 0.35)); tgtR.z += 0.05; }
      else if (p < 0.2) { tgtR.y += 0.2 * (1 - p / 0.2); }
      if (p >= 0.2 && this.shake === 0 && p < 0.3) this.shake = 1;
      if (p >= 1) this.slamAt = -1;
    }
    const hk = 9;
    this.handL.x = damp(this.handL.x, tgtL.x, hk, dt); this.handL.y = damp(this.handL.y, tgtL.y, hk, dt); this.handL.z = damp(this.handL.z, tgtL.z, hk, dt);
    this.handR.x = damp(this.handR.x, tgtR.x, hk, dt); this.handR.y = damp(this.handR.y, tgtR.y, hk, dt); this.handR.z = damp(this.handR.z, tgtR.z, hk, dt);
    // idle: they are never perfectly still
    const idleL = { x: 0, y: Math.sin(t * 0.8) * 0.004, z: Math.sin(t * 0.6) * 0.004 };
    const idleR = { x: 0, y: Math.sin(t * 0.7 + 1) * 0.004, z: Math.sin(t * 0.5 + 2) * 0.004 };

    this.shake = Math.max(0, this.shake - dt * 3.2);

    // the final face
    const out: Record<string, number> = {};
    for (const n of Object.keys(this.morphs)) out[n] = this.morphs[n];
    const blinkV = Math.max(blink, 0);
    out.eyeBlinkLeft = Math.min(1, (out.eyeBlinkLeft ?? 0) + blinkV);
    out.eyeBlinkRight = Math.min(1, (out.eyeBlinkRight ?? 0) + blinkV);
    out.jawOpen = Math.min(1, (out.jawOpen ?? 0) + this.jaw);
    for (const v of Object.keys(this.visemeW)) if (this.visemeW[v] > 0) out[`viseme_${v}`] = this.visemeW[v];
    const ex = this.look.x;
    const ey = this.look.y;
    out.eyeLookOutLeft = Math.max(0, -ex) * 2; out.eyeLookInRight = Math.max(0, -ex) * 2;
    out.eyeLookInLeft = Math.max(0, ex) * 2; out.eyeLookOutRight = Math.max(0, ex) * 2;
    out.eyeLookUpLeft = out.eyeLookUpRight = Math.max(0, -ey) * 2;
    out.eyeLookDownLeft = out.eyeLookDownRight = Math.max(out.eyeLookDownLeft ?? 0, Math.max(0, ey) * 2);

    return {
      morphs: out,
      jaw: this.jaw,
      smile: this.smile,
      head: { yaw, pitch, roll },
      spine: { lean, side: sway * 0.02, twist: yaw * 0.35, breath: (breath * this.breathAmp) },
      eyes: { x: ex, y: ey },
      handL: { x: this.handL.x + idleL.x, y: this.handL.y + idleL.y, z: this.handL.z + idleL.z },
      handR: { x: this.handR.x + idleR.x, y: this.handR.y + idleR.y, z: this.handR.z + idleR.z },
      shake: this.shake,
      speaking: this.speechT >= 0,
    };
  }
}
