/**
 * The nine awards of one ceremony, for one league and one season.
 *
 * This module reads; it never writes. The official result of a finished season is the
 * row `season_awards` already holds for it - the same row the awards page shows - so a
 * ceremony can be replayed as often as the player likes without touching a result.
 * A season that has no saved row yet is worked out live from the matches it has played,
 * and the ceremony says so.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { allClubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { seasonLabel } from "@/lib/football/season";
import { loadDeductions } from "@/lib/football/bank";
import { loadRoomPoints } from "@/lib/football/fifa";
import { myRoom } from "@/lib/football/rooms";
import { readResults } from "@/lib/football/results";
import { calculateStandings, deductionsFor, type Match, type StandingRow } from "@/lib/football/table";
import { computeStats, squadsAt, type PlayerStat, type StatMatch } from "@/lib/football/stats";
import { photoOf } from "@/lib/football/playerPhotos";
import { boardTarget } from "@/lib/football/awards";
import type { Deal } from "@/lib/football/transfers";
import type { Renewal } from "@/lib/football/contracts";
import type { TrainingRow } from "@/lib/football/development";
import type { Position } from "@/lib/football/squads";

export type CeremonyStat = { label: string; value: string };

export type CeremonyNominee = {
  id: string;
  name: string;
  clubId: string;
  clubName: string;
  clubLogo: string;
  position: Position | null;
  nationality: string | null;
  age: number | null;
  /** the picture the rest of the game shows for him, or null when the game has none */
  photo: string | null;
  stats: CeremonyStat[];
  /** only used to order the nominees: never shown as a fact */
  score: number;
  isMine: boolean;
};

export type CeremonyAwardKind = "player" | "club" | "manager" | "xi";

export type CeremonyAward = {
  key: string;
  title: string;
  blurb: string;
  kind: CeremonyAwardKind;
  nominees: CeremonyNominee[];
  winner: CeremonyNominee | null;
  /** said on the screen when the season holds nothing for this award */
  empty: string;
};

export type Ceremony = {
  leagueId: string;
  leagueName: string;
  season: string;
  seasonLabel: string;
  myClubId: string;
  /** true when the season's awards are the saved, official row */
  official: boolean;
  /** false when there is no season to present at all */
  ready: boolean;
  awards: CeremonyAward[];
};

const NOMINEES = 5;

const clubOf = (id: string) => allClubs.find((c) => c.id === id);

const blank = (clubId: string): CeremonyNominee => {
  const club = clubOf(clubId);
  return {
    id: clubId,
    name: club?.name ?? clubId,
    clubId,
    clubName: club?.name ?? clubId,
    clubLogo: club?.logo ?? "",
    position: null,
    nationality: null,
    age: null,
    photo: null,
    stats: [],
    score: 0,
    isMine: false,
  };
};

type Pool = {
  /** every player of the league this season, with his club, position, rating and age */
  players: CeremonyNominee[];
  byId: Map<string, CeremonyNominee>;
  stats: Map<string, PlayerStat>;
  table: StandingRow[];
};

function buildPool(args: {
  matches: StatMatch[];
  table: StandingRow[];
  deals: Deal[];
  training: TrainingRow[];
  renewals: Renewal[];
  myClub: string;
  season: string;
}): Pool {
  const { matches, table, deals, training, renewals, myClub, season } = args;
  const stats = computeStats({ matches, deals, training, own: { club: myClub, renewals } });
  const squads = squadsAt(deals, season, 999, training, { club: myClub, renewals });

  /* the rating, age and position of a man come from the squad he is in now; a man who
     has left the league keeps the numbers of the last squad the game has for him */
  const where = new Map<string, { club: string; rating: number; age: number; nationality: string; position: Position }>();
  for (const [club, list] of Object.entries(squads)) {
    for (const p of list) where.set(p.id, { club, rating: p.rating, age: p.age, nationality: p.nationality, position: p.position });
  }

  const byStat = new Map(stats.best.map((s) => [s.id, s]));
  const players: CeremonyNominee[] = [];
  for (const s of stats.best) {
    const here = where.get(s.id);
    const clubId = here?.club ?? s.club;
    const club = clubOf(clubId);
    players.push({
      id: s.id,
      name: s.name,
      clubId,
      clubName: club?.name ?? clubId,
      clubLogo: club?.logo ?? "",
      position: here?.position ?? s.position,
      nationality: here?.nationality ?? null,
      age: here?.age ?? null,
      photo: photoOf({ id: s.id }),
      stats: [
        { label: "Apps", value: String(s.apps) },
        { label: "Goals", value: String(s.goals) },
        { label: "Assists", value: String(s.assists) },
        { label: "Rating", value: here ? String(here.rating) : "-" },
      ],
      score: 0,
      isMine: clubId === myClub,
    });
  }

  return { players, byId: new Map(players.map((p) => [p.id, p])), stats: byStat, table };
}

/** the top n of a category, with its own score on each nominee */
function rank(pool: Pool, pick: (p: CeremonyNominee, s: PlayerStat) => number | null, n = NOMINEES): CeremonyNominee[] {
  const scored: CeremonyNominee[] = [];
  for (const p of pool.players) {
    const s = pool.stats.get(p.id);
    if (!s) continue;
    const score = pick(p, s);
    if (score === null) continue;
    scored.push({ ...p, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, n);
}

const ratingOf = (p: CeremonyNominee) => Number(p.stats.find((s) => s.label === "Rating")?.value) || 0;

function playerAward(args: {
  key: string;
  title: string;
  blurb: string;
  nominees: CeremonyNominee[];
  empty: string;
}): CeremonyAward {
  return { ...args, kind: "player", winner: args.nominees[0] ?? null };
}

export function buildCeremony(args: {
  leagueId: string;
  season: string;
  myClub: string;
  matches: StatMatch[];
  table: StandingRow[];
  deals: Deal[];
  training: TrainingRow[];
  renewals: Renewal[];
  /** the managers of the room, with the club each one manages */
  managers: { userId: string; name: string | null; clubId: string; avatar: string | null }[];
  /** the saved, official awards of this season when the game has already stored them */
  saved: {
    golden?: { id: string } | null;
    best?: { id: string } | null;
    xi?: { id: string }[];
    champion?: string;
    keeper?: { id: string } | null;
    manager?: { club: string; name: string | null; position: number; target: number } | null;
  } | null;
}): Ceremony {
  const { leagueId, season, myClub, matches, table, managers, saved } = args;
  const league = leagueOf(leagueId);
  const pool = buildPool({ ...args, myClub });

  const winnerFor = (list: CeremonyNominee[], officialId?: string | null) => {
    if (!officialId) return list[0] ?? null;
    const found = list.find((p) => p.id === officialId);
    if (found) return found;
    /* the official winner is not in the top five this read worked out: put him first anyway,
       because the saved row is the result and this is only a presentation of it */
    const p = pool.byId.get(officialId);
    return p ? { ...p, score: (list[0]?.score ?? 0) + 1 } : (list[0] ?? null);
  };

  const ballon = rank(pool, (p, s) => s.total + ratingOf(p) * 0.6);
  const boot = rank(pool, (_p, s) => (s.goals > 0 ? s.goals + s.assists * 0.01 : null));
  /* clean sheets first, then the goals he let in: the same order the game's own keeper ranking uses
     (stats.keepers), so the ceremony and the awards screen name the same goalkeeper */
  const keeper = rank(pool, (p, s) => (p.position === "GK" && s.apps > 0 ? (s.cleanSheets ?? 0) * 1000 - (s.conceded ?? 0) : null));
  const young = rank(pool, (p, s) => (p.age !== null && p.age <= 21 ? s.total + ratingOf(p) * 0.8 : null));
  const defender = rank(pool, (p, s) => (p.position === "DF" ? ratingOf(p) + s.goals * 1.5 + s.assists : null));
  const midfielder = rank(pool, (p, s) => (p.position === "MF" ? ratingOf(p) + s.assists * 1.2 + s.goals * 0.8 : null));

  /* the clubs: the final table, best first */
  const clubNominee = (row: StandingRow): CeremonyNominee => {
    const base = blank(row.clubId);
    return {
      ...base,
      score: row.points,
      stats: [
        { label: "Points", value: String(row.points) },
        { label: "Played", value: String(row.played) },
        { label: "Won", value: String(row.won) },
        { label: "Goal difference", value: `${row.gd > 0 ? "+" : ""}${row.gd}` },
      ],
      isMine: row.clubId === myClub,
    };
  };
  const clubs = table.slice(0, NOMINEES).map(clubNominee);

  /* The managers: the board's own rule, the same one the saved row uses (awards.ts, managerOfSeason).
     Every club has a target for its size, and the manager who finishes furthest above his is the one
     of the season. A club run by a person in the room carries his name; the game keeps no name for
     the manager of a computer club, so that club speaks for him. A solo career therefore still names
     a manager of the season, where it used to present none. */
  const ordinalOf = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
  const managerNominees: CeremonyNominee[] = table
    .map((row, i) => {
      const position = i + 1;
      const target = boardTarget(row.clubId);
      return { row, position, target, person: managers.find((m) => m.clubId === row.clubId), score: target - position };
    })
    .sort((a, b) => b.score - a.score || a.position - b.position || a.row.clubId.localeCompare(b.row.clubId))
    .slice(0, NOMINEES)
    .map(({ row, position, target, person, score }) => {
      const base = blank(row.clubId);
      return {
        ...base,
        id: `manager:${row.clubId}`,
        name: person?.name?.trim() || base.clubName,
        stats: [
          { label: "Finish", value: ordinalOf(position) },
          { label: "Board target", value: ordinalOf(target) },
          { label: "Points", value: String(row.points) },
        ],
        score,
        isMine: row.clubId === myClub,
      };
    });

  const xiList: CeremonyNominee[] = (saved?.xi?.length ? saved.xi.map((p) => pool.byId.get(p.id)).filter(Boolean) : []) as CeremonyNominee[];

  const awards: CeremonyAward[] = [
    playerAward({
      key: "ballon",
      title: "Ballon d'Or",
      blurb: "The player of the season: goals, assists and the rating he kept all year.",
      nominees: ballon,
      empty: "No goals or assists were recorded this season.",
    }),
    {
      key: "manager",
      title: "Manager of the Year",
      blurb: "The manager whose club finished furthest above the target its board set it.",
      kind: "manager",
      nominees: managerNominees,
      winner: managerNominees[0] ?? null,
      empty: "No season was played.",
    },
    playerAward({
      key: "boot",
      title: "Golden Boot",
      blurb: "The most goals in the league.",
      nominees: boot,
      empty: "Nobody scored this season.",
    }),
    playerAward({
      key: "keeper",
      title: "Best Goalkeeper",
      blurb: "Clean sheets first, then the goals he kept out.",
      nominees: keeper,
      empty: "No goalkeeper played this season.",
    }),
    playerAward({
      key: "young",
      title: "Young Player of the Year",
      blurb: "The best season from a player of 21 or under.",
      nominees: young,
      empty: "No player of 21 or under recorded a season this year.",
    }),
    playerAward({
      key: "defender",
      title: "Best Defender",
      blurb: "The defender with the strongest season.",
      nominees: defender,
      empty: "No defender recorded a season this year.",
    }),
    playerAward({
      key: "midfielder",
      title: "Best Midfielder",
      blurb: "The midfielder with the strongest season.",
      nominees: midfielder,
      empty: "No midfielder recorded a season this year.",
    }),
    {
      key: "club",
      title: "Best Club",
      blurb: "The champions of the league.",
      kind: "club",
      nominees: clubs,
      winner: clubs[0] ?? null,
      empty: "No matches were played this season.",
    },
    {
      key: "xi",
      title: "Team of the Season",
      blurb: "The best eleven of the league: rating first, with a bonus for goals and assists.",
      kind: "xi",
      nominees: xiList,
      winner: null,
      empty: "The team of the season is named when the season is saved.",
    },
  ];

  /* the saved row is the official result: where it names a winner, he wins here too */
  if (saved) {
    const set = (key: string, officialId?: string | null) => {
      const award = awards.find((a) => a.key === key);
      if (!award) return;
      const winner = winnerFor(award.nominees, officialId);
      if (winner) award.winner = winner;
    };
    set("ballon", saved.best?.id);
    set("boot", saved.golden?.id);
    set("keeper", saved.keeper?.id);
    /* the manager of the season is a club in the saved row: it wins here even when the read above
       put a different club first */
    if (saved.manager?.club) {
      const award = awards.find((a) => a.key === "manager");
      const base = blank(saved.manager.club);
      if (award) {
        const winner: CeremonyNominee = {
          ...base,
          id: `manager:${saved.manager.club}`,
          name: saved.manager.name?.trim() || base.clubName,
          stats: [
            { label: "Finish", value: ordinalOf(saved.manager.position) },
            { label: "Board target", value: ordinalOf(saved.manager.target) },
          ],
          score: (award.winner?.score ?? 0) + 1,
          isMine: saved.manager.club === myClub,
        };
        award.winner = winner;
        award.nominees = [winner, ...award.nominees.filter((n) => n.id !== winner.id)];
      }
    }
    if (saved.champion) {
      const club = awards.find((a) => a.key === "club");
      const champion = blank(saved.champion);
      if (club) club.winner = club.nominees.find((n) => n.id === saved.champion) ?? { ...champion, score: 0 };
    }
  }

  return {
    leagueId,
    leagueName: league.name,
    season,
    seasonLabel: seasonLabel(season),
    myClubId: myClub,
    official: !!saved,
    ready: matches.length > 0,
    awards,
  };
}

/**
 * Everything the ceremony needs for one league and one season, read from the game.
 * Nothing is written: replaying a ceremony cannot change a result.
 */
export async function loadCeremony(
  client: SupabaseClient,
  opts: { userId: string; leagueId: string; clubId: string; season: string; roomId: string | null }
): Promise<Ceremony> {
  const { userId, leagueId, clubId, season, roomId } = opts;

  const [results, savedRow, deductions, roomPoints, room] = await Promise.all([
    readResults(client, { userId, leagueId, season, events: true }),
    client
      .from("season_awards")
      .select("season, position, awards")
      .eq("user_id", userId)
      .eq("league_id", leagueId)
      .eq("club_id", clubId)
      .eq("season", season)
      .maybeSingle(),
    loadDeductions(client, userId, leagueId, season, false),
    roomId ? loadRoomPoints(client, roomId, season) : Promise.resolve({} as Record<string, number>),
    roomId ? myRoom(client, roomId) : Promise.resolve(null),
  ]);

  const matches = ((results.data ?? []) as Match[]).filter((m) => m.status === "played" || m.home_score !== null);
  const table = calculateStandings(matches, leagueId, deductionsFor(roomPoints, clubId, deductions));

  let deals: Deal[] = [];
  let training: TrainingRow[] = [];
  let renewals: Renewal[] = [];
  if (matches.length) {
    const [d, t, r] = await Promise.all([
      client.from("transfers").select("*").eq("user_id", userId),
      client.from("training_sessions").select("season, matchday, player_id, gain, created_at, league_id").eq("user_id", userId),
      client.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", userId).order("created_at", { ascending: true }),
    ]);
    deals = (d.data ?? []) as Deal[];
    training = (t.data ?? []) as TrainingRow[];
    renewals = (r.data ?? []) as Renewal[];
  }

  const managers = (room?.members ?? [])
    .filter((m) => m.club_id)
    .map((m) => ({ userId: m.user_id, name: m.name, clubId: m.club_id, avatar: m.avatar }));

  const saved = (savedRow.data?.awards ?? null) as
    | {
        golden?: { id: string } | null;
        best?: { id: string } | null;
        xi?: { id: string }[];
        champion?: string;
        keeper?: { id: string } | null;
        manager?: { club: string; name: string | null; position: number; target: number } | null;
      }
    | null;

  return buildCeremony({
    leagueId,
    season,
    myClub: clubId,
    matches: matches as unknown as StatMatch[],
    table,
    deals,
    training,
    renewals,
    managers,
    saved,
  });
}

/** The ceremony with nothing in it: what a season that has not been played shows. */
export function emptyCeremony(leagueId = "premier-league", season = "", myClub = ""): Ceremony {
  const league = leagueOf(leagueId);
  const built = buildCeremony({
    leagueId,
    season,
    myClub,
    matches: [],
    table: [],
    deals: [],
    training: [],
    renewals: [],
    managers: [],
    saved: null,
  });
  return { ...built, ready: false, leagueName: league.name };
}
