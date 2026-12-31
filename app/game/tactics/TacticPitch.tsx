/* The tactics pitch drawn like a game: tilted toward the manager, his eleven standing on it in their shirts,
   and yellow arrows for what the chosen style does. */
import type { Player } from "@/lib/football/squads";
import type { StyleId, Tactic } from "@/lib/football/tactics";

/** Arrows for each style, on a 100 x 140 pitch whose top is the goal being attacked. */
const PLAYS: Record<StyleId, { zone?: [number, number]; paths: string[] }> = {
  balanced: { paths: ["M50 112 L50 84", "M30 84 L70 84", "M50 84 L50 50"] },
  possession: { paths: ["M32 84 L50 70 L68 84 L50 96 Z", "M50 70 L50 46", "M32 84 L26 60", "M68 84 L74 60"] },
  longball: { paths: ["M50 126 C50 90 52 60 50 26", "M26 108 C28 80 38 54 44 28", "M74 108 C72 80 62 54 56 28"] },
  counter: { zone: [84, 56], paths: ["M20 104 C20 70 28 50 38 24", "M80 104 C80 70 72 50 62 24", "M50 100 C50 70 50 50 50 28"] },
  wings: { paths: ["M10 104 L10 40 Q10 22 38 18", "M90 104 L90 40 Q90 22 62 18", "M24 96 L12 60"] },
  press: { zone: [8, 62], paths: ["M20 24 L36 46", "M80 24 L64 46", "M50 22 L50 44", "M30 60 L40 50", "M70 60 L60 50"] },
  bus: { zone: [78, 56], paths: ["M20 98 L80 98", "M24 112 L76 112", "M50 98 L50 126"] },
};

type Point = [number, number];

/** the start and end of a board path, which is all an arrow on the tilted pitch needs */
function ends(d: string): [Point, Point] {
  const n = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  if (/L/.test(d) && n.length === 4) return [[n[0], n[1]], [n[2], n[3]]];
  // a longer or curved path: from where it starts to its last point
  if (d.endsWith("Z")) return [[n[0], n[1]], [n[2], n[3]]];
  return [[n[0], n[1]], [n[n.length - 2], n[n.length - 1]]];
}

/** the club shirt colour; the keeper wears gold */
const SHIRT = "M-10 -38L-24 -31L-30 -16L-19 -11L-16 -19L-16 8Q0 13 16 8L16 -19L19 -11L30 -16L24 -31L10 -38Q0 -29 -10 -38Z";

export default function TacticPitch({ w, h, scale, eleven, tactic, className, colour }: { w: number; h: number; scale: number; eleven: Player[]; tactic: Tactic; className: string; colour?: string }) {
  const top = h * 0.07;
  const bottom = h * 0.93;
  const depth = (v: number) => 1 / (1 + 0.5 * (1 - v / 140));
  const at = (u: number, v: number): Point => {
    const f = (depth(v) - depth(0)) / (1 - depth(0));
    return [w / 2 + ((u - 50) / 100) * w * 0.96 * depth(v), top + (bottom - top) * f];
  };
  const pts = (list: Point[]) => list.map(([u, v]) => at(u, v).map((x) => x.toFixed(1)).join(",")).join(" ");
  const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const play = PLAYS[tactic.style as StyleId];

  const men = (["GK", "DF", "MF", "FW"] as const).flatMap((g) => {
    const list = eleven.filter((p) => p.position === g);
    const y = { GK: 128, DF: 102, MF: 72, FW: 30 }[g];
    // a wide setup spreads the line, a narrow one squeezes it; a line of two or three stands closer
    const full = 66 + (tactic.width / 100) * 20;
    const spread = list.length >= 4 ? full : list.length === 3 ? full * 0.82 : 34;
    const lift = g === "GK" ? 0 : ((tactic.line - 50) / 50) * -5;
    return list.map((p, i) => ({
      p,
      u: list.length === 1 ? 50 : 50 - spread / 2 + (spread / (list.length - 1)) * i,
      // the middle of a three sits deeper and every other man of a five drops, so the names do not collide
      v: y + lift + (list.length === 3 && i === 1 ? 8 : list.length >= 5 && i % 2 ? 9 : 0),
    }));
  });

  const [bl, br] = [at(0, 140), at(100, 140)];
  return (
    <svg className={`tg-field ${className}`} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Your eleven, playing ${tactic.style}`}>
      <polygon points={pts(box(0, 0, 100, 140))} fill="#14753d" />
      {[0, 2, 4, 6, 8].map((i) => (
        <polygon key={i} points={pts(box(0, i * 14, 100, (i + 1) * 14))} fill="#188747" />
      ))}
      <g fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="1.6">
        <polygon points={pts(box(3, 3, 97, 137))} />
        <polygon points={pts(box(25, 3, 75, 24))} />
        <polygon points={pts(box(25, 116, 75, 137))} />
        <polyline points={pts([[3, 70], [97, 70]])} />
        <polygon points={pts(Array.from({ length: 40 }, (_, i): Point => [50 + 13 * Math.cos((i / 20) * Math.PI), 70 + 13 * Math.sin((i / 20) * Math.PI)]))} />
      </g>
      <polygon points={`${bl[0]},${bl[1]} ${br[0]},${br[1]} ${br[0]},${br[1] + 9} ${bl[0]},${bl[1] + 9}`} fill="#0a4423" />

      {play.paths.map((d, i) => {
        const [from, to] = ends(d);
        const [ax, ay] = at(...from);
        const [bx, by] = at(...to);
        const a = Math.atan2(by - ay, bx - ax);
        const tip = (r: number, t: number) => `${(bx + r * Math.cos(a + t)).toFixed(1)},${(by + r * Math.sin(a + t)).toFixed(1)}`;
        return (
          <g key={`${tactic.style}-${i}`} className="tg-arrow">
            <path d={`M${ax} ${ay}L${bx} ${by}`} />
            <polygon points={`${tip(11, 0)} ${tip(9, 2.3)} ${tip(9, -2.3)}`} />
          </g>
        );
      })}

      {men.map(({ p, u, v }) => {
        const [x, y] = at(u, v);
        const gk = p.position === "GK";
        const name = p.name.split(" ").slice(-1)[0];
        return (
          <g key={p.id} className="tg-man" style={{ transform: `translate(${x}px, ${y}px) scale(${(0.62 + 0.5 * depth(v)) * scale})` }}>
            <ellipse cy="11" rx="24" ry="7" fill="rgba(0,0,0,.45)" />
            <path d={SHIRT} fill={gk ? "#f2b72e" : colour ?? "#c8102e"} stroke="#fff" strokeWidth="2" />
            <path d="M-10 -38Q0 -29 10 -38" fill="none" stroke="rgba(0,0,0,.55)" strokeWidth="3" />
            <text y="-5" textAnchor="middle" className="tg-num" fill={gk ? "#1a1204" : "#fff"}>{p.number ?? ""}</text>
            <rect x="-35" y="11" width="70" height="17" rx="4" fill="rgba(6,9,18,.92)" />
            <text y="24" textAnchor="middle" className="tg-name">{name.length > 10 ? `${name.slice(0, 9)}.` : name}</text>
            <g transform="translate(23 -34)">
              <path d="M-11 -10H11V4L0 12L-11 4Z" fill="#ffd45e" stroke="#6b4a06" />
              <text y="4" textAnchor="middle" className="tg-rating">{p.rating}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}
