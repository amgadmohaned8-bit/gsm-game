"use client";

import Flag from "@/components/Flag";
import Icon from "@/components/Icon";
import PlayerPhoto from "@/components/PlayerPhoto";
import { allClubs } from "@/lib/football/leagueClubs";
import { playerSeasonStats, type StatsSource } from "@/lib/football/playerStats";
import type { Player } from "@/lib/football/squads";
import { useEffect, useMemo, useRef } from "react";
import "./transfers.css";
import "./player-stats.css";

/**
 * A player's statistics panel: his picture, his overall, and the numbers he has put up this season.
 * Opened from any screen that lists a player. Everything shown is read from what the game records;
 * the statistics it does not record are named at the bottom instead of being shown as a zero.
 */
export default function PlayerStatsPanel({
  player,
  source,
  onClose,
  subtitle,
}: {
  player: Player;
  source: StatsSource;
  onClose: () => void;
  /** a line under the name, when the screen knows something the record does not (a different club, say) */
  subtitle?: string;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const stats = useMemo(() => playerSeasonStats({ id: player.id, position: player.position }, source), [player.id, player.position, source]);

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

  const club = allClubs.find((c) => c.id === player.club)?.name ?? player.club;
  const keeper = player.position === "GK";
  const hasPlayed = stats.played > 0;

  const tiles: { label: string; value: string; sub?: string; tone?: "hot" | "cool" }[] = [
    { label: "Appearances", value: String(stats.played), sub: stats.played ? `${stats.starts} starts` : "not yet" },
    { label: "Goals", value: String(stats.goals), tone: stats.goals > 0 ? "hot" : undefined },
    { label: "Assists", value: String(stats.assists), tone: stats.assists > 0 ? "hot" : undefined },
    { label: "Average rating", value: stats.rating === null ? "—" : stats.rating.toFixed(1), sub: hasPlayed ? "per match" : undefined, tone: "cool" },
    {
      label: "Best rating",
      value: stats.best ? stats.best.rating.toFixed(1) : "—",
      sub: stats.best ? `matchday ${stats.best.matchday} ${stats.best.home ? "v" : "at"} ${stats.best.opponent}` : undefined,
      tone: "cool",
    },
  ];
  if (keeper) {
    tiles.push({ label: "Clean sheets", value: String(stats.cleanSheets ?? 0), tone: (stats.cleanSheets ?? 0) > 0 ? "hot" : undefined });
    tiles.push({ label: "Goals conceded", value: String(stats.conceded ?? 0) });
  }
  tiles.push({ label: "Yellow cards", value: String(stats.yellow) });
  tiles.push({ label: "Red cards", value: String(stats.red) });

  return (
    <div className="tb" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-panel ps-panel gx-cut" role="dialog" aria-modal="true" aria-label={`${player.name}, statistics`}>
        <button ref={close} type="button" className="tb-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={20} />
        </button>

        <header className="ps-head">
          <div className="ps-face">
            <PlayerPhoto player={player} />
            <b className={`ps-ovr ${player.rating >= 85 ? "is-elite" : player.rating >= 78 ? "is-high" : ""}`}>{player.rating}</b>
            <em className="ps-pos">{player.position}</em>
          </div>
          <div className="ps-who">
            <h2><Flag code={player.nationality} />{player.name}</h2>
            <p className="ps-meta">
              {player.position} · {player.age} years{player.nationality ? ` · ${player.nationality}` : ""}
            </p>
            <p className="ps-club">{subtitle ?? club}</p>
          </div>
        </header>

        <p className="ps-season">{stats.season ? `${stats.season} season` : "This season"}</p>

        <div className="ps-grid">
          {tiles.map((t) => (
            <div key={t.label} className={`ps-tile ${t.tone ? `is-${t.tone}` : ""}`}>
              <small>{t.label}</small>
              <b>{t.value}</b>
              {t.sub && <em>{t.sub}</em>}
            </div>
          ))}
        </div>

        {!hasPlayed && (
          <p className="ps-note is-warn">He has not been on the pitch this season yet, so there is nothing to judge him on.</p>
        )}
        {hasPlayed && stats.replayed > 0 && (
          <p className="ps-note">
            {stats.replayed === 1 ? "One of his matches" : `${stats.replayed} of his matches`} had no saved match detail, so {stats.replayed === 1 ? "its" : "their"} numbers are worked out again from the fixture.
          </p>
        )}
        <p className="ps-note">
          Minutes played, shots, passes, tackles and a keeper&apos;s saves are not recorded by the game yet, so they are not shown here.
        </p>
      </div>
    </div>
  );
}
