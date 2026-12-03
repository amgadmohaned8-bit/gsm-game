import { Director } from "@/lib/football/presidentAnim";
import type { Mood, VisemeKey } from "@/lib/football/president";

export type Quality = "low" | "medium" | "high";
export type OfficeScene = {
  setMood(m: Mood): void;
  speak(track: VisemeKey[]): void;
  stop(): void;
  setPaused(p: boolean): void;
  dispose(): void;
};

/**
 * The photo president: a real photograph, cut out and split into three layers (body, head, jaw).
 * The same Director that drives the 3D avatar drives these layers, so mood, speech and body language are shared.
 * No three.js is needed for this one.
 */
export function createPhotoScene(stage: HTMLElement, opt: { quality: Quality; mood: Mood }): OfficeScene {
  const fig = stage.querySelector<HTMLElement>(".ph-scene");
  const room = stage.querySelector<HTMLElement>(".ph-room");
  if (!fig || !room) throw new Error("photo stage markup is missing");
  const dir = new Director();
  dir.setMood(opt.mood, true);
  stage.dataset.mood = opt.mood;

  let paused = false;
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const step = opt.quality === "low" ? 1000 / 30 : 1000 / 60;
  const deg = (r: number) => (r * 180) / Math.PI;

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (paused) { last = now; return; }
    acc += now - last;
    last = now;
    if (acc < step * 0.9) return;
    const dt = Math.min(0.1, acc / 1000);
    acc = 0;
    const f = dir.update(dt);
    const s = fig.style;
    // head: a small perspective turn around the neck
    s.setProperty("--yaw", `${(deg(f.head.yaw) * 1.6).toFixed(2)}deg`);
    s.setProperty("--pitch", `${(-deg(f.head.pitch) * 1.4).toFixed(2)}deg`);
    s.setProperty("--roll", `${(deg(f.head.roll) * 1.2).toFixed(2)}deg`);
    // jaw opens with the speech
    s.setProperty("--jaw", f.jaw.toFixed(3));
    // body: lean forward, sway, breathe
    const sway = f.spine.side * 40 + f.spine.twist * 30 + (f.handR.x - f.handL.x) * 6;
    s.setProperty("--bx", `${sway.toFixed(2)}px`);
    s.setProperty("--by", `${(-f.spine.lean * 60 + f.spine.breath * -2).toFixed(2)}px`);
    s.setProperty("--bs", (1 + f.spine.breath * 0.006 + f.spine.lean * 0.05).toFixed(4));
    s.setProperty("--bz", `${(f.spine.side * 25).toFixed(2)}deg`);
    // the desk slam shakes the whole room a little
    const hand = (v: { x: number; y: number; z: number }) => ({ x: Math.max(-4, Math.min(4, v.x * 14)), y: Math.max(-3, Math.min(2.5, (-v.y + v.z * 0.5) * 14)) });
    const hl = hand(f.handL), hr = hand(f.handR);
    s.setProperty("--hlx", hl.x.toFixed(2)); s.setProperty("--hly", hl.y.toFixed(2));
    s.setProperty("--hrx", hr.x.toFixed(2)); s.setProperty("--hry", hr.y.toFixed(2));
    const sh = f.shake;
    room.style.transform = sh > 0.01 ? `translate(${(Math.sin(now * 0.061) * sh * 5).toFixed(2)}px, ${(Math.cos(now * 0.073) * sh * 5).toFixed(2)}px)` : "";
  };
  raf = requestAnimationFrame(frame);

  return {
    setMood: (m) => { dir.setMood(m); stage.dataset.mood = m; },
    speak: (t: VisemeKey[]) => dir.speak(t),
    stop: () => dir.stop(),
    setPaused: (p) => { paused = p; },
    dispose: () => cancelAnimationFrame(raf),
  };
}
