"use client";

import { useState } from "react";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import "./friendlies-board.css";

export type PlayedSlot = {
  home: string;
  away: string;
  homeLogo?: string;
  awayLogo?: string;
  hs: number;
  as: number;
  outcome: "win" | "draw" | "loss";
  oppManager?: string | null;
  hasEvents: boolean;
};

export type Slot = { n: number; played?: PlayedSlot };

export type Opponent = {
  id: string;
  name: string;
  logo?: string;
  tier: string;
  rating: number;
  /** how far his squad is from yours, in rating points */
  diff: number;
  friend?: string;
};

type Props = {
  clubName: string;
  crest?: string;
  squadRating: number;
  /** the formation he fields, when it is known */
  xi?: string;
  seasonText?: string;
  /** the round these friendlies belong to: they are played before this matchday */
  beforeMatchday: number | null;
  /** the match they wait for when it is not a league matchday (a cup tie): shown instead */
  beforeLabel?: string | null;
  slots: Slot[];
  played: number;
  total: number;
  /** clubs still free this round: nearest to your squad first */
  opponents: Opponent[];
  busy: boolean;
  error?: string;
  /** shown beside the error when the fix for it is the Lineups screen */
  onLineups?: () => void;
  /** set when the round is closed: the season is over, or every slot is used */
  closed?: string | null;
  onBack: () => void;
  onPlay: (id: string) => void;
  onStats: (slot: PlayedSlot) => void;
};

const outcomeWord = { win: "Win", draw: "Draw", loss: "Loss" } as const;
const subOf = (o: Opponent) => (o.friend ? `Friend · ${o.friend}` : o.tier);

/**
 * Friendly night, as it looks: the round's five scoreboards, the clubs nearest
 * to your squad on the rail under them, and one tap to put a club on a slot.
 */
export default function FriendliesBoard({
  clubName, crest, squadRating, seasonText, beforeMatchday, beforeLabel, slots, played, total, opponents,
  busy, error, onLineups, closed, onBack, onPlay, onStats,
}: Props) {
  const [picking, setPicking] = useState(false);

  const openSlot = slots.find((s) => !s.played);
  /* His club on the left of every scoreboard, so a result reads the same way every time.
     The opponent's name comes from the club when no manager name is known: "vs Friend"
     told him nothing. */
  const view = (p: PlayedSlot) => {
    const mineHome = p.home === clubName;
    return mineHome
      ? { leftLogo: p.homeLogo, rightLogo: p.awayLogo, leftScore: p.hs, rightScore: p.as, opponent: p.away }
      : { leftLogo: p.awayLogo, rightLogo: p.homeLogo, leftScore: p.as, rightScore: p.hs, opponent: p.home };
  };

  const canPlay = !closed && !!openSlot && !busy;
  const rail = opponents.slice(0, 7);

  function pick(id: string) {
    if (!canPlay) return;
    setPicking(false);
    onPlay(id);
  }

  return (
    <main className="fmb">
      <div className="fmb-bg" aria-hidden="true" />

      <header className="fmb-top">
        <GameMenu />
        <button type="button" className="fmb-back" onClick={onBack} aria-label="Go back">
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="fmb-id">
          <span className="fmb-kicker">
            Friendly night{beforeLabel ? ` · before the ${beforeLabel}` : beforeMatchday !== null ? ` · before matchday ${beforeMatchday}` : ""}
          </span>
          <h1 className="fmb-title">Friendlies</h1>
        </div>
        {seasonText ? <span className="fmb-season">{seasonText}</span> : null}
      </header>

      <div className="fmb-main">
        <aside className="fmb-side" aria-label="Your club">
          <div className="fmb-side-id">
            <span className="fmb-plate">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {crest && <img className="fmb-crest" src={crest} alt="" />}
            </span>
            <div className="fmb-side-who">
              <span className="fmb-side-kicker">Your side</span>
              <strong className="fmb-side-name">{clubName}</strong>
            </div>
          </div>
          <dl className="fmb-side-stats">
            <div>
              <dt>Squad</dt>
              <dd>{squadRating}</dd>
            </div>
            <div>
              <dt>Played</dt>
              <dd>{played}<small>/{total}</small></dd>
            </div>
          </dl>
          <div className="fmb-dots" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <i key={i} className={i < played ? "is-on" : ""} />
            ))}
          </div>
        </aside>

        <section className="fmb-slots" aria-label="This round's friendly matches">
            {slots.map((slot) => (
              <div key={slot.n} className={`fmb-slot ${slot.played ? "is-done" : "is-open"}`}>
                <span className="fmb-slot-n">Slot {slot.n}</span>
                {slot.played ? (
                  <button
                    type="button"
                    className="fmb-slot-body"
                    onClick={() => onStats(slot.played!)}
                    disabled={!slot.played.hasEvents}
                    aria-label={`Match details, ${slot.played.home} ${slot.played.hs} ${slot.played.as} ${slot.played.away}`}
                  >
                    {(() => {
                      const v = view(slot.played!);
                      return (
                        <>
                          <span className="fmb-versus">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {v.leftLogo && <img src={v.leftLogo} alt="" />}
                            <b>{v.leftScore}<i>–</i>{v.rightScore}</b>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {v.rightLogo && <img src={v.rightLogo} alt="" />}
                          </span>
                          <span className={`fmb-out is-${slot.played.outcome}`}>{outcomeWord[slot.played.outcome]}</span>
                          <small className="fmb-slot-who">vs {slot.played.oppManager && !/^friend$/i.test(slot.played.oppManager.trim()) ? slot.played.oppManager : v.opponent}</small>
                        </>
                      );
                    })()}
                  </button>
                ) : (
                  <button type="button" className="fmb-slot-body" onClick={() => canPlay && setPicking(true)} disabled={!canPlay} aria-label={`Fill friendly slot ${slot.n}`}>
                    <span className="fmb-plus" aria-hidden="true">+</span>
                    <b className="fmb-slot-cta">Open slot</b>
                    <small className="fmb-slot-who">{closed ? "Closed" : "Pick a club"}</small>
                  </button>
                )}
              </div>
            ))}
          </section>

        <section className="fmb-rail" aria-label="Clubs near you">
            <header className="fmb-rail-head">
              <span className="fmb-rail-title">Clubs near you</span>
              <span className="fmb-rail-hint">{closed ? "Round closed" : "Tap a club to play it"}</span>
              <button type="button" className="fmb-rail-all" onClick={() => setPicking(true)} disabled={!canPlay}>
                All clubs
              </button>
            </header>
            <ul className="fmb-rail-list">
              {rail.map((o, i) => (
                <li key={o.id}>
                  <button type="button" className={`fmb-card ${i === 0 ? "is-best" : ""} ${o.friend ? "is-pal" : ""}`} onClick={() => pick(o.id)} disabled={!canPlay}>
                    <span className="fmb-card-plate">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {o.logo && <img src={o.logo} alt="" />}
                    </span>
                    <strong className="fmb-card-name">{o.name}</strong>
                    {/* the gold badge sat on top of the club's name and its B was cut off, so the
                        card read "REST": the best club is named in the line under its name instead */}
                    <small className="fmb-card-sub">{i === 0 ? `Best · ${subOf(o)}` : subOf(o)}</small>
                    {/* the strength on its own: a +1 or a -2 beside it read as if the
                        number were a guess that needed correcting */}
                    <span className="fmb-card-num">{o.rating}</span>
                    {/* a closed round used to leave seven Play buttons on screen that did nothing */}
                    <span className={`fmb-card-go ${canPlay ? "" : "is-off"}`}>{busy ? "…" : canPlay ? "Play" : closed ? "Closed" : "No slot"}</span>
                  </button>
                </li>
              ))}
              {rail.length === 0 && <li className="fmb-none">No club left to play this round.</li>}
            </ul>
        </section>
      </div>

      {error ? (
        <p className="fmb-error" role="alert">
          {error}
          {onLineups ? (
            <button type="button" className="fmb-error-go" onClick={onLineups}>
              Lineups
            </button>
          ) : null}
        </p>
      ) : null}

      <footer className="fmb-foot">
        {closed ? <p className="fmb-closed">{closed}</p> : null}
        <p className="fmb-legend">
          <i className="is-win" /> win <i className="is-draw" /> draw <i className="is-loss" /> loss
          <span>{busy ? "Warming up..." : "No money, no table change, nothing carries over"}</span>
        </p>
      </footer>

      {picking && (
        <div className="fmb-sheet-bg" onClick={() => setPicking(false)}>
          <section className="fmb-sheet" role="dialog" aria-label="Choose an opponent" onClick={(e) => e.stopPropagation()}>
            <header>
              <div>
                <span className="fmb-sheet-kicker">Slot {openSlot?.n ?? total}</span>
                <h2>Choose an opponent</h2>
              </div>
              <button type="button" className="fmb-x" onClick={() => setPicking(false)} aria-label="Close">×</button>
            </header>
            <p className="fmb-sheet-note">Closest to your squad first. A friend's club is marked, and the club of your next league match is never here.</p>
            <ul className="fmb-list">
              {opponents.map((o) => (
                <li key={o.id}>
                  <button type="button" className={`fmb-row ${o.friend ? "is-pal" : ""}`} onClick={() => pick(o.id)} disabled={busy}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {o.logo ? <img src={o.logo} alt="" /> : <span className="fmb-row-blank" />}
                    <span className="fmb-row-who">
                      <strong>{o.name}</strong>
                      <small>
                        {o.friend ? `Friend: ${o.friend}` : o.tier}
                        <i className="fmb-row-diff">{o.diff === 0 ? "level" : o.diff > 0 ? `+${o.diff}` : `${o.diff}`}</i>
                      </small>
                    </span>
                    <span className="fmb-row-rating">{o.rating}</span>
                    <span className="fmb-row-go">Play</span>
                  </button>
                </li>
              ))}
              {opponents.length === 0 && <li className="fmb-none">No club left to play this round.</li>}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
      }
