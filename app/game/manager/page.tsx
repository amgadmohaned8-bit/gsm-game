"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { type Win } from "@/lib/football/trophyCatalog";
import { careerStats, syncCareers, type Career } from "@/lib/football/careers";
import { MAX_LEVEL, levelOf, loadBadgeData, loadUnlocked, measure, progressOf, trainingBoost, xpForLevel, xpOf, type Progress } from "@/lib/football/badges";
import FriendsPanel from "@/components/FriendsPanel";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import Icon from "@/components/Icon";
import { activeSeason } from "@/lib/football/season";
import { evaluateBoard, type BoardMatch, type BoardReport } from "@/lib/football/board";
import "./manager.css";

const PresidentOffice = dynamic(() => import("@/components/president/PresidentOffice"), { ssr: false, loading: () => <p className="mgr-note">Opening the president's office...</p> });

type Manager = { manager_name: string; avatar: string | null; selected_league: string | null; selected_club: string | null; room_id: string | null; club_appointed_at: string | null };

const clubOf = (id: string) => clubs.find((c) => c.id === id);
const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]);

export default function ManagerPage() {
  const router = useRouter();
  const [uid, setUid] = useState("");
  const [manager, setManager] = useState<Manager | null>(null);
  const [careers, setCareers] = useState<Career[]>([]);
  const [wins, setWins] = useState<Win[]>([]);
  const [board, setBoard] = useState<BoardReport | null>(null);
  const [rows, setRows] = useState<Progress[]>([]);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadBadgeData>> | null>(null);
  const [xp, setXp] = useState(0);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");

  const load = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return router.replace("/");
      const { data: m } = await supabase
        .from("manager_contracts")
        .select("manager_name, avatar, selected_league, selected_club, room_id, club_appointed_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!m?.selected_club) return router.replace("/game/leagues");
      const careerRows = await syncCareers(supabase, user.id, m as Manager);
      const [badgeData, unlocked, won] = await Promise.all([
        loadBadgeData(supabase, user.id, m.selected_club),
        loadUnlocked(supabase, user.id),
        supabase.from("trophies").select("kind, season, club_id, league_id").eq("user_id", user.id),
      ]);
      const list = (won.data ?? []) as { kind: string; season: string; club_id: string | null; league_id?: string | null }[];
      setUid(user.id);
      setManager(m as Manager);
      setDraft((m as Manager).manager_name);
      setCareers(careerRows.length ? careerRows : [{ league_id: m.selected_league || "premier-league", club_id: m.selected_club, room_id: m.room_id ?? null, appointed_at: m.club_appointed_at ?? null }]);
      setWins(list.map((t) => ({ kind: t.kind, season: t.season, club_id: t.club_id, league_id: t.league_id || "premier-league" })));
      setData(badgeData);
      try {
        const lg = m.selected_league || "premier-league";
        const season = await activeSeason(supabase, user.id, lg);
        const { data: ms } = await supabase
          .from("league_matches")
          .select("home_club, away_club, home_score, away_score, status, matchday, played_at")
          .eq("user_id", user.id).eq("league_id", lg).eq("season", season);
        setBoard(evaluateBoard((ms ?? []) as BoardMatch[], m.selected_club, m.club_appointed_at));
      } catch {
        /* the office simply does not show */
      }
      const progress = progressOf(measure(badgeData), unlocked);
      setRows(progress);
      setXp(xpOf(progress.filter((p) => p.done).map((p) => p.id)));
    } catch (err) {
      console.error("Manager page error:", err);
      setFailed("The manager page could not load. Please try again.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const activeLeague = manager?.selected_league || "premier-league";
  const stats = useMemo(() => (data ? careerStats(data.matches, careers) : null), [data, careers]);
  const next = useMemo(() => rows.filter((r) => !r.done).sort((a, b) => b.ratio - a.ratio).slice(0, 3), [rows]);
  const recent = useMemo(() => rows.filter((r) => r.done).sort((a, b) => b.xp - a.xp).slice(0, 8), [rows]);

  if (!manager || !stats) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>{failed || "Loading your manager page..."}</p>
      </main>
    );
  }

  const club = clubOf(manager.selected_club!);
  const league = leagueOf(activeLeague);
  const level = levelOf(xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const pct = level >= MAX_LEVEL ? 100 : Math.round(((xp - from) / (to - from)) * 100);
  const doneCount = rows.filter((r) => r.done).length;
  const titles = wins.filter((w) => w.kind === "league").length;
  const winRate = stats.totals.played ? Math.round((stats.totals.w / stats.totals.played) * 100) : 0;
  const bestFinish = stats.seasons.filter((s) => s.done).reduce((b, s) => Math.min(b, s.pos), 99);
  async function saveProfile() {
    const clean = draft.trim();
    if (clean.length < 2) return setNote("The name needs at least 2 letters.");
    setBusy("save");
    try {
      let avatar = manager!.avatar;
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${uid}/${Date.now()}.${ext}`;
        const { error: up } = await supabase.storage.from("manager-avatars").upload(path, file, { contentType: file.type, upsert: false });
        if (up) throw up;
        avatar = supabase.storage.from("manager-avatars").getPublicUrl(path).data.publicUrl;
      }
      const { error } = await supabase.from("manager_contracts").update({ manager_name: clean, avatar, updated_at: new Date().toISOString() }).eq("user_id", uid);
      if (error) throw error;
      setManager({ ...manager!, manager_name: clean, avatar });
      setFile(null);
      setPreview("");
      setEditing(false);
      setNote("Profile saved.");
    } catch {
      setNote("Could not save. Please try again.");
    } finally {
      setBusy("");
    }
  }

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/") || f.size > 5 * 1024 * 1024) return setNote("Choose an image under 5 MB.");
    setFile(f);
  }

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const face = preview || manager.avatar;

  return (
    <main className="mgr" style={{ "--lc": league.color, "--lc2": league.color2 } as CSSProperties}>
      <div className="gx-curtain" aria-hidden="true" />
      <div className="mgr-bg gx-kb" aria-hidden="true" />
      <div className="mgr-shade" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/dashboard")} />

      <div className="mgr-wrap">
        {/* hero */}
        <section className="mgr-hero">
          <div className="mgr-face">
            {face ? <img src={face} alt="" /> : <span>{manager.manager_name.slice(0, 1).toUpperCase()}</span>}
            <button type="button" onClick={() => { setEditing(true); go("mgr-edit"); }} aria-label="Edit your photo and name"><Icon name="pen" size={16} /></button>
          </div>
          <div className="mgr-who">
            <p>Manager profile</p>
            <h1><span className="gx-slant">{manager.manager_name}</span></h1>
            <div className="mgr-at">
              {club && <img src={club.logo} alt="" />}
              <span>
                <b>{club?.name ?? manager.selected_club}</b>
                <small>{league.name}{league.country ? ` · ${league.country}` : ""}</small>
              </span>
            </div>
          </div>
          <Link href="/game/achievements" className="mgr-level" aria-label={`Coach level ${level}. Open achievements`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="52" className="bg" />
              <circle cx="60" cy="60" r="52" className="fg" strokeDasharray={`${(pct / 100) * 326.7} 326.7`} />
            </svg>
            <b>{level}</b>
            <small>Coach level</small>
            <em>{doneCount} of {rows.length} achievements · training +{Math.round((trainingBoost(level) - 1) * 100)}%</em>
          </Link>
        </section>

        {board && manager.selected_club && (
          <section className="mgr-sec" aria-label="Club president">
            <header className="mgr-sh"><div><p>{club?.name ?? manager.selected_club}</p><h2>President&apos;s office</h2></div></header>
            <PresidentOffice
              clubId={manager.selected_club}
              clubColor={league.color}
              ctx={{ report: board, clubName: club?.name ?? manager.selected_club, managerName: manager.manager_name, trophies: wins.length }}
            />
          </section>
        )}

        <nav className="mgr-nav" aria-label="Sections">
          {[["mgr-ach", "Achievements"], ["mgr-friends", "Friends"], ["mgr-edit", "Edit profile"]].map(([id, label]) => (
            <button key={id} type="button" onClick={() => go(id)}>{label}</button>
          ))}
        </nav>

        {note && <p className="mgr-note" role="status">{note}</p>}

        <ul className="mgr-stats">
          {[
            [stats.seasons.filter((s) => s.done).length, "Seasons"],
            [stats.totals.played, "Matches"],
            [`${winRate}%`, "Win rate"],
            [stats.totals.gf, "Goals"],
            [titles, "Titles"],
            [bestFinish === 99 ? "-" : `${bestFinish}${ord(bestFinish)}`, "Best finish"],
          ].map(([v, l], i) => (
            <li key={l as string} style={{ animationDelay: `${i * 60}ms` }}><b>{v}</b><span>{l}</span></li>
          ))}
        </ul>

        {/* achievements */}
        <section id="mgr-ach" className="mgr-sec">
          <header className="mgr-sh">
            <div><p>Earn coach levels</p><h2>Achievements</h2></div>
            <Link href="/game/achievements" className="mgr-more">See all {rows.length} <Icon name="arrow-right" size={16} /></Link>
          </header>
          <div className="mgr-ach">
            <div>
              <h3>Next up</h3>
              <ul className="mgr-next">
                {next.map((r) => (
                  <li key={r.id} className={`t-${r.tier}`}>
                    <span aria-hidden="true">{r.icon}</span>
                    <div><strong>{r.name}</strong><small>{r.desc}</small><i><em style={{ width: `${Math.round(r.ratio * 100)}%` }} /></i></div>
                    <b>{r.value}/{r.target}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Your best</h3>
              <ul className="mgr-medals">
                {recent.length ? recent.map((r) => <li key={r.id} className={`t-${r.tier}`} title={`${r.name}: ${r.desc}`}><span>{r.icon}</span></li>) : <li className="mgr-empty">Nothing unlocked yet.</li>}
              </ul>
            </div>
          </div>
        </section>

        <section id="mgr-friends" className="mgr-sec">
          <header className="mgr-sh"><div><p>Play together</p><h2>Friends</h2></div></header>
          <FriendsPanel userId={uid} />
        </section>

        <section id="mgr-edit" className="mgr-sec">
          <header className="mgr-sh"><div><p>Your details</p><h2>Edit profile</h2></div></header>
          <div className="mgr-edit">
            <label className="mgr-photo">
              {face ? <img src={face} alt="Your photo" /> : <span>GSM</span>}
              <i><Icon name="upload" size={16} /> Change</i>
              <input type="file" accept="image/*" onChange={(e) => pickFile(e.target.files?.[0])} />
            </label>
            <div className="mgr-field">
              <label htmlFor="mgr-name">Manager name</label>
              <input id="mgr-name" value={draft} maxLength={40} onChange={(e) => { setDraft(e.target.value); setEditing(true); }} />
              <button type="button" className="gx-btn" onClick={saveProfile} disabled={busy === "save" || (!file && draft.trim() === manager.manager_name)}>{busy === "save" ? "Saving..." : "Save changes"}</button>
              {editing && <small>Your name and photo show to your friends and in rooms.</small>}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
