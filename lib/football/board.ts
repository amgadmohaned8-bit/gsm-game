import { clubStrength } from "@/lib/football/squads";
/**
 * The board.
 *
 * Every club has its own objectives, set by how strong the club is: a title
 * for the best side, a place in the top half for a middle club, staying up
 * for a small one. The board's confidence moves with every result. Five
 * defeats in a row, or no confidence left, and the manager is sacked.
 * After that other clubs make offers, and they are weaker than the last one.
 */

import { clubsOfLeague, leagueOfClub, poolOfLeague } from "@/lib/football/leagueClubs";
import { relegationSpots } from "@/lib/football/divisions";
import { leagueRounds } from "@/lib/football/leagueGate";

export type BoardMatch = {
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  matchday: number;
  played_at?: string | null;
};

export const LOSSES_TO_SACK = 5;
export const START_CONFIDENCE = 70;
const SACK_BELOW = 10;

/** Clubs by strength, strongest first. The league's own clubs: a job offer is a job in this league,
    and a club of the division below is not one until it has come up. */
export const ranked = (clubId?: string) => [...clubsOfLeague(leagueOfClub(clubId))].sort((a, b) => clubStrength(b.id) - clubStrength(a.id) || a.name.localeCompare(b.name));
export const strengthRank = (clubId: string) => ranked(clubId).findIndex((c) => c.id === clubId) + 1;

export type Objective = {
  id: string;
  title: string;
  detail: string;
  /** the league position he has to reach */
  target: number;
  /** the position he must not fall below */
  floor: number;
  kind: "position" | "streak";
};

/** The band a club is judged against: reach `target`, never fall below `floor`. */
export function bandFor(clubId: string, total?: number): { target: number; floor: number } {
  /* a club the league's own list does not know is one that has just come up: it ranks with the
     division below, at the bottom, so its targets are the targets of a small club */
  const rank = strengthRank(clubId) || poolOfLeague(leagueOfClub(clubId)).length;
  const teams = total || clubsOfLeague(leagueOfClub(clubId)).length || 20;
  const target = Math.max(1, Math.min(teams - 3, rank - 1));
  /* the last place that stays up. The drop zone is real (lib/football/divisions): the bottom clubs
     of the season go down, so the board's floor is the last safe place and not two places lower. */
  const safe = Math.max(1, teams - relegationSpots(leagueOfClub(clubId)));
  // a relegation candidate is asked to clear the drop zone, not to climb to its own rank
  const asked = target > Math.round(teams * 0.6) ? teams - 4 : target;
  const floor = asked === 1 ? 3 : asked <= Math.round(teams * 0.6) ? Math.min(safe, asked + 4) : safe;
  return { target: asked, floor: Math.max(asked, Math.min(teams, floor)) };
}

/** The last five matchdays: the target closes in and the floor rises. */
export const RUN_IN = 5;
export const runInBand = (target: number, floor: number) => ({ target: Math.max(1, target - 1), floor: Math.max(Math.max(1, target - 1), floor - 2) });

/** What the board expects of this club this season. */
export function objectivesFor(clubId: string): Objective[] {
  const total = clubsOfLeague(leagueOfClub(clubId)).length || 20;
  const { target, floor } = bandFor(clubId, total);
  const title =
    target === 1 ? "Win the league"
    : target <= 4 ? `Finish in the top ${target}`
    : target <= Math.floor(total / 2) ? "Finish in the top half"
    : "Stay up: finish above the drop zone";
  return [
    {
      id: "position",
      title,
      detail: `Finish ${target === 1 ? "first" : `${target}th or better`}, never below ${floor}th`,
      target,
      floor,
      kind: "position",
    },
    { id: "streak", title: "Never lose five in a row", detail: "Five straight defeats and you are sacked", target: LOSSES_TO_SACK, floor: 0, kind: "streak" },
  ];
}

/* ---------- the table at a matchday ---------- */

function positionAfter(all: BoardMatch[], matchday: number, club: string): number {
  const t = new Map<string, { pts: number; gd: number; gf: number }>();
  for (const c of clubsOfLeague(leagueOfClub(club))) t.set(c.id, { pts: 0, gd: 0, gf: 0 });
  for (const m of all) {
    if (m.status !== "completed" || m.home_score === null || m.away_score === null || m.matchday > matchday) continue;
    const h = t.get(m.home_club);
    const a = t.get(m.away_club);
    if (!h || !a) continue;
    h.gf += m.home_score; a.gf += m.away_score;
    h.gd += m.home_score - m.away_score; a.gd += m.away_score - m.home_score;
    if (m.home_score > m.away_score) h.pts += 3;
    else if (m.home_score < m.away_score) a.pts += 3;
    else { h.pts += 1; a.pts += 1; }
  }
  const order = [...t.entries()].sort((x, y) => y[1].pts - x[1].pts || y[1].gd - x[1].gd || y[1].gf - x[1].gf);
  return order.findIndex(([id]) => id === club) + 1;
}

/* ---------- the verdict ---------- */

export type Result = "W" | "D" | "L";

export type BoardReport = {
  confidence: number;
  mood: "delighted" | "happy" | "patient" | "worried" | "angry";
  played: number;
  wins: number;
  points: number;
  teams: number;
  rounds: number;
  position: number;
  /** the band he is judged against right now, already tightened for the run-in */
  band: { target: number; floor: number };
  runIn: boolean;
  /** matchdays in a row below the floor */
  below: number;
  lossStreak: number;
  form: Result[];
  seasonOver: boolean;
  /** the season is over and he finished in the drop zone: his club goes down (lib/football/divisions) */
  relegated: boolean;
  sacked: boolean;
  reason: string;
  warning: string;
  history: { matchday: number; confidence: number }[];
  objectives: (Objective & { value: number; status: "done" | "on-track" | "at-risk" | "failed" })[];
};

export function evaluateBoard(all: BoardMatch[], clubId: string, appointedAt?: string | null): BoardReport {
  const objectives = objectivesFor(clubId);
  const since = appointedAt ? new Date(appointedAt).getTime() : 0;
  const teams = clubsOfLeague(leagueOfClub(clubId)).length || 20;
  const rounds = leagueRounds(leagueOfClub(clubId));
  const base = bandFor(clubId, teams);

  const mine = all
    .filter((m) => m.status === "completed" && m.home_score !== null && m.away_score !== null && (m.home_club === clubId || m.away_club === clubId))
    // matches played before he took charge are not his; a completed match with no timestamp is his
    .filter((m) => !since || !m.played_at || new Date(m.played_at).getTime() >= since)
    .sort((a, b) => a.matchday - b.matchday);

  let confidence = START_CONFIDENCE;
  let lossStreak = 0;
  let wins = 0;
  let points = 0;
  let below = 0;
  let sackedAt: string | null = null;
  const form: Result[] = [];
  const history: BoardReport["history"] = [];

  for (const m of mine) {
    const home = m.home_club === clubId;
    const f = (home ? m.home_score : m.away_score) as number;
    const a = (home ? m.away_score : m.home_score) as number;
    if (f > a) { confidence += 4; lossStreak = 0; wins++; points += 3; form.push("W"); }
    else if (f === a) { confidence -= 1; lossStreak = 0; points += 1; form.push("D"); }
    else {
      confidence -= 5;
      lossStreak++;
      form.push("L");
      if (lossStreak >= 3) confidence -= 2 * (lossStreak - 2);
      if (a - f >= 3) confidence -= 2;
    }
    // the table, not a win tally: inside the band, at the target, or below the floor
    if (m.matchday >= 6) {
      const band = m.matchday > rounds - RUN_IN ? runInBand(base.target, base.floor) : base;
      const pos = positionAfter(all, m.matchday, clubId);
      if (pos > band.floor) {
        below++;
        // the further below the floor and the longer he stays there, the faster the patience goes
        confidence -= 2 + Math.min(6, pos - band.floor) + (below >= 3 ? 2 : 0);
      } else {
        below = 0;
        if (pos <= band.target) confidence += 1;
      }
    }
    confidence = Math.max(0, Math.min(100, confidence));
    history.push({ matchday: m.matchday, confidence });
    if (!sackedAt && lossStreak >= LOSSES_TO_SACK) sackedAt = `You lost ${LOSSES_TO_SACK} matches in a row.`;
    if (!sackedAt && confidence <= SACK_BELOW) sackedAt = "The board has lost all confidence in you.";
  }

  const lastDay = mine.length ? mine[mine.length - 1].matchday : 0;
  const position = positionAfter(all, lastDay || 99, clubId);
  const runIn = lastDay > rounds - RUN_IN;
  const band = runIn ? runInBand(base.target, base.floor) : base;
  const scheduledLeft = all.some((m) => m.status === "scheduled" && (m.home_club === clubId || m.away_club === clubId));
  const seasonOver = !scheduledLeft && mine.length >= 30;

  /* the drop zone, from the same rule that relegates the clubs: the last `relegationSpots` places */
  const dropZone = Math.max(1, teams - relegationSpots(leagueOfClub(clubId)));
  const relegated = seasonOver && position > dropZone;
  // the season is over: a miss by far costs the job, and a place in the drop zone costs the club its league
  if (!sackedAt && seasonOver && position > band.floor) {
    sackedAt = relegated
      ? `You finished ${position}th and were relegated. The board has let you go.`
      : `You finished ${position}th. The board expected ${band.target === 1 ? "the title" : `${band.target}th or better`}.`;
  }

  const withStatus = objectives.map((o) => {
    if (o.kind === "position") {
      const status = seasonOver
        ? position <= band.target ? "done" : "failed"
        : position <= band.floor ? "on-track" : "at-risk";
      return { ...o, target: band.target, floor: band.floor, value: position, status } as BoardReport["objectives"][number];
    }
    return { ...o, value: lossStreak, status: lossStreak >= 4 ? "at-risk" : lossStreak >= LOSSES_TO_SACK ? "failed" : "on-track" } as BoardReport["objectives"][number];
  });

  let warning = "";
  if (!sackedAt) {
    if (lossStreak === LOSSES_TO_SACK - 1) warning = "Final warning: one more defeat and you are sacked.";
    else if (lossStreak === LOSSES_TO_SACK - 2) warning = `${lossStreak} defeats in a row. The board is meeting about your future.`;
    else if (confidence < 30) warning = "The board is losing patience. You need results.";
  }

  const mood = confidence >= 85 ? "delighted" : confidence >= 60 ? "happy" : confidence >= 40 ? "patient" : confidence >= 20 ? "worried" : "angry";

  return {
    confidence: Math.round(confidence),
    mood,
    played: mine.length,
    wins,
    points,
    teams,
    rounds,
    position,
    band,
    runIn,
    below,
    lossStreak,
    form: form.slice(-6),
    seasonOver,
    relegated,
    sacked: !!sackedAt,
    reason: sackedAt ?? "",
    warning,
    history,
    objectives: withStatus,
  };
}

/* ---------- offers after the sack ---------- */

export type Offer = { clubId: string; rank: number; objective: string; note: string };

/**
 * Weaker clubs than the one the manager lost, a few of them, always the same for the same sacking.
 *
 * `playing` is the next season's league (lib/football/divisions): a club that has just been
 * relegated is not in it, so it cannot be offered - taking that job would leave him with a season
 * his club does not play in. Without it the league's own list is used, which is the case for a
 * sacking in the middle of a season, when nobody has gone down yet.
 */
export function jobOffers(lostClub: string, seed: string, playing?: string[]): Offer[] {
  const inLeague = playing?.length ? new Set(playing) : null;
  const list = ranked(lostClub).filter((c) => !inLeague || inLeague.has(c.id));
  const lost = list.findIndex((c) => c.id === lostClub);
  let pool = list.slice(lost + 1).filter((c) => c.id !== lostClub);
  if (pool.length < 3) pool = list.slice(-4).filter((c) => c.id !== lostClub);
  const hash = (t: string) => {
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
  };
  const picked = [...pool].sort((a, b) => hash(`${seed}|${a.id}`) - hash(`${seed}|${b.id}`)).slice(0, 4);
  return picked
    .sort((a, b) => clubStrength(b.id) - clubStrength(a.id))
    .map((c) => {
      const rank = strengthRank(c.id);
      const o = objectivesFor(c.id)[0];
      return {
        clubId: c.id,
        rank,
        objective: o.title,
        note: rank > 14 ? "A struggling club, desperate for a new manager." : rank > 8 ? "A mid-table club with a modest budget." : "A solid club, a step down.",
      };
    });
}
