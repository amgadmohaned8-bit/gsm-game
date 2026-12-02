import * as THREE from "three";
import type { Frame } from "@/lib/football/presidentAnim";

/**
 * The two men who can sit behind the desk.
 *  - GlbActor: a real rigged avatar (public/models/president.glb). Face shapes, head, spine and both arms are driven from the Frame.
 *  - ProceduralActor: a built-in 3D businessman made of shapes, so the office works before any model is added.
 * Both read the same Frame; the Frame's "L" hand is the one on the left of the screen (world -x), "R" the one on the right (+x).
 */
export interface Actor {
  root: THREE.Object3D;
  apply(frame: Frame, dt: number): void;
  dispose(): void;
}

/** where the hands rest on the desk, in world metres */
export const HAND_REST = { L: new THREE.Vector3(-0.27, 0.8, 0.62), R: new THREE.Vector3(0.27, 0.8, 0.62) };

const POLE_L = new THREE.Vector3(-0.5, -0.7, -0.5).normalize();
const POLE_R = new THREE.Vector3(0.5, -0.7, -0.5).normalize();

/** two-bone arm: where the elbow goes so that the hand reaches the target */
export function solveArm(S: THREE.Vector3, T: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const dir = T.clone().sub(S);
  let d = dir.length();
  const maxD = (l1 + l2) * 0.985;
  const minD = Math.abs(l1 - l2) * 1.05 + 0.03;
  if (d > maxD) { dir.multiplyScalar(maxD / d); d = maxD; }
  if (d < minD && d > 1e-5) { dir.multiplyScalar(minD / d); d = minD; }
  dir.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (p.lengthSq() < 1e-6) p.set(0, -1, 0);
  p.normalize();
  const elbow = S.clone().addScaledVector(dir, a).addScaledVector(p, h);
  const hand = S.clone().addScaledVector(dir, d);
  return { elbow, hand };
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();

/** turns a bone so that the line to its child points at the target. Works for any rig, whatever its axes are. */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3) {
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  bone.getWorldPosition(tmpA);
  child.getWorldPosition(tmpB);
  const cur = tmpB.sub(tmpA).normalize();
  const want = target.clone().sub(tmpA).normalize();
  if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) return;
  const delta = qA.setFromUnitVectors(cur, want);
  bone.getWorldQuaternion(qB);
  qB.premultiply(delta);
  if (bone.parent) {
    const pq = new THREE.Quaternion();
    bone.parent.getWorldQuaternion(pq);
    bone.quaternion.copy(pq.invert().multiply(qB));
  } else bone.quaternion.copy(qB);
  bone.updateMatrixWorld(true);
}

/** rotates a bone by a turn that is described in world axes, on top of its rest pose */
function turnBone(bone: THREE.Object3D, rest: THREE.Quaternion, delta: THREE.Quaternion) {
  const pq = new THREE.Quaternion();
  if (bone.parent) bone.parent.getWorldQuaternion(pq);
  const out = pq.clone().invert().multiply(delta).multiply(pq).multiply(rest);
  bone.quaternion.copy(out);
  bone.updateMatrixWorld(true);
}

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
function euler(pitch: number, yaw: number, roll: number) {
  const q = new THREE.Quaternion().setFromAxisAngle(AY, yaw);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(AX, pitch));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(AZ, roll));
  return q;
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else if (mat) mat.dispose();
  });
}

/* ------------------------------------------------------------------ GLB */

const norm = (n: string) => n.replace(/^mixamorig[:_]?/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

export class GlbActor implements Actor {
  root = new THREE.Group();
  private bones: Record<string, THREE.Object3D> = {};
  private rest = new Map<THREE.Object3D, THREE.Quaternion>();
  private meshes: THREE.Mesh[] = [];
  private hasVisemes = false;
  private arms: { L?: { s: THREE.Object3D; e: THREE.Object3D; h: THREE.Object3D; l1: number; l2: number }; R?: { s: THREE.Object3D; e: THREE.Object3D; h: THREE.Object3D; l1: number; l2: number } } = {};
  readonly found: { bones: number; morphs: number };

  constructor(gltf: { scene: THREE.Object3D }) {
    const model = gltf.scene;
    this.root.add(model);
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones[norm(o.name)] = o;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.frustumCulled = false;
        m.castShadow = true;
        m.receiveShadow = true;
        if (m.morphTargetDictionary && m.morphTargetInfluences) {
          this.meshes.push(m);
          if ("viseme_aa" in m.morphTargetDictionary) this.hasVisemes = true;
        }
      }
    });

    // an avatar is about 1.75 m; scale anything else to it
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    if (h > 0.5 && (h < 1.4 || h > 2.1)) model.scale.setScalar(1.76 / h);
    model.updateMatrixWorld(true);

    // sit him down: the hips go to the height of the chair seat, the desk hides his legs
    const hips = this.bones.hips;
    if (hips) {
      const p = hips.getWorldPosition(new THREE.Vector3());
      model.position.y -= p.y - 0.5;
      model.position.z -= p.z + 0.02;
      model.position.x -= p.x;
    }
    this.root.updateMatrixWorld(true);

    for (const b of Object.values(this.bones)) this.rest.set(b, b.quaternion.clone());

    const mk = (side: "left" | "right") => {
      const s = this.bones[`${side}arm`], e = this.bones[`${side}forearm`], hnd = this.bones[`${side}hand`];
      if (!s || !e || !hnd) return undefined;
      const sp = s.getWorldPosition(new THREE.Vector3());
      const ep = e.getWorldPosition(new THREE.Vector3());
      const hp = hnd.getWorldPosition(new THREE.Vector3());
      return { s, e, h: hnd, l1: sp.distanceTo(ep), l2: ep.distanceTo(hp) };
    };
    // he faces +z: his right arm is on the left of the screen (world -x)
    this.arms.L = mk("right");
    this.arms.R = mk("left");
    let morphs = 0;
    for (const m of this.meshes) morphs += Object.keys(m.morphTargetDictionary ?? {}).length;
    this.found = { bones: Object.keys(this.bones).length, morphs };
  }

  private reset() {
    for (const [b, q] of this.rest) b.quaternion.copy(q);
    this.root.updateMatrixWorld(true);
  }

  apply(f: Frame) {
    // face
    const jawScale = this.hasVisemes ? 0.35 : 1;
    for (const m of this.meshes) {
      const dict = m.morphTargetDictionary!;
      const inf = m.morphTargetInfluences!;
      for (const key of Object.keys(dict)) {
        let v = f.morphs[key] ?? 0;
        if (key === "jawOpen") v = Math.max(0, v - f.jaw * (1 - jawScale));
        inf[dict[key]] = Math.min(1, Math.max(0, v));
      }
    }

    // body
    this.reset();
    const B = this.bones;
    const breath = f.spine.breath;
    const chain: [string, number][] = [["spine", 0.35], ["spine1", 0.35], ["spine2", 0.3]];
    for (const [name, share] of chain) {
      const b = B[name];
      if (!b) continue;
      turnBone(b, this.rest.get(b)!, euler(f.spine.lean * share - breath * 0.012 * share, f.spine.twist * share, f.spine.side * share));
    }
    if (B.spine2) B.spine2.scale.setScalar(1 + breath * 0.012);
    if (B.neck) turnBone(B.neck, this.rest.get(B.neck)!, euler(f.head.pitch * 0.4, f.head.yaw * 0.4, f.head.roll * 0.4));
    if (B.head) turnBone(B.head, this.rest.get(B.head)!, euler(f.head.pitch * 0.6, f.head.yaw * 0.6, f.head.roll * 0.6));
    for (const eye of [B.lefteye, B.righteye]) {
      if (eye) turnBone(eye, this.rest.get(eye)!, euler(f.eyes.y * 0.35, f.eyes.x * 0.35, 0));
    }

    // arms: the hand goes where the Frame says, the elbow follows
    const place = (a: typeof this.arms.L, rest: THREE.Vector3, off: Frame["handL"], pole: THREE.Vector3) => {
      if (!a) return;
      const s = a.s.getWorldPosition(new THREE.Vector3());
      const t = rest.clone().add(new THREE.Vector3(off.x, off.y, off.z));
      const { elbow, hand } = solveArm(s, t, a.l1, a.l2, pole);
      aimBone(a.s, a.e, elbow);
      aimBone(a.e, a.h, hand);
    };
    place(this.arms.L, HAND_REST.L, f.handL, POLE_L);
    place(this.arms.R, HAND_REST.R, f.handR, POLE_R);
  }

  dispose() {
    disposeTree(this.root);
  }
}

/* ----------------------------------------------------------- procedural */

const SKIN = 0xc78e66;

export class ProceduralActor implements Actor {
  root = new THREE.Group();
  private spine = new THREE.Group();
  private head = new THREE.Group();
  private browL = new THREE.Mesh();
  private browR = new THREE.Mesh();
  private lidL = new THREE.Mesh();
  private lidR = new THREE.Mesh();
  private eyeL = new THREE.Group();
  private eyeR = new THREE.Group();
  private upper: THREE.Mesh[] = [];
  private lower: THREE.Mesh[] = [];
  private inner = new THREE.Mesh();
  private limbs: Record<"L" | "R", { up: THREE.Mesh; fore: THREE.Mesh; hand: THREE.Mesh; cuff: THREE.Mesh; elbow: THREE.Mesh }> = {} as never;
  private l1 = 0.27;
  private l2 = 0.25;
  private shoulderL = new THREE.Vector3();
  private shoulderR = new THREE.Vector3();

  constructor(tieColor: string) {
    const suit = new THREE.MeshStandardMaterial({ color: 0x141a2e, roughness: 0.58, metalness: 0.02 });
    const suit2 = new THREE.MeshStandardMaterial({ color: 0x1b2340, roughness: 0.5 });
    const shirt = new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.7 });
    const tie = new THREE.MeshStandardMaterial({ color: new THREE.Color(tieColor), roughness: 0.4, metalness: 0.1 });
    const skin = new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffb199) });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.8 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x8d8d92, roughness: 0.8 });
    const white = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.3 });
    const lip = new THREE.MeshStandardMaterial({ color: 0x8a4a46, roughness: 0.5 });
    const mouthIn = new THREE.MeshBasicMaterial({ color: 0x2a0d0d });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.3 });

    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      return o;
    };

    this.root.add(this.spine);
    this.spine.position.set(0, 0.5, 0);

    // torso and jacket
    const torso = mesh(new THREE.CapsuleGeometry(0.17, 0.3, 8, 20), suit, 0, 0.27, 0);
    torso.scale.set(1.28, 1, 0.74);
    this.spine.add(torso);
    for (const s of [-1, 1]) {
      const sh = mesh(new THREE.SphereGeometry(0.095, 20, 14), suit, s * 0.235, 0.52, 0);
      sh.scale.set(1, 0.9, 1);
      this.spine.add(sh);
    }
    const trap = mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.1, 20), suit, 0, 0.58, 0);
    this.spine.add(trap);
    // shirt, collar, tie, lapels
    const vShape = new THREE.Shape();
    vShape.moveTo(-0.07, 0.6); vShape.lineTo(0.07, 0.6); vShape.lineTo(0.0, 0.3); vShape.closePath();
    const v = mesh(new THREE.ShapeGeometry(vShape), shirt, 0, 0, 0.128);
    this.spine.add(v);
    for (const s of [-1, 1]) {
      const col = mesh(new THREE.BoxGeometry(0.075, 0.018, 0.05), shirt, s * 0.045, 0.6, 0.1);
      col.rotation.z = s * -0.5;
      this.spine.add(col);
      const lap = mesh(new THREE.BoxGeometry(0.06, 0.3, 0.018), suit2, s * 0.095, 0.44, 0.13);
      lap.rotation.z = s * 0.2;
      this.spine.add(lap);
    }
    const tieShape = new THREE.Shape();
    tieShape.moveTo(-0.014, 0.58); tieShape.lineTo(0.014, 0.58); tieShape.lineTo(0.026, 0.5); tieShape.lineTo(0.032, 0.34);
    tieShape.lineTo(0.0, 0.3); tieShape.lineTo(-0.032, 0.34); tieShape.lineTo(-0.026, 0.5); tieShape.closePath();
    this.spine.add(mesh(new THREE.ShapeGeometry(tieShape), tie, 0, 0, 0.131));
    this.spine.add(mesh(new THREE.SphereGeometry(0.02, 12, 10), tie, 0, 0.575, 0.133));
    const pocket = mesh(new THREE.BoxGeometry(0.04, 0.025, 0.006), white, -0.14, 0.37, 0.131);
    this.spine.add(pocket);
    const pin = mesh(new THREE.SphereGeometry(0.007, 10, 8), brass, 0.11, 0.5, 0.135);
    this.spine.add(pin);

    // neck and head
    this.spine.add(mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.11, 18), skin, 0, 0.64, 0));
    this.head.position.set(0, 0.74, 0.005);
    this.spine.add(this.head);
    const skull = mesh(new THREE.SphereGeometry(1, 40, 28), skin, 0, 0.11, 0);
    skull.scale.set(0.088, 0.116, 0.1);
    this.head.add(skull);
    const jaw = mesh(new THREE.SphereGeometry(1, 28, 20), skin, 0, 0.03, 0.014);
    jaw.scale.set(0.078, 0.075, 0.082);
    this.head.add(jaw);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(1, 12, 10), skin, s * 0.087, 0.1, -0.004);
      ear.scale.set(0.012, 0.03, 0.02);
      this.head.add(ear);
      const burn = mesh(new THREE.SphereGeometry(1, 12, 10), grey, s * 0.08, 0.13, 0.0);
      burn.scale.set(0.012, 0.032, 0.03);
      this.head.add(burn);
    }
    const hairCap = mesh(new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, 0, 0.125, -0.008);
    hairCap.scale.set(0.094, 0.108, 0.106);
    this.head.add(hairCap);
    this.head.add(mesh(new THREE.SphereGeometry(0.015, 12, 10), skin, 0, 0.088, 0.101)).scale.set(1, 1.3, 1.2);

    // eyes and lids
    for (const [side, eye, lid] of [[-1, this.eyeL, this.lidL], [1, this.eyeR, this.lidR]] as const) {
      eye.position.set(side * 0.036, 0.125, 0.082);
      const ball = mesh(new THREE.SphereGeometry(0.0155, 20, 14), white);
      const iris = mesh(new THREE.SphereGeometry(0.0085, 14, 10), new THREE.MeshStandardMaterial({ color: 0x4a2f1f, roughness: 0.2 }), 0, 0, 0.0095);
      const pupil = mesh(new THREE.SphereGeometry(0.0042, 10, 8), dark, 0, 0, 0.0158);
      eye.add(ball, iris, pupil);
      this.head.add(eye);
      const geo = new THREE.BoxGeometry(0.042, 0.03, 0.008);
      geo.translate(0, -0.015, 0);
      lid.geometry = geo;
      lid.material = skin;
      lid.position.set(side * 0.036, 0.143, 0.094);
      lid.scale.y = 0.12;
      this.head.add(lid);
    }
    const browGeo = new THREE.BoxGeometry(0.05, 0.0085, 0.01);
    this.browL.geometry = browGeo; this.browL.material = hair; this.browL.position.set(-0.037, 0.172, 0.088);
    this.browR.geometry = browGeo.clone(); this.browR.material = hair; this.browR.position.set(0.037, 0.172, 0.088);
    this.head.add(this.browL, this.browR);

    // mouth: nine points on the upper lip and nine on the lower one
    for (let i = 0; i < 9; i++) {
      const u = mesh(new THREE.SphereGeometry(0.0042, 8, 6), lip);
      const l = mesh(new THREE.SphereGeometry(0.0046, 8, 6), lip);
      this.upper.push(u); this.lower.push(l);
      this.head.add(u, l);
    }
    this.inner.geometry = new THREE.SphereGeometry(1, 16, 10);
    this.inner.material = mouthIn;
    this.inner.position.set(0, 0.058, 0.088);
    this.head.add(this.inner);

    // arms: sleeves, white cuffs, hands. They are placed in world space by the same solver the avatars use.
    const sleeveGeo = new THREE.CapsuleGeometry(0.048, 1, 6, 14);
    const foreGeo = new THREE.CapsuleGeometry(0.04, 1, 6, 14);
    for (const side of ["L", "R"] as const) {
      const up = mesh(sleeveGeo, suit);
      const fore = mesh(foreGeo, suit);
      const elbow = mesh(new THREE.SphereGeometry(0.05, 14, 10), suit);
      const cuff = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 14), shirt);
      const hand = mesh(new THREE.SphereGeometry(0.048, 16, 12), skin);
      hand.scale.set(0.9, 0.55, 1.25);
      this.limbs[side] = { up, fore, hand, cuff, elbow };
      this.root.add(up, fore, elbow, cuff, hand);
    }
    // a watch
    const watch = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20), brass);
    watch.visible = false;
    this.root.add(watch);

    this.root.updateMatrixWorld(true);
    this.shoulderL.copy(this.spine.localToWorld(new THREE.Vector3(-0.235, 0.52, 0)));
    this.shoulderR.copy(this.spine.localToWorld(new THREE.Vector3(0.235, 0.52, 0)));
  }

  private place(side: "L" | "R", off: Frame["handL"], f: Frame) {
    const rest = HAND_REST[side];
    const t = rest.clone().add(new THREE.Vector3(off.x, off.y, off.z));
    const s = this.spine.localToWorld(new THREE.Vector3(side === "L" ? -0.235 : 0.235, 0.5, 0));
    const { elbow, hand } = solveArm(s, t, this.l1, this.l2, side === "L" ? POLE_L : POLE_R);
    const L = this.limbs[side];
    const limb = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
      const len = a.distanceTo(b);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(AY, b.clone().sub(a).normalize());
      m.scale.set(1, Math.max(0.01, len - 0.09), 1);
    };
    limb(L.up, s, elbow);
    limb(L.fore, elbow, hand);
    L.elbow.position.copy(elbow);
    const fdir = hand.clone().sub(elbow).normalize();
    L.cuff.position.copy(hand).addScaledVector(fdir, -0.02);
    L.cuff.quaternion.setFromUnitVectors(AY, fdir);
    L.hand.position.copy(hand).addScaledVector(fdir, 0.035);
    L.hand.position.z += 0.02;
    L.hand.rotation.set(0, side === "L" ? -0.3 : 0.3, 0);
    void f;
  }

  apply(f: Frame) {
    const m = f.morphs;
    const g = (k: string) => m[k] ?? 0;
    const avg = (a: string) => (g(`${a}Left`) + g(`${a}Right`)) / 2;

    // spine and head
    this.spine.rotation.set(f.spine.lean - f.spine.breath * 0.01, f.spine.twist, f.spine.side);
    this.spine.scale.set(1 + f.spine.breath * 0.01, 1 + f.spine.breath * 0.012, 1 + f.spine.breath * 0.01);
    this.head.rotation.set(f.head.pitch, f.head.yaw, f.head.roll);
    this.spine.updateMatrixWorld(true);

    // eyes and lids
    this.eyeL.rotation.set(f.eyes.y * 0.35, f.eyes.x * 0.35, 0);
    this.eyeR.rotation.copy(this.eyeL.rotation);
    const blinkL = g("eyeBlinkLeft"), blinkR = g("eyeBlinkRight");
    const squint = avg("eyeSquint"), wide = avg("eyeWide");
    this.lidL.scale.y = Math.min(1.05, Math.max(0.02, 0.12 + blinkL * 0.95 + squint * 0.3 - wide * 0.12));
    this.lidR.scale.y = Math.min(1.05, Math.max(0.02, 0.12 + blinkR * 0.95 + squint * 0.3 - wide * 0.12));

    // brows
    const inner = g("browInnerUp"), down = avg("browDown"), outer = avg("browOuterUp");
    const by = 0.172 + inner * 0.006 + outer * 0.01 - down * 0.011;
    this.browL.position.y = this.browR.position.y = by;
    this.browL.rotation.z = (-inner * 0.35 - outer * 0.1 + down * 0.5);
    this.browR.rotation.z = -this.browL.rotation.z;

    // mouth
    const smile = f.smile;
    const open = Math.min(1, f.jaw * 1.1);
    const pucker = Math.max(g("mouthFunnel"), g("mouthPucker"), g("viseme_O") * 0.7, g("viseme_U") * 0.8);
    const press = avg("mouthPress");
    const half = 0.027 + Math.max(0, smile) * 0.007 - pucker * 0.011 - Math.max(0, -smile) * 0.002;
    const corner = smile * 0.011;
    for (let i = 0; i < 9; i++) {
      const u = (i / 8) * 2 - 1;
      const x = u * half;
      const curve = corner * u * u;
      const z = 0.094 - x * x * 5;
      const baseY = 0.052;
      this.upper[i].position.set(x, baseY + curve + 0.0016 * (1 - u * u) - press * 0.001, z);
      this.lower[i].position.set(x, baseY + curve - 0.0024 - open * 0.03 * (1 - u * u) - press * 0.0005, z - open * 0.002);
    }
    this.inner.position.set(0, 0.052 - open * 0.013, 0.09);
    this.inner.scale.set(half * 0.88, Math.max(0.0006, open * 0.015), 0.01);

    // arms
    this.place("L", f.handL, f);
    this.place("R", f.handR, f);
  }

  dispose() {
    disposeTree(this.root);
  }
}
