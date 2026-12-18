export const SECTIONS = ["goal_end", "left_sideline", "right_sideline"] as const;
export type StadiumSection = (typeof SECTIONS)[number];
export const SECTION_NAMES: Record<StadiumSection, string> = { goal_end: "Behind the goal", left_sideline: "Left stand", right_sideline: "Right stand" };
export const MAX_TIFO_UPLOAD = 4_000_000;
export type StadiumClub = { id: string; name: string; logo: string; colors: [string, string] };
export type TifoImage = { section: StadiumSection; version: string; imageUrl: string | null; updatedAt: string };
export type StadiumTifos = Partial<Record<StadiumSection, TifoImage>>;
export type StadiumManifest = { club: StadiumClub; mode: "room" | "solo"; scopeKey: string; tifos: StadiumTifos };
export const isStadiumSection = (value: unknown): value is StadiumSection => SECTIONS.some((section) => value === section);
