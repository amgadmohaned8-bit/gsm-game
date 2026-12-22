"use client";

/**
 * The room's African competition, as a tab of My Team.
 *
 * It belongs to the room, not to one manager: the entrants, the draw, the dates and the results
 * are the same rows for every member, and only the server (supabase/functions/play-caf) writes
 * them. This screen reads them and asks the server to play his next tie.
 *
 * The tab is deliberately short. In this order:
 *  1. who he plays next and when - one scoreboard card, the card the cup screen uses;
 *  2. whether he can play it now - one Play button under it;
 *  3. two buttons that open the screens he already knows, over the tab: Lineups and Tactics;
 *  4. the bracket, in the cup page's own bracket.
 *
 * It wears the cup's clothes rather than a look of its own: the super cup's scoreboard
 * (app/game/super-cup/supercup.css) and the cup page's bracket (app/game/cup/cup.css), on the
 * single brass accent the rest of the game uses. There is no second palette here.
 *
 * The eleven and the style are not drawn on the tab. The two buttons open the game's own
 * components - components/SquadBoard.tsx (the body of /game/squad) and
 * components/TacticsBoard.tsx (the body of /game/tactics) - over the tab, each carrying the
 * `:caf` scope, so what he sets there is the competition's own saved eleven and style
 * (lib/football/cafPrefs.ts) and his league ones are untouched. The squad, the player strength
 * and the transfers stay the league's.
 *
 * The panel is split in two: CafRoomTab holds the data, the match and the two overlays,
 * CafRoomView is the markup and nothing else, so the look can be rendered and looked at without
 * a database.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { supabase } from "@/lib/supabase";
import { allClubs } from "@/lib/football/leagueClubs";
import { squadOf, type Player } from "@/lib/football/squads";
import { loadSim, withTimeout } from "@/lib/football/strength";
import { seasonLabel } from "@/lib/football/season";
import { leagueOf } from "@/lib/football/leaguesCatalog";
import { clubBlockStyle } from "@/lib/football/crestColors";
import { splitDuration } from "@/lib/football/schedule";
import { nowMs } from "@/lib/serverTime";
import {
  ensureShared,
  fetchShared,
  playSharedRound,
  roomLeagueDays,
  roundKickoffs,
  sharedCompName,
  sharedRoundLabel,
  sharedRounds,
  tieKickoff,
  type SharedEntrant,
  type SharedTie,
} from "@/lib/football/cafShared";
import { leagueDayAt, shortWhen, tieGate, type LeagueDay, type TieGate } from "@/lib/football/cafSchedule";
import TeamSheet from "@/components/TeamSheet";
import MatchOverlay from "@/components/MatchOverlay";
import TacticsBoard from "@/components/TacticsBoard";
import SquadBoard from "@/components/SquadBoard";
import "@/app/game/super-cup/supercup.css";
import "@/app/game/cup/cup.css";
import "@/app/game/tactics/tactics.css";
import "./caf-room-tab.css";

const COMPS = ["caf-champions-league", "caf-confederation-cup"];
const SCOPE = ":caf";

type Loaded = {
  compId: string;
  status: string;
  winner: string | null;
  entrants: SharedEntrant[];
  ties: SharedTie[];
};

type Played = { tie: SharedTie; result: { home_score: number; away_score: number; pens_home: number | null; pens_away: number | null; winner: string; events?: unknown[] } };

const clubOf = (id: string) => allClubs.find((c) => c.id === id);
const pad = (n: number) => String(n).padStart(2, "0");

export default function CafRoomTab({
  userId,
  clubId,
  leagueId,
  roomId,
  season,
  managerName,
  onName,
}: {
  userId: string;
  clubId: string;
  leagueId: string;
  roomId: string;
  season: string;
  managerName: string | null;
  /** the tab in My Team is named for the competition he is in, so the page needs to hear it */
  onName?: (name: string) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [days, setDays] = useState<LeagueDay[]>([]);
  /** the squad the two screens behind the buttons work on: the league's, as the server holds it */
  const [players, setPlayers] = useState<Player[]>([]);
  const [fitness, setFitness] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ squad: Player[]; fitness: Record<string, number>; opponent: string; day: number } | null>(null);
  const [playing, setPlaying] = useState<Played | null>(null);
  /** which of the game's own screens is open over the tab, if any */
  const [open, setOpen] = useState<"lineups" | "tactics" | null>(null);
  /* set after mount: nowMs() during the first render breaks static prerendering */
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(nowMs());
    const timer = setInterval(() => setNow(nowMs()), 1000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    // the season comes from the page, which reads it once for the whole screen: nothing to ask for yet
    if (!roomId || !season) return;
    setError("");
    try {
      const calendar = await roomLeagueDays(supabase, roomId, season);
      setDays(calendar);
      // the squad is the league's, not a copy: a signing shows up in the cup at once
      let squad = squadOf(clubId);
      let form: Record<string, number> = {};
      try {
        const sim = await withTimeout(loadSim(supabase, { userId, clubId, roomId, season, matchday: null, leagueId, readOnly: true }), 8000);
        squad = sim.squads?.[clubId] ?? squad;
        form = sim.fitness ?? {};
      } catch {
        /* the club's own squad is used */
      }
      setPlayers(squad);
      setFitness(form);
      const found: Loaded[] = [];
      for (const compId of COMPS) {
        let data = await fetchShared(supabase, roomId, compId, season);
        // the room's table decides the four; the server seeds it the first time somebody looks
        if (!data.competition) {
          try {
            await ensureShared(supabase, { roomId, compId, season });
            data = await fetchShared(supabase, roomId, compId, season);
          } catch {
            /* no finished season to qualify from yet: the panel says so */
          }
        }
        found.push({
          compId,
          status: data.competition?.status ?? "open",
          winner: data.competition?.winner_club ?? null,
          entrants: data.entrants,
          ties: data.ties,
        });
      }
      const mine = found.find((c) => c.entrants.some((e) => e.club_id === clubId)) ?? found[0];
      setLoaded(mine);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the competition.");
    } finally {
      setLoading(false);
    }
  }, [roomId, season, clubId, userId, leagueId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (loaded) onName?.(sharedCompName(loaded.compId));
  }, [loaded, onName]);

  // Escape closes whichever screen is open over the tab
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const compId = loaded?.compId ?? COMPS[0];
  const rounds = useMemo(() => roundKickoffs(days, compId), [days, compId]);
  const ties = loaded?.ties ?? [];
  const qualified = !!loaded?.entrants.some((e) => e.club_id === clubId);

  const mine = useMemo(
    () => ties.filter((t) => t.home_club === clubId || t.away_club === clubId).sort((a, b) => a.round_no - b.round_no || a.slot - b.slot),
    [ties, clubId]
  );
  const next = mine.find((t) => t.status === "scheduled") ?? null;
  const nextKickoff = next ? tieKickoff(next, rounds) : null;
  const earlierRoundOpen = !!next && ties.some((t) => t.round_no === next.round_no - 1 && t.status === "scheduled");
  const gate: TieGate = next
    ? tieGate({ kickoff: nextKickoff, now: now || Date.now(), inRound: true, earlierRoundOpen })
    : { playable: false, reason: null, kickoff: null };
  // a tie with no date (a room seeded before the calendar had dates) is playable, but not before
  // the clock has been read on this device
  const ready = !!next && gate.playable && now > 0;
  const countdown = next && nextKickoff && !ready ? splitDuration(Date.parse(nextKickoff) - now) : null;

  const dayOfTie = next ? leagueDayAt(days, nextKickoff) : null;
  const opponentOfNext = next ? (next.home_club === clubId ? next.away_club : next.home_club) : null;
  const cupComp = next ? `${sharedCompName(compId)} · ${sharedRoundLabel(compId, next.round_no)}` : null;

  const openSheet = useCallback(() => {
    if (busy || !userId) return;
    const opponent = next ? (next.home_club === clubId ? next.away_club : next.home_club) : "";
    setSheet({ squad: players.length ? players : squadOf(clubId), fitness, opponent, day: dayOfTie ?? 1 });
  }, [busy, userId, next, dayOfTie, players, fitness, clubId]);

  const kickOff = useCallback(async () => {
    if (!next || !loaded) return;
    setBusy(true);
    setError("");
    try {
      const data = await playSharedRound(supabase, { roomId, compId: loaded.compId, season, roundNo: next.round_no });
      const result = data.results?.[next.id];
      if (!result) throw new Error("The server did not return a result for this tie.");
      setPlaying({ tie: next, result });
      setSheet(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The tie could not be played.");
      setSheet(null);
    } finally {
      setBusy(false);
    }
  }, [next, loaded, roomId, season, load]);

  const boardCtx = useMemo(
    () => ({
      userId,
      roomId,
      clubId,
      leagueId,
      season,
      matchday: null,
      squads: { [clubId]: players },
      matches: [],
      leagueKey: roomId,
    }),
    [userId, roomId, clubId, leagueId, season, players]
  );

  if (!roomId) return null;

  return (
    <>
      <CafRoomView
        compId={compId}
        season={season}
        clubId={clubId}
        loading={loading}
        error={error}
        qualified={qualified}
        ties={ties}
        rounds={rounds}
        mine={mine}
        next={next}
        nextKickoff={nextKickoff}
        gate={gate}
        ready={ready}
        countdown={countdown}
        winner={loaded?.winner ?? null}
        busy={busy}
        onPlay={() => void openSheet()}
        onOpenLineups={() => setOpen("lineups")}
        onOpenTactics={() => setOpen("tactics")}
      />

      {/* the two screens he already knows, opened over the tab with the cup's own scope */}
      {open === "lineups" && (
        <div className="caf-overlay" role="dialog" aria-modal="true" aria-label="Lineups">
          <div className="caf-overlay-top">
            <button type="button" className="caf-overlay-close" onClick={() => setOpen(null)}>Close</button>
          </div>
          <div className="caf-overlay-body">
            <SquadBoard
              ctx={boardCtx}
              scope={SCOPE}
              nextTie={next ? { club: opponentOfNext ?? "", comp: cupComp ?? "", matchday: dayOfTie ?? 1 } : null}
              embed
            />
          </div>
        </div>
      )}

      {open === "tactics" && (
        <div className="caf-overlay" role="dialog" aria-modal="true" aria-label="Tactics">
          <div className="caf-overlay-top">
            <h2>Tactics</h2>
            <button type="button" className="caf-overlay-close" onClick={() => setOpen(null)}>Close</button>
          </div>
          <div className="caf-overlay-body">
            <div className="tk-embed">
              <TacticsBoard
                userId={userId}
                clubId={clubId}
                squad={players}
                day={{ key: roomId, season, matchday: dayOfTie ?? 1 }}
                scope={SCOPE}
                opponent={opponentOfNext}
                opponentComp={cupComp}
              />
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <TeamSheet
          squad={sheet.squad}
          fitness={sheet.fitness}
          clubId={clubId}
          userId={userId}
          day={{ key: roomId, season, matchday: sheet.day }}
          opponent={sheet.opponent || "your next tie"}
          matchdayLabel={next ? sharedRoundLabel(compId, next.round_no) : "Cup tie"}
          scope={SCOPE}
          onCancel={() => setSheet(null)}
          onConfirm={() => {
            void kickOff();
          }}
        />
      )}

      {playing && (
        <MatchOverlay
          homeClub={playing.tie.home_club}
          awayClub={playing.tie.away_club}
          homeScore={playing.result.home_score}
          awayScore={playing.result.away_score}
          events={playing.result.events as never}
          penalties={playing.result.pens_home !== null ? [playing.result.pens_home, playing.result.pens_away ?? 0] : null}
          myClub={clubId}
          label={`${sharedCompName(compId)} · ${sharedRoundLabel(compId, playing.tie.round_no)}`}
          press={{ userId, season, matchday: playing.tie.round_no, kind: "cup", roomId, managerName }}
          othersTitle={`Other results, ${sharedRoundLabel(compId, playing.tie.round_no)}`}
          others={[]}
          closeLabel="Back to the competition"
          onClose={() => setPlaying(null)}
        />
      )}
    </>
  );
}

/* ---------- the markup ---------- */

export type CafViewProps = {
  compId: string;
  season: string;
  clubId: string;
  loading: boolean;
  error: string;
  qualified: boolean;
  ties: SharedTie[];
  rounds: (string | null)[];
  mine: SharedTie[];
  next: SharedTie | null;
  nextKickoff: string | null;
  gate: TieGate;
  ready: boolean;
  countdown: { days: number; hours: number; minutes: number; seconds: number } | null;
  winner: string | null;
  busy: boolean;
  onPlay: () => void;
  onOpenLineups: () => void;
  onOpenTactics: () => void;
};

/** One club on the scoreboard: its block in its own colours, its crest and its name. */
function TeamBlock({ clubId, away }: { clubId: string; away?: boolean }) {
  const club = clubOf(clubId);
  const paint = clubBlockStyle(clubId);
  return (
    <div
      className={`sc-team${away ? " is-away" : ""}${paint.accent ? " is-light" : ""}`}
      style={{ "--club": paint.color, "--accent": paint.accent ?? "transparent" } as CSSProperties}
    >
      {club?.logo ? <img className="sc-crest" src={club.logo} alt="" /> : null}
      <span className="sc-team-name">{club?.name ?? clubId}</span>
    </div>
  );
}

/** The tab itself: the next tie, the Play button, the two doors to the other screens, the bracket. */
export function CafRoomView(props: CafViewProps) {
  const { compId, season, clubId, loading, error, qualified, ties, rounds, mine, next, nextKickoff, gate, ready, countdown, winner, busy } = props;
  // the competition as the rest of the game knows it: its name, its colours, its emblem and the
  // cup itself - the same files the continental screen uses, so this is the same competition
  const comp = leagueOf(compId);
  const name = comp.name || sharedCompName(compId);
  const roundList = sharedRounds(compId);
  const trophy = `/trophies/${compId}.png`;
  const emblem = comp.logo || `/league-logos/${compId}.png`;
  const myClub = clubOf(clubId);
  const winnerName = winner ? clubOf(winner)?.name ?? winner : null;
  const when = shortWhen(nextKickoff);

  // where he is, in one line, under the competition's name
  const lastPlayed = mine.length ? mine[mine.length - 1] : null;
  const status = winner === clubId
    ? "Won. The trophy is in your cabinet."
    : lastPlayed && lastPlayed.status === "completed" && lastPlayed.winner !== clubId
      ? `Knocked out in the ${sharedRoundLabel(compId, lastPlayed.round_no)}.`
      : !qualified
        ? "You are not in this one. The bracket is here to follow."
        : lastPlayed
          ? "Your run in this competition is over."
          : "The draw is made when the room's final table is complete.";
  const where = next
    ? `${sharedRoundLabel(compId, next.round_no)}${winnerName ? ` · won by ${winnerName} last time` : ""}`
    : status;

  return (
    <div className="caf" style={{ "--comp": comp.color, "--comp-2": comp.color2 } as CSSProperties}>
      {/* the competition's own header: the cup in full, its emblem behind, and where he is in it */}
      <header className="caf-hero">
        <img className="caf-hero-mark" src={emblem} alt="" aria-hidden="true" />
        <div className="caf-hero-cup">
          <img src={trophy} alt={`${name} trophy`} />
        </div>
        <div className="caf-hero-text">
          <small>{seasonLabel(season)}</small>
          <h1>{name}</h1>
          <p>{where}</p>
          {myClub && (
            <span className="caf-hero-club">
              {myClub.logo ? <img src={myClub.logo} alt="" /> : null}
              {myClub.name}
            </span>
          )}
        </div>
      </header>

      {error && <p className="fx-error" role="alert">{error}</p>}

      {loading ? (
        <div className="caf-skel" aria-busy="true"><span /><span /></div>
      ) : (
        <>
          <div className="caf-main">
          {next ? (
            <>
              <div className="caf-card">
                <div className="sc-fixture is-mine">
                  <div className="sc-fixture-band">
                    <span>{sharedRoundLabel(compId, next.round_no)}</span>
                    <span>{seasonLabel(season)}</span>
                  </div>
                  <div className="sc-board">
                    <TeamBlock clubId={next.home_club} />
                    <div className="sc-centre">
                      <span className="sc-cup" aria-hidden="true"><img src={trophy} alt="" /></span>
                      <span className="sc-kick-label">{when.day}</span>
                      <span className="sc-kick">{when.clock}</span>
                    </div>
                    <TeamBlock clubId={next.away_club} away />
                  </div>
                </div>
              </div>

              {!ready && countdown && (
                <div className="sc-count" role="timer" aria-label="Time to kick-off">
                  {[
                    ["Days", countdown.days],
                    ["Hours", countdown.hours],
                    ["Min", countdown.minutes],
                    ["Sec", countdown.seconds],
                  ].map(([label, value]) => (
                    <div key={label as string}>
                      <b>{pad(value as number)}</b>
                      <small>{label}</small>
                    </div>
                  ))}
                </div>
              )}

              <div className="sc-acts">
                <button type="button" className="sc-btn is-primary" disabled={!ready || busy} onClick={props.onPlay}>
                  {busy ? "Starting..." : ready ? "Start match" : "Locked until kickoff"}
                </button>
              </div>

              {!ready && gate.reason && <p className="caf-lock">{gate.reason}</p>}
            </>
          ) : (
            <p className="caf-lock">{status}{winnerName && winner !== clubId ? ` Won by ${winnerName}.` : ""}</p>
          )}

          {/* the two screens he already knows, one tap away and not on this page */}
          <div className="caf-doors">
            <button type="button" className="sc-btn" onClick={props.onOpenLineups}>Lineups</button>
            <button type="button" className="sc-btn" onClick={props.onOpenTactics}>Tactics</button>
          </div>
          </div>

          <section className="caf-bracket" aria-label="The bracket">
            <h2 className="caf-h">Bracket</h2>
            <div className="cp-scroll" tabIndex={0}>
              {roundList.map((round) => {
                const list = ties.filter((t) => t.round_no === round.no);
                const dated = shortWhen(rounds[round.no] ?? null);
                return (
                  <div className="cp-round" key={round.no}>
                    <header>
                      {/* the round's name on two lines - "Group stage" over "Matchday 1" - so it
                          never wraps into a word on its own in a narrow column */}
                      <strong>
                        {round.label.split(" · ").map((part, i) => (
                          <span key={part}>{i > 0 ? <br /> : null}{part}</span>
                        ))}
                      </strong>
                      <small>{dated.day}{dated.clock ? ` · ${dated.clock}` : ""}</small>
                    </header>
                    {list.length ? (
                      list.map((tie) => {
                        const done = tie.status === "completed";
                        const isMine = tie.home_club === clubId || tie.away_club === clubId;
                        const side = (id: string, score: number | null, pens: number | null) => {
                          const club = clubOf(id);
                          const won = done && tie.winner === id;
                          return (
                            <div className={`cp-side ${won ? "is-won" : done ? "is-lost" : ""} ${id === clubId ? "is-me" : ""}`}>
                              {club?.logo ? <img src={club.logo} alt="" /> : null}
                              <span>{club?.name ?? id}</span>
                              {done && (
                                <b>
                                  {score}
                                  {pens !== null && <sup>({pens})</sup>}
                                </b>
                              )}
                            </div>
                          );
                        };
                        return (
                          <div key={tie.id} className={`cp-tie${isMine ? " is-mine" : ""}`}>
                            {side(tie.home_club, tie.home_score, tie.pens_home)}
                            {side(tie.away_club, tie.away_score, tie.pens_away)}
                          </div>
                        );
                      })
                    ) : (
                      <p className="caf-tbd">Not drawn yet</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
