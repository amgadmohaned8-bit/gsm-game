"use client";

import Flag from "@/components/Flag";
import PlayerPhoto from "@/components/PlayerPhoto";
import type { PlayerSeasonStats } from "@/lib/football/playerStats";
import type { Player, Position } from "@/lib/football/squads";
import type { ReactNode } from "react";

export type SquadGroup = { key: Position; label: string };

const GROUPS: SquadGroup[] = [
  { key: "GK", label: "Goalkeepers" },
  { key: "DF", label: "Defenders" },
  { key: "MF", label: "Midfielders" },
  { key: "FW", label: "Forwards" },
];

type Props = {
  squad: Player[];
  /** this season's numbers, worked out once for the whole list */
  stats: Map<string, PlayerSeasonStats>;
  /** a row opens the player's statistics */
  onOpen: (player: Player) => void;
  value: (player: Player) => string;
  /** the way out of the club - sell, offer, or nothing */
  action: (player: Player) => ReactNode;
  groups?: SquadGroup[];
};

/** The squad as one flat table: a band per position, one header for the numbers, a hairline
 *  between players. On a phone a row keeps every column and folds into two lines - who he is
 *  on the first, his season under the header on the second - rather than scrolling sideways. */
export default function SquadTable({ squad, stats, onOpen, value, action, groups = GROUPS }: Props) {
  return (
    <section className="cl-table gx-cut" aria-label="Squad">
      {groups.map((g) => {
        const list = squad.filter((p) => p.position === g.key);
        if (!list.length) return null;
        const keeper = g.key === "GK";
        const heads: [string, string][] = keeper
          ? [["apps", "Apps"], ["goals", "Conceded"], ["ast", "CS"], ["cards", "Cards"], ["avg", "Avg"]]
          : [["apps", "Apps"], ["goals", "Goals"], ["ast", "Ast"], ["cards", "Cards"], ["avg", "Avg"]];
        return (
          <div className="cl-block" key={g.key}>
            <h2 className="cl-band">
              {g.label}
              <span>{list.length} {list.length === 1 ? "player" : "players"}</span>
            </h2>

            <div className="cl-head" aria-hidden="true">
              <span className="cl-h-face" />
              <span className="cl-h-name">Player</span>
              {heads.map(([key, label]) => <span key={key} className={`cl-h-num cl-h-${key}`}>{label}</span>)}
              <span className="cl-h-val">Value</span>
              <span className="cl-h-gap" />
              <span className="cl-h-act" />
            </div>

            <ul className="cl-rows">
              {list.map((p) => {
                const st = stats.get(p.id);
                const avg = st?.rating ? st.rating.toFixed(1) : "—";
                // a keeper with no recorded appearance has not kept a clean sheet and has not conceded:
                // the two zeros are the absence of a record, so the row shows a dash instead of a number
                const blank = !st?.played;
                const cells: [string, string][] = keeper
                  ? [["apps", String(st?.played ?? 0)], ["goals", blank ? "—" : String(st?.conceded ?? 0)], ["ast", blank ? "—" : String(st?.cleanSheets ?? 0)], ["cards", ""], ["avg", avg]]
                  : [["apps", String(st?.played ?? 0)], ["goals", String(st?.goals ?? 0)], ["ast", String(st?.assists ?? 0)], ["cards", ""], ["avg", avg]];
                return (
                  <li key={p.id}>
                    <div
                      className="cl-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpen(p)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(p); } }}
                    >
                      <span className="cl-face">
                        <span className="cl-face-img" aria-hidden="true"><PlayerPhoto player={p} /></span>
                        <span
                          className={`cl-ovr ${p.rating >= 85 ? "is-elite" : p.rating >= 78 ? "is-high" : ""}`}
                          aria-label={`${p.rating} overall`}
                        >{p.rating}</span>
                      </span>
                      <span className="cl-id">
                        <strong>{p.name}</strong>
                        <small><Flag code={p.nationality} />{p.position} · {p.age}</small>
                      </span>
                      <span className="cl-nums">
                        {cells.map(([key, num]) => (
                          <span key={key} className={`cl-cell is-${key}`}>
                            {/* the label rides in the cell: on a phone the header row is gone and
                                each number says what it is */}
                            <small>{heads.find(([k]) => k === key)?.[1] ?? key}</small>
                            {key === "cards" ? (
                              <span className="cl-cards" title={`${st?.yellow ?? 0} yellow, ${st?.red ?? 0} red this season`}>
                                <i className="is-y">{st?.yellow ?? 0}</i>
                                <i className="is-r">{st?.red ?? 0}</i>
                              </span>
                            ) : (
                              <b>{num}</b>
                            )}
                          </span>
                        ))}
                      </span>
                      <span className="cl-val">{value(p)}</span>
                      <span className="cl-gap" />
                      <span className="cl-act">{action(p)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
