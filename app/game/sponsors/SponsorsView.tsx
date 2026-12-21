"use client";

// The Sponsors screen: the stadium full width and unobstructed at the top, then
// everything else down the page - nothing floats over the view.

import { useEffect, useMemo, useRef, useState } from "react";
import SponsorStands from "@/components/SponsorStands";
import Icon from "@/components/Icon";
import {
  SPONSORS,
  STANDS,
  formatMoney,
  sponsorOf,
  totalIncome,
  type Slots,
  type StandKey,
} from "@/lib/sponsors";
import "./sponsors.css";

type Props = {
  clubName: string;
  season: string;
  slots: Slots;
  committed: Slots;
  onConfirm: () => void;
  activeSlot: number;
  anim: { stand: StandKey; tick: number; mode?: "pick" | "focus" } | null;
  onSlot: (index: number) => void;
  onPick: (key: string) => void;
  onContinue: () => void;
  onBack: () => void;
};

export default function SponsorsView({
  clubName,
  season,
  slots,
  committed,
  onConfirm,
  activeSlot,
  anim,
  onSlot,
  onPick,
  onContinue,
  onBack,
}: Props) {
  const [stadiumReady, setStadiumReady] = useState(false);
  const band = useRef<HTMLDivElement>(null);
  /* "Loading the stadium" is only true until the stadium is there. The scene says so itself,
     but a resize can leave the word up while the bowl is already drawn, so the band is watched
     too: the first canvas in it means the screen is live. */
  useEffect(() => {
    const el = band.current;
    if (!el) return;
    const look = () => { if (el.querySelector("canvas")) setStadiumReady(true); };
    look();
    if (typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(look);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  const activeStand = STANDS[activeSlot]?.key ?? "main";
  const active = sponsorOf(slots[activeStand]);
  const income = useMemo(() => totalIncome(slots), [slots]);
  const filled = STANDS.filter((s) => slots[s.key]).length;
  // nothing committed yet is not a confirmation: before a first choice the screen used to say
  // "Confirmed" with an empty club and 0 a win, which is a state the club has never been in
  const committedCount = STANDS.filter((s) => committed[s.key]).length;
  const pending = committedCount === 0 || STANDS.some((s) => slots[s.key] !== committed[s.key]);

  return (
    <div className="sp-stage">
      <div className="sp-band" ref={band}>
        <SponsorStands slots={slots} anim={anim} onReady={() => setStadiumReady(true)} />
        <div className={"sp-placeholder" + (stadiumReady ? " gone" : "")} aria-hidden={stadiumReady}>
          <span className="sp-pitch" />
          <span className="sp-loading">Loading the stadium</span>
        </div>
        <button className="sp-back" onClick={onBack} aria-label="Back to the menu">
          <Icon name="chevron-left" size={18} />
        </button>
        <div className="sp-tag">
          {clubName} · {season}
        </div>
      </div>

      <div className="sp-body">
        <p className="sp-cap">
          Pick a stand, pick a sponsor. That stand&rsquo;s seats take the sponsor&rsquo;s colour and its mark.
        </p>

        <div className="sp-sum">
          <span className="sp-tile big">
            {active ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={active.logo} alt="" />
            ) : (
              <span className="sp-empty-tile" />
            )}
          </span>
          <span className="sp-smeta">
            <span className="sp-snm">{active ? active.name : "No sponsor yet"}</span>
            <span className="sp-srate">{active ? `${formatMoney(active.rate)} per win` : "Choose one below"}</span>
            <span className="sp-swhere">
              {active ? `Painted in the ${STANDS[activeSlot].label.toLowerCase()}` : STANDS[activeSlot].label}
            </span>
          </span>
        </div>

        <div className="sp-slotpick">
          <span className="sp-label">Stand</span>
          <div className="sp-slots">
            {STANDS.map((s, i) => (
              <button
                key={s.key}
                className={"sp-pill" + (i === activeSlot ? " on" : "")}
                onClick={() => onSlot(i)}
                aria-pressed={i === activeSlot}
              >
                {s.label.replace(" stand", "")}
              </button>
            ))}
          </div>
        </div>

        <div className="sp-list">
          {SPONSORS.map((sp) => {
            const chosen = active?.key === sp.key;
            const usedElsewhere = STANDS.some((s) => s.key !== activeStand && slots[s.key] === sp.key);
            return (
              <button
                key={sp.key}
                className={"sp-card" + (chosen ? " sel" : "") + (usedElsewhere ? " used" : "")}
                onClick={() => onPick(sp.key)}
                aria-pressed={chosen}
              >
                <span className="sp-tile" style={{ background: sp.seat }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sp.logo} alt="" style={{ filter: sp.invert ? "brightness(0) invert(1)" : "none" }} />
                </span>
                <span className="sp-meta">
                  <span className="sp-nm">{sp.name}</span>
                  <span className="sp-rate">{formatMoney(sp.rate)} per win</span>
                </span>
                <span className="sp-chk">{chosen ? "✓" : usedElsewhere ? "in use" : ""}</span>
              </button>
            );
          })}
        </div>

        <p className="sp-note">Each sponsor pays its rate for every win. You can change the sponsor between seasons.</p>

        <div className="sp-slotsum">
          {STANDS.map((s) => {
            const sp = sponsorOf(slots[s.key]);
            return (
              <div className="sp-row" key={s.key}>
                <span className="sp-st">
                  <span className="sp-dot" style={{ background: sp ? sp.seat : "transparent" }} />
                  {s.label}
                </span>
                <span className={"sp-sv" + (sp ? "" : " em")}>
                  {sp ? `${sp.name} · ${formatMoney(sp.rate)}` : "Empty"}
                </span>
              </div>
            );
          })}
          <div className="sp-sfoot">
            <span className="sp-st">Sponsor income per win</span>
            <b>{formatMoney(income)}</b>
          </div>
        </div>

      </div>

      <div className={"sp-confirm" + (pending ? " pending" : " done")}>
          <div className="sp-confirm-info">
            <span className="sp-confirm-title">
              {filled} of 4 stands set
              {pending ? "" : filled ? " · confirmed" : ""}
            </span>
            <span className="sp-confirm-sub">
              {pending
                ? "One confirm saves all four stands."
                : filled
                ? "These are the sponsors this club wears this season."
                : "Pick a sponsor for any stand, then confirm."}
            </span>
          </div>
          {pending ? (
            <button className="sp-cta" onClick={onConfirm} disabled={!filled}>
              Confirm all four · {formatMoney(income)}
            </button>
          ) : (
            <button className="sp-cta done" onClick={onContinue}>
              <span className="sp-tick">✓</span> Confirmed · {formatMoney(income)}
            </button>
          )}
      </div>
    </div>
  );
}
