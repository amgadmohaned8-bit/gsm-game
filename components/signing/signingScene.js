import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/* ------------------------------------------------------------------ config */
/* The signing presentation scene, mounted on demand.
   host: the element the canvas is appended to. cfg: this signing's own data - player name,
   number, club colours and crest, sponsor marks, kicker line. opts: quality switches. */
export function mountSigningScene(host, cfg, opts = {}) {
const CFG = cfg;
const TIME = 0;
const STILL = true;
const PATTERN = (CFG.club && CFG.club.pattern) || "plain";

/* ---------------------------------------------------------------- renderer */
const canvas = document.createElement("canvas");
canvas.style.cssText = "display:block;width:100%;height:100%";
host.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(opts.dpr || Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
renderer.shadowMap.enabled = opts.shadows !== false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#000000");
scene.fog = new THREE.FogExp2("#0a121c", 0.016);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.35;

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const boxW = () => Math.max(1, host.clientWidth || 1);
const boxH = () => Math.max(1, host.clientHeight || 1);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const deg = THREE.MathUtils.degToRad;
/* A request that is never answered - a phone that loses the network mid-boot - must not hold the
   scene open for ever: it fails after a deadline, and the presentation falls back to its card. */
const loadGLB = (url) => new Promise((res, rej) => {
  let settled = false;
  const done = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); fn(value); };
  const timer = setTimeout(() => done(rej, new Error(`timed out loading ${url}`)), 20000);
  loader.load(url, (g) => done(res, g), undefined, (e) => done(rej, e));
});

/* ------------------------------------------------------------------- hall  */
const hall = new THREE.Group();
scene.add(hall);

const WALL_Z = -3.0;
const ROOM_W = 9.4, ROOM_H = 6.4, ROOM_D = 9.0;

function makeFloor() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(512, 500, 30, 512, 512, 620);
  grd.addColorStop(0, "#2b3644");
  grd.addColorStop(0.4, "#1a222c");
  grd.addColorStop(1, "#0b1118");
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = "rgba(255,255,255,0.03)";
  g.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(1024, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.34, metalness: 0.45, envMapIntensity: 1.0 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  hall.add(mesh);
}
const ROOM = false;
if (ROOM) makeFloor();

function makeHallShell() {
  const wallMat = new THREE.MeshBasicMaterial({ color: "#05080c", toneMapped: false });
  // back wall behind the sponsor wall
  const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W + 4, ROOM_H), wallMat);
  back.position.set(0, ROOM_H / 2, WALL_Z - 0.5);
  hall.add(back);
  // side walls
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_D, ROOM_H), wallMat);
    w.position.set(s * ROOM_W / 2, ROOM_H / 2, WALL_Z + ROOM_D / 2);
    w.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    hall.add(w);
    // vertical accent strips
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.30, 0.38, 0.50) });
    for (let i = 0; i < 4; i++) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 3.6), stripMat);
      strip.position.set(s * (ROOM_W / 2 - 0.03), 2.6, WALL_Z + 1.2 + i * 2.1);
      strip.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      hall.add(strip);
    }
  }
  // ceiling
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_D), new THREE.MeshBasicMaterial({ color: "#04070b", toneMapped: false }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, ROOM_H, WALL_Z + ROOM_D / 2);
  hall.add(ceil);

  // lighting rig: trusses with lamp heads
  const trussMat = new THREE.MeshStandardMaterial({ color: "#141a22", roughness: 0.45, metalness: 0.85 });
  for (const z of [WALL_Z + 1.4, -1.4, 1.8]) {
    const truss = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, ROOM_W - 1, 8), trussMat);
    truss.rotation.z = Math.PI / 2;
    truss.position.set(0, ROOM_H - 0.5, z);
    hall.add(truss);
    for (let i = -2; i <= 2; i++) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.22, 12), trussMat);
      body.position.set(i * 1.75, ROOM_H - 0.66, z);
      hall.add(body);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.0, 0.85) }));
      lens.rotation.x = Math.PI / 2;
      lens.position.set(i * 1.75, ROOM_H - 0.78, z);
      hall.add(lens);
    }
  }
}
if (ROOM) makeHallShell();

/* ---------------------------------------------------------- press cameras */
function makePressCamera() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: "#0a0d12", roughness: 0.85, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#04060a", roughness: 0.04, metalness: 0.95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.19, 0.3), bodyMat);
  body.castShadow = true;
  g.add(body);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.26, 18), bodyMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.26;
  g.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.062, 18), glassMat);
  glass.position.z = 0.395;
  g.add(glass);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.08, 18, 1, true), bodyMat);
  hood.rotation.x = Math.PI / 2;
  hood.position.z = 0.37;
  g.add(hood);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.13), bodyMat);
  grip.position.set(0.16, -0.02, -0.02);
  g.add(grip);
  const flash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: "#20242b", roughness: 0.4, metalness: 0.5 }));
  flash.position.set(0, 0.14, 0.06);
  g.add(flash);
  return g;
}

function makePressRow() {
  const row = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: "#0b0e13", roughness: 0.55, metalness: 0.6 });
  const spots = [
    [-1.42, 0.92, 2.6, 0.1], [1.46, 0.9, 2.55, -0.09],
  ];
  for (const [x, y, z, tilt] of spots) {
    const cam = makePressCamera();
    cam.position.set(x, y, z);
    cam.scale.setScalar(1.0);
    cam.lookAt(0, 1.35, -0.4);
    cam.rotateZ(tilt);
    row.add(cam);
    for (const a of [0.4, 2.5, 4.6]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, y, 6), legMat);
      leg.position.set(x + Math.cos(a) * 0.09, y / 2, z + Math.sin(a) * 0.09);
      leg.rotation.set(Math.sin(a) * 0.1, 0, -Math.cos(a) * 0.1);
      row.add(leg);
    }
  }
  // a couple of mic stands on the press line
  for (const [x, z] of [[-1.15, 2.25], [1.18, 2.2]]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.1, 6), legMat);
    stand.position.set(x, 0.55, z);
    row.add(stand);
    const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.1, 10), new THREE.MeshStandardMaterial({ color: "#1b1f26", roughness: 0.6 }));
    mic.position.set(x, 1.12, z);
    row.add(mic);
  }
  return row;
}
hall.add(makePressRow());

/* -------------------------------------------------------------- lighting  */
// cinema key: one warm source, high and camera left, so half the face and the
// shirt are lit and the other side falls off into shadow
const key = new THREE.SpotLight("#fff2e2", 330, 22, deg(30), 0.68, 1.25);
key.position.set(-2.75, 4.35, 1.95);
key.target.position.set(-0.05, 1.12, 0.1);
key.castShadow = true;
key.shadow.mapSize.set(opts.shadowSize || 1024, opts.shadowSize || 1024);
key.shadow.bias = -0.0008;
key.shadow.camera.near = 1;
key.shadow.camera.far = 18;
scene.add(key, key.target);

// cool bounce only, well under the key: depth in the shadows, no flood
const fill = new THREE.SpotLight("#93b6ff", 26, 20, deg(48), 0.9, 1.6);
fill.position.set(2.9, 1.9, 2.2);
fill.target.position.set(0.1, 1.1, 0.1);
scene.add(fill, fill.target);

// rims separate him from the wall: an edge on the shoulders, hair and sleeves
const rimL = new THREE.SpotLight("#cfe4ff", 300, 16, deg(24), 0.6, 1.3);
rimL.position.set(-1.9, 3.1, -2.5);
rimL.target.position.set(-0.25, 1.45, 0);
scene.add(rimL, rimL.target);

const rimR = new THREE.SpotLight("#dbe9ff", 240, 16, deg(24), 0.6, 1.3);
rimR.position.set(2.0, 3.0, -2.4);
rimR.target.position.set(0.28, 1.42, 0);
scene.add(rimR, rimR.target);

const wallWash = new THREE.SpotLight("#e6eeff", 0, 22, deg(50), 0.95, 1.7);
wallWash.position.set(0, 5.4, 1.4);
wallWash.target.position.set(0, 1.6, WALL_Z);
scene.add(wallWash, wallWash.target);

const wallL = new THREE.SpotLight(CFG.club.colors[0], 0, 16, deg(30), 0.95, 1.7);
wallL.position.set(-2.8, 4.2, -2.0);
wallL.target.position.set(-1.8, 1.7, WALL_Z);
scene.add(wallL, wallL.target);

const wallR = new THREE.SpotLight(CFG.club.colors[1], 0, 16, deg(30), 0.95, 1.7);
wallR.position.set(2.8, 4.2, -2.0);
wallR.target.position.set(1.8, 1.7, WALL_Z);
scene.add(wallR, wallR.target);

scene.add(new THREE.HemisphereLight("#6f8cb8", "#0b1018", 0.16));
scene.add(new THREE.AmbientLight("#5f7ba8", 0.03));

/* the wall has to fill the frame behind him at every aspect: extend its dark
   stone past the frame top and bottom instead of showing black or a floor */
const wallStone = (() => {
  const W = 256, H = 1024;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, "#1a2028");
  grd.addColorStop(0.5, "#20262e");
  grd.addColorStop(1, "#262d36");
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  // a warm wash where the lower section meets the wall, so the join reads as one surface
  const warm = g.createLinearGradient(0, 0, 0, H * 0.55);
  warm.addColorStop(0, "rgba(196,160,96,0.10)");
  warm.addColorStop(1, "rgba(196,160,96,0)");
  g.fillStyle = warm;
  g.fillRect(0, 0, W, H * 0.55);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * W;
    g.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`;
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 18, H * 0.35, x - 18, H * 0.7, x + 6, H);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, toneMapped: true });
})();
function wallExtend(y0, y1) {
  const g = new THREE.PlaneGeometry(24.0, y1 - y0);
  const m = new THREE.Mesh(g, wallStone);
  m.position.set(0, (y0 + y1) / 2, WALL_Z - 0.06);
  hall.add(m);
}

// side fillers, so no edge shows at the widest crop
for (const sx of [-1, 1]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 7.0), wallStone);
  m.position.set(sx * 7.5, 1.3, WALL_Z - 0.02);
  hall.add(m);
}

/* his shadow cast on the wall behind him */
(function wallShadow() {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.04, S * 0.5, S * 0.5, S * 0.5);
  grd.addColorStop(0, "rgba(0,0,0,0.62)");
  grd.addColorStop(0.45, "rgba(0,0,0,0.34)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 2.5),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85, toneMapped: true })
  );
  m.position.set(0.34, 1.35, WALL_Z + 0.012);
  m.renderOrder = 2;
  hall.add(m);
})();

/* press gear in the foreground: real camera shapes, close and dark */
const fg = new THREE.Group();
(function buildForeground() {
  const dark = new THREE.MeshBasicMaterial({ color: "#070a0e", toneMapped: false });
  const darker = new THREE.MeshBasicMaterial({ color: "#04060a", toneMapped: false });
  const rim = new THREE.MeshBasicMaterial({ color: "#3b4a5c", toneMapped: false });
  const glass = new THREE.MeshBasicMaterial({ color: "#12202e", toneMapped: false });

  function makeCam() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.20, 0.17), dark);
    g.add(body);
    // top handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.07), darker);
    handle.position.set(0, 0.118, -0.01);
    g.add(handle);
    // lens barrel, pointing at the player
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.13, 20), darker);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.005, -0.145);
    g.add(barrel);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.070, 0.055, 20), dark);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, -0.005, -0.205);
    g.add(hood);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.006, 20), glass);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.005, -0.225);
    g.add(lens);
    // flash block and a top light strip
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.05), rim);
    flash.position.set(-0.09, 0.115, -0.02);
    g.add(flash);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.008, 0.02), rim);
    strip.position.set(0, 0.102, 0.078);
    g.add(strip);
    // tally light
    const tally = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshStandardMaterial({ color: "#ff2a1a", emissive: "#ff2a1a", emissiveIntensity: 3 }));
    tally.position.set(0.10, 0.085, -0.09);
    g.add(tally);
    return g;
  }

  // monopod + body, seen from behind and slightly from the side, so the lens
  // barrel breaks the body's outline instead of hiding behind it
  function makeRig() {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 1.5, 10), dark);
    pole.position.set(0, -0.80, 0.02);
    g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.05, 0.08), darker);
    head.position.set(0, -0.06, 0.01);
    g.add(head);
    const cam = makeCam();
    cam.position.set(0, 0.06, 0);
    cam.rotation.y = 0.55;
    g.add(cam);
    return g;
  }
  const spots = [
    [-0.78, -0.70, 1.85, 0.34, 1.0],
    [0.80, -0.66, 1.78, -0.32, 1.0],
  ];
  for (const [fx, fy, dz, rot, sc] of spots) {
    const c = makeRig();
    c.userData = { fx, fy, dz, rot, sc };
    fg.add(c);
  }
})();
fg.visible = false;
camera.add(fg);
scene.add(camera);

/* floor light pool */
(function pool() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(256, 256, 10, 256, 256, 250);
  grd.addColorStop(0, "rgba(200,222,255,0.5)");
  grd.addColorStop(0.4, "rgba(120,160,220,0.14)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.01, 0.1);
  hall.add(m);
})();

/* ---------------------------------------------------------- sponsor wall  */
const wallGroup = new THREE.Group();
hall.add(wallGroup);
const plaques = [];

let wallFaceMat = null;
async function buildWall() {
  const gltf = await loadGLB((opts.base || "/signing/") + "wall.glb");
  const root = gltf.scene;
  const pb = new THREE.Box3();
  let found = 0;
  root.traverse((o) => { if (o.isMesh && /^plaque-/.test(o.name)) { pb.expandByObject(o); found++; } });
  const full = new THREE.Box3().setFromObject(root);
  const box = found ? pb : full;
  const size = box.getSize(new THREE.Vector3());
  const s = 1;
  root.scale.setScalar(s);
  root.position.set(-((box.min.x + box.max.x) / 2) * s, -full.min.y * s, 0);
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (["room-shell", "soffit", "floor", "screen", "room", "ceiling-glow", "downlight"].includes(o.name) || /^(floor|room|soffit|downlight)/i.test(o.name)) { o.visible = false; return; }
    {
      // the wall ships a floor plane and a ceiling glow panel; both read as bright
      // slabs in a shot that should be wall + man + darkness
      const wb = new THREE.Box3().setFromObject(o);
      const ws = wb.getSize(new THREE.Vector3());
      if (ws.y < 0.03 || wb.min.y > 2.8) { o.visible = false; return; }
    }
    if (/^plaque-/.test(o.name)) {
      // replace the plate's own texture with our own plane, so the logo orientation is ours
      const b = new THREE.Box3().setFromObject(o);
      const sz = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      o.visible = false;
      plaques.push({ w: sz.x, h: sz.y, x: c.x, y: c.y, z: c.z + sz.z / 2 + 0.004 });
      return;
    }
    o.receiveShadow = false;
    if (o.material) {
      // the wall ships with its downlight pools baked into the textures, so it is
      // drawn unlit: any scene light on it washes the pools out (approved render
      // is near black with warm gold trim and tight pools)
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const made = mats.map((mm) => {
        const em = mm.emissive && mm.emissive.getHex() !== 0;
        const c = new THREE.MeshBasicMaterial({
          map: (em && mm.emissiveMap) ? mm.emissiveMap : (mm.map || null),
          color: em ? new THREE.Color(0xffffff).multiplyScalar(/^gold/i.test(o.name) ? 0.5 : 1) : (mm.color ? mm.color.clone().multiplyScalar(/^gold/i.test(o.name) ? 0.45 : 0.86) : new THREE.Color(0xdadada)),
          transparent: !!mm.transparent,
          alphaTest: mm.alphaTest || 0,
          side: mm.side,
          toneMapped: true,
        });
        return c;
      });
      o.material = Array.isArray(o.material) ? made : made[0];
      if (/^marble/i.test(o.name) && !wallFaceMat) wallFaceMat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!wallFaceMat) wallFaceMat = Array.isArray(o.material) ? o.material[0] : o.material;
    }
  });
  wallGroup.add(root);
  wallGroup.position.set(0, 0, WALL_Z);
  {
    const dup = [];
    root.traverse((o) => { if (o.isMesh && o.visible && /^marble/i.test(o.name)) dup.push(o); });
    const sy = root.scale.y || 1;
    for (const src of dup) {
      for (const dir of [-1, 1]) {
        const c = src.clone();
        c.position.y = src.position.y + dir * (2.82 / sy);
        src.parent.add(c);
      }
    }
  }
  wallExtend(-7.0, 0.10);
  wallExtend(2.80, 7.0);
  return { width: size.x * s, height: size.y * s };
}

/* ------------------------------------------------------------- big screen */
const bigScreen = (() => {
  const c = document.createElement("canvas");
  c.width = 2048; c.height = 640;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 0.675), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  mesh.position.set(0, 2.215, WALL_Z + 0.038);
  mesh.userData = { canvas: c, texture: t, frame: null };
  hall.add(mesh);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.19, 0.9, 0.06), new THREE.MeshStandardMaterial({ color: "#0b0f15", roughness: 0.35, metalness: 0.8 }));
  frame.position.set(0, 2.215, WALL_Z + 0.02);
  frame.visible = false;
  hall.add(frame);
  mesh.userData.frame = frame;
  return mesh;
})();

function setScreenLayout(tall) {
  const c = bigScreen.userData.canvas;
  c.width = 2048; c.height = 640;
  bigScreen.userData.texture.dispose();
  const t2 = new THREE.CanvasTexture(c);
  t2.colorSpace = THREE.SRGBColorSpace;
  bigScreen.material.map = t2;
  bigScreen.material.needsUpdate = true;
  bigScreen.userData.texture = t2;
  bigScreen.userData.tall = false;
}

function paintBigScreen(crestImg) {
  const c = bigScreen.userData.canvas;
  const g = c.getContext("2d");
  const W = c.width, H = c.height;
  const base = g.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#0a1120");
  base.addColorStop(0.5, "#0d1626");
  base.addColorStop(1, "#070c15");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const [p, s2] = CFG.club.colors;
  g.globalAlpha = 0.9;
  g.fillStyle = p;
  g.fillRect(0, 0, 22, H);
  g.fillRect(W - 22, 0, 22, H);
  g.fillStyle = s2;
  g.fillRect(22, 0, 7, H);
  g.fillRect(W - 29, 0, 7, H);
  g.globalAlpha = 1;
  if (bigScreen.userData.tall) {
    const cx = W / 2;
    if (crestImg) {
      const h = 120, w = (crestImg.width / crestImg.height) * h;
      // the crest file carries a solid black field; lighten drops it into the panel
      g.save(); g.globalCompositeOperation = "lighten";
      g.drawImage(crestImg, cx - w / 2, 44, w, h); g.restore();
    }
    g.textAlign = "center";
    g.fillStyle = "#bcd2f2";
    g.font = "700 42px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(CFG.copy.kicker, cx, 214);
    g.fillStyle = "#ffffff";
    let fs2 = 96;
    const nm = CFG.player.name.toUpperCase();
    g.font = `800 ${fs2}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    while (g.measureText(nm).width > W - 90 && fs2 > 34) { fs2 -= 3; g.font = `800 ${fs2}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; }
    g.fillText(nm, cx, 316, W - 80);
    g.fillStyle = s2 === "#ffffff" ? "#b9d2f5" : s2;
    g.font = "800 86px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(String(CFG.player.number ?? "").padStart(2, "0"), cx, 448);
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.font = "700 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillText(CFG.club.name.toUpperCase(), cx, 512);
    bigScreen.userData.texture.needsUpdate = true;
    return;
  }
  // all copy lives in the top of the panel: the player's head covers its lower half
  if (crestImg) {
    const h = 176, w = (crestImg.width / crestImg.height) * h;
    g.save(); g.globalCompositeOperation = "lighten";
    g.drawImage(crestImg, 118, 34, w, h); g.restore();
  }
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillStyle = "#dce8ff";
  g.font = "600 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  g.fillText(CFG.copy.kicker, 1024, 44);
  g.fillStyle = "#ffffff";
  let fs = 104;
  g.font = `800 ${fs}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  const name = CFG.player.name.toUpperCase();
  while (g.measureText(name).width > 880 && fs > 44) { fs -= 4; g.font = `800 ${fs}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; }
  g.fillText(name, 1024, 132);
  g.fillStyle = s2 === "#ffffff" ? "#b9d2f5" : s2;
  g.font = "700 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  g.fillText(CFG.club.name.toUpperCase(), 1024, 196);
  bigScreen.userData.texture.needsUpdate = true;
}

/* crest board on the wall, sharp: the club's own panel behind the player */
function makeCrestBoard(crestImg) {
  const W = 640, H = 512;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const [p0, p1] = CFG.club.colors;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0c1a26");
  bg.addColorStop(0.5, "#0a1420");
  bg.addColorStop(1, "#060d15");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = p0;
  g.fillRect(0, 0, W, 12);
  g.fillRect(0, H - 12, W, 12);
  // a soft club-colour glow behind the crest
  const glow = g.createRadialGradient(W / 2, H * 0.34, 10, W / 2, H * 0.34, 240);
  glow.addColorStop(0, "rgba(255,255,255,0.10)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  if (crestImg) {
    const h = 178, w = (crestImg.width / crestImg.height) * h;
    g.drawImage(crestImg, (W - w) / 2, 118, w, h);
  }
  g.textAlign = "center";
  g.fillStyle = "#eef4ff";
  g.font = "800 46px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  g.fillText(CFG.club.name.toUpperCase(), W / 2, 392);
  g.fillStyle = p1 === "#ffffff" ? "rgba(255,255,255,0.55)" : p1;
  g.font = "700 26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  g.fillText(CFG.copy.kicker, W / 2, 446);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.30), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  mesh.position.set(0, 2.04, WALL_Z + 0.06);
  hall.add(mesh);
}

/* plaques, drawn by us so the logo always reads the right way round */
function addLowerPlaqueRow() {
  if (!plaques.length) return;
  const ys = [...new Set(plaques.map((p) => +p.y.toFixed(2)))].sort((a, b) => a - b);
  const pitch = ys.length > 1 ? ys[1] - ys[0] : 0.45;
  const low = plaques.filter((p) => Math.abs(p.y - ys[0]) < 0.02);
  for (const p of low) plaques.push({ ...p, y: p.y - pitch });
}

function paintPlaques(sponsorImgs) {
  const list = sponsorImgs.filter(Boolean);
  if (!list.length) return;
  const mat = [];
  for (let i = 0; i < plaques.length; i++) {
    const pl = plaques[i];
    const c = document.createElement("canvas");
    c.width = 640; c.height = 320;
    const g = c.getContext("2d");
    g.fillStyle = "#0a0f16";
    g.fillRect(0, 0, 640, 320);
    const im = list[i % list.length];
    const fit = Math.min(560 / im.width, 230 / im.height);
    const w = im.width * fit, h = im.height * fit;
    g.drawImage(im, (640 - w) / 2, (320 - h) / 2, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(pl.w, pl.h),
      new THREE.MeshStandardMaterial({ map: t, emissive: new THREE.Color("#ffffff"), emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.5, metalness: 0.05 })
    );
    mesh.position.set(pl.x, pl.y, pl.z);
    wallGroup.add(mesh);
    mat.push(mesh);
  }
}

/* ---------------------------------------------------------------- agent   */
const agent = { root: new THREE.Group(), bones: {}, rest0: {} };
scene.add(agent.root);

async function buildAgent() {
  const gltf = await loadGLB((opts.base || "/signing/") + "agent.glb");
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const s = 1.82 / size.y;
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  root.position.y -= box2.min.y;
  root.position.x -= (box2.min.x + box2.max.x) / 2;
  root.position.z -= (box2.min.z + box2.max.z) / 2;
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (m) { m.envMapIntensity = 0.6; if (m.map) m.map.anisotropy = 8; } }
    }
    if (o.isBone) {
      const key = o.name.replace(/_/g, " ");
      agent.bones[key] = o;
      agent.rest0[key] = o.quaternion.clone();
    }
  });
  agent.root.add(root);
  agent.model = root;
  agent.root.updateMatrixWorld(true);
  // rest-pose hand axes, so the wrist orientation can be derived instead of guessed
  window.__handAxes = {};
  for (const side of ["L", "R"]) {
    const hb = agent.bones[`Bip01 ${side} Hand`];
    if (!hb) continue;
    const q = new THREE.Quaternion();
    hb.getWorldQuaternion(q);
    window.__handAxes[side] = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 1),
    ].map((v) => v.applyQuaternion(q).toArray().map((n) => +n.toFixed(2)));
  }
}

const worldPos = (b) => b.getWorldPosition(new THREE.Vector3());

function aimBone2(bone, child, point) {
  const bw = worldPos(bone);
  const cw = worldPos(child);
  const cur = cw.clone().sub(bw).normalize();
  const want = point.clone().sub(bw).normalize();
  const dq = new THREE.Quaternion().setFromUnitVectors(cur, want);
  const bq = bone.getWorldQuaternion(new THREE.Quaternion());
  const nq = dq.multiply(bq);
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(nq));
  bone.updateMatrixWorld(true);
}

function twoBoneIK(side, target, pole) {
  const up = agent.bones[`Bip01 ${side} UpperArm`];
  const lo = agent.bones[`Bip01 ${side} Forearm`];
  const hand = agent.bones[`Bip01 ${side} Hand`];
  if (!up || !lo || !hand) return;
  const L1 = worldPos(up).distanceTo(worldPos(lo));
  const L2 = worldPos(lo).distanceTo(worldPos(hand));
  const S = worldPos(up);
  const toT = target.clone().sub(S);
  const d = Math.min(toT.length(), (L1 + L2) * 0.995);
  const n = toT.clone().normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
  const perp = pole.clone().sub(n.clone().multiplyScalar(pole.dot(n))).normalize();
  const elbow = S.clone().addScaledVector(n, a).addScaledVector(perp, h);
  const aim = S.clone().addScaledVector(n, d);
  aimBone2(up, lo, elbow);
  aimBone2(lo, hand, aim);
  if (window.__ikDbg === undefined || side === 'R') window.__ikDbg = { side, L1: +L1.toFixed(3), L2: +L2.toFixed(3), d: +d.toFixed(3), h: +h.toFixed(3), S: S.toArray().map((v) => +v.toFixed(2)), T: target.toArray().map((v) => +v.toFixed(2)), E: elbow.toArray().map((v) => +v.toFixed(2)), pole: pole.toArray().map((v) => +v.toFixed(2)) };
}

function resetPose() {
  for (const [n, q0] of Object.entries(agent.rest0)) {
    const b = agent.bones[n];
    if (b) b.quaternion.copy(q0);
  }
}

/* --------------------------------------------------------------- the shirt */
const SHEET = 1024;
const NSEG = 72, NROW = 44;     // around the body, shoulder to hem
const SHIRT_LEN = 0.56;         // shoulder line to hem (held at the chest, hem at the hip)
const SLEEVE_LEN = 0.185;

const sstep = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const wProf = (v) => 0.238 - 0.018 * sstep(v / 0.45) + 0.004 * v;
const dProf = (v) => 0.058 + 0.044 * sstep(v / 0.8);

/* a point on the body tube: u round the body (0.5 = the side the cameras see), v down */
function tubePoint(u, v, out) {
  const th = (u - 0.5) * Math.PI * 2;
  const w = wProf(v), d = dProf(v);
  const cx = Math.sin(th), cz = Math.cos(th);
  const k = 0.72;                       // rounded rectangle rather than an ellipse
  let x = w * Math.sign(cx) * Math.pow(Math.abs(cx), k);
  let z = d * Math.sign(cz) * Math.pow(Math.abs(cz), k);
  // drape: soft folds that deepen toward the hem
  const rip = 1 + 0.022 * Math.sin(th * 6 + 0.7) * Math.pow(v, 0.85) + 0.010 * Math.sin(th * 11 - 1.1) * v;
  x *= rip; z *= rip;
  out.set(x, -v * SHIRT_LEN, z);
  return out;
}

function shirtCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = SHEET;
  const g = c.getContext("2d");
  const [primary, secondary] = CFG.club.colors;
  const pat = PATTERN;

  g.fillStyle = primary;
  g.fillRect(0, 0, SHEET, SHEET);
  g.fillStyle = "rgba(0,0,0,0.30)";
  g.fillRect(0, 0, SHEET, SHEET);
  if (pat === "stripes") {
    const n = 14;
    for (let i = 0; i < n; i += 2) {
      g.fillStyle = secondary;
      g.fillRect((i * SHEET) / n, 0, SHEET / n, SHEET);
    }
  } else if (pat === "halves") {
    g.fillStyle = secondary;
    g.fillRect(0, 0, SHEET / 2, SHEET);
  }

  // cloth: light across the chest, a shade deeper at the hem
  const tone = g.createLinearGradient(0, 0, 0, SHEET);
  tone.addColorStop(0, "rgba(0,0,0,0.06)");
  tone.addColorStop(0.18, "rgba(255,255,255,0.05)");
  tone.addColorStop(0.62, "rgba(0,0,0,0.02)");
  tone.addColorStop(1, "rgba(0,0,0,0.20)");
  g.fillStyle = tone;
  g.fillRect(0, 0, SHEET, SHEET);

  // soft vertical folds
  for (let i = 0; i < 9; i++) {
    const x = (i + 0.5) * (SHEET / 9) + Math.sin(i * 2.3) * 22;
    const fg = g.createLinearGradient(x - 34, 0, x + 34, 0);
    fg.addColorStop(0, "rgba(0,0,0,0)");
    fg.addColorStop(0.5, i % 2 ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.06)");
    fg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fg;
    g.fillRect(x - 34, SHEET * 0.12, 68, SHEET * 0.88);
  }

  // ---- the side the cameras read: name over number, centred on u = 0.5
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 10;
  const name = (CFG.player.name || "").toUpperCase();
  let fs = 96;
  g.font = `800 ${fs}px "Arial Black", Impact, system-ui, sans-serif`;
  while (g.measureText(name).width > 210 && fs > 30) { fs -= 3; g.font = `800 ${fs}px "Arial Black", Impact, system-ui, sans-serif`; }
  g.fillText(name, 512, SHEET * 0.275, 215);
  const num = String(CFG.player.number ?? "");
  let nfs = 360;
  g.font = `900 ${nfs}px "Arial Black", Impact, system-ui, sans-serif`;
  while (g.measureText(num).width > 148 && nfs > 80) { nfs -= 8; g.font = `900 ${nfs}px "Arial Black", Impact, system-ui, sans-serif`; }
  g.letterSpacing = "-12px";
  g.fillText(num, 512, SHEET * 0.535);
  g.letterSpacing = "0px";
  g.restore();

  return { c, g, primary, secondary };
}

/* the other side of the shirt: club crest with the sponsor logos under it */
function drawShirtFrontFace(g, crestImg, sponsorImgs) {
  const cluster = (cx) => {
    if (crestImg) {
      const h = 96, w = (crestImg.width / crestImg.height) * h;
      g.drawImage(crestImg, cx - w / 2, SHEET * 0.20, w, h);
    }
    const main = sponsorImgs[0];
    if (main) {
      const fit = Math.min(150 / main.width, 96 / main.height);
      const w = main.width * fit, h = main.height * fit;
      g.drawImage(main, cx - w / 2, SHEET * 0.42, w, h);
    }
    sponsorImgs.slice(1, 4).forEach((im, i) => {
      const fit = Math.min(88 / im.width, 58 / im.height);
      const w = im.width * fit, h = im.height * fit;
      g.drawImage(im, cx - 100 + i * 100 - w / 2, SHEET * 0.60, w, h);
    });
  };
  cluster(0);
  cluster(SHEET);
}

function tubeGeometry(mat, texCanvas, withTex) {
  const pos = [], uvs = [], idx = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= NROW; j++) {
    const v = j / NROW;
    for (let i = 0; i <= NSEG; i++) {
      const u = i / NSEG;
      tubePoint(u, v, p);
      pos.push(p.x, p.y, p.z);
      uvs.push(u, 1 - v);
    }
  }
  for (let j = 0; j < NROW; j++) {
    for (let i = 0; i < NSEG; i++) {
      const a = j * (NSEG + 1) + i, b = a + 1, c = a + NSEG + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  let m = mat;
  if (withTex) {
    const tex = new THREE.CanvasTexture(texCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.12, side: THREE.DoubleSide, color: new THREE.Color(0.46, 0.46, 0.46), emissive: new THREE.Color(CFG.club.colors[0]), emissiveMap: tex, emissiveIntensity: 0.30 });
  }
  const mesh = new THREE.Mesh(geo, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/* shoulders: the fabric between the neck opening and the top of the body */
function shoulderCap(mat) {
  const pos = [], idx = [], R = 10;
  const p = new THREE.Vector3();
  const neckX = 0.082, neckZ = 0.062;
  for (let r = 0; r <= R; r++) {
    const s = r / R;
    for (let i = 0; i <= NSEG; i++) {
      const u = i / NSEG;
      tubePoint(u, 0, p);
      const th = (u - 0.5) * Math.PI * 2;
      const nx = neckX * Math.sin(th), nz = neckZ * Math.cos(th);
      const x = nx * (1 - s) + p.x * s;
      const z = nz * (1 - s) + p.z * s;
      const y = 0.036 * Math.pow(1 - s, 1.1) + 0.012 * Math.sin(Math.PI * s) * (1 - s);
      pos.push(x, y, z);
    }
  }
  for (let r = 0; r < R; r++) {
    for (let i = 0; i < NSEG; i++) {
      const a = r * (NSEG + 1) + i, b = a + 1, c = a + NSEG + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/* a sleeve: a short tube from inside the shoulder, hanging down and a little out */
function sleeve(side, mat, cuffMat) {
  const grp = new THREE.Group();
  const start = new THREE.Vector3(side * 0.176, 0.014, 0);
  const dir = new THREE.Vector3(side * 0.26, -1, 0.05).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const n1 = new THREE.Vector3().crossVectors(dir, up).normalize();
  const n2 = new THREE.Vector3().crossVectors(dir, n1).normalize();
  const N = 18, M = 10;
  const pos = [], idx = [];
  const radius = (s) => 0.090 + 0.013 * s + 0.006 * Math.pow(s, 3);
  for (let m = 0; m <= M; m++) {
    const s = m / M;
    const c = start.clone().addScaledVector(dir, SLEEVE_LEN * s);
    const r = radius(s);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = c.clone().addScaledVector(n1, Math.cos(a) * r).addScaledVector(n2, Math.sin(a) * r * 0.86);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let m = 0; m < M; m++) {
    for (let i = 0; i < N; i++) {
      const a = m * N + i, b = m * N + ((i + 1) % N), c2 = (m + 1) * N + i, d = (m + 1) * N + ((i + 1) % N);
      idx.push(a, c2, b, b, c2, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  grp.add(mesh);

  // cuff band
  const cg = new THREE.CylinderGeometry(radius(1) * 1.02, radius(0.93) * 1.02, 0.035, N, 1, true);
  const cuff = new THREE.Mesh(cg, cuffMat);
  const endC = start.clone().addScaledVector(dir, SLEEVE_LEN - 0.012);
  cuff.position.copy(endC);
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
  cuff.castShadow = true;
  grp.add(cuff);
  return grp;
}

const shirt = { group: null, body: null };

function buildShirt(crestImg, sponsorImgs) {
  const [primary, secondary] = CFG.club.colors;
  const { c, g } = shirtCanvas();
  drawShirtFrontFace(g, crestImg, sponsorImgs);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.0, envMapIntensity: 0.35, side: THREE.DoubleSide, color: new THREE.Color(primary) });
  const cuffMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(secondary), roughness: 0.8, metalness: 0.0, envMapIntensity: 0.35, side: THREE.DoubleSide });

  const grp = new THREE.Group();
  const body = tubeGeometry(mat, c, true);
  grp.add(body);
  grp.add(shoulderCap(mat));
  grp.add(sleeve(-1, mat, cuffMat));
  grp.add(sleeve(1, mat, cuffMat));

  // collar
  const col = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.012, 8, 40), cuffMat);
  col.rotation.x = Math.PI / 2;
  col.scale.set(1, 0.78, 1);
  col.position.y = 0.040;
  grp.add(col);

  shirt.group = grp;
  shirt.body = body;
  return grp;
}

/* hang the shirt from the two hands, upright, front toward the cameras */
const _shirtM = new THREE.Matrix4();
const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3();
function updateCloth(gl, gr, t) {
  const grp = shirt.group;
  if (!grp) return;
  const mid = gl.clone().add(gr).multiplyScalar(0.5);
  _sx.copy(gr).sub(gl).normalize();
  _sz.crossVectors(_sx, V(0, 1, 0)).normalize();
  _sy.crossVectors(_sz, _sx).normalize();
  _shirtM.makeBasis(_sx, _sy, _sz);
  grp.quaternion.setFromRotationMatrix(_shirtM);
  grp.position.copy(mid);
  // a slow sway of the fabric
  grp.rotateZ(0.05 + Math.sin(t * 0.9) * 0.012);
  grp.rotateX(Math.sin(t * 1.3 + 0.6) * 0.016);
}


/* ------------------------------------------------------- the club shirt    */
const jersey = { group: null, mesh: null, box: null, yaw: 0 };

/* a narrow, long panel held taut between the two hands by its top corners,
   hanging straight down with a slight flare at the hem, printed on the face */
async function buildGarment(crestImg, sponsorImgs) {
  const [primary, secondary] = CFG.club.colors;
  const L = 0.663, topW = 0.391, hemW = 0.476;
  const cloth = new THREE.Color(primary).multiplyScalar(0.26);

  const S = 1024, SW = 512;
  const cv = document.createElement("canvas");
  cv.width = SW; cv.height = S;
  const g = cv.getContext("2d");
  g.fillStyle = cloth.getStyle();
  g.fillRect(0, 0, SW, S);
  // club pattern field
  if ((CFG.club.pattern || "plain") === "stripes") {
    g.fillStyle = new THREE.Color(secondary).multiplyScalar(0.30).getStyle();
    const n = 9, w = SW / (n * 2);
    for (let i = 0; i < n; i++) g.fillRect(i * 2 * w + w, 0, w, S);
  }
  g.textAlign = "center"; g.textBaseline = "middle";
  const font = (z) => `800 ${z}px "Arial Black", Impact, system-ui, sans-serif`;
  const name = (CFG.player.name || "").toUpperCase();
  let fs = 54; g.font = font(fs);
  // keep the name inside the body, clear of both sleeve seams
  while (g.measureText(name).width > SW * 0.40 && fs > 16) { fs -= 2; g.font = font(fs); }
  g.fillStyle = "#ffffff";
  g.fillText(name, SW / 2, S * 0.335);
  const num = String(CFG.player.number ?? "");
  let nfs = 150; g.font = font(nfs);
  while (g.measureText(num).width > SW * 0.30 && nfs > 40) { nfs -= 4; g.font = font(nfs); }
  g.lineWidth = 8; g.strokeStyle = "rgba(0,0,0,0.30)";
  g.strokeText(num, SW / 2, S * 0.545);
  g.fillText(num, SW / 2, S * 0.545);
  const sp = sponsorImgs[0];
  if (sp) {
    const fit = Math.min((SW * 0.42) / sp.width, (S * 0.075) / sp.height);
    g.drawImage(sp, SW / 2 - (sp.width * fit) / 2, S * 0.795, sp.width * fit, sp.height * fit);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.10, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(secondary).multiplyScalar(0.34), roughness: 0.86, metalness: 0.0, envMapIntensity: 0.10, side: THREE.DoubleSide });

  // the real jersey shell, printed by planar projection: its own UVs are 3,094
  // scattered one-triangle islands, so the print is projected from the geometry
  const glb = await loadGLB((opts.base || "/signing/") + "jersey-b.glb");
  let src = null;
  glb.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  const geo = src.geometry.clone();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pv = geo.attributes.position, puv = geo.attributes.uv;
  const w0 = bb.max.x - bb.min.x, h0 = bb.max.y - bb.min.y;
  for (let i = 0; i < pv.count; i++) {
    puv.setXY(i, (pv.getX(i) - bb.min.x) / w0, (pv.getY(i) - bb.min.y) / h0);
  }
  puv.needsUpdate = true;
  geo.computeVertexNormals();

  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true; body.receiveShadow = false; body.frustumCulled = false;

  const grp = new THREE.Group();
  const wrap = new THREE.Group();
  const SC = 0.476 / w0;
  wrap.scale.setScalar(SC);
  wrap.position.set(-(bb.min.x + bb.max.x) / 2 * SC, -bb.max.y * SC, -(bb.min.z + bb.max.z) / 2 * SC);
  wrap.add(body);
  grp.add(wrap);

  jersey.group = grp;
  jersey.size = { w: topW, h: L };
  jersey.corners = new THREE.Vector2(topW / 2, 0);
  return grp;
}

/* the back-of-shirt print, curved to sit on the garment */

function makeDecalPanel(b, size, centre, crestImg, sponsorImgs) {
  const S = 1024;
  const cv = document.createElement("canvas");
  cv.width = S; cv.height = S;
  const g = cv.getContext("2d");
  const [primary] = CFG.club.colors;
  const name = (CFG.player.name || "").toUpperCase();
  const num = String(CFG.player.number ?? "");
  g.clearRect(0, 0, S, S);
  g.textAlign = "center";
  g.textBaseline = "middle";

  if (false) {
    const h = S * 0.135, w = (crestImg.width / crestImg.height) * h;
    g.drawImage(crestImg, S / 2 - w / 2, S * 0.075, w, h);
  }
  // name
  let fs = S * 0.048;
  const fontOf = (z) => `800 ${z}px "Arial Black", Impact, system-ui, sans-serif`;
  g.font = fontOf(fs);
  // keep the name inside the shirt body, clear of both sleeve seams
  while (g.measureText(name).width > S * 0.24 && fs > 12) { fs -= 2; g.font = fontOf(fs); }
  g.fillStyle = "#ffffff";
  g.fillText(name, S / 2, S * 0.245);
  // number
  let nfs = S * 0.34;
  g.font = fontOf(nfs);
  while (g.measureText(num).width > S * 0.40 && nfs > 40) { nfs -= 4; g.font = fontOf(nfs); }
  g.lineWidth = S * 0.012;
  g.strokeStyle = "rgba(0,0,0,0.35)";
  g.strokeText(num, S / 2, S * 0.565);
  g.fillText(num, S / 2, S * 0.565);
  // sleeve/hem sponsor
  const sp = sponsorImgs[0];
  if (sp) {
    const fit = Math.min((S * 0.26) / sp.width, (S * 0.065) / sp.height);
    const w = sp.width * fit, h = sp.height * fit;
    g.drawImage(sp, S / 2 - w / 2, S * 0.80, w, h);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, roughness: 0.9, metalness: 0,
    depthWrite: false, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const W = size.x * 0.60, H = size.y * 0.50;
  const halfArc = 0.155, r = W / (2 * halfArc);
  const geo = new THREE.CylinderGeometry(r, r, H, 40, 1, true, -halfArc, 2 * halfArc);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(centre.x, b.max.y - size.y * 0.135 - H / 2, b.max.z - r + 0.014);
  m.frustumCulled = false;
  return m;
}

/* a symmetric sleeve in the garment's own frame: hangs down the body, the cuff
   points down and a little inward, and the two sides are built from the same
   numbers with the sign flipped, so the silhouette cannot go lopsided */
function garmentSleeve(side, mat, cuffMat) {
  const grp = new THREE.Group();
  const start = new THREE.Vector3(side * 0.215, -0.125, -0.004);
  const dir = new THREE.Vector3(-side * 0.03, -1, 0.015).normalize();
  const L = 0.235;
  const up = new THREE.Vector3(0, 1, 0);
  const n1 = new THREE.Vector3().crossVectors(dir, up).normalize();
  const n2 = new THREE.Vector3().crossVectors(dir, n1).normalize();
  const N = 22, M = 14;
  const rad = (s) => 0.093 - 0.015 * s - 0.005 * s * s;
  const pos = [], idx = [];
  for (let m = 0; m <= M; m++) {
    const s = m / M;
    const c = start.clone().addScaledVector(dir, L * s);
    const r = rad(s);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = c.clone().addScaledVector(n1, Math.cos(a) * r).addScaledVector(n2, Math.sin(a) * r * 0.92);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let m = 0; m < M; m++) {
    for (let i = 0; i < N; i++) {
      const a = m * N + i, b = m * N + ((i + 1) % N), c2 = (m + 1) * N + i, d = (m + 1) * N + ((i + 1) % N);
      idx.push(a, c2, b, b, c2, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  grp.add(mesh);
  const cg = new THREE.CylinderGeometry(rad(1) * 1.03, rad(0.94) * 1.03, 0.032, N, 1, true);
  const cuff = new THREE.Mesh(cg, cuffMat);
  cuff.position.copy(start.clone().addScaledVector(dir, L - 0.014));
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
  cuff.castShadow = true; cuff.frustumCulled = false;
  grp.add(cuff);
  return grp;
}

/* hang it from the two hands, turned so the back reads to the cameras */
const _jM = new THREE.Matrix4();
const _jx = new THREE.Vector3(), _jy = new THREE.Vector3(), _jz = new THREE.Vector3();
function updateJersey(gl, gr, t) {
  const grp = jersey.group;
  if (!grp) return;
  if (jersey.topC && jersey.quat) {
    grp.quaternion.copy(jersey.quat);
    grp.position.copy(jersey.topC);
    grp.rotateZ(Math.sin(t * 0.9) * 0.010);
    grp.rotateX(Math.sin(t * 1.2 + 0.5) * 0.012);
    return;
  }
  const mid = gl.clone().add(gr).multiplyScalar(0.5);
  _jx.copy(gr).sub(gl).normalize();
  _jz.crossVectors(_jx, V(0, 1, 0)).normalize();
  _jy.crossVectors(_jz, _jx).normalize();
  _jM.makeBasis(_jx, _jy, _jz);
  grp.quaternion.setFromRotationMatrix(_jM);
  grp.rotateY(0.34);   // back of the shirt to the cameras, angled a little
  grp.position.copy(mid).addScaledVector(_jy, 0.005);
  grp.rotateZ(Math.sin(t * 0.9) * 0.012);
  grp.rotateX(Math.sin(t * 1.2 + 0.5) * 0.018);
}

/* ------------------------------------------------------------------- pose  */
const T = { walkEnd: 2.2, raiseEnd: 3.6, turnStart: 5.4, turnEnd: 6.6, backStart: 8.0, backEnd: 9.2, end: 10.4 };
const smooth = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const ease = (a, b, t) => smooth((t - a) / (b - a));

function poseAt(t) {
  resetPose();
  const root = agent.root;
  const walking = t < T.walkEnd;
  const walk = 1 - ease(T.walkEnd - 0.3, T.walkEnd, t);
  const walkT = Math.min(t / T.walkEnd, 1);
  root.position.x = -1.15 * (1 - smooth(walkT));
  root.position.z = 0;
  root.position.y = walk * Math.abs(Math.sin(t * 7.2)) * 0.018;

  // a small turn to show the shirt front, then back
  // small turns left and right, the way a player turns for the photographers;
  // the shirt keeps facing the cameras so the name and number stay readable
  let yaw = 0;
  yaw -= 0.38 * ease(5.4, 6.2, t);
  yaw += 0.76 * ease(7.0, 7.8, t);
  yaw -= 0.38 * ease(8.6, 9.4, t);
  root.rotation.y = yaw;
  root.updateMatrixWorld(true);

  // legs
  for (const [side, phase] of [["L", 0], ["R", Math.PI]]) {
    const thigh = agent.bones[`Bip01 ${side} Thigh`];
    const calf = agent.bones[`Bip01 ${side} Calf`];
    if (!thigh || !calf) continue;
    thigh.rotation.x = Math.sin(t * 7.2 + phase) * 0.5 * walk;
    calf.rotation.x = Math.max(0, -Math.sin(t * 7.2 + phase)) * 0.7 * walk;
  }
  root.updateMatrixWorld(true);

  // spine: upright, breathing
  const spine1 = agent.bones["Bip01 Spine1"];
  const spine2 = agent.bones["Bip01 Spine2"];
  if (spine1) spine1.rotation.x = -0.02 + Math.sin(t * 1.5) * 0.01;
  if (spine2) spine2.rotation.z = Math.sin(t * 0.6) * 0.015;
  root.updateMatrixWorld(true);

  // grips: the shoulders of the shirt, held up in front of the chest
  const lift = ease(T.walkEnd, T.raiseEnd, t);
  const yawQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
  const fwd = V(0, 0, 1).applyQuaternion(yawQ);
  const right = V(1, 0, 0).applyQuaternion(yawQ);
  const shL = worldPos(agent.bones["Bip01 L UpperArm"]);
  const shR = worldPos(agent.bones["Bip01 R UpperArm"]);
  const shoulders = shL.clone().add(shR).multiplyScalar(0.5);
  const pelvis = worldPos(agent.bones["Bip01 Pelvis"]);
  const low = pelvis.clone().addScaledVector(V(0, 1, 0), 0.22).addScaledVector(fwd, 0.24);
  const anchor = low.clone().lerp(shoulders, lift);
  // place the shirt first: collar at the upper chest just under the tie knot,
  // shoulders at his shoulder width. the hands then come to the shoulder corners.
  const jw = (jersey.size && jersey.size.w) || 0.50;
  const topC = anchor.clone()
    .addScaledVector(V(0, 1, 0), 0.062 + 0.030 * (1 - lift))
    .addScaledVector(fwd, 0.145 - 0.03 * (1 - lift));
  const yawJ = 0.0;
  const jq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + yawJ, 0, "YXZ"));
  const jx = V(1, 0, 0).applyQuaternion(jq);
  const jz = V(0, 0, 1).applyQuaternion(jq);
  jersey.topC = topC;
  jersey.quat = jq;
  // hands grip the shoulders: palm overlapping the fabric, fingers down its front face
  const gl = topC.clone().addScaledVector(jx, -0.172).addScaledVector(jz, 0.058).addScaledVector(V(0, 1, 0), 0.040);
  const gr = topC.clone().addScaledVector(jx, 0.172).addScaledVector(jz, 0.058).addScaledVector(V(0, 1, 0), 0.040);

  // this rig names the character's right arm at -x, so match each arm to the grip on its own side
  const armLpos = worldPos(agent.bones["Bip01 L UpperArm"]);
  const armRpos = worldPos(agent.bones["Bip01 R UpperArm"]);
  const tL = armLpos.x > 0 ? gr : gl;
  const tR = armLpos.x > 0 ? gl : gr;
  const poleL = V(Math.sign(armLpos.x) * 0.55, -1.30, -0.15).applyQuaternion(yawQ);
  const poleR = V(Math.sign(armRpos.x) * 0.55, -1.30, -0.15).applyQuaternion(yawQ);
  twoBoneIK("L", tL, poleL);
  twoBoneIK("R", tR, poleR);
  root.updateMatrixWorld(true);
  // no finger bones on this rig: roll each hand so the palm lies on the fabric
  for (const [side, sgn] of [["L", 1], ["R", -1]]) {
    const hb = agent.bones[`Bip01 ${side} Hand`];
    if (!hb) continue;
    // palm down on the fabric, fingers out: no finger bones, so the flat hand
    // has to come from the wrist orientation alone
    // orient the hand in world space: fingers out along the arm, palm normal down
    {
      const pq = new THREE.Quaternion();
      hb.parent.getWorldQuaternion(pq);
      const out = new THREE.Vector3(sgn, 0, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))).normalize();
      const down = new THREE.Vector3(0, -1, 0);
      // rig check (rest pose): the hand's local +X runs down the fingers, local +Z is the palm normal
      const hm = CFG.hm || "e";
      // grip: fingers point down over the front of the fabric, palm faces the fabric, back of hand to camera
      const zc = hm === "c" ? down.clone() : new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))).normalize();
      const xc = hm === "c" ? out.clone() : down.clone();
      const yc = new THREE.Vector3().crossVectors(zc, xc).normalize(); // right-handed completion
      const xA = xc, yA = yc, zA = zc;
      const dq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, yA, zA));
      hb.quaternion.copy(pq.invert().multiply(dq));
      hb.updateMatrixWorld(true);
    }
    const hr = null;
    if (false) {
      const [hx, hy, hz] = hr.split(",").map(Number);
      hb.rotation.set(hx, hy * sgn, hz * sgn);
    } else if (false) {
      // fingers out along the arm, palm down on the fabric
      hb.rotation.set(sgn * Math.PI / 2, -Math.PI / 2, 0);
    }
    hb.updateMatrixWorld(true);
  }

  // head: face the cameras, chin level, via the nose bone so the face really points there
  const head = agent.bones["Bip01 Head"];
  const nose = agent.bones["Bip01 MNose"];
  if (head && nose) {
    const cam = camera.getWorldPosition(new THREE.Vector3());
    cam.y = Math.min(cam.y, 1.95);
    const target = new THREE.Vector3(cam.x, cam.y + 0.06, cam.z);
    if (Math.abs(yaw) > 0.35) {
      // turned away to show the back: the head follows the body instead of
      // twisting all the way round to the cameras
      const hq = new THREE.Quaternion();
      head.getWorldQuaternion(hq);
      target.copy(nose.getWorldPosition(new THREE.Vector3()));
    } else {
      aimBone2(head, nose, target);
    }
    root.updateMatrixWorld(true);
  }

  const handL = worldPos(agent.bones["Bip01 L Hand"]);
  const handR = worldPos(agent.bones["Bip01 R Hand"]);
  updateJersey(gl, gr, t);
  updateCloth(handL.clone().lerp(handR, 0.02), handR.clone().lerp(handL, 0.02), t);
  return { walk, lift, yaw };
}

/* --------------------------------------------------------------- camera    */
function frame(aspect, mode) {
  camera.aspect = aspect;
  const P = {
    portrait: { fov: 44, pos: [0, 1.905, 2.54], look: [0, 1.845, 0] },
    landscape: { fov: 33, pos: [0, 1.505, 2.11], look: [0, 1.445, 0] },
    square: { fov: 34, pos: [0, 1.50, 2.02], look: [0, 1.44, 0] },
    desktop: { fov: 33, pos: [0, 1.505, 2.11], look: [0, 1.445, 0] },
  }[mode] || { fov: 42, pos: [0, 1.72, 4.25], look: [0, 1.72, -2.6] };
  camera.fov = P.fov;
  camera.position.set(P.pos[0], P.pos[1], P.pos[2]);
  camera.lookAt(P.look[0], P.look[1], P.look[2]);
  if (false) {
    const c = [0, 0, 0];
    camera.position.set(c[0], c[1], c[2]);
    camera.lookAt(c[3] || 0, c[4] || 1.3, c[5] || 0);
    camera.fov = c[6] || 35;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const halfH = Math.tan((camera.fov * Math.PI) / 360) * 0.5;
  const halfW = halfH * camera.aspect;
  for (const m of fg.children) {
    const { fx, fy, dz, rot, sc } = m.userData;
    const hAt = Math.tan((camera.fov * Math.PI) / 360) * dz;
    m.position.set(fx * hAt * (camera.aspect > 1 ? camera.aspect * 0.62 : 0.72), fy * hAt, -dz);
    m.scale.setScalar(sc);
    m.rotation.set(-0.05, rot, 0);
  }
}

/* ------------------------------------------------------------------ boot   */
async function boot() {
  const wallInfo = await buildWall();
  await buildAgent();
  const img = (url) => new Promise((res) => {
    if (!url) return res(null);
    const i = new Image();
    i.crossOrigin = "anonymous";
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; clearTimeout(timer); res(value); };
    const timer = setTimeout(() => done(null), 8000);
    i.onload = () => done(i);
    i.onerror = () => done(null);
    i.src = url;
  });
  const crestImg = await img(CFG.club.crest);
  const sponsorImgs = await Promise.all(CFG.sponsors.map((s) => img(s.logo)));

  const aspect0 = boxW() / boxH();
  setScreenLayout(aspect0 < 1.5);
  paintBigScreen(crestImg);
  // the wall carries the crest on its own screen; no separate board
  addLowerPlaqueRow();
  paintPlaques(sponsorImgs);

  const fallbackShirt = buildShirt(crestImg, sponsorImgs.filter(Boolean));
  try {
    scene.add(await buildGarment(crestImg, sponsorImgs.filter(Boolean)));
  } catch (e) {
    console.warn("jersey failed, using the procedural shirt", e);
    scene.add(fallbackShirt);
    shirt.group = fallbackShirt;
  }

  const w = boxW() / boxH();
  const mode = w < 0.9 ? "portrait" : w < 1.4 ? "square" : w > 2.2 ? "landscape" : "desktop";
  frame(w, mode);
  renderer.setSize(boxW(), boxH(), false);
  /* A boot that could not build the man still shows the room; it must not throw here. */
  try {
    poseAt(TIME);
  } catch (e) {
    console.warn("signing scene: nothing to pose", e);
  }
  renderer.render(scene, camera);

  if (!STILL) {
    const t0 = performance.now();
    const loop = () => {
      const t = ((performance.now() - t0) / 1000) % T.end;
      poseAt(t);
      renderer.render(scene, camera);
      requestAnimationFrame(loop);
    };
    loop();
  }
  window.__dbg = () => {
    const handAxes = window.__handAxes || null;
    const hL = worldPos(agent.bones["Bip01 L Hand"]);
    const hR = worldPos(agent.bones["Bip01 R Hand"]);
    const g = jersey.group;
    const corners = [];
    if (g) {
      g.updateMatrixWorld(true);
      const w = (jersey.size && jersey.size.w) || 0.43;
      for (const sx of [-0.5, 0.5]) {
        const p = new THREE.Vector3(sx * w, -0.02, 0).applyMatrix4(g.matrixWorld);
        corners.push(p.toArray().map((v) => +v.toFixed(3)));
      }
    }
    const W = renderer.domElement.width, H = renderer.domElement.height;
    const px = (v) => {
      const p = v.clone().project(camera);
      return [Math.round((p.x * 0.5 + 0.5) * W), Math.round((-p.y * 0.5 + 0.5) * H)];
    };
    const sTop = [];
    if (g) {
      const w = (jersey.size && jersey.size.w) || 0.43;
      for (const sx of [-0.5, -0.25, 0, 0.25, 0.5]) {
        sTop.push(px(new THREE.Vector3(sx * w, 0, 0).applyMatrix4(g.matrixWorld)));
      }
    }
    const hem = g ? px(new THREE.Vector3(0, -(jersey.size ? jersey.size.h : 0.74), 0).applyMatrix4(g.matrixWorld)) : null;
    const head = agent.bones["Bip01 Head"];
    const scr = [px(new THREE.Vector3(-1.08, 2.55, WALL_Z + 0.038)), px(new THREE.Vector3(1.08, 1.88, WALL_Z + 0.038))];
    return {
      ik: window.__ikDbg,
      pxHandL: px(hL), pxHandR: px(hR), pxShirtTop: sTop,
      pxHeadTop: head ? px(worldPos(head).add(new THREE.Vector3(0, 0.12, 0))) : null,
      pxShirtHem: hem,
      pxScreen: scr,
      canvas: [W, H],
      skinAboveShirt: (() => {
        const cv = renderer.domElement;
        const gl2 = renderer.getContext();
        const yTop = sTop.length ? Math.min(...sTop.map((p) => p[1])) : 0;
        const x0 = sTop.length ? Math.min(...sTop.map((p) => p[0])) : 0;
        const x1 = sTop.length ? Math.max(...sTop.map((p) => p[0])) : W;
        const px = new Uint8Array(4);
        let hits = 0;
        for (let y = Math.max(0, yTop - 220); y < yTop; y += 2) {
          for (let x = Math.max(0, x0 - 120); x < Math.min(W, x1 + 120); x += 2) {
            gl2.readPixels(x, cv.height - 1 - y, 1, 1, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
            const r = px[0], g2 = px[1], b = px[2];
            if (r > 110 && r > b + 26 && g2 > b && r >= g2) hits++;
          }
        }
        return hits;
      })(),
      hits: [[0, -0.62], [-0.5, -0.62], [0.5, -0.62], [0, -0.6], [0, -0.66]].map(([x, y]) => {
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(x, y), camera);
        const hit = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible)[0];
        return [x, y, hit ? (hit.object.name || hit.object.type) : "none", hit ? +hit.distance.toFixed(2) : null];
      }),
      handL: hL.toArray().map((v) => +v.toFixed(3)),
      handR: hR.toArray().map((v) => +v.toFixed(3)),
      corners,
      dL: corners[0] ? +hL.distanceTo(new THREE.Vector3(...corners[0])).toFixed(3) : null,
      dR: corners[1] ? +hR.distanceTo(new THREE.Vector3(...corners[1])).toFixed(3) : null,
      bones: Object.keys(agent.bones).filter((k) => /Arm|Hand|Fore/.test(k)),
      handAxes,
      handQ: (() => {
        const o = {};
        for (const side of ["L", "R"]) {
          const hb = agent.bones[`Bip01 ${side} Hand`];
          if (!hb) continue;
          const q = new THREE.Quaternion();
          hb.getWorldQuaternion(q);
          o[side] = [new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0), new THREE.Vector3(0,0,1)]
            .map((v) => v.applyQuaternion(q).toArray().map((n) => +n.toFixed(2)));
        }
        return o;
      })(),
    };
  };
}

let disposed = false;
const ready = boot().then(() => true).catch((e) => {
  console.error("signing scene", e);
  if (opts.unavailable) opts.unavailable(e);
  return false;
});
let lastAspect = 0;
const onResize = () => {
  if (disposed) return;
  const w = boxW() / boxH();
  if (Math.abs(w - lastAspect) < 0.02) { renderer.setSize(boxW(), boxH(), false); return; }
  lastAspect = w;
  const mode = w < 0.9 ? "portrait" : w < 1.4 ? "square" : w > 2.2 ? "landscape" : "desktop";
  frame(w, mode);
  renderer.setSize(boxW(), boxH(), false);
  poseAt(0);
  renderer.render(scene, camera);
};
window.addEventListener("resize", onResize);
return {
  ready,
  /* draw the presentation at t seconds on the authored timeline */
  renderAt(t) { if (!disposed) { poseAt(t); renderer.render(scene, camera); } },
  /* One frame at a fixed size, for the post the signing leaves in the feed.
     The moment, the size and the crop are fixed here rather than taken from the screen it
     happened to be rendered on, so a small phone and a desktop produce the same picture: the
     hold, framed portrait, 1080x1350 - the shape the feed shows. */
  async grab(width = 1080, height = 1350, at = 4.6) {
    if (disposed) return null;
    const w0 = boxW(), h0 = boxH(), a0 = w0 / h0;
    const mode0 = a0 < 0.9 ? "portrait" : a0 < 1.4 ? "square" : a0 > 2.2 ? "landscape" : "desktop";
    try {
      frame(width / height, "portrait");
      renderer.setSize(width, height, false);
      poseAt(at);
      renderer.render(scene, camera);
      return await new Promise((resolve) => {
        if (typeof canvas.toBlob !== "function") return resolve(null);
        canvas.toBlob((blob) => resolve(blob), "image/webp", 0.9);
      });
    } catch (e) {
      console.warn("signing still failed", e);
      return null;
    } finally {
      /* restoring must never throw: a still that fails is a missing picture, not a broken scene */
      try {
        frame(a0, mode0);
        renderer.setSize(w0, h0, false);
        poseAt(at);
        renderer.render(scene, camera);
      } catch (e) {
        console.warn("signing still restore", e);
      }
    }
  },
  /* draw calls and triangles of the last frame, for the performance budget */
  stats() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  debug() { return { w: boxW(), h: boxH(), aspect: boxW() / boxH(), fov: camera.fov, pos: camera.position.toArray().map((v) => +v.toFixed(2)), lastAspect }; },
  destroy() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener("resize", onResize);
    try {
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => { Object.values(m).forEach((v) => { if (v && v.isTexture) v.dispose(); }); m.dispose(); });
        }
      });
    } catch (e) { console.warn(e); }
    renderer.dispose();
    /* The stills draw in a scene of their own, one after another, so the context is handed back
       the moment the picture is taken instead of waiting for the garbage collector: a busy round
       must not run a phone out of contexts. */
    try { renderer.forceContextLoss(); } catch (e) { console.warn(e); }
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
  },
};
}
