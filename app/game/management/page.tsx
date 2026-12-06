
"use client";

import { leaveCurrentRoom, loadCareers, switchCareer } from "@/lib/football/careers";
import { resetCareerData } from "@/lib/football/careerReset";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { loadDeductions } from "@/lib/football/bank";
import { activeSeason } from "@/lib/football/season";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { calculateStandings, type Match } from "@/lib/football/table";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import Icon from "@/components/Icon";
import PresidentChat from "@/components/president/PresidentChat";
import type { ChatCtx, Form } from "@/lib/football/presidentChat";
import { presidentName } from "@/lib/football/president";
import "./management.css";


type ManagerData = {
  manager_name: string;
  selected_club: string;
  selected_league: string;
};

type LeagueMatch = Match & {
  user_id: string;
  league_id: string;
  season: string;
  matchday: number;
  played_at: string | null;
};

export default function ManagementPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [matches, setMatches] = useState<LeagueMatch[]>([]);
  const [cut, setCut] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [resignModal, setResignModal] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [resignError, setResignError] = useState("");
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadManagement() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/");
          return;
        }

        const { data: contract, error: contractError } = await supabase
          .from("manager_contracts")
          .select("manager_name, selected_club, selected_league")
          .eq("user_id", user.id)
          .maybeSingle();

        if (contractError) throw contractError;

        if (!contract?.selected_club || !contract?.selected_league) {
          router.replace("/game/leagues");
          return;
        }

        const season = await activeSeason(supabase, user.id, contract.selected_league);

        const { data: matchData, error: matchesError } = await supabase
          .from("league_matches")
          .select("*")
          .eq("user_id", user.id)
          .eq("league_id", contract.selected_league)
          .eq("season", season)
          .order("matchday", { ascending: true });

        if (matchesError) throw matchesError;

        const taken = await loadDeductions(supabase, user.id, contract.selected_league, season);

        if (!cancelled) {
          setCut(taken);
          setManager(contract as ManagerData);
          setMatches((matchData ?? []) as LeagueMatch[]);
        }
      } catch (err) {
        console.error("Management loading error:", err);

        if (!cancelled) {
          setError("تعذر تحميل بيانات الإدارة. حاول تحديث الصفحة.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadManagement();

    return () => {
      cancelled = true;
    };
  }, [router, tick]);

  // coming back to the office after a match: read the new results again
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") setTick((n) => n + 1); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("pageshow", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("pageshow", again);
    };
  }, []);

  const club = clubs.find(
    (item) => item.id === manager?.selected_club
  );

  const standings = useMemo(
    () => calculateStandings(matches, undefined, manager?.selected_club ? { [manager.selected_club]: cut } : undefined),
    [matches, cut, manager?.selected_club]
  );

  const managerStanding = standings.findIndex(
    (item) => item.clubId === manager?.selected_club
  );

  const position =
    managerStanding >= 0 ? managerStanding + 1 : null;

  const completedMatches = matches
    .filter(
      (match) =>
        match.status === "completed" &&
        match.home_score !== null &&
        match.away_score !== null &&
        (match.home_club === manager?.selected_club ||
          match.away_club === manager?.selected_club)
    )
    .sort((a, b) => b.matchday - a.matchday);

  const latestMatch = completedMatches[0];

  const matchResult = latestMatch
    ? (() => {
        const isHome =
          latestMatch.home_club === manager?.selected_club;

        const myGoals = isHome
          ? latestMatch.home_score!
          : latestMatch.away_score!;

        const opponentGoals = isHome
          ? latestMatch.away_score!
          : latestMatch.home_score!;

        return {
          myGoals,
          opponentGoals,
          result:
            myGoals > opponentGoals
              ? "win"
              : myGoals < opponentGoals
                ? "loss"
                : "draw",
          matchday: latestMatch.matchday,
        };
      })()
    : null;

  const totalMatchdays = Math.max(
    1,
    (standings.length - 1) * 2
  );

  // rounds already played (the schedule holds every round from the start)
  const currentMatchday = Math.max(
    0,
    ...completedMatches.map((match) => match.matchday)
  );

  const seasonProgress = currentMatchday / totalMatchdays;

  const seasonStage =
    seasonProgress >= 0.9
      ? "end"
      : seasonProgress >= 0.45
        ? "middle"
        : "start";

  const recentResults = completedMatches.slice(0, 5).map((match) => {
    const isHome = match.home_club === manager?.selected_club;

    const goalsFor = isHome
      ? match.home_score!
      : match.away_score!;

    const goalsAgainst = isHome
      ? match.away_score!
      : match.home_score!;

    return goalsFor > goalsAgainst
      ? "win"
      : goalsFor < goalsAgainst
        ? "loss"
        : "draw";
  });

  const losses = recentResults.filter((result) => result === "loss").length;

  const badForm = losses >= 3 || (position !== null && position > 10);

  // what the president knows, taken from the real season
  const chatCtx = useMemo<ChatCtx | null>(() => {
    if (!manager || !club) return null;
    const me = manager.selected_club;
    let wins = 0, draws = 0, losses = 0, gf = 0, ga = 0;
    const form: Form[] = [];
    for (const m of completedMatches) {
      const home = m.home_club === me;
      const f = home ? m.home_score! : m.away_score!;
      const a = home ? m.away_score! : m.home_score!;
      gf += f; ga += a;
      const r: Form = f > a ? "win" : f < a ? "loss" : "draw";
      if (r === "win") wins++; else if (r === "loss") losses++; else draws++;
      form.push(r);
    }
    const opp = latestMatch ? clubs.find((c) => c.id === (latestMatch.home_club === me ? latestMatch.away_club : latestMatch.home_club)) : null;
    return {
      president: presidentName(club.id),
      club: club.name,
      manager: manager.manager_name,
      position,
      teams: standings.length,
      played: completedMatches.length,
      points: wins * 3 + draws,
      wins, draws, losses, gf, ga,
      last: matchResult
        ? { my: matchResult.myGoals, opp: matchResult.opponentGoals, result: matchResult.result === "win" ? "win" : matchResult.result === "loss" ? "loss" : "draw", matchday: matchResult.matchday, opponent: opp?.name ?? "الخصم" }
        : null,
      form,
      stage: seasonStage,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manager, club, matches, position, standings.length, matchResult, seasonStage]);

  if (loading) {
    return (
      <main className="management-loading">
        <div className="management-loading-logo"><GsmMark size={64} /></div>
        <p dir="auto">بنجهّز مكتبك...</p>
      </main>
    );
  }

  if (error || !manager || !club) {
    return (
      <main className="management-loading">
        <p>{error || "تعذر تحميل المكتب."}</p>
        <button onClick={() => router.push("/game/dashboard")}>
          الرجوع للوحة الرئيسية
        </button>
      </main>
    );
  }

  async function resign() {
    setResigning(true);
    setResignError("");
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return router.replace("/");
      const uid = auth.user.id;
      // leaving this club frees the seat in this shared league only: the other teams he manages stay as they are
      await leaveCurrentRoom(supabase, uid);
      // this career ends here: nothing of it follows him to the next club
      if (manager?.selected_league) await resetCareerData(supabase, uid, manager.selected_league, club?.id);
      const others = (await loadCareers(supabase, uid)).filter((c) => c.league_id !== manager?.selected_league);
      if (others.length) {
        // he still manages another team: go back to it
        await switchCareer(supabase, uid, { selected_league: manager?.selected_league ?? null, selected_club: null }, others[0]);
        router.replace("/game/dashboard");
        return;
      }
      const { error: updateError } = await supabase
        .from("manager_contracts")
        .update({ selected_league: null, selected_club: null, club_appointed_at: null, room_id: null })
        .eq("user_id", uid);
      if (updateError) throw updateError;
      router.replace("/game/leagues");
    } catch {
      setResignError("تعذر تقديم الاستقالة. اتأكد من الاتصال وحاول تاني.");
      setResigning(false);
    }
  }

  return (
    <main className="mg gx-grain">
      <div className="gx-curtain" aria-hidden="true" />

      {/* the whole screen is the office: tap the manager to talk */}
      <button type="button" className="manager-character" onClick={() => setChatOpen(true)} aria-label="كلّم الرئيس">
        <span className="mg-box">
          <span className="mg-pic">
            <picture className="mg-picture">
              <source media="(orientation: landscape)" srcSet="/images/president-landscape.webp" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="mg-photo" src="/images/president-static.webp" alt="" draggable={false} />
            </picture>
            {/* the club crest sits in the lit circle on the wall */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {club.logo && <img className="mg-crest" src={club.logo} alt="" draggable={false} />}
          </span>
        </span>
      </button>
      <div className="mg-shade" aria-hidden="true" />

      <GameHud
        onBack={() => router.push("/game/dashboard")}
        showBrand={false}
        className="mg-hud"
        right={
          <Link href="/game/manager" className="mg-plus" aria-label="الملف الشخصي ومهام الإدارة" title="الملف الشخصي ومهام الإدارة">
            +
          </Link>
        }
      />

      <div className="mg-body">
        <aside className="mg-side mg-glass" aria-label="ملخص النادي">
          <div className="mg-side-head">
            <h1>مكتبك</h1>
            <p>{club.name}</p>
          </div>

          <dl className="mg-stats">
            <div>
              <dt>ترتيب الدوري</dt>
              <dd>{position ? `#${position}` : "—"}</dd>
            </div>
            <div>
              <dt>آخر مباراة</dt>
              <dd>{matchResult ? `${matchResult.myGoals} - ${matchResult.opponentGoals}` : "لسه ما لعبتش"}</dd>
            </div>
            <div>
              <dt>مرحلة الموسم</dt>
              <dd>{seasonStage === "start" ? "البداية" : seasonStage === "middle" ? "منتصف الموسم" : "المرحلة الأخيرة"}</dd>
            </div>
            <div>
              <dt>الجولة</dt>
              <dd>{latestMatch ? latestMatch.matchday : "—"}</dd>
            </div>
          </dl>
        </aside>

        <div className="mg-actions mg-glass">
          <button type="button" className="mg-resign" onClick={() => setResignModal(true)}>
            <Icon name="logout" size={14} />
            تقديم الاستقالة
          </button>
        </div>
      </div>

      {chatOpen && chatCtx ? (
        <div className="mg-chat-wrap">
          <PresidentChat ctx={chatCtx} onClose={() => setChatOpen(false)} />
        </div>
      ) : (
        <button type="button" className="mg-talk-btn" onClick={() => setChatOpen(true)}>كلّم الرئيس</button>
      )}

      {resignModal && (
        <div className="mg-overlay" role="dialog" aria-modal="true" aria-labelledby="resign-title" onClick={() => !resigning && setResignModal(false)}>
          <div className="mg-modal" onClick={(event) => event.stopPropagation()}>
            <div className="mg-modal-icon"><Icon name="warning" size={24} /></div>
            <h2 id="resign-title">تستقيل من {club.name}؟</h2>
            <p dir="auto">هل أنت متأكد إنك عايز تقدم استقالتك من تدريب {club.name}؟</p>
            <p className="mg-modal-warning" dir="auto">الاستقالة هتنهي الفريق ده بس (موسمه وصفقاته). باقي الفرق اللي بتدربها زي ما هي.</p>
            {resignError && <p className="mg-modal-error" role="alert">{resignError}</p>}

            <div className="mg-modal-buttons">
              <button type="button" className="gx-btn" onClick={() => setResignModal(false)} disabled={resigning}>
                هكمّل في شغلي
              </button>
              <button type="button" className="mg-confirm" onClick={resign} disabled={resigning}>
                {resigning ? "بنقدّم الاستقالة..." : "أكّد الاستقالة"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
