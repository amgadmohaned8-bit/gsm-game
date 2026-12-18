"use client";

// The Sponsors screen: the stadium with four slots, one per stand.
// Portrait stacks it; from phone landscape up, the stadium sits left and the
// cards sit right, the same as the approved mockups.

import { useMemo, useState } from "react";
import SponsorStands from "@/components/SponsorStands";
import Icon from "@/components/Icon";
import {
  EMPTY_SLOTS,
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
  activeSlot,
  anim,
  onSlot,
  onPick,
  onContinue,
  onBack,
}: Props) {
  const [stadiumReady, setStadiumReady] = useState(false);
  const activeStand = STANDS[activeSlot]?.key ?? "main";
  const active = sponsorOf(slots[activeStand]);
  const income = useMemo(() => totalIncome(slots), [slots]);
  const filled = STANDS.filter((s) => slots[s.key]).length;

  return (
    <div className="sp-stage">
      <div className="sp-band">
        <SponsorStands slots={slots} anim={anim} onReady={() => setStadiumReady(true)} />
        <div className={"sp-placeholder" + (stadiumReady ? " gone" : "")} aria-hidden={stadiumReady}>
          <span className="sp-pitch" />
          <span className="sp-loading">Loading the stadium</span>
        </div>
        <button className="sp-back" onClick={onBack} aria-label="Back to the menu">
          <Icon name="chevron-left" size={18} />
        </button>
        <div className="sp-tag">Your stadium</div>

      </div>

        <div className="sp-rail" role="group" aria-label="Sponsors">
          <div className="sp-h1">Sponsors</div>
          <div className="sp-slots">
            {STANDS.map((s, i) => (
              <button
                key={s.key}
                className={"sp-pill" + (i === activeSlot ? " on" : "")}
                onClick={() => onSlot(i)}
                aria-label={s.label}
                aria-pressed={i === activeSlot}
              >
                {i + 1}
              </button>
            ))}
          </div>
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
                <span className="sp-tile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sp.logo} alt="" />
                </span>
                <span className="sp-meta">
                  <span className="sp-nm">{sp.name}</span>
                  <span className="sp-rate">{formatMoney(sp.rate)}</span>
                </span>
                <span className="sp-chk">{chosen ? "✓" : usedElsewhere ? "•" : ""}</span>
              </button>
            );
          })}
        </div>

      <div className="sp-body">
        <p className="sp-cap">
          Pick a stand, pick a sponsor. Its name is painted into that stand&rsquo;s seats.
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
            <span className="sp-srate">{active ? `${formatMoney(active.rate)} per season` : "Choose one on the right"}</span>
            <span className="sp-swhere">
              {active ? `Painted in the ${STANDS[activeSlot].label.toLowerCase()}` : STANDS[activeSlot].label}
            </span>
          </span>
        </div>

        <p className="sp-note">Paid per season. You can change the sponsor between seasons.</p>

        <div className="sp-slotsum">
          {STANDS.map((s) => {
            const sp = sponsorOf(slots[s.key]);
            return (
              <div className="sp-row" key={s.key}>
                <span className="sp-st">{s.label}</span>
                <span className={"sp-sv" + (sp ? "" : " em")}>
                  {sp ? `${sp.name} · ${formatMoney(sp.rate)}` : "Empty"}
                </span>
              </div>
            );
          })}
          <div className="sp-sfoot">
            <span className="sp-st">Season sponsor income</span>
            <b>{formatMoney(income)}</b>
          </div>
        </div>

        <button className="sp-cta" onClick={onContinue}>
          {filled ? "Continue" : "Continue without a sponsor"}
        </button>
      </div>
    </div>
  );
}

export { EMPTY_SLOTS };
