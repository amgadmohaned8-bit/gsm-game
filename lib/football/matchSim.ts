/**
 * Match simulation with a fixed seed.
 *
 * The same fixture always gives the same score and the same events, so two
 * managers who open the same match see the same result. Pass the same
 * `leagueKey` for everyone who shares a league (for now: the user id of the
 * league owner).
 */

import { GOAL_SHAPE, aiStyle, cardShape, formationEdge, loggedStyle, planForSquad, tacticBonus, type CardShape, type StyleId } from "@/lib/football/tactics";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { egyptRatings } from "@/lib/football/egypt";
import { africaRatings } from "@/lib/football/africa";
import { europeRatings } from "@/lib/football/europeClubs";
import { laligaRatings } from "@/lib/football/laliga";
import { serieaRatings } from "@/lib/football/seriea";
import { bundesligaRatings } from "@/lib/football/bundesliga";
import { pickScorers, type Squads } from "@/lib/football/goals";
import { STRENGTH_FLOOR, bestEleven, formations, squads as baseSquads, type FormationName, type Player, type Position } from "@/lib/football/squads";
import { absenceOn, availableSquad } from "@/lib/football/availability";
import { defaultSpecialist, type SetPieceJob } from "@/lib/football/setPieces";

export type MatchEvent = {
  minute: number;
  text: string;
  type: "goal" | "chance" | "save" | "whistle" | "foul" | "pen_miss" | "disallowed" | "sub" | "possession" | "pass" | "corner" | "offside" | "injury" | "kick";
  /** goals, chances: who attacks. fouls: the side that was fouled */
  team?: "home" | "away";
  /** a goal scored from the penalty spot */
  pen?: boolean;
  /** a foul that ended in a card (the player is the one who committed it) */
  card?: "yellow" | "red";
  /** pen_miss: true when the keeper saved it */
  saved?: boolean;
  /** kick: a penalty in the shoot-out, and whether it went in */
  scored?: boolean;
  /** a substitution: the man going off */
  out?: string;
  outId?: string;
  /** goals: who scored and who set it up */
  player?: string;
  playerId?: string;
  assist?: string;
  assistId?: string;
  /** the final whistle carries the two elevens that played */
  lineups?: { home: PlayedLineup; away: PlayedLineup };
};

export type SimulationResult = {
  home_score: number;
  away_score: number;
  events: MatchEvent[];
  /** the eleven each side actually played, when the server says so */
  homeXi?: { formation: string; ids: string[] };
  awayXi?: { formation: string; ids: string[] };
};

// starting strength of each club (not player ratings)
const clubRatings: Record<string, number> = {
  "man-city": 92,
  arsenal: 90,
  liverpool: 89,
  chelsea: 86,
  "man-united": 85,
  tottenham: 84,
  newcastle: 83,
  "aston-villa": 82,
  brighton: 80,
  "crystal-palace": 77,
  "nottingham-forest": 76,
  fulham: 75,
  everton: 74,
  brentford: 74,
  bournemouth: 73,
  leeds: 72,
  ipswich: 70,
  sunderland: 70,
  coventry: 69,
  "hull-city": 68,
};

/**
 * How a computer club's season goes compared with its usual level: a good or a bad year, between -4 and +4.
 * Fixed for a club and a season, so everybody sees the same one. The manager's own club does not drift
 * (its strength comes from the squad the manager builds).
 */
export function formOf(clubId: string, season: string): number {
  const r = seedFromString(`${clubId}|${season}|form`) / 4294967296;
  return Math.round((r * 2 - 1) * 4 * 10) / 10;
}

/**
 * How much of the gap between two ratings counts in a match (the rest is football being football).
 *
 * The old 0.9 was calibrated so a side six points stronger won 57% at home, and it made a built
 * squad almost worthless: ten rating points of eleven were worth 0.45 goals, less than a single
 * style multiplier, so a manager who signed better players could still be beaten by a club that
 * merely played the right shape. 1.6 doubles the worth of a point, from 0.045 goals to 0.08.
 * Over four thousand simulated matches per case: a six-point better eleven at home now wins 71%
 * (was 58%), a ten-point one 82% (was 66%), the same edge away wins 49% and 66% (was 42% and
 * 50%), and a level match is untouched at 46%/27%/27% because the base 1.35/1.15 still carries
 * the home edge on its own.
 */
const GAP = 1.6;
/** One rating point of home advantage: two made the same six-point gap worth 57% at home and only
    39% away, which is not how a real league behaves. */
const HOME_ADVANTAGE = 1;

// The league's own file comes before the European cup list, so a Serie A club is
// rated by seriea.ts even though it also plays in Europe.
export function getRating(clubId: string) {
  return clubRatings[clubId] ?? egyptRatings[clubId] ?? africaRatings[clubId] ?? serieaRatings[clubId] ?? europeRatings[clubId] ?? laligaRatings[clubId] ?? bundesligaRatings[clubId] ?? 72;
}

// ---- seeded random numbers ----

function seedFromString(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

function createRng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A penalty is a duel with the keeper: a 90 puts most of them away, a 62 gives him a real chance. */
function penaltyChance(rating: number): number {
  return Math.max(0.55, Math.min(0.92, 0.5 + (rating - 62) * 0.014));
}

/** A free kick in range is a shot, not a goal: even the best dead-ball man beats the wall and the keeper once in a while. */
function freeKickChance(rating: number): number {
  return Math.max(0.05, Math.min(0.2, (rating - 62) * 0.0055));
}

/** A corner is a chance, and a good delivery turns a few of them into a goal. */
function cornerChance(rating: number): number {
  return Math.max(0.07, Math.min(0.24, (rating - 60) * 0.008));
}

/** Changes to one match: squad strength on top of the club rating, or a score that is already decided. */
export type SimOptions = {
  homeBonus?: number;
  awayBonus?: number;
  /** how each side plays (only given for the manager's match): changes how many goals there are */
  homeStyle?: StyleId;
  awayStyle?: StyleId;
  /** what the manager's cards do to his own match: goals for and against, and bookings */
  homeCards?: CardShape;
  awayCards?: CardShape;
  fixed?: { home: number; away: number };
  /**
   * A match played on neutral ground: neither side carries the home advantage. A cup final is
   * played there, so the side drawn first is not given the point it gets for hosting.
   */
  neutral?: boolean;
  /** the manager's chosen penalty taker (player id), for his own club */
  homePen?: string;
  awayPen?: string;
  /** the free-kick taker and the corner taker, for the manager's own club */
  homeFK?: string;
  awayFK?: string;
  homeCO?: string;
  awayCO?: string;
  /** the eleven the manager really fields (formation and player ids), for his own club */
  homeXi?: LineupInfo;
  awayXi?: LineupInfo;
  /** squads to pick the scorers from (club id -> players) */
  squads?: Squads;
  /**
   * Which league's injuries and bans apply here, and on which of its days. A tie played outside
   * the league (the cup, the Super Cup, the CAF and European cups) borrows the league's list, the
   * way the cup always has: without this the absence lookup uses the tie's own key and a matchday
   * of 200 or more, where no league absence can ever land, so nobody is ever out.
   */
  absenceKey?: string;
  absenceMatchday?: number;
};

export type LineupInfo = { formation: string; ids: string[]; /** the seven behind the eleven */ bench?: string[] };

/** the eleven that actually played, with the numbers the report shows, so nobody is left out of the ratings */
export type PlayedLineup = { formation: string; ids: string[]; bench?: string[]; players?: { id: string; name: string; position: Player["position"]; rating: number }[] };

const AI_FORMATIONS: FormationName[] = ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "4-3-3", "4-4-2"];

/**
 * The seven behind an eleven: the manager's own when he picked them, otherwise the best seven left.
 * Any position goes on the bench; the only limit is the seven places, and his order is kept so the
 * first man he listed is the first one he would bring on.
 */
function derivedBench(avail: Player[], xi: Player[], chosen?: string[]): Player[] {
  const inXi = new Set(xi.map((p) => p.id));
  const rest = avail.filter((p) => !inXi.has(p.id));
  if (chosen) {
    const byId = new Map(rest.map((p) => [p.id, p]));
    const out: Player[] = [];
    for (const id of chosen) {
      const p = byId.get(id);
      if (!p || out.includes(p)) continue;
      if (out.length >= 7) break;
      out.push(p);
    }
    return out;
  }
  return [...rest].sort((a, b) => b.rating - a.rating).slice(0, 7);
}

/**
 * The shape a computer club plays: the one that suits its own style and the players it actually has,
 * instead of a shape drawn from a hash. A club that presses wants a shape that presses; a club with
 * three centre-backs should not be told to play four at the back. Nothing about its players changes.
 */
function aiPlan(club: string, avail: Player[]): { formation: FormationName; bonus: number; cards: CardShape } {
  const style = aiStyle(club);
  const { formation, tactic } = planForSquad(avail, style);
  const xi = bestEleven(avail, formation);
  /* A computer club's tactic is worth exactly what a manager's is worth: the same function, the same
     weight. Before this it was worth no rating points at all and only shaped the goals, so every
     point of tactical quality a manager added made him more dominant by construction. */
  return { formation, bonus: tacticBonus(tactic, xi, formation), cards: cardShape(tactic) };
}

/** The eleven that plays and the seven behind it: the manager's own, or the usual one of a computer club. */
function lineupFor(club: string, avail: Player[], given?: LineupInfo, shape?: FormationName): { formation: string; xi: Player[]; bench: Player[] } {
  if (given) {
    const byId = new Map(avail.map((p) => [p.id, p]));
    const shape = formations[given.formation as FormationName];
    // one missing starter costs him that one place, not his whole eleven: every man
    // still available keeps the slot he was given, and only the empty places are
    // filled, each with the best available player of that slot's position
    if (shape && given.ids.length === 11) {
      const slots: Position[] = [
        "GK",
        ...Array<Position>(shape.DF).fill("DF"),
        ...Array<Position>(shape.MF).fill("MF"),
        ...Array<Position>(shape.FW).fill("FW"),
      ];
      const used = new Set<string>();
      // every man who is still at the club keeps the slot he was given, so a stand-in
      // may not take a place that belongs to a starter who is available
      const reserved = new Set(given.ids.filter((id) => byId.has(id)));
      const xi: Player[] = [];
      for (let i = 0; i < given.ids.length; i++) {
        const p = byId.get(given.ids[i]);
        if (p && !used.has(p.id)) {
          used.add(p.id);
          xi.push(p);
          continue;
        }
        const stand = avail
          .filter((x) => x.position === slots[i] && !used.has(x.id) && !reserved.has(x.id))
          .sort((a, b) => b.rating - a.rating)[0];
        if (stand) {
          used.add(stand.id);
          xi.push(stand);
        }
      }
      if (xi.length === 11) {
        return { formation: given.formation, xi, bench: derivedBench(avail, xi, given.bench) };
      }
    }
    const xi = given.ids.map((id) => byId.get(id)).filter(Boolean) as Player[];
    if (xi.length === 11) {
      return { formation: given.formation, xi, bench: derivedBench(avail, xi, given.bench) };
    }
  }
  const formation = shape ?? aiPlan(club, avail).formation;
  const xi = bestEleven(avail, formation);
  /* A club short of a line still fields eleven men: the empty places go to the best players left,
     so a thin squad is weaker in the right places rather than a man short all over the pitch. */
  if (xi.length < 11) {
    const used = new Set(xi.map((p) => p.id));
    for (const p of avail.filter((x) => !used.has(x.id)).sort((a, b) => b.rating - a.rating)) {
      if (xi.length >= 11) break;
      xi.push(p);
      used.add(p.id);
    }
  }
  return { formation, xi, bench: derivedBench(avail, xi) };
}

export type FixtureKey = SimOptions & {
  leagueKey: string;
  season: string;
  matchday: number;
  homeClub: string;
  awayClub: string;
  /**
   * Where to look up injuries and bans, when that is not the seed key. A cup tie
   * is seeded by its own key (so the draw stays what it was) but the men missing
   * are the league's: the key is the manager's league and the matchday is the
   * league round the tie sits after.
   */
  absenceKey?: string;
  absenceMatchday?: number;
  /**
   * Play only the thirty minutes after ninety: extra time, for a tie that is still level.
   * Same engine, same elevens, its own seed. A fixture without this flag is played exactly as
   * it always was, so no result that has already been played moves.
   */
  extraTime?: boolean;
};

export function simulateFixture(key: FixtureKey): SimulationResult {
  const ET = key.extraTime === true;
  // the extra period gets its own random stream: the ninety keeps the one it always had
  const tag = ET ? ["et"] : [];
  /** a minute of the match, moved into 91-120 when this is the extra period */
  const at = (m: number) => (ET ? 91 + Math.min(29, Math.floor(((m < 1 ? 1 : m) - 1) * 30 / 89)) : m);
  const rng = createRng(
    seedFromString(
      [key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, ...tag].join("|")
    )
  );

  const pool = key.squads ?? baseSquads;
  const friendly = key.leagueKey.startsWith("friendly");
  // the league whose injuries and bans apply here (a cup tie borrows the league's)
  const absenceKey = key.absenceKey ?? key.leagueKey;
  const absenceDay = key.absenceMatchday ?? key.matchday;
  const eligible = (club: string) => {
    const squad = pool[club] ?? [];
    return friendly ? squad : availableSquad(squad, absenceKey, key.season, absenceDay);
  };
  /* The strength that plays is the average of the eleven that plays. Not a club rating with a
     squad delta on top: the men on the pitch are the strength, so a manager who builds a better
     squad is stronger for it and a club that sold its best players is weaker for it, without a
     ceiling. Injuries are already in it, because an injured man is not in the eleven. The static
     club ratings are kept for the work that compares clubs across leagues (the cup and the
     continental seeding), where one calibrated number per club is what keeps those draws sane. */
  const homeAvail = eligible(key.homeClub);
  const awayAvail = eligible(key.awayClub);
  const homeAi = key.homeXi ? null : aiPlan(key.homeClub, homeAvail);
  const awayAi = key.awayXi ? null : aiPlan(key.awayClub, awayAvail);
  const homeLu = lineupFor(key.homeClub, homeAvail, key.homeXi, homeAi?.formation);
  const awayLu = lineupFor(key.awayClub, awayAvail, key.awayXi, awayAi?.formation);
  const strengthOf = (lu: { xi: Player[] }) =>
    lu.xi.length ? Math.max(STRENGTH_FLOOR, lu.xi.reduce((sum, p) => sum + p.rating, 0) / lu.xi.length) : STRENGTH_FLOOR;
  const homeForm = key.homeBonus === undefined ? formOf(key.homeClub, key.season) : 0;
  const awayForm = key.awayBonus === undefined ? formOf(key.awayClub, key.season) : 0;
  /* The eleven's average is the strength. On top of it the club's own points: the tactic and the
     armband, and the style matchup, which the caller folds into the same number. Then home
     advantage, then the season's form (a computer club's, never the manager's own). */
  const homeRating = strengthOf(homeLu) + (key.homeBonus ?? homeAi?.bonus ?? 0) + (key.neutral ? 0 : HOME_ADVANTAGE) + homeForm;
  const awayRating = strengthOf(awayLu) + (key.awayBonus ?? awayAi?.bonus ?? 0) + awayForm;
  const difference = ((homeRating - awayRating) * GAP) / 20;

  const hs = key.homeStyle ? GOAL_SHAPE[key.homeStyle] : null;
  const as = key.awayStyle ? GOAL_SHAPE[key.awayStyle] : null;
  const hc = key.homeCards ?? homeAi?.cards;
  const ac = key.awayCards ?? awayAi?.cards;
  /* Thirty minutes is a third of a match, so each side expects a third of the goals it would expect
     over ninety. The same strength gap, the same style multipliers and the same cards as the first
     ninety: only the length of the period is different. */
  const span = ET ? 30 / 90 : 1;
  const homeExpected = Math.max(0.4, Math.min(3.4, (1.35 + difference) * (hs?.scores ?? 1) * (as?.concedes ?? 1) * (hc?.scores ?? 1) * (ac?.concedes ?? 1))) * span;
  const awayExpected = Math.max(0.3, Math.min(3.0, (1.15 - difference) * (as?.scores ?? 1) * (hs?.concedes ?? 1) * (ac?.scores ?? 1) * (hc?.concedes ?? 1))) * span;

  const homeName = clubs.find((c) => c.id === key.homeClub)?.name ?? key.homeClub;
  const awayName = clubs.find((c) => c.id === key.awayClub)?.name ?? key.awayClub;

  const sides = ["home", "away"] as const;
  type Side = (typeof sides)[number];
  const other = (s: Side): Side => (s === "home" ? "away" : "home");
  const nameOfSide = (s: Side) => (s === "home" ? homeName : awayName);
  /* A card belongs to a man who is playing: the eleven on the pitch, never the bench and never a
     man who stayed in the stands. The sending-off path below looks the carded man up in that same
     eleven, so with this list it always finds him. */
  const outfield = (s: Side) => (s === "home" ? homeLu.xi : awayLu.xi).filter((p) => p.position !== "GK");
  // defenders and midfielders pick up more cards than forwards
  const CARD_W = { DF: 1.35, MF: 1.2, FW: 0.75, GK: 0 } as const;
  const er = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "incidents", ...tag].join("|")));
  const someone = (s: Side, roll = er()) => {
    const l = outfield(s);
    if (!l.length) return undefined;
    const total = l.reduce((n, p) => n + CARD_W[p.position], 0);
    let at = roll * total;
    for (const p of l) { at -= CARD_W[p.position]; if (at < 0) return p; }
    return l[l.length - 1];
  };

  /* ---- the match is played as attacks ---------------------------------------
     The score is not drawn from a curve any more. Every side gets the attacks its strength, its own
     plan and the plan against it deserve, and an attack ends in a shot that goes in, a shot the
     keeper saves, a shot that misses, a corner, an offside, or nothing at all. The goals are the
     shots that went in, and every number on the statistics screen is counted from these same events,
     so what the screen says is what happened on the pitch.

     The expected goals are still the ones the league was calibrated with: the same strength gap, the
     same style multipliers and the same three cards. They no longer become a score on their own; they
     decide how many shots a side gets and how good those shots are. */
  const ev = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "attacks", ...tag].join("|")));
  type Shot = { minute: number; side: Side; onTarget: boolean; goal: boolean };
  const shots: Shot[] = [];
  /** Shots a side gets: more when it expects more goals, and never so few that the goals it expects could not be scored. */
  const shotCount = (xg: number) => Math.max(4, Math.min(26, Math.round(Math.max(11 * Math.pow(xg / 1.35, 0.55), xg / (0.24 * 0.62)))));
  /** The share of its shots a side puts on target. */
  const onTargetRate = (xg: number) => Math.max(0.22, Math.min(0.46, 0.31 + 0.06 * (xg / 1.35 - 1)));
  const rate: Record<Side, { ot: number; pGoal: number }> = { home: { ot: 0.31, pGoal: 0.1 }, away: { ot: 0.31, pGoal: 0.1 } };
  const plan = (s: Side, xg: number) => {
    const n = shotCount(xg);
    const ot = onTargetRate(xg);
    // the finishing that turns those shots into exactly the goals this side expects
    const pGoal = Math.max(0.04, Math.min(0.62, xg / (n * ot)));
    rate[s] = { ot, pGoal };
    for (let i = 0; i < n; i++) {
      const minute = at(2 + Math.floor(ev() * 87));
      const onTarget = ev() < ot;
      const scored = ev() < pGoal;
      shots.push({ minute, side: s, onTarget, goal: onTarget && scored });
    }
  };
  plan("home", homeExpected);
  plan("away", awayExpected);

  /* Fouls and cards. Every foul is an event of its own, so the fouls column on the screen is what the
     referee actually gave, not a number worked out afterwards. A friendly has no cards: nobody is
     booked or sent off. */
  const incidents: MatchEvent[] = [];
  const hFouls = key.homeCards?.fouls ?? 1;
  const aFouls = key.awayCards?.fouls ?? 1;
  const reds: { side: Side; minute: number }[] = [];
  for (const s of ET ? [] : sides) {
    const n = Math.round((10 + er() * 5) * (s === "home" ? hFouls : aFouls));
    for (let i = 0; i < n; i++) {
      const minute = 1 + Math.floor(er() * 89);
      const p = someone(s);
      const roll = er();
      const card = !friendly && roll < 0.004 ? ("red" as const) : !friendly && roll < 0.06 ? ("yellow" as const) : undefined;
      incidents.push({
        minute,
        type: "foul",
        team: other(s),
        card,
        player: p?.name,
        playerId: p?.id,
        text:
          card === "red"
            ? `Red card! ${p?.name ?? "A player"} (${nameOfSide(s)}) is sent off.`
            : card === "yellow"
              ? `Yellow card for ${p?.name ?? "a player"} (${nameOfSide(s)}).`
              : `Foul by ${nameOfSide(s)}.`,
      });
      if (card === "red") reds.push({ side: s, minute });
    }
  }

  /* Ten men: the side that lost a man loses the best chance it had left, and the other side gets one more. */
  for (const red of reds) {
    const late = shots.filter((x) => x.side === red.side && x.minute > red.minute);
    const best = late.find((x) => x.goal) ?? late[late.length - 1];
    if (best) {
      best.goal = false;
      best.onTarget = true;
    }
    const extra = other(red.side);
    const onTarget = ev() < rate[extra].ot;
    shots.push({ minute: 10 + Math.floor(ev() * 80), side: extra, onTarget, goal: onTarget && ev() < rate[extra].pGoal });
  }

  /* A score another manager already saved is the score this match has: the attacks stay the same, and
     the goals are moved onto them (or taken off them) until the count is exactly right. */
  const target = key.fixed;
  if (target) {
    for (const s of sides) {
      const want = Math.max(0, Math.min(9, s === "home" ? target.home : target.away));
      const mine = shots.filter((x) => x.side === s);
      let have = mine.filter((x) => x.goal).length;
      for (const sh of mine.filter((x) => x.goal).sort((a, b) => b.minute - a.minute)) {
        if (have <= want) break;
        sh.goal = false;
        sh.onTarget = true;
        have -= 1;
      }
      for (const sh of mine.filter((x) => !x.goal).sort((a, b) => Number(b.onTarget) - Number(a.onTarget) || a.minute - b.minute)) {
        if (have >= want) break;
        sh.goal = true;
        sh.onTarget = true;
        have += 1;
      }
      while (have < want) {
        shots.push({ minute: 5 + Math.floor(ev() * 85), side: s, onTarget: true, goal: true });
        have += 1;
      }
    }
  }

  /**
   * The man who takes the job. A job the manager handed out goes to the man he named, and only
   * while that man can actually play: on the pitch, and not banned or hurt. A job nobody was given
   * (or a man who cannot play today) falls back to the best of the eleven at it, so a side never
   * wastes a free kick or a corner for want of a taker. The default is scored off the same eleven
   * the match fields, so it is the same on every device and on the server.
   */
  const specialist = (s: Side, homeId?: string, awayId?: string, job: SetPieceJob = "freeKick"): Player | undefined => {
    const id = s === "home" ? homeId : awayId;
    const club = s === "home" ? key.homeClub : key.awayClub;
    if (!id) return autoPick(s, job);
    const man = (pool[club] ?? []).find((x) => x.id === id);
    if (!man || man.position === "GK") return autoPick(s, job);
    // only a man in the eleven he actually fields can take a job
    const xi = s === "home" ? key.homeXi : key.awayXi;
    if (xi?.ids?.length && !xi.ids.includes(id)) return autoPick(s, job);
    return eligible(club).some((x) => x.id === id) ? man : autoPick(s, job);
  };

  /** the best of the eleven he fields at that job: the man who takes it when nobody was named */
  const autoPick = (s: Side, job: SetPieceJob): Player | undefined => {
    const lu = s === "home" ? homeLu : awayLu;
    const club = s === "home" ? key.homeClub : key.awayClub;
    const allowed = new Set(eligible(club).map((x) => x.id));
    return defaultSpecialist(lu.xi.filter((p) => allowed.has(p.id)), job);
  };

  /** the set-piece goal each side owes its specialist, written onto one of its goals further down */
  const setPieceGoal: { home?: { player: Player; job: "fk" | "co" }; away?: { player: Player; job: "fk" | "co" } } = {};
  const penalty = { home: false, away: false };
  /* Which of the two specialists takes one of his side's goals, on its own stream of random
     numbers: turning this on must not move a single other draw in the match, or every result
     already played would change with it. */
  const spRoll = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "setpiece", ...tag].join("|")));
  /* The minutes of a set piece nobody was named for are drawn from a stream of their own. A default
     taker is added to matches that used to have none, and drawing his minute from the match's own
     stream would move every later draw and change the scores of matches played after this ships.
     Off this stream the default changes nothing but the telling of the set pieces. */
  const autoRoll = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "setpiece-default", ...tag].join("|")));
  for (const s of ET ? [] : sides) {
    const namedFK = s === "home" ? key.homeFK : key.awayFK;
    const fk = specialist(s, key.homeFK, key.awayFK, "freeKick");
    if (fk) {
      incidents.push({ minute: 6 + Math.floor((namedFK ? er() : autoRoll()) * 82), type: "chance", team: s, text: `${fk.name} stands over a free kick for ${nameOfSide(s)}: over the wall, and the keeper pushes it round the post.` });
      // roughly one match in three his side's goal is his free kick
      if ((namedFK ? spRoll : autoRoll)() < 0.35) setPieceGoal[s] = { player: fk, job: "fk" };
    }
    const namedCO = s === "home" ? key.homeCO : key.awayCO;
    const co = specialist(s, key.homeCO, key.awayCO, "corner");
    if (co) {
      incidents.push({ minute: 10 + Math.floor((namedCO ? er() : autoRoll()) * 74), type: "corner", team: s, text: `Corner from ${co.name} for ${nameOfSide(s)}; the header is cleared off the line.` });
      // his corner is headed in, unless the free-kick taker already has the goal
      if (!setPieceGoal[s] && (namedCO ? spRoll : autoRoll)() < 0.3) setPieceGoal[s] = { player: co, job: "co" };
    }
  }
  // a penalty: his finishing decides it, and a side with no goal to show for it misses
  if (!ET && er() < 0.13) {
    const s: Side = er() < 0.5 ? "home" : "away";
    const minute = 5 + Math.floor(er() * 84);
    const taker = specialist(s, key.homePen, key.awayPen, "penalty");
    const chance = taker ? penaltyChance(taker.rating) : 0.78;
    const goals = shots.filter((x) => x.side === s && x.goal);
    if (goals.length && er() < chance) penalty[s] = true;
    else incidents.push({ minute, type: "pen_miss", team: s, saved: er() < 0.6, text: `${nameOfSide(s)} miss a penalty.` });
  }

  const homeGoalShots = shots.filter((x) => x.side === "home" && x.goal).sort((a, b) => a.minute - b.minute);
  const awayGoalShots = shots.filter((x) => x.side === "away" && x.goal).sort((a, b) => a.minute - b.minute);
  const homeGoals = homeGoalShots.length;
  const awayGoals = awayGoalShots.length;

  const events: MatchEvent[] = [];

  const seedKey = [key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, ...tag].join("|");
  // who scores depends on how the club plays: the style it used (my club) or its usual one (the computer clubs)
  const homePlay = key.homeStyle ?? loggedStyle(key.season, key.matchday, key.homeClub) ?? aiStyle(key.homeClub);
  const awayPlay = key.awayStyle ?? loggedStyle(key.season, key.matchday, key.awayClub) ?? aiStyle(key.awayClub);
  /* ---- substitutions -------------------------------------------------------
     An injured man makes way, and so does one sacrificed after a red card. The rate is the season
     model's own: 1.5% for one player in one match, so a side is hurt in about one match in six and a
     manager uses a change now and then rather than every week. Three at most, which is what a bench of
     seven is for. */
  const IN_MATCH_INJURY = 0.015;
  const SUB_LIMIT = 3;
  const forced: { minute: number; side: "home" | "away"; out: Player; why: "injury" | "red" }[] = [];
  /* A red card is not a substitution: the sent-off man leaves the pitch and nobody comes on for him,
     so the side really plays with ten. The men who can still score, shoot or be booked are the ones
     on the pitch at that minute, which is what the lists below are built from. */
  for (const side of friendly || ET ? [] : (["home", "away"] as const)) {
    const lu = side === "home" ? homeLu : awayLu;
    for (const p of lu.xi) {
      if (rng() >= IN_MATCH_INJURY) continue;
      forced.push({ minute: 8 + Math.floor(rng() * 70), side, out: p, why: "injury" });
      break;
    }
  }
  const changed: Record<"home" | "away", Set<string>> = { home: new Set(), away: new Set() };
  // the men who actually came on: they can score, a substitute left on the bench cannot
  const cameOn: Record<"home" | "away", Player[]> = { home: [], away: [] };
  for (const f of forced.sort((a, b) => a.minute - b.minute)) {
    if (changed[f.side].size >= SUB_LIMIT * 2) continue;
    const lu = f.side === "home" ? homeLu : awayLu;
    if (changed[f.side].has(f.out.id)) continue;
    const spare = lu.bench.filter((p) => !changed[f.side].has(p.id));
    const on =
      f.out.position === "GK"
        ? spare.find((p) => p.position === "GK")
        : spare.find((p) => p.position === f.out.position) ?? spare.find((p) => p.position !== "GK");
    if (!on) continue;
    changed[f.side].add(on.id);
    changed[f.side].add(f.out.id);
    events.push({
      minute: f.minute,
      type: "sub",
      team: f.side,
      player: on.name,
      playerId: on.id,
      out: f.out.name,
      outId: f.out.id,
      text:
        f.why === "injury"
          ? `${on.name} comes on for ${f.out.name}, who cannot carry on (${nameOfSide(f.side)}).`
          : `${on.name} comes on for ${f.out.name} as ${nameOfSide(f.side)} reorganise after the red card.`,
    });
    cameOn[f.side].push(on);
  }

  // goals go to the eleven that played and to the substitutes who actually came on
  // the men on the pitch are the men who can score: the eleven plus whoever came on, and nothing else
  /* Who was on the pitch, and when. A man who went off - substituted or sent off - cannot score,
     shoot, assist or be booked after he has gone; a substitute can only do it after he came on. */
  const leftAt: Record<"home" | "away", { id: string; minute: number }[]> = { home: [], away: [] };
  for (const e of events) {
    if (e.type !== "sub" || !e.outId || !e.team) continue;
    leftAt[e.team].push({ id: e.outId, minute: e.minute });
  }
  const cameOnAt = (side: "home" | "away", id: string): number => {
    const s2 = events.find((e) => e.type === "sub" && e.team === side && e.playerId === id);
    return s2 ? s2.minute : Number.POSITIVE_INFINITY;
  };
  const onPitchAt = (side: "home" | "away", minute: number): Player[] => {
    const lu = side === "home" ? homeLu : awayLu;
    const gone = new Set(leftAt[side].filter((x) => x.minute <= minute).map((x) => x.id));
    return [...lu.xi, ...cameOn[side].filter((p) => cameOnAt(side, p.id) <= minute)].filter((p) => !gone.has(p.id));
  };

  /* A card belongs to a man who was on the pitch when the referee gave it. The card is drawn from the
     eleven, so the man picked can be one who had already gone off; when that happens the card is
     moved to a man who was playing. Its own stream, so no other draw in the match moves and no score
     changes - only the name on the card. */
  const moveRng = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "on-pitch-cards", ...tag].join("|")));
  for (const inc of [...incidents].sort((a, b) => a.minute - b.minute)) {
    if (!inc.card || !inc.playerId || !inc.team) continue;
    const side: "home" | "away" = inc.team === "home" ? "away" : "home";
    const playing = onPitchAt(side, inc.minute).filter((p) => p.position !== "GK");
    if (!playing.length || playing.some((p) => p.id === inc.playerId)) continue;
    const total = playing.reduce((n, p) => n + CARD_W[p.position], 0);
    let at2 = moveRng() * total;
    let chosen = playing[playing.length - 1];
    for (const p of playing) { at2 -= CARD_W[p.position]; if (at2 < 0) { chosen = p; break; } }
    inc.player = chosen.name;
    inc.playerId = chosen.id;
    inc.text =
      inc.card === "red"
        ? `Red card! ${chosen.name} (${nameOfSide(side)}) is sent off.`
        : `Yellow card for ${chosen.name} (${nameOfSide(side)}).`;
  }
  for (const inc of incidents) {
    if (inc.card !== "red" || !inc.playerId || !inc.team) continue;
    const side: "home" | "away" = inc.team === "home" ? "away" : "home";
    leftAt[side].push({ id: inc.playerId, minute: inc.minute });
  }

  /* A second yellow in the same match is a red and the man goes off. It does not touch the score: the
     ten-men adjustment below stays with the straight reds, so a fixture replayed from its seed still
     gives the score it always gave. */
  const booked: Record<string, number> = {};
  for (const inc of [...incidents].sort((a, b) => a.minute - b.minute)) {
    if (inc.card !== "yellow" || !inc.playerId || !inc.team) continue;
    const k2 = `${inc.team}|${inc.playerId}`;
    booked[k2] = (booked[k2] ?? 0) + 1;
    if (booked[k2] < 2) continue;
    const side: "home" | "away" = inc.team === "home" ? "away" : "home";
    inc.card = "red";
    inc.text = `Second yellow, and it is red: ${inc.player} (${nameOfSide(side)}) is sent off.`;
    leftAt[side].push({ id: inc.playerId, minute: inc.minute });
  }

  const homeGone = new Set(leftAt.home.map((x) => x.id));
  const awayGone = new Set(leftAt.away.map((x) => x.id));
  const homePitch = [...homeLu.xi, ...cameOn.home].filter((p) => !homeGone.has(p.id));
  const awayPitch = [...awayLu.xi, ...cameOn.away].filter((p) => !awayGone.has(p.id));
  const homeWho = pickScorers(homePitch, homeGoals, `${seedKey}|h`, homePitch, homePlay);
  const awayWho = pickScorers(awayPitch, awayGoals, `${seedKey}|a`, awayPitch, awayPlay);

  const goalEvent = (team: "home" | "away", name: string, who: ReturnType<typeof pickScorers>[number] | undefined, minute: number): MatchEvent => ({
    minute,
    text: who ? `GOAL! ${who.scorer.name} (${name})${who.assist ? `, assist ${who.assist.name}` : ""}` : `GOAL! ${name} score!`,
    type: "goal",
    team,
    player: who?.scorer.name,
    playerId: who?.scorer.id,
    assist: who?.assist?.name,
    assistId: who?.assist?.id,
  });

  for (let i = 0; i < homeGoals; i++) events.push(goalEvent("home", homeName, homeWho[i], homeGoalShots[i].minute));
  for (let i = 0; i < awayGoals; i++) events.push(goalEvent("away", awayName, awayWho[i], awayGoalShots[i].minute));

  /* A goal belongs to a man who was playing at that minute. The scorer draw takes the whole list of
     men who played - the eleven and whoever came on - so a substitute can be handed a goal from
     before he came on. When that happens the credit moves to a man who was on the pitch then. Its own
     stream, so the score and every other name stay exactly as they were. */
  const creditRng = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "on-pitch-goals", ...tag].join("|")));
  const GOAL_W: Record<Player["position"], number> = { GK: 0, DF: 0.7, MF: 2.6, FW: 6 };
  const pickFrom = (list: Player[], weight: (p: Player) => number): Player | undefined => {
    const total = list.reduce((n, p) => n + weight(p), 0);
    if (!list.length || total <= 0) return undefined;
    let at3 = creditRng() * total;
    for (const p of list) { at3 -= weight(p); if (at3 < 0) return p; }
    return list[list.length - 1];
  };
  for (const e of events) {
    if (e.type !== "goal" || !e.team) continue;
    const playing = onPitchAt(e.team, e.minute);
    if (!playing.length) continue;
    let moved = false;
    if (e.playerId && !playing.some((p) => p.id === e.playerId)) {
      const man = pickFrom(playing, (p) => GOAL_W[p.position] * Math.pow(Math.max(p.rating, 40) / 75, 4));
      if (man) { e.player = man.name; e.playerId = man.id; moved = true; }
    }
    if (e.assistId && (!playing.some((p) => p.id === e.assistId) || e.assistId === e.playerId)) {
      const man = pickFrom(playing.filter((p) => p.id !== e.playerId), (p) => (p.position === "GK" ? 0.05 : 1.2));
      if (man) { e.assist = man.name; e.assistId = man.id; moved = true; }
      else { e.assist = undefined; e.assistId = undefined; moved = true; }
    }
    if (moved) e.text = `GOAL! ${e.player} (${nameOfSide(e.team)})${e.assist ? `, assist ${e.assist}` : ""}`;
  }

  // a converted penalty is the first goal of that side, from the spot
  for (const s of sides) {
    if (!penalty[s]) continue;
    const g = events.find((e) => e.type === "goal" && e.team === s);
    const takerId = s === "home" ? key.homePen : key.awayPen;
    const taker = takerId ? (pool[s === "home" ? key.homeClub : key.awayClub] ?? []).find((x) => x.id === takerId) : undefined;
    // the taker has to be a man who was playing when the penalty was given, not merely in the squad
    const takerOk =
      taker &&
      !!g &&
      onPitchAt(s, g.minute).some((p) => p.id === taker.id) &&
      (friendly ? true : !absenceOn(key.absenceKey ?? key.leagueKey, key.season, taker.id, key.absenceMatchday ?? key.matchday)) &&
      taker.position !== "GK";
    if (g && takerOk) { g.player = taker.name; g.playerId = taker.id; }
    if (g) { g.pen = true; g.assist = undefined; g.assistId = undefined; g.text = `GOAL from the penalty spot! ${g.player ?? ""} (${nameOfSide(s)})`.replace("!  ", "! "); }
  }

  // a free kick or a corner that went in is one of the goals above, told properly
  for (const s of sides) {
    const sp = setPieceGoal[s];
    if (!sp) continue;
    const open = events.filter((e) => e.type === "goal" && e.team === s && !e.pen);
    const g = open[open.length - 1];
    if (!g) continue;
    // a dead-ball man who had already gone off cannot take it: the goal keeps the scorer it was drawn with
    if (!onPitchAt(s, g.minute).some((p) => p.id === sp.player.id)) continue;
    if (sp.job === "fk") {
      g.player = sp.player.name;
      g.playerId = sp.player.id;
      g.assist = undefined;
      g.assistId = undefined;
      g.text = `Free kick! ${sp.player.name} bends it over the wall and in for ${nameOfSide(s)}.`;
    } else if (g.playerId !== sp.player.id) {
      g.assist = sp.player.name;
      g.assistId = sp.player.id;
      g.text = `Corner from ${sp.player.name}: ${g.player ?? nameOfSide(s)} rises and heads it in.`;
    } else {
      // the taker is the man who headed it in: nobody assists his own goal
      g.assist = undefined;
      g.assistId = undefined;
      g.text = `Corner from ${sp.player.name}, and he heads his own delivery in for ${nameOfSide(s)}.`;
    }
  }
  events.push(...incidents);

  /* ---- the rest of the attacks ---------------------------------------------
     Every shot that did not go in is an event of its own, with the man who took it, and so are the
     corners, the offsides and the spells of possession. These are the numbers the statistics screen
     counts, so a side that had the ball and did nothing with it now shows exactly that. */
  const SHOOT_W = { GK: 0, DF: 0.5, MF: 2.4, FW: 4.6 } as const;
  const shooterOf = (s: Side, minute: number): Player | undefined => {
    const list = onPitchAt(s, minute).filter((p) => p.position !== "GK");
    if (!list.length) return undefined;
    const total = list.reduce((n, p) => n + SHOOT_W[p.position], 0);
    let at = ev() * total;
    for (const p of list) { at -= SHOOT_W[p.position]; if (at < 0) return p; }
    return list[list.length - 1];
  };
  const shotEvents: MatchEvent[] = [];
  for (const sh of shots) {
    if (sh.goal) continue;
    const who = shooterOf(sh.side, sh.minute);
    const name = nameOfSide(sh.side);
    shotEvents.push(
      sh.onTarget
        ? {
            minute: sh.minute,
            type: "save",
            team: sh.side,
            player: who?.name,
            playerId: who?.id,
            text: `${who ? `${who.name} (${name}) forces a save` : `A shot from ${name} is kept out`}: the keeper gets a hand to it.`,
          }
        : {
            minute: sh.minute,
            type: "chance",
            team: sh.side,
            player: who?.name,
            playerId: who?.id,
            text: `${who ? `${who.name} shoots` : "A shot goes"} wide for ${name}.`,
          }
    );
  }

  /* possession: the share of the ball the ratings and the two styles give each side, shown as the
     spells each side actually had it. A side that sits deep sees less of it, and the screen says so. */
  const attackEvents: MatchEvent[] = [];
  const SPELLS = 20;
  const possBias = (st?: StyleId) =>
    st === "possession" ? 0.07 : st === "press" ? 0.03 : st === "counter" ? -0.05 : st === "bus" ? -0.08 : st === "longball" ? -0.03 : 0;
  const control = Math.max(0.33, Math.min(0.67, 0.5 + (homeRating - awayRating) * 0.009 + possBias(homePlay) - possBias(awayPlay)));
  const homeSpells = Math.max(1, Math.min(SPELLS - 1, Math.round(SPELLS * control)));
  // the spells, the corners and the offsides belong to the ninety: extra time is its attacks only
  const spellSides: ["home" | "away", number][] = ET ? [] : [["home", homeSpells], ["away", SPELLS - homeSpells]];
  const SPELL_TEXT = [
    (n: string) => `${n} keep the ball, probing from the back.`,
    (n: string) => `${n} settle into a spell of possession.`,
    (n: string) => `${n} switch play from left to right.`,
    (n: string) => `${n} work it patiently down the right.`,
    (n: string) => `${n} slow it down, keeping the ball.`,
    (n: string) => `${n} push forward in numbers.`,
  ];
  for (const [s, n] of spellSides) {
    for (let i = 0; i < n; i++) {
      attackEvents.push({
        minute: 2 + Math.floor(ev() * 88),
        type: ev() < 0.5 ? "possession" : "pass",
        team: s,
        text: SPELL_TEXT[i % SPELL_TEXT.length](nameOfSide(s)),
      });
    }
    // corners come off the pressure a side builds: the more it shoots, the more it forces
    const corners = Math.round(shots.filter((x) => x.side === s).length * 0.42 + ev() * 1.4);
    const co = specialist(s, key.homeCO, key.awayCO, "corner");
    for (let i = 0; i < corners; i++) {
      attackEvents.push({
        minute: 3 + Math.floor(ev() * 86),
        type: "corner",
        team: s,
        text: co ? `Corner from ${co.name} for ${nameOfSide(s)}; it is cleared at the near post.` : `Corner to ${nameOfSide(s)}. The keeper punches clear.`,
      });
    }
    const offsides = Math.round(1 + ev() * 3);
    for (let i = 0; i < offsides; i++) {
      attackEvents.push({ minute: 3 + Math.floor(ev() * 86), type: "offside", team: s, text: `${nameOfSide(s)} break, and the flag goes up.` });
    }
  }
  events.push(...shotEvents, ...attackEvents);

  // now and then the VAR takes a goal away (offside, a foul in the build-up). It never touches the score:
  // the goal was never counted. Its own random stream, so the scores of every fixture stay what they were.
  const vr = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "var", ...tag].join("|")));
  if (!ET && vr() < 0.14) {
    const s: Side = vr() < 0.5 ? "home" : "away";
    const attackers = (friendly ? (s === "home" ? homeLu.xi : awayLu.xi) : eligible(s === "home" ? key.homeClub : key.awayClub)).filter((p) => p.position === "FW" || p.position === "MF");
    const who = attackers.length ? attackers[Math.floor(vr() * attackers.length)] : undefined;
    const why = vr() < 0.7 ? "offside" : "a foul in the build-up";
    events.push({ minute: 8 + Math.floor(vr() * 78), type: "disallowed", team: s, player: who?.name, playerId: who?.id, text: `Goal disallowed by VAR for ${why}${who ? `: ${who.name}` : ""} (${nameOfSide(s)}).` });
  }

  events.sort((a, b) => a.minute - b.minute);

  events.push({
    minute: ET ? 120 : 90,
    text: ET ? "End of extra time. The referee ends the thirty minutes." : "Full time. The referee ends the match.",
    type: "whistle",
    lineups: {
      home: { formation: homeLu.formation, bench: homeLu.bench.map((p) => p.id), ids: homeLu.xi.map((p) => p.id), players: homeLu.xi.map((p) => ({ id: p.id, name: p.name, position: p.position, rating: p.rating })) },
      away: { formation: awayLu.formation, bench: awayLu.bench.map((p) => p.id), ids: awayLu.xi.map((p) => p.id), players: awayLu.xi.map((p) => ({ id: p.id, name: p.name, position: p.position, rating: p.rating })) },
    },
  });

  return { home_score: homeGoals, away_score: awayGoals, events };
}

/* ---------- extra time ---------- */

/**
 * The thirty minutes after ninety, played on top of a match that has already been played.
 *
 * The same engine, the same elevens that finished the ninety, its own seed, and a third of the
 * goals: two periods of fifteen added to the score and to the event list. What it returns carries
 * `extraTime: true`, so a caller can tell the difference when it writes the result down.
 */
export function playExtraTime(base: SimulationResult, key: FixtureKey): SimulationResult & { extraTime: true } {
  const lineups = base.events.find((e) => e.lineups)?.lineups;
  const extra = simulateFixture({
    ...key,
    extraTime: true,
    fixed: undefined,
    homeXi: lineups ? { formation: lineups.home.formation, ids: lineups.home.ids, bench: lineups.home.bench } : key.homeXi,
    awayXi: lineups ? { formation: lineups.away.formation, ids: lineups.away.ids, bench: lineups.away.bench } : key.awayXi,
  });
  // the ninety did not end the match: it ended the ninety
  const ninety = base.events.map((e) =>
    e.type === "whistle" && e.minute >= 90 ? { ...e, text: "End of ninety minutes. Level, so extra time." } : e
  );
  return {
    ...base,
    home_score: base.home_score + extra.home_score,
    away_score: base.away_score + extra.away_score,
    events: [...ninety, ...extra.events],
    extraTime: true,
  };
}

/**
 * A knockout match's 120 minutes: the ninety as it always is, then the thirty only when the ninety
 * left it level. A match that was decided in ninety is returned untouched, exactly as before.
 */
export function simulateWithExtraTime(key: FixtureKey): SimulationResult & { extraTime?: boolean } {
  const base = simulateFixture(key);
  if (base.home_score !== base.away_score) return base;
  return playExtraTime(base, key);
}
