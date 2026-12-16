"use client";

/**
 * The season-end prize money, as the board pays it.
 *
 * Every competition pays the same amount in every league and every season: the
 * top four of the league, the cup winner, the CAF Champions League winner and
 * the Super Cup winner. The card names what the club earned, line by line, and
 * the total that went into the treasury.
 */

import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { formatMoney } from "@/lib/football/finance";
import { prizesForClub, type SeasonPrizes } from "@/lib/football/prizes";
import "./seasonprizes.css";

const nameOf = (id: string) => clubs.find((c) => c.id === id)?.name ?? id;

export default function SeasonPrizesCard({
  season,
  prizes,
  clubId,
  cupLabel,
}: {
  /** the season that just ended, already labelled for the screen */
  season: string;
  prizes: SeasonPrizes;
  clubId: string;
  cupLabel?: string;
}) {
  const mine = prizesForClub(prizes, clubId);
  const others = prizes.lines.filter((line) => line.clubId !== clubId);

  return (
    <section className="sp-card gx-cut" aria-label="Season prize money">
      <header>
        <span>Season prize money</span>
        <time>{season}</time>
      </header>

      <ul className="sp-lines">
        {mine.lines.map((line) => (
          <li key={`${line.competition}-${line.clubId}`}>
            <span>{line.competition === "cup" && cupLabel ? cupLabel : line.label}</span>
            <b>{formatMoney(line.amount)}</b>
          </li>
        ))}
        {mine.lines.length === 0 && (
          <li>
            <span>No prize this season</span>
            <b>{formatMoney(0)}</b>
          </li>
        )}
      </ul>

      <div className="sp-total">
        <span>Credited to your treasury</span>
        <strong>{formatMoney(mine.total)}</strong>
      </div>

      {others.length > 0 && (
        <>
          <p className="sp-note">Also paid this season</p>
          <ul className="sp-others">
            {others.map((line) => (
              <li key={`${line.competition}-${line.clubId}`}>
                <span>{nameOf(line.clubId)}</span>
                <small>{line.label}</small>
                <b>{formatMoney(line.amount)}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="sp-foot">
        Same amounts every season, in every league. Paid once, after the last matchday.
      </p>
    </section>
  );
}
