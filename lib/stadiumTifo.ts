export const SECTIONS = ["goal_end", "left_sideline", "right_sideline"] as const;
export type StadiumSection = (typeof SECTIONS)[number];
export const SECTION_NAMES: Record<StadiumSection, string> = { goal_end: "Behind the goal", left_sideline: "Left stand", right_sideline: "Right stand" };
export const MAX_TIFO_UPLOAD = 4_000_000;
export type StadiumClub = { id: string; name: string; logo: string; colors: [string, string] };
export type TifoStyle = "cloth" | "cutout" | "sheets";
export const TIFO_STYLES: TifoStyle[] = ["cloth", "cutout", "sheets"];
export const isTifoStyle = (value: unknown): value is TifoStyle => value === "cloth" || value === "cutout" || value === "sheets";
/* How much of the tier the print covers. 1 is the size every tifo had before the control existed:
   the cloth spans the whole tier and the cut-out is scaled to the stand, so 1 never moves anything. */
export const TIFO_SIZE_MAX = 1;
/** The database floor. The screen never offers this low for a cloth, but the check allows it. */
export const TIFO_SIZE_FLOOR = 0.35;
/** The five stops the manager picks between, as a fraction of the tier. */
export const TIFO_SIZES = [0.5, 0.65, 0.8, 0.9, 1] as const;
/** The smallest each style can bear: a cloth under half reads as a sheet, a board still reads at 0.35. */
export const TIFO_STYLE_FLOOR: Record<TifoStyle, number> = { cloth: 0.5, cutout: TIFO_SIZE_FLOOR, sheets: 0.5 };
export const tifoSizeLabel = (size: number) => `${Math.round(size * 100)}%`;
/** The size a stand actually shows: the stored one, inside the style's floor and the database's. */
export const clampTifoSize = (style: TifoStyle, size: unknown): number => {
  const value = typeof size === "number" ? size : typeof size === "string" ? Number(size) : NaN;
  const wanted = Number.isFinite(value) ? value : TIFO_SIZE_MAX;
  return Math.min(TIFO_SIZE_MAX, Math.max(TIFO_STYLE_FLOOR[style], Math.round(wanted * 100) / 100));
};
export const isTifoSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= TIFO_SIZE_FLOOR - 1e-9 && value <= TIFO_SIZE_MAX + 1e-9;
export type TifoImage = { section: StadiumSection; version: string; imageUrl: string | null; updatedAt: string; style: TifoStyle; size?: number };
export type StadiumTifos = Partial<Record<StadiumSection, TifoImage>>;
export type StadiumManifest = { club: StadiumClub; mode: "room" | "solo"; scopeKey: string; tifos: StadiumTifos };
export const isStadiumSection = (value: unknown): value is StadiumSection => SECTIONS.some((section) => value === section);
/** Where the sheets banner sits on one stand: the rows it covers, how large it is in metres, and
    the shape the artwork is shown at. It hangs from the foot of the stand, keeps the artwork's own
    shape, and is as large as the chosen size allows, so 100% is the biggest print that stand can
    carry without the artwork being pulled out of shape. */
export function sheetBanner(rows: { y: number }[], size: number, aspect: number, arcWidth: number) {
  const total = rows.length;
  const keep = Math.max(2, Math.min(total, Math.round(total * size)));
  const used = rows.slice(0, keep);
  const height = Math.max(0.001, used[used.length - 1].y - used[0].y);
  const width = Math.max(0.001, Math.min(arcWidth, height * (aspect > 0 ? aspect : 1)));
  return { rows: keep, height, width, aspect: width / height };
}
