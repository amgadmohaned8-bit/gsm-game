import { clubStrength } from "@/lib/football/squads";
/**
 * The CAF Champions League and the CAF Confederation Cup.
 *
 * 16 clubs: 14 African clubs (lib/football/africa) and 2 Egyptian clubs. In a
 * career in the Egyptian league the two Egyptian clubs come from the final
 * table (1st-2nd for the Champions League, 3rd-4th for the Confederation
 * Cup). In a stand-alone career the manager picks them.
 *
 * Format: four groups of four (home and away, six matchdays), the top two of
 * each group go to the quarter-finals, then semi-finals and the final. One
 * match per knockout tie, penalties if level. Everything is seeded, so the
 * same draw and the same scores come out for the same user and season.
 * Rounds 0-5 are the group matchdays, 6 quarter-finals, 7 semi-finals, 8 final.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { allClubs } from "@/lib/football/leagueClubs";
import { CAF_CUPS, EGYPT_LEAGUE, type CafCup } from "@/lib/football/africa";
import { simulateFixture, simulateWithExtraTime, type SimOptions, type SimulationResult } from "@/lib/football/matchSim";
import { matchup, aiStyle } from "@/lib/football/tactics";
import type { SimContext } from "@/lib/football/strength";
import { simOptionsFor } from "@/lib/football/tieOptions";
import { nextSeason } from "@/lib/football/season";
import { calculateStandings, tableOrder, type Match } from "@/lib/football/table";
import { continentalUnlock, leagueRounds, leagueSeasonOver } from "@/lib/football/leagueGate";
import { continentalDayAfter, egyptSuperKickoff } from "@/lib/football/schedule";
import { runShootout, shootingOrder, type Shooter } from "@/lib/football/shootout";

export const CONT_ROUNDS = [
  { no: 0, label: "Group stage · Matchday 1", ties: 8 },
  { no: 1, label: "Group stage · Matchday 2", ties: 8 },
  { no: 2, label: "Group stage · Matchday 3", ties: 8 },
  { no: 3, label: "Group stage · Matchday 4", ties: 8 },
  { no: 4, label: "Group stage · Matchday 5", ties: 8 },
  { no: 5, label: "Group stage · Matchday 6", ties: 8 },
  { no: 6, label: "Quarter-finals", ties: 4 },
  { no: 7, label: "Semi-finals", ties: 2 },
  { no: 8, label: "Final", ties: 1 },
] as const;

export const GROUP_NAMES = ["A", "B", "C", "D"];

/** The one-match Super Cup, played by the two clubs the manager picks. */
export const SUPER_CUP_ID = "caf-super-cup";

/** The Egyptian Super Cup: the top four of the manager's own league at the end of the season. */
export const EGYPT_SUPER_ID = "egypt-super-cup";
export const EGYPT_SUPER_ROUNDS = [
  { no: 0, label: "Semi-finals", ties: 2 },
  { no: 1, label: "Final", ties: 1 },
] as const;

export type ContMatch = {
  id: string;
  user_id: string;
  comp_id: string;
  season: string;
  round_no: number;
  slot: number;
  played_at?: string | null;
  /** the league matchday this round follows; null on rounds drawn before the calendar */
  unlock_matchday?: number | null;
  /** the continental day itself, 17:00 Cairo; null on rounds drawn before the calendar */
  kickoff_at?: string | null;
  group_no: number | null;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  pens_home: number | null;
  pens_away: number | null;
  winner: string | null;
  status: "scheduled" | "completed";
};

export type ContSetup = { comp_id: string; season: string; club_id: string; egypt: string[]; source: "standalone" | "league" };
export type ContResult = SimulationResult & { pens_home: number | null; pens_away: number | null; winner: string | null };
export type PlayedContRound = { mine: { match: ContMatch; result: ContResult } | null; others: { match: ContMatch; result: ContResult }[] };

export type GroupRow = { clubId: string; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; gd: number; points: number };

export const cafCup = (id: string): CafCup | undefined => CAF_CUPS.find((c) => c.id === id);
export const roundLabel = (no: number, compId?: string) =>
  compId === SUPER_CUP_ID ? "The match" : compId === EGYPT_SUPER_ID ? EGYPT_SUPER_ROUNDS[no]?.label ?? "Match" : CONT_ROUNDS[no]?.label ?? "Match";
export const isGroupRound = (no: number) => no <= 5;

/* ---------- seeded random numbers ---------- */

function seed(text: string) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

function rng(text: string) {
  let a = seed(text);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- who is in, and the draw ---------- */

export function entrantsOf(compId: string, egypt: string[]): string[] {
  const cup = cafCup(compId);
  return [...egypt, ...(cup?.clubs.map((c) => c.id) ?? [])];
}

/** Four pots by strength, one club from each pot in every group. */
export function drawGroups(userId: string, season: string, compId: string, egypt: string[]): string[][] {
  const ids = entrantsOf(compId, egypt).sort((a, b) => clubStrength(b) - clubStrength(a) || a.localeCompare(b));
  const random = rng(`${userId}|${season}|${compId}|group-draw`);
  const groups: string[][] = [[], [], [], []];
  for (let pot = 0; pot < 4; pot++) {
    const part = ids.slice(pot * 4, pot * 4 + 4);
    for (let i = part.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [part[i], part[j]] = [part[j], part[i]];
    }
    part.forEach((id, g) => groups[g].push(id));
  }
  return groups;
}

/** The two matches of one group on one matchday (0-5). Matchdays 4-6 repeat 1-3 with home and away swapped. */
export function groupPairs(group: string[], roundNo: number): [string, string][] {
  const [a, b, c, d] = group;
  const base: [string, string][][] = [
    [[a, d], [b, c]],
    [[a, c], [d, b]],
    [[a, b], [c, d]],
  ];
  return base[roundNo % 3].map(([h, x]) => (roundNo >= 3 ? [x, h] : [h, x]) as [string, string]);
}

/** Group tables from the played group matches. */
export function groupTables(rows: ContMatch[], groups: string[][]): GroupRow[][] {
  return groups.map((ids, g) => {
    const table = new Map<string, GroupRow>(ids.map((id) => [id, { clubId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
    for (const m of rows) {
      if (m.group_no !== g || m.status !== "completed" || m.home_score === null || m.away_score === null) continue;
      const h = table.get(m.home_club);
      const a = table.get(m.away_club);
      if (!h || !a) continue;
      h.played++; a.played++;
      h.gf += m.home_score; h.ga += m.away_score;
      a.gf += m.away_score; a.ga += m.home_score;
      if (m.home_score > m.away_score) { h.won++; a.lost++; h.points += 3; }
      else if (m.home_score < m.away_score) { a.won++; h.lost++; a.points += 3; }
      else { h.drawn++; a.drawn++; h.points++; a.points++; }
    }
    return [...table.values()]
      .map((r) => ({ ...r, gd: r.gf - r.ga }))
      /* the same last tie-break the league table uses (club id by character code), so the browser
         and the edge function cannot order two level clubs differently and draw two brackets */
      .sort((x, y) => tableOrder(x, y, (a, b) => clubStrength(b.clubId) - clubStrength(a.clubId)));
  });
}

/** Who plays whom in a knockout round, or null while what it needs is unfinished. */
export function knockoutPairs(roundNo: number, rows: ContMatch[], groups: string[][]): [string, string][] | null {
  if (roundNo === 6) {
    const groupRows = rows.filter((m) => isGroupRound(m.round_no));
    /* every group matchday of every group: four groups of four, six matchdays, two matches a group.
       This said 24 while contStatus waits for 48, so the two disagreed about when the groups end. */
    const groupMatches = groups.length * 6 * 2;
    if (groupRows.length < groupMatches || groupRows.some((m) => m.status !== "completed")) return null;
    const t = groupTables(groupRows, groups);
    return [[t[0][0].clubId, t[1][1].clubId], [t[1][0].clubId, t[0][1].clubId], [t[2][0].clubId, t[3][1].clubId], [t[3][0].clubId, t[2][1].clubId]];
  }
  const prev = rows.filter((m) => m.round_no === roundNo - 1).sort((a, b) => a.slot - b.slot);
  if (prev.length !== CONT_ROUNDS[roundNo - 1].ties || prev.some((m) => m.status !== "completed" || !m.winner)) return null;
  const ties: [string, string][] = [];
  for (let k = 0; k < CONT_ROUNDS[roundNo].ties; k++) ties.push([prev[2 * k].winner!, prev[2 * k + 1].winner!]);
  return ties;
}

/* ---------- playing a match ---------- */

const nameOf = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;

/** The manager's own club in a cup match: its squad strength, its signings and its style count, like in the league. */
export function simOptions(home: string, away: string, sim?: SimContext): SimOptions {
  if (!sim?.myClub) return {};
  const mine = sim.myClub === home || sim.myClub === away;
  if (!mine) return {};
  /* both managers' plans when the other club has one: his eleven, his style, his cards, and the
     style match-up between the two sides - the same way a league match is played */
  return simOptionsFor(home, away, sim);
}


/** The men who take the penalties: the eleven that played, chosen taker first. Null when the tie
    was played without squads, in which case the shoot-out has no names to give. */
function shootersOf(home: string, away: string, options: SimOptions): { home: Shooter[]; away: Shooter[] } | null {
  const squads = options.squads;
  if (!squads) return null;
  const of = (club: string, xi?: { ids: string[] }, pen?: string): Shooter[] | null => {
    const squad = squads[club] ?? [];
    if (!squad.length) return null;
    const eleven = xi?.ids?.length ? xi.ids.map((id) => squad.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p && p.position !== "GK") : [];
    const list = eleven.length >= 5 ? eleven : squad.filter((p) => p.position !== "GK").sort((a, b) => b.rating - a.rating).slice(0, 11);
    if (!list.length) return null;
    return shootingOrder(list.map((p) => ({ id: p.id, name: p.name, rating: p.rating })), pen);
  };
  const h = of(home, options.homeXi, options.homePen);
  const a = of(away, options.awayXi, options.awayPen);
  if (!h || !a) return null;
  return { home: h, away: a };
}

export function simulateContMatch(userId: string, season: string, compId: string, roundNo: number, home: string, away: string, options: SimOptions = {}): ContResult {
  const key = { leagueKey: `${userId}:${compId}`, season, matchday: 200 + roundNo, homeClub: home, awayClub: away, ...options };
  // the Egyptian Super Cup's two rounds are numbered 0 and 1, so the group test has to skip it
  if (isGroupRound(roundNo) && compId !== EGYPT_SUPER_ID) {
    const group = simulateFixture(key);
    return { ...group, pens_home: null, pens_away: null, winner: group.home_score === group.away_score ? null : group.home_score > group.away_score ? home : away };
  }

  /* Every knockout match here - the CAF cups, the CAF Super Cup and the Egyptian Super Cup - plays
     thirty minutes of extra time when the ninety leaves it level, and goes to a shoot-out only if it
     is still level after them. */
  const base = simulateWithExtraTime(key);

  if (base.home_score !== base.away_score) {
    return { ...base, pens_home: null, pens_away: null, winner: base.home_score > base.away_score ? home : away };
  }

  // still level after 120 minutes: a shoot-out, taken by the players who are on the pitch
  const random = rng(`${userId}|${season}|${compId}|${roundNo}|${home}|${away}|pens`);
  const shooters = shootersOf(home, away, options);
  const events = [...base.events];
  let pens_home: number;
  let pens_away: number;
  let winner: string;
  if (shooters) {
    const out = runShootout({ home: shooters.home, away: shooters.away, homeName: nameOf(home), awayName: nameOf(away), random });
    pens_home = out.pensHome;
    pens_away = out.pensAway;
    winner = out.homeWins ? home : away;
    const line = base.extraTime ? out.finalText.replace("Level after 90 minutes.", "Level after extra time.") : out.finalText;
    for (const k of out.kicks) events.push({ minute: base.extraTime ? 120 : 90, type: "kick" as const, team: k.side, player: k.taker, scored: k.scored, text: k.text });
    events.push({ minute: base.extraTime ? 120 : 90, type: "whistle" as const, text: line });
  } else {
    // no squads to take them from: the tie is decided without names rather than not at all
    const homeWins = random() < 0.5;
    const high = 3 + Math.floor(random() * 3);
    const low = Math.max(1, high - 1 - Math.floor(random() * 2));
    pens_home = homeWins ? high : low;
    pens_away = homeWins ? low : high;
    winner = homeWins ? home : away;
    events.push({ minute: base.extraTime ? 120 : 90, type: "whistle" as const, text: `${base.extraTime ? "Level after extra time." : "Level after 90 minutes."} ${nameOf(winner)} win ${high}-${low} on penalties.` });
  }
  return { ...base, events, pens_home, pens_away, winner };
}

async function saveMatch(
  client: SupabaseClient,
  m: ContMatch,
  userId: string,
  playedAt: string,
  sim?: SimContext,
  fixed?: { home: number; away: number },
  /** the league's injuries and bans for this round: every tie borrows them, as a cup tie does */
  absence?: { key: string; matchday: number }
) {
  const result = simulateContMatch(userId, m.season, m.comp_id, m.round_no, m.home_club, m.away_club, {
    ...simOptions(m.home_club, m.away_club, sim),
    ...(absence ? { absenceKey: absence.key, absenceMatchday: absence.matchday } : {}),
    ...(fixed ? { fixed } : {}),
  });
  const { error } = fixed ? { error: null } : await client
    .from("continental_matches")
    .update({ home_score: result.home_score, away_score: result.away_score, pens_home: result.pens_home, pens_away: result.pens_away, winner: result.winner, status: "completed", played_at: playedAt })
    .eq("id", m.id);
  if (error) throw error;
  return {
    match: { ...m, home_score: result.home_score, away_score: result.away_score, pens_home: result.pens_home, pens_away: result.pens_away, winner: result.winner, status: "completed" as const },
    result,
  };
}

/** Plays every match of a round together, the manager's included. */
export async function playContRound(client: SupabaseClient, all: ContMatch[], roundNo: number, myClub: string, userId: string, sim?: SimContext,
  /** scores the server already decided and saved (match id -> score): shown here, nothing is rolled or written */
  authority?: { scores: Map<string, { home: number; away: number }>; results?: Map<string, ContResult>; playedAt: string },
  /** the league's injuries and bans, on the day this round sits after */
  absence?: { key: string; matchday: number }
): Promise<PlayedContRound> {
  const todo = all.filter((m) => m.round_no === roundNo && m.status === "scheduled");
  const playedAt = authority?.playedAt ?? new Date().toISOString();
  const out: PlayedContRound = { mine: null, others: [] };
  await Promise.all(
    todo.map(async (m) => {
      const exact = authority?.results?.get(m.id);
      const entry = exact ? {
        match: { ...m, home_score: exact.home_score, away_score: exact.away_score, pens_home: exact.pens_home, pens_away: exact.pens_away, winner: exact.winner, status: "completed" as const, played_at: playedAt },
        result: exact,
      } : await saveMatch(client, m, userId, playedAt, m.home_club === myClub || m.away_club === myClub ? sim : undefined, authority?.scores.get(m.id), absence);
      if (m.home_club === myClub || m.away_club === myClub) out.mine = entry;
      else out.others.push(entry);
    })
  );
  return out;
}

/* ---------- the competition in the database ---------- */

export async function fetchContSetup(client: SupabaseClient, userId: string, compId: string, season?: string): Promise<ContSetup | null> {
  let q = client.from("continental_seasons").select("comp_id, season, club_id, egypt, source").eq("user_id", userId).eq("comp_id", compId);
  if (season) q = q.eq("season", season);
  const { data, error } = await q.order("season", { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as ContSetup | undefined) ?? null;
}

export async function saveContSetup(client: SupabaseClient, userId: string, setup: ContSetup) {
  const { error } = await client.from("continental_seasons").upsert([{ user_id: userId, ...setup }], { onConflict: "user_id,comp_id,season", ignoreDuplicates: false });
  if (error) throw error;
}

export async function fetchCont(client: SupabaseClient, userId: string, compId: string, season: string) {
  const { data, error } = await client
    .from("continental_matches")
    .select("*")
    .eq("user_id", userId)
    .eq("comp_id", compId)
    .eq("season", season)
    .order("round_no", { ascending: true })
    .order("slot", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ContMatch[];
}

async function insertRound(client: SupabaseClient, userId: string, compId: string, season: string, roundNo: number, pairs: { home: string; away: string; group: number | null }[]) {
  // the round remembers its own calendar: the league matchday it follows, and the continental
  // day itself, the day after that matchday at 17:00. The league fixtures already step around
  // the continental and cup days, so the anchor date is read off them rather than recomputed.
  // the Egyptian Super Cup is played after the whole league season, so it hangs off the last
  // matchday; every other round follows the league matchday continentalUnlock gives it
  const egyptSuper = compId === EGYPT_SUPER_ID;
  const unlockMatchday = egyptSuper ? leagueRounds(EGYPT_LEAGUE) : continentalUnlock(roundNo);
  const anchor = await client
    .from("league_matches")
    .select("kickoff_at")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("matchday", unlockMatchday)
    .not("kickoff_at", "is", null)
    .order("kickoff_at", { ascending: true })
    .limit(1);
  const anchorAt = anchor.error ? null : anchor.data?.[0]?.kickoff_at ?? null;
  const kickoffAt = !anchorAt
    ? null
    : egyptSuper
      ? egyptSuperKickoff(new Date(anchorAt), roundNo).toISOString()
      : continentalDayAfter(new Date(anchorAt)).toISOString();
  const rows = pairs.map((p, slot) => ({ user_id: userId, comp_id: compId, season, round_no: roundNo, slot, group_no: p.group, home_club: p.home, away_club: p.away, status: "scheduled", unlock_matchday: unlockMatchday, kickoff_at: kickoffAt }));
  const { error } = await client.from("continental_matches").upsert(rows, { onConflict: "user_id,comp_id,season,round_no,slot", ignoreDuplicates: true });
  if (error) throw error;
}

/**
 * The ties of a Super Cup that are not on the days they belong on, given the kickoff of the last
 * league matchday: the semi-finals the day after it, the final and the third-place match the day
 * after that, at 17:00 Cairo. Pure, so the rule can be read and tested on its own.
 */
export function egyptSuperMoves(rows: ContMatch[], lastMatchdayIso: string): { round_no: number; slot: number; kickoff_at: string }[] {
  const last = new Date(lastMatchdayIso);
  if (Number.isNaN(last.getTime())) return [];
  return rows
    .filter((m) => m.status === "scheduled")
    .map((m) => ({ round_no: m.round_no, slot: m.slot, kickoff_at: egyptSuperKickoff(last, m.round_no).toISOString(), was: m.kickoff_at }))
    .filter((m) => m.was !== m.kickoff_at)
    .map(({ round_no, slot, kickoff_at }) => ({ round_no, slot, kickoff_at }));
}

/**
 * The day a Super Cup round belongs on, worked out when it is read: the semi-finals on the day
 * after the last league matchday at 17:00 Cairo, the final and the third-place match the day after
 * that. Nothing is stored, so an old save and a new one show the same day and no write is needed.
 */
/** The Super Cup wait, in one place: locked until the computed day, open on it.
 *  Every page that shows the competition asks this, off the same computed day. */
export function egyptSuperGate(day: string | null, now: number): boolean {
  return !!day && now >= Date.parse(day);
}

export async function egyptSuperDay(client: SupabaseClient, userId: string, season: string, roundNo: number): Promise<string | null> {
  try {
    const { data } = await client
      .from("league_matches")
      .select("kickoff_at")
      .eq("user_id", userId)
      .eq("season", season)
      .eq("matchday", leagueRounds(EGYPT_LEAGUE))
      .not("kickoff_at", "is", null)
      .order("kickoff_at", { ascending: true })
      .limit(1);
    const anchor = data?.[0]?.kickoff_at as string | undefined;
    return anchor ? egyptSuperKickoff(new Date(anchor), roundNo).toISOString() : null;
  } catch {
    return null;
  }
}

/**
 * Draws the groups the first time, creates each knockout round once the round
 * before it is finished, and plays rounds the manager is not part of (after
 * being knocked out) so the competition always reaches its final.
 */
export async function settleCont(client: SupabaseClient, userId: string, setup: ContSetup): Promise<ContMatch[]> {
  const { comp_id: compId, season, club_id: myClub, egypt } = setup;
  const superCup = compId === SUPER_CUP_ID;
  const groups = superCup ? [] : drawGroups(userId, season, compId, egypt);
  let rows = await fetchCont(client, userId, compId, season);

  // the Egyptian Super Cup: the top four of the manager's own league, 1v4 and 2v3, then the final
  if (compId === EGYPT_SUPER_ID) {
    if (rows.length === 0 && egypt.length >= 4) {
      await insertRound(client, userId, compId, season, 0, [
        { home: egypt[0], away: egypt[3], group: null },
        { home: egypt[1], away: egypt[2], group: null },
      ]);
      rows = await fetchCont(client, userId, compId, season);
    }
    const semis = rows.filter((m) => m.round_no === 0).sort((a, b) => a.slot - b.slot);
    const decided = semis.length === 2 && semis.every((m) => m.status === "completed" && !!m.winner);
    if (decided && !rows.some((m) => m.round_no === 1)) {
      await insertRound(client, userId, compId, season, 1, [{ home: semis[0].winner as string, away: semis[1].winner as string, group: null }]);
      rows = await fetchCont(client, userId, compId, season);
    }
    // the two beaten semi-finalists play the third-place match
    if (decided && !rows.some((m) => m.round_no === 2)) {
      const beaten = semis.map((m) => (m.winner === m.home_club ? m.away_club : m.home_club));
      await insertRound(client, userId, compId, season, 2, [{ home: beaten[0], away: beaten[1], group: null }]);
      rows = await fetchCont(client, userId, compId, season);
    }
    return rows;
  }

  // the Super Cup is one match between the two clubs the manager picked, nothing to draw
  if (superCup) {
    if (rows.length === 0 && egypt.length >= 2) {
      await insertRound(client, userId, compId, season, 0, [{ home: egypt[0], away: egypt[1], group: null }]);
      rows = await fetchCont(client, userId, compId, season);
    }
    return rows;
  }

  if (rows.length === 0) {
    for (let r = 0; r <= 5; r++) {
      const pairs = groups.flatMap((g, gi) => groupPairs(g, r).map(([home, away]) => ({ home, away, group: gi })));
      await insertRound(client, userId, compId, season, r, pairs);
    }
    rows = await fetchCont(client, userId, compId, season);
  }

  for (let guard = 0; guard < 12; guard++) {
    let changed = false;

    for (const round of [6, 7, 8]) {
      if (rows.some((m) => m.round_no === round)) continue;
      const ties = knockoutPairs(round, rows, groups);
      if (ties) {
        await insertRound(client, userId, compId, season, round, ties.map(([home, away]) => ({ home, away, group: null })));
        changed = true;
      }
      break;
    }

    if (!changed) {
      const nextRound = rows.filter((m) => m.status === "scheduled").reduce<number | null>((lowest, m) => (lowest === null || m.round_no < lowest ? m.round_no : lowest), null);
      if (nextRound !== null) {
        const involved = rows.some((m) => m.round_no === nextRound && m.status === "scheduled" && (m.home_club === myClub || m.away_club === myClub));
        if (!involved) {
          await playContRound(client, rows, nextRound, myClub, userId);
          changed = true;
        }
      }
    }

    if (!changed) break;
    rows = await fetchCont(client, userId, compId, season);
  }

  return rows;
}

/** Saves a win of the final for the manager's trophy cabinet (once per season). */
export async function recordContWin(client: SupabaseClient, userId: string, setup: ContSetup, rows: ContMatch[]) {
  // the Super Cup is decided by its one match; the cups by their final
  const final = setup.comp_id === SUPER_CUP_ID
    ? rows.find((m) => m.status === "completed") ?? null
    : setup.comp_id === EGYPT_SUPER_ID
      ? rows.find((m) => m.round_no === 1 && m.status === "completed") ?? null
      : rows.find((m) => m.round_no === 8 && m.status === "completed") ?? null;
  if (!final || final.winner !== setup.club_id) return;
  try {
    await client.from("trophies").upsert([{ user_id: userId, kind: "continental_cup", season: setup.season, club_id: setup.club_id, league_id: setup.comp_id }], { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true });
  } catch {
    /* the final still shows in the bracket */
  }
}

/** Where the manager stands. */
export function contStatus(rows: ContMatch[], myClub: string, groups: string[][], compId?: string) {
  // four matches decide the Egyptian Super Cup: two semi-finals, the final and the third-place match
  if (compId === EGYPT_SUPER_ID) {
    const mine = rows.filter((m) => m.home_club === myClub || m.away_club === myClub);
    const next = mine.find((m) => m.status === "scheduled") ?? null;
    const last = [...mine].reverse().find((m) => m.status === "completed") ?? null;
    const final = rows.find((m) => m.round_no === 1 && m.status === "completed");
    // a beaten semi-finalist still has the third-place match, so they are not out until it is played
    const stillToPlay = mine.some((m) => m.status === "scheduled");
    return { next, last, final, champion: !!final && final.winner === myClub, eliminated: !!final && final.winner !== myClub && !stillToPlay, outInGroup: false, tables: [] as GroupRow[][], myGroup: -1 };
  }

  // one match decides the Super Cup: win it and you are champion, lose it and you are out
  if (compId === SUPER_CUP_ID) {
    const mine = rows.filter((m) => m.home_club === myClub || m.away_club === myClub);
    const next = mine.find((m) => m.status === "scheduled") ?? null;
    const last = [...mine].reverse().find((m) => m.status === "completed") ?? null;
    const final = rows.find((m) => m.status === "completed") ?? null;
    return { next, last, final, champion: !!final && final.winner === myClub, eliminated: !!final && final.winner !== myClub, outInGroup: false, tables: [] as GroupRow[][], myGroup: -1 };
  }
  const mine = rows.filter((m) => m.home_club === myClub || m.away_club === myClub);
  const next = mine.find((m) => m.status === "scheduled") ?? null;
  const last = [...mine].reverse().find((m) => m.status === "completed") ?? null;
  const final = rows.find((m) => m.round_no === 8 && m.status === "completed");
  const champion = !!final && final.winner === myClub;
  const groupDone = rows.filter((m) => isGroupRound(m.round_no)).length === 48 && rows.filter((m) => isGroupRound(m.round_no)).every((m) => m.status === "completed");
  const tables = groupTables(rows.filter((m) => isGroupRound(m.round_no)), groups);
  const myGroup = groups.findIndex((g) => g.includes(myClub));
  const outInGroup = groupDone && myGroup >= 0 && !tables[myGroup].slice(0, 2).some((r) => r.clubId === myClub);
  const outInKnockout = !!last && !isGroupRound(last.round_no) && last.winner !== myClub && !next;
  const eliminated = outInGroup || outInKnockout;
  return { next, last, final, champion, eliminated, outInGroup, tables, myGroup };
}

/** The Egyptian clubs of a cup, read from a final league table (best first). */
export function egyptFromTable(compId: string, table: { clubId: string }[]): string[] {
  const cup = cafCup(compId);
  return (cup?.egypt ?? []).map((pos) => table[pos - 1]?.clubId).filter(Boolean) as string[];
}

/** Which cup a final league position leads to, if any. */
export function cupForPosition(position: number): string | null {
  return CAF_CUPS.find((c) => c.egypt.includes(position))?.id ?? null;
}

/** In a league career the cup rounds are tied to the league calendar: round N opens after this many of your league matches. */
export const CONT_UNLOCK = [3, 7, 11, 15, 19, 23, 27, 31, 36];

/** How many league matches your club has played in a season of the Egyptian league. */
export async function leagueProgress(client: SupabaseClient, userId: string, season: string, clubId: string): Promise<number> {
  const { data } = await client
    .from("league_matches")
    .select("home_club, away_club, status")
    .eq("user_id", userId)
    .eq("league_id", EGYPT_LEAGUE)
    .eq("season", season);
  return (data ?? []).filter((m: { home_club: string; away_club: string; status: string }) => m.status === "completed" && (m.home_club === clubId || m.away_club === clubId)).length;
}

/**
 * Looks at every finished Egyptian league season of the manager. Finishing 1st
 * to 4th opens a continental competition in the NEXT season (1st-2nd the
 * Champions League, 3rd-4th the Confederation Cup), with the two Egyptian
 * places taken from that final table. Returns every league-qualified entry
 * (new ones are saved), newest season first.
 */
export async function qualifyFromLeague(client: SupabaseClient, userId: string, clubId: string): Promise<ContSetup[]> {
  const { data } = await client
    .from("league_matches")
    .select("home_club, away_club, home_score, away_score, status, season, matchday, id")
    .eq("user_id", userId)
    .eq("league_id", EGYPT_LEAGUE);
  const bySeason = new Map<string, Match[]>();
  for (const m of (data ?? []) as (Match & { season: string })[]) {
    const list = bySeason.get(m.season) ?? [];
    list.push(m);
    bySeason.set(m.season, list);
  }

  const found: ContSetup[] = [];
  for (const [season, ms] of bySeason) {
    if (!ms.length || ms.some((m) => m.status !== "completed")) continue;
    const table = calculateStandings(ms, EGYPT_LEAGUE);
    const position = table.findIndex((r) => r.clubId === clubId) + 1;
    const compId = position ? cupForPosition(position) : null;
    if (!compId) continue;
    found.push({ comp_id: compId, season: nextSeason(season), club_id: clubId, egypt: egyptFromTable(compId, table), source: "league" });
  }

  for (const setup of found) {
    const { data: have } = await client.from("continental_seasons").select("comp_id").eq("user_id", userId).eq("comp_id", setup.comp_id).eq("season", setup.season).limit(1);
    if (!have?.length) {
      try {
        await saveContSetup(client, userId, setup);
      } catch {
        /* run supabase/014_continental.sql; the entry shows again next visit */
      }
    }
  }

  const { data: stored } = await client.from("continental_seasons").select("comp_id, season, club_id, egypt, source").eq("user_id", userId).eq("source", "league").order("season", { ascending: false });
  return (stored ?? []) as ContSetup[];
}

/**
 * The Egyptian Super Cup of a career: the top four of the manager's own league table once
 * the whole season is played, saved the first time it applies. The competition is played at
 * the end of that season, so it carries the season it was played in, not the next one.
 */
export async function egyptSuperSetup(client: SupabaseClient, userId: string, clubId: string, roomId?: string | null): Promise<ContSetup | null> {
  // in a shared league the room's own Super Cup is the one that counts, seeded by play-caf:
  // a personal copy would give the same four clubs a second competition and a second trophy
  const inRoom = roomId ?? (await client.from("manager_contracts").select("room_id").eq("user_id", userId).maybeSingle()).data?.room_id ?? null;
  if (inRoom) return null;
  const { data } = await client
    .from("league_matches")
    .select("home_club, away_club, home_score, away_score, status, season, matchday, id")
    .eq("user_id", userId)
    .eq("league_id", EGYPT_LEAGUE)
    .eq("status", "completed");
  const bySeason = new Map<string, Match[]>();
  for (const m of (data ?? []) as (Match & { season: string })[]) {
    const list = bySeason.get(m.season) ?? [];
    list.push(m);
    bySeason.set(m.season, list);
  }
  for (const season of [...bySeason.keys()].sort().reverse()) {
    const all = bySeason.get(season) ?? [];
    const matchdays = [...new Set(all.map((m) => Number(m.matchday ?? 0)))].sort((a, b) => a - b);
    // the four come from the final table: nothing qualifies until the league season is played out
    if (!leagueSeasonOver(matchdays.length, EGYPT_LEAGUE)) continue;
    const table = calculateStandings(all, EGYPT_LEAGUE);
    const place = table.findIndex((r) => r.clubId === clubId) + 1;
    if (!place || place > 4) continue;
    const egypt = table.slice(0, 4).map((r) => r.clubId);
    const have = await fetchContSetup(client, userId, EGYPT_SUPER_ID, season);
    if (have) {
      // a field saved under the old halfway rule is corrected while nothing has been played
      const played = await fetchCont(client, userId, EGYPT_SUPER_ID, season).catch(() => [] as ContMatch[]);
      if (played.some((m) => m.status === "completed") || have.egypt.join() === egypt.join()) return have;
      const refreshed: ContSetup = { ...have, egypt, source: "league" };
      try {
        await saveContSetup(client, userId, refreshed);
        return refreshed;
      } catch {
        return have;
      }
    }
    const setup: ContSetup = { comp_id: EGYPT_SUPER_ID, season, club_id: clubId, egypt, source: "league" };
    try {
      await saveContSetup(client, userId, setup);
    } catch {
      /* run the continental SQL; the entry shows again next visit */
    }
    return setup;
  }
  return null;
}

export { EGYPT_LEAGUE };
