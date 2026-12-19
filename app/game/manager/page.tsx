"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { type Win } from "@/lib/football/trophyCatalog";
import { careerStats, syncCareers, type Career } from "@/lib/football/careers";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { MAX_LEVEL, coachLevelFromXp, loadBadgeData, loadUnlocked, measure, progressOf, trainingBoost, xpForLevel, xpOf, type Progress } from "@/lib/football/badges";
import FriendsPanel from "@/components/FriendsPanel";
import GsmMark from "@/components/GsmMark";
import ManagerView from "@/components/ManagerView";
import "@/app/game/scale.css";

type Manager = { manager_name: string; avatar: string | null; selected_league: string | null; selected_club: string | null; room_id: string | null; club_appointed_at: string | null };

const clubOf = (id: string) => clubs.find((c) => c.id === id);
const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]);

export default function ManagerPage() {
  const router = useRouter();
  const [uid, setUid] = useState("");
  const [manager, setManager] = useState<Manager | null>(null);
  const [careers, setCareers] = useState<Career[]>([]);
  const [wins, setWins] = useState<Win[]>([]);
  const [rows, setRows] = useState<Progress[]>([]);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadBadgeData>> | null>(null);
  const [xp, setXp] = useState(0);
  /** the season he is playing: the header printed "Pre-season" all year without it */
  const [season, setSeason] = useState("");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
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
      setSeason(await activeSeason(supabase, user.id, m.selected_league || "premier-league").catch(() => ""));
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
  // never lower than the last level this device saw: a read that comes back empty must not demote him
  const level = coachLevelFromXp(uid ?? "", xp);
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

  return (
    <ManagerView
      name={manager.manager_name}
      face={preview || manager.avatar}
      clubName={club?.name ?? manager.selected_club ?? undefined}
      clubLogo={club?.logo}
      leagueName={league.name}
      leagueCountry={league.country}
      seasonText={season ? seasonLabel(season) : undefined}
      level={level}
      levelPct={pct}
      doneCount={doneCount}
      totalCount={rows.length}
      boostPct={Math.round((trainingBoost(level) - 1) * 100)}
      stats={[
        { value: stats.seasons.filter((s) => s.done).length, label: "Seasons" },
        { value: stats.totals.played, label: "Matches" },
        { value: `${winRate}%`, label: "Win rate" },
        { value: stats.totals.gf, label: "Goals" },
        { value: titles, label: "Titles" },
        { value: bestFinish === 99 ? "-" : `${bestFinish}${ord(bestFinish)}`, label: "Best finish" },
      ]}
      next={next}
      recent={recent}
      note={note}
      friends={<FriendsPanel userId={uid} />}
      draft={draft}
      busy={busy === "save"}
      dirty={!!file || draft.trim() !== manager.manager_name}
      onDraft={setDraft}
      onSave={saveProfile}
      onPickFile={pickFile}
      onBack={() => router.push("/game/dashboard")}
    />
  );
}
