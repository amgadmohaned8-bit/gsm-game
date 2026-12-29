import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BASE,
  DIM,
  PITCH,
  TOWER_POSITIONS,
  GATE,
  lerp,
  type SeatKey,
} from "./constants";
import {
  capsuleArc,
  capsulePerimeter,
  capsulePoint,
  flatRingGeometry,
  mulberry32,
  sweepProfile,
  type SweepNode,
} from "./geometry";
import * as TX from "./textures";

/* ------------------------------------------------------------------ */
/*  Material indices of the bowl sweep                                 */
/* ------------------------------------------------------------------ */

const M_BLUE = 0;
const M_ORANGE = 1;
const M_STEEL = 2;
const M_NAVY = 3;
const M_AISLE = 4;
const M_RISER = 5;
const M_WALK = 6;
const M_WALL = 7;
const M_DARK = 8;
const M_PARAPET = 9;
const BOWL_MATS = 10;

const SEAT_KEYS: SeatKey[] = ["blue", "orange", "steel", "navy"];
const TOWER_HEAD_Y = 51.5;

type SegKind =
  | "front"
  | "tread"
  | "seatback"
  | "cap"
  | "riser"
  | "walk"
  | "wall"
  | "concourse"
  | "front2"
  | "topwalk"
  | "parapet";

interface BowlSeg {
  kind: SegKind;
  mat: number;
  row: number;
  tier: number;
}

export interface StadiumHandles {
  group: THREE.Group;
  update: (time: number, night: number) => void;
  towerHeads: THREE.Vector3[];
  gate: THREE.Group;
  setCrowd: (on: boolean) => void;
  /** Hides the spectators standing where a print hangs, so the print reads clean. */
  maskCrowd: (masks: THREE.Box3[]) => void;
  /** Draws the supporters who hold a tifo's sheets, one where the tifo layer says each stands. */
  setHolders: (spots: { tau: number; d: number; y: number }[]) => void;
  /** How many spectators the stand is drawing, holders included. */
  crowdCount: () => number;
  /** Repaints the seats and the crowd in the club's two colours. */
  setColors: (colors: [string, string]) => void;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(p);
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
  for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Point on a ring at radial offset d. */
function ringPoint(d: number, tau: number) {
  return capsulePoint(BASE.W + d, BASE.L + d, tau);
}

/** Transform on the ring: local +Z = outward normal, +Y = up. */
function ringMatrix(d: number, tau: number, y: number, scale?: THREE.Vector3): THREE.Matrix4 {
  const p = ringPoint(d, tau);
  const xAxis = new THREE.Vector3(p.nz, 0, -p.nx);
  const zAxis = new THREE.Vector3(p.nx, 0, p.nz);
  const m = new THREE.Matrix4().makeBasis(xAxis, UP, zAxis);
  m.setPosition(p.x, y, p.z);
  if (scale) m.scale(scale);
  return m;
}

/** Matrix that maps a unit-height +Y cylinder onto the segment A→B. */
function strutMatrix(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Matrix4 {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  const m = new THREE.Matrix4().compose(a, q, new THREE.Vector3(radius, len, radius));
  return m;
}

/* ------------------------------------------------------------------ */
/*  Seating plan (which sections are blue / orange / faded)            */
/* ------------------------------------------------------------------ */

function seatColourIndex(seg: BowlSeg, tau: number): number {
  const t = ((tau % 1) + 1) % 1;
  const angle = t * Math.PI * 2;
  const rowNorm = seg.tier === 1 ? seg.row / Math.max(1, DIM.upperRows - 1) : seg.row / Math.max(1, DIM.lowerRows - 1);
  const west = t >= 0.43 && t <= 0.82;
  const east = t <= 0.25;

  // Smooth diagonal “sunrise” waves: the colour field drifts across both
  // stands and rows instead of falling into random rectangular blocks.
  const wave =
    Math.sin(angle * 2.0 + rowNorm * 2.7 + (seg.tier ? 1.65 : 0.35)) * 0.58 +
    Math.sin(angle * 5.0 - rowNorm * 3.6 + (seg.tier ? 0.8 : -0.5)) * 0.28 +
    Math.sin(angle * 11.0 + rowNorm * 6.0) * 0.14;
  const sunrise = THREE.MathUtils.clamp(0.5 + wave * 0.42, 0.02, 0.98);

  if (seg.tier === 1) {
    if (west) return sunrise < 0.55 ? M_STEEL : sunrise < 0.84 ? M_BLUE : M_ORANGE;
    if (east) return sunrise < 0.34 ? M_STEEL : sunrise < 0.72 ? M_ORANGE : M_BLUE;
    return sunrise < 0.38 ? M_STEEL : sunrise < 0.72 ? M_ORANGE : M_BLUE;
  }

  if (west) return sunrise < 0.76 ? M_BLUE : sunrise < 0.91 ? M_NAVY : M_ORANGE;
  if (east) return sunrise < 0.34 ? M_NAVY : sunrise < 0.73 ? M_ORANGE : M_BLUE;
  return sunrise < 0.5 ? M_BLUE : M_ORANGE;
}

/* ------------------------------------------------------------------ */
/*  Bowl                                                               */
/* ------------------------------------------------------------------ */

function buildBowl(mats: THREE.Material[]) {
  const nodes: SweepNode[] = [{ d: 0, y: 0.02 }];
  const segs: BowlSeg[] = [];
  const push = (d: number, y: number, kind: SegKind, mat: number, row = -1, tier = 0) => {
    nodes.push({ d, y });
    segs.push({ kind, mat, row, tier });
  };

  /* lower tier front wall */
  push(0, DIM.lowerY, "front", M_RISER);

  /* ---------------- lower tier ---------------- */
  let d = 0;
  let y = DIM.lowerY;
  const seatTopGap = 0.035; // concrete nosing above each seat back
  for (let r = 0; r < DIM.lowerRows; r++) {
    const back = d + DIM.lowerTread;
    push(back - 0.055, y, "tread", M_BLUE, r, 0);
    push(back, y + DIM.lowerRiser - seatTopGap, "seatback", M_BLUE, r, 0);
    push(back, y + DIM.lowerRiser, "cap", M_RISER, r, 0);
    d = back;
    y += DIM.lowerRiser;
    if (DIM.lowerCrossRows.includes(r)) {
      d += DIM.crossAisle;
      push(d, y, "walk", M_WALK, r, 0);
    }
  }
  /* mid concourse fascia + walkway + upper tier front */
  push(d, DIM.bandTop, "wall", M_WALL);
  d += DIM.bandWalk;
  push(d, DIM.bandTop, "concourse", M_WALK);
  push(d, DIM.upperY, "front2", M_RISER);

  /* ---------------- upper tier ---------------- */
  for (let r = 0; r < DIM.upperRows; r++) {
    const back = d + DIM.upperTread;
    push(back - 0.055, y, "tread", M_STEEL, r, 1);
    push(back, y + DIM.upperRiser - seatTopGap, "seatback", M_STEEL, r, 1);
    push(back, y + DIM.upperRiser, "cap", M_RISER, r, 1);
    d = back;
    y += DIM.upperRiser;
    if (r === DIM.upperCrossRow) {
      d += DIM.crossAisle;
      push(d, y, "walk", M_WALK, r, 1);
    }
  }
  /* top walkway + tall closing parapet */
  d += DIM.topWalk;
  push(d, y, "topwalk", M_WALK);
  push(d, DIM.parapetTop, "parapet", M_PARAPET);

  const refW = BASE.W + 12;
  const refL = BASE.L + 12;
  const pref = capsulePerimeter(refW, refL);
  const spacing = pref / 46;
  const refArc = (tau: number) => capsuleArc(refW, refL, tau);

  const matFor = (segIndex: number, tau: number): number => {
    const seg = segs[segIndex];
    if (seg.kind !== "tread" && seg.kind !== "seatback") return seg.mat;
    const s = refArc(tau);
    const k = Math.round(s / spacing);
    const dist = Math.abs(s - k * spacing);
    const isUpper = seg.tier === 1;
    const portalRow = isUpper ? seg.row <= 3 : seg.row >= DIM.lowerRows - 4;
    if (portalRow && k % 3 === 0 && dist < 1.65) return M_DARK;
    if (dist < 0.9) return M_AISLE;
    return seatColourIndex(seg, tau);
  };

  const geometry = sweepProfile({
    baseW: BASE.W,
    baseL: BASE.L,
    nodes,
    materialCount: BOWL_MATS,
    segLen: 0.74,
    maxSegs: 1100,
    uv: (segIndex) => {
      const seg = segs[segIndex];
      if (seg.kind === "tread") return { uScale: TX.seatTileWidth, vMode: "unit" };
      // seat backs: use the back-rest band of the seat tile (v flipped: canvas top ↔ v=1)
      if (seg.kind === "seatback") return { uScale: TX.seatTileWidth, vMode: "unit", v0: 0.27, v1: 0.86 };
      return { uScale: 6, vMode: "tile", vScale: 6 };
    },
    mat: matFor,
  });
  const mesh = new THREE.Mesh(geometry, mats);
  mesh.receiveShadow = true;
  mesh.name = "bowl";
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Floodlight towers                                                  */
/* ------------------------------------------------------------------ */

function makeTowerTemplate() {
  const concreteParts: THREE.BufferGeometry[] = [];
  const steelParts: THREE.BufferGeometry[] = [];

  // Plinth
  const plinth = new THREE.BoxGeometry(5.6, 2.6, 5.6);
  plinth.translate(0, 1.3, 0);
  concreteParts.push(plinth);
  // Tapered concrete shaft
  const shaft = new THREE.CylinderGeometry(1.25, 2.3, 45, 14, 1, false);
  shaft.translate(0, 2.6 + 22.5, 0);
  concreteParts.push(shaft);
  // Steel lattice cage around the shaft
  const legs = 8;
  for (let i = 0; i < legs; i++) {
    const a = (i / legs) * Math.PI * 2;
    const tube = new THREE.CylinderGeometry(0.11, 0.11, 46, 6);
    tube.translate(Math.cos(a) * 2.55, 2.6 + 23, Math.sin(a) * 2.55);
    steelParts.push(tube);
  }
  for (let k = 0; k < 7; k++) {
    const yy = 6 + k * 6.4;
    const ring = new THREE.TorusGeometry(2.55, 0.085, 5, 22);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, yy, 0);
    steelParts.push(ring);
  }
  // Cross bracing (two sets of diagonals)
  for (let k = 0; k < 6; k++) {
    const y0 = 6 + k * 6.4;
    const y1 = y0 + 6.4;
    for (let i = 0; i < 4; i++) {
      const a0 = (i / 4) * Math.PI * 2;
      const a1 = ((i + 1) / 4) * Math.PI * 2;
      const p0 = new THREE.Vector3(Math.cos(a0) * 2.55, y0, Math.sin(a0) * 2.55);
      const p1 = new THREE.Vector3(Math.cos(a1) * 2.55, y1, Math.sin(a1) * 2.55);
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      const c = new THREE.CylinderGeometry(0.055, 0.055, len, 5);
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
      c.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
      steelParts.push(c);
      const p2 = new THREE.Vector3(Math.cos(a1) * 2.55, y0, Math.sin(a1) * 2.55);
      const p3 = new THREE.Vector3(Math.cos(a0) * 2.55, y1, Math.sin(a0) * 2.55);
      const dir2 = new THREE.Vector3().subVectors(p3, p2);
      const c2 = new THREE.CylinderGeometry(0.055, 0.055, dir2.length(), 5);
      c2.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir2.clone().normalize()));
      c2.translate((p2.x + p3.x) / 2, (p2.y + p3.y) / 2, (p2.z + p3.z) / 2);
      steelParts.push(c2);
    }
  }
  // Platform + mast top
  const platform = new THREE.CylinderGeometry(2.0, 2.0, 0.55, 16);
  platform.translate(0, 47.6, 0);
  steelParts.push(platform);
  const neck = new THREE.CylinderGeometry(1.05, 1.5, 3.6, 12);
  neck.translate(0, 49.6, 0);
  concreteParts.push(neck);

  const matConcrete = std({ color: "#b9b2a4", map: TX.concreteTile("#b9b2a4", 301), roughness: 0.92 });
  const matSteel = std({ color: "#9aa3ad", roughness: 0.45, metalness: 0.75 });

  const concreteGeo = mergeGeometries(concreteParts, false)!;
  const steelGeo = mergeGeometries(steelParts, false)!;
  concreteParts.forEach((g) => g.dispose());
  steelParts.forEach((g) => g.dispose());

  /* ---------- lamp head ---------- */
  const head = new THREE.Group();
  head.position.set(0, TOWER_HEAD_Y, 0);

  const housingMat = std({ color: "#4b545f", roughness: 0.5, metalness: 0.55 });
  const housingParts: THREE.BufferGeometry[] = [];
  const hBack = new THREE.BoxGeometry(14.2, 10.2, 1.1);
  hBack.translate(0, 0, -0.62);
  housingParts.push(hBack);
  const visor = new THREE.BoxGeometry(14.8, 0.3, 3.0);
  visor.translate(0, 5.25, 0.6);
  housingParts.push(visor);
  const bracket = new THREE.BoxGeometry(1.4, 1.4, 1.4);
  bracket.translate(0, -5.2, -0.6);
  housingParts.push(bracket);
  // rear stiffener ribs + central spine
  for (let r = 0; r < 4; r++) {
    const rib = new THREE.BoxGeometry(14.4, 0.28, 0.32);
    rib.translate(0, -3.6 + r * 2.4, -1.26);
    housingParts.push(rib);
  }
  const spine = new THREE.BoxGeometry(0.5, 10.4, 0.42);
  spine.translate(0, 0, -1.3);
  housingParts.push(spine);
  // side trunnions
  for (const sx of [-7.25, 7.25]) {
    const tr = new THREE.BoxGeometry(0.5, 2.2, 1.5);
    tr.translate(sx, 0, -0.2);
    housingParts.push(tr);
  }
  const housingGeo = mergeGeometries(housingParts, false)!;
  housingParts.forEach((g) => g.dispose());
  const housing = new THREE.Mesh(housingGeo, housingMat);
  housing.castShadow = true;
  head.add(housing);

  // maintenance ladder on the rear
  const ladderParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.42, 0.42]) {
    const rail = new THREE.BoxGeometry(0.09, 13.4, 0.09);
    rail.translate(sx, 0, -1.75);
    ladderParts.push(rail);
  }
  for (let r = 0; r < 14; r++) {
    const rung = new THREE.BoxGeometry(0.9, 0.07, 0.07);
    rung.translate(0, -6.2 + r * 0.95, -1.75);
    ladderParts.push(rung);
  }
  const ladderGeo = mergeGeometries(ladderParts, false)!;
  ladderParts.forEach((g) => g.dispose());
  head.add(new THREE.Mesh(ladderGeo, housingMat));

  // red obstruction beacon on top
  const beaconMat = std({
    color: "#5a1512",
    emissive: new THREE.Color("#ff2a1a"),
    emissiveIntensity: 0.2,
    roughness: 0.5,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), beaconMat);
  beacon.position.set(0, 6.35, -1.1);
  head.add(beacon);
  const beaconGlowMat = new THREE.SpriteMaterial({
    map: TX.glowTexture(),
    color: new THREE.Color("#ff3b24"),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: false,
  });
  const beaconGlow = new THREE.Sprite(beaconGlowMat);
  beaconGlow.position.set(0, 6.35, -1.1);
  beaconGlow.scale.set(4.6, 4.6, 1);
  head.add(beaconGlow);

  const lampsMat = std({
    color: "#dfe3e0",
    roughness: 0.35,
    metalness: 0.55,
    emissive: new THREE.Color("#fff0cc"),
    emissiveIntensity: 0.0,
  });
  const lampParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 5; c++) {
    for (let r = 0; r < 4; r++) {
      const lamp = new THREE.CylinderGeometry(1.05, 1.18, 0.5, 16);
      lamp.rotateX(Math.PI / 2);
      lamp.translate((c - 2) * 2.65, (r - 1.5) * 2.3, 0.45);
      lampParts.push(lamp);
    }
  }
  const lampsGeo = mergeGeometries(lampParts, false)!;
  lampParts.forEach((g) => g.dispose());
  head.add(new THREE.Mesh(lampsGeo, lampsMat));

  const glowMat = new THREE.SpriteMaterial({
    map: TX.glowTexture(),
    color: new THREE.Color("#fff3d6"),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, 0, 1.4);
  glow.scale.set(34, 26, 1);
  head.add(glow);

  // Volumetric beam cone (apex at the head, base at the pitch)
  const beamLen = 128;
  const coneGeo = new THREE.ConeGeometry(21, beamLen, 30, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.translate(0, 0, beamLen / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    map: TX.coneTexture(),
    color: new THREE.Color("#fff1d2"),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beam = new THREE.Mesh(coneGeo, coneMat);
  beam.renderOrder = 4;
  head.add(beam);

  return {
    concreteGeo,
    steelGeo,
    matConcrete,
    matSteel,
    head,
    lampsMat,
    glowMat,
    coneMat,
    beaconMat,
    beaconGlowMat,
  };
}

/* ------------------------------------------------------------------ */
/*  Flags                                                              */
/* ------------------------------------------------------------------ */

function makeFlagMaterial(tex: THREE.Texture, uniforms: { time: { value: number } }) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0.0,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.time;
    shader.vertexShader =
      "uniform float uTime;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fph = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.21;
        float fk = uv.x;
        transformed.z += sin(fk * 6.5 - uTime * 3.2 + fph) * 0.34 * fk * fk
                       + sin(fk * 12.0 - uTime * 4.8 + fph * 1.7) * 0.11 * fk;
        transformed.y += sin(fk * 4.5 - uTime * 2.4 + fph) * 0.12 * fk;`
      );
  };
  mat.customProgramCacheKey = () => "cairo-flag-wave";
  return mat;
}


/* ------------------------------------------------------------------ */
/*  Club colours                                                       */
/* ------------------------------------------------------------------ */

/* The manager's club has two colours, and the ground has to wear them. The bowl was painted with
   four seat tones - two dark, two pale - so each of those takes one of the club's colours, the
   pale pair a shade darker than the flat colour, which keeps the alternating sections of the
   seating plan readable instead of flattening the bowl into one colour. */
const shadeOf = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k).getStyle();

export function seatTint(key: SeatKey, colors: [string, string]): string {
  if (key === "blue") return colors[0];
  if (key === "navy") return shadeOf(colors[0], 0.78);
  if (key === "orange") return colors[1];
  return shadeOf(colors[1], 0.86);
}

/* ------------------------------------------------------------------ */
/*  Crowd (instanced seated spectators)                                */
/* ------------------------------------------------------------------ */

function buildCrowd(club: [string, string]): {
  mesh: THREE.Object3D;
  paint: (colors: [string, string]) => void;
  mask: (masks: THREE.Box3[]) => void;
  setHolders: (spots: { tau: number; d: number; y: number }[]) => void;
  count: () => number;
} {
  /* A spectator is a body, a head and hair, and the three are drawn as three instanced meshes so
     each can carry its own colour: the shirt in the club's colours or whatever the supporter wore,
     the head in a skin tone, the hair dark. One mesh for all three would paint every head the
     colour of the shirt, which is what made a full stand read as a dither of two colours. */
  const torso = new THREE.BoxGeometry(0.42, 0.62, 0.28);
  torso.translate(0, 0.44, -0.03);
  const legs = new THREE.BoxGeometry(0.42, 0.18, 0.58);
  legs.translate(0, 0.16, -0.38);
  const head = new THREE.IcosahedronGeometry(0.155, 1);
  head.translate(0, 0.92, -0.03);
  const hair = new THREE.SphereGeometry(0.163, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.52);
  hair.translate(0, 0.9, -0.03);
  const bodyGeo = mergeGeometries([torso.toNonIndexed(), legs.toNonIndexed()], false)!;
  torso.dispose();
  legs.dispose();

  const bodyMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: "#241d19", roughness: 0.95, metalness: 0.0 });
  const rng = mulberry32(75);

  // Seat-row geometry, mirroring buildBowl exactly (cross aisles included).
  const lowerRows: { d: number; y: number }[] = [];
  const upperRows: { d: number; y: number }[] = [];
  {
    let d = 0;
    for (let r = 0; r < DIM.lowerRows; r++) {
      d += DIM.lowerTread;
      lowerRows.push({ d, y: DIM.lowerY + r * DIM.lowerRiser });
      if (DIM.lowerCrossRows.includes(r)) d += DIM.crossAisle;
    }
    d = DIM.bandD + DIM.bandWalk;
    for (let r = 0; r < DIM.upperRows; r++) {
      d += DIM.upperTread;
      upperRows.push({ d, y: DIM.upperY + r * DIM.upperRiser });
      if (r === DIM.upperCrossRow) d += DIM.crossAisle;
    }
  }

  const refW = BASE.W + 12;
  const refL = BASE.L + 12;
  const spacing = capsulePerimeter(refW, refL) / 46;
  const matrices: THREE.Matrix4[] = [];
  /* where each spectator stands, so the ones under a print can be taken out of the way */
  const spots: { tau: number; y: number }[] = [];
  /* which of the club's two colours each spectator wears, and how the light falls on them, kept so
     the crowd can be repainted when the club's colours change */
  const roles: number[] = [];
  const shades: number[] = [];
  const skins: number[] = [];


  /* Seats, not scatter: every tier is walked row by row, and every row is filled at the same
     places around the bowl, so the supporters stand in courses up the stand the way a terrace
     does. A small jitter keeps it from looking ruled, and the aisles and portals stay clear. */
  const COURSES = 320;
  for (const [rows, isUpper] of [[lowerRows, false], [upperRows, true]] as [typeof lowerRows, boolean][]) {
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];
      const dSeat = row.d - 0.3;
      for (let c = 0; c < COURSES; c++) {
        /* the same seat positions on every row, give or take a few centimetres */
        const tau = (c + 0.5) / COURSES + (rng() - 0.5) * (0.22 / COURSES);
        if (rng() > 0.84) continue; // empty seats between supporters
        const s = capsuleArc(BASE.W + dSeat, BASE.L + dSeat, tau);
        const k = Math.round(s / spacing);
        const dist = Math.abs(s - k * spacing);
        if (dist < 0.9) continue; // the radial aisles
        const portalRow = isUpper ? rowIndex <= 3 : rowIndex >= DIM.lowerRows - 4;
        if (portalRow && k % 3 === 0 && dist < 1.65) continue; // the entrance portals

        const m = ringMatrix(dSeat, tau, row.y + 0.02);
        const tall = 0.9 + rng() * 0.2;
        m.scale(new THREE.Vector3(0.94 + rng() * 0.12, tall, 0.94 + rng() * 0.12));
        matrices.push(m);
        spots.push({ tau, y: row.y });
        roles.push(rng());
        shades.push(0.78 + rng() * 0.3);
        skins.push(rng());
      }
    }
  }

  const body = new THREE.InstancedMesh(bodyGeo, bodyMat, matrices.length);
  const heads = new THREE.InstancedMesh(head, headMat, matrices.length);
  const hairs = new THREE.InstancedMesh(hair, hairMat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    body.setMatrixAt(i, matrices[i]);
    heads.setMatrixAt(i, matrices[i]);
    hairs.setMatrixAt(i, matrices[i]);
  }

  /* What a stand is actually wearing: mostly the club's colours, and among them the whites, blacks,
     greys and navies that make up the rest of any crowd. Two colours alone read as a screen door. */
  const WARDROBE = ["#f2f2ee", "#111114", "#3a3a3e", "#8d8d90", "#1c2a48", "#6d1a1a", "#c9c2b0", "#33465e", "#5c4630"];
  const SKINS = ["#f1cdae", "#e5b98f", "#d2a173", "#b8825a", "#9a6439", "#7a4b2a", "#5f3a22"];
  const wardrobe = WARDROBE.map((h) => new THREE.Color(h));
  const skin = SKINS.map((h) => new THREE.Color(h));
  const paint = (colors: [string, string]) => {
    const a = new THREE.Color(colors[0]);
    const b = new THREE.Color(colors[1]);
    for (let i = 0; i < roles.length; i++) {
      /* four in five wear the club, the rest wear what they came in */
      const r = roles[i];
      const shirt = r < 0.42 ? a : r < 0.8 ? b : wardrobe[Math.floor((r - 0.8) * 45) % wardrobe.length];
      body.setColorAt(i, shirt.clone().multiplyScalar(shades[i]));
      heads.setColorAt(i, skin[Math.floor(skins[i] * skins.length) % skin.length].clone().multiplyScalar(0.94 + shades[i] * 0.08));
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  };
  paint(club);
  for (const mesh of [body, heads, hairs]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }
  const group = new THREE.Group();
  group.name = "crowd";
  group.add(body, heads, hairs);

  const gone = new THREE.Matrix4().makeScale(0, 0, 0);
  const hidden = new Uint8Array(matrices.length);
  const spot = new THREE.Vector3();
  const mask = (masks: THREE.Box3[]) => {
    let changed = false;
    for (let i = 0; i < spots.length; i++) {
      spot.setFromMatrixPosition(matrices[i]);
      let inside = false;
      for (const box of masks) {
        if (box.containsPoint(spot)) {
          inside = true;
          break;
        }
      }
      if (inside !== (hidden[i] === 1)) {
        hidden[i] = inside ? 1 : 0;
        const m = inside ? gone : matrices[i];
        body.setMatrixAt(i, m);
        heads.setMatrixAt(i, m);
        hairs.setMatrixAt(i, m);
        changed = true;
      }
    }
    if (changed) {
      body.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      hairs.instanceMatrix.needsUpdate = true;
    }
  };
  /* The people who hold the sheets up. One supporter per column of the mosaic, placed exactly
     where the tifo layer drew the sheet, so a head and a pair of hands show in every gap of the
     print instead of only where the terrace walk happened to put someone. */
  const HOLDER_MAX = 20000;
  const holderBody = new THREE.InstancedMesh(bodyGeo, bodyMat, HOLDER_MAX);
  const holderHeads = new THREE.InstancedMesh(head, headMat, HOLDER_MAX);
  const holderHairs = new THREE.InstancedMesh(hair, hairMat, HOLDER_MAX);
  for (const m of [holderBody, holderHeads, holderHairs]) {
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
  }
  group.add(holderBody, holderHeads, holderHairs);
  let holderCount = 0;
  const setHolders = (spots: { tau: number; d: number; y: number }[]) => {
    const n = Math.min(HOLDER_MAX, spots.length);
    for (let i = 0; i < n; i++) {
      const sp = spots[i];
      const m = ringMatrix(sp.d, sp.tau, sp.y + 0.02);
      /* the same crowd of sizes and shirts as the rest of the stand, chosen by position so it
         never changes between builds */
      const r = ((i * 2654435761) >>> 0) % 1000 / 1000;
      m.scale(new THREE.Vector3(0.94 + r * 0.12, 0.9 + ((i * 40503) % 100) / 500, 0.94 + r * 0.12));
      holderBody.setMatrixAt(i, m);
      holderHeads.setMatrixAt(i, m);
      holderHairs.setMatrixAt(i, m);
      const shirt = r < 0.42 ? new THREE.Color(club[0]) : r < 0.8 ? new THREE.Color(club[1]) : wardrobe[Math.floor(r * 97) % wardrobe.length];
      holderBody.setColorAt(i, shirt.multiplyScalar(0.8 + ((i * 7919) % 100) / 400));
      holderHeads.setColorAt(i, skin[Math.floor(r * 71) % skin.length]);
    }
    holderCount = n;
    holderBody.count = n;
    holderHeads.count = n;
    holderHairs.count = n;
    if (holderBody.instanceColor) holderBody.instanceColor.needsUpdate = true;
    if (holderHeads.instanceColor) holderHeads.instanceColor.needsUpdate = true;
    holderBody.instanceMatrix.needsUpdate = true;
    holderHeads.instanceMatrix.needsUpdate = true;
    holderHairs.instanceMatrix.needsUpdate = true;
  };

  return { mesh: group, paint, mask, setHolders, count: () => matrices.length + holderCount };
}

/* ------------------------------------------------------------------ */
/*  Main builder                                                       */
/* ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ */
/*  Flares                                                             */
/* ------------------------------------------------------------------ */

/* A soft round dab, tinted per point: the smoke and the sparks both use it. */
function flareTexture(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, "rgba(255,255,255,0.98)");
    g.addColorStop(0.42, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(cv);
  t.needsUpdate = true;
  return t;
}

const FLARE_VERT = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (uScale / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FLARE_FRAG = `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
  }
`;

/* Red flares held up in the crowd. Each one stands in a spectator's hand - it is placed on a real
   seat, at hand height - and its smoke climbs from there and drifts, with sparks coming off the
   source. Smoke and sparks are two point clouds, so the whole set is two draw calls, and the smoke
   rises above the stands so it never sits over the print or the pitch. */
function buildFlares() {
  const rng = mulberry32(9137);
  const lower: { d: number; y: number }[] = [];
  const upper: { d: number; y: number }[] = [];
  {
    let d = 0;
    for (let r = 0; r < DIM.lowerRows; r++) {
      d += DIM.lowerTread;
      lower.push({ d, y: DIM.lowerY + r * DIM.lowerRiser });
      if (DIM.lowerCrossRows.includes(r)) d += DIM.crossAisle;
    }
    d = DIM.bandD + DIM.bandWalk;
    for (let r = 0; r < DIM.upperRows; r++) {
      d += DIM.upperTread;
      upper.push({ d, y: DIM.upperY + r * DIM.upperRiser });
      if (r === DIM.upperCrossRow) d += DIM.crossAisle;
    }
  }

  const COUNT = 30;
  const PUFFS = 13;
  const SPARKS = 14;

  const sources: { x: number; y: number; z: number; ox: number; oz: number; seed: number; speed: number; rise: number; drift: number }[] = [];
  for (let i = 0; i < COUNT; i++) {
    const isUpper = rng() > 0.5;
    const rows = isUpper ? upper : lower;
    const row = rows[Math.min(rows.length - 1, Math.floor(rng() * rows.length))];
    const tau = rng();
    const dSeat = row.d - 0.3;
    const m = ringMatrix(dSeat, tau, row.y + 0.02);
    const pos = new THREE.Vector3().setFromMatrixPosition(m);
    const len = Math.hypot(pos.x, pos.z) || 1;
    sources.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      ox: pos.x / len,
      oz: pos.z / len,
      seed: rng() * 10,
      speed: 0.09 + rng() * 0.06,
      rise: 7 + rng() * 7,
      drift: 1.1 + rng() * 1.7,
    });
  }

  const smokePos = new Float32Array(COUNT * PUFFS * 3);
  const smokeCol = new Float32Array(COUNT * PUFFS * 3);
  const smokeSize = new Float32Array(COUNT * PUFFS);
  const smokeAlpha = new Float32Array(COUNT * PUFFS);
  const sparkPos = new Float32Array(COUNT * SPARKS * 3);
  const sparkCol = new Float32Array(COUNT * SPARKS * 3);
  const sparkSize = new Float32Array(COUNT * SPARKS);
  const sparkAlpha = new Float32Array(COUNT * SPARKS);

  const map = flareTexture();
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute("aColor", new THREE.BufferAttribute(smokeCol, 3));
  smokeGeo.setAttribute("aSize", new THREE.BufferAttribute(smokeSize, 1));
  smokeGeo.setAttribute("aAlpha", new THREE.BufferAttribute(smokeAlpha, 1));
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uScale: { value: 1150 } },
    vertexShader: FLARE_VERT,
    fragmentShader: FLARE_FRAG,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  smoke.renderOrder = 3;
  smoke.name = "flares";

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute("aColor", new THREE.BufferAttribute(sparkCol, 3));
  sparkGeo.setAttribute("aSize", new THREE.BufferAttribute(sparkSize, 1));
  sparkGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sparkAlpha, 1));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uScale: { value: 760 } },
    vertexShader: FLARE_VERT,
    fragmentShader: FLARE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 4;

  const group = new THREE.Group();
  group.name = "flare-smoke";
  group.add(smoke);
  group.add(sparks);

  const update = (time: number) => {
    for (let i = 0; i < COUNT; i++) {
      const s = sources[i];
      for (let j = 0; j < PUFFS; j++) {
        const k = i * PUFFS + j;
        const age = ((time * s.speed + j / PUFFS + s.seed) % 1 + 1) % 1;
        const climb = age * s.rise;
        const sway = Math.sin((age * 2.4 + s.seed) * 3.1) * s.drift * age;
        const sway2 = Math.cos((age * 2.1 + s.seed) * 2.7) * s.drift * age;
        smokePos[k * 3] = s.x + sway + s.ox * climb * 0.16;
        smokePos[k * 3 + 1] = s.y + 0.85 + climb;
        smokePos[k * 3 + 2] = s.z + sway2 + s.oz * climb * 0.16;
        const fade = Math.sin(Math.PI * Math.min(1, age * 1.08));
        smokeAlpha[k] = fade * 0.55;
        smokeSize[k] = 0.55 + age * 1.9;
        const heat = 1 - Math.min(1, age * 2.4);
        smokeCol[k * 3] = 0.82 + heat * 0.18;
        smokeCol[k * 3 + 1] = 0.13 + heat * 0.3;
        smokeCol[k * 3 + 2] = 0.11 + heat * 0.12;
      }
      for (let j = 0; j < SPARKS; j++) {
        const k = i * SPARKS + j;
        const age = ((time * 0.6 + j / SPARKS + s.seed * 0.37) % 1 + 1) % 1;
        const climb = age * (2.2 + s.rise * 0.16);
        const side = Math.sin((s.seed + j) * 2.3) * age * 0.9;
        sparkPos[k * 3] = s.x + side + s.ox * climb * 0.1;
        sparkPos[k * 3 + 1] = s.y + 0.95 + climb;
        sparkPos[k * 3 + 2] = s.z + Math.cos((s.seed + j) * 1.7) * age * 0.9 + s.oz * climb * 0.1;
        const life = 1 - age;
        sparkAlpha[k] = life * life * 0.95;
        sparkSize[k] = 0.14 + life * 0.12;
        sparkCol[k * 3] = 1.0;
        sparkCol[k * 3 + 1] = 0.55 + life * 0.35;
        sparkCol[k * 3 + 2] = 0.2 + life * 0.2;
      }
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeGeo.attributes.aColor.needsUpdate = true;
    smokeGeo.attributes.aSize.needsUpdate = true;
    smokeGeo.attributes.aAlpha.needsUpdate = true;
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.aColor.needsUpdate = true;
    sparkGeo.attributes.aSize.needsUpdate = true;
    sparkGeo.attributes.aAlpha.needsUpdate = true;
  };
  update(0);

  return { group, update };
}

export function buildStadium(club: [string, string] = ["#2f5cb4", "#dc7a2c"]): StadiumHandles {
  const group = new THREE.Group();
  group.name = "stadium";

  const flagUniforms = { time: { value: 0 } };
  const animated: { update: (time: number, night: number) => void }[] = [];

  /* ---------------- shared materials ---------------- */
  const seatMats: THREE.MeshStandardMaterial[] = SEAT_KEYS.map((k) =>
    std({ map: TX.seatTile(seatTint(k, club)), roughness: 0.84, metalness: 0.02, side: THREE.DoubleSide })
  );
  const bowlMats: THREE.Material[] = [
    ...seatMats,
    std({ color: "#cfc9bd", map: TX.concreteTile("#cfc9bd", 11), roughness: 0.94, side: THREE.DoubleSide }),
    std({ color: "#a9a196", map: TX.concreteTile("#a9a196", 12), roughness: 0.96, side: THREE.DoubleSide }),
    std({ color: "#d9d4c8", map: TX.concreteTile("#d9d4c8", 13), roughness: 0.93, side: THREE.DoubleSide }),
    std({ color: "#c3b8a4", map: TX.concreteTile("#c3b8a4", 14), roughness: 0.94, side: THREE.DoubleSide }),
    std({ color: "#0a0b0d", roughness: 1.0, side: THREE.DoubleSide }),
    std({ color: "#ded8ca", map: TX.concreteTile("#ded8ca", 15), roughness: 0.92, side: THREE.DoubleSide }),
  ];

  /* ---------------- bowl ---------------- */
  const bowl = buildBowl(bowlMats);
  group.add(bowl);
  const crowd = buildCrowd(club);
  group.add(crowd.mesh);
  /* the red flares the crowd holds up */
  const flares = buildFlares();
  group.add(flares.group);

  /* ---------------- pitch, infield, track, apron ---------------- */
  const pitchTex = TX.pitchTexture();
  const pitchMat = std({ map: pitchTex, roughness: 0.93, metalness: 0.0 });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.halfX * 2, PITCH.halfZ * 2), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = DIM.pitchY;
  pitch.receiveShadow = true;
  group.add(pitch);

  const grassMat = std({ map: TX.grassTile(), roughness: 0.95, color: "#c9d8c2" });
  const infield = new THREE.Mesh(
    flatRingGeometry(BASE.W, BASE.L, -55.83, DIM.trackInner - 0.03, DIM.grassY, 1, 7, () => 0, 1.3),
    grassMat
  );
  infield.receiveShadow = true;
  group.add(infield);

  const trackMat = std({ map: TX.trackTile(), roughness: 0.9 });
  const track = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: DIM.trackInner, y: DIM.trackY },
        { d: DIM.trackOuter, y: DIM.trackY },
      ],
      materialCount: 1,
      segLen: 1.0,
      maxSegs: 1100,
      uv: () => ({ uScale: 9, vMode: "unit" }),
      mat: () => 0,
    }),
    trackMat
  );
  track.receiveShadow = true;
  group.add(track);

  const apronMat = std({ map: TX.apronTile(), roughness: 0.88 });
  const apron = new THREE.Mesh(
    flatRingGeometry(BASE.W, BASE.L, DIM.trackOuter, DIM.barrier, DIM.apronY, 1, 13, () => 0, 1.0),
    apronMat
  );
  apron.receiveShadow = true;
  group.add(apron);

  /* ---------------- advertising rings ---------------- */
  const hoardMat = std({ map: TX.bannerStrip("perimeter"), roughness: 0.7, side: THREE.DoubleSide });
  const hoarding = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: -0.38, y: 0.94 },
        { d: -0.38, y: 2.08 },
      ],
      materialCount: 1,
      segLen: 1.4,
      maxSegs: 700,
      uv: () => ({ uScale: 20, vMode: "tile", vScale: 1.14 }),
      mat: () => 0,
    }),
    hoardMat
  );
  group.add(hoarding);

  const bandMat = std({ map: TX.bannerStrip("band"), roughness: 0.65, side: THREE.DoubleSide });
  const bandRing = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: DIM.bandD - 0.06, y: 15.05 },
        { d: DIM.bandD - 0.06, y: 17.95 },
      ],
      materialCount: 1,
      segLen: 1.5,
      maxSegs: 650,
      uv: () => ({ uScale: 48.8, vMode: "tile", vScale: 2.9 }),
      mat: () => 0,
    }),
    bandMat
  );
  group.add(bandRing);

  /* ---------------- outer facade (fluted concrete) ---------------- */
  const facadeMat = std({
    color: "#ffffff",
    map: TX.weatheredFacadeTile(21, "#b9a68d"),
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  const facadeLightMat = std({
    color: "#ffffff",
    map: TX.weatheredFacadeTile(22, "#d8cfbf"),
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const facadeShadeMat = std({
    color: "#ffffff",
    map: TX.weatheredFacadeTile(23, "#9c8f7d"),
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  const louvreMat = std({
    color: "#ffffff",
    map: TX.louvreTile(),
    roughness: 0.42,
    metalness: 0.55,
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#ffcf8a"),
    emissiveIntensity: 0,
  });

  const facadeGeo = sweepProfile({
    baseW: BASE.W,
    baseL: BASE.L,
    tauStart: 0,
    tauEnd: 1,
    segLen: 1.3,
    maxSegs: 900,
    materialCount: 4,
    nodes: [
      { d: DIM.parapetD, y: DIM.facadeTop }, // inner top edge
      { d: DIM.facadeD + 1.55, y: DIM.facadeTop }, // coping top
      { d: DIM.facadeD + 1.55, y: DIM.facadeTop - 0.95 }, // coping outer face
      { d: DIM.facadeD, y: DIM.facadeTop - 0.95 }, // soffit
      { d: DIM.facadeD, y: DIM.facadeBaseY }, // fluted wall down to the base
    ],
    uv: () => ({ uScale: 7.5, vMode: "tile", vScale: 7.5 }),
    mat: (i) => (i === 0 ? 1 : i === 1 ? 1 : i === 2 ? 2 : 0),
    mod: (col, nodeIndex) => (nodeIndex >= 3 && col % 2 === 0 ? 1.25 : 0),
  });
  const facadeMesh = new THREE.Mesh(facadeGeo, [facadeMat, facadeLightMat, facadeShadeMat, louvreMat]);
  facadeMesh.castShadow = true;
  facadeMesh.receiveShadow = true;
  group.add(facadeMesh);

  // deep louvre band tucked between the fins
  const louvreBand = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: DIM.facadeD + 1.02, y: 27.6 },
        { d: DIM.facadeD + 1.02, y: 23.4 },
      ],
      materialCount: 1,
      segLen: 2.8,
      maxSegs: 420,
      uv: () => ({ uScale: 5, vMode: "tile", vScale: 5 }),
      mat: () => 0,
    }),
    louvreMat
  );
  group.add(louvreBand);

  /* exterior piers between the fluted bays */
  {
    const pierGeo = new THREE.BoxGeometry(1.55, 26.2, 1.9);
    pierGeo.translate(0, 13.1, 1.0);
    const piers = 60;
    const mats: THREE.Matrix4[] = [];
    for (let i = 0; i < piers; i++) {
      const tau = (i + 0.5) / piers;
      // keep the north façade clear where the gate sits
      if (tau > 0.985 || tau < 0.015) continue;
      mats.push(ringMatrix(DIM.facadeD + 0.05, tau, DIM.facadeBaseY));
    }
    const pierMesh = instanced(pierGeo, facadeLightMat, mats);
    pierMesh.castShadow = true;
    group.add(pierMesh);
  }

  /* ground-level entrance portals */
  {
    const recessMat = std({ color: "#14171c", roughness: 0.95 });
    const canopyMat = std({ color: "#e4dfd3", roughness: 0.65, metalness: 0.1 });
    const glassMat = std({ color: "#1e2c3c", roughness: 0.15, metalness: 0.6 });
    const recessGeos: THREE.BufferGeometry[] = [];
    const canopyParts: THREE.BufferGeometry[] = [];
    const glassParts: THREE.BufferGeometry[] = [];
    const portals = 10;
    for (let i = 0; i < portals; i++) {
      const tau = (i + 0.5) / portals;
      const base = ringMatrix(DIM.facadeD + 1.62, tau, 0);
      const mRecess = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 3.3, 0.02));
      const gRecess = new THREE.BoxGeometry(6.4, 6.2, 0.3).applyMatrix4(mRecess);
      recessGeos.push(gRecess);
      const mGlass = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 3.05, 0.14));
      glassParts.push(new THREE.BoxGeometry(4.6, 5.1, 0.16).applyMatrix4(mGlass));
      // canopy slab + two brackets
      const mCanopy = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 6.95, 1.5));
      canopyParts.push(new THREE.BoxGeometry(8.6, 0.42, 3.6).applyMatrix4(mCanopy));
      for (const sx of [-3.7, 3.7]) {
        const mBracket = base
          .clone()
          .multiply(new THREE.Matrix4().makeTranslation(sx, 6.0, 0.95));
        canopyParts.push(new THREE.BoxGeometry(0.5, 1.9, 2.0).applyMatrix4(mBracket));
      }
    }
    const recessMesh = new THREE.Mesh(mergeGeometries(recessGeos, false)!, recessMat);
    recessGeos.forEach((g) => g.dispose());
    group.add(recessMesh);
    const canopyMesh = new THREE.Mesh(mergeGeometries(canopyParts, false)!, canopyMat);
    canopyParts.forEach((g) => g.dispose());
    canopyMesh.castShadow = true;
    group.add(canopyMesh);
    const glassMesh = new THREE.Mesh(mergeGeometries(glassParts, false)!, glassMat);
    glassParts.forEach((g) => g.dispose());
    group.add(glassMesh);
  }

  // base plinth (battered)
  const baseGeo = sweepProfile({
    baseW: BASE.W,
    baseL: BASE.L,
    nodes: [
      { d: DIM.facadeD + 0.42, y: DIM.facadeBaseY + 0.02 },
      { d: DIM.facadeD + 0.42, y: 2.0 },
      { d: DIM.facadeD + 1.6, y: 1.15 },
      { d: DIM.facadeD + 1.6, y: 0 },
    ],
    materialCount: 2,
    segLen: 2.6,
    maxSegs: 460,
    uv: () => ({ uScale: 9, vMode: "tile", vScale: 9 }),
    mat: (i) => (i === 2 ? 1 : 0),
  });
  const baseMesh = new THREE.Mesh(baseGeo, [facadeMat, facadeShadeMat]);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  /* ---------------- cantilevered roof (west stand) ---------------- */
  const roofUnderMat = std({ color: "#e4e1da", map: TX.concreteTile("#e4e1da", 31, false), roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide });
  const roofTopMat = std({
    color: "#ffffff",
    map: TX.roofTile(),
    roughness: 0.42,
    metalness: 0.5,
    side: THREE.DoubleSide,
  });
  const roofTrimMat = std({ color: "#f1eee6", roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide });

  const roofNodes: SweepNode[] = [
    { d: DIM.roofOuterD, y: 39.2 }, // underside, outer edge
    { d: DIM.roofInnerD, y: 36.6 }, // underside, inner edge
    { d: DIM.roofInnerD, y: 38.0 }, // inner fascia top
    { d: DIM.roofOuterD, y: 39.8 }, // roof top, outer edge
    { d: DIM.roofOuterD, y: 39.2 }, // outer fascia bottom (closes the loop)
  ];
  const roofGeo = sweepProfile({
    baseW: BASE.W,
    baseL: BASE.L,
    tauStart: DIM.roofTauStart,
    tauEnd: DIM.roofTauEnd,
    segLen: 1.6,
    maxSegs: 400,
    materialCount: 4,
    nodes: roofNodes,
    uv: () => ({ uScale: 10, vMode: "tile", vScale: 10 }),
    mat: (i) => (i === 1 ? 2 : i === 2 ? 1 : 0),
  });
  const roofMesh = new THREE.Mesh(roofGeo, [roofUnderMat, roofTopMat, roofTrimMat, roofTrimMat]);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // roof end caps
  const capMat = std({ color: "#e9e5db", roughness: 0.7, side: THREE.DoubleSide });
  const capGeos: THREE.BufferGeometry[] = [];
  for (const tau of [DIM.roofTauStart, DIM.roofTauEnd]) {
    const pts = roofNodes.slice(0, 4).map((n) => {
      const p = ringPoint(n.d, tau);
      return new THREE.Vector3(p.x, n.y, p.z);
    });
    const idx: number[] = [0, 1, 2, 0, 2, 3];
    const arr: number[] = [];
    idx.forEach((k) => arr.push(pts[k].x, pts[k].y, pts[k].z));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    capGeos.push(g);
  }
  group.add(new THREE.Mesh(mergeGeometries(capGeos, false)!, capMat));
  capGeos.forEach((g) => g.dispose());

  // radial ribs under the canopy
  const ribGeo = new THREE.BoxGeometry(0.42, 1.15, 27.6);
  ribGeo.translate(0, -0.55, 0);
  const ribMat = std({ color: "#dedad0", roughness: 0.6, metalness: 0.2 });
  const ribMats: THREE.Matrix4[] = [];
  const nRibs = 52;
  const slope = Math.atan2(39.2 - 36.6, DIM.roofOuterD - DIM.roofInnerD);
  for (let i = 0; i < nRibs; i++) {
    const tau = lerp(DIM.roofTauStart, DIM.roofTauEnd, i / (nRibs - 1));
    const m = ringMatrix((DIM.roofOuterD + DIM.roofInnerD) / 2, tau, 37.25);
    m.multiply(new THREE.Matrix4().makeRotationX(slope));
    ribMats.push(m);
  }
  group.add(instanced(ribGeo, ribMat, ribMats));

  // struts pushing the canopy
  const strutGeo = new THREE.CylinderGeometry(0.26, 0.26, 1, 8);
  strutGeo.translate(0, 0.5, 0);
  const strutMat = std({ color: "#e8e4db", roughness: 0.5, metalness: 0.3 });
  const strutMats: THREE.Matrix4[] = [];
  for (let i = 0; i < 11; i++) {
    const tau = lerp(DIM.roofTauStart + 0.02, DIM.roofTauEnd - 0.02, i / 10);
    const a = ringPoint(DIM.facadeD + 0.4, tau);
    const b = ringPoint(DIM.roofInnerD + 15.5, tau);
    strutMats.push(strutMatrix(new THREE.Vector3(a.x, 36.1, a.z), new THREE.Vector3(b.x, 38.35, b.z), 1));
  }
  group.add(instanced(strutGeo, strutMat, strutMats));

  // luminaires under the canopy
  const roofLampMat = std({
    color: "#f2efe6",
    roughness: 0.4,
    emissive: new THREE.Color("#fff1d0"),
    emissiveIntensity: 0.0,
  });
  const lampGeo = new THREE.BoxGeometry(2.1, 0.2, 0.8);
  const lampMats: THREE.Matrix4[] = [];
  for (let i = 0; i < 30; i++) {
    const tau = lerp(DIM.roofTauStart + 0.006, DIM.roofTauEnd - 0.006, i / 29);
    lampMats.push(ringMatrix(DIM.roofInnerD + 1.2, tau, 36.5));
  }
  group.add(instanced(lampGeo, roofLampMat, lampMats));

  /* ---------------- floodlight towers ---------------- */
  const tpl = makeTowerTemplate();
  const towerHeads: THREE.Vector3[] = [];
  for (const [x, z] of TOWER_POSITIONS) {
    const tower = new THREE.Group();
    tower.position.set(x, 0, z);
    const mastConcrete = new THREE.Mesh(tpl.concreteGeo, tpl.matConcrete);
    mastConcrete.castShadow = true;
    tower.add(mastConcrete);
    const mastSteel = new THREE.Mesh(tpl.steelGeo, tpl.matSteel);
    mastSteel.castShadow = true;
    tower.add(mastSteel);
    const head = tpl.head.clone(true);
    tower.add(head);
    group.add(tower);
    tower.updateMatrixWorld(true);
    head.lookAt(new THREE.Vector3(0, 2, 0));
    const worldHead = new THREE.Vector3(x, TOWER_HEAD_Y, z);
    towerHeads.push(worldHead);
  }
  // share the animated lamp/glow/beam materials across clones via the template
  const lampsMat = tpl.lampsMat;
  const glowMat = tpl.glowMat;
  const coneMat = tpl.coneMat;

  /* ---------------- scoreboards ---------------- */
  const screen = TX.makeScreenCanvas();
  const screenMat = new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false });
  const screenFrameMat = std({ color: "#1c2430", roughness: 0.55, metalness: 0.5 });
  const screenBackMat = std({
    color: "#6d7783",
    map: TX.concreteTile("#6d7783", 71, false),
    roughness: 0.5,
    metalness: 0.55,
  });
  const boardGeoS = new THREE.Group();
  for (const tau of [0.375, 0.875]) {
    const dOut = DIM.facadeD + 0.9;
    const p = ringPoint(dOut, tau);
    const g = new THREE.Group();
    g.position.set(p.x, 42.4, p.z);
    const yaw = tau === 0.375 ? Math.PI : 0;
    g.rotation.y = yaw;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(29.6, 10.17), screenMat);
    face.position.z = 0.62;
    g.add(face);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(31.0, 11.5, 1.1), [
      screenFrameMat,
      screenFrameMat,
      screenFrameMat,
      screenFrameMat,
      screenBackMat,
      screenFrameMat,
    ]);
    frame.position.z = 0.0;
    frame.castShadow = true;
    g.add(frame);
    // rear truss frame so the back of the board reads as structure
    for (const sx of [-11, 0, 11]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 11.2, 0.34), screenFrameMat);
      post.position.set(sx, 0, -0.72);
      g.add(post);
    }
    for (const sy of [-4.6, 0, 4.6]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(30.6, 0.3, 0.3), screenFrameMat);
      beam.position.set(0, sy, -0.72);
      g.add(beam);
    }
    for (const sx of [-10, 10]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 7.6, 0.8), screenFrameMat);
      leg.position.set(sx, -8.4, -0.4);
      g.add(leg);
    }
    boardGeoS.add(g);
  }
  group.add(boardGeoS);

  /* ---------------- north gate with painted facade ---------------- */
  const gate = buildGate();
  group.add(gate);

  /* ---------------- goals, corner flags, dugouts ---------------- */
  group.add(buildGoal(1));
  group.add(buildGoal(-1));
  group.add(buildPitchFurniture());

  /* ---------------- plaza flag row ---------------- */
  const flagTex = TX.flagEgyptTexture();
  const flagGeo = new THREE.PlaneGeometry(3.4, 2.2, 16, 8);
  flagGeo.translate(1.7, 0, 0);
  const flagMat = makeFlagMaterial(flagTex, flagUniforms);
  const poleMat = std({ color: "#e8e6df", roughness: 0.5, metalness: 0.35 });

  // flag poles on the gate roof (gate group is translated to the gate centre)
  const gateFlagTop = GATE.height + 1.2 + 0.9 + 9.0;
  for (let i = 0; i < 9; i++) {
    const x = -42 + i * 10.5;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 9.6, 8), poleMat);
    pole.position.set(x, gateFlagTop - 4.8, -3.6);
    pole.castShadow = true;
    gate.add(pole);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(GATE.x + x, gateFlagTop - 1.6, GATE.z - 3.6);
    flag.rotation.y = 0.25 + (i % 3) * 0.06;
    group.add(flag);
  }

  /* ---------------- animation ---------------- */
  animated.push({ update: (time) => flares.update(time) });
  animated.push({
    update: (time, night) => {
      flagUniforms.time.value = time;
      screen.draw(time);
      const glow = night;
      lampsMat.emissiveIntensity = 0.06 + glow * 3.6;
      glowMat.opacity = glow * 0.85;
      coneMat.opacity = glow * 0.075;
      roofLampMat.emissiveIntensity = glow * 1.5;
      louvreMat.emissiveIntensity = glow * 0.42;
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.1);
      tpl.beaconMat.emissiveIntensity = 0.15 + glow * (0.6 + pulse * 2.8);
      tpl.beaconGlowMat.opacity = glow * (0.15 + pulse * 0.65);
    },
  });

  const update = (time: number, night: number) => {
    for (const a of animated) a.update(time, night);
  };

  return {
    group,
    update,
    towerHeads,
    gate,
    setCrowd: (on: boolean) => {
      crowd.mesh.visible = on;
    },
    maskCrowd: (masks) => crowd.mask(masks),
    setHolders: (spots) => crowd.setHolders(spots),
    crowdCount: () => crowd.count(),
    setColors: (colors: [string, string]) => {
      seatMats.forEach((m, i) => {
        const tex = TX.seatTile(seatTint(SEAT_KEYS[i], colors));
        m.map?.dispose();
        m.map = tex;
        m.needsUpdate = true;
      });
      crowd.paint(colors);
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Goals                                                              */
/* ------------------------------------------------------------------ */

function buildGoal(sign: 1 | -1): THREE.Group {
  const g = new THREE.Group();
  const white = std({ color: "#f4f4ef", roughness: 0.45, metalness: 0.1 });
  const postGeo = new THREE.CylinderGeometry(0.065, 0.065, 2.44, 12);
  for (const x of [-3.66, 3.66]) {
    const post = new THREE.Mesh(postGeo, white);
    post.position.set(x, 1.22, 0);
    g.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 7.4, 12), white);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 2.44, 0);
  g.add(bar);
  // back frame
  const backDepth = 2.5;
  for (const x of [-3.66, 3.66]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.1, 8), white);
    p.position.set(x, 0.55, sign * backDepth);
    g.add(p);
  }
  const groundBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 7.4, 8), white);
  groundBar.rotation.z = Math.PI / 2;
  groundBar.position.set(0, 0.05, sign * backDepth);
  g.add(groundBar);

  const netTex = TX.netTile();
  const netMat = std({
    map: netTex,
    transparent: true,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.9,
    color: "#f6f6f2",
  });

  // slanted back net
  const len = Math.hypot(2.44, backDepth);
  const backGeo = new THREE.PlaneGeometry(7.32, len);
  {
    const uv = backGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 7.32, uv.getY(i) * len);
  }
  const back = new THREE.Mesh(backGeo, netMat);
  back.rotation.x = Math.atan2(-sign * backDepth, 2.44);
  back.position.set(0, 1.22, sign * backDepth * 0.5);
  g.add(back);

  // side triangles
  for (const x of [-3.66, 3.66]) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, 2.44);
    shape.lineTo(sign * backDepth, 0);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const mesh = new THREE.Mesh(geo, netMat);
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(x, 0, 0);
    g.add(mesh);
  }
  // top net (from the crossbar back to the top of the back frame)
  const topShape = new THREE.Shape();
  topShape.moveTo(0, 0);
  topShape.lineTo(sign * backDepth, -2.44 + 1.1);
  topShape.lineTo(sign * backDepth, -2.44);
  topShape.lineTo(0, 0);
  const topGeo = new THREE.ShapeGeometry(topShape);
  const top = new THREE.Mesh(topGeo, netMat);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 2.44, 0);
  g.add(top);

  g.position.z = sign * PITCH.halfZ;
  return g;
}

/* ------------------------------------------------------------------ */
/*  Corner flags & dugouts                                             */
/* ------------------------------------------------------------------ */

function buildPitchFurniture(): THREE.Group {
  const g = new THREE.Group();
  const poleMat = std({ color: "#f1f1ec", roughness: 0.5 });
  const colors = ["#e8c23a", "#d94f3a", "#e8c23a", "#d94f3a"];
  let i = 0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 6), poleMat);
      pole.position.set(sx * (PITCH.halfX - 0.15), 0.85, sz * (PITCH.halfZ - 0.15));
      g.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.48, 0.34),
        std({ color: colors[i % 4], roughness: 0.8, side: THREE.DoubleSide })
      );
      flag.position.set(sx * (PITCH.halfX - 0.15) + 0.26, 1.5, sz * (PITCH.halfZ - 0.15));
      g.add(flag);
      i++;
    }
  }

  // two team dugouts on the west apron
  const frameMat = std({ color: "#2a3442", roughness: 0.45, metalness: 0.4 });
  const seatMat = std({ color: "#1f3f7a", roughness: 0.8 });
  const glassMat = std({ color: "#cfe4f2", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.22 });
  for (const sz of [-1, 1]) {
    const dug = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.28, 7.4), frameMat);
    base.position.y = 0.2;
    dug.add(base);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 6.8), seatMat);
    seat.position.set(-0.2, 0.56, 0);
    dug.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.75, 7.0), seatMat);
    back.position.set(0.72, 0.95, 0);
    dug.add(back);
    for (const z of [-3.55, 3.55]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.3, 0.15), frameMat);
      post.position.set(0.9, 1.4, z);
      dug.add(post);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 7.6), frameMat);
    roof.position.set(0.15, 2.58, 0);
    roof.rotation.z = 0.06;
    dug.add(roof);
    const side = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.9, 0.06), glassMat);
    side.position.set(0.1, 1.45, 3.62);
    side.rotation.y = 0;
    dug.add(side.clone());
    side.position.z = -3.62;
    dug.add(side);
    dug.position.set(-(PITCH.halfX + 15.2), 0.05, sz * 13);
    g.add(dug);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/*  North gate building                                                */
/* ------------------------------------------------------------------ */

function buildGate(): THREE.Group {
  const gate = new THREE.Group();
  gate.name = "gate";
  gate.position.set(GATE.x, 0, GATE.z);

  const cream = std({ color: "#e6dfd0", map: TX.concreteTile("#e6dfd0", 41), roughness: 0.9 });
  const creamDark = std({ color: "#c9c0ae", map: TX.concreteTile("#c9c0ae", 42), roughness: 0.92 });
  const mural = std({ map: TX.gateFacadeTexture(), roughness: 0.72 });
  const stone = std({ color: "#c2b8a4", map: TX.pavementTile(), roughness: 0.95 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(GATE.width, GATE.height, GATE.depth), [
    cream,
    cream,
    creamDark,
    creamDark,
    cream,
    mural,
  ]);
  body.position.y = GATE.height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  gate.add(body);

  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(GATE.width + 4.2, 1.1, GATE.depth + 2.6), cream);
  roofSlab.position.y = GATE.height + 0.55;
  roofSlab.castShadow = true;
  gate.add(roofSlab);
  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(GATE.width + 4.8, 0.28, GATE.depth + 3.2), creamDark);
  roofTrim.position.y = GATE.height + 1.2;
  gate.add(roofTrim);
  // small dome-ish centrepiece
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), creamDark);
  dome.position.set(0, GATE.height + 1.2, 0);
  dome.scale.set(1.5, 0.8, 1);
  gate.add(dome);

  // side wings
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(28, 10.6, 7.2), cream);
    wing.position.set(sx * (GATE.width / 2 + 15), 5.3, -0.6);
    wing.castShadow = true;
    wing.receiveShadow = true;
    gate.add(wing);
    const wingCap = new THREE.Mesh(new THREE.BoxGeometry(29.2, 0.6, 8.2), creamDark);
    wingCap.position.set(sx * (GATE.width / 2 + 15), 10.9, -0.6);
    gate.add(wingCap);
    // dark arches on the wing fronts
    for (let k = 0; k < 4; k++) {
      const arch = new THREE.Mesh(
        new THREE.PlaneGeometry(3.6, 5.6),
        std({ color: "#201c18", roughness: 0.95 })
      );
      arch.position.set(sx * (GATE.width / 2 + 4 + k * 6.6), 3.4, -4.24);
      arch.rotation.y = Math.PI;
      gate.add(arch);
    }
    // end pylons
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(5.2, 15.5, 9.4), cream);
    pylon.position.set(sx * (GATE.width / 2 + 31), 7.75, -0.6);
    pylon.castShadow = true;
    gate.add(pylon);
    const pylonCap = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.8, 10.4), creamDark);
    pylonCap.position.set(sx * (GATE.width / 2 + 31), 15.9, -0.6);
    gate.add(pylonCap);
  }

  // steps in front (north side)
  for (let k = 0; k < 2; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(GATE.width + 10 + k * 8, 0.2, 1.5), stone);
    step.position.set(0, 0.34 - k * 0.18, -GATE.depth / 2 - 0.9 - k * 1.5);
    step.receiveShadow = true;
    gate.add(step);
  }
  const apronSlab = new THREE.Mesh(new THREE.BoxGeometry(GATE.width + 30, 0.34, 5.2), stone);
  apronSlab.position.set(0, 0.17, -GATE.depth / 2 - 2.6);
  apronSlab.receiveShadow = true;
  gate.add(apronSlab);

  // lamp posts flanking the entrance
  const lampMat = std({ color: "#3a3f46", roughness: 0.5, metalness: 0.5 });
  const bulbMat = std({ color: "#fff4da", emissive: new THREE.Color("#ffdf9e"), emissiveIntensity: 0.6, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    for (const dx of [12, 34]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 8, 8), lampMat);
      post.position.set(sx * (GATE.width / 2 + dx * 0.2 + 8), 4.0, -GATE.depth / 2 - 3.4);
      gate.add(post);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), bulbMat);
      bulb.position.set(post.position.x, 8.1, post.position.z);
      gate.add(bulb);
    }
  }
  return gate;
}

/* ------------------------------------------------------------------ */
/*  Re-export so the scene can compose lighting                        */
/* ------------------------------------------------------------------ */
