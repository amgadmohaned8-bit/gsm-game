import type { BoardReport } from "@/lib/football/board";

/** What the president's face and body are doing. The 3D office, the dialogue and the text colour all read this one list. */
export type Mood = "HAPPY" | "ANGRY" | "NEUTRAL" | "DISAPPOINTED" | "SERIOUS" | "SURPRISED";

export const MOOD_LABEL: Record<Mood, string> = {
  HAPPY: "Delighted",
  ANGRY: "Furious",
  NEUTRAL: "Calm",
  DISAPPOINTED: "Disappointed",
  SERIOUS: "Serious",
  SURPRISED: "Surprised",
};

export type PresidentCtx = {
  report: BoardReport;
  clubName: string;
  managerName?: string | null;
  /** cups and titles in the cabinet, all seasons */
  trophies: number;
  /** what the club can spend, in millions. null when it is not known */
  budget?: number | null;
};

const FIRST = ["Karim", "Omar", "Tarek", "Adel", "Hassan", "Samir", "Walid", "Fouad", "Nabil", "Yasser", "Marwan", "Hatem"];
const LAST = ["Al-Mansour", "Haddad", "Rashid", "Farouk", "Nassar", "Khalil", "Saleh", "Barakat", "Zaki", "Mahfouz", "Abbas", "Sharif"];

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
const pick = <T,>(list: T[], seed: string) => list[hash(seed) % list.length];

/** The president of a club is always the same man: his name comes from the club. */
export function presidentName(clubId: string) {
  return `${pick(FIRST, `${clubId}|first`)} ${pick(LAST, `${clubId}|last`)}`;
}

/** How the president feels right now, from the board report. */
export function presidentMood(r: BoardReport): Mood {
  const h = r.history;
  if (h.length >= 2) {
    const swing = h[h.length - 1].confidence - h[h.length - 2].confidence;
    if (Math.abs(swing) >= 12) return "SURPRISED";
  }
  if (r.mood === "angry") return "ANGRY";
  const failed = r.objectives.some((o) => o.status === "failed");
  if (failed || (r.seasonOver && r.objectives.some((o) => o.status !== "done"))) return "DISAPPOINTED";
  if (r.mood === "worried") return r.lossStreak >= 2 ? "DISAPPOINTED" : "SERIOUS";
  if (r.mood === "delighted" || r.mood === "happy") return "HAPPY";
  return "NEUTRAL";
}

export function swingOf(r: BoardReport) {
  const h = r.history;
  return h.length >= 2 ? h[h.length - 1].confidence - h[h.length - 2].confidence : 0;
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export type Line = { text: string; mood: Mood };
export type Reply = { id: string; label: string };
export type Node = { id: string; lines: Line[]; replies: Reply[] };

const MENU: Reply[] = [
  { id: "t:results", label: "How are the results?" },
  { id: "t:goals", label: "Season objectives" },
  { id: "t:money", label: "Budget and contracts" },
  { id: "t:cups", label: "Trophies and ambitions" },
];

const BACK: Reply = { id: "menu", label: "Something else, President" };

/**
 * One step of the conversation. The president always answers from the club's real situation;
 * what the manager says to him changes his mood in the room, nothing else in the game.
 */
export function dialogue(id: string, c: PresidentCtx): Node {
  const r = c.report;
  const mood = presidentMood(r);
  const name = c.managerName ? c.managerName.split(" ")[0] : "Boss";
  const seed = `${c.clubName}|${r.played}|${r.wins}|${id}`;
  const pos = ordinal(r.position);
  const form = r.form.slice(-5).join("") || "no games yet";
  const open = r.objectives[0];
  const swing = swingOf(r);

  const withMenu = (lines: Line[], extra: Reply[] = []): Node => ({ id, lines, replies: [...extra, BACK] });

  switch (id) {
    case "start": {
      const lines: Record<Mood, string[]> = {
        HAPPY: [
          `${name}, come in, come in! ${pos} in the table, ${r.wins} wins in ${r.played}. This is exactly why we gave you this job.`,
          `Sit down, ${name}. The board met this morning and nobody had a bad word to say. Not one. That never happens.`,
        ],
        ANGRY: [
          `${name}. Sit. Do you know how many calls I took this week from the supporters? ${r.lossStreak > 1 ? `${r.lossStreak} defeats in a row` : "These results"} are not acceptable.`,
          `I will not pretend, ${name}. I am furious. This club does not lose like this, and I did not hire you to explain defeats to me.`,
        ],
        NEUTRAL: [
          `Good to see you, ${name}. ${pos} place, ${r.wins} wins from ${r.played}. Nothing to complain about, nothing to celebrate. Where do we go from here?`,
          `Take a seat, ${name}. The season is long and the board is patient. Tell me what you need.`,
        ],
        DISAPPOINTED: [
          `${name}, I expected more. I really did. ${open ? `The target was “${open.title.toLowerCase()}” and it is slipping away.` : "The season is slipping away."}`,
          `I have waited for this meeting with a heavy heart, ${name}. We are ${pos}, and the dream we sold to the supporters is getting smaller.`,
        ],
        SERIOUS: [
          `${name}, thank you for coming. The numbers worry me. ${pos} in the table, form ${form}. I want to talk about what happens next.`,
          `We need to speak plainly, ${name}. Nobody is panicking yet, but the board is watching every match.`,
        ],
        SURPRISED: [
          swing > 0
            ? `${name}! I did not see that coming. The board's confidence jumped ${Math.abs(swing)} points in a single week. What did you change?`
            : `${name}, what happened? Confidence fell ${Math.abs(swing)} points in one week. I have never seen the board move like this.`,
        ],
      };
      return { id, lines: [{ text: pick(lines[mood], seed), mood }], replies: MENU };
    }

    case "menu":
      return { id, lines: [{ text: pick([`What else is on your mind, ${name}?`, `Go on, ${name}. I have time.`, `Ask me anything about the club.`], seed), mood: "NEUTRAL" }], replies: MENU };

    case "t:results": {
      const good = r.mood === "delighted" || r.mood === "happy";
      const text = r.played === 0
        ? `No matches yet, ${name}, so there is nothing to judge. The first weeks will tell me what kind of manager I hired.`
        : good
          ? `${pos} in the table with ${r.wins} wins from ${r.played}. Form: ${form}. The supporters are singing your name, and so am I.`
          : r.mood === "patient"
            ? `${pos} place, ${r.wins} wins from ${r.played}, form ${form}. Acceptable, but acceptable does not win trophies.`
            : `${pos} place, ${r.wins} wins from ${r.played}, form ${form}. ${r.lossStreak >= 2 ? `${r.lossStreak} losses in a row. ` : ""}This is not what I promised the supporters.`;
      return withMenu([{ text, mood: good ? "HAPPY" : r.mood === "patient" ? "NEUTRAL" : r.mood === "angry" ? "ANGRY" : "DISAPPOINTED" }], [
        { id: "a:promise", label: "I will turn it around" },
        { id: "a:unlucky", label: "We were unlucky" },
        { id: "a:thanks", label: "Thank you, President" },
      ]);
    }

    case "t:goals": {
      const lines = r.objectives.map((o) => {
        const s = o.status === "done" ? "achieved" : o.status === "on-track" ? "on track" : o.status === "at-risk" ? "at risk" : "failed";
        return `${o.title}: ${s}.`;
      });
      const bad = r.objectives.some((o) => o.status === "at-risk" || o.status === "failed");
      return withMenu([
        { text: `The board set you ${r.objectives.length} targets this season. ${lines.join(" ")}`, mood: bad ? "SERIOUS" : "NEUTRAL" },
        { text: bad ? "I will not hide it: at least one of them keeps me awake at night." : "At this rate I will have little to complain about. Keep it that way.", mood: bad ? "DISAPPOINTED" : "HAPPY" },
      ], [{ id: "a:target", label: "Can we adjust a target?" }, { id: "a:promise", label: "We will deliver" }]);
    }

    case "t:money": {
      const money = c.budget === null || c.budget === undefined
        ? "Our finances are sound enough, but every signing has to earn its place."
        : c.budget > 0
          ? `The club has about €${c.budget.toFixed(1)}M available. Spend it like it is your own.`
          : `We are spending more than we earn, ${name}. I cannot let that go on.`;
      return withMenu([
        { text: `Let us be serious about money and contracts. ${money}`, mood: "SERIOUS" },
        { text: `Players who run down their contracts leave for nothing. Renew the ones who matter before the market closes the door on you.`, mood: "SERIOUS" },
      ], [{ id: "a:more", label: "I need a bigger budget" }, { id: "a:prudent", label: "I will be careful" }]);
    }

    case "t:cups": {
      const t = c.trophies;
      const text = t === 0
        ? `The cabinet is empty, ${name}. I look at it every morning. I want it full, and I want you to fill it.`
        : t < 5
          ? `${t} ${t === 1 ? "trophy" : "trophies"} in the cabinet. A start. A proud club needs far more shine in that room.`
          : `${t} trophies in the cabinet, and every one of them has a story. Add yours, ${name}.`;
      return withMenu([{ text, mood: t === 0 ? "DISAPPOINTED" : "HAPPY" }, { text: "This club was built to win. Never forget that.", mood: "SERIOUS" }], [
        { id: "a:win", label: "We will win the league" },
        { id: "a:cup", label: "The cups come first" },
      ]);
    }

    case "a:promise":
      return withMenu([{ text: r.confidence >= 60 ? `Good. I like that spirit, ${name}. Show it on Saturday.` : `Words are cheap, ${name}. I will judge you by the next match.`, mood: r.confidence >= 60 ? "HAPPY" : "SERIOUS" }]);
    case "a:unlucky":
      return withMenu([{ text: r.confidence >= 60 ? "Every team has a bad day. Fix it and we will forget about it." : "Luck is not a tactic. The table does not care about excuses.", mood: r.confidence >= 60 ? "NEUTRAL" : "ANGRY" }]);
    case "a:thanks":
      return withMenu([{ text: r.mood === "angry" || r.mood === "worried" ? "Do not thank me yet. Thank me when we are winning." : "You earned it. Now keep earning it.", mood: r.mood === "angry" || r.mood === "worried" ? "SERIOUS" : "HAPPY" }]);
    case "a:target":
      return withMenu([{ text: "The targets match the size of this club, and they stay. A manager who asks for easier ones is a manager who doubts himself.", mood: "SERIOUS" }]);
    case "a:more":
      return withMenu([{ text: r.confidence >= 70 ? "Bring me a title and we will talk. The board loves a winner." : "More money for a team that is not winning? No. Win first, and I will listen.", mood: r.confidence >= 70 ? "NEUTRAL" : "ANGRY" }]);
    case "a:prudent":
      return withMenu([{ text: "Exactly the answer I wanted. Careful money buys good seasons.", mood: "HAPPY" }]);
    case "a:win":
      return withMenu([{ text: "That is the sentence I wanted to hear. Do not make me regret believing it.", mood: "HAPPY" }]);
    case "a:cup":
      return withMenu([{ text: "Cups are glory, yes, but the league pays the bills. Do both if you can.", mood: "NEUTRAL" }]);
    default:
      return dialogue("menu", c);
  }
}

/* ---------- lip sync ---------- */

export type Viseme = "sil" | "PP" | "FF" | "TH" | "DD" | "kk" | "CH" | "SS" | "nn" | "RR" | "aa" | "E" | "I" | "O" | "U";
export type VisemeKey = { t: number; v: Viseme; w: number };

/** Characters per second the president speaks at. The typewriter on screen uses the same number. */
export const SPEECH_CPS = 24;

const LETTER: Record<string, Viseme> = {
  a: "aa", e: "E", i: "I", o: "O", u: "U", y: "I",
  b: "PP", p: "PP", m: "PP",
  f: "FF", v: "FF",
  t: "DD", d: "DD", l: "DD",
  k: "kk", g: "kk", q: "kk", c: "kk", x: "kk",
  j: "CH", s: "SS", z: "SS",
  n: "nn", r: "RR", w: "U", h: "aa",
  // Arabic letters
  "ا": "aa", "أ": "aa", "إ": "I", "آ": "aa", "ى": "aa", "ة": "aa", "ه": "aa", "ح": "aa", "ع": "aa",
  "و": "U", "ي": "I", "ب": "PP", "م": "PP", "ف": "FF", "ث": "TH", "ذ": "TH", "ظ": "TH",
  "ت": "DD", "ط": "DD", "د": "DD", "ل": "DD", "ك": "kk", "ق": "kk", "خ": "kk", "غ": "kk",
  "ج": "CH", "ش": "CH", "س": "SS", "ص": "SS", "ز": "SS", "ض": "DD", "ن": "nn", "ر": "RR",
};

/** A rough but convincing mouth: one mouth shape per letter, vowels wide open, pauses at punctuation. */
export function visemeTrack(text: string, cps = SPEECH_CPS): VisemeKey[] {
  const out: VisemeKey[] = [];
  const step = 1 / cps;
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i].toLowerCase();
    if (/[.!?؟]/.test(ch)) { out.push({ t, v: "sil", w: 0 }); t += step * 6; continue; }
    if (/[,;:،؛]/.test(ch)) { out.push({ t, v: "sil", w: 0 }); t += step * 3; continue; }
    if (ch === " ") { out.push({ t, v: "sil", w: 0.1 }); t += step; continue; }
    const v = LETTER[ch];
    if (!v) { t += step; continue; }
    const vowel = v === "aa" || v === "E" || v === "I" || v === "O" || v === "U";
    out.push({ t, v, w: vowel ? 0.85 : 0.55 });
    t += step;
  }
  out.push({ t, v: "sil", w: 0 });
  return out;
}

/** How long a line takes to say, in seconds, including the pauses. */
export function speechSeconds(text: string, cps = SPEECH_CPS) {
  const track = visemeTrack(text, cps);
  return track[track.length - 1].t;
}

/** How many characters are visible after `seconds` of speech: the pauses are kept, so the text and the mouth stay together. */
export function charsAt(text: string, seconds: number, cps = SPEECH_CPS) {
  let t = 0;
  const step = 1 / cps;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (t > seconds) return i;
    t += /[.!?؟]/.test(ch) ? step * 6 : /[,;:،؛]/.test(ch) ? step * 3 : step;
  }
  return text.length;
}
