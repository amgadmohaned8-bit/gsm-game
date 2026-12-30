"use client";

import { useEffect, useMemo, useState } from "react";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { computeStats, type PlayerStat, type StatMatch } from "@/lib/football/stats";
import type { Renewal } from "@/lib/football/contracts";
import type { TrainingRow } from "@/lib/football/development";
import { applyDeals, type Deal } from "@/lib/football/transfers";
import { marketValue } from "@/lib/football/squads";
import { listedClub } from "@/lib/football/leaderCredit";
import { supabase } from "@/lib/supabase";
import { publishSquadValue } from "@/lib/football/squadValues";
import { refreshRoomValues } from "@/lib/football/roomValuesClient";

export type LeaderTab = "scorers" | "assists" | "teams" | "best" | "value" | "clean" | "cards" | "apps";

const clubOf = (id: string) => clubs.find((c) => c.id === id);

function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function Num({ n }: { n: number }) {
  return <>{useCountUp(n)}</>;
}

const TITLES: Record<LeaderTab, { title: string; unit: string; sub: string }> = {
  scorers: { title: "Golden Boot", unit: "goals", sub: "Top scorers of the season" },
  assists: { title: "Playmakers", unit: "assists", sub: "Most assists of the season" },
  teams: { title: "Best attack", unit: "goals", sub: "Teams that scored the most" },
  best: { title: "Player of the season", unit: "G+A", sub: "Goals plus assists" },
  value: { title: "Market value", unit: "€M", sub: "Total value of every squad. Each manager publishes his real squad, so everyone sees the same number" },
  clean: { title: "Golden glove", unit: "clean sheets", sub: "Goalkeepers who kept the most shut-outs" },
  cards: { title: "Discipline", unit: "cards", sub: "Most bookings and sendings off" },
  apps: { title: "Ever-present", unit: "matches", sub: "Players who were on the pitch the most" },
};

type Row = { key: string; name: string; club: string; value: number; extra: string; position?: string };

export default function Leaders({
  tab,
  matches,
  deals,
  training,
  renewals,
  leagueKey,
  myClub,
  roomId,
  season,
}: {
  tab: LeaderTab;
  matches: StatMatch[];
  deals: Deal[];
  training: TrainingRow[];
  renewals: Renewal[];
  leagueKey: string;
  myClub: string;
  roomId?: string | null;
  season?: string;
}) {
  // what each manager of the room published about his real squad: club -> value and size
  const [published, setPublished] = useState<Record<string, { value: number; players: number }>>({});
  const mySquad = useMemo(() => applyDeals(deals, { season: season ?? matches[0]?.season, training, matchday: 999, own: { club: myClub, renewals } })[myClub] ?? [], [deals, training, renewals, myClub, season, matches]);
  const myValue = useMemo(() => Math.round(mySquad.reduce((n, p) => n + marketValue(p), 0) * 10) / 10, [mySquad]);
  useEffect(() => {
    if (!roomId) return;
    let off = false;
    (async () => {
      try {
        // the server republishes every club in the room, so a club whose manager has not opened
        // the table today is not shown at an old number; only his own club is published here if
        // that call cannot run
        const fresh = await refreshRoomValues(supabase);
        if (!fresh) await publishSquadValue(supabase, (await supabase.auth.getUser()).data.user?.id ?? "", myClub, mySquad);
        const [{ data }, { data: members }] = await Promise.all([
          supabase.from("room_squad_values").select("club_id, players, value").eq("room_id", roomId),
          supabase.from("room_members").select("club_id").eq("room_id", roomId),
        ]);
        // a club nobody in this room manages is worth its starting squad: its old row is a number
        // from a manager who has left, and it would be a different number for whoever read it
        const inRoom = new Set(((members ?? []) as { club_id: string }[]).map((m) => m.club_id));
        const rows = ((data ?? []) as { club_id: string; players: number; value: number }[]).filter((r) => inRoom.has(r.club_id));
        if (!off) setPublished(Object.fromEntries(rows.map((r) => [r.club_id, { value: Number(r.value), players: r.players }])));
      } catch { /* the base squads are the fallback */ }
    })();
    return () => { off = true; };
  }, [roomId, myClub, mySquad]);

  // a player I bought belongs to my club in my list, whatever club he scored for before
  const mine = useMemo(() => new Set(mySquad.map((p) => p.id)), [mySquad]);

  /* who holds each player in this room today: the club shown beside his name on every list, so a
     man who moved is listed where he plays now and not at the club he left. The goals themselves
     stay credited to the side that played the fixture (see lib/football/leaderCredit.ts). */
  const [held, setHeld] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!roomId) return;
    let off = false;
    (async () => {
      try {
        const { data } = await supabase.from("room_player_owner").select("player_id, club_id").eq("room_id", roomId);
        if (!off) setHeld(new Map(((data ?? []) as { player_id: string; club_id: string }[]).map((r) => [String(r.player_id), String(r.club_id)])));
      } catch { /* the club he played for stands in */ }
    })();
    return () => { off = true; };
  }, [roomId]);
  // the clubs of this league: an owner row naming any other club (a CAF side) is not a league club
  const inLeague = useMemo(() => new Set(matches.flatMap((m) => [m.home_club, m.away_club])), [matches]);

  /* The five lists are built on the server for the whole room and rendered as they arrive: one
     answer for every manager, with a fixed order and only players at the club that holds them.
     The computation below stays as the fallback for a page that cannot reach it. */
  const [remote, setRemote] = useState<Record<LeaderTab, { id: string; name: string; club: string; value: number; extra: string; position?: string }[]> | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("room-leaders", { body: { season: season ?? matches[0]?.season } });
        if (error || !data?.lists) return;
        if (!off) setRemote(data.lists as never);
      } catch { /* the browser's own computation stands in */ }
    })();
    return () => { off = true; };
  }, [season, matches, leagueKey, roomId]);
  /* one computation for every manager and every screen: the season's matches, their saved events,
     and a fixture-seeded replay for the matches played before events were saved */
  const stats = useMemo(() => computeStats({ matches }), [matches]);

  const rows: Row[] = useMemo(() => {
    // "1 assists" reads wrong, and the served list arrives worded; both go through the same counter
    const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const tidy = (text: string) => text.replace(/^1 (assists?|goals?|players?)$/, (_, w: string) => `1 ${w.replace(/s$/, "")}`);
    const served = remote?.[tab];
    if (served?.length) return served.map((r) => ({ key: r.id, name: r.name, club: r.club, value: r.value, extra: tidy(r.extra), position: r.position }));
    const fromPlayers = (list: PlayerStat[], value: (p: PlayerStat) => number, extra: (p: PlayerStat) => string): Row[] =>
      list.slice(0, 15).map((p) => ({ key: p.id, name: p.name, club: mine.has(p.id) ? myClub : listedClub(p.club, p.id, held, inLeague), value: value(p), extra: extra(p), position: p.position }));
    if (tab === "scorers") return fromPlayers(stats.scorers, (p) => p.goals, (p) => count(p.assists, "assist"));
    if (tab === "assists") return fromPlayers(stats.assisters, (p) => p.assists, (p) => count(p.goals, "goal"));
    if (tab === "best") return fromPlayers(stats.best.filter((p) => p.total > 0), (p) => p.total, (p) => `${p.goals}G · ${p.assists}A`);
    if (tab === "clean") return fromPlayers(stats.keepers, (p) => p.cleanSheets ?? 0, (p) => `${p.conceded ?? 0} conceded`);
    if (tab === "cards") return fromPlayers(stats.carded, (p) => p.yellow + p.red, (p) => `${p.yellow}Y · ${p.red}R`);
    if (tab === "apps") return fromPlayers(stats.appearances, (p) => p.apps, (p) => `${p.starts} starts`);
    if (tab === "value") {
      const season = matches[0]?.season;
      const ids = [...new Set(matches.flatMap((m) => [m.home_club, m.away_club]))];
      // one value for every manager: a club run by a manager shows the squad he published, any other club its base squad
      const squads = applyDeals([], { season, matchday: 999 });
      return ids
        .map((id) => {
          const pub = published[id] ?? (id === myClub ? { value: myValue, players: mySquad.length } : undefined);
          if (pub) return { key: id, name: clubOf(id)?.name ?? id, club: id, value: Math.round(pub.value), extra: `${pub.players} players` };
          const list = squads[id] ?? [];
          return { key: id, name: clubOf(id)?.name ?? id, club: id, value: Math.round(list.reduce((n, p) => n + marketValue(p), 0)), extra: `${list.length} players` };
        })
        .sort((a, b) => b.value - a.value);
    }
    return stats.teams.slice(0, 20).map((t) => ({ key: t.club, name: clubOf(t.club)?.name ?? t.club, club: t.club, value: t.goals, extra: `${t.per.toFixed(2)} per match` }));
  }, [stats, tab, matches, myClub, published, myValue, mySquad, mine, remote, held, inLeague]);

  const meta = TITLES[tab];
  const max = Math.max(1, ...rows.map((r) => r.value));
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  if (!rows.length) {
    return (
      <div className="ld-empty gx-cut">
        <span aria-hidden="true">⚽</span>
        <h3>{tab === "cards" ? "No cards yet" : tab === "clean" ? "No clean sheets yet" : tab === "apps" ? "Nobody has played yet" : "No goals yet"}</h3>
        <p>Play a matchday and the leaderboards light up.</p>
      </div>
    );
  }

  const order = [1, 0, 2].filter((i) => podium[i]);

  return (
    <section className="ld" key={tab} aria-label={meta.title}>
      <header className="ld-head">
        <h2>{meta.title}</h2>
        <p>{meta.sub}</p>
      </header>

      <div className="ld-podium">
        {order.map((i) => {
          const r = podium[i];
          const c = clubOf(r.club);
          return (
            <article key={r.key} className={`ld-pod is-${i + 1} ${r.club === myClub ? "is-mine" : ""}`} style={{ animationDelay: `${i === 0 ? 0.35 : i === 1 ? 0.15 : 0.5}s` }}>
              <span className="ld-medal" aria-hidden="true">{i + 1}</span>
              {c && <img src={c.logo} alt="" />}
              <strong>{r.name}</strong>
              {tab === "value" ? <small>{r.extra}</small> : tab !== "teams" && <small>{c?.name}</small>}
              <b className="ld-big"><Num n={r.value} /></b>
              <em>{meta.unit}</em>
              <div className="ld-step" aria-hidden="true" />
            </article>
          );
        })}
      </div>

      {rest.length > 0 && (
        <ol className="ld-list" start={4}>
          {rest.map((r, i) => {
            const c = clubOf(r.club);
            return (
              <li key={r.key} className={r.club === myClub ? "is-mine" : ""} style={{ animationDelay: `${0.5 + i * 0.05}s` }}>
                <span className="ld-rank">{i + 4}</span>
                {c && <img src={c.logo} alt="" />}
                <div className="ld-who">
                  <strong>{r.name}</strong>
                  <small>{tab === "teams" || tab === "value" ? r.extra : `${c?.name ?? ""} · ${r.extra}`}</small>
                  <i aria-hidden="true"><b style={{ width: `${(r.value / max) * 100}%`, animationDelay: `${0.6 + i * 0.05}s` }} /></i>
                </div>
                <span className="ld-val"><Num n={r.value} /></span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
