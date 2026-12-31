"use client";

import Flag from "@/components/Flag";
import PlayerCutout from "@/components/PlayerCutout";
import { YELLOWS_FOR_BAN } from "@/lib/football/availability";
import { cardTier } from "@/lib/football/cardTier";
import type { Player, Position } from "@/lib/football/squads";

/** who cannot play the next match, as the screen already works it out */
export type CardAbsence = { kind: string; label: string } | null;

/** the colour of the overall: elite, high, mid, low */
function tone(rating: number) {
  return rating >= 85 ? "elite" : rating >= 78 ? "high" : rating >= 70 ? "mid" : "low";
}

/**
 * One player's card: the photo (or his initials when there is none), the overall, his position and
 * his name. The pitch and the substitutes sheet both draw it from here, so the two can never drift.
 */
export default function SquadCard({
  player: p,
  slot,
  small,
  picked,
  captain,
  penalty,
  out,
  yellows,
  onTap,
}: {
  player: Player;
  /** the position of the slot he stands in, when he is on the pitch out of position */
  slot?: Position;
  small?: boolean;
  picked?: boolean;
  captain?: boolean;
  penalty?: boolean;
  out?: CardAbsence;
  yellows?: number;
  onTap: () => void;
}) {
  const off = !!slot && p.position !== slot;
  const y = yellows ?? 0;
  return (
    <button
      type="button"
      data-pos={p.position}
      className={`fc-card t-${tone(p.rating)} m-${cardTier(p.rating)} ${small ? "is-small" : ""} ${picked ? "is-picked" : ""} ${off ? "is-off" : ""} ${out ? "is-out" : ""}`}
      onClick={onTap}
      aria-pressed={picked}
      aria-label={`${p.name}, ${p.position}${off ? ` playing as ${slot}` : ""}, rating ${p.rating}${captain ? ", captain" : ""}${penalty ? ", penalty taker" : ""}${out ? `, out: ${out.label}` : ""}`}
    >
      <span className="fc-photo" aria-hidden="true">
        <PlayerCutout player={p} />
      </span>
      {!out && y === 0 ? null : (
        <span className="fc-flags">
          {out && <i className={`fc-out is-${out.kind}`} title={out.label}>{out.kind === "ban" ? "BAN" : "INJ"}</i>}
          {y > 0 && <i className={`fc-yc ${y >= YELLOWS_FOR_BAN - 1 ? "is-warn" : ""}`} title={`${y} yellow card${y === 1 ? "" : "s"}. Wiped after two matches without another; ${YELLOWS_FOR_BAN} means a ban.`}>{y}</i>}
        </span>
      )}
      <span className="fc-top"><em className="fc-pos">{off ? `${p.position}>${slot}` : p.position}</em></span>
      {(captain || penalty) && (
        <span className="fc-roles">
          {captain && <i className="fc-cap" title="Captain">C</i>}
          {penalty && <i className="fc-pk" title="Penalty taker">P</i>}
        </span>
      )}
      <b className="fc-rate">{p.rating}</b>
      <span className="fc-name"><Flag code={p.nationality} />{p.name}</span>
    </button>
  );
}
