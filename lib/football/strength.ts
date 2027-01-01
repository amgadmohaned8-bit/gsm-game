/**
 * Squad strength in the match result.
 *
 * Every club has a base rating. A manager who changes the squad (signs a star,
 * sells the best players) or picks a weaker eleven moves their club's rating up
 * or down for the matches that club plays. The effect is limited so one signing
 * cannot decide a season.
 *
 * In a shared league each manager's strength is stored with their seat, and the
 * first manager to play a match saves its score, so everybody sees the same one.
 */

import type { MatchEvent } from "@/lib/football/matchSim";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STRENGTH_FLOOR, bestEleven, squadOf, teamRating, formations, type FormationName, type Player, type Position } from "@/lib/football/squads";
import { availableSquad } from "@/lib/football/availability";
import { loadFitness, tired } from "@/lib/football/fitness";
import { cardShape, readTactic, tacticBonus, type CardShape, type StyleId, type Tactic } from "@/lib/football/tactics";
import { loadTransferState, type Squads } from "@/lib/football/transfers";
import { fetchMatchContext, type MatchContext } from "@/lib/football/matchContext";
import { squadsAt } from "@/lib/football/stats";
import { getRating } from "@/lib/football/matchSim";

export type SimContext = {
  /** rating points added to a club for its matches, by club id */
  bonus: Record<string, number>;
  /** the shared league, when there is one */
  roomId?: string | null;
  /** squads of that day, to pick the scorers from */
  squads?: Squads;
  /** the style my club plays, for the match-up against the opponent */
  style?: StyleId;
  /** what tackling, marking and the per-line calls do to my matches */
  cards?: CardShape;
  myClub?: string;
  /** how fresh each of my players is */
  fitness?: Record<string, number>;
  /** the penalty taker the manager chose (player id) */
  penalty?: string;
  /** the captain, whose armband is worth half a point of strength while he is on the pitch */
  captain?: string;
  /** the man who takes the free kicks in range (player id) */
  freeKick?: string;
  /** the man who takes the corners (player id) */
  corner?: string;
  /** the formation and eleven the manager fields */
  xi?: { formation: string; ids: string[]; bench?: string[] };
  /** every manager in the room with a club: what that club actually plays, by club id. A club with
      no entry here is a computer club and plays the way its style says. */
  plans?: Record<string, ClubPlan>;
  /** the other managers' clubs in this room. Their fixtures are theirs to play: this client must not
      decide them, so a manager never has a result written for him without pressing start himself. */
  humans?: string[];
};

/** One manager's saved plan for the club he runs: the eleven he picked, how he set it up, and the
    jobs he gave out. It is the same set of facts the match uses for the manager who pressed START. */
export type ClubPlan = {
  style?: StyleId;
  cards?: CardShape;
  xi?: { formation: string; ids: string[]; bench?: string[] };
  penalty?: string;
  captain?: string;
  freeKick?: string;
  corner?: string;
};

/* The club's static rating is the average of its starting eleven, mapped onto the rating scale:
   across the six leagues the game ships, a starting squad's average rating and its club rating
   follow one line of about 1.1 rating points per squad point (Egypt 1.10, La Liga 1.09, Serie A
   0.99, Africa 0.87, the European list 0.95). A squad that is two points better than the one the
   club started with is therefore two points stronger, not twelve: six was five times too steep,
   and the twenty-point ceiling was there only to stop that error running away. With the slope
   right the ceiling has no reason to bite: his squad keeps counting as he improves it. The
   bound below is a sanity limit, not a design limit. */
export const MAX_BONUS = 40;
const SCALE = 1.1;

export type DayCtx = { key: string; season: string; matchday: number; /** fitness of the players, 45-100 */ fit?: Record<string, number>; /** friendly: injuries, bans and cards do not apply */ noAbsence?: boolean };

/** Captain and penalty taker, saved with the lineup (kept on this device and in the manager's prefs). */
export function savedExtras(userId: string, clubId: string): { captain?: string; penalty?: string; freeKick?: string; corner?: string } {
  const id = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  try {
    const saved = JSON.parse(localStorage.getItem(`gsm-lineup:${userId}:${clubId}`) ?? "null");
    return {
      captain: id(saved?.captain),
      penalty: id(saved?.penalty),
      // free kicks and corners are saved on the same lineup object, so one save keeps all four jobs
      freeKick: id(saved?.freeKick) ?? id(saved?.fk),
      corner: id(saved?.corner) ?? id(saved?.co),
    };
  } catch { return {}; }
}

/**
 * What another manager in the room would field and how he would play, read from the saved copies
 * the same way his own screen reads them. Used so a room fixture is played with both managers'
 * plans, not one manager's plan and a computer's idea of the other side.
 */
export function clubPlan(userId: string, clubId: string, squad: Player[], day?: DayCtx): ClubPlan {
  const tactic = readTactic(userId, clubId);
  const lu = currentLineup(userId, clubId, squad, day);
  const jobs = savedExtras(userId, clubId);
  return {
    style: tactic?.style,
    cards: cardShape(tactic),
    xi: { formation: lu.formation, ids: lu.starters.map((p) => p.id), bench: lu.bench.map((p) => p.id) },
    penalty: jobs.penalty,
    captain: jobs.captain,
    freeKick: jobs.freeKick,
    corner: jobs.corner,
  };
}

/** Half a point of strength while the captain is on the pitch: the armband is worth something, and little enough that it never decides a league. */
export function captainPoints(captain: string | undefined, eleven: { id: string }[]): number {
  return captain && eleven.some((p) => p.id === captain) ? 0.5 : 0;
}

/**
 * The eleven the manager saved, as it can be fielded today: his formation and his slots, and only the
 * slots whose player has left the club (sold, moved on) filled from the squad. A saved eleven is never
 * thrown away over one missing name.
 */
export function savedEleven(saved: unknown, squad: Player[]): { formation: FormationName; starters: Player[] } | null {
  const s = saved as { formation?: string; starters?: string[]; slots?: boolean } | null;
  if (!s || typeof s.formation !== "string" || !(s.formation in formations)) return null;
  if (!Array.isArray(s.starters) || s.starters.length !== 11) return null;
  const formation = s.formation as FormationName;
  const byId = new Map(squad.map((p) => [p.id, p]));
  const slots = slotPositions(formation);
  const kept = s.starters.map((id) => (typeof id === "string" ? byId.get(id) ?? null : null));
  // an older save has no slot order: the players it has are lined up by position, goalkeeper first
  const present = kept.filter(Boolean) as Player[];
  const used = new Set<string>();
  // every man he picked who is still at the club owns his place: a stand-in fills an empty slot,
  // he never takes a place that belongs to a starter who is available
  const reserved = new Set(present.map((p) => p.id));
  const out: Player[] = [];
  for (let i = 0; i < 11; i++) {
    const need = slots[i];
    const mine = s.slots ? kept[i] : present.find((p) => p.position === need && !used.has(p.id));
    const free = squad.filter((x) => !used.has(x.id) && !reserved.has(x.id));
    const pick =
      mine && !used.has(mine.id)
        ? mine
        : free.filter((x) => x.position === need).sort((a, b) => b.rating - a.rating)[0] ??
          free.sort((a, b) => b.rating - a.rating)[0] ??
          squad.filter((x) => !used.has(x.id) && x.position === need).sort((a, b) => b.rating - a.rating)[0] ??
          squad.filter((x) => !used.has(x.id)).sort((a, b) => b.rating - a.rating)[0];
    if (!pick) return null;
    used.add(pick.id);
    out.push(pick);
  }
  return { formation, starters: out };
}

/**
 * The seven on the bench: the manager's own when he has picked one, otherwise the best seven who can
 * play. Any player goes on the bench whatever his position; the only limit is the seven places. Only
 * men who can play today are on it.
 */
function benchFor(userId: string, clubId: string, squad: Player[], starters: Player[], pool: Player[]): Player[] {
  const inXi = new Set(starters.map((p) => p.id));
  const canPlay = new Map(pool.map((p) => [p.id, p]));
  let saved: string[] | undefined;
  try {
    const row = JSON.parse(localStorage.getItem(`gsm-lineup:${userId}:${clubId}`) ?? "null");
    if (Array.isArray(row?.bench)) saved = (row.bench as unknown[]).filter((id): id is string => typeof id === "string");
  } catch {
    /* the derived seven */
  }
  const out: Player[] = [];
  for (const id of saved ?? []) {
    const p = canPlay.get(id);
    if (!p || inXi.has(p.id) || out.includes(p)) continue;
    if (out.length >= 7) break;
    out.push(p);
  }
  if (saved) return out;
  return squad
    .filter((p) => canPlay.has(p.id) && !inXi.has(p.id))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 7);
}

/** The formation and eleven for the next match: the saved lineup, with injured or banned players replaced. */
function currentLineupBase(userId: string, clubId: string, squad: Player[], day?: DayCtx): { formation: FormationName; starters: Player[] } {
  const pool = day && !day.noAbsence ? availableSquad(squad, day.key, day.season, day.matchday) : squad;
  const ok = new Set(pool.map((p) => p.id));
  try {
    const saved = JSON.parse(localStorage.getItem(`gsm-lineup:${userId}:${clubId}`) ?? "null");
    const picked = savedEleven(saved, squad);
    if (picked) {
      // an injured or banned starter makes way for the best player of his position who can play
      const used = new Set(picked.starters.filter((p) => ok.has(p.id)).map((p) => p.id));
      const fitted = picked.starters.map((p) => {
        if (ok.has(p.id)) return p;
        const sub = pool.filter((x) => x.position === p.position && !used.has(x.id)).sort((a, b) => b.rating - a.rating)[0];
        if (sub) used.add(sub.id);
        return sub ?? p;
      });
      return { formation: picked.formation, starters: fitted };
    }
  } catch {
    /* the best eleven is fine */
  }
  return { formation: "4-3-3", starters: bestEleven(pool, "4-3-3") };
}

/** The eleven and the seven behind it, ready for a match. */
export function currentLineup(userId: string, clubId: string, squad: Player[], day?: DayCtx): { formation: FormationName; starters: Player[]; bench: Player[] } {
  const base = currentLineupBase(userId, clubId, squad, day);
  const pool = day && !day.noAbsence ? availableSquad(squad, day.key, day.season, day.matchday) : squad;
  return { ...base, bench: benchFor(userId, clubId, squad, base.starters, pool) };
}

/**
 * The rating points this setup adds to the club in a match: the eleven it fields, plus the
 * tactic it plays. Every screen that shows an effect reads it from here, so the lineups page,
 * the tactics board and the match itself all quote the same number.
 */
export function matchEffect(
  userId: string,
  clubId: string,
  eleven: Player[],
  formation?: FormationName,
  fit?: Record<string, number>,
  /** the tactic being edited on screen; omitted means the saved one */
  tactic?: Tactic | null
): { xi: number; tactics: number; captain: number; total: number } {
  /* The eleven is no longer a bonus: its average IS the strength that plays, so the screen quotes
     that average and the points the tactic and the armband add on top of it. */
  const xi = eleven.length ? Math.max(STRENGTH_FLOOR, Math.round((eleven.reduce((sum, p) => sum + tired(p, fit).rating, 0) / eleven.length) * 10) / 10) : 0;
  const tactics = tacticBonus(tactic === undefined ? readTactic(userId, clubId) : tactic, eleven, formation);
  const captain = captainPoints(savedExtras(userId, clubId).captain, eleven);
  /* xi is the strength itself (the eleven's average, which is what plays); total is what is added
     on top of it, so the two numbers on the screen are not the same number twice. */
  return { xi, tactics, captain, total: Math.round((tactics + captain) * 10) / 10 };
}

/**
 * The one number every screen shows as team strength: the rating of the eleven the manager fields,
 * on the same scale as the lineups page. The dashboard, the lineups page, the friendlies board and
 * the tactics board all read it from here, so one squad cannot show four different numbers again.
 * A screen that is editing an eleven it has not saved yet passes that eleven to teamRating()
 * directly: the same function, on the eleven in front of the manager.
 */
export function teamStrength(userId: string, clubId: string, squad: Player[], day?: DayCtx): number {
  const { starters, formation } = currentLineup(userId, clubId, squad, day);
  return teamRating(starters.length ? starters : squad, formation);
}

/**
 * The points a club adds to its own strength: what the tactic is worth, and the armband. The squad
 * itself is no longer a bonus - the eleven's average is the strength now - so adding it here would
 * count the same players twice.
 */
export function strengthBonus(userId: string, clubId: string, squad: Player[], day?: DayCtx): number {
  const { starters: eleven, formation } = currentLineup(userId, clubId, squad, day);
  const captain = captainPoints(savedExtras(userId, clubId).captain, eleven);
  return Math.round((tacticBonus(readTactic(userId, clubId), eleven, formation) + captain) * 10) / 10;
}

/** The position of each slot of a formation, in lineup order: goalkeeper, defenders, midfielders, forwards. */
export function slotPositions(formation: FormationName): Position[] {
  const f = formations[formation];
  return ["GK", ...Array<Position>(f.DF).fill("DF"), ...Array<Position>(f.MF).fill("MF"), ...Array<Position>(f.FW).fill("FW")];
}

/** What a player loses by playing in a slot that is not his position (a goalkeeper or an outfield player in goal loses a lot). */
export function offPositionLoss(natural: Position, slot: Position): number {
  if (natural === slot) return 0;
  return natural === "GK" || slot === "GK" ? 25 : 8;
}

/** Rating points for playing this eleven instead of the club's starting eleven. With the formation, players out of position count for less. */
export function bonusFor(eleven: Player[], clubId: string, fit?: Record<string, number>, formation?: FormationName): number {
  const start = bestEleven(squadOf(clubId), "4-3-3");
  if (!eleven.length || !start.length) return 0;
  const base = start.reduce((sum, p) => sum + p.rating, 0) / start.length;
  const slots = formation && eleven.length === 11 ? slotPositions(formation) : null;
  const now = eleven.reduce((sum, p, i) => sum + tired(p, fit).rating - (slots ? offPositionLoss(p.position, slots[i]) : 0), 0) / eleven.length;
  const raw = (now - base) * SCALE;
  return Math.max(-MAX_BONUS, Math.min(MAX_BONUS, Math.round(raw * 10) / 10));
}

/**
 * A club's strength as one number: the average rating of the eleven it fields, which is what the
 * match plays at. Defined in squads.ts so the match, the screens, the seeding and the second
 * simulator all read the same function and cannot drift apart.
 */
export { clubStrength } from "@/lib/football/squads";

/** A call that never answers must not freeze the match centre. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Everything a match needs to know about squad strength. Never throws: the base ratings are the fallback. */
export async function loadSim(
  client: SupabaseClient,
  opts: { userId: string; clubId: string; roomId?: string | null; season: string; matchday: number | null; leagueId?: string | null; friendly?: boolean; readOnly?: boolean; /** false forces the old reads: the test that compares both paths uses it */ context?: boolean }
): Promise<SimContext> {
  const bonus: Record<string, number> = {};
  let xi: { formation: string; ids: string[]; bench?: string[] } | undefined;
  let squads: Squads | undefined;
  let fitness: Record<string, number> = {};
  try {
    /* One call for the whole context when the database has "match_context", the old nineteen
       reads when it does not. The fallback is what keeps this safe: the code can land before the
       migration, and either can be rolled back without the other. */
    const context: MatchContext | null = opts.context === false
      ? null
      : await fetchMatchContext(client, { userId: opts.userId, clubId: opts.clubId, season: opts.season, matchday: opts.matchday, leagueId: opts.leagueId ?? null, roomId: opts.roomId ?? null }).catch(() => null);
    const state = await withTimeout(loadTransferState(client, opts.userId, opts.clubId, opts.season, opts.matchday, opts.leagueId ?? undefined, false, !opts.readOnly, undefined, context), 8000);
    if (opts.matchday !== null) {
      squads = squadsAt(state.deals, opts.season, opts.matchday, state.training, { club: opts.clubId, renewals: state.renewals });
      // the other clubs as they really are: a player a friend or a computer club sold is no longer there
      for (const [club, list] of Object.entries(state.squads)) if (club !== opts.clubId) squads[club] = list;
    } else squads = state.squads; // a cup or European match: the club as it is today, signings included
    const mySquad = state.squads[opts.clubId] ?? [];
    if (opts.matchday !== null) fitness = await withTimeout(loadFitness(client, opts.userId, opts.season, opts.matchday, state.training, mySquad), 6000).catch(() => ({}));
    const day = opts.matchday !== null ? { key: opts.roomId ?? opts.userId, season: opts.season, matchday: opts.matchday, fit: fitness, noAbsence: !!opts.friendly } : undefined;
    bonus[opts.clubId] = strengthBonus(opts.userId, opts.clubId, state.squads[opts.clubId] ?? [], day);
    const lu = currentLineup(opts.userId, opts.clubId, mySquad, day);
    xi = { formation: lu.formation, ids: lu.starters.map((p) => p.id), bench: lu.bench.map((p) => p.id) };
  } catch {
    // Even when the transfer lookup fails, preserve the saved formation, players and style
    // on the club's base roster rather than falling back to the simulator's default XI.
    const base = squadOf(opts.clubId);
    if (base.length >= 11) {
      const day = opts.matchday === null ? undefined : { key: opts.roomId ?? opts.userId, season: opts.season, matchday: opts.matchday, noAbsence: !!opts.friendly };
      const lu = currentLineup(opts.userId, opts.clubId, base, day);
      bonus[opts.clubId] = strengthBonus(opts.userId, opts.clubId, base, day);
      squads = { ...(squads ?? {}), [opts.clubId]: base };
      xi = { formation: lu.formation, ids: lu.starters.map((p) => p.id), bench: lu.bench.map((p) => p.id) };
    } else bonus[opts.clubId] = 0;
  }

  /* The whole league plays at the strength of the squad it has today, not the one it shipped with:
     the same rule the manager's club always had, so a club that sold its best players is weaker for
     it and the number on a screen is the number in the match. A club whose squad is untouched keeps
     exactly the rating it had. */
  for (const [club, list] of Object.entries(squads ?? {})) {
    if (club === opts.clubId || !list?.length) continue;
    try {
      bonus[club] = bonusFor(bestEleven(list, "4-3-3"), club);
    } catch {
      bonus[club] = 0;
    }
  }

  if (opts.roomId) {
    try {
      /* The write only records our own club's number and the read skips our own row, so they can
         go out together: one round trip instead of two on every screen that builds the simulation. */
      const [, { data }] = await withTimeout(
        Promise.all([
          opts.readOnly
            ? Promise.resolve(null)
            : Promise.resolve(client.from("room_members").update({ strength: bonus[opts.clubId] }).eq("room_id", opts.roomId).eq("user_id", opts.userId)),
          Promise.resolve(client.from("room_members").select("club_id, strength").eq("room_id", opts.roomId)),
        ]),
        6000
      );
      for (const m of (data ?? []) as { club_id: string; strength: number | null }[]) {
        if (m.club_id !== opts.clubId) bonus[m.club_id] = Number(m.strength ?? 0);
      }
    } catch {
      /* the other managers play at base strength */
    }
  }
  const jobs = savedExtras(opts.userId, opts.clubId);
  return { bonus, roomId: opts.roomId ?? null, squads, style: readTactic(opts.userId, opts.clubId)?.style, cards: cardShape(readTactic(opts.userId, opts.clubId)), myClub: opts.clubId, fitness, penalty: jobs.penalty, captain: jobs.captain, freeKick: jobs.freeKick, corner: jobs.corner, xi };
}

/* ---------- shared results ---------- */

export type Score = {
  home: number;
  away: number;
  events?: MatchEvent[];
  /** when the room recorded the result: the round's own date when the fixture has no kickoff */
  at?: string;
};
const pair = (home: string, away: string) => `${home}|${away}`;

/** Every result of a season in a shared league, keyed "matchday|home|away": the one record all managers read. */
export async function sharedSeason(client: SupabaseClient, roomId: string, season: string) {
  const out = new Map<string, Score>();
  type Row = { matchday: number; home_club: string; away_club: string; home_score: number; away_score: number; events?: MatchEvent[] | null };
  const read = (cols: string) => client.from("room_results").select(cols).eq("room_id", roomId).eq("season", season).limit(5000);
  let res = await read("matchday, home_club, away_club, home_score, away_score, events");
  if (res.error) res = await read("matchday, home_club, away_club, home_score, away_score");
  for (const r of (res.data ?? []) as unknown as Row[]) {
    out.set(`${r.matchday}|${r.home_club}|${r.away_club}`, { home: r.home_score, away: r.away_score, ...(Array.isArray(r.events) && r.events.length ? { events: r.events } : {}) });
  }
  return out;
}

export async function sharedScores(client: SupabaseClient, roomId: string, season: string, matchday: number) {
  const out = new Map<string, Score>();
  type Row = { home_club: string; away_club: string; home_score: number; away_score: number; events?: MatchEvent[] | null; created_at?: string | null };
  const read = (cols: string) => client.from("room_results").select(cols).eq("room_id", roomId).eq("season", season).eq("matchday", matchday);
  // the events column comes with supabase/039_match_events.sql: without it the scores still load
  let res = await read("home_club, away_club, home_score, away_score, created_at, events");
  if (res.error) res = await read("home_club, away_club, home_score, away_score, created_at");
  for (const r of (res.data ?? []) as unknown as Row[]) {
    out.set(pair(r.home_club, r.away_club), { home: r.home_score, away: r.away_score, ...(r.created_at ? { at: r.created_at } : {}), ...(Array.isArray(r.events) && r.events.length ? { events: r.events } : {}) });
  }
  return out;
}

export async function shareScores(
  client: SupabaseClient,
  roomId: string,
  season: string,
  matchday: number,
  rows: { home: string; away: string; hs: number; as: number; events?: MatchEvent[] }[]
) {
  if (!rows.length) return;
  const write = (withEvents: boolean) =>
    client.from("room_results").upsert(
      rows.map((r) => ({ room_id: roomId, season, matchday, home_club: r.home, away_club: r.away, home_score: r.hs, away_score: r.as, ...(withEvents && r.events ? { events: r.events } : {}) })),
      { onConflict: "room_id,season,matchday,home_club,away_club", ignoreDuplicates: true }
    );
  const res = await write(true);
  if (res.error) await write(false);
}

export const scoreKey = pair;

/**
 * A competition played on its own is played with the clubs as they ship: each club's own squad
 * and its known rating, with no transfer, no training gain and no saved tactic. The standalone
 * screens show this same read, so what the manager sees is what the match plays.
 */
export function baseSim(rows: { home_club: string; away_club: string }[], myClub: string): SimContext {
  const squads: Squads = {};
  for (const r of rows) {
    for (const id of [r.home_club, r.away_club]) {
      if (id && !squads[id]) squads[id] = squadOf(id);
    }
  }
  const mine = squads[myClub] ?? squadOf(myClub);
  if (mine.length) squads[myClub] = mine;
  return {
    bonus: {},
    myClub,
    squads,
    xi: { formation: "4-3-3", ids: bestEleven(mine, "4-3-3").map((p) => p.id) },
  };
}

/**
 * Which competitions play the club as it ships. The split follows the entry point, not the trophy:
 * a CAF Champions League or Confederation Cup opened on its own is played by both sides at their
 * shipped squads and ratings. Everything else - the domestic cup, the European cups, the Super
 * Cups, and every competition played inside a room - keeps the career squad, the saved eleven
 * and the saved tactic.
 */
export function isStandaloneComp(kind: "cup" | "euro" | "cont", setupSource?: string | null, compId?: string | null): boolean {
  if (kind !== "cont" || setupSource !== "standalone") return false;
  return compId === "caf-champions-league" || compId === "caf-confederation-cup";
}
