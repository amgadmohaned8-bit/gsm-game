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
    void imgAspect;

    if (style === "sheets") {
      const cols = Math.max(8, Math.round(blockW / SHEET_W));
      for (let ri = 0; ri < usedRows; ri++) {
        const row = ALL_ROWS[firstRow + ri];
        const yb = row.y + 0.42;
        const yt = yb + SHEET_H;
        const v0 = (yb - yb0) / blockH;
        const v1 = (yt - yb0) / blockH;
        for (let c = 0; c < cols; c++) {
          const t0 = left + (tauSpan * c) / cols;
          const t1 = left + (tauSpan * (c + 1)) / cols;
          const gap = (t1 - t0) * 0.14;
          const p0 = onRing(row.d - 0.55, t0 + gap * 0.5);
          const p1 = onRing(row.d - 0.55, t1 - gap * 0.5);
          quad(pos, uv, idx, [p0.x, yb, p0.z], [p1.x, yb, p1.z], [p1.x, yt, p1.z], [p0.x, yt, p0.z],
            (t0 + gap * 0.5 - left) / tauSpan, v0, (t1 - gap * 0.5 - left) / tauSpan, v1);
        }
      }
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
      /* a cut-out print is a run of boards: each panel stands off the terrace, with a seam
         between panels and real thickness on its edges, so it reads as a 3D tifo */
      const steps = Math.max(10, Math.round(blockW / 1.7));
      const lift = 1.9;
      const depth = 0.5;
      const seam = 0.18 * (tauSpan / blockW); // a gap each side of a board
      for (let ri = 0; ri < usedRows; ri++) {
        const row = ALL_ROWS[firstRow + ri];
        const next = ALL_ROWS[Math.min(ALL_ROWS.length - 1, firstRow + ri + 1)];
        const yb = Math.max(yb0, row.y + 0.42);
        const yt = ri === usedRows - 1 ? yTop : Math.max(yb + 0.2, next.y + 0.42);
        const gb = Math.min(0.18, (yt - yb) * 0.08);
        const q0 = yb + gb;
        const q1 = yt - gb;
        const uOf = (t: number) => (t - left) / tauSpan;
        const vOf = (y: number) => (y - yb0) / blockH;
        for (let i = 0; i < steps; i++) {
          const t0 = left + (tauSpan * i) / steps + seam;
          const t1 = left + (tauSpan * (i + 1)) / steps - seam;
          const f0 = onRing(row.d - lift, t0);
          const f1 = onRing(row.d - lift, t1);
          const k0 = onRing(row.d - lift + depth, t0);
          const k1 = onRing(row.d - lift + depth, t1);
          quad(pos, uv, idx, [f0.x, q0, f0.z], [f1.x, q0, f1.z], [f1.x, q1, f1.z], [f0.x, q1, f0.z],
            uOf(t0), vOf(q0), uOf(t1), vOf(q1));
          /* top edge, then the two vertical edges of the board */
          quad(ePos, eUv, eIdx, [f0.x, q1, f0.z], [f1.x, q1, f1.z], [k1.x, q1, k1.z], [k0.x, q1, k0.z],
            uOf(t0), vOf(q1), uOf(t1), vOf(q1));
          quad(ePos, eUv, eIdx, [f0.x, q0, f0.z], [f0.x, q1, f0.z], [k0.x, q1, k0.z], [k0.x, q0, k0.z],
            uOf(t0), vOf(q0), uOf(t0), vOf(q1));
          quad(ePos, eUv, eIdx, [f1.x, q1, f1.z], [f1.x, q0, f1.z], [k1.x, q0, k1.z], [k1.x, q1, k1.z],
            uOf(t1), vOf(q1), uOf(t1), vOf(q0));
        }
      }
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
        transparent: style === "cutout",
        alphaTest: style === "cutout" ? 0.35 : 0,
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
