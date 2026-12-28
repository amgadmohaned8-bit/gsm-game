"use client";

/**
 * The Cairo stadium on the Stadium Display screen.
 *
 * Same contract as stadiumDisplayScene: mount(host) returns update/grab/destroy,
 * so the screen does not care which stadium is behind it. The difference is the
 * third tifo mode: cloth and cut-out hang one print in the stand the way the game
 * already does, and "sheets" paints the print seat by seat, one plastic sheet per
 * seat, held up by the crowd.
 */

import * as T from "three";
import { cutoutTexture, printMaterial } from "./cairoTifoPrint";
import { buildCairoBowl, loadCairoModel, paintCrowd, paintSeats, CAIRO_DECKS, CAIRO_FOOT, CAIRO_TOP, type CairoBowl, type CairoRow } from "./cairoBowl";
import { cairoShot } from "./cairoShots";
import { clampTifoSize, sheetBanner, type StadiumSection, type StadiumTifos } from "@/lib/stadiumTifo";

type View = { colors: [string, string]; tifos: StadiumTifos; focus: StadiumSection | null; sheets?: boolean };

const SECTIONS: StadiumSection[] = ["goal_end", "left_sideline", "right_sideline"];
const ARC: Record<StadiumSection, [number, number]> = {
  goal_end: [-1.19, 1.19],
  left_sideline: [1.19, 2.45],
  right_sideline: [-2.45, -1.19],
};
/** eye, then the point it looks at, per stand */
/* Straight on and level, from the pitch side of the stand he picked: an off-centre eye and a wide
   lens are what made the stands look crooked. */
/* Framed on the model's bowl: the goal ends sit further out than the long stands, so the eye
   stands off the pitch side of the tier he picked and looks level at the middle of the print. */
const SHOT: Record<StadiumSection, [number, number, number, number, number, number]> = {
  goal_end: [-CAIRO_FOOT.a * 0.34, CAIRO_TOP * 0.74, 0, CAIRO_FOOT.a * 1.06, CAIRO_TOP * 0.46, 0],
  left_sideline: [0, CAIRO_TOP * 0.74, -CAIRO_FOOT.b * 0.52, -CAIRO_FOOT.a * 0.2, CAIRO_TOP * 0.46, CAIRO_FOOT.b * 1.66],
  right_sideline: [0, CAIRO_TOP * 0.74, CAIRO_FOOT.b * 0.52, -CAIRO_FOOT.a * 0.2, CAIRO_TOP * 0.46, -CAIRO_FOOT.b * 1.66],
};
const DEFAULT_SHOT: [number, number, number, number, number, number] = SHOT.goal_end;

/* ?art=fixture swaps in a padded copy of the artwork, so the game's background removal can be
   seen working on something it is meant to key */
const ART = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("art") === "fixture"
  ? "/cairo-fixture.png"
  : "/cairo-tifo.jpg";
type Style = "cloth" | "cutout" | "sheets";

export function mountCairoDisplay(
  host: HTMLDivElement,
  callbacks: { ready: () => void; unavailable: () => void }
) {
  let alive = true;
  let ready = false;

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.32;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.appendChild(renderer.domElement);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(58, 1, 0.5, 4000);

  let bowl: CairoBowl;
  try {
    bowl = buildCairoBowl();
  } catch {
    callbacks.unavailable();
    return null as never;
  }
  scene.add(bowl.group);

  /* The stadium itself is his model, so it arrives over the network. The screen draws its sky
     straight away and the scene only reports itself ready once the model is in the frame - the
     entrance and the round capture both wait for that, and neither is given a picture of an
     empty bowl. */
  let modelReady = false;
  void loadCairoModel(bowl).then((ok) => {
    if (!alive) return;
    if (!ok) {
      callbacks.unavailable();
      return;
    }
    modelReady = true;
    paintCrowd(bowl, view.colors);
    paintSeats(bowl, view.colors);
    invalidate();
  }).catch(() => {
    if (alive) callbacks.unavailable();
  });

  /* The bowl's sun is behind the far stand, so the end the tifo hangs on sits in its own
     shadow. A soft fill from the pitch side lifts the stand and the seat mosaic without
     touching the roof line. */
  const goalEndFill = new T.DirectionalLight(0xdfe8ff, 0.85);
  goalEndFill.position.set(30, 26, 120);
  scene.add(goalEndFill);

  /* ---------------------------------------------------------------- tifo */
  const seats = bowl.seats;
  const art = new T.TextureLoader().load(ART);
  art.colorSpace = T.SRGBColorSpace;
  art.anisotropy = 4;

  /* The mosaic's design: the artwork the manager saved for that stand, drawn at its own shape.
     Each stand keeps its own, because two stands can carry different prints. Nothing is painted
     behind it: the seats outside the banner keep the stand's own colours, so the print reads as
     a banner lying on the stand instead of a green field over the whole bowl. */
  type Design = { url: string; canvas: HTMLCanvasElement | null; aspect: number };
  const designs = new Map<StadiumSection, Design>();
  function designFor(section: StadiumSection): Design {
    let design = designs.get(section);
    if (!design) { design = { url: "", canvas: null, aspect: 1 }; designs.set(section, design); }
    return design;
  }
  function buildDesign(section: StadiumSection, url: string) {
    const design = designFor(section);
    if (design.url === url && design.canvas) return;
    design.url = url;
    design.canvas = null;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (design.url !== url) return;
      const W = Math.max(64, Math.min(1024, img.width || 1024));
      const H = Math.max(1, Math.round((W * (img.height || 768)) / (img.width || 1024)));
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      // glazed paper colours: stronger than the upload, so the print carries across the ground
      g.filter = "saturate(1.45) contrast(1.15)";
      g.drawImage(img, 0, 0, W, H);
      design.canvas = c;
      design.aspect = W / H;
      paintSheets();
      draw();
    };
    img.src = url;
  }

  /* Each held-up sheet carries its own piece of the print rather than one flat colour: at one
     seat per sheet a flat mosaic is 45 rows of pixels, which loses the character and the lettering.
     With the artwork on the sheets themselves the banner reads as the print he saved, seat by seat,
     and the gaps between the sheets still show the stand. */
  const mosaics = new Map<StadiumSection, T.Mesh>();
  for (const section of SECTIONS) {
    const mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
    /* glossy paper under the floodlights keeps the colours he saved; the small shine differences
       from sheet to sheet are in the vertex colours */
    mat.toneMapped = false;
    mat.vertexColors = true;
    mat.color.setRGB(1.15, 1.15, 1.15);
    const mesh = new T.Mesh(new T.BufferGeometry(), mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    mosaics.set(section, mesh);
  }

  /* The crowd is the model's own: it carries a figure on every seat, so nothing is scattered
     over the bowl from here any more. */

  /* Cloth keeps the approved mockup look: a lit cloth surface, not the game's print curve.
     Cut-out and its board back keep the game's own print materials. */
  const clothMat = new T.MeshStandardMaterial({ map: art, roughness: 0.88, metalness: 0.02, side: T.DoubleSide });
  const boardMat = printMaterial(6, art);
  const boardBackMat = printMaterial(7, art);

  const cloths = new Map<StadiumSection, T.Mesh>();
  const boards = new Map<StadiumSection, T.Mesh>();
  const backs = new Map<StadiumSection, T.Mesh>();

  function rowsOf(section: StadiumSection): CairoRow[] {
    return [...bowl.lowerRows, ...bowl.upperRows];
  }

  /* the bowl's own radius at an angle, which is how an angle becomes metres of stand */
  function standRadius(mid: number) {
    return Math.max(1, (CAIRO_FOOT.a - 1.15) * Math.abs(Math.cos(mid)) + (CAIRO_FOOT.b - 1.15) * Math.abs(Math.sin(mid)));
  }

  /* how a stand is shown right now: the screen can force sheets on every stand, otherwise each
     stand keeps the style and size saved with its own artwork */
  const styleOf = (section: StadiumSection): Style =>
    view.sheets ? "sheets" : ((view.tifos[section]?.style as Style) ?? "cloth");
  const sizeOf = (section: StadiumSection) => clampTifoSize(styleOf(section), view.tifos[section]?.size ?? 1);

  /** the print keeps the artwork's proportions, hung from the foot of the stand */
  function clothGeometry(section: StadiumSection, share: number) {
    const rows = rowsOf(section);
    const keep = Math.max(2, Math.round(rows.length * share));
    const use = rows.slice(0, keep);
    const [a0, a1] = ARC[section];
    const yLo = use[0].y, yHi = use[use.length - 1].y;
    const span = Math.max(0.001, yHi - yLo);
    const mid = (a0 + a1) / 2;
    const radius = Math.max(1, (70 - 1.15) * Math.abs(Math.cos(mid)) + (52 - 1.15) * Math.abs(Math.sin(mid)));
    const aspect = 1672 / 941;
    const half = Math.min((a1 - a0) / 2, (span * aspect) / (2 * radius)) * share;
    const cols = 96;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = 0; r < use.length; r++) {
      const row = use[r];
      for (let c = 0; c <= cols; c++) {
        const t = mid - half + (2 * half * c) / cols;
        pos.push((row.a - 1.15) * Math.cos(t), row.y + 1.12, (row.b - 1.15) * Math.sin(t));
        uv.push(c / cols, (row.y - yLo) / span);
      }
    }
    for (let r = 0; r < use.length - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * (cols + 1) + c;
        idx.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function boardGeometry() {
    const cols = 24;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const u = c / cols, x = u - 0.5;
      pos.push(x, 0, 0, x, 1, 0);
      uv.push(u, 0, u, 1);
    }
    for (let k = 0; k < cols; k++) {
      const a = k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  for (const section of SECTIONS) {
    /* each stand carries its own artwork, so its materials cannot be shared */
    const cloth = new T.Mesh(clothGeometry(section, 1), clothMat.clone());
    cloth.renderOrder = 900;
    cloth.visible = false;
    scene.add(cloth);
    cloths.set(section, cloth);

    const board = new T.Mesh(boardGeometry(), printMaterial(6, art));
    board.renderOrder = 901;
    const back = new T.Mesh(boardGeometry(), printMaterial(7, art));
    back.renderOrder = 899;
    board.visible = back.visible = false;
    scene.add(board, back);
    boards.set(section, board);
    backs.set(section, back);
  }

  /* The stand shows the artwork the manager actually saved for it. Without this the scene drew
     the bundled artwork on every stand, which is the bug he hit: he set one tifo and the green
     print appeared instead. The image is loaded once per URL, the cloth takes it as its map and
     the cut-out runs it through the game's background removal. */
  const artLoaded = new Set<string>();
  function applyArt(section: StadiumSection, url: string) {
    const tag = `${section}:${url}`;
    if (artLoaded.has(tag)) return;
    artLoaded.add(tag);
    const tex = new T.TextureLoader().load(url, () => invalidate());
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    const cloth = cloths.get(section);
    if (cloth) {
      const material = cloth.material as T.MeshStandardMaterial;
      material.map = tex;
      material.needsUpdate = true;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const keyed = cutoutTexture(img);
      if (!keyed) return;
      keyed.texture.colorSpace = T.SRGBColorSpace;
      const board = boards.get(section), back = backs.get(section);
      if (board) (board.material as T.ShaderMaterial).uniforms.surface.value = keyed.texture;
      if (back) (back.material as T.ShaderMaterial).uniforms.surface.value = keyed.texture;
      invalidate();
    };
    img.src = url;
  }

  function sizeCloth(section: StadiumSection, size: number) {
    const cloth = cloths.get(section);
    if (!cloth) return;
    cloth.geometry.dispose();
    cloth.geometry = clothGeometry(section, size);
  }

  function placeBoard(section: StadiumSection, size: number) {
    const board = boards.get(section), back = backs.get(section);
    if (!board || !back) return;
    const aspect = 1672 / 941;
    const [a0, a1] = ARC[section];
    const mid = (a0 + a1) / 2;
    const arc = (a1 - a0) * standRadius(mid);
    const h = Math.min(CAIRO_TOP * 0.78, arc / Math.max(0.2, aspect)) * size;
    const w = h * aspect;
    /* stood just inside the foot of the tier, so the board reads in front of the crowd and the
       sloped face never swallows it */
    const x = (CAIRO_FOOT.a - 6) * Math.cos(mid);
    const z = (CAIRO_FOOT.b - 6) * Math.sin(mid);
    const yaw = section === "goal_end" ? (mid >= 0 ? -Math.PI / 2 : Math.PI / 2) : mid >= 0 ? 0 : Math.PI;
    for (const m of [board, back]) {
      m.scale.set(w, h, 1);
      m.position.set(x, CAIRO_DECKS.lower.yIn + 1.2, z);
      // no z turn: after the yaw it rolls the board in its own plane and the print hangs crooked
      m.rotation.set(0, yaw, 0);
    }
    if (section === "goal_end") back.position.x += 0.45;
    else back.position.z += mid >= 0 ? 0.45 : -0.45;
  }

  /* ------------------------------------------------------- the seat paint */
  /* The print lies on the stand: the seats inside the banner carry the artwork, the seats around
     them keep the stand's own colours, and each stand paints its own print at the size he chose. */
  function paintSheets() {
    for (const section of SECTIONS) {
      const mesh = mosaics.get(section);
      if (!mesh) continue;
      const design = designs.get(section);
      if (!design?.canvas || styleOf(section) !== "sheets") { mesh.visible = false; continue; }
      const rows = rowsOf(section);
      const [a0, a1] = ARC[section];
      const mid = (a0 + a1) / 2;
      const radius = standRadius(mid);
      const banner = sheetBanner(rows, sizeOf(section), (a1 - a0) * radius);
      const use = rows.slice(0, banner.rows);
      const rank = new Map<number, number>();
      use.forEach((row, k) => rank.set(row.y, k));
      const half = banner.width / radius / 2;
      /* how much of the print one seat covers */
      const du = 1 / Math.max(1, Math.round(banner.width / 0.52));
      const dv = 1 / Math.max(1, banner.rows);
      const pos: number[] = [], uv: number[] = [], idx: number[] = [], shine: number[] = [];
      let n = 0;
      for (let i = 0; i < seats.length; i++) {
        const s = seats[i];
        const k = rank.get(s.y);
        if (k === undefined) continue;
        const th = Math.atan2(s.z, s.x);
        if (th < mid - half || th > mid + half) continue;
        const u = (th - (mid - half)) / Math.max(0.0001, 2 * half);
        const v = banner.rows > 1 ? k / (banner.rows - 1) : 0.5;
        /* each sheet covers its seat and the climb to the next row, so no stand shows between
           them, and it is held out in front of the heads so no figure breaks up the print */
        const step = k > 0 ? use[k].y - use[k - 1].y : use.length > 1 ? use[1].y - use[0].y : 0.5;
        const w = 0.55, h = Math.min(1.2, Math.max(0.55, step + 0.2));
        const cx = s.x + Math.sin(s.yaw) * 0.95;
        const cy = s.y + 1.06;
        const cz = s.z + Math.cos(s.yaw) * 0.95;
        const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
        pos.push(cx - rx * w / 2, cy - h / 2, cz - rz * w / 2);
        pos.push(cx + rx * w / 2, cy - h / 2, cz + rz * w / 2);
        pos.push(cx + rx * w / 2, cy + h / 2, cz + rz * w / 2);
        pos.push(cx - rx * w / 2, cy + h / 2, cz - rz * w / 2);
        const u0 = Math.max(0, u - du / 2), u1 = Math.min(1, u + du / 2);
        const v0 = Math.max(0, v - dv / 2), v1 = Math.min(1, v + dv / 2);
        uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
        const gloss = 0.92 + ((i * 29) % 9) * 0.02, top = gloss * 1.08;
        shine.push(gloss, gloss, gloss, gloss, gloss, gloss, top, top, top, top, top, top);
        const b = n * 4;
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        n++;
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new T.Float32BufferAttribute(shine, 3));
      g.setIndex(idx);
      mesh.geometry.dispose();
      mesh.geometry = g;
      const mat = mesh.material as T.MeshBasicMaterial;
      if (mat.userData.canvas !== design.canvas) {
        mat.userData.canvas = design.canvas;
        const tex = new T.CanvasTexture(design.canvas);
        tex.colorSpace = T.SRGBColorSpace;
        tex.anisotropy = 4;
        mat.map?.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
      }
      mesh.visible = n > 0;
    }
  }

  /* -------------------------------------------------------------- camera */
  let view: View = { colors: ["#178958", "#ffffff"], tifos: {}, focus: null };
  let shot = DEFAULT_SHOT.slice() as [number, number, number, number, number, number];
  let cinemaMs: number | null = null;
  let angle = Math.atan2(shot[2], shot[0]);
  let altitude = shot[1];
  let radius = Math.hypot(shot[0], shot[2]);
  const aim = new T.Vector3(shot[3], shot[4], shot[5]);
  /* which stand the base shot is framed on, so a size or style change does not re-seat the camera */
  let framedOn: StadiumSection | null = null;

  /* Standing this close filled the frame with one stand and cropped the roof and both ends. The
     screen shows the whole ground instead: the eye sits back and up from the stand he picked, and
     a phone, which crops the sides, stands further back again and opens its lens. */
  const PULL = 2.2;
  const LIFT = 1.6;
  const PULL_PORTRAIT = 1.18;
  const LIFT_PORTRAIT = 1.3;
  /* a phone is tall and narrow, so it aims a little lower and keeps the empty sky out of the top */
  const AIM_DROP_PORTRAIT = 0.1;

  /* The screen holds still. Nothing drifts while he looks at one stand: the camera sits on the
     shot for that stand until he picks another one. Then it travels there once - a single eased
     move from wherever it is, which after a drag is where he left it - and stops again. Picking
     the stand it is already framed on moves nothing at all. */
  const TAU = Math.PI * 2;
  const reducedMotion = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  type Pose = { angle: number; altitude: number; radius: number; aim: [number, number, number] };
  const poseOf = (s: number[]): Pose => ({
    angle: Math.atan2(s[2], s[0]),
    altitude: s[1],
    radius: Math.hypot(s[0], s[2]),
    aim: [s[3], s[4], s[5]],
  });
  const here = (): Pose => ({ angle, altitude, radius, aim: [aim.x, aim.y, aim.z] });
  const seatAt = (p: Pose) => {
    angle = p.angle;
    altitude = p.altitude;
    radius = p.radius;
    aim.set(p.aim[0], p.aim[1], p.aim[2]);
  };
  const MOVE_MS = 1100;
  let glide: { from: Pose; to: Pose; start: number } | null = null;
  let seated = false;
  function travel(to: Pose) {
    const from = here();
    /* the shortest way round the bowl, so a stand behind him does not swing the long way */
    let d = to.angle - from.angle;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    to.angle = from.angle + d;
    /* the first shot is where it opens, not a move, and a screen asked to reduce motion just cuts */
    if (!seated || reducedMotion) {
      seated = true;
      glide = null;
      seatAt(to);
      invalidate();
      return;
    }
    /* the clock starts on the first frame drawn after the switch, not now: changing stand rebuilds
       the prints and can hold the thread for a moment, and the move should not be spent before it
       is ever on screen */
    glide = { from, to, start: 0 };
    invalidate();
  }

  let request = 0;
  const invalidate = () => {
    if (!request && alive) request = requestAnimationFrame(draw);
  };

  function draw() {
    request = 0;
    if (!alive) return;
    const w = host.clientWidth || 640, h = host.clientHeight || 360;
    if (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    /* a portrait screen has no room either side of the goal end, so it looks level at the
       stand instead of up over the roof, which is what the fixed shot did on a phone */
    const portrait = w < h;
    if (cinemaMs !== null) {
      /* the match entrance's beats, framed on this bowl */
      const s = cairoShot(cinemaMs, portrait);
      camera.fov = s.fov;
      camera.aspect = w / h;
      camera.position.set(s.eye[0], s.eye[1], s.eye[2]);
      camera.lookAt(new T.Vector3(s.look[0], s.look[1], s.look[2]));
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      if (!ready && modelReady) {
        ready = true;
        callbacks.ready();
      }
      return;
    }
    /* one eased move at a time: the camera travels to the stand he just picked, then holds */
    if (glide) {
      if (!glide.start) glide.start = performance.now();
      const t = Math.min(1, (performance.now() - glide.start) / MOVE_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const mix = (a0: number, a1: number) => a0 + (a1 - a0) * e;
      angle = mix(glide.from.angle, glide.to.angle);
      altitude = mix(glide.from.altitude, glide.to.altitude);
      radius = mix(glide.from.radius, glide.to.radius);
      aim.set(
        mix(glide.from.aim[0], glide.to.aim[0]),
        mix(glide.from.aim[1], glide.to.aim[1]),
        mix(glide.from.aim[2], glide.to.aim[2]),
      );
      if (t >= 1) glide = null;
    }
    const r = radius * PULL * (portrait ? PULL_PORTRAIT : 1);
    const y = altitude * LIFT * (portrait ? LIFT_PORTRAIT : 1);
    const drop = portrait ? CAIRO_TOP * AIM_DROP_PORTRAIT : 0;
    camera.fov = portrait ? 92 : 56;
    camera.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    camera.lookAt(aim.x, aim.y - drop, aim.z);
    camera.updateProjectionMatrix();
    try {
      renderer.render(scene, camera);
    } catch {
      callbacks.unavailable();
      return;
    }
    /* frames run only while the camera is moving; the entrance's beats take it over when they run */
    if (glide && cinemaMs === null) request = requestAnimationFrame(draw);
    if (!ready && modelReady) {
      ready = true;
      callbacks.ready();
    }
  }

  const onResize = () => invalidate();
  window.addEventListener("resize", onResize);

  /* drag to orbit, like the display screen */
  let drag: { id: number; x: number; y: number } | null = null;
  const down = (e: PointerEvent) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    /* his hand takes the camera off the move */
    glide = null;
    host.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    angle -= dx * 0.005;
    altitude = Math.max(3, Math.min(90, altitude + dy * 0.08));
    glide = null;
    invalidate();
  };
  const up = (e: PointerEvent) => {
    if (drag?.id === e.pointerId) drag = null;
  };
  host.addEventListener("pointerdown", down);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerup", up);
  host.addEventListener("pointercancel", up);

  invalidate();

  return {
    update(next: View) {
      view = next;
      /* the crowd wears the club's colours, taken from the club's own record in the game */
      paintCrowd(bowl, next.colors);
      paintSeats(bowl, next.colors);
      const focus = next.focus;
      /* re-frame only when he moves to another stand: changing a size or a style repaints the
         print, it does not move the camera */
      if (focus !== framedOn) {
        framedOn = focus;
        const s = focus ? SHOT[focus] : DEFAULT_SHOT;
        shot = s.slice() as typeof shot;
        travel(poseOf(s));
      }

      for (const section of SECTIONS) {
        const art2 = next.tifos[section];
        const style: Style = next.sheets ? "sheets" : ((art2?.style as Style) ?? "cloth");
        const size = clampTifoSize(style, art2?.size ?? 1);
        const cloth = cloths.get(section), board = boards.get(section), back = backs.get(section);
        if (!art2) {
          if (cloth) cloth.visible = false;
          if (board) board.visible = false;
          if (back) back.visible = false;
          continue;
        }
        if (art2?.imageUrl) applyArt(section, art2.imageUrl);
        if (style === "sheets") {
          if (art2?.imageUrl) buildDesign(section, art2.imageUrl);
        }
        if (cloth) {
          if (style === "cloth") sizeCloth(section, size);
          cloth.visible = style === "cloth";
        }
        if (board && back) {
          placeBoard(section, size);
          board.visible = back.visible = style === "cutout";
        }
      }
      paintSheets();
      invalidate();
    },
    /* the entrance's director: a frame at a given point in the match sequence */
    cinematicFrame(ms: number) {
      cinemaMs = ms;
      draw();
    },
    /* one frame at a fixed size, for the round's recap picture */
    async grab(section?: StadiumSection, width = 1440, height = 960): Promise<Blob | null> {
      if (!alive) return null;
      const s = section ? SHOT[section] : shot;
      const prev = { w: host.clientWidth, h: host.clientHeight };
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.fov = 58;
      camera.position.set(Math.cos(Math.atan2(s[2], s[0])) * Math.hypot(s[0], s[2]), s[1], Math.sin(Math.atan2(s[2], s[0])) * Math.hypot(s[0], s[2]));
      camera.lookAt(new T.Vector3(s[3], s[4], s[5]));
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const blob = await new Promise<Blob | null>((resolve) => {
        if (typeof renderer.domElement.toBlob !== "function") return resolve(null);
        renderer.domElement.toBlob((b) => resolve(b), "image/webp", 0.82);
      });
      renderer.setSize(prev.w || 640, prev.h || 360, false);
      invalidate();
      return blob;
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(request);
      window.removeEventListener("resize", onResize);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
      scene.traverse((o) => {
        const m = o as unknown as { geometry?: { dispose(): void }; material?: unknown };
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats as { dispose(): void }[]) mat.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
