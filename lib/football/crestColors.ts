/**
 * The colour a club's block is painted with, read from the club's own crest.
 *
 * The league table in egypt.ts carries a colour per club, but it is hand-written
 * and at least one of them (ZED, violet) is not the colour of the crest the
 * player sees next to it. These values are sampled from the crest files in
 * public/club-logos: the most saturated non-white, non-black pixel of each.
 * Anything not sampled falls back to the table, then to a neutral slate.
 */
import { egyptColors } from "@/lib/football/egypt";

const CREST: Record<string, string> = {
  "al-ahly": "#db0019",
  zamalek: "#ce141b",
  pyramids: "#0a2950",
  zed: "#08866a",
  "ceramica-cleopatra": "#bb140e",
  "modern-sport": "#158000",
  "al-ittihad": "#ffe900",
  "arab-contractors": "#fee30a",
  petrojet: "#cf1c1d",
  "al-masry": "#076700",
  "national-bank": "#fb9919",
  "wadi-degla": "#ffe100",
  // Sharqia Enppi: the crest is silver and its only saturated pixel is the red flame,
  // so the sample painted the club bright red on a cup card and it read as Zamalek.
  // The merged club's colour is petroleum blue, so the block is that instead.
  "sharqia-enppi": "#0e7b8c",
  smouha: "#f7ea2f",
  "abu-qir-fertilizers": "#fff000",
  "el-gouna": "#ffd200",
  "ghazl-el-mahalla": "#00c7f8",
};

export function clubBlockColor(clubId: string): string {
  return CREST[clubId] ?? egyptColors[clubId] ?? "#20262c";
}

/**
 * Clubs whose block is white rather than their accent colour: Zamalek play in
 * white with red trim, so the block is white and the red is kept as the accent.
 * Everything written inside one of these has to be dark to stay readable.
 */
const WHITE_BLOCK: Record<string, string> = { zamalek: "#c8102e" };

export function clubBlockStyle(clubId: string): { color: string; accent: string | null } {
  const accent = WHITE_BLOCK[clubId];
  if (accent) return { color: "#ffffff", accent };
  return { color: clubBlockColor(clubId), accent: null };
}
