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
 * How a computer club's season goes compared with its usual level: a good or a bad year, between -7 and +7.
 * Fixed for a club and a season, so everybody sees the same one. The manager's own club does not drift
 * (its strength comes from the squad the manager builds).
 */
export function formOf(clubId: string, season: string): number {
  const r = seedFromString(`${clubId}|${season}|form`) / 4294967296;
  return Math.round((r * 2 - 1) * 4 * 10) / 10;
}

/**
 * How much of the gap between two ratings counts in a match (the rest is football being football).
 * Calibrated against the real game: a side six points stronger wins 57% at home and 43% away, a
 * level match is won at home 44% of the time, and over forty simulated seasons the champions take
 * 78 points with six defeats, nobody runs away with it and a game has 2.6 goals in it.
 */
const GAP = 0.9;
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

/**
 * Goals of one side. They follow a Poisson curve whose mean is the expected
 * goals, so a stronger side really scores more and concedes less. (The old
 * table only used the expectation for the chance of a blank.)
 */
function goalsFrom(expected: number, roll: number): number {
  const mean = Math.max(0.25, Math.min(expected, 3.8));
  let p = Math.exp(-mean);
  let cum = p;
  let k = 0;
  while (roll > cum && k < 7) {
    k += 1;
    p *= mean / k;
    cum += p;
  }
  return k;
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

/** one goalkeeper and two of every other line, which is the bench this game plays with */
const BENCH_SHAPE: Record<Player["position"], number> = { GK: 1, DF: 2, MF: 2, FW: 2 };

/** the seven behind an eleven, best first, when nobody picked them */
function derivedBench(avail: Player[], xi: Player[], chosen?: string[]): Player[] {
  const inXi = new Set(xi.map((p) => p.id));
  const rest = avail.filter((p) => !inXi.has(p.id)).sort((a, b) => b.rating - a.rating);
  const out: Player[] = [];
  for (const pos of ["GK", "DF", "MF", "FW"] as Player["position"][]) {
    const candidates = rest.filter((p) => p.position === pos);
    const picked = chosen ? candidates.filter((p) => chosen.includes(p.id)).sort((a, b) => chosen.indexOf(a.id) - chosen.indexOf(b.id)) : candidates;
    out.push(...picked.slice(0, BENCH_SHAPE[pos]));
  }
  return out;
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
};

export function simulateFixture(key: FixtureKey): SimulationResult {
  const rng = createRng(
    seedFromString(
      [key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub].join("|")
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
  const homeRating = strengthOf(homeLu) + (key.homeBonus ?? homeAi?.bonus ?? 0) + HOME_ADVANTAGE + homeForm;
  const awayRating = strengthOf(awayLu) + (key.awayBonus ?? awayAi?.bonus ?? 0) + awayForm;
  const difference = ((homeRating - awayRating) * GAP) / 20;

  const hs = key.homeStyle ? GOAL_SHAPE[key.homeStyle] : null;
  const as = key.awayStyle ? GOAL_SHAPE[key.awayStyle] : null;
  const hc = key.homeCards ?? homeAi?.cards;
  const ac = key.awayCards ?? awayAi?.cards;
  const homeExpected = Math.max(0.4, Math.min(3.4, (1.35 + difference) * (hs?.scores ?? 1) * (as?.concedes ?? 1) * (hc?.scores ?? 1) * (ac?.concedes ?? 1)));
  const awayExpected = Math.max(0.3, Math.min(3.0, (1.15 - difference) * (as?.scores ?? 1) * (hs?.concedes ?? 1) * (ac?.scores ?? 1) * (hc?.concedes ?? 1)));

  const rolledHome = goalsFrom(homeExpected, rng());
  const rolledAway = goalsFrom(awayExpected, rng());

  const homeName = clubs.find((c) => c.id === key.homeClub)?.name ?? key.homeClub;
  const awayName = clubs.find((c) => c.id === key.awayClub)?.name ?? key.awayClub;

  /* Fouls, cards and penalties. They come from their own random stream, so the
     same fixture always gives the same incidents. A red card and a converted
     penalty change the score; yellow cards and plain fouls are incidents only. */
  const er = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "incidents"].join("|")));
  const sides = ["home", "away"] as const;
  type Side = (typeof sides)[number];
  const other = (s: Side): Side => (s === "home" ? "away" : "home");
  const nameOfSide = (s: Side) => (s === "home" ? homeName : awayName);
  const outfield = (s: Side) => eligible(s === "home" ? key.homeClub : key.awayClub).filter((p) => p.position !== "GK");
  // defenders and midfielders pick up more cards than forwards
  const CARD_W = { DF: 1.35, MF: 1.2, FW: 0.75, GK: 0 } as const;
  const someone = (s: Side, roll = er()) => {
    const l = outfield(s);
    if (!l.length) return undefined;
    const total = l.reduce((n, p) => n + CARD_W[p.position], 0);
    let at = roll * total;
    for (const p of l) { at -= CARD_W[p.position]; if (at < 0) return p; }
    return l[l.length - 1];
  };
  const incidents: MatchEvent[] = [];
  // who the referee books follows how hard each side tackles
  const hFouls = key.homeCards?.fouls ?? 1;
  const aFouls = key.awayCards?.fouls ?? 1;
  const homeShare = hFouls / (hFouls + aFouls);
  const bookedSide = (roll: number): Side => (roll < homeShare ? "home" : "away");
  const adjust = { home: 0, away: 0 };
  const penalty = { home: false, away: false };
  /** the set-piece goal each side owes its specialist, written onto one of its goals further down */
  const setPieceGoal: { home?: { player: Player; job: "fk" | "co" }; away?: { player: Player; job: "fk" | "co" } } = {};
  /** the man the manager gave the job to, but only while he can actually play: on the pitch, and not banned or hurt */
  const specialist = (s: Side, homeId?: string, awayId?: string): Player | undefined => {
    const id = s === "home" ? homeId : awayId;
    const club = s === "home" ? key.homeClub : key.awayClub;
    if (!id) return undefined;
    const man = (pool[club] ?? []).find((x) => x.id === id);
    if (!man || man.position === "GK") return undefined;
    // only a man in the eleven he actually fields can take a job
    const xi = s === "home" ? key.homeXi : key.awayXi;
    if (xi?.ids?.length && !xi.ids.includes(id)) return undefined;
    return eligible(club).some((x) => x.id === id) ? man : undefined;
  };
  /** room for one more goal on that side, so the specialist's goal never eats the penalty's own goal */
  const hasRoom = (s: Side) => (s === "home" ? rolledHome : rolledAway) + adjust[s] >= 2;

  // a friendly has no cards: nobody is booked or sent off
  for (const s of sides) {
    if (!friendly && er() < 0.04 * (s === "home" ? hFouls : aFouls)) {
      const minute = 20 + Math.floor(er() * 65);
      const p = someone(s);
      incidents.push({ minute, type: "foul", team: other(s), card: "red", player: p?.name, playerId: p?.id, text: `Red card! ${p?.name ?? "A player"} (${nameOfSide(s)}) is sent off.` });
      const left = (90 - minute) / 90;
      if (er() < 0.5 * left) adjust[other(s)] += 1;
      if (er() < 0.35 * left) adjust[s] -= 1;
    }
  }
  const yellows = friendly ? 0 : Math.floor(er() * 4 * ((hFouls + aFouls) / 2));
  for (let i = 0; i < yellows; i++) {
    const s: Side = bookedSide(er());
    const p = someone(s);
    incidents.push({ minute: 8 + Math.floor(er() * 80), type: "foul", team: other(s), card: "yellow", player: p?.name, playerId: p?.id, text: `Yellow card for ${p?.name ?? "a player"} (${nameOfSide(s)}).` });
  }
  // a match has more bookings than that: a few more from a stream of their own
  const yr = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "yellows"].join("|")));
  const more = friendly ? 0 : Math.floor(yr() * 3 * ((hFouls + aFouls) / 2));
  for (let i = 0; i < more; i++) {
    const s: Side = bookedSide(yr());
    const p = someone(s, yr());
    incidents.push({ minute: 8 + Math.floor(yr() * 80), type: "foul", team: other(s), card: "yellow", player: p?.name, playerId: p?.id, text: `Yellow card for ${p?.name ?? "a player"} (${nameOfSide(s)}).` });
  }
  for (let i = 0; i < 2; i++) {
    const s: Side = er() < 0.5 ? "home" : "away";
    const roll = er();
    const minute = 6 + Math.floor(roll * 82);
    const fk = specialist(s, key.homeFK, key.awayFK);
    if (!fk) {
      incidents.push({ minute, type: "foul", team: other(s), text: `Foul on ${nameOfSide(other(s))}. Free kick.` });
      continue;
    }
    // the same roll picks the minute and decides the shot, so the rest of the match keeps its draws
    const shot = roll * 82 - Math.floor(roll * 82);
    if (shot < freeKickChance(fk.rating) && !setPieceGoal[s] && hasRoom(s)) {
      adjust[s] += 1;
      setPieceGoal[s] = { player: fk, job: "fk" };
    } else {
      incidents.push({ minute, type: "chance", team: s, text: `${fk.name} stands over a free kick for ${nameOfSide(s)}: over the wall, and the keeper pushes it round the post.` });
    }
  }
  /* Corners: the corner taker's delivery is a chance of its own. It comes from the extra-bookings
     stream, which nothing else reads, so a side with no corner taker plays exactly as before. */
  for (const s of sides) {
    const co = specialist(s, key.homeCO, key.awayCO);
    if (!co) continue;
    const roll = yr();
    if (roll < cornerChance(co.rating) && !setPieceGoal[s] && hasRoom(s)) {
      adjust[s] += 1;
      setPieceGoal[s] = { player: co, job: "co" };
    } else {
      incidents.push({ minute: 10 + Math.floor(yr() * 74), type: "chance", team: s, text: `Corner from ${co.name} for ${nameOfSide(s)}; the header is cleared off the line.` });
    }
  }
  if (er() < 0.13) {
    const s: Side = er() < 0.5 ? "home" : "away";
    const minute = 5 + Math.floor(er() * 84);
    // his finishing decides it: the man he picked, or the referee's default of three in four
    const taker = specialist(s, key.homePen, key.awayPen);
    const chance = taker ? penaltyChance(taker.rating) : 0.78;
    if (er() < chance) { penalty[s] = true; adjust[s] += 1; }
    else incidents.push({ minute, type: "pen_miss", team: s, saved: er() < 0.6, text: `${nameOfSide(s)} miss a penalty.` });
  }

  const homeGoals = key.fixed ? key.fixed.home : Math.max(0, Math.min(6, rolledHome + adjust.home));
  const awayGoals = key.fixed ? key.fixed.away : Math.max(0, Math.min(6, rolledAway + adjust.away));

  const events: MatchEvent[] = [];

  const seedKey = [key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub].join("|");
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
  for (const inc of incidents) {
    if (inc.card !== "red" || !inc.team) continue;
    // the carded player is on the other side from the one that was fouled
    const side: "home" | "away" = inc.team === "home" ? "away" : "home";
    const lu = side === "home" ? homeLu : awayLu;
    const sent = lu.xi.find((p) => p.id === inc.playerId);
    const weakest = [...lu.xi]
      .filter((p) => p.id !== sent?.id && p.position !== "GK")
      .sort((a, b) => a.rating - b.rating)[0];
    if (weakest) forced.push({ minute: inc.minute, side, out: weakest, why: "red" });
  }
  for (const side of friendly ? [] : (["home", "away"] as const)) {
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
  const homeWho = pickScorers([...homeLu.xi, ...cameOn.home], homeGoals, `${seedKey}|h`, homeLu.xi, homePlay);
  const awayWho = pickScorers([...awayLu.xi, ...cameOn.away], awayGoals, `${seedKey}|a`, awayLu.xi, awayPlay);

  const goalEvent = (team: "home" | "away", name: string, who: ReturnType<typeof pickScorers>[number] | undefined): MatchEvent => ({
    minute: 5 + Math.floor(rng() * 85),
    text: who ? `GOAL! ${who.scorer.name} (${name})${who.assist ? `, assist ${who.assist.name}` : ""}` : `GOAL! ${name} score!`,
    type: "goal",
    team,
    player: who?.scorer.name,
    playerId: who?.scorer.id,
    assist: who?.assist?.name,
    assistId: who?.assist?.id,
  });

  for (let i = 0; i < homeGoals; i++) events.push(goalEvent("home", homeName, homeWho[i]));
  for (let i = 0; i < awayGoals; i++) events.push(goalEvent("away", awayName, awayWho[i]));

  // a converted penalty is the first goal of that side, from the spot
  for (const s of sides) {
    if (!penalty[s]) continue;
    const g = events.find((e) => e.type === "goal" && e.team === s);
    const takerId = s === "home" ? key.homePen : key.awayPen;
    const taker = takerId ? (pool[s === "home" ? key.homeClub : key.awayClub] ?? []).find((x) => x.id === takerId) : undefined;
    const takerOk = taker && (friendly ? (s === "home" ? homeLu.xi : awayLu.xi).some((p) => p.id === taker.id) : !absenceOn(key.absenceKey ?? key.leagueKey, key.season, taker.id, key.absenceMatchday ?? key.matchday)) && taker.position !== "GK";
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
    if (sp.job === "fk") {
      g.player = sp.player.name;
      g.playerId = sp.player.id;
      g.assist = undefined;
      g.assistId = undefined;
      g.text = `Free kick! ${sp.player.name} bends it over the wall and in for ${nameOfSide(s)}.`;
    } else {
      g.assist = sp.player.name;
      g.assistId = sp.player.id;
      g.text = `Corner from ${sp.player.name}: ${g.player ?? nameOfSide(s)} rises and heads it in.`;
    }
  }
  events.push(...incidents);

  /* ---- the rest of the match ------------------------------------------------
     A match is mostly possession, passing, corners, offsides and the odd knock.
     The real chances come every so often, not every minute. None of this touches
     the score: the goals above are already counted. */
  const notes: { type: MatchEvent["type"]; text: string }[] = [
    { type: "possession", text: `${homeName} keep the ball, probing from the back.` },
    { type: "possession", text: `${awayName} settle into a spell of possession.` },
    { type: "pass", text: `${homeName} switch play from left to right.` },
    { type: "pass", text: `${awayName} work it patiently down the right.` },
    { type: "corner", text: `${homeName} win a corner; it is cleared at the near post.` },
    { type: "corner", text: `Corner to ${awayName}. The keeper punches clear.` },
    { type: "offside", text: `${homeName}'s striker goes too early. Offside.` },
    { type: "offside", text: `${awayName} break, and the flag goes up.` },
    { type: "injury", text: `A knock for ${homeName}; he is up and carrying on.` },
    { type: "possession", text: `A quiet spell. ${awayName} keep it in midfield.` },
    { type: "pass", text: `${homeName} go long, and it is headed clear.` },
    { type: "corner", text: `${awayName} win another corner.` },
    { type: "possession", text: `${homeName} slow it down, keeping the ball.` },
    { type: "pass", text: `A long spell of passing from ${awayName}.` },
    { type: "corner", text: `${homeName} force a corner off the full-back.` },
    { type: "offside", text: `${awayName} are caught offside again.` },
    { type: "possession", text: `${homeName} push forward in numbers.` },
    { type: "pass", text: `${awayName} switch it to the far side.` },
  ];
  for (let i = 0; i < notes.length; i++) {
    const minute = 4 + Math.round((i * 82) / notes.length) + Math.floor(rng() * 5);
    events.push({ minute: Math.min(89, minute), text: notes[i].text, type: notes[i].type });
  }
  // the real chances: a handful in ninety minutes
  events.push({ minute: 8 + Math.floor(rng() * 26), text: `${homeName} create a dangerous chance.`, type: "chance", team: "home" });
  events.push({ minute: 38 + Math.floor(rng() * 24), text: `${awayName} try a shot from distance.`, type: "save", team: "away" });
  events.push({ minute: 66 + Math.floor(rng() * 20), text: `A big save from the goalkeeper.`, type: rng() > 0.5 ? "chance" : "save", team: rng() > 0.5 ? "home" : "away" });

  // now and then the VAR takes a goal away (offside, a foul in the build-up). It never touches the score:
  // the goal was never counted. Its own random stream, so the scores of every fixture stay what they were.
  const vr = createRng(seedFromString([key.leagueKey, key.season, key.matchday, key.homeClub, key.awayClub, "var"].join("|")));
  if (vr() < 0.14) {
    const s: Side = vr() < 0.5 ? "home" : "away";
    const attackers = (friendly ? (s === "home" ? homeLu.xi : awayLu.xi) : eligible(s === "home" ? key.homeClub : key.awayClub)).filter((p) => p.position === "FW" || p.position === "MF");
    const who = attackers.length ? attackers[Math.floor(vr() * attackers.length)] : undefined;
    const why = vr() < 0.7 ? "offside" : "a foul in the build-up";
    events.push({ minute: 8 + Math.floor(vr() * 78), type: "disallowed", team: s, player: who?.name, playerId: who?.id, text: `Goal disallowed by VAR for ${why}${who ? `: ${who.name}` : ""} (${nameOfSide(s)}).` });
  }

  events.sort((a, b) => a.minute - b.minute);

  events.push({
    minute: 90,
    text: "Full time. The referee ends the match.",
    type: "whistle",
    lineups: {
      home: { formation: homeLu.formation, bench: homeLu.bench.map((p) => p.id), ids: homeLu.xi.map((p) => p.id), players: homeLu.xi.map((p) => ({ id: p.id, name: p.name, position: p.position, rating: p.rating })) },
      away: { formation: awayLu.formation, bench: awayLu.bench.map((p) => p.id), ids: awayLu.xi.map((p) => p.id), players: awayLu.xi.map((p) => ({ id: p.id, name: p.name, position: p.position, rating: p.rating })) },
    },
  });

  return { home_score: homeGoals, away_score: awayGoals, events };
}
