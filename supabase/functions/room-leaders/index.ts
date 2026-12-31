// @ts-nocheck  (runs on Supabase with Deno, not in the Next.js build)
// The eight league lists, worked out once for a whole room, so every manager renders the same answer.
// Before deploying run:  node scripts/build-edge.mjs
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { clubsOfLeague } from "../_shared/src/lib/football/leagueClubs.ts";
import { marketValue, squadOf } from "../_shared/src/lib/football/squads.ts";
import { positionsAndNames } from "../_shared/src/lib/football/stats.ts";
import { goalCredits, listedClub, sideClub } from "../_shared/src/lib/football/leaderCredit.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });

type Row = { id: string; name: string; club: string; position: string; value: number; extra: string };
type Team = { club: string; goals: number; played: number; per: number };
type Player = {
  id: string;
  name: string;
  club: string;
  position: string;
  goals: number;
  assists: number;
  apps: number;
  starts: number;
  yellow: number;
  red: number;
  cleanSheets: number;
  conceded: number;
};

/** a fixed order that does not depend on the device: then name by character code, then id */
const byName = (a: { name: string; id: string }, b: { name: string; id: string }) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: u } = await asUser.auth.getUser();
    const user = u?.user;
    if (!user) return reply(401, { error: "Sign in first." });

    const body = await req.json().catch(() => ({}));
    const { data: contract } = await asUser
      .from("manager_contracts")
      .select("selected_club, selected_league, room_id")
      .eq("user_id", user.id)
      .maybeSingle();
    const roomId0 = String(body.room_id ?? contract?.room_id ?? "");
    const leagueId = String(body.league_id ?? contract?.selected_league ?? "egyptian-premier-league");
    const season = String(body.season ?? "");
    if (!season) return reply(400, { error: "Bad request." });

    /* A room id travels in payloads and links, so naming one is not a right to read it: the
       caller has to be a member of the room he asks for. The room his own career is in is always
       his; any other room is checked against room_members as him (RLS decides what he can see). */
    let roomId = String(contract?.room_id ?? "");
    if (roomId0 && roomId0 !== roomId) {
      const { data: seat } = await asUser
        .from("room_members")
        .select("room_id")
        .eq("room_id", roomId0)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!seat) return reply(403, { error: "You are not in that league." });
      roomId = roomId0;
    }

    let results: { matchday: number; home_club: string; away_club: string; home_score: number; away_score: number; events: unknown }[] = [];
    if (roomId) {
      const { data } = await admin
        .from("room_results")
        .select("matchday, home_club, away_club, home_score, away_score, events")
        .eq("room_id", roomId)
        .eq("season", season)
        .order("matchday", { ascending: true });
      results = (data ?? []) as typeof results;
    }
    if (!results.length) {
      const { data } = await admin
        .from("league_matches")
        .select("matchday, home_club, away_club, home_score, away_score, events")
        .eq("user_id", user.id)
        .eq("league_id", leagueId)
        .eq("season", season)
        .eq("status", "completed")
        .order("matchday", { ascending: true });
      results = ((data ?? []) as typeof results).filter((m) => m.home_score !== null && m.away_score !== null);
    }

    const inLeague = new Set(clubsOfLeague(leagueId).map((c) => c.id));

    /* Who holds each player in this room today, for the club shown beside his name and nothing else.
       The goals and the appearances above are credited to the side that played the fixture; this
       map only decides which club a man is listed at, so a player who moved is not shown at the
       club he left (see listedClub in leaderCredit.ts). */
    const held = new Map<string, string>();
    if (roomId) {
      const { data: owners } = await admin.from("room_player_owner").select("player_id, club_id").eq("room_id", roomId);
      for (const o of (owners ?? []) as { player_id: string; club_id: string }[]) held.set(String(o.player_id), String(o.club_id));
    }
    /* The base squads give the position and the name, which is what tells a goalkeeper from an
       outfield player: the clean sheets and the appearances lists need both. A man's club on every
       list is the side that played the fixture, relabelled by the room's owner row where that names
       a club in this league (see listedClub in lib/football/leaderCredit.ts). */
    /* The position and the name of every man who can appear on a list, the market included: a man
       signed from the market is in no club's squad, and without a position a bought goalkeeper was
       never a goalkeeper on these lists. */
    const { position: basePosition, name: baseName } = positionsAndNames([...inLeague]);

    /* A match is counted from the events it saved, and a match that saved none contributes nothing:
       a rebuilt one would give a different set of scorers here than in the browser. */
    const eventsOf = (m: (typeof results)[number]) =>
      (Array.isArray(m.events) ? m.events : []) as { type?: string; team?: string; playerId?: string; player?: string; assistId?: string; assist?: string; card?: string; lineups?: { home?: { ids?: string[] }; away?: { ids?: string[] } } }[];

    const players = new Map<string, Player>();
    const teams = new Map<string, Team>();
    const player = (id: string, club: string): Player => {
      const had = players.get(id);
      if (had) return had;
      const fresh: Player = {
        id,
        name: baseName.get(id) ?? "",
        club,
        position: basePosition.get(id) ?? "",
        goals: 0,
        assists: 0,
        apps: 0,
        starts: 0,
        yellow: 0,
        red: 0,
        cleanSheets: 0,
        conceded: 0,
      };
      players.set(id, fresh);
      return fresh;
    };

    for (const m of results) {
      for (const [club, gf] of [[m.home_club, m.home_score], [m.away_club, m.away_score]] as const) {
        const t = teams.get(club) ?? { club, goals: 0, played: 0, per: 0 };
        t.goals += Number(gf ?? 0);
        t.played += 1;
        teams.set(club, t);
      }
      const events = eventsOf(m);
      for (const e of events) {
        for (const c of goalCredits(e, m.home_club, m.away_club)) {
          if (!inLeague.has(c.club)) continue;
          const p = player(c.id, c.club);
          p[c.key] += 1;
          p.club = c.club;
          if (c.name) p.name = c.name;
        }
      }

      /* who was on the pitch, from the elevens the match saved with its final whistle */
      const lineups = events.find((e) => e?.lineups)?.lineups;
      for (const side of ["home", "away"] as const) {
        const club = sideClub({ team: side }, m.home_club, m.away_club);
        const conceded = Number((side === "home" ? m.away_score : m.home_score) ?? 0);
        const onPitch = new Map<string, boolean>();
        for (const id of lineups?.[side]?.ids ?? []) onPitch.set(String(id), true);
        for (const e of events) {
          if (e?.type !== "sub" || e.team !== side || !e.playerId) continue;
          if (!onPitch.has(String(e.playerId))) onPitch.set(String(e.playerId), false);
        }
        for (const [id, started] of onPitch) {
          const where = club;
          if (!inLeague.has(where)) continue;
          const p = player(id, where);
          p.club = where;
          p.apps += 1;
          if (started) p.starts += 1;
          if (p.position === "GK" && started) {
            if (conceded === 0) p.cleanSheets += 1;
            p.conceded += conceded;
          }
        }
      }

      /* a foul event names the side that was fouled, so the booked man belongs to the other one */
      for (const e of events) {
        if (e?.type !== "foul" || !e.card || !e.playerId) continue;
        const club = sideClub({ team: e.team === "home" ? "away" : "home" }, m.home_club, m.away_club);
        const where = club;
        if (!inLeague.has(where)) continue;
        const p = player(String(e.playerId), where);
        if (e.card === "yellow") p.yellow += 1;
        else p.red += 1;
      }
    }

    const all = [...players.values()];
    for (const p of all) p.club = listedClub(p.club, p.id, held, inLeague);
    const scorers: Row[] = all.filter((p) => p.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.assists - a.assists || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.goals, extra: `${p.assists} assist${p.assists === 1 ? "" : "s"}` }));
    const assists: Row[] = all.filter((p) => p.assists > 0)
      .sort((a, b) => b.assists - a.assists || b.goals - a.goals || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.assists, extra: `${p.goals} goal${p.goals === 1 ? "" : "s"}` }));
    const best: Row[] = all.filter((p) => p.goals + p.assists > 0)
      .sort((a, b) => b.goals + b.assists - (a.goals + a.assists) || b.goals - a.goals || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.goals + p.assists, extra: `${p.goals}G · ${p.assists}A` }));
    const clean: Row[] = all.filter((p) => p.cleanSheets > 0)
      .sort((a, b) => b.cleanSheets - a.cleanSheets || a.conceded - b.conceded || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.cleanSheets, extra: `${p.conceded} conceded` }));
    const cards: Row[] = all.filter((p) => p.yellow + p.red > 0)
      .sort((a, b) => b.red - a.red || b.yellow - a.yellow || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.yellow + p.red, extra: `${p.yellow}Y · ${p.red}R` }));
    const apps: Row[] = all.filter((p) => p.apps > 0)
      .sort((a, b) => b.apps - a.apps || b.starts - a.starts || byName(a, b)).slice(0, 15)
      .map((p) => ({ id: p.id, name: p.name, club: p.club, position: p.position, value: p.apps, extra: `${p.starts} starts` }));

    const table: Team[] = [...teams.values()].map((t) => ({ ...t, per: t.played ? t.goals / t.played : 0 }));
    const attack: Row[] = table
      .sort((a, b) => b.goals - a.goals || (a.club < b.club ? -1 : a.club > b.club ? 1 : 0)).slice(0, 20)
      .map((t) => ({ id: t.club, name: t.club, club: t.club, position: "", value: t.goals, extra: `${t.per.toFixed(2)} per match` }));

    const published = new Map<string, { value: number; players: number }>();
    if (roomId) {
      const [{ data: values }, { data: members }] = await Promise.all([
        admin.from("room_squad_values").select("club_id, players, value").eq("room_id", roomId),
        admin.from("room_members").select("club_id").eq("room_id", roomId),
      ]);
      const seats = new Set(((members ?? []) as { club_id: string }[]).map((m) => m.club_id));
      for (const r of (values ?? []) as { club_id: string; players: number; value: number }[]) {
        if (seats.has(r.club_id)) published.set(String(r.club_id), { value: Number(r.value), players: Number(r.players) });
      }
    }
    const valueRows: Row[] = [...inLeague].map((club) => {
      const pub = published.get(club);
      if (pub) return { id: club, name: club, club, position: "", value: Math.round(pub.value), extra: `${pub.players} players` };
      const list = squadOf(club);
      return { id: club, name: club, club, position: "", value: Math.round(list.reduce((n, p) => n + marketValue(p), 0)), extra: `${list.length} players` };
    }).sort((a, b) => b.value - a.value || (a.club < b.club ? -1 : a.club > b.club ? 1 : 0));

    return reply(200, { room_id: roomId || null, league_id: leagueId, season, matches: results.length, lists: { scorers, assists, best, clean, cards, apps, teams: attack, value: valueRows } });
  } catch (e) {
    console.error("room-leaders failed:", e);
    return reply(500, { error: "The lists could not be built." });
  }
});
