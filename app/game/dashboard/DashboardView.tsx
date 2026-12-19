"use client";

import Icon from "@/components/Icon";
import { fm } from "@/components/BankModals";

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

function Row({ r, rank, mine }: { r: ZdRow; rank: number; mine: boolean }) {
  return (
    <div className={`zd-row${mine ? " is-me" : ""}`}>
      <span className="zd-bar" aria-hidden="true" />
      <span className="zd-rk">{rank}</span>
      <span className="zd-cr">{r.logo ? <img src={r.logo} alt="" /> : null}</span>
      <span className="zd-nm">{r.name}</span>
      <span className="zd-pl">{r.played}</span>
      <span className="zd-pt">{r.points}</span>
    </div>
  );
}

function Team({ side, onClub }: { side: ZdSide; onClub?: (id: string) => void }) {
  const inner = (
    <>
      <span className="zd-tile">{side.logo ? <img src={side.logo} alt="" /> : null}</span>
      <strong>{side.name}</strong>
      <i className="zd-rule" aria-hidden="true" />
    </>
  );
  if (side.id && onClub) {
    return (
      <button type="button" className="zd-team zd-team-btn" onClick={() => onClub(side.id as string)} aria-label={`Open ${side.name}`}>
        {inner}
      </button>
    );
  }
  return <div className="zd-team">{inner}</div>;
}

export default function DashboardView(p: ZdViewProps) {
  const m = p.match;

  return (
    <>
      <header className="zd-top">
        <button
          type="button"
          className="zd-ico"
          onClick={p.onMenu}
          aria-label="Open game menu"
          aria-expanded={p.menuOpen}
          aria-controls="dx-drawer"
        >
          <Icon name="menu" size={22} />
        </button>
        <button type="button" className="zd-ico" onClick={p.onBack} aria-label="Back">
          <Icon name="chevron-left" size={22} />
        </button>
        <span className="zd-crest">{p.clubLogo ? <img src={p.clubLogo} alt="" /> : null}</span>
        <div className="zd-id">
          <small>{p.leagueName}{p.season ? ` · ${p.season}` : ""}</small>
          <strong>{p.clubName}</strong>
        </div>
        <span className="zd-grow" />
        <span className="zd-md">
          <i aria-hidden="true" />
          <small>{p.pillLabel}</small>
          <b>{p.pillValue}</b>
        </span>
        <span className="zd-md zd-bal" title="Club balance">
          <i aria-hidden="true" />
          <small>Balance</small>
          <b>{p.balance === null ? "—" : fm(Math.round((p.balance / 1_000_000) * 10) / 10)}</b>
        </span>
      </header>

      <div className="zd-body">
        <section className="zd-card zd-match" aria-label="Next match">
          <span className="zd-lights" aria-hidden="true" />
          <span className="zd-veil" aria-hidden="true" />
          <span className="zd-beam" aria-hidden="true" />

          <div className="zd-m-in">
            <div className="zd-mtop">
              <span className="zd-caps">
                {m.comp}
                {m.venue ? <><span className="zd-dot"> • </span>{m.venue}</> : null}
              </span>
              <em>{m.live ? "Next up" : "Pre-season"}</em>
            </div>

            <div className={`zd-mmid${m.away ? "" : " is-single"}`}>
              <Team side={m.home} onClub={p.onClub} />
              <div className="zd-ko">
                <b className={m.time ? undefined : "is-small"}>{m.time ?? "TBC"}</b>
                {m.countdown ? (
                  <span className="zd-cd">
                    <i aria-hidden="true" />
                    {/* on a narrow phone the label is dropped and the time alone sits between the crests */}
                    <span className="zd-cd-lbl">KICK-OFF IN</span> <b>{m.countdown}</b>
                  </span>
                ) : null}
                {m.day ? <small>{m.day}</small> : null}
              </div>
              {m.away ? <Team side={m.away} onClub={p.onClub} /> : null}
            </div>

            <div className="zd-actions">
              <button
                type="button"
                className={`zd-cta${p.playLocked ? " is-locked" : ""}`}
                onClick={p.onPlay}
                disabled={p.playLocked}
                aria-disabled={p.playLocked || undefined}
              >
                <span className="zd-sheen" aria-hidden="true" />
                <span className="zd-glare" aria-hidden="true" />
                <span className="zd-lbl">{p.playLocked ? "LOCKED UNTIL KICKOFF" : "PLAY MATCH"}</span>
              </button>
              <div className="zd-sub">
                <button type="button" onClick={p.onTactics}>TACTICS</button>
                <button type="button" onClick={p.onSquad}>SQUAD</button>
              </div>
            </div>
          </div>
        </section>

        <div className="zd-right">
          <button type="button" className="zd-card zd-table" onClick={p.onLeague} aria-label="Open the league table">
            <div className="zd-thead">
              <span>#</span>
              <span />
              <span>CLUB</span>
              <span>P</span>
              <span>PTS</span>
            </div>
            <div className="zd-rows">
              {p.rows.map((r, i) => (
                <Row key={r.clubId} r={r} rank={i + 1} mine={r.clubId === p.myClubId} />
              ))}
              {p.meOutside && p.me ? (
                <>
                  <span className="zd-split" aria-hidden="true" />
                  <Row r={p.me} rank={p.myRank ?? 0} mine />
                </>
              ) : null}
            </div>
          </button>

          <div className="zd-bottom">
            <button type="button" className="zd-card zd-squad" onClick={p.onSquad} aria-label="Open the squad">
              <span className="zd-ring">
                <b>{p.squadRating || "—"}</b>
              </span>
              <span className="zd-sq-txt">
                <small>SQUAD</small>
                <b>{p.formWord}</b>
              </span>
            </button>

            <button
              type="button"
              className="zd-card zd-pres"
              onClick={p.onPresident}
              aria-haspopup="dialog"
              aria-label={`Talk to ${p.president}, the ${p.clubName} president`}
            >
              <span className="zd-face"><img src="/images/president-static.webp" alt="" /></span>
              <span className="zd-pr-txt">
                <small>PRESIDENT</small>
                <b className="zd-ar">{chant(p.nextOpponent)[0]}</b>
                <b className="zd-ar">{chant(p.nextOpponent)[1]}</b>
              </span>
              <span className="zd-chev" aria-hidden="true"><Icon name="chevron-right" size={20} /></span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
