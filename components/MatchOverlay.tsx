"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { KICKOFF_CLOCK } from "@/lib/football/schedule";
import { allClubs as clubs, leagueOfClub } from "@/lib/football/leagueClubs";
import type { MatchEvent, PlayedLineup } from "@/lib/football/matchSim";
import { egyptStudioScript, pick, studioScript, type Line } from "@/lib/football/commentary";
import { commentatorFor, voiceOf } from "@/lib/football/commentators";
import { savedExtras } from "@/lib/football/strength";
import PitchView, { type PitchEvent, type PitchPlayer, type VarCheck } from "@/components/PitchView";
import Shootout from "@/components/Shootout";
import OsmMatch from "./OsmMatch";
import { photoOf } from "@/lib/football/playerPhotos";
import { matchKits } from "@/lib/football/kits";
import "@/app/game/fixtures/fixtures.css";
import MatchStats from "@/components/MatchStats";
import PressConference from "@/components/PressConference";
import HalftimePanel, { type HalftimeChange } from "@/components/HalftimePanel";
import type { Revised } from "@/lib/football/halftime";
import { bestEleven, squadOf, squads as allSquads, type FormationName, type Player } from "@/lib/football/squads";
import { roleOf } from "@/lib/football/roles";
import { marketPlayers } from "@/lib/football/market";
import { supabase } from "@/lib/supabase";
import type { Quote } from "@/lib/football/press";
import { readSettings } from "@/lib/settings";
import { sfx, startCrowd, stopCrowd } from "@/lib/sound";
import { duckMusic } from "@/lib/music";
import "./broadcast.css";
import "./matchscreen.css";
import "./pitchview.css";

export type OverlayOther = {
  id: string;
  home_club: string;
  away_club: string;
  home_score: number | null;
  away_score: number | null;
  pens?: string;
};

type Props = {
  homeClub: string;
  awayClub: string;
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  /** shoot-out score after a draw, as [home, away] */
  penalties?: [number, number] | null;
  myClub: string;
  /** the press conference before the match; left out, there is none */
  press?: { userId: string; season: string; matchday: number; kind: "league" | "cup"; roomId?: string | null; managerName?: string | null };
  /** shown on the studio screen, e.g. "Matchday 5" */
  label?: string;
  /** the real eleven rating of each side when the caller knows it: the studio shows these, not the base squad */
  teamRatings?: { home?: number; away?: number };
  /** the eleven each side actually played: the pitch shows these names, not a best eleven */
  homeXi?: { formation: string; ids: string[] };
  awayXi?: { formation: string; ids: string[] };
  othersTitle: string;
  others: OverlayOther[];
  closeLabel: string;
  onClose: () => void;
  /** the manager picks how the second half is played; he does not make substitutions */
  halftime?: {
    clubId: string;
    apply: (change: HalftimeChange, now: Revised) => Revised | Promise<Revised>;
  };
};

function clubOf(id: string) {
  return clubs.find((club) => club.id === id);
}

type Moment = { minute: number; kind: "goal" | "chance" | "save" | "half" | "foul" | "sub" | "disallowed"; out?: string; outPid?: string; team: "home" | "away"; player?: string; pid?: string; assist?: string; /** a penalty (shown on the pitch only) */ pen?: boolean; card?: "yellow" | "red"; by?: string };
type Said = { id: number; text: string; tone: "plain" | "goal" | "miss" };

/**
 * An Arabic line with a Latin name, a number or a scoreline inside it needs each of
 * those wrapped in a left-to-right isolate, or the words come out in the wrong order.
 */
function bidi(text: string) {
  return text.replace(/[A-Za-z][A-Za-z0-9'’.&-]*(?:\s+[A-Za-z0-9][A-Za-z0-9'’.&-]*)*|\d+(?:[-–]\d+)?/g, (m) => `\u2066${m}\u2069`);
}

/** The OSM-style screen is open: the scoreboard carries its entry button. */
const OSM_ENTRY = true;

/** How the manager wants matches to run (see the settings page). */
const options = () => (typeof window === "undefined" ? null : readSettings());

/** The studio before the match, then the match with a commentator. */
export default function MatchOverlay(props: Props) {
  const afterPress = () => {
    const o = options();
    return o && (!o.studio || o.speed === "instant") ? "match" : "studio";
  };
  const [phase, setPhase] = useState<"press" | "studio" | "match">(() => {
    const o = options();
    return props.press && (o ? o.press : true) ? "press" : afterPress();
  });

  async function pressDone(quotes: Quote[]) {
    setPhase(afterPress());
    const info = props.press;
    if (!info || !quotes.length) return;
    try {
      await supabase.from("press_quotes").upsert(
        {
          user_id: info.userId,
          room_id: info.roomId ?? null,
          manager_name: info.managerName ?? null,
          club_id: props.myClub,
          opponent_id: props.myClub === props.homeClub ? props.awayClub : props.homeClub,
          season: info.season,
          kind: info.kind,
          matchday: info.matchday,
          quotes,
        },
        { onConflict: "user_id,season,kind,matchday" }
      );
    } catch {
      /* the conference still happened; it just will not reach the feed */
    }
  }

  if (phase === "press" && props.press) {
    return (
      <PressConference
        myClub={props.myClub}
        oppClub={props.myClub === props.homeClub ? props.awayClub : props.homeClub}
        cup={props.press.kind === "cup"}
        home={props.myClub === props.homeClub}
        seed={`${props.press.userId}|${props.press.season}|${props.press.kind}|${props.press.matchday}`}
        label={props.label}
        onDone={pressDone}
      />
    );
  }
  return phase === "studio" ? <Studio {...props} onDone={() => setPhase("match")} /> : <MatchScreen {...props} />;
}

/**
 * The match screen a player sees: the timeline view, and nothing else. It owns
 * the whistle-to-whistle run of the match, the half-time decision and the result.
 */
function MatchScreen(props: Props) {
  return (
    <OsmMatch
      homeClub={props.homeClub}
      awayClub={props.awayClub}
      homeScore={props.homeScore}
      awayScore={props.awayScore}
      events={props.events}
      myClub={props.myClub}
      label={props.label}
      managers={{
        home: props.homeClub === props.myClub ? props.press?.managerName ?? undefined : undefined,
        away: props.awayClub === props.myClub ? props.press?.managerName ?? undefined : undefined,
      }}
      penalties={props.penalties ?? null}
      halftime={props.halftime}
      others={props.others}
      othersTitle={props.othersTitle}
      closeLabel={props.closeLabel}
      onClose={props.onClose}
    />
  );
}

/* ---------- the studio ---------- */

function Studio({ homeClub, awayClub, myClub, label = "Today's match", press, teamRatings, onDone }: Props & { onDone: () => void }) {
  const home = clubOf(homeClub);
  const away = clubOf(awayClub);
  // the Egyptian league has its own studio (green neon); every other league keeps the blue one
  const egypt = [myClub, homeClub, awayClub].some((c) => leagueOfClub(c) === "egyptian-premier-league");
  // a cup tie is the cup, not the league: the studio has to say so
  const cup = press?.kind === "cup" || /\bcup\b/i.test(label);
  const script = useMemo<Line[]>(
    () =>
      home && away
        ? (egypt
            ? egyptStudioScript({ home, away, myClub, label, cup, homeRating: teamRatings?.home, awayRating: teamRatings?.away })
            : studioScript({ home, away, myClub, label, homeRating: teamRatings?.home, awayRating: teamRatings?.away }))
        : [{ who: "m", name: "كريم", text: "أهلاً بيكم في استوديو GSM! الماتش يبدأ دلوقتي." }],
    [home, away, myClub, label, egypt, cup, teamRatings?.home, teamRatings?.away]
  );

  const [i, setI] = useState(0);
  const [chars, setChars] = useState(0);

  /* A phone that puts the game in the background keeps the whole overlay alive: the
     pitch runs eleven looping animations, the studio breathes and the crowd drifts, all
     composited every frame for a screen nobody is looking at. Tell the stylesheet to
     freeze them while the page is hidden, and let them run again when it is back. */
  useEffect(() => {
    const wake = () => { document.body.dataset.gsmAsleep = document.hidden ? "true" : "false"; };
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      delete document.body.dataset.gsmAsleep;
    };
  }, []);
  const line = script[i];
  const full = chars >= line.text.length;
  const finish = useRef(onDone);
  finish.current = onDone;

  // typewriter
  useEffect(() => {
    setChars(0);
    // one character every 55ms instead of every 28: the typewriter still reads as typing, and
    // the whole overlay re-renders half as often, which is what a phone feels. The timer stops
    // the moment the line is complete - it used to keep ticking for the whole pause between
    // lines, re-rendering the pitch and the feed eighteen times a second for nothing.
    const t = setInterval(
      () =>
        setChars((c) => {
          if (c >= line.text.length) {
            clearInterval(t);
            return c;
          }
          return c + 1;
        }),
      55
    );
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);
  useEffect(() => {
    if (full) {
      const t = setTimeout(() => (i + 1 < script.length ? setI(i + 1) : finish.current()), 1700);
      return () => clearTimeout(t);
    }
  }, [full, i, script.length]);

  function next() {
    if (!full) setChars(line.text.length);
    else if (i + 1 < script.length) setI(i + 1);
    else onDone();
  }

  return (
    <div className={`bc bc-studio${egypt ? " is-egypt" : ""}`} role="dialog" aria-modal="true" aria-label="Studio" onClick={next}>
      <div className="bc-stage">
        <img className="bc-studio-img" src={egypt ? "/studio/studio-egypt.jpg" : "/studio/studio.jpg"} alt="" />
        <div className={`bc-dim is-left ${line.who === "f" ? "" : "is-on"}`} aria-hidden="true" />
        <div className={`bc-dim is-right ${line.who === "m" ? "" : "is-on"}`} aria-hidden="true" />
        <div className="bc-tv" aria-hidden="true">
          <small>{label}</small>
          <div>
            {home && <img src={home.logo} alt="" />}
            <b>VS</b>
            {away && <img src={away.logo} alt="" />}
          </div>
          <p><span>{home?.name}</span><span>{away?.name}</span></p>
          <em>LIVE · {KICKOFF_CLOCK}</em>
        </div>
        <div className="bc-live" aria-hidden="true"><i /> LIVE</div>
        {egypt && <p className="bc-guests" dir="rtl" lang="ar">في الاستوديو: سيف زاهر · إبراهيم عبد الجواد</p>}
      </div>

      <div className={`bc-caption gx-cut is-${line.who}`} key={i} dir="rtl" lang="ar">
        <strong>{line.name}</strong>
        <p>{bidi(line.text.slice(0, chars))}<span className="bc-caret" aria-hidden="true" /></p>
      </div>

      <button type="button" className="bc-skip" onClick={(e) => { e.stopPropagation(); onDone(); }}>
        Skip to the match
      </button>
    </div>
  );
}


/* ---------- the timeline of the match ---------- */

let ratings: Map<string, number> | null = null;
/** the rating shown on a player's picture, when the player is in one of the squads */
function ratingOf(id?: string): number | undefined {
  if (!id) return undefined;
  if (!ratings) {
    ratings = new Map();
    for (const list of Object.values(allSquads)) for (const p of list) ratings.set(p.id, p.rating);
  }
  return ratings.get(id);
}

function Face({ pid, name, color }: { pid?: string; name?: string; color: string }) {
  const rate = ratingOf(pid);
  const src = pid ? photoOf({ id: pid }) : null;
  const [bad, setBad] = useState(false);
  const initials = (name ?? "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span className="msf-face" style={{ "--k": color } as React.CSSProperties}>
      {src && !bad ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <b>{initials}</b>}
      {rate !== undefined && <em className="msf-rate">{rate}</em>}
    </span>
  );
}

/** What has happened so far, newest on top: goals, cards, the chances that went begging, the changes. */
function Feed({ moments, homeName, awayName, homeColor, awayColor }: { moments: Moment[]; homeName: string; awayName: string; homeColor: string; awayColor: string }) {
  const rows = moments.filter((m) => m.kind === "goal" || m.kind === "chance" || m.kind === "save" || m.kind === "sub" || (m.kind === "foul" && m.card)).slice().reverse();
  if (!rows.length) return <p className="msf-empty">Kick-off. The feed fills as the match runs.</p>;
  return (
    <ol className="msf-list">
      {rows.map((m, i) => {
        const home = m.team === "home";
        const color = home ? homeColor : awayColor;
        const club = home ? homeName : awayName;
        const minute = `${Math.floor(m.minute)}'`;
        let tag = "";
        let title = "";
        let sub = club;
        let face: React.ReactNode = null;
        if (m.kind === "goal") {
          tag = m.pen ? "Penalty" : "Goal";
          title = m.player ?? club;
          sub = m.assist ? `Assist · ${m.assist}` : club;
          face = <Face pid={m.pid} name={m.player} color={color} />;
        } else if (m.kind === "sub") {
          tag = "Change";
          title = `In: ${m.player}`;
          sub = `Out: ${m.out}`;
          face = <Face pid={m.pid} name={m.player} color={color} />;
        } else if (m.kind === "foul") {
          tag = m.card === "red" ? "Red card" : "Yellow card";
          title = m.by ?? club;
          sub = m.card === "red" ? "Sent off" : "Booked";
          face = <Face pid={m.pid} name={m.by} color={color} />;
        } else {
          tag = m.kind === "save" ? "Save" : "Chance";
          title = m.kind === "save" ? "Great save" : "Missed chance";
          sub = club;
        }
        return (
          <li key={`${m.minute}-${m.kind}-${m.team}-${i}`} className={`msf-row${home ? " is-home" : " is-away"}${m.kind === "goal" ? " is-goal" : ""}`} style={{ "--k": color } as React.CSSProperties}>
            <span className="msf-min">{minute}</span>
            <span className="msf-body">
              <span className="msf-tag">{tag}</span>
              <strong>{title}</strong>
              <small>{sub}</small>
            </span>
            {face}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- the eleven on the pitch ---------- */

type Lineup = { formation: FormationName; players: PitchPlayer[] };

const toPitchPlayer = (p: Player): PitchPlayer => ({ id: p.id, name: p.name, number: p.number, role: roleOf(p), rating: p.rating });

/** the club's best eleven, the same on the server and in the browser */
/** the men on the pitch who can take a kick, best first: keepers do not take one before the ten */
function takers(lineup: Lineup): string[] {
  return lineup.players.filter((p) => p.role !== "GK").sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).map((p) => p.name);
}

function bestLineup(clubId: string): Lineup {
  const formation: FormationName = "4-3-3";
  return { formation, players: bestEleven(squadOf(clubId), formation).map(toPitchPlayer) };
}

/** a player id means the same thing everywhere: a squad player, or one bought in from the market */
const marketById = new Map<string, Player>(marketPlayers.map((p) => [p.id, p]));

function playerOf(clubId: string, id: string): Player | undefined {
  return squadOf(clubId).find((p) => p.id === id) ?? marketById.get(id);
}

/** the eleven the server actually played: the ids in the order it played them */
function xiLineup(clubId: string, xi?: PlayedLineup): Lineup | null {
  if (!xi || !Array.isArray(xi.ids) || xi.ids.length < 11) return null;
  const players = xi.ids
    .slice(0, 11)
    .map((id): PitchPlayer | null => {
      const snapshot = xi.players?.find((p) => p.id === id);
      const known = playerOf(clubId, id);
      if (snapshot) return { id, name: snapshot.name, rating: snapshot.rating, number: known?.number ?? null, role: known ? roleOf(known) : ({ GK: "GK", DF: "CB", MF: "CM", FW: "ST" } as const)[snapshot.position] };
      return known ? toPitchPlayer(known) : null;
    })
    .filter((p): p is PitchPlayer => p !== null);
  if (players.length < 11) return null;
  const formation = (xi.formation || "4-3-3") as FormationName;
  return { formation, players };
}

/** the eleven saved on this device for that club, in slot order, when there is one */
function savedLineup(clubId: string): Lineup | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? "";
      if (!key.startsWith("gsm-lineup:") || !key.endsWith(`:${clubId}`)) continue;
      const raw = JSON.parse(localStorage.getItem(key) ?? "null") as { formation?: string; starters?: string[] } | null;
      if (!raw || !Array.isArray(raw.starters) || raw.starters.length !== 11) continue;
      const players = raw.starters
        .map((id) => playerOf(clubId, id))
        .filter((p): p is Player => !!p)
        .slice(0, 11)
        .map(toPitchPlayer);
      if (players.length === 11) return { formation: (raw.formation ?? "4-3-3") as FormationName, players };
    }
  } catch {
    /* the best eleven is fine */
  }
  return null;
}

/* ---------- the match ---------- */

export function Match({
  homeClub,
  awayClub,
  homeScore,
  awayScore,
  events,
  penalties,
  myClub,
  homeXi,
  awayXi,
  othersTitle,
  others,
  closeLabel,
  onClose,
  halftime,
  press,
  label,
}: Props) {
  const [data, setData] = useState({ events, homeScore, awayScore });
  /* the OSM-style screen opens over the scoreboard when its button is pressed */
  const [osm, setOsm] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const home = clubOf(homeClub);
  const away = clubOf(awayClub);
  const homeName = home?.name ?? homeClub;
  const awayName = away?.name ?? awayClub;
  const seedBase = `${homeClub}|${awayClub}`;
  // a cup tie is the cup, not the league: the full-time line has to know
  const cup = press?.kind === "cup" || /\bcup\b/i.test(label ?? "");
  // one commentator calls the whole match
  const com = useMemo(() => commentatorFor(homeClub, awayClub, seedBase), [homeClub, awayClub, seedBase]);
  const said = useMemo(() => voiceOf(com.id), [com.id]);
  const kits = useMemo(() => matchKits(homeClub, awayClub), [homeClub, awayClub]);

  // the elevens that actually played: the final whistle carries them, and a server-played
  // match may also name them on the result. Anything else is a guess, so it is the last resort.
  const playedXi = useMemo(() => {
    const whistle = data.events.find((e) => e.lineups);
    return { home: whistle?.lineups?.home ?? homeXi, away: whistle?.lineups?.away ?? awayXi };
  }, [data.events, homeXi, awayXi]);
  const [lineups, setLineups] = useState<{ home: Lineup; away: Lineup }>(() => ({
    home: xiLineup(homeClub, playedXi.home) ?? bestLineup(homeClub),
    away: xiLineup(awayClub, playedXi.away) ?? bestLineup(awayClub),
  }));
  useEffect(() => {
    setLineups({
      home: xiLineup(homeClub, playedXi.home) ?? savedLineup(homeClub) ?? bestLineup(homeClub),
      away: xiLineup(awayClub, playedXi.away) ?? savedLineup(awayClub) ?? bestLineup(awayClub),
    });
  }, [homeClub, awayClub, playedXi]);

  // the moments of the match, from the saved data.events
  const moments = useMemo<Moment[]>(() => {
    const list: Moment[] = [];
    let extras = 0;
    data.events.forEach((e, idx) => {
      if (e.type === "goal" && e.team) list.push({ minute: e.minute, kind: "goal", team: e.team, player: e.player, pid: e.playerId, assist: e.assist, pen: !!e.pen });
      else if (e.type === "disallowed" && e.team) list.push({ minute: e.minute, kind: "disallowed", team: e.team, player: e.player, pid: e.playerId });
      else if (e.type === "pen_miss" && e.team) list.push({ minute: e.minute, kind: e.saved ? "save" : "chance", team: e.team, pen: true });
      else if (e.type === "foul" && e.team && e.card) list.push({ minute: e.minute + 0.2, kind: "foul", team: e.team === "home" ? "away" : "home", card: e.card, by: e.player, pid: e.playerId });
      else if (e.type === "sub" && e.team) list.push({ minute: e.minute, kind: "sub", team: e.team, player: e.player, pid: e.playerId, out: e.out, outPid: e.outId });
      else if ((e.type === "chance" || e.type === "save") && extras < 4) {
        extras++;
        list.push({ minute: e.minute, kind: e.type, team: pick(["home", "away"] as const, `${seedBase}|${idx}`) });
      }
    });
    list.push({ minute: 45, kind: "half", team: "home" });
    return list.sort((x, y) => x.minute - y.minute);
  }, [data.events, seedBase]);

  const opts = options();
  // only the manager's own "Instant" setting skips the match. A phone that removes animations
  // (Samsung "Remove animations" or power saving) must still play it, or every match ends at once.
  const reduced = opts?.speed === "instant";
  const fast = opts?.speed === "fast";
  const gap = (ms: number) => (fast ? Math.round(ms * 0.45) : ms);
  const [minute, setMinute] = useState(reduced ? 90 : 0);
  const [cursor, setCursor] = useState(reduced ? moments.length : 0);
  const [varCheck, setVarCheck] = useState<VarCheck | null>(null);
  const [voided, setVoided] = useState(false);
  const [stage, setStage] = useState<"kick" | "run" | "build" | "break" | "result" | "shoot" | "end">(reduced ? "end" : "kick");
  const [skipped, setSkipped] = useState(reduced);
  const [log, setLog] = useState<Said[]>([]);
  const [now, setNow] = useState<Said | null>(null);
  const [voice, setVoice] = useState(Boolean(opts?.voice));
  const minuteRef = useRef(minute);
  const idRef = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const changed = useRef(false);

  const done = skipped || stage === "end";
  const current = moments[cursor];

  // goals shown so far: every goal moment already revealed
  const revealed = done ? moments.length : cursor + (stage === "result" ? 1 : 0);
  const shownMoments = moments.slice(0, revealed).filter((m) => m.kind === "goal");
  const homeGoals = done ? data.homeScore : shownMoments.filter((m) => m.team === "home").length;
  const awayGoals = done ? data.awayScore : shownMoments.filter((m) => m.team === "away").length;
  const goalCount = homeGoals + awayGoals;

  function say(text: string, tone: Said["tone"] = "plain") {
    const entry = { id: ++idRef.current, text, tone };
    setNow(entry);
    setLog((l) => [entry, ...l].slice(0, 12));
  }

  const myIsHome = homeClub === myClub;
  const takerName = useMemo(() => {
    try {
      const id = savedExtras(press?.userId ?? "", myClub).penalty;
      return (squadOf(myClub) ?? []).find((q) => q.id === id)?.name ?? null;
    } catch { return null; }
  }, [press?.userId, myClub]);
  const mineInvolved = homeClub === myClub || awayClub === myClub;

  useEffect(() => {
    if (done || osm) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let ticker: ReturnType<typeof setInterval> | undefined;

    if (stage === "kick") {
      sfx("whistle");
      startCrowd();
      duckMusic(true);
      say(said.kickoff(homeName, awayName, seedBase));
      timers.push(setTimeout(() => setStage("run"), gap(2600)));
    } else if (stage === "run") {
      const target = current ? current.minute : 90;
      ticker = setInterval(() => {
        minuteRef.current = Math.min(target, minuteRef.current + (fast ? 1.2 : 0.45));
        setMinute(minuteRef.current);
        if (minuteRef.current >= target) {
          clearInterval(ticker);
          setStage(current ? "build" : penalties && data.homeScore === data.awayScore ? "shoot" : "end");
        }
      }, 160);
    } else if (stage === "build" && current) {
      // a foul moment belongs to the side of the player who committed it: the commentary talks about the side that was fouled
      const name = (current.kind === "foul" ? current.team !== "home" : current.team === "home") ? homeName : awayName;
      if (current.kind === "half") {
        const h = moments.slice(0, cursor).filter((m) => m.kind === "goal" && m.team === "home").length;
        const a = moments.slice(0, cursor).filter((m) => m.kind === "goal" && m.team === "away").length;
        sfx("whistle");
        say(said.half(h, a, seedBase));
        if (halftime && mineInvolved && !changed.current) {
          timers.push(setTimeout(() => setStage("break"), gap(1800)));
        } else {
          timers.push(setTimeout(() => { setCursor((c) => c + 1); setStage("run"); }, gap(2600)));
        }
      } else {
        if (current.kind === "foul") sfx("foul");
        else { sfx("kick"); setTimeout(() => sfx("chance"), 250); }
        say(current.kind === "foul" ? said.foulBuild(name, `${seedBase}|${cursor}|b`) : current.pen ? said.penBuild(name, `${seedBase}|${cursor}|b`) : said.build(name, current.minute, `${seedBase}|${cursor}|b`));
        // the VAR looks at a few goals, at every penalty and at every red card before the decision comes
        const looks = !fast && ((current.kind === "goal" && (current.pen || pick([true, false, false, false, false, false, false, false], `${seedBase}|${cursor}|var`))) || (current.kind === "foul" && current.card === "red"));
        if (looks) {
          const check: VarCheck = { kind: current.kind === "goal" ? "goal" : "card", pen: current.pen };
          timers.push(setTimeout(() => {
            setVarCheck(check);
            say(pick(["لحظة… الحكم بيراجع اللقطة مع الفار", "الفار بيراجع اللقطة، استنوا القرار", "في مراجعة من الفار… نستنى"], `${seedBase}|${cursor}|vs`));
            timers.push(setTimeout(() => { setVarCheck(null); setStage("result"); }, gap(3000)));
          }, gap(2300)));
        } else {
          timers.push(setTimeout(() => setStage("result"), gap(2300)));
        }
      }
    } else if (stage === "result" && current) {
      // a foul moment belongs to the side of the player who committed it: the commentary talks about the side that was fouled
      const name = (current.kind === "foul" ? current.team !== "home" : current.team === "home") ? homeName : awayName;
      if (current.kind === "disallowed") {
        // the ball is in the net, the crowd goes off, then the VAR takes it away
        const mineTeam = mineInvolved ? (current.team === "home") === myIsHome : null;
        const who = current.player ? ` ${current.player}` : "";
        sfx(mineTeam === false ? "goalAgainst" : "goal");
        say(mineTeam === false ? `جوووون…${who} بيسجل لـ${name}!` : `جوووووون!${who} بيهز الشباك لـ${name}!`, "goal");
        timers.push(setTimeout(() => {
          setVarCheck({ kind: "goal", cancel: true });
          say(pick(["استنوا… الفار بيراجع الهدف!", "الحكم بيشاور بإيده على الفار… في مراجعة!", "لحظة… في شك في الهدف، الفار بيشوف اللقطة"], `${seedBase}|${cursor}|dv`));
          timers.push(setTimeout(() => {
            setVoided(true);
            sfx(mineTeam === false ? "whistle" : "groan");
            say(mineTeam === false
              ? pick(["الفار بيلغي الهدف! تسلل واضح، الحمد لله!", "الهدف اتلغى! الحكم بيرجع بالإشارة… مفيش جون!"], `${seedBase}|${cursor}|dn`)
              : pick(["ياااه! الفار بيلغي الهدف! كان ملعوب تسلل بسنتيمترات!", "لا لا لا! الهدف اتلغى! مفيش جون… ده ظلم!"], `${seedBase}|${cursor}|dn`), "miss");
            timers.push(setTimeout(() => { setVarCheck(null); }, gap(900)));
          }, gap(3000)));
        }, gap(2200)));
        timers.push(setTimeout(() => { setVoided(false); setCursor((c) => c + 1); setStage("run"); }, gap(7600)));
      } else if (current.kind === "goal") {
        const mineScored = mineInvolved ? (current.team === "home") === myIsHome : true;
        sfx(mineScored ? "goal" : "goalAgainst");
        const upTo = moments.slice(0, cursor + 1).filter((m) => m.kind === "goal");
        const h = upTo.filter((m) => m.team === "home").length;
        const a = upTo.filter((m) => m.team === "away").length;
        const scoredMine = mineInvolved ? (current.team === "home") === myIsHome : null;
        say(current.pen ? said.penGoal(name, h, a, scoredMine, `${seedBase}|${cursor}|g`, { player: current.player }) : said.goal(name, h, a, scoredMine, current.minute, `${seedBase}|${cursor}|g`, { player: current.player, assist: current.assist }), "goal");
      } else if (current.kind === "foul") {
        if (current.card) sfx("card");
        say(said.foul(name, current.card ?? false, current.by, `${seedBase}|${cursor}|m`), "miss");
      } else {
        sfx("groan");
        say(current.pen ? said.penMiss(name, current.kind === "save", `${seedBase}|${cursor}|m`) : said.miss(name, current.kind === "save", `${seedBase}|${cursor}|m`), "miss");
      }
      if (current.kind !== "disallowed") timers.push(setTimeout(() => { setCursor((c) => c + 1); setStage("run"); }, gap(current.kind === "goal" ? 3600 : 2800)));
    } else if ((stage as string) === "end") {
      setMinute(90);
    }

    return () => {
      timers.forEach(clearTimeout);
      if (ticker) clearInterval(ticker);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, cursor, done, osm]);

  const myGoals = myIsHome ? data.homeScore : data.awayScore;
  const theirGoals = myIsHome ? data.awayScore : data.homeScore;
  let verdict = myGoals > theirGoals ? "Victory" : myGoals < theirGoals ? "Defeat" : "Draw";
  let line = `${verdict}, ${myGoals}-${theirGoals}`;
  if (penalties && myGoals === theirGoals) {
    const mine = myIsHome ? penalties[0] : penalties[1];
    const theirs = myIsHome ? penalties[1] : penalties[0];
    verdict = mine > theirs ? "Victory" : "Defeat";
    line = `${verdict} on penalties, ${mine}-${theirs} after ${myGoals}-${theirGoals}`;
  }

  // the commentator closes the match
  useEffect(() => {
    if (!done) return;
    const result = !mineInvolved ? null : verdict === "Victory" ? "win" : verdict === "Defeat" ? "lose" : "draw";
    const extra = penalties ? " والماتش اتحسم بركلات الترجيح!" : "";
    sfx("whistleEnd");
    stopCrowd();
    duckMusic(false);
    say(said.full(result, data.homeScore, data.awayScore, seedBase, cup) + extra);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  useEffect(() => () => { stopCrowd(); duckMusic(false); }, []);

  useEffect(() => {
    button.current?.focus();
  }, [done]);

  // optional voice: the browser reads the commentary out loud
  useEffect(() => {
    if (!voice || !now || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(now.text);
    u.lang = "ar-EG";
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  }, [now, voice]);
  useEffect(() => () => { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);

  async function applyHalftime(change: HalftimeChange | null) {
    changed.current = true;
    if (change && halftime) {
      try {
        const revised = await halftime.apply(change, { events: data.events, home_score: data.homeScore, away_score: data.awayScore });
        setData({ events: revised.events, homeScore: revised.home_score, awayScore: revised.away_score });
        say("المدرب غيّر الأسلوب للشوط التاني!");
      } catch {
        /* the match goes on as it was */
      }
    }
    setCursor((c) => c + 1);
    setStage("run");
  }

  function skip() {
    minuteRef.current = 90;
    setMinute(90);
    setCursor(moments.length);
    setSkipped(true);
    setStage("end");
  }

  const onBreak = !done && stage === "break" && !!halftime;
  const goalNow = !done && stage === "result" && current?.kind === "goal";

  // the moment on the pitch, with the man on the ball
  const pitchEvent = useMemo<PitchEvent | null>(() => {
    if (done || !current) return null;
    if (current.kind === "half" || current.kind === "sub") return null;
    if (stage !== "build" && stage !== "result") return null;
    return {
      id: cursor,
      kind: current.kind === "disallowed" ? "goal" : current.kind,
      cancel: current.kind === "disallowed" && voided,
      team: current.kind === "foul" ? (current.team === "home" ? "away" : "home") : current.team,
      stage: stage === "build" ? "build" : "result",
      pen: current.pen,
      card: current.card,
      pid: current.pid ?? current.outPid,
    };
  }, [done, current, stage, cursor, voided]);

  const feedMoments = useMemo(
    () => moments.slice(0, revealed),
    [moments, revealed]
  );

  return (
    <div className={`fx-match bc-match mscr ${goalNow ? "is-goal" : ""} ${done ? "is-done" : ""}`} role="dialog" aria-modal="true" aria-label="Match">
      <div className="fx-match-bg" aria-hidden="true" />
      {OSM_ENTRY && osm && (
        <OsmMatch
          homeClub={homeClub}
          awayClub={awayClub}
          homeScore={data.homeScore}
          awayScore={data.awayScore}
          events={data.events}
          myClub={myClub}
          label={label}
          managers={{ home: homeClub === myClub ? press?.managerName ?? undefined : undefined, away: awayClub === myClub ? press?.managerName ?? undefined : undefined }}
          onClose={() => setOsm(false)}
        />
      )}
      <div className="bc-flash" aria-hidden="true" key={`f${goalCount}`} />
      {onBreak && halftime && (
        <HalftimePanel
          score={`${homeName} ${homeGoals}-${awayGoals} ${awayName}`}
          onApply={(c) => applyHalftime(c)}
          onSkip={() => applyHalftime(null)}
        />
      )}

      <div className="msc-frame">
        {/* the scoreboard: both crests, both names, the score, the minute */}
        <header className="msb">
          <div className="msb-meta">
            <span className="msb-comp">{label ?? "Match"}</span>
            <span className={`msb-state${done ? " is-ft" : ""}`}><i aria-hidden="true" />{done ? "Full time" : "Live"}</span>
          {OSM_ENTRY && (
            <button type="button" className="msb-osm" onClick={() => setOsm(true)}>OSM</button>
          )}
          </div>

          <div className="msb-main">
            <div className="msb-side is-home">
              <span className="msb-crest">{home ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={home.logo} alt="" /> : <b>{homeName.slice(0, 2).toUpperCase()}</b>}</span>
              <span className="msb-id">
                <strong>{homeName}</strong>
                <i className="msb-kit" style={{ background: kits.home }} aria-hidden="true" />
              </span>
            </div>

            <div className="msb-mid">
              <div className="msb-score" key={`s${goalCount}`}>
                <b>{homeGoals}</b>
                <i aria-hidden="true">-</i>
                <b>{awayGoals}</b>
              </div>
              <div className="msb-min">
                <span>{done ? "FT" : `${Math.floor(minute)}'`}</span>
                <i aria-hidden="true"><b style={{ width: `${Math.min(100, (minute / 90) * 100)}%` }} /></i>
              </div>
            </div>

            <div className="msb-side is-away">
              <span className="msb-id">
                <strong>{awayName}</strong>
                <i className="msb-kit" style={{ background: kits.away }} aria-hidden="true" />
              </span>
              <span className="msb-crest">{away ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={away.logo} alt="" /> : <b>{awayName.slice(0, 2).toUpperCase()}</b>}</span>
            </div>
          </div>

          {done && <p className={`msb-verdict is-${verdict.toLowerCase()}`} role="status">{line}</p>}
        </header>

        <div className="msc-body">
          <div className="msc-left">
            <div className="msc-stage">
              {!done && stage === "shoot" && penalties && (
                <Shootout
                  homeClub={homeClub}
                  awayClub={awayClub}
                  homeTakers={takers(lineups.home)}
                  awayTakers={takers(lineups.away)}
                  homeName={homeName}
                  awayName={awayName}
                  homeColor={kits.home}
                  awayColor={kits.away}
                  seed={seedBase}
                  penalties={penalties}
                  fast={fast}
                  myClub={myClub}
                  myTaker={takerName}
                  lines={{
                    build: (t, s) => said.penBuild(t, s),
                    goal: (t, h, a, m, s, w) => said.penGoal(t, h, a, m, s, { player: w }),
                    miss: (t, sv, s) => said.penMiss(t, sv, s),
                  }}
                  say={say}
                  onDone={() => setStage("end")}
                />
              )}

              {stage !== "shoot" && (
                <PitchView
                  check={!done ? varCheck : null}
                  home={{ color: kits.home, formation: lineups.home.formation, players: lineups.home.players }}
                  away={{ color: kits.away, formation: lineups.away.formation, players: lineups.away.players }}
                  seed={seedBase}
                  ev={pitchEvent}
                />
              )}
            </div>

            {/* the commentator, as a lower third under the pitch */}
            <div className="msc-caption">
              <figure className="msc-man">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className={`${now ? "is-talking" : ""} ${now?.tone === "goal" ? "is-goal" : ""}`} src={com.face} alt="" />
                <figcaption lang="ar" dir="rtl">{com.name}</figcaption>
              </figure>
              <div className={`msc-line is-${now?.tone ?? "plain"}`} key={now?.id ?? 0} dir="rtl" lang="ar" role="status">
                {goalNow && <b className="msc-goal" aria-hidden="true">GOAL!</b>}
                <p>{bidi(now?.text ?? "الماتش بيبدأ دلوقتي…")}</p>
              </div>
              <button type="button" className="msc-voice" aria-pressed={voice} onClick={() => setVoice((v) => !v)} title="Read the commentary aloud">
                {voice ? "Voice on" : "Voice off"}
              </button>
            </div>
          </div>

          {/* what is happening, minute by minute */}
          <aside className="msf" aria-label="Match feed">
            <header className="msf-head">
              <span className="msf-title">Match feed</span>
              <span className={`msf-state${done ? " is-ft" : ""}`}><i aria-hidden="true" />{done ? "FT" : "Live"}</span>
            </header>

            <div className="msf-scroll">
              <Feed moments={feedMoments} homeName={homeName} awayName={awayName} homeColor={kits.home} awayColor={kits.away} />

              {done && others.length > 0 && (
                <section className="msf-others" aria-label="Other results">
                  <h3>{othersTitle || "Other results"}</h3>
                  <ul>
                    {others.map((o) => (
                      <li key={o.id}>
                        <span>{clubOf(o.home_club)?.name}</span>
                        <b>
                          {o.home_score} - {o.away_score}
                          {o.pens ? ` (${o.pens})` : ""}
                        </b>
                        <span>{clubOf(o.away_club)?.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <div className="msc-actions">
              {!done ? (
                <button type="button" ref={button} className="msc-skip" onClick={skip}>
                  Skip to full time
                </button>
              ) : (
                <>
                  <button type="button" className="gx-btn is-ghost" onClick={() => setStatsOpen(true)}>Statistics</button>
                  <button type="button" ref={button} className="gx-btn" onClick={onClose}>
                    {closeLabel}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>
      {statsOpen && <MatchStats homeClub={homeClub} awayClub={awayClub} homeScore={data.homeScore} awayScore={data.awayScore} events={data.events} onClose={() => setStatsOpen(false)} />}
    </div>
  );
}
