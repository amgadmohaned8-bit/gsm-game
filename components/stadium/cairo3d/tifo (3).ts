import * as THREE from "three";
import { BASE, DIM } from "./constants";
import { capsulePoint } from "./geometry";

/* The tifo on the new bowl.
   The screen lets the manager put a print on a stand - a cloth over the seats, a cut-out board
   standing on the terrace, or sheets held up seat by seat - and this draws all three on the
   procedural bowl, on the same rows the crowd sits in. The print is the club's own picture; the
   stand it lands on is the one he picked. */

export type TifoSection = "goal_end" | "left_sideline" | "right_sideline";
export type TifoStyle = "cloth" | "cutout" | "sheets";

/* Where each stand sits on the capsule ring: tau runs 0..1 east straight, south arc, west
   straight, north arc (see geometry.ts). The goal end is the south arc behind a goal, the two
   long stands are the straights. */
const STANDS: Record<TifoSection, { mid: number; half: number }> = {
  goal_end: { mid: 0.375, half: 0.078 },
  left_sideline: { mid: 0.125, half: 0.082 },
  right_sideline: { mid: 0.625, half: 0.082 },
};

/* A sheet is what a supporter holds up: A4-ish, and never stretched. The picture keeps its own
   proportions because the grid of sheets is built to the picture's shape, one sheet per seat. */
const SHEET_W = 0.52;
const SHEET_H = 0.7;


/* A soft shadow that fades away from the board, painted on the terrace under it. */
function shadowTexture(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = 4;
  cv.height = 64;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.65, "rgba(0,0,0,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0.62)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 64);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* The manager's picture read as a small grid of colours: what each hand-held card shows.
   A card's colour comes from the part of the picture it covers, so the lettering is built out
   of the cards themselves instead of being printed on one sheet. */
type Card = [number, number, number, number];
function colourGrid(image: HTMLImageElement, side: number): (u: number, v: number) => Card | null {
  const cv = document.createElement("canvas");
  cv.width = side;
  cv.height = side;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const none = () => null as Card | null;
  if (!ctx) return none;
  ctx.clearRect(0, 0, side, side);
  ctx.drawImage(image, 0, 0, side, side);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, side, side).data;
  } catch {
    return none;
  }
  return (u: number, v: number) => {
    const x = Math.min(side - 1, Math.max(0, Math.round(u * (side - 1))));
    const y = Math.min(side - 1, Math.max(0, Math.round((1 - v) * (side - 1))));
    const i = (y * side + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3] / 255] as Card;
  };
}

/* A steady per-card wobble, so no two cards in the pattern carry exactly the same shade. */
function cardShade(ri: number, ci: number): number {
  let h = (ri * 73856093) ^ (ci * 19349663);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h >>> 8) % 1000) / 1000;
}

type Row = { d: number; y: number };

/* The lower tier's rows, from the same numbers the bowl and the crowd are built from. */
function lowerRows(): Row[] {
  const rows: Row[] = [];
  let d = 0;
  for (let r = 0; r < DIM.lowerRows; r++) {
    d += DIM.lowerTread;
    rows.push({ d, y: DIM.lowerY + r * DIM.lowerRiser });
    if (DIM.lowerCrossRows.includes(r)) d += DIM.crossAisle;
  }
  return rows;
}

const ROWS = lowerRows();

/* The upper tier, so a print can run from the bottom row of the stand to the top one. */
function upperRows(): Row[] {
  const rows: Row[] = [];
  let d = DIM.upperFrontD;
  for (let r = 0; r < DIM.upperRows; r++) {
    d += DIM.upperTread;
    rows.push({ d, y: DIM.upperY + r * DIM.upperRiser });
    if (r === DIM.upperCrossRow) d += DIM.crossAisle;
  }
  return rows;
}

const ALL_ROWS = [...ROWS, ...upperRows()];

/** Point on the stand at radial offset d and ring parameter tau. */
function onRing(d: number, tau: number): { x: number; z: number; nx: number; nz: number } {
  const p = capsulePoint(BASE.W + d, BASE.L + d, tau);
  return { x: p.x, z: p.z, nx: p.nx, nz: p.nz };
}

/** How wide the print is in metres, and how many rows it climbs, for the size he chose. */
function extent(section: TifoSection, size: number) {
  const stand = STANDS[section];
  const clamp = Math.max(0.5, Math.min(1, size));
  const widthFrac = 0.8 + 0.2 * clamp;
  const rows = Math.round(9 + 9 * clamp);
  const mid = ROWS.length >> 1;
  const r0 = Math.max(2, mid - (rows >> 1));
  return { half: stand.half * widthFrac, mid: stand.mid, r0, rows };
}

/** A quad between four corners, with its own uvs. */
function quad(
  pos: number[], uv: number[], idx: number[],
  a: [number, number, number], b: [number, number, number],
  c: [number, number, number], d: [number, number, number],
  u0: number, v0: number, u1: number, v1: number
) {
  const n = pos.length / 3;
  pos.push(...a, ...b, ...c, ...d);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
}

/* The print is fitted into the panel without stretching it: the panel keeps the picture's own
   proportions, cropping the sides when the stand is wider than the art. */
function fitUV(panelW: number, panelH: number, imgW: number, imgH: number) {
  const panelAspect = panelW / Math.max(0.001, panelH);
  const imgAspect = imgW / Math.max(1, imgH);
  if (imgAspect > panelAspect) {
    const k = panelAspect / imgAspect;
    return { u0: (1 - k) / 2, u1: 1 - (1 - k) / 2, v0: 0, v1: 1 };
  }
  const k = imgAspect / panelAspect;
  return { u0: 0, u1: 1, v0: (1 - k) / 2, v1: 1 - (1 - k) / 2 };
}

/** Where a print hangs on the ring: the span of the stand it covers and the rows it climbs. */
export function printFootprint(section: TifoSection, size: number): { tau0: number; tau1: number; y0: number; y1: number } {
  const { mid, half } = extent(section, size);
  const firstRow = 1;
  const usedRows = ALL_ROWS.length - 1 - firstRow;
  const y0 = ALL_ROWS[firstRow].y;
  const y1 = ALL_ROWS[firstRow + usedRows - 1].y + SHEET_H;
  return { tau0: mid - half, tau1: mid + half, y0, y1 };
}

export class TifoLayer {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.MeshBasicMaterial>();
  private specs = new Map<TifoSection, { style: TifoStyle; size: number }>();
  private boxes = new Map<TifoSection, THREE.Box3>();

  constructor() {
    this.group.name = "tifos";
  }

  /** Draws one stand's print, or clears it when there is none. */
  set(section: TifoSection, spec: { style: TifoStyle; size: number; image: HTMLImageElement | null } | null) {
    const old = this.group.getObjectByName(section);
    if (old) {
      this.group.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
    }
    if (!spec?.image) {
      this.specs.delete(section);
      this.boxes.delete(section);
      return;
    }
    this.specs.set(section, { style: spec.style, size: spec.size });
    const built = this.build(section, spec.style, spec.size, spec.image);
    if (built) this.group.add(built);
  }

  /** The space each hanging print fills, so the crowd standing in it can be cleared. */
  footprints(): THREE.Box3[] {
    const out: THREE.Box3[] = [];
    for (const [section, spec] of this.specs) {
      if (spec.style === "sheets") continue; // a sheet is held by the spectator in that seat
      const box = this.boxes.get(section);
      if (box) out.push(box);
    }
    return out;
  }

  clear() {
    this.specs.clear();
    this.boxes.clear();
    for (const child of [...this.group.children]) this.group.remove(child);
  }

  private build(section: TifoSection, style: TifoStyle, size: number, image: HTMLImageElement): THREE.Object3D | null {
    const { mid, half } = extent(section, size);
    const tex = new THREE.Texture(image);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    /* a cut-out board has a thickness: its edges are their own faces, shaded darker than the
       face, so the print stands off the terrace the way a real board does */
    const ePos: number[] = [];
    const eUv: number[] = [];
    const eIdx: number[] = [];

    const imgAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
    const firstRow = 1;
    const usedRows = ALL_ROWS.length - 1 - firstRow;
    const yb0 = ALL_ROWS[firstRow].y + 0.42;
    const yTop = ALL_ROWS[firstRow + usedRows - 1].y + 0.42 + SHEET_H;
    const blockH = Math.max(1.4, yTop - yb0);
    const tauSpan = 2 * half;
    const blockW = tauSpan * Math.PI * BASE.W;
    /* One print, no repeats: it fills the stand from the first row to the last and from one end
       of it to the other. */
    const left = mid - half;
    tex.wrapS = THREE.ClampToEdgeWrapping;

    if (style === "sheets") {
      /* The stand covered in hand-held cards. Every seat holds one square, its colour read from
         the manager's picture, so the lettering is built out of the cards and not printed on a
         sheet: a seam between neighbouring cards, each card its own shade, empty seats where the
         picture runs out, and the odd card left down so the edge of the pattern is ragged. */
      const grid = colourGrid(image, 96);
      const cols = Math.max(18, Math.round(blockW / SHEET_W));
      const colours: number[] = [];
      for (let ri = 0; ri < usedRows; ri++) {
        const row = ALL_ROWS[firstRow + ri];
        const yb = row.y + 0.42;
        const yt = yb + SHEET_H;
        const v = 1 - (ri + 0.5) / usedRows;
        for (let ci = 0; ci < cols; ci++) {
          const card = grid((ci + 0.5) / cols, v);
          if (!card || card[3] < 0.35) continue;
          const n = cardShade(ri, ci);
          if (n < 0.07) continue;
          const k = 0.88 + n * 0.24;
          const r = Math.min(1, (card[0] / 255) * k);
          const g = Math.min(1, (card[1] / 255) * k);
          const b = Math.min(1, (card[2] / 255) * k);
          const t0 = left + (tauSpan * ci) / cols;
          const t1 = left + (tauSpan * (ci + 1)) / cols;
          const gap = (t1 - t0) * 0.13;
          const p0 = onRing(row.d - 0.55, t0 + gap * 0.5);
          const p1 = onRing(row.d - 0.55, t1 - gap * 0.5);
          quad(pos, uv, idx, [p0.x, yb, p0.z], [p1.x, yb, p1.z], [p1.x, yt, p1.z], [p0.x, yt, p0.z],
            (t0 + gap * 0.5 - left) / tauSpan, 0, (t1 - gap * 0.5 - left) / tauSpan, 1);
          for (let n4 = 0; n4 < 4; n4++) colours.push(r, g, b);
        }
      }
      const holder = new THREE.Group();
      holder.name = section;
      if (idx.length) {
        const cg = new THREE.BufferGeometry();
        cg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        cg.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
        cg.setIndex(idx);
        const ckey = `${section}:sheets:cards`;
        let cmat = this.materials.get(ckey);
        if (!cmat) {
          cmat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
          this.materials.set(ckey, cmat);
        }
        const cards = new THREE.Mesh(cg, cmat);
        cards.frustumCulled = false;
        holder.add(cards);
      }
      /* The printed banner that hangs on the facade above the stand, kept apart from the cards. */
      const topRow = ALL_ROWS[firstRow + usedRows - 1];
      const bannerH = Math.max(1.2, SHEET_H * 1.8);
      const bannerHalf = Math.min(half * 0.62, (blockW * 0.5) / (Math.PI * BASE.W));
      const bannerY = topRow.y + 0.42 + SHEET_H + 1.1;
      const b0 = onRing(topRow.d - 0.3, mid - bannerHalf);
      const b1 = onRing(topRow.d - 0.3, mid + bannerHalf);
      const bp: number[] = [], bu: number[] = [], bi: number[] = [];
      quad(bp, bu, bi, [b0.x, bannerY, b0.z], [b1.x, bannerY, b1.z], [b1.x, bannerY + bannerH, b1.z], [b0.x, bannerY + bannerH, b0.z], 0, 0, 1, 1);
      const bg = new THREE.BufferGeometry();
      bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3));
      bg.setAttribute("uv", new THREE.Float32BufferAttribute(bu, 2));
      bg.setIndex(bi);
      const bkey = `${section}:sheets:banner`;
      let bmat = this.materials.get(bkey);
      if (!bmat) {
        bmat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
        this.materials.set(bkey, bmat);
      } else {
        bmat.map = tex;
        bmat.needsUpdate = true;
      }
      const banner = new THREE.Mesh(bg, bmat);
      banner.frustumCulled = false;
      holder.add(banner);
      return holder;
    } else if (style === "cloth") {
      /* One piece of fabric. The cloth is a single sheet draped down the stand: its profile runs
         from the first row to the last without a break, and the mesh shares every vertex between
         neighbouring strips, so there is no seam, no gap and no panel division anywhere on it. */
      const steps = 96;
      const lift = 1.15;
      const prof: { d: number; y: number }[] = [];
      for (let ri = 0; ri <= usedRows; ri++) {
        const row = ALL_ROWS[Math.min(ALL_ROWS.length - 1, firstRow + ri)];
        prof.push({ d: row.d - lift, y: ri === usedRows ? yTop : Math.max(yb0, row.y + 0.42) });
      }
      const vOf = (y: number) => (y - yb0) / blockH;
      for (let pi = 0; pi < prof.length - 1; pi++) {
        const a = prof[pi];
        const b = prof[pi + 1];
        for (let i = 0; i < steps; i++) {
          const t0 = left + (tauSpan * i) / steps;
          const t1 = left + (tauSpan * (i + 1)) / steps;
          const b0 = onRing(a.d, t0);
          const b1 = onRing(a.d, t1);
          const c0 = onRing(b.d, t0);
          const c1 = onRing(b.d, t1);
          quad(pos, uv, idx, [b0.x, a.y, b0.z], [b1.x, a.y, b1.z], [c1.x, b.y, c1.z], [c0.x, b.y, c0.z],
            (t0 - left) / tauSpan, vOf(a.y), (t1 - left) / tauSpan, vOf(b.y));
        }
      }
    } else {
      /* A cut-out print stands at the track, in front of the stand: one straight board, its foot on
         the ground, leaning back a little, with a shadow on the ground under it. The picture keeps
         its own transparency - nothing is painted behind it - so the figures are the tifo and the
         stand shows through the gaps. */
      const steps = 48;
      const vSegs = 6;
      const lean = Math.tan((8 * Math.PI) / 180);
      /* It sits on the bottom rows behind the goal, not up in the middle of the stand: its foot is
         on the first row and the print rises from there. */
      const baseRow = ALL_ROWS[Math.min(ALL_ROWS.length - 1, firstRow + 3)];
      const yB = baseRow.y + 0.5;
      const dB = baseRow.d - 1.1;
      /* A medium print standing on the lower rows: seven metres tall, so its foot clears the front
         rail and the advertising boards and it reads from the pitch, and as wide as its own picture
         makes it, so the figures are never stretched out of shape. */
      /* A picture that has not decoded yet has no width; fall back to a sensible shape instead of
         letting the whole board collapse to nothing. */
      const aspect = imgAspect > 0.01 ? Math.min(4, Math.max(0.35, imgAspect)) : 0.7;
      /* tau is a share of the whole ring, so a width in metres only becomes a tau span through the
         ring's own arc length at this row. On the goal end that is a semicircle of radius
         BASE.W + dB, which is 4*PI*R metres for the whole turn of tau. Using the ring's radius
         instead of its circumference made every board come out almost three times too wide. */
      const ringR = BASE.W + dB;
      const metresPerTau = 4 * Math.PI * ringR;
      const standW = tauSpan * metresPerTau;
      const H = Math.min(8, Math.max(5, (yTop - yB) * 0.42));
      const boardW = Math.min(standW * 0.55, H * aspect);
      const fit = fitUV(boardW, H, image.naturalWidth, image.naturalHeight);
      const boardTau = boardW / metresPerTau;
      const tB0 = left + (tauSpan - boardTau) / 2;
      const a0 = onRing(dB, tB0);
      const a1 = onRing(dB, tB0 + boardTau);
      const nm = onRing(dB, mid);
      const holder = new THREE.Group();
      holder.name = section;
      const gp: number[] = [];
      const gu: number[] = [];
      const gi: number[] = [];
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps;
        const f1 = (i + 1) / steps;
        const x0 = a0.x + (a1.x - a0.x) * f0;
        const z0 = a0.z + (a1.z - a0.z) * f0;
        const x1 = a0.x + (a1.x - a0.x) * f1;
        const z1 = a0.z + (a1.z - a0.z) * f1;
        for (let j = 0; j < vSegs; j++) {
          const g0 = j / vSegs;
          const g1 = (j + 1) / vSegs;
          const p0 = H * g0 * lean;
          const p1 = H * g1 * lean;
          const y0 = yB + H * g0;
          const y1 = yB + H * g1;
          quad(gp, gu, gi,
            [x0 + nm.nx * p0, y0, z0 + nm.nz * p0],
            [x1 + nm.nx * p0, y0, z1 + nm.nz * p0],
            [x1 + nm.nx * p1, y1, z1 + nm.nz * p1],
            [x0 + nm.nx * p1, y1, z0 + nm.nz * p1],
            fit.u0 + (fit.u1 - fit.u0) * f0, fit.v0 + (fit.v1 - fit.v0) * g0,
            fit.u0 + (fit.u1 - fit.u0) * f1, fit.v0 + (fit.v1 - fit.v0) * g1);
        }
      }
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3));
      g2.setAttribute("uv", new THREE.Float32BufferAttribute(gu, 2));
      g2.setIndex(gi);
      const m2 = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color(1.32, 1.32, 1.32),
        side: THREE.DoubleSide,
        transparent: true,
        alphaTest: 0.5,
        toneMapped: false,
      });
      const mesh2 = new THREE.Mesh(g2, m2);
      mesh2.frustumCulled = false;
      holder.add(mesh2);
      /* the shadow on the ground, running out from the foot of the board */
      const sp: number[] = [];
      const su: number[] = [];
      const si: number[] = [];
      const sDepth = Math.max(1.2, H * 0.1);
      const b0p = onRing(dB - sDepth, tB0);
      const b1p = onRing(dB - sDepth, tB0 + boardTau);
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps;
        const f1 = (i + 1) / steps;
        const y = yB + 0.06;
        quad(sp, su, si,
          [b0p.x + (b1p.x - b0p.x) * f0, y, b0p.z + (b1p.z - b0p.z) * f0],
          [b0p.x + (b1p.x - b0p.x) * f1, y, b0p.z + (b1p.z - b0p.z) * f1],
          [a0.x + (a1.x - a0.x) * f1, y, a0.z + (a1.z - a0.z) * f1],
          [a0.x + (a1.x - a0.x) * f0, y, a0.z + (a1.z - a0.z) * f0],
          0, 0, 1, 1);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
      sg.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2));
      sg.setIndex(si);
      const shadow = new THREE.Mesh(
        sg,
        new THREE.MeshBasicMaterial({
          map: shadowTexture(),
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
      );
      shadow.frustumCulled = false;
      holder.add(shadow);
      return holder;
    }

    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeBoundingBox();
    if (g.boundingBox) this.boxes.set(section, g.boundingBox.clone().expandByScalar(1.2));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const key = `${section}:${style}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        /* The print is lit by nothing: it carries the club's own picture, and a night bowl has to
           show it as bright as it was uploaded, not as a dark patch on the stand. */
        color: new THREE.Color(1.32, 1.32, 1.32),
        side: THREE.DoubleSide,
        transparent: false,
        alphaTest: 0,
        toneMapped: false,
      });
      this.materials.set(key, mat);
    } else {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    const holder = new THREE.Group();
    holder.name = section;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    holder.add(mesh);
    if (eIdx.length) {
      const eg = new THREE.BufferGeometry();
      eg.setAttribute("position", new THREE.Float32BufferAttribute(ePos, 3));
      eg.setAttribute("uv", new THREE.Float32BufferAttribute(eUv, 2));
      eg.setIndex(eIdx);
      eg.computeVertexNormals();
      const ekey = `${section}:${style}:edge`;
      let emat = this.materials.get(ekey);
      if (!emat) {
        emat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.5, 0.5, 0.5), side: THREE.DoubleSide, toneMapped: false });
        this.materials.set(ekey, emat);
      } else {
        emat.map = tex;
        emat.needsUpdate = true;
      }
      const edge = new THREE.Mesh(eg, emat);
      edge.frustumCulled = false;
      holder.add(edge);
    }
    return holder;
  }
}
