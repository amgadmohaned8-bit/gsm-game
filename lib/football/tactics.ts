/**
 * Tactics.
 *
 * A manager picks a style of play, tunes four sliders and switches on a few
 * team instructions. A style only works as well as the players suit it, and a
 * style can be strong or weak against the way the other club plays. All of it
 * ends up as rating points for the match, like squad strength does.
 */

import { bestEleven, formations, type FormationName, type Player } from "@/lib/football/squads";
import { getTier } from "@/lib/football/finance";
import { pushPref } from "@/lib/prefsSync";

export type StyleId = "balanced" | "possession" | "longball" | "counter" | "wings" | "press" | "bus";
export type OptId = "offside" | "counterpress" | "playout" | "target" | "overlap" | "setpieces";

export type Tactic = {
  style: StyleId;
  /** 0-100 */
  tempo: number;
  width: number;
  press: number;
  line: number;
  opts: Partial<Record<OptId, boolean>>;
  /** the three cards the tactics screen shows. They are saved with the tactic, but no
      engine reads them yet: the match still comes from style, the sliders and the options. */
  tackling?: Tackling;
  marking?: Marking;
  lines?: Lines;
};

export type Tackling = "careful" | "normal" | "aggressive";
export type Marking = "zonal" | "man";
/** which way a line is sent: up the pitch, back toward your own goal, or held */
export type LineCall = "up" | "back" | "hold";
export type Lines = { fw: LineCall; mf: LineCall; df: LineCall };

type Slider = Pick<Tactic, "tempo" | "width" | "press" | "line">;

export type StyleDef = {
  id: StyleId;
  name: string;
  tag: string;
  desc: string;
  ideal: Slider;
  needs: string;
  /** which players it leans on, to explain the fit score */
  leans: Partial<Record<Player["position"], number>>;
  /** instructions that go with this style */
  synergy: OptId[];
  beats: StyleId[];
};

export const STYLES: StyleDef[] = [
  {
    id: "balanced",
    name: "Balanced",
    tag: "No risks",
    desc: "A solid shape that reacts to the match. Nothing special, nothing wrong.",
    ideal: { tempo: 50, width: 50, press: 50, line: 50 },
    needs: "A good all-round eleven",
    leans: { GK: 0.1, DF: 0.3, MF: 0.3, FW: 0.3 },
    synergy: [],
    beats: [],
  },
  {
    id: "possession",
    name: "Possession",
    tag: "Tiki-taka",
    desc: "Keep the ball, move it short and quick, and tire the other side out until a gap opens.",
    ideal: { tempo: 55, width: 45, press: 65, line: 70 },
    needs: "Technical midfielders",
    leans: { MF: 0.6, DF: 0.2, FW: 0.2 },
    synergy: ["playout", "counterpress"],
    beats: ["longball", "bus"],
  },
  {
    id: "longball",
    name: "Long ball",
    tag: "Direct",
    desc: "Skip the midfield. Hit a strong forward early and fight for the second ball.",
    ideal: { tempo: 75, width: 40, press: 40, line: 45 },
    needs: "A strong forward and a good keeper",
    leans: { FW: 0.55, GK: 0.2, DF: 0.25 },
    synergy: ["target", "setpieces"],
    beats: ["press", "wings"],
  },
  {
    id: "counter",
    name: "Counter-attack",
    tag: "Fast break",
    desc: "Sit deep, win the ball, and go forward in three passes while the other side is open.",
    ideal: { tempo: 85, width: 55, press: 35, line: 30 },
    needs: "Quick forwards and a calm defence",
    leans: { FW: 0.5, DF: 0.3, MF: 0.2 },
    synergy: ["offside", "target"],
    beats: ["possession", "press"],
  },
  {
    id: "wings",
    name: "Wing play",
    tag: "Down the flanks",
    desc: "Stretch the pitch, get the ball wide and put crosses into the box.",
    ideal: { tempo: 65, width: 90, press: 55, line: 55 },
    needs: "Wide players and a forward who wins headers",
    leans: { FW: 0.4, MF: 0.4, DF: 0.2 },
    synergy: ["overlap", "setpieces"],
    beats: ["bus", "counter"],
  },
  {
    id: "press",
    name: "High press",
    tag: "Gegenpress",
    desc: "Squeeze the other side high up the pitch and win the ball close to their goal.",
    ideal: { tempo: 85, width: 55, press: 95, line: 85 },
    needs: "Young, fit players who run all game",
    leans: { MF: 0.4, FW: 0.3, DF: 0.3 },
    synergy: ["counterpress", "offside"],
    beats: ["possession", "wings"],
  },
  {
    id: "bus",
    name: "Park the bus",
    tag: "Defend deep",
    desc: "Two banks of four near your box. Hard to score against, and you win games on one chance.",
    ideal: { tempo: 30, width: 25, press: 15, line: 10 },
    needs: "A strong defence and keeper",
    leans: { DF: 0.5, GK: 0.3, MF: 0.2 },
    synergy: ["setpieces"],
    beats: ["counter", "press"],
  },
];

export const OPTIONS: { id: OptId; name: string; note: string }[] = [
  { id: "offside", name: "Offside trap", note: "Step up together. Great with a high line, risky if not." },
  { id: "counterpress", name: "Counter-press", note: "Win it back in the first five seconds." },
  { id: "playout", name: "Play out from the back", note: "The keeper and defenders start every attack." },
  { id: "target", name: "Target man", note: "Aim long passes at your tallest forward." },
  { id: "overlap", name: "Overlapping full-backs", note: "Defenders run past the wingers." },
  { id: "setpieces", name: "Set-piece specialists", note: "Practice corners and free kicks." },
];

export const styleOf = (id: StyleId) => STYLES.find((s) => s.id === id) ?? STYLES[0];

export const defaultTactic = (): Tactic => ({ style: "balanced", ...STYLES[0].ideal, opts: {}, tackling: "normal", marking: "zonal", lines: { fw: "hold", mf: "hold", df: "hold" } });

/** the three cards: the value, the words on it, and the picture that follows it */
export const TACKLING_CALLS: { id: Tackling; name: string; art: string }[] = [
  { id: "careful", name: "Careful", art: "/tactics/head-careful.png" },
  { id: "normal", name: "Normal", art: "/tactics/head-normal.png" },
  { id: "aggressive", name: "Aggressive", art: "/tactics/head-aggressive.png" },
];

export const MARKING_CALLS: { id: Marking; name: string; art: string }[] = [
  { id: "zonal", name: "Zonal marking", art: "/tactics/player.png" },
  { id: "man", name: "Man marking", art: "/tactics/duel.png" },
];

/** offside trap is the one engine option the reference layout gives a card of its own */
export const OFFSIDE_CALLS: { id: "no" | "yes"; name: string; art: string }[] = [
  { id: "no", name: "No", art: "/tactics/ref-flagdown.png" },
  { id: "yes", name: "Yes", art: "/tactics/ref-flagup.png" },
];

export const LINE_ROWS: { key: keyof Lines; name: string; calls: { id: LineCall; label: string }[] }[] = [
  {
    key: "fw",
    name: "Forwards",
    calls: [
      { id: "up", label: "Attack" },
      { id: "back", label: "Drop into midfield" },
      { id: "hold", label: "Hold position" },
    ],
  },
  {
    key: "mf",
    name: "Midfielders",
    calls: [
      { id: "up", label: "Attack the midfield" },
      { id: "back", label: "Defend the midfield" },
      { id: "hold", label: "Hold position" },
    ],
  },
  {
    key: "df",
    name: "Defenders",
    calls: [
      { id: "up", label: "Push up" },
      { id: "back", label: "Drop deep" },
      { id: "hold", label: "Hold position" },
    ],
  },
];

/** The league tactic is `gsm-tactic:<user>:<club>`; a scope on the end keeps a second copy,
    which is how the continental competition has a style of its own (lib/football/cafPrefs.ts). */
const key = (userId: string, clubId: string, scope = "") => `gsm-tactic:${userId}:${clubId}${scope}`;

export function readTactic(userId: string, clubId: string, scope = ""): Tactic | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId, clubId, scope)) ?? "null");
    if (saved && STYLES.some((s) => s.id === saved.style)) return { ...defaultTactic(), ...saved };
  } catch {
    /* no tactic saved */
  }
  return null;
}

export function saveTactic(userId: string, clubId: string, t: Tactic, scope = "") {
  try {
    localStorage.setItem(key(userId, clubId, scope), JSON.stringify(t));
    pushPref(key(userId, clubId, scope));
  } catch {
    /* it still applies for this visit */
  }
}

/* ---------- how well the players suit a style ---------- */

const avg = (list: Player[]) => (list.length ? list.reduce((s, p) => s + p.rating, 0) / list.length : 60);

export type Fit = { score: number; parts: { label: string; value: number }[] };

/** 0-100: how well this eleven suits the style. */
export function fitOf(style: StyleId, eleven: Player[]): Fit {
  const def = styleOf(style);
  const by = (pos: Player["position"]) => avg(eleven.filter((p) => p.position === pos));
  let weighted = 0;
  const parts: Fit["parts"] = [];
  for (const [pos, w] of Object.entries(def.leans) as [Player["position"], number][]) {
    const v = by(pos);
    weighted += v * w;
    parts.push({ label: { GK: "Goalkeeper", DF: "Defence", MF: "Midfield", FW: "Attack" }[pos], value: Math.round(v) });
  }
  if (style === "press") {
    const age = eleven.length ? eleven.reduce((s, p) => s + p.age, 0) / eleven.length : 27;
    weighted += (28 - age) * 1.2;
    parts.push({ label: "Fitness (age)", value: Math.round(Math.max(40, Math.min(95, 100 - (age - 20) * 4))) });
  }
  return { score: Math.max(0, Math.min(100, Math.round((weighted - 55) * 3))), parts };
}

/** How close the sliders are to what the style wants: 0-100. */
export function coherence(t: Tactic): number {
  const ideal = styleOf(t.style).ideal;
  const d = (Math.abs(t.tempo - ideal.tempo) + Math.abs(t.width - ideal.width) + Math.abs(t.press - ideal.press) + Math.abs(t.line - ideal.line)) / 4;
  return Math.max(0, Math.round(100 - d * 2));
}

export const MAX_TACTIC = 14;
/** How much of a tactic's rating-point worth actually counts in a match. (Touched to retrigger the deploy of c176104, whose build never landed.) */
export const TACTIC_WEIGHT = 0.75;

/** Formations that suit a style (+1), and ones that work against it (-1). Everything else is neutral. */
const SHAPES: Record<StyleId, { good: FormationName[]; bad: FormationName[] }> = {
  balanced: { good: ["4-3-3", "4-4-2"], bad: [] },
  possession: { good: ["4-3-3", "4-2-3-1", "3-5-2"], bad: ["5-3-2"] },
  longball: { good: ["4-4-2", "3-5-2"], bad: ["4-2-3-1"] },
  counter: { good: ["4-4-2", "5-3-2", "4-2-3-1"], bad: ["3-4-3"] },
  wings: { good: ["4-3-3", "3-4-3", "4-4-2"], bad: ["4-2-3-1"] },
  press: { good: ["4-3-3", "3-4-3", "4-2-3-1"], bad: ["5-3-2"] },
  bus: { good: ["5-3-2", "4-4-2"], bad: ["3-4-3", "4-3-3"] },
};

/** Rating points for playing this formation with this style: -1.5 to +1.5. */
export function formationEdge(style: StyleId, formation: FormationName): number {
  const s = SHAPES[style] ?? SHAPES.balanced;
  return s.good.includes(formation) ? 3 : s.bad.includes(formation) ? -3 : 0;
}

/** How a style changes the goals of a match: what it scores, and what the other side scores against it. */
export const GOAL_SHAPE: Record<StyleId, { scores: number; concedes: number }> = {
  balanced: { scores: 1, concedes: 1 },
  possession: { scores: 1.05, concedes: 0.93 },
  longball: { scores: 1, concedes: 1.06 },
  counter: { scores: 0.95, concedes: 1 },
  wings: { scores: 1.08, concedes: 1.05 },
  press: { scores: 1.1, concedes: 1.1 },
  bus: { scores: 0.78, concedes: 0.78 },
};

/** What the three cards do to a match: multipliers on the goals each side expects, and on how
    often the referee is involved. Holding every line is the neutral setting, so a tactic saved
    before these cards existed plays exactly as it did. */
export type CardShape = { scores: number; concedes: number; fouls: number };

export function cardShape(t: Tactic | null): CardShape {
  const out: CardShape = { scores: 1, concedes: 1, fouls: 1 };
  if (!t) return out;
  const tack = t.tackling ?? "normal";
  if (tack === "careful") {
    out.scores *= 0.985;
    out.concedes *= 0.975;
    out.fouls *= 0.8;
  } else if (tack === "aggressive") {
    out.scores *= 1.03;
    out.concedes *= 1.035;
    out.fouls *= 1.35;
  }
  // man marking steps out to meet the opponent: a little more of the ball won, a little more space left
  if ((t.marking ?? "zonal") === "man") {
    out.scores *= 1.005;
    out.concedes *= 1.015;
  }
  const lines: Lines = t.lines ?? { fw: "hold", mf: "hold", df: "hold" };
  // each line moves the match in its own way: the forwards weigh on your goals, the defence on
  // theirs, and the midfield on both
  const CALL: Record<keyof Lines, Record<LineCall, { s: number; c: number }>> = {
    fw: { up: { s: 1.045, c: 1.02 }, back: { s: 0.955, c: 0.985 }, hold: { s: 1, c: 1 } },
    mf: { up: { s: 1.02, c: 1.03 }, back: { s: 0.975, c: 0.965 }, hold: { s: 1, c: 1 } },
    df: { up: { s: 1.01, c: 1.045 }, back: { s: 0.985, c: 0.955 }, hold: { s: 1, c: 1 } },
  };
  for (const k of ["fw", "mf", "df"] as const) {
    // a saved copy with a call the game does not know leaves that line where it was, rather than
    // taking the round down for everyone in the room
    const m = CALL[k][lines[k]] ?? { s: 1, c: 1 };
    out.scores *= m.s;
    out.concedes *= m.c;
  }
  return out;
}

/** The tactic a club plays when its style is all anyone knows about it: that style, set up the way
    the style wants to be set up. */
export function tacticFor(style: StyleId): Tactic {
  return { style, ...styleOf(style).ideal, opts: Object.fromEntries(styleOf(style).synergy.map((o) => [o, true])) };
}

/**
 * The shape and tactic a club should play for the players it has: its own style, in the shape that
 * suits that style best for this squad. Used for a computer club's own tactic and for the analyst's
 * report, so the opponent's plan is the plan it actually plays.
 */
export function planForSquad(squad: Player[], style: StyleId): { formation: FormationName; tactic: Tactic } {
  const tactic = tacticFor(style);
  let best = { formation: "4-3-3" as FormationName, tactic };
  let bestGain = -Infinity;
  for (const formation of Object.keys(formations) as FormationName[]) {
    const gain = tacticBonus(tactic, bestEleven(squad, formation), formation) + formationEdge(style, formation);
    if (gain > bestGain) {
      bestGain = gain;
      best = { formation, tactic };
    }
  }
  return best;
}

/** Rating points from the style, the sliders and the instructions. */
export function tacticBonus(t: Tactic | null, eleven: Player[], formation?: FormationName): number {
  if (!t) return 0;
  const shape = formation ? formationEdge(t.style, formation) : 0;
  /* A balanced set-up with no instructions is worth its shape edge and nothing else, and that edge
     scales with the weight like every other style's does - otherwise doing nothing paid better than
     every tactic that was actually tuned. */
  if (t.style === "balanced" && !Object.values(t.opts).some(Boolean)) return Math.round(shape * TACTIC_WEIGHT * 10) / 10;
  const fit = fitOf(t.style, eleven).score;
  const fitPart = ((fit - 60) / 40) * 1.8;
  const coh = ((coherence(t) - 50) / 50) * 1.0;
  const syn = styleOf(t.style).synergy;
  const opts = (Object.entries(t.opts) as [OptId, boolean][])
    .filter(([, on]) => on)
    .reduce((sum, [id]) => sum + (syn.includes(id) ? 0.3 : -0.1), 0);
  // the cards are worth a little on their own, so the effect number on screen moves with them
  const cards = cardShape(t);
  const cardPart = (cards.scores + cards.concedes - 2) * 2;
  const total = (fitPart + coh + opts) * 3.5 + shape + cardPart;
  /* What a tactic is worth in rating points. It used to count at full strength, which on a squad
     that is six points better turned one match into a twenty-point gap and a 72% win: a shape and
     a slider should tip a close match, not decide it. A quarter keeps the tactic meaningful - his
     +13.9 becomes +3.5, about the same as signing a player three points better - and leaves the
     style matchup and the card multipliers, which act on the goals directly, to do the rest. */
  const scaled = total * TACTIC_WEIGHT;
  return Math.max(-MAX_TACTIC * TACTIC_WEIGHT, Math.min(MAX_TACTIC * TACTIC_WEIGHT, Math.round(scaled * 10) / 10));
}

/* ---------- the style each of my matches was played with ---------- */

export const STYLE_LOG = "gsm-styles";

function readStyleLog(): Record<string, StyleId> {
  try {
    return JSON.parse(localStorage.getItem(STYLE_LOG) ?? "{}") as Record<string, StyleId>;
  } catch {
    return {};
  }
}

/** The scorers of a match depend on how the club played it, so what was used is kept for when the match is worked out again. */
export function recordStyle(season: string, matchday: number, club: string, style: StyleId) {
  try {
    const log = readStyleLog();
    const k = `${season}|${matchday}|${club}`;
    if (log[k]) return;
    const keys = Object.keys(log);
    if (keys.length > 400) for (const old of keys.slice(0, keys.length - 400)) delete log[old];
    log[k] = style;
    localStorage.setItem(STYLE_LOG, JSON.stringify(log));
    pushPref(STYLE_LOG);
  } catch {
    /* the club's usual style is used */
  }
}

export function loggedStyle(season: string, matchday: number, club: string): StyleId | null {
  return readStyleLog()[`${season}|${matchday}|${club}`] ?? null;
}

/* ---------- the other clubs ---------- */

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** How a club plays. Fixed for a club, so a manager can scout it. */
export function aiStyle(clubId: string): StyleId {
  const r = hash(`${clubId}|style`);
  const tier = getTier(clubId);
  const pool: StyleId[] =
    tier === "elite" ? ["possession", "press", "counter", "wings", "possession"]
    : tier === "mid" ? ["balanced", "wings", "counter", "press", "possession", "longball"]
    : ["bus", "longball", "counter", "balanced", "bus"];
  return pool[Math.floor(r * pool.length)];
}

/** Rating points for my style against theirs: +6, 0 or -6. */
export function matchup(mine: StyleId, theirs: StyleId): number {
  if (mine === theirs) return 0;
  const win = styleOf(mine).beats.includes(theirs);
  const lose = styleOf(theirs).beats.includes(mine);
  return win && !lose ? 6 : lose && !win ? -6 : 0;
}
