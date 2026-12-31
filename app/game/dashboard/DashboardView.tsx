"use client";

import Icon from "@/components/Icon";
import { fm } from "@/components/BankModals";
import { clubBlockStyle } from "@/lib/football/crestColors";
import type { CSSProperties } from "react";
import "./dashboard-night.css";

/** one line of the league table */
export type ZdRow = {
  clubId: string;
  name: string;
  logo: string;
  played: number;
  points: number;
};

export type ZdSide = { name: string; logo?: string; id?: string };

export type ZdMatch = {
  /** "Egyptian Premier League" or "League Cup" */
  comp: string;
  venue: string | null;
  home: ZdSide;
  away: ZdSide | null;
  /** the kick-off clock in the manager's timezone, "19:00" */
  time: string | null;
  /** "SAT 12 DEC" */
  day: string | null;
  /** "20H 26M", or null once it has kicked off */
  countdown: string | null;
  /** a fixture is waiting: false in pre-season or after the last matchday */
  live: boolean;
};

export type ZdViewProps = {
  clubName: string;
  clubLogo: string;
  leagueName: string;
  season: string;
  /** "Matchday" / "League Cup" / "Season" */
  pillLabel: string;
  /** "16" */
  pillValue: string;
  match: ZdMatch;
  /** the top of the table */
  rows: ZdRow[];
  /** the manager's club, so his row can be picked out of rows */
  myClubId: string;
  /** the manager's own row, when it is not in rows */
  me: ZdRow | null;
  meOutside: boolean;
  myRank: number | null;
  squadRating: number;
  /** the club balance, in millions, from the same source the Bank page reads */
  balance: number | null;
  formWord: string;
  /** the last results, oldest first: "W", "D" or "L" */
  form: string[];
  president: string;
  /** the club of the next match, so the president's chant names it */
  nextOpponent?: string | null;
  menuOpen: boolean;
  onMenu: () => void;
  onBack: () => void;
  onPlay: () => void;
  /** the next match has not kicked off yet: the button is a label, not a way in */
  playLocked?: boolean;
  onTactics: () => void;
  onSquad: () => void;
  onLeague: () => void;
  onClub: (id: string) => void;
  onPresident: () => void;
};

/** the president's line on his card: a chant about the next match, naming the club actually next */
const chant = (opponent?: string | null) => ["عايزين التلات نقاط", opponent ? `من ماتش ${opponent}` : "من الماتش الجاي"];

/** "2D 04H 09M" / "3H 20M" / "12M 05S" as the cells of the countdown board */
const CELL: Record<string, string> = { D: "days", H: "hours", M: "min", S: "sec" };
const cells = (left: string) => [...left.matchAll(/(\d+)([DHMS])/g)].map((x) => ({ value: x[1].padStart(2, "0"), label: CELL[x[2]] }));

function Crest({ side, onClub }: { side: ZdSide; onClub: (id: string) => void }) {
  const colour = side.id ? clubBlockStyle(side.id).color : "#3a4466";
  return (
    <button type="button" className="mn-team" style={{ "--c": colour } as CSSProperties} disabled={!side.id} onClick={() => side.id && onClub(side.id)} aria-label={`Open ${side.name}`}>
      <span className="mn-halo">{side.logo ? <img src={side.logo} alt="" /> : null}</span>
      <strong>{side.name}</strong>
    </button>
  );
}

export default function DashboardView(p: ZdViewProps) {
  const m = p.match;
  const myIndex = p.rows.findIndex((r) => r.clubId === p.myClubId);
  /* the first three; a manager further down takes the third line, with his real place */
  const inTop = myIndex >= 0 && myIndex < 3;
  const lines = p.rows.slice(0, inTop ? 3 : 2).map((r, i) => ({ r, rank: i + 1 }));
  const mine = myIndex >= 0 ? p.rows[myIndex] : p.me;
  if (!inTop && mine) lines.push({ r: mine, rank: p.myRank ?? myIndex + 1 });
  const side = (s: ZdSide | null | undefined) => (s?.id ? clubBlockStyle(s.id).color : "#3a4466");
  const [line1, line2] = chant(p.nextOpponent);

  return (
    <>
      <div className="mn-scene" aria-hidden="true" style={{ "--home": side(m.home), "--away": side(m.away) } as CSSProperties} />

      <header className="mn-top">
        <button type="button" className="mn-ico" onClick={p.onMenu} aria-label="Open game menu" aria-expanded={p.menuOpen} aria-controls="dx-drawer">
          <Icon name="menu" size={22} />
        </button>
        <button type="button" className="mn-ico" onClick={p.onBack} aria-label="Back">
          <Icon name="chevron-left" size={22} />
        </button>
        <span className="mn-crest">{p.clubLogo ? <img src={p.clubLogo} alt="" /> : null}</span>
        <div className="mn-id">
          <h1>{p.clubName}</h1>
          <small>{p.leagueName}{p.season ? ` · ${p.season}` : ""}</small>
        </div>
        <span className="mn-chip"><small>{p.pillLabel}</small><b>{p.pillValue}</b></span>
        <span className="mn-chip is-gold" title="Club balance"><small>Balance</small><b>{p.balance === null ? "—" : fm(Math.round((p.balance / 1_000_000) * 10) / 10)}</b></span>
      </header>

      <section className="mn-match" aria-label="Next match">
        <Crest side={m.home} onClub={p.onClub} />
        <div className="mn-mid">
          <small className="mn-kicker">{m.live ? "Next match" : "Pre-season"}</small>
          <b className="mn-vs">VS</b>
          {m.countdown ? (
            <div className="mn-clock" role="timer" aria-label={`Kick-off in ${m.countdown}`}>
              {cells(m.countdown).map((c) => (
                <span key={c.label}><b>{c.value}</b><small>{c.label}</small></span>
              ))}
            </div>
          ) : m.live ? (
            <b className="mn-time">{m.time ?? "TBC"}</b>
          ) : null}
          <p>{[m.venue ?? m.comp, m.countdown ? m.time : null, m.day].filter(Boolean).join(" · ")}</p>
        </div>
        {m.away ? <Crest side={m.away} onClub={p.onClub} /> : null}
      </section>

      <div className="mn-actions">
        <button type="button" className="mn-side" onClick={p.onTactics}>Tactics</button>
        <button type="button" className={`mn-play${p.playLocked ? " is-locked" : ""}`} onClick={p.onPlay} disabled={p.playLocked}>
          {p.playLocked ? "Locked until kickoff" : "Play match"}
        </button>
        <button type="button" className="mn-side" onClick={p.onSquad}>Squad</button>
      </div>

      <div className="mn-dock">
        <button type="button" className="mn-card mn-table" onClick={p.onLeague} aria-label="Open the league table">
          {lines.map(({ r, rank }) => (
            <span key={r.clubId} className={r.clubId === p.myClubId ? "is-me" : undefined}>
              <i>{rank}</i>
              {r.logo ? <img src={r.logo} alt="" /> : <img alt="" />}
              <em>{r.name}</em>
              <b>{r.points}</b>
            </span>
          ))}
        </button>

        <button type="button" className="mn-card mn-squad" onClick={p.onSquad} aria-label="Open the squad">
          <span><b>{p.squadRating || "—"}</b><small>Squad · {p.formWord}</small></span>
          {p.form.length > 0 && (
            <span className="mn-form" aria-label={`Last results: ${p.form.join(", ")}`}>
              {p.form.slice(-5).map((f, i) => (
                <i key={i} className={`is-${f.toLowerCase()}`}>{f}</i>
              ))}
            </span>
          )}
        </button>

        <button type="button" className="mn-card mn-pres" onClick={p.onPresident} aria-haspopup="dialog" aria-label={`Talk to ${p.president}, the ${p.clubName} president`}>
          <img src="/images/president-static.webp" alt="" />
          <span>
            <small>President</small>
            <b dir="rtl" lang="ar">{line1} {line2}</b>
          </span>
        </button>
      </div>
    </>
  );
}
