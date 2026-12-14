/**
 * The bans a matchday has to honour, proved against the same code the match runs.
 *
 * Run: node scripts/build-edge.mjs is not needed; this bundles the app copy.
 *   npx --yes esbuild scripts/test-bans.ts --bundle --format=esm --platform=node --alias:@=. --outfile=/tmp/test-bans.mjs && node /tmp/test-bans.mjs
 */
import { setDisciplineCards, absenceOn } from "../lib/football/availability";
import { currentLineup } from "../lib/football/strength";
import { squadOf, type Player } from "../lib/football/squads";

const ROOM = "room-test";
const SEASON = "2026-2027";
const CLUB = "zed";
const USER = "user-test";
const MATCHDAY = 19;

// the browser storage the lineup is kept in, so the saved eleven path is the one under test
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

const squad = squadOf(CLUB);
if (squad.length < 14) throw new Error("the squad is too small for this test");

// a plain 4-3-3 from real players, saved as the manager's own eleven
const saved: string[] = [];
const seen: Record<string, number> = { GK: 0, DF: 0, MF: 0, FW: 0 };
for (const pos of ["GK", "DF", "DF", "DF", "DF", "MF", "MF", "MF", "FW", "FW", "FW"] as const) {
  const pick = squad.filter((p: Player) => p.position === pos)[seen[pos]++];
  if (!pick) throw new Error("not enough " + pos);
  saved.push(pick.id);
}
const line = { formation: "4-3-3", starters: saved, slots: true };
store.set(`gsm-lineup:${USER}:${CLUB}`, JSON.stringify(line));

const sentOff = saved[5]; // a midfielder, sent off on matchday 18

// 1. a clean log: the eleven he saved is the eleven that plays, in his order
setDisciplineCards([]);
const clean = currentLineup(USER, CLUB, squad, { key: ROOM, season: SEASON, matchday: MATCHDAY });
const cleanIds = clean.starters.map((p) => p.id);
if (clean.formation !== "4-3-3") throw new Error("the saved formation was not kept: " + clean.formation);
if (cleanIds.join(",") !== saved.join(",")) {
  throw new Error("a clean eleven did not come back identical:\n saved " + saved.join(",") + "\n got   " + cleanIds.join(","));
}
console.log("clean eleven identical:", cleanIds.length, "players, formation", clean.formation);

// 2. the man sent off on 18 is banned for 19 and does not appear
setDisciplineCards([{ id: sentOff, season: SEASON, matchday: 18, kind: "red" }]);
const ban = absenceOn(ROOM, SEASON, sentOff, MATCHDAY);
if (!ban || ban.kind !== "ban") throw new Error("the ban was not seen at all: " + JSON.stringify(ban));
const hit = currentLineup(USER, CLUB, squad, { key: ROOM, season: SEASON, matchday: MATCHDAY });
const hitIds = hit.starters.map((p) => p.id);
if (hitIds.includes(sentOff)) throw new Error("the banned player still took the pitch: " + sentOff);
if (hitIds.length !== 11) throw new Error("the eleven came back short: " + hitIds.length);
const replacement = hit.starters.find((p) => !saved.includes(p.id));
if (!replacement) throw new Error("nobody came in for him");
if (replacement.position !== "MF") throw new Error("he was replaced by a " + replacement.position);
console.log("banned player out:", sentOff, "-> replaced by", replacement.id, "(" + replacement.position + "), still 11");

// 3. the same log does not touch matchday 18: the ban is for the next match only
setDisciplineCards([{ id: sentOff, season: SEASON, matchday: 18, kind: "red" }]);
if (absenceOn(ROOM, SEASON, sentOff, 18)) throw new Error("the card banned him for the match he was sent off in");
console.log("matchday 18 untouched by the same card");
console.log("PASS");
