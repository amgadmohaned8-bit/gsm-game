"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { playRoundOnServer, ownPrefs } from "@/lib/football/serverPlay";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import {
  cupKickoff,
  firstKickoff,
  formatKickoff,
  formatKickoffDay,
  splitDuration,
  CUP_AFTER_MATCHDAYS,
} from "@/lib/football/schedule";
import { squadOf } from "@/lib/football/squads";
import {
  CUP_ROUNDS,
  cupStatus,
  fetchTieDetails,
  playCupRound,
  recordCupWin,
  settleCup,
  tieKey,
  type CupMatch,
  type CupTieDetail,
  type PlayedCupRound,
} from "@/lib/football/cup";
import { baseLeague } from "@/lib/football/leagueIds";
import { cupTitle } from "@/lib/football/competitionNames";
import { LEAGUE_OVERRIDES } from "@/lib/football/trophyCatalog";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import Icon from "@/components/Icon";
import MatchOverlay from "@/components/MatchOverlay";
import type { MatchEvent } from "@/lib/football/matchSim";
import TeamSheet from "@/components/TeamSheet";
import "../fixtures/fixtures.css";
import "./cup.css";

import { nowMs } from "@/lib/serverTime";
import "@/app/game/scale.css";
type ManagerData = { manager_name?: string | null; selected_club: string; selected_league: string; room_id?: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
const clubOf = (id: string) => clubs.find((c) => c.id === id);
const roundLabel = (no: number) => CUP_ROUNDS[no]?.label ?? "Cup";

export default function CupPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsSeason, setNeedsSeason] = useState(false);
  const [userId, setUserId] = useState("");
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [season, setSeason] = useState("");
  const [first, setFirst] = useState<Date>(() => firstKickoff());
  const [rows, setRows] = useState<CupMatch[]>([]);
  const [now, setNow] = useState(0); // set after mount: nowMs() during the first render breaks static prerendering
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState<PlayedCupRound | null>(null);
  /** what happened in every tie already played in this competition, for the watch button */
  const [details, setDetails] = useState<Map<string, CupTieDetail>>(() => new Map());
  /** the tie being watched back, never played again */
  const [watching, setWatching] = useState<CupTieDetail | null>(null);
  const [sheet, setSheet] = useState<{ squad: import("@/lib/football/squads").Player[]; fitness: Record<string, number> } | null>(null);

  const refresh = useCallback(
    async (uid: string, seasonName: string, club: string, start: Date, seed?: string | null, leagueId = "premier-league") => {
      const sim = await loadSim(supabase, { userId: uid, clubId: club, roomId: seed, season: seasonName, matchday: null, leagueId });
      const next = await settleCup(supabase, uid, seasonName, club, start, nowMs(), seed ?? uid, sim, leagueId);
      await recordCupWin(supabase, uid, seasonName, club, next, leagueId);
      setRows(next);
      setDetails(await fetchTieDetails(supabase, seed ?? uid, seasonName, leagueId));
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/");
          return;
        }

        const { data: contract } = await supabase
          .from("manager_contracts")
          .select("manager_name, selected_club, selected_league, room_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (!contract?.selected_club) {
          router.replace("/game/leagues");
          return;
        }

        const seasonName = await activeSeason(supabase, user.id, contract.selected_league);

        // the cup calendar hangs off matchday 1 of the league season
        const { data: opener } = await supabase
          .from("league_matches")
          .select("kickoff_at")
          .eq("user_id", user.id)
          .eq("league_id", contract.selected_league)
          .eq("season", seasonName)
          .eq("matchday", 1)
          .limit(1);

        const start = opener?.[0]?.kickoff_at ? new Date(opener[0].kickoff_at) : null;

        if (!start) {
          if (!cancelled) {
            setNeedsSeason(true);
            setManager(contract as ManagerData);
            setLoading(false);
          }
          return;
        }

        if (cancelled) return;
        setUserId(user.id);
        setManager(contract as ManagerData);
        setSeason(seasonName);
        setFirst(start);
        await refresh(user.id, seasonName, contract.selected_club, start, contract.room_id, contract.selected_league || "premier-league");
      } catch (err) {
        console.error("Cup load error:", err);
        if (!cancelled) setError("Could not load the cup. Run supabase/003_cup.sql first, then try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [router, refresh]);

  useEffect(() => {
    setNow(nowMs());
    const timer = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(timer);
  }, []);

  const myClub = manager?.selected_club ?? "";
  const status = useMemo(() => cupStatus(rows, myClub), [rows, myClub]);
  const next = status.next;
  const ready = !!next && new Date(next.kickoff_at).getTime() <= now;
  const t = next ? splitDuration(new Date(next.kickoff_at).getTime() - now) : null;
  /** the last tie this club played, when its detail is on file: the card offers it back */
  const lastDetail = useMemo(() => {
    const last = status.last;
    return last ? details.get(tieKey(last.round_no, last.home_club, last.away_club)) ?? null : null;
  }, [status.last, details]);

  const rounds = useMemo(
    () =>
      CUP_ROUNDS.map((round) => ({
        ...round,
        date: formatKickoffDay(cupKickoff(first, round.no).toISOString()),
        matches: rows.filter((m) => m.round_no === round.no),
      })),
    [rows, first]
  );

  const entryRound = useMemo(() => {
    if (!rows.length || status.next || status.last || status.champion) return null;
    return rounds.find((r) => r.no === 1) ?? null;
  }, [rows, status, rounds]);

  /** the team sheet comes first, like a league match */
  const openSheet = useCallback(async () => {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      let squad = squadOf(myClub);
      let fitness: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id, season, matchday: null, leagueId: manager?.selected_league, readOnly: true }), 8000);
        squad = sim.squads?.[myClub] ?? squad;
        fitness = sim.fitness ?? {};
      } catch {
        /* the saved lineup is used */
      }
      setSheet({ squad, fitness });
    } finally {
      setSaving(false);
    }
  }, [next, ready, saving, manager, userId, myClub, season]);

  async function startMatch() {
    if (!next || !ready || saving) return;
    setSaving(true);
    setError("");
    try {
      const sim = await loadSim(supabase, { userId, clubId: myClub, roomId: manager?.room_id, season, matchday: null, leagueId: manager?.selected_league });
      const served = await withTimeout(playRoundOnServer(supabase, "cup", season, next.round_no, null, ownPrefs(userId)), 25000);
      const result = await playCupRound(supabase, rows, next.round_no, myClub, manager?.room_id ?? userId, sim, served ?? undefined);
      // The phone does not know the pins a tie may be played to, so a shoot-out it rolls itself
      // is not the stored one. Read the round back and show what the server saved, never the
      // device's own version: the screen and the row have to agree.
      try {
        const fresh = await settleCup(supabase, userId, season, myClub, first, nowMs(), manager?.room_id ?? userId, sim, manager?.selected_league || "premier-league");
        setRows(fresh);
        if (result.mine) {
          const stored = fresh.find((m) => m.id === result.mine!.match.id);
          if (stored && stored.status === "completed") {
            result.mine = {
              match: stored,
              result: {
                ...result.mine.result,
                home_score: stored.home_score ?? result.mine.result.home_score,
                away_score: stored.away_score ?? result.mine.result.away_score,
                pens_home: stored.pens_home,
                pens_away: stored.pens_away,
                winner: stored.winner ?? result.mine.result.winner,
              },
            };
          }
        }
      } catch {
        /* the bracket refreshes when the match closes */
      }
      setPlaying(result);
    } catch (err) {
      console.error("Cup match error:", err);
      // a refusal from the server says why (too early, earlier round first); only a real
      // network failure is a connection problem, so never blame the connection for both
      const refusal = err instanceof Error && !(err instanceof TypeError) && err.message;
      setError(refusal ? `The match could not start. ${refusal}` : "The match could not start. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  // The dashboard can open the sheet, but only its explicit Kick off button plays the round.
  const openedFromHub = useRef(false);
  useEffect(() => {
    if (loading || !now || openedFromHub.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("play") !== "1") return;
    openedFromHub.current = true;
    url.searchParams.delete("play");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (ready) void openSheet();
  }, [loading, now, ready, openSheet]);

  async function closeMatch() {
    setPlaying(null);
    try {
      await refresh(userId, season, myClub, first, manager?.room_id, manager?.selected_league || "premier-league");
    } catch {
      /* the bracket refreshes on the next visit */
    }
  }

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Drawing the cup...</p>
      </main>
    );
  }

  if (needsSeason || !manager) {
    return (
      <main className="fx-loading">
        <p>{needsSeason ? "Open the match centre once so the season calendar is built, then come back." : error}</p>
        <button type="button" onClick={() => router.push(needsSeason ? "/game/fixtures" : "/game/dashboard")}>
          {needsSeason ? "Open match centre" : "Back to dashboard"}
        </button>
      </main>
    );
  }

  const nextHome = next ? clubOf(next.home_club) : null;
  const nextAway = next ? clubOf(next.away_club) : null;

  return (
    <main className="fx cp gx-grain">
      <div className="gx-curtain" aria-hidden="true" />
      <div className="fx-bg gx-kb" aria-hidden="true" />
      <div className="fx-shade" aria-hidden="true" />

      <GameHud
        season={season ? seasonLabel(season) : undefined}
        onBack={() => router.push("/game/dashboard")}
      />

      <div className="fx-body">
        <section className="fx-hero">
          <div className="fx-title">
            <h1>
              <span className="gx-slant">League</span>
              <span className="gx-slant">cup</span>
            </h1>
            <p>
              Eight clubs fight through a qualifying round, then 16 clubs play knockout football.
              One match a round, penalties if it is level, and a cup day between league weeks.
            </p>
          </div>

          {next ? (
            <article className="fx-next gx-cut" aria-label="Your next cup match">
              <header>
                <span>{roundLabel(next.round_no)}</span>
                <time>{formatKickoff(next.kickoff_at)}</time>
              </header>

              <div className="fx-versus">
                <div className="fx-team">
                  {nextHome && <img src={nextHome.logo} alt="" />}
                  <strong>{nextHome?.name}</strong>
                  <small>Home</small>
                </div>
                <i>V</i>
                <div className="fx-team">
                  {nextAway && <img src={nextAway.logo} alt="" />}
                  <strong>{nextAway?.name}</strong>
                  <small>Away</small>
                </div>
              </div>

              {!ready && t && (
                <div className="fx-count" role="timer" aria-label="Time to kickoff">
                  {[
                    ["Days", t.days],
                    ["Hours", t.hours],
                    ["Min", t.minutes],
                    ["Sec", t.seconds],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <b key={`${label}-${value}`}>{pad(value as number)}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className={`gx-btn fx-start ${ready ? "is-ready" : ""}`}
                disabled={!ready || saving}
                onClick={openSheet}
              >
                {saving ? "Starting..." : ready ? "Start match" : "Locked until kickoff"}
              </button>
              {error && <p className="fx-error" role="alert">{error}</p>}
            </article>
          ) : (
            <article className="fx-next fx-done gx-cut" aria-label="Your cup run">
              {status.champion ? (
                <>
                  <img
                    className="cp-win"
                    src={
                      LEAGUE_OVERRIDES[baseLeague(manager?.selected_league ?? "premier-league")]?.league_cup?.image ??
                      "/trophies/fallback.png"
                    }
                    alt=""
                  />
                  <h2>Cup winners</h2>
                  <p>The trophy is in your cabinet.</p>
                </>
              ) : status.eliminated && status.last ? (
                <>
                  <Icon name="close" size={30} />
                  <h2>Knocked out</h2>
                  <p>Your cup run ended in the {roundLabel(status.last.round_no)}.</p>
                </>
              ) : entryRound ? (
                <>
                  <Icon name="calendar" size={30} />
                  <h2>Waiting for the 16</h2>
                  <p>
                    Your club goes straight into the {entryRound.label} on {entryRound.date}.
                  </p>
                </>
              ) : (
                <>
                  <Icon name="calendar" size={30} />
                  <h2>Nothing to play</h2>
                  <p>Your next cup tie will appear here.</p>
                </>
              )}
              {lastDetail && (
                <button type="button" className="gx-btn cp-watch-lg" onClick={() => setWatching(lastDetail)}>
                  <Icon name="play" size={13} /> Watch the match
                </button>
              )}
              {error && <p className="fx-error" role="alert">{error}</p>}
            </article>
          )}
        </section>

        <section className="cp-bracket" aria-label="Cup bracket">
          <h2 className="cp-h">The bracket</h2>
          <div className="cp-scroll" tabIndex={0}>
            {rounds.map((round) => (
              <div className="cp-round" key={round.no}>
                <header>
                  <strong>{round.label}</strong>
                  <small>{round.date}</small>
                </header>

                {round.matches.length > 0
                  ? round.matches.map((m) => (
                      <Tie
                        key={m.id}
                        match={m}
                        myClub={myClub}
                        detail={details.get(tieKey(m.round_no, m.home_club, m.away_club))}
                        onWatch={setWatching}
                      />
                    ))
                  : Array.from({ length: round.ties }, (_, i) => (
                      <div className="cp-tie is-tbd" key={i}>
                        <div className="cp-side"><span>To be decided</span></div>
                        <div className="cp-side"><span>To be decided</span></div>
                      </div>
                    ))}
              </div>
            ))}
          </div>
        </section>
      </div>

      {sheet && next && (
        <TeamSheet
          userId={userId}
          clubId={myClub}
          squad={sheet.squad}
          day={{ key: manager?.room_id ?? userId, season, matchday: CUP_AFTER_MATCHDAYS[next.round_no] ?? 1 }}
          fitness={sheet.fitness}
          opponent={clubOf(next.home_club === myClub ? next.away_club : next.home_club)?.name ?? "the opponent"}
          onCancel={() => setSheet(null)}
          onConfirm={() => {
            setSheet(null);
            startMatch();
          }}
        />
      )}

      {watching && (
        <MatchOverlay
          homeClub={watching.home_club}
          awayClub={watching.away_club}
          homeXi={watching.home_xi ?? undefined}
          awayXi={watching.away_xi ?? undefined}
          homeScore={watching.home_score}
          awayScore={watching.away_score}
          events={(watching.events ?? []) as MatchEvent[]}
          penalties={
            watching.pens_home !== null && watching.pens_away !== null
              ? [watching.pens_home, watching.pens_away]
              : null
          }
          myClub={myClub}
          label={`${cupTitle(manager?.selected_league)} · ${roundLabel(watching.round_no)}`}
          othersTitle={`Other ties, ${roundLabel(watching.round_no)}`}
          others={[]}
          closeLabel="Back to the cup"
          onClose={() => setWatching(null)}
        />
      )}

      {playing?.mine && (
        <MatchOverlay
          homeClub={playing.mine.match.home_club}
          awayClub={playing.mine.match.away_club}
          homeXi={playing.mine.result.homeXi}
          awayXi={playing.mine.result.awayXi}
          homeScore={playing.mine.result.home_score}
          awayScore={playing.mine.result.away_score}
          events={playing.mine.result.events}
          penalties={
            playing.mine.result.pens_home !== null
              ? [playing.mine.result.pens_home, playing.mine.result.pens_away ?? 0]
              : null
          }
          myClub={myClub}
          label={`${cupTitle(manager?.selected_league)} · ${roundLabel(playing.mine.match.round_no)}`}
          press={{ userId, season: playing.mine.match.season, matchday: playing.mine.match.round_no, kind: "cup", roomId: manager?.room_id, managerName: manager?.manager_name }}
          othersTitle={`Other ties, ${roundLabel(playing.mine.match.round_no)}`}
          others={playing.others.map(({ match }) => ({
            id: match.id,
            home_club: match.home_club,
            away_club: match.away_club,
            home_score: match.home_score,
            away_score: match.away_score,
            pens:
              match.pens_home !== null ? `pens ${match.pens_home}-${match.pens_away}` : undefined,
          }))}
          closeLabel="Back to the cup"
          onClose={closeMatch}
        />
      )}
    </main>
  );
}

function Tie({
  match,
  myClub,
  detail,
  onWatch,
}: {
  match: CupMatch;
  myClub: string;
  detail?: CupTieDetail;
  onWatch: (detail: CupTieDetail) => void;
}) {
  const done = match.status === "completed";
  const mine = match.home_club === myClub || match.away_club === myClub;

  // Only a completed row shows its score, and only the manager's own tie carries a control:
  // a manager never gets a button on somebody else's tie.
  const home = done ? match.home_score : null;
  const away = done ? match.away_score : null;
  const pensHome = done ? match.pens_home : null;
  const pensAway = done ? match.pens_away : null;
  const winner = done ? match.winner : null;
  const shown = home !== null && away !== null;
  const watchable = !!detail && mine;

  const side = (id: string, score: number | null, pens: number | null) => {
    const club = clubOf(id);
    const won = shown && winner === id;
    return (
      <div className={`cp-side ${won ? "is-won" : shown ? "is-lost" : ""} ${id === myClub ? "is-me" : ""}`}>
        {club && <img src={club.logo} alt="" />}
        <span>{club?.name ?? id}</span>
        {shown && (
          <b>
            {score}
            {pens !== null && <sup>({pens})</sup>}
          </b>
        )}
      </div>
    );
  };

  return (
    <div className={`cp-tie ${mine ? "is-mine" : ""}`}>
      {side(match.home_club, home, pensHome)}
      {side(match.away_club, away, pensAway)}
      {watchable && detail && (
        <button type="button" className="cp-watch" onClick={() => onWatch(detail)}>
          <Icon name="play" size={12} />
          <span>Watch the match</span>
        </button>
      )}
    </div>
  );
}
