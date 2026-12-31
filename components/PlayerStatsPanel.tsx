"use client";

import Icon from "@/components/Icon";
import PlayerCutout from "@/components/PlayerCutout";
import { clubBlockColor } from "@/lib/football/crestColors";
import { playerSeasonStats, type StatsSource } from "@/lib/football/playerStats";
import type { Player } from "@/lib/football/squads";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import "./transfers.css";
import "./player-stats.css";

export type ProfileAction = { label: string; onClick: () => void; disabled?: boolean; title?: string };

/** the three-letter country the profile prints */
const NATION: Record<string, string> = {
  EG: "EGY", MA: "MAR", TN: "TUN", DZ: "ALG", SD: "SDN", ML: "MLI", NG: "NGA", SN: "SEN", GH: "GHA", CI: "CIV",
  CM: "CMR", ZA: "RSA", BR: "BRA", AR: "ARG", UY: "URU", CO: "COL", FR: "FRA", ES: "ESP", IT: "ITA", DE: "GER",
  PT: "POR", NL: "NED", BE: "BEL", HR: "CRO", RS: "SRB", PL: "POL", NO: "NOR", SE: "SWE", DK: "DEN", CH: "SUI",
};

/**
 * A player's profile: the man on his club's colour, three facts about him, this season's four numbers
 * and what can be done with him. A still screen: nothing animates.
 */
export default function PlayerStatsPanel({
  player,
  source,
  onClose,
  actions = [],
}: {
  player: Player;
  source: StatsSource;
  onClose: () => void;
  /** what can be done with him from here; the first is the gold one */
  actions?: ProfileAction[];
}) {
  const close = useRef<HTMLButtonElement>(null);
  // the club he plays for now: the matches the game has no lineup for are counted for this club, not the league
  const stats = useMemo(
    () => playerSeasonStats({ id: player.id, position: player.position }, { ...source, clubId: source.clubId ?? player.club }),
    [player.id, player.position, source]
  );

  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const keeper = player.position === "GK";
  const rating = stats.rating === null ? "—" : stats.rating.toFixed(1);
  const season: { value: string; label: string; good?: boolean }[] = [
    { value: String(stats.played), label: "Matches" },
    ...(keeper
      ? [
          { value: stats.played ? String(stats.cleanSheets ?? 0) : "—", label: "Clean sheets" },
          { value: stats.played ? String(stats.conceded ?? 0) : "—", label: "Conceded" },
        ]
      : [
          { value: String(stats.goals), label: "Goals" },
          { value: String(stats.assists), label: "Assists" },
        ]),
    { value: rating, label: "Rating", good: stats.rating !== null },
  ];

  const words = player.name.trim().split(/\s+/);
  const first = words.length > 1 ? words[0] : "";
  const last = words.length > 1 ? words.slice(1).join(" ") : words[0];
  const facts = [
    { value: String(player.age), label: "Age" },
    { value: player.number === null ? "—" : `#${player.number}`, label: "Shirt" },
    { value: player.nationality ? (NATION[player.nationality] ?? player.nationality) : "—", label: "Nation" },
  ];

  return (
    <div className="tb ps-veil" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ps-panel" role="dialog" aria-modal="true" aria-label={`${player.name}, profile`} style={{ "--kit": clubBlockColor(player.club) } as CSSProperties}>
        <header className="ps-hero">
          {player.number !== null && <span className="ps-ghost" aria-hidden="true">{player.number}</span>}
          <div className="ps-face" aria-hidden="true">
            <PlayerCutout player={player} />
          </div>
          <button ref={close} type="button" className="ps-back" onClick={onClose} aria-label="Back">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <p className="ps-ovr"><b>{player.rating}</b><small>{player.position}</small></p>
          <div className="ps-who">
            {first && <small>{first}</small>}
            <h2>{last}</h2>
          </div>
        </header>

        <div className="ps-body">
          <ul className="ps-tiles">
            {facts.map((f) => (
              <li key={f.label}><b>{f.value}</b><small>{f.label}</small></li>
            ))}
          </ul>

          <section className="ps-season">
            <h3>This season</h3>
            <ul>
              {season.map((n) => (
                <li key={n.label}><b className={n.good ? "is-good" : undefined}>{n.value}</b><small>{n.label}</small></li>
              ))}
            </ul>
          </section>

          {actions.length > 0 && (
            <div className="ps-actions">
              {actions.map((a) => (
                <button key={a.label} type="button" onClick={a.onClick} disabled={a.disabled} title={a.title}>{a.label}</button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
