/**
 * The League Cup.
 *
 * Every season the 20 clubs are drawn (same draw for the same user and
 * season). Eight clubs play a qualifying round of four ties, the four winners
 * join the other twelve clubs, and 16 clubs play a knockout: round of 16,
 * quarter-finals, semi-finals, final. One match per tie, penalties if level.
 *
 * Rows are created round by round, once the round before it is finished.
 * Results use the same seeded simulation as the league.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { allClubs as clubs, clubsOfLeague } from "@/lib/football/leagueClubs";
import { sharedScores, shareScores, type SimContext } from "@/lib/football/strength";
import { simOptionsFor } from "@/lib/football/tieOptions";
import { simulateFixture, simulateWithExtraTime, type MatchEvent, type SimOptions, type SimulationResult } from "@/lib/football/matchSim";
import { matchup, aiStyle } from "@/lib/football/tactics";
import { cupKickoff, CUP_AFTER_MATCHDAYS } from "@/lib/football/schedule";
import { runShootout, shootingOrder, type Shooter } from "@/lib/football/shootout";

import { nowMs } from "@/lib/serverTime";
import { CUP_PRIZE_FROM, payCupPrizes } from "@/lib/football/prizes";
/**
 * How many ties the qualifying round has: the clubs that do not fit into the sixteen of the
 * round of 16. Twenty clubs give four ties and twelve clubs straight through; eighteen (Germany)
 * give two ties and fourteen straight through. A league of sixteen or fewer needs none.
 */
export function qualifyingTies(leagueId = "premier-league") {
  return Math.max(0, clubsOfLeague(leagueId).length - 16);
}

export const CUP_ROUNDS = [
  { no: 0, label: "Qualifying round", ties: 4 },
  { no: 1, label: "Round of 16", ties: 8 },
  { no: 2, label: "Quarter-finals", ties: 4 },
  { no: 3, label: "Semi-finals", ties: 2 },
  { no: 4, label: "Final", ties: 1 },
] as const;

export type CupMatch = {
  id: string;
  user_id: string;
  season: string;
  league_id?: string;
  round_no: number;
  slot: number;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  pens_home: number | null;
  pens_away: number | null;
  winner: string | null;
  status: "scheduled" | "completed";
  kickoff_at: string;
  played_at?: string | null;
};

export type CupResult = SimulationResult & {
  pens_home: number | null;
  pens_away: number | null;
  winner: string;
};

export type PlayedCupRound = {
  mine: { match: CupMatch; result: CupResult } | null;
  others: { match: CupMatch; result: CupResult }[];
};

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

/* ---------- the draw ---------- */

export function drawCup(userId: string, season: string, leagueId = "premier-league") {
  const ids = clubsOfLeague(leagueId).map((c) => c.id);
  const random = rng(`${userId}|${season}|cup-draw`);

  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }

  const q = qualifyingTies(leagueId);
  return {
    qualifiers: Array.from({ length: q }, (_, k) => [ids[2 * k], ids[2 * k + 1]] as [string, string]),
    direct: ids.slice(2 * q),
  };
}

/** Who plays whom in a round, or null while the round before is unfinished. */
export function pairingsFor(
  userId: string,
  season: string,
  roundNo: number,
  previous: CupMatch[],
  leagueId = "premier-league"
): [string, string][] | null {
  const draw = drawCup(userId, season, leagueId);
  /* One bracket for the whole league.

     The draw is one list - the qualifying ties first, then the clubs that came in
     direct - and every later round is paired from that list, never from the order the
     rows happen to be stored in. The winners of a round are put in the draw's own
     order and then meet across the bracket: the first of them with the last, the
     second with the second to last. Two managers of one league who have the same
     results therefore always meet the same clubs, whatever order their rows were
     written in. */
  const order = [...draw.qualifiers.flat(), ...draw.direct];
  const rank = (club: string) => {
    const i = order.indexOf(club);
    return i < 0 ? order.length : i;
  };
  const across = (winners: string[]): [string, string][] => {
    const list = [...winners].sort((a, b) => rank(a) - rank(b));
    const ties: [string, string][] = [];
    for (let k = 0; k < list.length / 2; k++) ties.push([list[k], list[list.length - 1 - k]]);
    return ties;
  };

  if (roundNo === 0) return draw.qualifiers;

  const prev = [...previous].sort((a, b) => a.slot - b.slot);
  const expected = roundNo - 1 === 0 ? draw.qualifiers.length : CUP_ROUNDS[roundNo - 1].ties;
  if (prev.length !== expected || prev.some((m) => m.status !== "completed" || !m.winner)) {
    return null;
  }

  if (roundNo === 1) {
    /* The men who came through the qualifying round meet the clubs that came in direct, one each,
       and the rest of the direct clubs are paired with each other. Sixteen clubs either way, so
       the round of 16 has eight ties whatever size the league is. */
    const through = [...prev.map((m) => m.winner!)].sort((a, b) => rank(a) - rank(b));
    const ties: [string, string][] = [];
    for (let k = 0; k < through.length; k++) ties.push([draw.direct[k], through[k]]);
    const rest = draw.direct.slice(through.length);
    for (let k = 0; k + 1 < rest.length; k += 2) ties.push([rest[k], rest[k + 1]]);
    return ties;
  }

  return across(prev.map((m) => m.winner!));
}

/* ---------- playing a tie ---------- */

function nameOf(id: string) {
  return clubs.find((c) => c.id === id)?.name ?? id;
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

export function simulateTie(
  userId: string,
  season: string,
  roundNo: number,
  home: string,
  away: string,
  options: SimOptions = {}
): CupResult {
  const base = simulateWithExtraTime({
    ...options,
    // the final is played on neutral ground: the side drawn first does not host it, so
    // neither team carries the home advantage. Every earlier round keeps its own venue.
    neutral: roundNo === 4,
    leagueKey: `${userId}:cup`,
    season,
    matchday: 100 + roundNo,
    // the men missing are the league's: round 0 sits after matchday 6, and so on,
    // the same day the team sheet already counts injuries against
    absenceKey: userId,
    absenceMatchday: CUP_AFTER_MATCHDAYS[roundNo] ?? 1,
    homeClub: home,
    awayClub: away,
  });

  // a tie that is level after the thirty minutes of extra time goes to a shoot-out
  if (base.home_score !== base.away_score) {
    return {
      ...base,
      pens_home: null,
      pens_away: null,
      winner: base.home_score > base.away_score ? home : away,
    };
  }

  // still level after 120 minutes: a shoot-out, taken by the players who are on the pitch
  const random = rng(`${userId}|${season}|${roundNo}|${home}|${away}|pens`);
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

/**
 * The options a tie is played with. A tie a manager plays in is played the way he plays a league match:
 * the career squad of the day, the eleven and the formation he saved, his penalty taker, and the style
 * match-up against the opponent. A tie between two computer clubs keeps the plain seeded simulation.
 */
export function tieSimOptions(
  match: Pick<CupMatch, "home_club" | "away_club">,
  sim?: SimContext,
  fixed?: SimOptions["fixed"]
): SimOptions {
  const options = simOptionsFor(match.home_club, match.away_club, sim, fixed);
  /* Who has a manager in the tie is what decides this, not who pressed play. A room's cup round is
     played as one server-side batch, and the manager who asks for it is often one who is already out
     of the cup, so a guard on his own club dropped the career squads from every tie in the round: the
     eleven still arrived (the plan is passed either way) but its men were not in the pool, and
     lineupFor replaced each one with a stand-in from the shipped squad. A signing was never in a cup
     tie because of that. A tie with no manager on either side keeps the shipped squads. */
  const managed = (club: string) => sim?.myClub === club || !!sim?.plans?.[club];
  if (!managed(match.home_club) && !managed(match.away_club)) delete (options as Record<string, unknown>).squads;
  return options;
}

export type CupPin = { home: number; away: number; pens_home: number | null; pens_away: number | null; winner: string };

/** What happened in one cup tie: the detail behind a result, readable by the whole room. */
export type CupTieDetail = {
  room_key: string;
  season: string;
  league_id: string;
  round_no: number;
  slot: number | null;
  home_club: string;
  away_club: string;
  home_score: number;
  away_score: number;
  pens_home: number | null;
  pens_away: number | null;
  winner: string;
  events: MatchEvent[];
  home_xi: { formation: string; ids: string[] } | null;
  away_xi: { formation: string; ids: string[] } | null;
  played_at: string;
};

/** the key a tie is filed under, here and on the cup screen */
export function tieKey(roundNo: number, home: string, away: string) {
  return `${roundNo}|${home}|${away}`;
}

/**
 * Files the detail of a played tie. A tie is written once and never rewritten, so a replay
 * can never change what happened, and a failure here never costs the result itself.
 */
async function saveTieEvents(
  client: SupabaseClient,
  match: CupMatch,
  result: CupResult,
  playedAt: string,
  roomKey: string
) {
  try {
    const { error } = await client.from("cup_tie_events").upsert(
      {
        room_key: roomKey,
        season: match.season,
        league_id: match.league_id ?? "premier-league",
        round_no: match.round_no,
        slot: match.slot,
        home_club: match.home_club,
        away_club: match.away_club,
        home_score: result.home_score,
        away_score: result.away_score,
        pens_home: result.pens_home,
        pens_away: result.pens_away,
        winner: result.winner,
        events: result.events,
        home_xi: result.homeXi ?? null,
        away_xi: result.awayXi ?? null,
        played_at: playedAt,
      },
      { onConflict: "room_key,season,league_id,round_no,home_club,away_club", ignoreDuplicates: true }
    );
    if (error && typeof console !== "undefined") console.warn("cup: tie detail not saved", error.message);
  } catch (err) {
    // the result is already stored; without this row the tie simply has no replay
    if (typeof console !== "undefined") console.warn("cup: tie detail not saved", err);
  }
}

/** Every played tie of this competition, by round and clubs, for the watch button. */
export async function fetchTieDetails(
  client: SupabaseClient,
  roomKey: string,
  season: string,
  leagueId = "premier-league"
) {
  const out = new Map<string, CupTieDetail>();
  const { data, error } = await client
    .from("cup_tie_events")
    .select("*")
    .eq("room_key", roomKey)
    .eq("season", season)
    .eq("league_id", leagueId);
  // a database without supabase/060_cup_tie_events.sql simply has no replays
  if (error) return out;
  for (const row of (data ?? []) as CupTieDetail[]) {
    out.set(tieKey(row.round_no, row.home_club, row.away_club), row);
  }
  return out;
}

async function saveTie(
  client: SupabaseClient,
  match: CupMatch,
  seed: string,
  playedAt: string,
  sim?: SimContext,
  fixed?: { home: number; away: number },
  /** a result dictated for this one tie: the match is played to that score */
  pin?: CupPin
) {
  const options = (fixed?: SimOptions["fixed"]): SimOptions => tieSimOptions(match, sim, fixed);
  // a pin forces the score the match is played to, and the tie is still written: the write
  // below is skipped only for a score the server has already saved (the authority path)
  const forced: SimOptions["fixed"] = pin ? { home: pin.home, away: pin.away } : fixed;

  const day = 100 + match.round_no;
  let result = simulateTie(seed, match.season, match.round_no, match.home_club, match.away_club, options(forced));
  // a pinned tie is played to the dictated score, so a room's stored score must not
  // overwrite it: the pin wins over the shared result, not the other way round
  if (sim?.roomId && !fixed && !pin) {
    // in a shared league the first manager to play a tie decides it for everybody
    const stored = (await sharedScores(client, sim.roomId, match.season, day)).get(`${match.home_club}|${match.away_club}`);
    if (!stored) {
      await shareScores(client, sim.roomId, match.season, day, [{ home: match.home_club, away: match.away_club, hs: result.home_score, as: result.away_score }]);
      const again = (await sharedScores(client, sim.roomId, match.season, day)).get(`${match.home_club}|${match.away_club}`);
      if (again && (again.home !== result.home_score || again.away !== result.away_score)) result = simulateTie(seed, match.season, match.round_no, match.home_club, match.away_club, options(again));
    } else if (stored.home !== result.home_score || stored.away !== result.away_score) {
      result = simulateTie(seed, match.season, match.round_no, match.home_club, match.away_club, options(stored));
    }
  }

  if (pin) {
    // the score is already the dictated one; the shoot-out is dictated too, so the tally
    // and the line that reports it are set here rather than left to the seeded roll
    result = { ...result, pens_home: pin.pens_home, pens_away: pin.pens_away, winner: pin.winner };
    if (pin.pens_home !== null && pin.pens_away !== null) {
      const line = `Level after 90 minutes. ${nameOf(pin.winner)} win ${Math.max(pin.pens_home, pin.pens_away)}-${Math.min(pin.pens_home, pin.pens_away)} on penalties.`;
      result = { ...result, events: result.events.map((e) => (e.type === "whistle" && e.text.includes("on penalties") ? { ...e, text: line } : e)) };
    }
  }

  const { error } = fixed ? { error: null } : await client
    .from("cup_matches")
    .update({
      home_score: result.home_score,
      away_score: result.away_score,
      pens_home: result.pens_home,
      pens_away: result.pens_away,
      winner: result.winner,
      status: "completed",
      played_at: playedAt,
    })
    .eq("id", match.id);
  if (error) throw error;

  // The detail of the tie is kept apart from its result, keyed by the room rather than by
  // the manager, so every manager of the room can open the tie and watch it back.
  await saveTieEvents(client, match, result, playedAt, sim?.roomId ?? match.user_id);

  return {
    match: {
      ...match,
      home_score: result.home_score,
      away_score: result.away_score,
      pens_home: result.pens_home,
      pens_away: result.pens_away,
      winner: result.winner,
      status: "completed" as const,
      played_at: playedAt,
    },
    result,
  };
}

/** Plays every tie of a round together, the manager's tie included. */
export async function playCupRound(
  client: SupabaseClient,
  all: CupMatch[],
  roundNo: number,
  myClub: string,
  seed: string,
  sim?: SimContext,
  /** scores the server already decided and saved (match id -> score): shown here, nothing is rolled or written */
  authority?: { scores: Map<string, { home: number; away: number }>; results?: Map<string, Omit<CupResult, "winner"> & { winner: string | null }>; playedAt: string },
  /** dictated results by tie id, from cup_result_pins: only these ties are pinned */
  pins?: Map<string, CupPin>
): Promise<PlayedCupRound> {
  const ties = all.filter((m) => m.round_no === roundNo && m.status === "scheduled");
  const playedAt = authority?.playedAt ?? new Date().toISOString();
  const out: PlayedCupRound = { mine: null, others: [] };

  await Promise.all(
    ties.map(async (match) => {
      const exact = authority?.results?.get(match.id);
      const entry = exact?.winner ? {
        match: { ...match, home_score: exact.home_score, away_score: exact.away_score, pens_home: exact.pens_home, pens_away: exact.pens_away, winner: exact.winner, status: "completed" as const, played_at: playedAt },
        result: { ...exact, winner: exact.winner },
      } : await saveTie(client, match, seed, playedAt, sim, authority?.scores.get(match.id), pins?.get(match.id));
      if (match.home_club === myClub || match.away_club === myClub) out.mine = entry;
      else out.others.push(entry);
    })
  );

  return out;
}

/* ---------- keeping the bracket moving ---------- */

export async function fetchCup(client: SupabaseClient, userId: string, season: string, leagueId = "premier-league") {
  const { data, error } = await client
    .from("cup_matches")
    .select("*")
    .eq("user_id", userId)
    .eq("season", season)
    .eq("league_id", leagueId)
    .order("round_no", { ascending: true })
    .order("slot", { ascending: true });
  if (error) throw error;
  return (data ?? []) as CupMatch[];
}

async function createRound(
  client: SupabaseClient,
  userId: string,
  season: string,
  roundNo: number,
  ties: [string, string][],
  first: Date,
  leagueId: string
) {
  const kickoff = cupKickoff(first, roundNo, season, leagueId).toISOString();
  const rows = ties.map(([home, away], slot) => ({
    user_id: userId,
    league_id: leagueId,
    season,
    round_no: roundNo,
    slot,
    home_club: home,
    away_club: away,
    status: "scheduled",
    kickoff_at: kickoff,
  }));

  const { error } = await client
    .from("cup_matches")
    .upsert(rows, { onConflict: "user_id,league_id,season,round_no,slot", ignoreDuplicates: true });
  if (error) throw error;
}

/**
 * Every tie kicks off at the hour of league matchday 1. Rounds drawn before
 * the calendar was set that way (or by an older build) are moved onto it here,
 * so a manager never sees the cup at a different time from the league.
 */
async function alignKickoffs(client: SupabaseClient, rows: CupMatch[], first: Date, leagueId: string): Promise<CupMatch[]> {
  const out: CupMatch[] = [];
  for (const match of rows) {
    const want = cupKickoff(first, match.round_no, match.season, match.league_id ?? leagueId).toISOString();
    if (match.status !== "scheduled" || match.kickoff_at === want) {
      out.push(match);
      continue;
    }
    // the update policy only lets a manager touch a tie once it has kicked off, so before that
    // the update matches no row and reports no error. Ask for the row back and believe only that.
    const { data: wrote, error } = await client
      .from("cup_matches")
      .update({ kickoff_at: want })
      .eq("id", match.id)
      .select("id");
    if (error || !wrote || wrote.length === 0) {
      // The row keeps its old hour, and that stored hour is the one the server enforces:
      // a tie never opens before it. So when the two disagree, show the later of them.
      // Showing the computed hour let a tie look open an hour before the server would
      // play it, and the refusal then arrived as "check your connection".
      if (typeof console !== "undefined") console.warn("cup: kickoff left as stored for tie", match.id);
      const stored = new Date(match.kickoff_at).getTime();
      out.push({ ...match, kickoff_at: stored > new Date(want).getTime() ? match.kickoff_at : want });
      continue;
    }
    out.push({ ...match, kickoff_at: want });
  }
  return out;
}

/**
 * Creates the next round when the last one is finished, and plays rounds the
 * manager is not part of (out of the cup, or a tie that is not theirs) once
 * their date has passed. Returns the up-to-date matches.
 */
export async function settleCup(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string,
  first: Date,
  now = nowMs(),
  seed: string = userId,
  sim?: SimContext,
  leagueId = "premier-league"
): Promise<CupMatch[]> {
  let rows = await alignKickoffs(client, await fetchCup(client, userId, season, leagueId), first, leagueId);

  for (let guard = 0; guard < 12; guard++) {
    let changed = false;

    // create whatever round is due next
    const lastNo = rows.length ? Math.max(...rows.map((m) => m.round_no)) : -1;
    const lastRound = rows.filter((m) => m.round_no === lastNo);
    const nextNo = lastNo + 1;

    if (nextNo <= 4 && (lastNo === -1 || lastRound.every((m) => m.status === "completed"))) {
      const ties = pairingsFor(seed, season, nextNo, lastRound, leagueId);
      if (ties) {
        await createRound(client, userId, season, nextNo, ties, first, leagueId);
        changed = true;
      }
    }

    if (changed) {
      rows = await fetchCup(client, userId, season, leagueId);
      continue;
    }

    // play a due round the manager is not in
    for (const round of CUP_ROUNDS) {
      const ties = rows.filter((m) => m.round_no === round.no && m.status === "scheduled");
      if (ties.length === 0) continue;
      const due = new Date(ties[0].kickoff_at).getTime() <= now;
      const involved = ties.some((m) => m.home_club === myClub || m.away_club === myClub);
      if (due && !involved) {
        // The browser must never write a first result. Ask the Edge Function
        // to play and save every tie in this round using its service-role client.
        const { error } = await client.functions.invoke("play-round", {
          body: {
            kind: "cup",
            season,
            round_no: round.no,
            comp_id: null,
            prefs: {},
          },
        });
        if (error) throw error;
        changed = true;
      }
      break; // rounds go in order
    }

    if (!changed) break;
    rows = await fetchCup(client, userId, season, leagueId);
  }

  return rows;
}

/**
 * What the final does once it has been played: the cup's prize money, and the trophy for the
 * manager who won it (once per season).
 *
 * The money is paid here rather than at the season's end, so a club that wins the cup banks it
 * the day the final is played: the winner and the club it beat, both into the acting manager's
 * ledger the way the season-end breakdown writes them. The unique key on season_prizes makes it
 * once per season, so a reload, a room mate opening the same final, or the season-end payout
 * writing the same two lines later pays nothing new.
 */
export async function recordCupWin(
  client: SupabaseClient,
  userId: string,
  season: string,
  myClub: string,
  rows: CupMatch[],
  leagueId = "premier-league"
) {
  const final = rows.find((m) => m.round_no === 4 && m.status === "completed");
  if (!final?.winner) return;

  // a final played before the cup started paying keeps the payout it already had
  const playedAt = final.played_at ? Date.parse(final.played_at) : NaN;
  if (Number.isFinite(playedAt) && playedAt >= Date.parse(CUP_PRIZE_FROM)) {
    const beaten = final.winner === final.home_club ? final.away_club : final.home_club;
    await payCupPrizes(client, { userId, leagueId, season, winner: final.winner, runnerUp: beaten });
  }

  if (final.winner !== myClub) return;

  try {
    await client.from("trophies").upsert(
      [{ user_id: userId, kind: "league_cup", season, club_id: myClub, league_id: leagueId }],
      { onConflict: "user_id,kind,season,league_id", ignoreDuplicates: true }
    );
  } catch {
    /* the final still shows in the bracket */
  }
}

/** Where the manager stands in the cup. */
export function cupStatus(rows: CupMatch[], myClub: string) {
  const mine = rows.filter((m) => m.home_club === myClub || m.away_club === myClub);
  const next = mine.find((m) => m.status === "scheduled") ?? null;
  const last = [...mine].reverse().find((m) => m.status === "completed") ?? null;
  const final = rows.find((m) => m.round_no === 4 && m.status === "completed");
  const eliminated = !!last && last.winner !== myClub && !next;
  const champion = !!final && final.winner === myClub;
  const absent = rows.length > 0 && mine.length === 0; // not drawn into the round yet
  return { next, last, eliminated, champion, absent, final };
}
