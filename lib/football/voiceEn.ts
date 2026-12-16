/**
 * The English voice of the match screen.
 *
 * The Arabic commentator keeps his own voice for the rest of the game; the new
 * match screen speaks English, so this is its own set of lines. Same shape as
 * `voiceOf` so the screen can be handed either one: seeded, never random, so a
 * match says the same things every time it is watched.
 */

function hash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function pick(list: string[], seed: string) {
  return list[Math.floor(hash(seed) * list.length) % list.length];
}

const BUILD = [
  "they work it forward",
  "patient build-up through midfield",
  "a neat one-two on the edge of the box",
  "the ball is switched wide",
  "they win it back high up the pitch",
  "a hopeful ball into the channel",
];

const CHANCE = [
  "the keeper is off his line",
  "the defence backs off",
  "there is space behind the full-back",
  "the crowd rises",
  "a half-chance here",
];

const GOAL = [
  "GOAL!",
  "It's in!",
  "What a finish!",
  "The net bulges!",
];

const MISS = [
  "Wide of the post!",
  "Over the bar!",
  "Dragged just past the far post!",
  "Off target.",
];

const SAVE = [
  "Superb save!",
  "The keeper gets a strong hand to it!",
  "Denied by the keeper!",
  "Kept out at full stretch!",
];

const FOUL = [
  "The referee has seen enough.",
  "That is a clear foul.",
  "The whistle goes.",
];

const CARD = [
  "He goes into the book.",
  "A yellow card, and he knows it.",
  "No complaints from the defender.",
];

const HALF = [
  "A cagey first half.",
  "Plenty of effort, little clear-cut.",
  "The tempo drops as the half wears on.",
];

const END_WIN = ["A deserved win.", "Three points, and no arguments.", "Job done."];
const END_LOSE = ["A hard one to take.", "They will want to forget this one.", "Beaten, and they know why."];
const END_DRAW = ["Honours even.", "A point apiece.", "Neither side could find a winner."];

export function voiceEn() {
  return {
    kickoff: (home: string, away: string, seed: string) =>
      `We're under way at the ${pick(["stadium", "ground", "arena"], seed + "v")}. ${home} against ${away}.`,

    half: (h: number, a: number, seed: string) =>
      `Half time. ${h}-${a}. ${pick(HALF, seed + "h")}`,

    build: (team: string, minute: number, seed: string) =>
      minute >= 80
        ? `${team} pushing now: ${pick(BUILD, seed + "l")}.`
        : `${team} with the ball: ${pick(BUILD, seed + "b")}.`,

    goal: (team: string, h: number, a: number, mineScored: boolean | null, minute: number, seed: string, who?: { player?: string; assist?: string }) => {
      const head = pick(GOAL, seed + "g");
      const scorer = who?.player
        ? `${who.player}${who.assist ? `, set up by ${who.assist}` : ""}`
        : team;
      const tail = mineScored === true ? " The bench is up." : mineScored === false ? " The away end is silenced." : "";
      return `${head} ${scorer}${minute >= 85 ? " in the closing minutes" : ""}. ${h}-${a}.${tail}`;
    },

    penGoal: (team: string, h: number, a: number, mineScored: boolean | null, seed: string, who?: { player?: string }) =>
      `Buried from the spot. ${who?.player ?? team} sends the keeper the wrong way. ${h}-${a}.${mineScored === true ? " Ice in his veins." : mineScored === false ? " That one hurts." : ""}`,

    miss: (team: string, saved: boolean, seed: string) =>
      saved
        ? `${pick(SAVE, seed + "s")} ${team} are denied.`
        : `${pick(MISS, seed + "m")} ${team} waste the chance.`,

    penMiss: (team: string, saved: boolean, seed: string) =>
      saved
        ? `Saved! The keeper guesses right and ${team} are denied from twelve yards.`
        : `Missed! ${team} put it wide from the spot.`,

    foul: (team: string, card: "yellow" | "red" | boolean | undefined, by: string | undefined, seed: string) => {
      if (card === "red") return `Red card! ${by ?? "The defender"} is sent off for a late challenge on ${team}. They finish with ten.`;
      if (card) return `${pick(FOUL, seed + "f")} ${pick(CARD, seed + "c")} ${by ? `${by} booked.` : ""}`.trim();
      return `Free kick to ${team}. ${pick(FOUL, seed + "f")}`;
    },

    full: (my: "win" | "lose" | "draw" | null, h: number, a: number, seed: string) => {
      const tail = my === "win" ? pick(END_WIN, seed + "w") : my === "lose" ? pick(END_LOSE, seed + "e") : pick(END_DRAW, seed + "d");
      return `Full time. ${h}-${a}. ${tail}`;
    },
  };
}
