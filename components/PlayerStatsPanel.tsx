"use client";

import Flag from "@/components/Flag";
import Icon from "@/components/Icon";
import PlayerPhoto from "@/components/PlayerPhoto";
import { allClubs } from "@/lib/football/leagueClubs";
import { formatMoney } from "@/lib/football/finance";
import { playerSeasonStats, type StatsSource } from "@/lib/football/playerStats";
import { marketValue, type Player } from "@/lib/football/squads";
import { potentialOf, roomToGrow } from "@/lib/football/development";
import { useEffect, useMemo, useRef } from "react";
import "./transfers.css";
import "./player-stats.css";

/**
 * A player's statistics panel: his picture, his overall, and what he has done this season.
 * Opened from any screen that lists a player: his record this season, what he is worth, and what can
 * be done with him. The statistics it does not keep are left out rather than explained away.
 */
export default function PlayerStatsPanel({
  player,
  source,
  onClose,
  subtitle,
  action,
}: {
  player: Player;
  source: StatsSource;
  onClose: () => void;
  /** a line under the name, when the screen knows something the record does not (a different club, say) */
  subtitle?: string;
  /** what can be done with him from here: sell him, or bid for him */
  action?: { label: string; note?: string; onClick: () => void; disabled?: boolean; title?: string };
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

  const club = allClubs.find((c) => c.id === player.club);
  const keeper = player.position === "GK";
  const hasPlayed = stats.played > 0;
  /** some of this club's matches cannot speak for a player: no lineup saved, or one rebuilt with the game's own eleven */
  const gap = stats.unrecorded > 0 || stats.rebuilt > 0;

  /** the three that lead. For a keeper goals and assists are the same zero on every keeper, so his
   *  clean sheets and the goals he has conceded lead instead and his goals drop into the list below. */
  const lead = keeper
    ? [
        // a keeper with no recorded appearance has kept no clean sheet and conceded nothing on record:
        // the tiles say so with a dash rather than a pair of zeros that read like a season
        { value: hasPlayed ? String(stats.cleanSheets ?? 0) : "—", label: "Clean sheets" },
        { value: hasPlayed ? String(stats.conceded ?? 0) : "—", label: "Goals conceded" },
        { value: stats.rating === null ? "—" : stats.rating.toFixed(1), label: "Avg rating" },
      ]
    : [
        { value: String(stats.goals), label: "Goals" },
        { value: String(stats.assists), label: "Assists" },
        { value: stats.rating === null ? "—" : stats.rating.toFixed(1), label: "Avg rating" },
      ];

  /** the supporting numbers, in the order they matter */
  const facts: { label: string; value: string; sub?: string }[] = [
    { label: "Appearances", value: String(stats.played), sub: stats.played ? `${stats.starts} starts` : stats.unrecorded || stats.rebuilt ? "not complete" : "not yet" },
    {
      label: "Best rating",
      value: stats.best ? stats.best.rating.toFixed(1) : "—",
      sub: stats.best ? `matchday ${stats.best.matchday} ${stats.best.home ? "v" : "at"} ${stats.best.opponent}` : undefined,
    },
  ];
  if (keeper) {
    facts.push({ label: "Goals", value: String(stats.goals) });
    facts.push({ label: "Assists", value: String(stats.assists) });
  }
  facts.push({ label: "Market value", value: formatMoney(marketValue(player) * 1_000_000) });
  facts.push({ label: "Yellow cards", value: String(stats.yellow) });
  facts.push({ label: "Red cards", value: String(stats.red) });

  return (
    <div className="tb ps-veil" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-panel ps-panel gx-cut" role="dialog" aria-modal="true" aria-label={`${player.name}, statistics`}>
        <button ref={close} type="button" className="tb-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={20} />
        </button>

        <header className="ps-head">
          <div className="ps-face">
            <PlayerPhoto player={player} />
            <em className="ps-pos">{player.position}</em>
          </div>
          <div className="ps-who">
            <h2><Flag code={player.nationality} />{player.name}</h2>
            <p className="ps-meta">{player.age} years{player.nationality ? ` · ${player.nationality}` : ""}</p>
            <p className="ps-club">{club?.logo && <img src={club.logo} alt="" />}{subtitle ?? club?.name ?? player.club}</p>
          </div>
          {/* overall and potential are one column, so the ceiling always sits under the rating */}
          <div className="ps-ratings">
            <p className="ps-ovr"><small>Overall</small><b className={player.rating >= 85 ? "is-elite" : player.rating >= 78 ? "is-high" : ""}>{player.rating}</b></p>
            <p className={`ps-pot${roomToGrow(player) <= 0 ? " is-full" : ""}`} title="The ceiling training can take him to"><small>Potential</small><b>{potentialOf(player)}</b></p>
          </div>
        </header>

        <p className="ps-season">{stats.season ? `${stats.season} season` : "This season"}</p>

        <ul className="ps-lead" aria-label="Season totals">
          {lead.map((l) => (
            <li key={l.label}><b>{l.value}</b><small>{l.label}</small></li>
          ))}
        </ul>

        <dl className="ps-facts">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}{f.sub && <small>{f.sub}</small>}</dd>
            </div>
          ))}
        </dl>

        {!hasPlayed && gap && (
          <p className="ps-note is-warn">Some of this club&apos;s matches have no saved lineup, so they are not counted for him.</p>
        )}
        {!hasPlayed && !gap && <p className="ps-note is-warn">He has not been on the pitch this season yet, so there is nothing to judge him on.</p>}
        {hasPlayed && stats.replayed > 0 && (
          <p className="ps-note">
            {stats.replayed === 1 ? "One of his matches" : `${stats.replayed} of his matches`} had no saved match detail, so {stats.replayed === 1 ? "its" : "their"} numbers are worked out again from the fixture.
          </p>
        )}

        {action && (
          <button type="button" className="ps-action gx-cut" onClick={action.onClick} disabled={action.disabled} title={action.title}>
            {action.label}
            {action.note && <small>{action.note}</small>}
          </button>
        )}

        {hasPlayed && stats.rating === null && (
          <p className="ps-note">Only the eleven that start are given a match rating, so he has none yet.</p>
        )}
      </div>
    </div>
  );
}
