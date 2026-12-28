import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BASE, DIM, GATE, RING_ROAD, OUTER } from "./constants";
import { capsuleArc, capsulePoint, capsulePerimeter, mulberry32, sweepProfile } from "./geometry";
import * as TX from "./textures";

export interface CityHandles {
  group: THREE.Group;
  update: (time: number, night: number) => void;
}

const UP = new THREE.Vector3(0, 1, 0);

function ringPoint(d: number, tau: number) {
  return capsulePoint(BASE.W + d, BASE.L + d, tau);
}

function ringMatrix(d: number, tau: number, y: number, extraYaw = 0, scale = 1): THREE.Matrix4 {
  const p = ringPoint(d, tau);
  const xAxis = new THREE.Vector3(p.nz, 0, -p.nx);
  const zAxis = new THREE.Vector3(p.nx, 0, p.nz);
  const m = new THREE.Matrix4().makeBasis(xAxis, UP, zAxis);
  m.setPosition(p.x, y, p.z);
  if (extraYaw) m.multiply(new THREE.Matrix4().makeRotationY(extraYaw));
  if (scale !== 1) m.multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  return m;
}

/** Signed distance outside the stadium footprint capsule. */
function outsideDistance(x: number, z: number): number {
  const straight = OUTER.L - OUTER.W;
  const d = Math.hypot(Math.abs(x), Math.max(Math.abs(z) - straight, 0));
  return d - OUTER.W;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], mats: THREE.Matrix4[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
  for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Buildings                                                          */
/* ------------------------------------------------------------------ */

function buildingGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const faces: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = faces[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * (fw / 12.5), uv.getY(k) * (fh / 31));
    }
  }
  g.translate(0, h / 2, 0);
  return g;
}

const BLOCK_SHAPES: [number, number, number][] = [
  [30, 26, 17],
  [38, 40, 19],
  [23, 47, 20],
  [44, 30, 22],
  [19, 21, 16],
  [34, 54, 21],
  [27, 36, 18],
  [16, 58, 16],
];

function buildCityBlocks(
  sideMat: THREE.MeshStandardMaterial,
  roofMat: THREE.MeshStandardMaterial,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const palette = ["#d9d0c0", "#cbbea8", "#e4dccd", "#bfae96", "#d4c8b4", "#c6b59d", "#ddd4c3", "#b3a48d"];
  const matrices: THREE.Matrix4[][] = BLOCK_SHAPES.map(() => []);
  const colors: THREE.Color[][] = BLOCK_SHAPES.map(() => []);
  const tankMats: THREE.Matrix4[] = [];
  const boxMats: THREE.Matrix4[] = [];

  const cell = 49;
  for (let ix = -15; ix <= 15; ix++) {
    for (let iz = -15; iz <= 15; iz++) {
      const x = ix * cell + (rng() - 0.5) * 16;
      const z = iz * cell + (rng() - 0.5) * 16;
      const out = outsideDistance(x, z);
      if (out < 158) continue;
      if (out > 760) continue;
      // keep the northern approach corridor clear
      if (Math.abs(x) < 34 && z < -(OUTER.L + 10)) continue;
      // sports city / fair grounds to the west-south-west
      if (x < -175 && x > -520 && z > -170 && z < 190) continue;
      // green wedge to the south east
      if (x > 170 && z > 130) {
        if (rng() > 0.22) continue;
      }
      if (rng() > 0.5) continue;
      const v = Math.floor(rng() * BLOCK_SHAPES.length);
      const rot = rng() > 0.5 ? Math.PI / 2 : 0;
      const m = new THREE.Matrix4().makeRotationY(rot + (rng() - 0.5) * 0.14);
      const jitter = 0.86 + rng() * 0.3;
      m.scale(new THREE.Vector3(jitter, 1, jitter));
      m.setPosition(x, 0, z);
      matrices[v].push(m);
      colors[v].push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
      // Rooftop clutter: water tanks and plant rooms break up the skyline.
      const [bw, bh, bd] = BLOCK_SHAPES[v];
      const clutter = rng() > 0.3 ? 2 : 1;
      for (let q = 0; q < clutter; q++) {
        const isTank = rng() > 0.5;
        const local = new THREE.Matrix4().makeTranslation(
          (rng() - 0.5) * bw * 0.55,
          bh + (isTank ? 1.15 : 0.8),
          (rng() - 0.5) * bd * 0.55
        );
        (isTank ? tankMats : boxMats).push(m.clone().multiply(local));
      }
    }
  }

  BLOCK_SHAPES.forEach(([w, h, d], i) => {
    const geo = buildingGeo(w, h, d);
    const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];
    const mesh = instanced(geo, mats, matrices[i]);
    mesh.frustumCulled = false;
    colors[i].forEach((c, k) => mesh.setColorAt(k, c));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    g.add(mesh);
  });

  const tankGeo = new THREE.CylinderGeometry(1.15, 1.15, 2.3, 12);
  const tankMat = new THREE.MeshStandardMaterial({ color: "#4a4f55", roughness: 0.65, metalness: 0.25 });
  if (tankMats.length) g.add(instanced(tankGeo, tankMat, tankMats));
  const boxGeo = new THREE.BoxGeometry(3.2, 1.6, 2.6);
  if (boxMats.length) g.add(instanced(boxGeo, roofMat, boxMats));

  // Distant skyline ring (single material, no groups → cheaper)
  const farGeo = buildingGeo(42, 44, 26);
  const farMat = new THREE.MeshStandardMaterial({
    map: sideMat.map,
    color: "#cfc5b2",
    roughness: 0.95,
  });
  const farMats: THREE.Matrix4[] = [];
  const ringRng = rng;
  for (let i = 0; i < 170; i++) {
    const a = ringRng() * Math.PI * 2;
    const r = 820 + ringRng() * 760;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const sc = 0.7 + ringRng() * 1.6;
    const m = new THREE.Matrix4().makeRotationY(Math.floor(ringRng() * 4) * (Math.PI / 2) + (ringRng() - 0.5) * 0.2);
    m.scale(new THREE.Vector3(sc, 0.6 + ringRng() * 1.6, sc));
    m.setPosition(x, 0, z);
    farMats.push(m);
  }
  const far = instanced(farGeo, farMat, farMats);
  g.add(far);
  return g;
}

/* ------------------------------------------------------------------ */
/*  Vegetation                                                         */
/* ------------------------------------------------------------------ */

function buildVegetation(rng: () => number): THREE.Group {
  const g = new THREE.Group();

  /* round trees */
  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.46, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const leafParts: THREE.BufferGeometry[] = [];
  const blobs: [number, number, number, number][] = [
    [0, 5.0, 0, 2.5],
    [1.5, 4.2, 0.7, 1.8],
    [-1.3, 4.4, -0.9, 1.7],
    [0.3, 6.3, -0.4, 1.6],
  ];
  for (const [bx, by, bz, br] of blobs) {
    const s = new THREE.IcosahedronGeometry(br, 1);
    s.translate(bx, by, bz);
    leafParts.push(s);
  }
  const leafGeo = mergeGeometries(leafParts, false)!;
  leafParts.forEach((p) => p.dispose());

  const trunkMat = new THREE.MeshStandardMaterial({ color: "#6b5a44", roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: "#4a7034", roughness: 0.92, flatShading: true });

  const treeMats: THREE.Matrix4[] = [];
  const leafCols: THREE.Color[] = [];
  for (let i = 0; i < 190; i++) {
    const tau = rng();
    const d = 101 + rng() * 40;
    const p = ringPoint(d, tau);
    if (Math.abs(p.x) < 22 && p.z < 0) continue;
    if (p.x < -175 && p.x > -520 && p.z > -170 && p.z < 190) continue;
    const sc = 0.85 + rng() * 0.75;
    const m = new THREE.Matrix4().makeRotationY(rng() * Math.PI * 2);
    m.scale(new THREE.Vector3(sc, sc * (0.9 + rng() * 0.3), sc));
    m.setPosition(p.x, 0, p.z);
    treeMats.push(m);
    const t = rng();
    leafCols.push(new THREE.Color().setHSL(0.26 + t * 0.05, 0.34 + rng() * 0.16, 0.2 + rng() * 0.1));
  }
  // street trees along the approach road
  for (let i = 0; i < 26; i++) {
    for (const sx of [-1, 1]) {
      const z = GATE.z - 42 - i * 22 + (rng() - 0.5) * 4;
      const x = sx * (17 + rng() * 3);
      const sc = 0.8 + rng() * 0.4;
      const m = new THREE.Matrix4().makeRotationY(rng() * Math.PI * 2);
      m.scale(new THREE.Vector3(sc, sc, sc));
      m.setPosition(x, 0, z);
      treeMats.push(m);
      leafCols.push(new THREE.Color().setHSL(0.27, 0.4, 0.22 + rng() * 0.08));
    }
  }
  const trunks = instanced(trunkGeo, trunkMat, treeMats);
  trunks.castShadow = true;
  g.add(trunks);
  const leaves = instanced(leafGeo, leafMat, treeMats);
  leaves.castShadow = true;
  leafCols.forEach((c, i) => leaves.setColorAt(i, c));
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  g.add(leaves);

  /* date palms */
  const pTrunkParts: THREE.BufferGeometry[] = [];
  const pTrunk = new THREE.CylinderGeometry(0.3, 0.42, 8.4, 8);
  pTrunk.translate(0, 4.2, 0);
  pTrunkParts.push(pTrunk);
  const pTrunkGeo = mergeGeometries(pTrunkParts, false)!;
  pTrunkParts.forEach((p) => p.dispose());

  const frondParts: THREE.BufferGeometry[] = [];
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 11 : 7;
    const tilt = ring === 0 ? 1.15 : 1.62;
    const len = ring === 0 ? 4.9 : 4.2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.4;
      const f = new THREE.ConeGeometry(0.62, len, 5, 1, false);
      f.translate(0, len / 2, 0);
      f.rotateZ(-tilt);
      f.rotateY(a);
      f.translate(0, 8.35 - ring * 0.25, 0);
      frondParts.push(f);
    }
  }
  const frondGeo = mergeGeometries(frondParts, false)!;
  frondParts.forEach((p) => p.dispose());
  const frondMat = new THREE.MeshStandardMaterial({ color: "#4c7231", roughness: 0.9, flatShading: true });
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: "#7c6848", roughness: 0.95 });

  const palmMats: THREE.Matrix4[] = [];
  const palmCols: THREE.Color[] = [];
  const addPalm = (x: number, z: number, sc: number) => {
    const m = new THREE.Matrix4().makeRotationY(rng() * Math.PI * 2);
    m.scale(new THREE.Vector3(sc, sc * (0.9 + rng() * 0.25), sc));
    m.setPosition(x, 0, z);
    palmMats.push(m);
    palmCols.push(new THREE.Color().setHSL(0.24 + rng() * 0.04, 0.42, 0.2 + rng() * 0.08));
  };
  // palms around the plaza edge
  for (let i = 0; i < 74; i++) {
    const tau = (i + 0.5) / 74;
    const d = DIM.plazaOuterD + 1.2 - (i % 2) * 2.4;
    const p = ringPoint(d, tau);
    if (Math.abs(p.x) < 16 && p.z < 0) continue;
    addPalm(p.x + (rng() - 0.5) * 1.2, p.z + (rng() - 0.5) * 1.2, 0.9 + rng() * 0.35);
  }
  // palm avenue to the gate
  for (let i = 0; i < 12; i++) {
    for (const sx of [-1, 1]) {
      addPalm(sx * 23.5, GATE.z - 26 - i * 34 + (rng() - 0.5) * 4, 1.0 + rng() * 0.35);
    }
  }
  const palmTrunks = instanced(pTrunkGeo, palmTrunkMat, palmMats);
  palmTrunks.castShadow = true;
  g.add(palmTrunks);
  const palmFronds = instanced(frondGeo, frondMat, palmMats);
  palmFronds.castShadow = true;
  palmCols.forEach((c, i) => palmFronds.setColorAt(i, c));
  if (palmFronds.instanceColor) palmFronds.instanceColor.needsUpdate = true;
  g.add(palmFronds);

  return g;
}

/* ------------------------------------------------------------------ */
/*  Street furniture: lamps & cars                                     */
/* ------------------------------------------------------------------ */

function buildStreetLamps(rng: () => number): { group: THREE.Group; bulbMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const poleParts: THREE.BufferGeometry[] = [];
  const pole = new THREE.CylinderGeometry(0.14, 0.2, 10.5, 7);
  pole.translate(0, 5.25, 0);
  poleParts.push(pole);
  const arm = new THREE.BoxGeometry(0.18, 0.18, 2.7);
  arm.translate(0, 10.35, -1.35);
  poleParts.push(arm);
  const armBrace = new THREE.BoxGeometry(0.14, 0.14, 2.1);
  armBrace.rotateX(0.55);
  armBrace.translate(0, 9.9, -0.85);
  poleParts.push(armBrace);
  const poleGeo = mergeGeometries(poleParts, false)!;
  poleParts.forEach((p) => p.dispose());

  const bulbGeo = new THREE.SphereGeometry(0.36, 10, 8);
  bulbGeo.scale(1.5, 0.62, 1);
  bulbGeo.translate(0, 10.2, -2.55);

  const poleMat = new THREE.MeshStandardMaterial({ color: "#5b6068", roughness: 0.5, metalness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: "#fff6e0",
    emissive: new THREE.Color("#ffd898"),
    emissiveIntensity: 0.0,
    roughness: 0.4,
  });

  const mats: THREE.Matrix4[] = [];
  const perim = capsulePerimeter(BASE.W + RING_ROAD.midD, BASE.L + RING_ROAD.midD);
  const count = Math.floor(perim / 42);
  for (let i = 0; i < count; i++) {
    const tau = i / count;
    const pIn = ringPoint(RING_ROAD.outerD + 2.5, tau);
    if (Math.abs(pIn.x) < 20 && pIn.z < 0) continue;
    mats.push(ringMatrix(RING_ROAD.outerD + 2.5, tau, 0));
  }
  // inner plaza lamps (shorter, doubles)
  for (let i = 0; i < count; i++) {
    const tau = (i + 0.5) / count;
    const p = ringPoint(DIM.plazaOuterD - 3.1, tau);
    if (Math.abs(p.x) < 16 && p.z < 0) continue;
    const m = ringMatrix(DIM.plazaOuterD - 3.1, tau, 0);
    m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    m.multiply(new THREE.Matrix4().makeScale(0.78, 0.78, 0.78));
    mats.push(m);
  }
  // approach road lamps
  for (let i = 0; i < 16; i++) {
    for (const sx of [-1, 1]) {
      const z = GATE.z - 30 - i * 40;
      const m = new THREE.Matrix4().makeRotationY(sx > 0 ? -Math.PI / 2 : Math.PI / 2);
      m.setPosition(sx * 16.5, 0, z);
      mats.push(m);
    }
  }
  void rng;
  g.add(instanced(poleGeo, poleMat, mats));
  g.add(instanced(bulbGeo, bulbMat, mats));
  return { group: g, bulbMat };
}

function buildCars(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const bodyParts: THREE.BufferGeometry[] = [];
  const body = new THREE.BoxGeometry(4.35, 0.74, 1.86);
  body.translate(0, 0.72, 0);
  bodyParts.push(body);
  const hood = new THREE.BoxGeometry(1.25, 0.28, 1.8);
  hood.translate(1.5, 1.12, 0);
  bodyParts.push(hood);
  const trunk = new THREE.BoxGeometry(0.9, 0.3, 1.8);
  trunk.translate(-1.7, 1.12, 0);
  bodyParts.push(trunk);
  const bodyGeo = mergeGeometries(bodyParts, false)!;
  bodyParts.forEach((p) => p.dispose());

  const cabinGeo = new THREE.BoxGeometry(2.35, 0.62, 1.7);
  cabinGeo.translate(-0.25, 1.4, 0);
  const wheelParts: THREE.BufferGeometry[] = [];
  for (const wx of [-1.42, 1.42]) {
    for (const wz of [-0.92, 0.92]) {
      const w = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10);
      w.rotateX(Math.PI / 2);
      w.translate(wx, 0.36, wz);
      wheelParts.push(w);
    }
  }
  const wheelGeo = mergeGeometries(wheelParts, false)!;
  wheelParts.forEach((p) => p.dispose());

  const bodyMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.36, metalness: 0.35 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: "#1b242e", roughness: 0.12, metalness: 0.5 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: "#15161a", roughness: 0.9 });

  const palette = ["#e9ecef", "#c6c9cd", "#22262b", "#8d1f1f", "#1f3f7c", "#b7b3ab", "#50565f", "#d9d4c8", "#2e6b52"];
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  const addCar = (x: number, z: number, yaw: number) => {
    const m = new THREE.Matrix4().makeRotationY(yaw);
    m.setPosition(x, 0, z);
    mats.push(m);
    cols.push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
  };
  const place = (tau: number, d: number, dir: 1 | -1) => {
    const p = ringPoint(d, tau);
    const base = ringMatrix(d, tau, 0);
    base.multiply(new THREE.Matrix4().makeRotationY(dir > 0 ? 0 : Math.PI));
    mats.push(base);
    cols.push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
    void p;
  };
  // ring road traffic
  for (let i = 0; i < 30; i++) {
    const tau = rng();
    const lane = rng() > 0.5 ? RING_ROAD.midD - 4.4 : RING_ROAD.midD + 4.4;
    place(tau, lane, rng() > 0.5 ? 1 : -1);
  }
  // approach road traffic
  for (let i = 0; i < 22; i++) {
    const z = GATE.z - 52 - rng() * 560;
    const x = rng() > 0.5 ? -4.6 : 4.6 + (rng() > 0.5 ? 0 : 5.2);
    addCar(x, z, rng() > 0.5 ? 0 : Math.PI);
  }
  // parking in front of the gate (two rows on each side)
  for (let side = -1; side <= 1; side += 2) {
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 9; k++) {
        if (rng() > 0.72) continue;
        addCar(side * (30 + k * 6.4) + (rng() - 0.5) * 0.4, GATE.z - 22 - row * 6.2, Math.PI / 2 + (rng() - 0.5) * 0.06);
      }
    }
  }
  // parking around the ring road inner edge
  for (let i = 0; i < 26; i++) {
    const tau = rng();
    const p = ringPoint(DIM.plazaOuterD - 7, tau);
    if (Math.abs(p.x) < 24 && p.z < 0) continue;
    const base = ringMatrix(DIM.plazaOuterD - 7, tau, 0);
    base.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    mats.push(base);
    cols.push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
  }

  const bodies = instanced(bodyGeo, bodyMat, mats);
  cols.forEach((c, i) => bodies.setColorAt(i, c));
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  bodies.castShadow = true;
  g.add(bodies);
  g.add(instanced(cabinGeo, cabinMat, mats));
  g.add(instanced(wheelGeo, wheelMat, mats));
  return g;
}

/* ------------------------------------------------------------------ */
/*  Sports city (west complex)                                         */
/* ------------------------------------------------------------------ */

function buildSportsCity(): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: "#ddd5c4",
    map: TX.concreteTile("#ddd5c4", 51),
    roughness: 0.9,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: "#cfd4d9", roughness: 0.4, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#1b2b3d", roughness: 0.18, metalness: 0.55 });

  const arena = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(50, 52, 23, 48), wallMat);
  drum.position.y = 11.5;
  drum.castShadow = true;
  drum.receiveShadow = true;
  arena.add(drum);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(50.4, 50.4, 6.2, 48, 1, true), glassMat);
  band.position.y = 16.2;
  arena.add(band);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 18, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
  dome.position.y = 23;
  dome.scale.y = 0.3;
  arena.add(dome);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(59, 61, 4.5, 48), wallMat);
  plinth.position.y = 2.25;
  arena.add(plinth);
  arena.position.set(-372, 0, 46);
  g.add(arena);

  const hall2 = new THREE.Group();
  const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(29, 30, 15, 36), wallMat);
  drum2.position.y = 7.5;
  hall2.add(drum2);
  const dome2 = new THREE.Mesh(new THREE.SphereGeometry(29, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
  dome2.position.y = 15;
  dome2.scale.y = 0.36;
  hall2.add(dome2);
  const band2 = new THREE.Mesh(new THREE.CylinderGeometry(29.2, 29.2, 4.2, 36, 1, true), glassMat);
  band2.position.y = 10.6;
  hall2.add(band2);
  hall2.position.set(-332, 0, -66);
  g.add(hall2);

  const boxHallMat = new THREE.MeshStandardMaterial({ color: "#d5cbb8", roughness: 0.9, map: TX.concreteTile("#d5cbb8", 52, false) });
  const halls: [number, number, number, number, number][] = [
    [-282, -132, 74, 13, 44],
    [-238, -62, 52, 17, 34],
    [-405, -118, 62, 11, 40],
    [-462, 148, 58, 9, 38],
  ];
  for (const [x, z, w, h, d] of halls) {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxHallMat);
    hall.position.set(x, h / 2, z);
    hall.castShadow = true;
    g.add(hall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.7, d + 2), roofMat);
    cap.position.set(x, h + 0.35, z);
    g.add(cap);
  }

  // swimming complex: outdoor 50 m pool with bleachers
  const poolDeck = new THREE.Mesh(new THREE.BoxGeometry(78, 0.4, 52), boxHallMat);
  poolDeck.position.set(-205, 0.2, 128);
  g.add(poolDeck);
  const poolMat = new THREE.MeshStandardMaterial({ color: "#2a8fbd", roughness: 0.12, metalness: 0.35 });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(50, 25), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(-205, 0.43, 128);
  g.add(pool);

  // training pitches to the east
  const pitchMat = new THREE.MeshStandardMaterial({ map: TX.grassTile(), color: "#c6d6bd", roughness: 0.95 });
  const surround = new THREE.Mesh(new THREE.BoxGeometry(96, 0.3, 138), new THREE.MeshStandardMaterial({ color: "#7d6a55", roughness: 1 }));
  surround.position.set(252, 0.08, 62);
  g.add(surround);
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(64, 100), pitchMat);
  p1.rotation.x = -Math.PI / 2;
  p1.position.set(252, 0.26, 62);
  p1.receiveShadow = true;
  g.add(p1);
  const surround2 = new THREE.Mesh(new THREE.BoxGeometry(80, 0.3, 118), new THREE.MeshStandardMaterial({ color: "#7d6a55", roughness: 1 }));
  surround2.position.set(160, 0.08, -96);
  g.add(surround2);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(58, 96), pitchMat);
  p2.rotation.x = -Math.PI / 2;
  p2.position.set(160, 0.26, -96);
  g.add(p2);
  return g;
}

/* ------------------------------------------------------------------ */
/*  Ground, plaza and roads                                            */
/* ------------------------------------------------------------------ */

function buildPaving(): THREE.Group {
  const g = new THREE.Group();

  // broad desert ground
  const groundTex = TX.groundTile();
  groundTex.repeat.set(210, 210);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(2600, 72),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1.0, color: "#b9ad98" })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.09;
  ground.receiveShadow = true;
  g.add(ground);

  // plaza around the stadium
  const paveTex = TX.pavementTile();
  const paveMat = new THREE.MeshStandardMaterial({ map: paveTex, roughness: 0.92 });
  const plaza = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: DIM.facadeD + 1.2, y: 0.03 },
        { d: DIM.plazaOuterD - 0.6, y: 0.03 },
      ],
      materialCount: 1,
      segLen: 2.0,
      maxSegs: 700,
      uv: () => ({ uScale: 11, vMode: "tile", vScale: 11 }),
      mat: () => 0,
    }),
    paveMat
  );
  plaza.receiveShadow = true;
  g.add(plaza);

  // ring road
  const roadTex = TX.roadTile();
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.86 });
  const ringRoad = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: RING_ROAD.innerD, y: 0.05 },
        { d: RING_ROAD.outerD, y: 0.06 },
      ],
      materialCount: 1,
      segLen: 2.2,
      maxSegs: 700,
      uv: () => ({ uScale: 24, vMode: "tile", vScale: DIM.roadWidth }),
      mat: () => 0,
    }),
    roadMat
  );
  ringRoad.receiveShadow = true;
  g.add(ringRoad);

  // outer sidewalk ring
  const walk = new THREE.Mesh(
    sweepProfile({
      baseW: BASE.W,
      baseL: BASE.L,
      nodes: [
        { d: RING_ROAD.outerD, y: 0.34 },
        { d: RING_ROAD.outerD + 3.4, y: 0.34 },
        { d: RING_ROAD.outerD + 3.4, y: 0.02 },
      ],
      materialCount: 2,
      segLen: 2.6,
      maxSegs: 560,
      uv: () => ({ uScale: 9, vMode: "tile", vScale: 9 }),
      mat: (i) => (i === 1 ? 1 : 0),
    }),
    [paveMat, new THREE.MeshStandardMaterial({ color: "#b9ae9c", roughness: 0.95 })]
  );
  walk.receiveShadow = true;
  g.add(walk);

  // northern approach boulevard + central median
  const road = new THREE.Mesh(new THREE.PlaneGeometry(34, 700), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.rotation.z = Math.PI / 2;
  road.position.set(0, 0.04, GATE.z - 9 - 340);
  road.receiveShadow = true;
  g.add(road);

  const median = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.34, 700),
    new THREE.MeshStandardMaterial({ color: "#8f9877", roughness: 0.95 })
  );
  median.position.set(0, 0.1, GATE.z - 9 - 340);
  g.add(median);

  // east-west cross road south of the stadium
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(30, 900), roadMat);
  cross.rotation.x = -Math.PI / 2;
  cross.position.set(0, 0.03, RING_ROAD.midD + OUTER.L + 44);
  g.add(cross);

  return g;
}

/* ------------------------------------------------------------------ */
/*  Builder                                                            */
/* ------------------------------------------------------------------ */

export function buildCity(): CityHandles {
  const group = new THREE.Group();
  group.name = "city";
  const rng = mulberry32(2026);

  const sideMat = new THREE.MeshStandardMaterial({
    map: TX.cityFacadeTexture(),
    roughness: 0.93,
    emissiveMap: TX.cityWindowsTexture(),
    emissive: new THREE.Color("#ffffff"),
    emissiveIntensity: 0,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: "#b3a68f",
    map: TX.concreteTile("#b3a68f", 61, false),
    roughness: 0.96,
  });

  group.add(buildPaving());
  group.add(buildCityBlocks(sideMat, roofMat, rng));
  group.add(buildVegetation(rng));
  const lamps = buildStreetLamps(rng);
  group.add(lamps.group);
  group.add(buildCars(rng));
  group.add(buildSportsCity());

  const update = (_time: number, night: number) => {
    sideMat.emissiveIntensity = night * 1.35;
    lamps.bulbMat.emissiveIntensity = night * 3.2;
  };

  return { group, update };
}

export { capsuleArc, ringPoint };
