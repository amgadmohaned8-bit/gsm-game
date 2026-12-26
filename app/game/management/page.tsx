"use client";

import { leaveCurrentRoom, loadCareers, switchCareer } from "@/lib/football/careers";
import { resetCareerData } from "@/lib/football/careerReset";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { loadDeductions } from "@/lib/football/bank";
import { loadRoomPoints } from "@/lib/football/fifa";
import { activeSeason } from "@/lib/football/season";
import { readResults } from "@/lib/football/results";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { calculateStandings, deductionsFor, type Match } from "@/lib/football/table";
import GsmMark from "@/components/GsmMark";
import Icon from "@/components/Icon";
import PresidentOfficeView from "@/components/PresidentOfficeView";
import "./management.css";
import "@/app/game/scale.css";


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
  const [season, setSeason] = useState("");
  const [cut, setCut] = useState(0);
  const [roomPts, setRoomPts] = useState<Record<string, number>>({});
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
          .select("manager_name, selected_club, selected_league, room_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (contractError) throw contractError;

        if (!contract?.selected_club || !contract?.selected_league) {
          router.replace("/game/leagues");
          return;
        }

        const season = await activeSeason(supabase, user.id, contract.selected_league);

        // the room's shared score laid over his own rows: the same read the league table uses, so the
        // position shown here and the table there can no longer disagree
        const { data: matchData, error: matchesError } = await readResults(supabase, {
          userId: user.id,
          leagueId: contract.selected_league,
          season,
        });

        if (matchesError) throw matchesError;

        /* the bank's deduction for this club only: the president's, for every club, comes with the
           room below, and asking loadDeductions for both would count the president's twice */
        const [taken, roomPoints] = await Promise.all([
          loadDeductions(supabase, user.id, contract.selected_league, season, false),
          contract.room_id ? loadRoomPoints(supabase, contract.room_id, season) : Promise.resolve({}),
        ]);

        if (!cancelled) {
          setRoomPts(roomPoints);
          setCut(taken);
          setSeason(season);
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
    () => calculateStandings(matches, undefined, deductionsFor(roomPts, manager?.selected_club, cut)),
    [matches, cut, roomPts, manager?.selected_club]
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

  /* The run-in starts at 30 rounds left, not at the last tenth: a manager on matchday 27 of 38
     is in the final stretch, and calling that "mid-season" reads as if nobody looked. */
  const seasonStage =
    seasonProgress >= 0.7
      ? "end"
      : seasonProgress >= 0.35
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
    <>
      <PresidentOfficeView
        clubName={club.name}
        crest={club.logo}
        position={position}
        matchday={latestMatch ? latestMatch.matchday : null}
        lastScore={matchResult ? `${matchResult.myGoals} - ${matchResult.opponentGoals}` : null}
        stage={seasonStage}
        seasonText={season || undefined}
        onBack={() => router.push("/game/dashboard")}
        onTalk={() => router.push("/game/dashboard?open=president")}
        onResign={() => setResignModal(true)}
      />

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
    </>
  );
}
