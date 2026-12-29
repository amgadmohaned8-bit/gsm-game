"use client";

import { readResults } from "@/lib/football/results";
import Flag from "@/components/Flag";
import { squadOf } from "@/lib/football/squads";

const natOf = (p: { id: string; club: string }) => squadOf(p.club).find((x) => x.id === p.id)?.nationality;
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { inCareer } from "@/lib/football/leagueIds";
import { loadDeductions } from "@/lib/football/bank";
import { loadRoomPoints } from "@/lib/football/fifa";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason, seasonLabel } from "@/lib/football/season";
import { calculateStandings, deductionsFor, type Match } from "@/lib/football/table";
import { summarizeSeason } from "@/lib/football/achievements";
import { buildAwards, loadAwardRows, prevSeason, prizeFor, saveAwards, type AwardManager, type AwardPlayer, type AwardRow } from "@/lib/football/awards";
import { myRoom } from "@/lib/football/rooms";
import { seasonPrizes, paySeasonPrizes, superCupPlaces, knockoutWinner, cupPrizePaid, loadSeasonPrizes, type SeasonPrizes } from "@/lib/football/prizes";
import { cupTitle } from "@/lib/football/competitionNames";
import SeasonPrizesCard from "@/components/SeasonPrizesCard";
import type { StatMatch } from "@/lib/football/stats";
import type { Deal } from "@/lib/football/transfers";
import type { TrainingRow } from "@/lib/football/development";
import type { Renewal } from "@/lib/football/contracts";
import GsmMark from "@/components/GsmMark";
import GameHud from "@/components/GameHud";
import "./awards.css";
import "@/app/game/scale.css";

const clubOf = (id: string) => clubs.find((c) => c.id === id);
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10]}`;
const LINES = [
  { key: "FW", name: "Attack" },
  { key: "MF", name: "Midfield" },
  { key: "DF", name: "Defence" },
  { key: "GK", name: "Goalkeeper" },
] as const;

function Winner({ title, note, p, unit, value }: { title: string; note: string; p: AwardPlayer | null; unit: string; value: number }) {
  const c = p ? clubOf(p.club) : null;
  return (
    <article className="aw-prize">
      <small>{title}</small>
      {p ? (
        <>
          <div className="aw-who">
            {c && <img src={c.logo} alt="" />}
            <div>
              <strong><Flag code={natOf(p)} />{p.name}</strong>
              <span>{c?.name ?? p.club}</span>
            </div>
          </div>
          <b>{value}</b>
          <em>{unit}</em>
        </>
      ) : (
        <p>{note}</p>
      )}
    </article>
  );
}

/** The manager of the season: the club that finished furthest above the target its board set it. */
function ManagerWinner({ m }: { m: AwardManager | null | undefined }) {
  const c = m ? clubOf(m.club) : null;
  const over = m ? m.target - m.position : 0;
  return (
    <article className="aw-prize">
      <small>Manager of the season</small>
      {m ? (
        <>
          <div className="aw-who">
            {c && <img src={c.logo} alt="" />}
            <div>
              <strong>{m.name ?? c?.name ?? m.club}</strong>
              <span>{m.name ? (c?.name ?? m.club) : "The man in charge"}</span>
            </div>
          </div>
          <b>{ordinal(m.position)}</b>
          <em>{over > 0 ? `${over} places above the board's target of ${ordinal(m.target)}` : `Finished where the board asked: ${ordinal(m.target)}`}</em>
        </>
      ) : (
        <p>Not named for this season.</p>
      )}
    </article>
  );
}

export default function AwardsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<AwardRow[]>([]);
  const [picked, setPicked] = useState("");
  const [myClub, setMyClub] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);
  const [prizes, setPrizes] = useState<SeasonPrizes | null>(null);
  const [current, setCurrent] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) {
          router.replace("/");
          return;
        }
        const uid = auth.user.id;
        const { data: contract } = await supabase.from("manager_contracts").select("selected_club, selected_league, signed_at, room_id").eq("user_id", uid).maybeSingle();
        if (!contract?.signed_at || !contract.selected_club) {
          router.replace("/game/contract");
          return;
        }
        const league = contract.selected_league || "premier-league";
        const club = contract.selected_club as string;
        /* the room is only needed to name the manager of the season: a room that cannot be read
           must not stop the awards from loading */
        const room = contract.room_id
          ? await myRoom(supabase, contract.room_id as string).catch(() => null)
          : null;
        const now = await activeSeason(supabase, uid, league);

        let saved = await loadAwardRows(supabase, uid, league, club);
        const have = new Set(saved.map((r) => r.season));

        // every finished season that has no awards yet: work them out and save them (this pays the prize once)
        let deals: Deal[] | null = null;
        let training: TrainingRow[] = [];
        let renewals: Renewal[] = [];
        const added: string[] = [];
        let failed = "";
        let season: string | null = now;
        let guard = 0;
        while (season && guard++ < 12) {
          // one accessor for results: the awards count the same scores every screen shows
          const { data } = await readResults(supabase, { userId: uid, leagueId: league, season, events: true });
          const matches = (data ?? []) as Match[];
          if (!matches.length) break;
          const summary = summarizeSeason(club, matches);
          if (summary.complete && !have.has(season)) {
            try {
              if (!deals) {
                const [d, t, r] = await Promise.all([
                  supabase.from("transfers").select("*").eq("user_id", uid),
                  supabase.from("training_sessions").select("season, matchday, player_id, gain, created_at, league_id").eq("user_id", uid),
                  supabase.from("contract_renewals").select("club_id, player_id, season, end_year, wage, fee").eq("user_id", uid).order("created_at", { ascending: true }),
                ]);
                deals = ((d.data ?? []) as Deal[]).filter((x) => inCareer(x.league_id, league));
                training = ((t.data ?? []) as TrainingRow[]).filter((x) => inCareer(x.league_id, league));
                renewals = (r.data ?? []) as Renewal[];
              }
              /* the position that decides the prize money is the position the standings page shows:
                 the room's president deductions for every club, plus this manager's own bank deduction */
              const [cut, roomPoints] = await Promise.all([
                loadDeductions(supabase, uid, league, season, false),
                contract.room_id ? loadRoomPoints(supabase, contract.room_id as string, season) : Promise.resolve({}),
              ]);
              const table = calculateStandings(matches, undefined, deductionsFor(roomPoints, club, cut));
              const position = table.findIndex((s) => s.clubId === club) + 1;
              /* the room's managers, so the manager of the season carries a name when the club is
                 run by a person; a club played by the game is named by its club instead */
              const managers = room?.members.filter((m) => m.club_id).map((m) => ({ name: m.name, clubId: m.club_id })) ?? [];
              const awards = buildAwards({ matches: matches as unknown as StatMatch[], table, deals, training, renewals, myClub: club, season, managers });
              const result = await saveAwards(supabase, { userId: uid, leagueId: league, clubId: club, season, position, awards });
              if (result === "saved") added.push(season);
              // the rest of the season's prize money: the top four of the league, the cup,
              // the CAF Champions League and the Super Cup, written once per season
              // the Super Cup pays three places: the final's winner, the club it beat, and the
              // winner of the third-place match. A room keeps its ties under the room.
              const superCup = await superCupPlaces(supabase, uid, season, (contract.room_id as string | null) ?? null);
              // the cup pays itself when its final is played: the season end leaves it alone
              const cupPaid = await cupPrizePaid(supabase, uid, season, league);
              await paySeasonPrizes(
                supabase,
                uid,
                league,
                seasonPrizes({
                  season,
                  table: table.map((t) => ({ clubId: t.clubId })),
                  cupWinner: cupPaid ? null : await knockoutWinner(supabase, "cup_matches", uid, season),
                  cafWinner: await knockoutWinner(supabase, "continental_matches", uid, season, ["caf-champions-league"]),
                  superCupWinner: superCup.winner,
                  superCupRunnerUp: superCup.runnerUp,
                  superCupThird: superCup.third,
                  cupLabel: cupTitle(league),
                })
              );
            } catch (e) {
              failed = e instanceof Error ? e.message : "Could not save the season awards.";
              break;
            }
          }
          season = prevSeason(season);
        }
        if (added.length) saved = await loadAwardRows(supabase, uid, league, club);
        const newest = saved[0]?.season;
        const breakdown = newest ? await loadSeasonPrizes(supabase, uid, league, newest) : null;

        if (!cancelled) {
          setMyClub(club);
          setRows(saved);
          setFresh(added);
          setCurrent(now);
          setPicked(saved[0]?.season ?? "");
          setPrizes(breakdown && breakdown.lines.length ? breakdown : null);
          setError(failed);
        }
      } catch (e) {
        console.error("Awards error:", e);
        if (!cancelled) setError("Could not load the season awards.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const row = useMemo(() => rows.find((r) => r.season === picked) ?? null, [rows, picked]);

  if (loading) {
    return (
      <main className="fx-loading">
        <GsmMark size={60} />
        <p>Counting the votes...</p>
      </main>
    );
  }

  const aw = row?.awards;
  const champion = aw ? clubOf(aw.champion) : null;
  const club = clubOf(myClub);
  const attackClub = aw?.attack ? clubOf(aw.attack.club) : null;
  const prize = row ? row.prize || prizeFor(row.position, row.league_id) : 0;

  return (
    <main className="aw">
      <div className="aw-bg" aria-hidden="true" />
      <GameHud onBack={() => router.push("/game/dashboard")} />

      <div className="aw-wrap">
        <header className="aw-head">
          <small>Season awards</small>
          <h1>{row ? seasonLabel(row.season) : "Awards"}</h1>
          {row && (
            <Link className="aw-btn aw-ceremony" href={`/game/awards/ceremony?season=${encodeURIComponent(row.season)}`}>
              Watch the ceremony
            </Link>
          )}
        </header>

        {error && <p className="aw-error" role="alert">{error}</p>}

        {rows.length > 1 && (
          <nav className="aw-seasons" aria-label="Seasons">
            {rows.map((r) => (
              <button key={r.season} type="button" className={r.season === picked ? "is-on" : ""} onClick={() => setPicked(r.season)} aria-pressed={r.season === picked}>
                {seasonLabel(r.season)}
              </button>
            ))}
          </nav>
        )}

        {!row || !aw ? (
          <section className="aw-empty">
            <strong>No finished season yet</strong>
            <p>When your league season ends you get the prize money for your finish and the awards of the season here.{current ? ` Season ${seasonLabel(current)} is still being played.` : ""}</p>
            <Link href="/game/fixtures" className="aw-btn">Open the fixtures</Link>
          </section>
        ) : (
          <>
            <section className="aw-finish">
              <div className="aw-finish-club">
                {club && <img src={club.logo} alt="" />}
                <div>
                  <small>{club?.name ?? "Your club"}</small>
                  <strong>{row.position === 1 ? "League champions" : `Finished ${ordinal(row.position)}`}</strong>
                  <span>{aw.points} points</span>
                </div>
              </div>
              <div className="aw-money">
                <small>Prize money</small>
                <b>+{prize}M</b>
                <span>{fresh.includes(row.season) ? "Added to your club balance now" : "Added to your club balance"}</span>
              </div>
            </section>

            {prizes && prizes.season === row.season && club && (
              <SeasonPrizesCard season={seasonLabel(row.season)} prizes={prizes} clubId={club.id} cupLabel={cupTitle(row.league_id)} />
            )}

            {champion && row.position !== 1 && (
              <p className="aw-champ">Champions: <img src={champion.logo} alt="" /> <strong>{champion.name}</strong></p>
            )}

            <div className="aw-prizes">
              <Winner title="Golden Boot" note="Nobody scored." p={aw.golden} unit="goals" value={aw.golden?.goals ?? 0} />
              <Winner title="Playmaker" note="No assists." p={aw.playmaker} unit="assists" value={aw.playmaker?.assists ?? 0} />
              <Winner title="Player of the season" note="No goals or assists." p={aw.best} unit="goals + assists" value={(aw.best?.goals ?? 0) + (aw.best?.assists ?? 0)} />
              <Winner title="Goalkeeper of the season" note="Not named for this season." p={aw.keeper ?? null} unit="clean sheets" value={aw.keeper?.cleanSheets ?? 0} />
              <ManagerWinner m={aw.manager} />
              <article className="aw-prize">
                <small>Best attack</small>
                {aw.attack ? (
                  <>
                    <div className="aw-who">
                      {attackClub && <img src={attackClub.logo} alt="" />}
                      <div>
                        <strong>{attackClub?.name ?? aw.attack.club}</strong>
                        <span>Most goals scored</span>
                      </div>
                    </div>
                    <b>{aw.attack.goals}</b>
                    <em>goals</em>
                  </>
                ) : (
                  <p>No goals.</p>
                )}
              </article>
            </div>

            <section className="aw-xi" aria-label="Team of the season">
              <h2>Team of the season</h2>
              <p>The best eleven of the league: rating first, with a bonus for goals and assists.</p>
              {LINES.map((line) => {
                const list = aw.xi.filter((p) => p.position === line.key);
                if (!list.length) return null;
                return (
                  <div key={line.key} className="aw-line" aria-label={line.name}>
                    {list.map((p) => {
                      const c = clubOf(p.club);
                      return (
                        <div key={p.id} className={`aw-pl ${p.club === myClub ? "is-mine" : ""}`}>
                          {c && <img src={c.logo} alt="" />}
                          <strong><Flag code={natOf(p)} />{p.name}</strong>
                          <small>{p.rating}{p.goals || p.assists ? ` · ${p.goals}G ${p.assists}A` : ""}</small>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
