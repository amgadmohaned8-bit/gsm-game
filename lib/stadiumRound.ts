/**
 * The round's tifos.
 *
 * After a round is played, every club in the room gets one picture of its stand, taken
 * inside the stadium - the cloth on the tier, the crowd around it, the pyro - and the feed
 * shows them all in one post. This module is the server half: who may read the round, which
 * stand each club is captured on, and what a capture is allowed to be.
 *
 * The picture is made once, on the first client that opens the feed after the round, and
 * stored: the same file is served to every manager in the room, so the round looks the same
 * on a phone that can render the stadium and one that cannot.
 */

import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { allClubs, clubsOfLeague, hasClubs } from "@/lib/football/leagueClubs";
import { activeSeason } from "@/lib/football/season";
import { SECTIONS, type StadiumClub, type StadiumSection, type TifoStyle, clampTifoSize } from "@/lib/stadiumTifo";
import { ART_BUCKETS, artUrl } from "@/lib/stadiumArt";

export const ROUND_BUCKET = "round-tifos";
/** 3:2, the ratio of a photo in the feed, at 3x the width of the slot it fills */
export const CAPTURE_WIDTH = 1440;
export const CAPTURE_HEIGHT = 960;
export const MAX_CAPTURE_BYTES = 400_000;
/** the first stand a club is shot on: its goal end if it has one, because that is the
    stand the camera holds whole and the one that reads at card size */
export const CAPTURE_ORDER: StadiumSection[] = ["goal_end", "left_sideline", "right_sideline"];

export type RoundScope = {
  user: string;
  league: string;
  season: string;
  club: StadiumClub;
  room: string | null;
  /** every club in the room, the caller's included */
  clubs: StadiumClub[];
};

export type RoundTifoArt = { version: string; imageUrl: string | null; style: TifoStyle; size: number };
export type RoundClub = {
  id: string;
  name: string;
  logo: string;
  colors: [string, string];
  /** the club's uploaded tifos, signed, by stand */
  tifos: Partial<Record<StadiumSection, RoundTifoArt>>;
  /** the picture the feed shows for this club's stand this round */
  capture: { section: StadiumSection; url: string } | null;
  /** whether that picture shows a tifo */
  hasTifo: boolean;
  /** whether the picture was taken inside the stadium and stored (not the uploaded artwork) */
  stored: boolean;
  /** the tifo version the stored picture was taken with, or null when there is none */
  storedVersion: string | null;
  /** what the client still has to render and send, or null when nothing is missing */
  need: { section: StadiumSection; tifo: RoundTifoArt | null } | null;
};
export type RoundManifest = {
  matchday: number;
  season: string;
  complete: boolean;
  clubs: RoundClub[];
};

export class Issue extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const hex = (x: unknown): x is string => typeof x === "string" && /^#[a-f\d]{6}$/i.test(x);

/** The same club colours the stadium display uses, so a capture and the display agree. */
export function clubColors(club: { id: string; colors?: unknown[] }): [string, string] {
  const available = club.colors;
  return club.id === "zed"
    ? ["#178958", "#ffffff"]
    : available && hex(available[0]) && hex(available[1])
      ? [available[0], available[1]]
      : ["#248889", "#e1f7f1"];
}

const asClub = (found: { id: string; name: string; logo: string; colors?: unknown[] }): StadiumClub => ({
  id: found.id, name: found.name, logo: found.logo, colors: clubColors(found),
});

/**
 * Who is asking, and which round they are allowed to look at. Same rules as Stadium
 * Display: a signed-in manager with an active career, and in a room, a club that is
 * really his.
 */
export async function roundScope(request: Request): Promise<{ db: SupabaseClient; scope: RoundScope }> {
  const token = /^Bearer ([\w.\-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new Issue(401, "Sign in to see the round's tifos.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) throw new Issue(503, "Round tifos are not available right now.");
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const auth = await db.auth.getUser(token);
  const user = auth.data.user?.id;
  if (!user || auth.error) throw new Issue(401, "Sign in again to see the round's tifos.");

  const { data: contract, error } = await db
    .from("manager_contracts")
    .select("selected_league,selected_club,room_id")
    .eq("user_id", user)
    .maybeSingle();
  if (error) throw new Issue(503, "Couldn't check your current career.");
  const league = contract?.selected_league as string | undefined;
  if (!league) throw new Issue(403, "Choose a club in an active career first.");
  const pool = hasClubs(league) ? clubsOfLeague(league) : allClubs;
  const selected = pool.find((candidate) => candidate.id === contract?.selected_club);
  if (!selected) throw new Issue(403, "Choose a club in an active career first.");
  const room = (contract?.room_id ?? null) as string | null;

  let clubIds = [selected.id];
  if (room) {
    const [member, leagueRoom] = await Promise.all([
      db.from("room_members").select("club_id").eq("room_id", room).eq("user_id", user).maybeSingle(),
      db.from("rooms").select("league_id").eq("id", room).maybeSingle(),
    ]);
    if (member.error || leagueRoom.error) throw new Issue(503, "Couldn't check your room membership.");
    if (member.data?.club_id !== selected.id || leagueRoom.data?.league_id !== league) {
      throw new Issue(403, "This club isn't yours in the current room.");
    }
    const members = await db.from("room_members").select("club_id").eq("room_id", room);
    if (members.error) throw new Issue(503, "Couldn't read the room's clubs.");
    clubIds = [...new Set(((members.data ?? []) as { club_id: string }[]).map((row) => row.club_id))];
  }

  const clubs = clubIds
    .map((id) => pool.find((candidate) => candidate.id === id))
    .filter((found): found is NonNullable<typeof found> => !!found)
    .map(asClub);

  const season = await activeSeason(db, user, league);
  return { db, scope: { user, league, season, club: asClub(selected), room, clubs: clubs.length ? clubs : [asClub(selected)] } };
}

type TifoRow = { club_id: string; section: StadiumSection; version: string; object_path: string; style?: string | null; size?: number | string | null };

function tifosByClub(rows: TifoRow[]): Map<string, Partial<Record<StadiumSection, RoundTifoArt>>> {
  const byClub = new Map<string, Partial<Record<StadiumSection, RoundTifoArt>>>();
  for (const row of rows) {
    const list = byClub.get(row.club_id) ?? {};
    const style: TifoStyle = row.style === "cutout" ? "cutout" : "cloth";
    list[row.section] = { version: row.version, imageUrl: artUrl(ART_BUCKETS.tifos, row.object_path), style, size: clampTifoSize(style, row.size) };
    byClub.set(row.club_id, list);
  }
  return byClub;
}

/**
 * The tifos a club had up when the round kicked off, at their stable, cacheable addresses.
 *
 * The snapshot (supabase/migrations/20261225230000_stadium_tifo_rounds.sql) is written by the
 * first result of the round, which is the moment the round is played. Reading it rather than the
 * live row is what keeps a stand's picture to its own round: a tifo put up after the match, or
 * removed after it, does not change what the round looked like. A round played before the
 * snapshot existed has no rows here and falls back to the live tifos, exactly as it used to.
 */
async function signedTifos(
  db: SupabaseClient,
  scope: RoundScope,
  clubIds: string[],
  matchday: number
): Promise<{ art: Map<string, Partial<Record<StadiumSection, RoundTifoArt>>>; versions: Map<string, string> | null }> {
  let snapshot = db
    .from("stadium_tifo_rounds")
    .select("club_id,section,version,object_path,style,size")
    .eq("league_id", scope.league)
    .eq("season", scope.season)
    .eq("matchday", matchday)
    .in("club_id", clubIds);
  snapshot = scope.room ? snapshot.eq("room_id", scope.room) : snapshot.is("room_id", null).eq("owner_user_id", scope.user);
  const { data: frozen, error: frozenError } = await snapshot;
  /* The table arrives with its migration. A deploy that lands first, or a project that has not run
     it, falls through to the live rows instead of failing the round. */
  if (!frozenError && frozen?.length) {
    const rows = frozen as TifoRow[];
    return { art: tifosByClub(rows), versions: new Map(rows.map((row) => [row.club_id, row.version])) };
  }

  let query = db.from("stadium_tifos").select("club_id,section,version,object_path,style,size").eq("league_id", scope.league).in("club_id", clubIds);
  query = scope.room ? query.eq("room_id", scope.room) : query.is("room_id", null).eq("owner_user_id", scope.user);
  /* A tifo belongs to the round it was put up for (supabase/077_stadium_tifo_matchday.sql): one
     prepared for a later match is not part of this round, and never reaches this round's picture
     or the feed. Rows written before that column existed carry null and stay in. */
  query = query.or(`matchday.is.null,matchday.lte.${matchday}`);
  const { data, error } = await query;
  if (error) throw new Issue(503, "Couldn't read the room's tifos.");
  return { art: tifosByClub((data ?? []) as TifoRow[]), versions: null };
}

/** The stand a club is shot on: its first filled one, or its goal end when it has no tifo. */
export function captureSection(tifos: Partial<Record<StadiumSection, RoundTifoArt>> | undefined): StadiumSection {
  return CAPTURE_ORDER.find((section) => !!tifos?.[section]) ?? "goal_end";
}

/**
 * The results the room already holds for this season, by round, as "home|away".
 *
 * Since every manager plays his own fixture, one manager's own copy of the round keeps the other
 * managers' fixtures unplayed for ever: his row for a match between two other managers is theirs
 * to play, and he never writes it. The round is over for the room when the room holds every
 * result, so this is what the two checks below read next to his own rows.
 */
async function roomResults(db: SupabaseClient, scope: RoundScope): Promise<Map<number, Set<string>>> {
  const out = new Map<number, Set<string>>();
  if (!scope.room) return out;
  const { data, error } = await db
    .from("room_results")
    .select("matchday,home_club,away_club")
    .eq("room_id", scope.room)
    .eq("season", scope.season);
  if (error) throw new Issue(503, "Couldn't check the round.");
  for (const row of (data ?? []) as { matchday: number; home_club: string; away_club: string }[]) {
    const set = out.get(row.matchday) ?? new Set<string>();
    set.add(`${row.home_club}|${row.away_club}`);
    out.set(row.matchday, set);
  }
  return out;
}

/** How long after kickoff a match nobody played stops holding the round's pictures back. */
const WAIT_MS = 3 * 60 * 60 * 1000;

type RoundRow = { matchday: number; home_club: string; away_club: string; status: string; home_score: number | null; kickoff_at: string | null };

async function roundRows(db: SupabaseClient, scope: RoundScope, matchday?: number): Promise<RoundRow[]> {
  let query = db
    .from("league_matches")
    .select("matchday,home_club,away_club,status,home_score,kickoff_at")
    .eq("user_id", scope.user)
    .eq("league_id", scope.league)
    .eq("season", scope.season);
  if (matchday !== undefined) query = query.eq("matchday", matchday);
  const { data, error } = await query;
  if (error) throw new Issue(503, "Couldn't check the round.");
  return (data ?? []) as RoundRow[];
}

const unplayed = (rows: RoundRow[], room: Map<number, Set<string>>) =>
  rows.filter((row) => !(row.status === "completed" && row.home_score != null) && !room.get(row.matchday)?.has(`${row.home_club}|${row.away_club}`));

/**
 * Over when something was played and nothing is still due: a manager who never played his match
 * used to hold the whole room's round, and its tifos, for ever.
 */
function isOver(rows: RoundRow[], room: Map<number, Set<string>>): boolean {
  const open = unplayed(rows, room);
  return rows.length > open.length && open.every((row) => !!row.kickoff_at && Date.parse(row.kickoff_at) + WAIT_MS <= Date.now());
}

/** The newest round that is over: what the feed is talking about. */
export async function latestRound(db: SupabaseClient, scope: RoundScope): Promise<number> {
  const rows = await roundRows(db, scope);
  const room = await roomResults(db, scope);
  const byRound = new Map<number, RoundRow[]>();
  for (const row of rows) byRound.set(row.matchday, [...(byRound.get(row.matchday) ?? []), row]);
  const done = [...byRound.entries()].filter(([, list]) => isOver(list, room)).map(([matchday]) => matchday);
  return done.length ? Math.max(...done) : 0;
}

/** The same rule for one round. */
export async function roundComplete(db: SupabaseClient, scope: RoundScope, matchday: number): Promise<boolean> {
  return isOver(await roundRows(db, scope, matchday), await roomResults(db, scope));
}

/** Clubs still to play their match of this round: their tifo stays private until they do. */
async function waitingClubs(db: SupabaseClient, scope: RoundScope, matchday: number): Promise<Set<string>> {
  const open = unplayed(await roundRows(db, scope, matchday), await roomResults(db, scope));
  return new Set(open.flatMap((row) => [row.home_club, row.away_club]));
}

/**
 * The round as the feed needs it: one entry per club in the room, its tifos, the capture
 * that already exists for it, and the one capture still missing.
 */
export async function readRound(db: SupabaseClient, scope: RoundScope, matchday: number): Promise<RoundManifest> {
  const complete = await roundComplete(db, scope, matchday);
  const waiting = await waitingClubs(db, scope, matchday);
  const ids = scope.clubs.map((club) => club.id);
  const [frozenTifos, stored] = await Promise.all([
    signedTifos(db, scope, ids, matchday),
    (async () => {
      let query = db.from("round_tifos").select("*").eq("league_id", scope.league).eq("season", scope.season).eq("matchday", matchday).in("club_id", ids);
      query = scope.room ? query.eq("room_id", scope.room) : query.is("room_id", null).eq("owner_user_id", scope.user);
      const { data, error } = await query;
      if (error) throw new Issue(503, "Couldn't read the round's pictures.");
      return (data ?? []) as { club_id: string; section: StadiumSection; object_path: string; has_tifo: boolean; tifo_version: string | null }[];
    })(),
  ]);

  const tifos = frozenTifos.art;
  const clubs = await Promise.all(scope.clubs.map(async (club): Promise<RoundClub> => {
    const art = tifos.get(club.id) ?? {};
    /* One picture per club per round, on whichever stand it was first taken: a club that moves
       its tifo to another stand mid-round used to gain a second picture and appear twice in the
       round's recap, so the stored picture now decides the stand for the rest of the round. */
    const row = stored.find((item) => item.club_id === club.id);
    const section = row?.section ?? captureSection(art);
    /* A picture belongs to the round only when it was taken of the tifo the round had up. The
       round's snapshot names that tifo; a picture taken after it was replaced carries a different
       version - a tifo put up for the next match, shot after this one was played - and is not this
       round's stand at all, so it never reaches the recap. A round with no snapshot keeps every
       picture it has, exactly as before. */
    const laterTifo =
      !!frozenTifos.versions && !!row && row.has_tifo && (!frozenTifos.versions.get(club.id) || row.tifo_version !== frozenTifos.versions.get(club.id));
    /* The round's picture is the one taken inside the stadium for this round, and it is frozen
       once it is taken. The uploaded artwork is never served as a round's picture: it may be a
       tifo put up for a match that has not been played yet, and handing it out is what showed an
       opponent the tifo before the match (and, through the feed, to the whole room). */
    const capture = row && !laterTifo
      ? { section, url: artUrl(ART_BUCKETS.round, row.object_path), hasTifo: row.has_tifo }
      : null;
    return {
      id: club.id,
      name: club.name,
      logo: club.logo,
      colors: club.colors,
      /* The club's artwork goes out only so a missing picture can be rendered, and only for a
         round that is over: before that the manifest itself would leak it. */
      tifos: complete && !row && !waiting.has(club.id) ? art : {},
      capture: capture ? { section: capture.section, url: capture.url } : null,
      hasTifo: capture?.hasTifo ?? false,
      stored: !!row,
      storedVersion: row?.tifo_version ?? null,
      // a picture is worth making once the round is over, and only when there is not one already
      need: complete && !row && !waiting.has(club.id) ? { section, tifo: art[section] ?? null } : null,
    };
  }));

  return { matchday, season: scope.season, complete, clubs };
}

/** A fresh, private path for one capture: the manager's own folder, like the uploads. */
export const capturePath = (user: string) => `${user}/${randomUUID()}.webp`;
export const scopeKey = (scope: RoundScope) =>
  createHash("sha256").update(JSON.stringify([scope.user, scope.league, scope.room])).digest("hex");
export { SECTIONS };
