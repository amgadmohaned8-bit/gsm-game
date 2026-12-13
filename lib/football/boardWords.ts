/**
 * The board's objectives, in the words he reads.
 *
 * The objective is a league position band: a place to reach and a floor not to fall below.
 * Progress is read off the table, never off a win tally, and the band tightens for the run-in.
 */
import type { BoardReport } from "@/lib/football/board";

export type Band = { target: number; floor: number };

/** "اللقب" or "المركز 6 أو أحسن" */
export const bandTitleAr = (band: Band): string => (band.target === 1 ? "اللقب" : `المركز ${band.target} أو أحسن`);

/** the line under it: the floor, and the run-in once it starts */
export const bandDetailAr = (band: Band, runIn: boolean): string =>
  runIn ? `الدور الأخير بدأ: متقلش عن المركز ${band.floor}` : `ومتقلش عن المركز ${band.floor}`;

export const statusAr: Record<string, string> = {
  done: "اتحقق",
  "on-track": "ماشي صح",
  "at-risk": "في خطر",
  failed: "فشل",
};

/** "إحنا في المركز 4 من 20، بـ38 نقطة بعد 16 مباراة" */
export const tableLineAr = (r: Pick<BoardReport, "position" | "teams" | "points" | "played">): string =>
  `إحنا في المركز ${r.position} من ${r.teams}، بـ${r.points} نقطة بعد ${r.played} مباراة`;

/** where he stands against the band, in one breath */
export function progressAr(r: BoardReport): string {
  const { target, floor } = r.band;
  const head = tableLineAr(r);
  if (r.position <= target) return `${head}. جوّه النطاق${r.position < target ? " وأحسن من المطلوب" : ""}.`;
  if (r.position <= floor) return `${head}. جوّه النطاق، بس لسه محتاجين نوصل للمركز ${target}.`;
  return `${head}. خرجنا عن النطاق، والمجلس مش مرتاح.`;
}

/** the run-in, said out loud so he knows the rules changed */
export function runInAr(r: BoardReport): string {
  const left = Math.max(1, r.rounds - r.played);
  return `فاضل ${left} جولات على آخر الموسم، والنطاق اتضيّق: المركز ${r.band.target} أو أحسن، ومتقلش عن المركز ${r.band.floor}.`;
}

/** the whole line the president says about the objectives */
export function boardLineAr(r: BoardReport): string {
  const o = r.objectives.find((x) => x.kind === "position");
  if (!o) return "مفيش أهداف محددة على الورق";
  const ask = `المطلوب منك: ${bandTitleAr(r.band)}، ومتقلش عن المركز ${r.band.floor}.`;
  const runIn = r.runIn ? " والدور الأخير بدأ، والنطاق ضاق." : "";
  return ask + runIn;
}
