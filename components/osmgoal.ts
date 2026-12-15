/**
 * The goal behind an OSM-style match screen: a 2D goal with a real net that
 * moves, and a ball that is animated along a computed path.
 *
 * Everything is drawn on one canvas that sits over the pitch drawn by CSS, so
 * the canvas only carries the goal frame, the net and the ball. The net is a
 * small spring grid: a shot pushes the points around the point it hits, they
 * swing back on their own, and the shape of the ripple depends on where the
 * ball landed. Nothing here is an image, so a shot never "disappears".
 */

export type ShotSide = "home" | "away";

export type Shot = {
  /** true: the ball crosses the line and hits the net. false: it misses the frame */
  goal: boolean;
  /** which side is shooting: decides the corner the ball comes from */
  side: ShotSide;
  /** -1 .. 1 across the goal mouth, 0 is the middle */
  aim: number;
  /** 0 (on the ground) .. 1 (just under the bar) */
  height: number;
  /** 0.6 soft .. 1.4 hard, changes the speed and the size of the ripple */
  power: number;
  /** where a miss ends: "wide", "over" or "post" */
  miss?: "wide" | "over" | "post";
};

type Pt = { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; bx: number; by: number };

const COLS = 12;
const ROWS = 7;
const DAMP = 0.9;
const SPRING = 0.14;

export class GoalScene {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;

  // goal geometry, in CSS pixels
  private goalX = 0;
  private goalY = 0;
  private goalW = 0;
  private goalH = 0;
  private backX = 0;
  private backY = 0;
  private backW = 0;
  private backH = 0;

  private net: Pt[] = [];
  private ball: { x: number; y: number; r: number; live: boolean } = { x: 0, y: 0, r: 8, live: false };
  private trail: { x: number; y: number; r: number }[] = [];
  private settleAt: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    this.ctx = ctx;
    this.resize();
    this.loop();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(240, rect.width);
    this.h = Math.max(180, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // a goal seen from the pitch: mouth wide, back panel smaller, ground low
    this.goalW = Math.min(this.w * 0.72, this.h * 1.28);
    this.goalH = this.goalW * 0.4;
    this.goalX = (this.w - this.goalW) / 2;
    this.goalY = Math.min(this.h * 0.86, this.h * 0.5 + this.goalH * 0.62) - this.goalH;
    this.backW = this.goalW * 0.82;
    this.backH = this.goalH * 0.78;
    this.backX = this.goalX + (this.goalW - this.backW) / 2;
    this.backY = this.goalY + (this.goalH - this.backH) * 0.55;

    this.buildNet();
    this.resetBall();
  }

  private buildNet() {
    const pts: Pt[] = [];
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const rx = this.backX + (this.backW * c) / COLS;
        const ry = this.backY + (this.backH * r) / ROWS;
        // the direction "away from the camera" for this point: toward the middle of the goal, slightly down
        const cx = this.w / 2;
        const cy = this.goalY + this.goalH * 0.62;
        const dx = cx - rx;
        const dy = cy - ry;
        const len = Math.hypot(dx, dy) || 1;
        pts.push({ x: rx, y: ry, z: 0, vx: 0, vy: 0, vz: 0, rx, ry, bx: dx / len, by: dy / len });
      }
    }
    this.net = pts;
  }

  private resetBall() {
    this.ball = { x: this.w / 2, y: this.h * 0.94, r: Math.max(5, this.goalW * 0.026), live: false };
    this.trail = [];
    this.settleAt = null;
    for (const p of this.net) {
      p.x = p.rx;
      p.y = p.ry;
      p.z = 0;
      p.vx = p.vy = p.vz = 0;
    }
  }

  /** the point on the net a shot lands on, in net coordinates */
  private netPoint(shot: Shot): { x: number; y: number } {
    const inner = 0.86;
    const x = this.backX + this.backW * (0.5 + (shot.aim * inner) / 2);
    const y = this.backY + this.backH * (1 - 0.12 - Math.min(1, Math.max(0, shot.height)) * 0.8);
    return { x, y };
  }

  /** where the ball crosses the goal line: inside the frame for a goal, outside it for a miss */
  private linePoint(shot: Shot): { x: number; y: number } {
    const inner = 0.9;
    if (shot.goal) {
      return {
        x: this.goalX + this.goalW * (0.5 + (shot.aim * inner) / 2),
        y: this.goalY + this.goalH * (1 - 0.08 - Math.min(1, Math.max(0, shot.height)) * 0.84),
      };
    }
    const wide = shot.miss === "wide" || shot.miss === undefined;
    const over = shot.miss === "over";
    const side = shot.aim >= 0 ? 1 : -1;
    if (over) {
      return {
        x: this.goalX + this.goalW * (0.5 + (shot.aim * inner) / 2),
        y: this.goalY - this.goalH * (0.16 + Math.random() * 0.22),
      };
    }
    return {
      x: this.goalX + (side > 0 ? this.goalW * (1 + 0.1 + Math.random() * 0.14) : -this.goalW * (0.1 + Math.random() * 0.14)),
      y: this.goalY + this.goalH * (0.35 + Math.random() * 0.5),
    };
  }

  private startPoint(shot: Shot): { x: number; y: number } {
    const fromLeft = shot.side === "home";
    return {
      x: this.w * (fromLeft ? 0.16 + Math.random() * 0.08 : 0.76 + Math.random() * 0.08),
      y: this.h * (0.9 + Math.random() * 0.03),
    };
  }

  private ripple(at: { x: number; y: number }, power: number) {
    const reach = this.backW * 0.3;
    for (const p of this.net) {
      const d = Math.hypot(p.rx - at.x, p.ry - at.y);
      if (d > reach) continue;
      const s = (1 - d / reach) * power;
      p.vz += s * 2.6;
      p.vx += (p.rx - at.x) * s * 0.16;
      p.vy += (p.ry - at.y) * s * 0.16;
    }
  }

  /** animate one shot. resolves when the ball has finished moving */
  shoot(shot: Shot, slow = false): Promise<void> {
    this.resetBall();
    const from = this.startPoint(shot);
    const cross = this.linePoint(shot);
    const netAt = this.netPoint(shot);
    const to = shot.goal ? netAt : { x: cross.x + (cross.x - from.x) * 0.7, y: cross.y + (cross.y - from.y) * 0.7 };
    const r0 = Math.max(4, this.goalW * 0.018);
    const r1 = Math.max(6, this.goalW * 0.03);
    const dur = (shot.goal ? 620 : 680) * (slow ? 1.9 : 1) / Math.max(0.7, Math.min(1.4, shot.power));
    const bend = (Math.random() - 0.5) * this.goalW * 0.22;
    const start = performance.now();
    this.ball.live = true;

    return new Promise((resolve) => {
      const step = () => {
        const t = Math.min(1, (performance.now() - start) / dur);
        const e = t * t * (3 - 2 * t); // smooth in and out
        const cx = (from.x + to.x) / 2 + bend;
        const cy = Math.min(from.y, to.y) - this.goalH * 0.28;
        const x = (1 - e) * (1 - e) * from.x + 2 * (1 - e) * e * cx + e * e * to.x;
        const y = (1 - e) * (1 - e) * from.y + 2 * (1 - e) * e * cy + e * e * to.y;
        this.ball.x = x;
        this.ball.y = y;
        this.ball.r = r0 + (r1 - r0) * e;
        this.trail.push({ x, y, r: this.ball.r });
        if (this.trail.length > 14) this.trail.shift();
        if (shot.goal && t >= 0.94 && this.settleAt === null) {
          this.ripple(netAt, Math.min(1.5, shot.power));
          this.settleAt = { x: netAt.x, y: netAt.y };
        }
        if (t < 1) {
          requestAnimationFrame(step);
        } else if (shot.goal) {
          this.dropInside();
          resolve();
        } else {
          this.ball.live = false;
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  /** after a goal the ball falls to the grass inside the mouth and stays there */
  private dropInside() {
    const fromX = this.ball.x;
    const fromY = this.ball.y;
    const toY = this.goalY + this.goalH * 0.97;
    const start = performance.now();
    const dur = 460;
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      this.ball.x = fromX + (this.goalW * 0.02 * e) * (Math.random() - 0.5) * 0.4;
      this.ball.y = fromY + (toY - fromY) * e;
      this.trail.push({ x: this.ball.x, y: this.ball.y, r: this.ball.r });
      if (this.trail.length > 14) this.trail.shift();
      if (t < 1) requestAnimationFrame(step);
      else this.ball.live = false;
    };
    requestAnimationFrame(step);
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (typeof document !== "undefined" && document.hidden) return;
    this.physics();
    this.draw();
  };

  private physics() {
    for (const p of this.net) {
      p.vx += (p.rx - p.x) * SPRING;
      p.vy += (p.ry - p.y) * SPRING;
      p.vz += -p.z * SPRING;
      p.vx *= DAMP;
      p.vy *= DAMP;
      p.vz *= DAMP;
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
    }
  }

  private draw() {
    const c = this.ctx;
    c.clearRect(0, 0, this.w, this.h);
    this.drawNet();
    this.drawFrame();
    this.drawBall();
  }

  private drawNet() {
    const c = this.ctx;
    const depth = this.goalW * 0.14;
    const pos = (p: Pt) => ({
      x: p.x + p.bx * p.z * depth,
      y: p.y + p.by * p.z * depth,
    });

    // the net surface itself, faintly lit so the mesh reads against the grass
    c.save();
    c.beginPath();
    const tl = pos(this.net[0]);
    const tr = pos(this.net[COLS]);
    const br = pos(this.net[ROWS * (COLS + 1) + COLS]);
    const bl = pos(this.net[ROWS * (COLS + 1)]);
    c.moveTo(tl.x, tl.y);
    c.lineTo(tr.x, tr.y);
    c.lineTo(br.x, br.y);
    c.lineTo(bl.x, bl.y);
    c.closePath();
    c.fillStyle = "rgba(6, 16, 10, 0.5)";
    c.fill();
    c.restore();

    c.lineWidth = Math.max(1, this.goalW * 0.0022);
    c.strokeStyle = "rgba(236, 244, 238, 0.5)";
    c.beginPath();
    for (let r = 0; r <= ROWS; r++) {
      for (let cix = 0; cix < COLS; cix++) {
        const a = pos(this.net[r * (COLS + 1) + cix]);
        const b = pos(this.net[r * (COLS + 1) + cix + 1]);
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
      }
    }
    for (let cix = 0; cix <= COLS; cix++) {
      for (let r = 0; r < ROWS; r++) {
        const a = pos(this.net[r * (COLS + 1) + cix]);
        const b = pos(this.net[(r + 1) * (COLS + 1) + cix]);
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
      }
    }
    c.stroke();

    // the side and roof netting, from the mouth back to the panel
    c.strokeStyle = "rgba(236, 244, 238, 0.26)";
    c.beginPath();
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const topX = this.goalX + this.goalW * f;
      const topY = this.goalY;
      const backXt = this.backX + this.backW * f;
      const backYt = this.backY;
      c.moveTo(topX, topY);
      c.lineTo(backXt, backYt);
    }
    c.stroke();
  }

  private drawFrame() {
    const c = this.ctx;
    const post = Math.max(3, this.goalW * 0.012);
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#f4f8f5";
    c.lineWidth = post;
    c.shadowColor = "rgba(0,0,0,0.35)";
    c.shadowBlur = post * 1.4;
    c.shadowOffsetY = post * 0.4;
    c.beginPath();
    c.moveTo(this.goalX, this.goalY + this.goalH);
    c.lineTo(this.goalX, this.goalY);
    c.lineTo(this.goalX + this.goalW, this.goalY);
    c.lineTo(this.goalX + this.goalW, this.goalY + this.goalH);
    c.stroke();
    c.restore();

    // the goal line
    c.strokeStyle = "rgba(240, 250, 244, 0.8)";
    c.lineWidth = Math.max(2, post * 0.7);
    c.beginPath();
    c.moveTo(this.goalX - this.goalW * 0.04, this.goalY + this.goalH);
    c.lineTo(this.goalX + this.goalW * 1.04, this.goalY + this.goalH);
    c.stroke();
  }

  private drawBall() {
    const c = this.ctx;
    for (let i = 0; i < this.trail.length; i++) {
      const t = this.trail[i];
      const f = (i + 1) / this.trail.length;
      c.globalAlpha = 0.12 * f;
      c.beginPath();
      c.fillStyle = "#ffffff";
      c.arc(t.x, t.y, t.r * (0.6 + 0.4 * f), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    const { x, y, r } = this.ball;
    c.save();
    c.shadowColor = "rgba(0,0,0,0.4)";
    c.shadowBlur = r * 0.8;
    c.beginPath();
    c.fillStyle = "#fdfdfb";
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
    // three dark patches, enough to read as a football at this size
    c.fillStyle = "#1d2a22";
    const patch = (px: number, py: number, pr: number) => {
      c.beginPath();
      c.arc(x + px * r, y + py * r, pr * r, 0, Math.PI * 2);
      c.fill();
    };
    patch(0, 0, 0.28);
    patch(-0.45, -0.35, 0.18);
    patch(0.42, 0.34, 0.16);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
  }
}
