"use client";

import type { CSSProperties } from "react";
import PlayerCutout from "@/components/PlayerCutout";
import { YELLOWS_FOR_BAN } from "@/lib/football/availability";
import type { Player, Position } from "@/lib/football/squads";

/** who cannot play the next match, as the screen already works it out */
export type CardAbsence = { kind: string; label: string } | null;

/** the metal on the team sheet: gold from 70, silver from 65, bronze under that */
export function sheetMetal(rating: number): "gold" | "silver" | "bronze" {
  return rating >= 70 ? "gold" : rating >= 65 ? "silver" : "bronze";
}

/** a long name keeps what he is called by: everything after the first word */
const shirtName = (name: string) => (name.length <= 11 || !name.includes(" ") ? name : name.slice(name.indexOf(" ") + 1));

/**
 * One player's square card: his picture, the overall, his position and his name, in the metal his
 * rating earns. The pitch, the bench and the substitutes sheet all draw it from here, so they can
 * never drift. It fills the width its parent gives it.
 */
export default function SquadCard({
  player: p,
  slot,
  picked,
  swap,
  captain,
  penalty,
  out,
  yellows,
  delay = 0,
  label,
  onTap,
}: {
  player: Player;
  /** the position of the slot he stands in, when he is on the pitch out of position */
  slot?: Position;
  picked?: boolean;
  /** he can change places with the man who is picked up */
  swap?: boolean;
  captain?: boolean;
  penalty?: boolean;
  out?: CardAbsence;
  yellows?: number;
  /** how long after the screen opens this card lands, in seconds */
  delay?: number;
  /** what the tap does, when it is not the usual picking up */
  label?: string;
  onTap: () => void;
}) {
  const off = !!slot && p.position !== slot;
  const y = yellows ?? 0;
  return (
    <button
      type="button"
      data-pos={p.position}
      className={`sqc is-${sheetMetal(p.rating)}${picked ? " is-picked" : ""}${swap ? " is-swap" : ""}${off ? " is-off" : ""}${out ? " is-out" : ""}`}
      style={{ "--d": `${delay.toFixed(2)}s` } as CSSProperties}
      onClick={onTap}
      aria-pressed={picked}
      aria-label={label ?? `${p.name}, ${p.position}${off ? ` playing as ${slot}` : ""}, rating ${p.rating}${captain ? ", captain" : ""}${penalty ? ", penalty taker" : ""}${out ? `, out: ${out.label}` : ""}`}
    >
      <span className="sqc-body">
        <span className="sqc-foil" aria-hidden="true" />
        <span className="sqc-in">
          <span className="sqc-photo" aria-hidden="true"><PlayerCutout player={p} /></span>
          <span className="sqc-num">
            <b>{p.rating}</b>
            <em>{off ? `${p.position}>${slot}` : p.position}</em>
          </span>
          <span className={`sqc-name${shirtName(p.name).length > 9 ? " is-long" : ""}`}>{shirtName(p.name)}</span>
          <span className="sqc-shine" aria-hidden="true" />
        </span>
        {(captain || penalty) && (
          <span className="sqc-roles">
            {captain && <i title="Captain">C</i>}
            {penalty && <i title="Penalty taker">P</i>}
          </span>
        )}
        {(out || y > 0) && (
          <span className="sqc-flags">
            {out && <i className={`sqc-out is-${out.kind}`} title={out.label}>{out.kind === "ban" ? "BAN" : "INJ"}</i>}
            {y > 0 && <i className={`sqc-yc${y >= YELLOWS_FOR_BAN - 1 ? " is-warn" : ""}`} title={`${y} yellow card${y === 1 ? "" : "s"}. Wiped after two matches without another; ${YELLOWS_FOR_BAN} means a ban.`}>{y}</i>}
          </span>
        )}
        {swap && <span className="sqc-swap" aria-hidden="true">⇄</span>}
      </span>
    </button>
  );
}
