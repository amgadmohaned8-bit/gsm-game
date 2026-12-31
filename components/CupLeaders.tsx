"use client";

/**
 * The cup's three numbers, under the bracket: top scorer, most assists, and the team that scored
 * the most. Three rows and nothing else - it is a small panel, not a statistics screen.
 *
 * Every number comes from lib/football/cupStats.ts, which counts the events a tie saved. When no
 * tie has recorded its events yet the panel says so in a sentence instead of showing empty rows.
 */
import type { CupStats } from "@/lib/football/cupStats";
import { allClubs } from "@/lib/football/leagueClubs";

const clubName = (id: string) => allClubs.find((c) => c.id === id)?.name ?? id;
const clubLogo = (id: string) => allClubs.find((c) => c.id === id)?.logo;

export default function CupLeaders({ stats, emptyNote }: { stats: CupStats; emptyNote: string }) {
  const row = (label: string, name: string, club: string, value: number, extra: string) => (
    /* the club row's name IS the club, so it is not printed a second time underneath it */
    <li key={label} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: "1px solid rgba(255,255,255,.08)" }}>
      <span style={{ minWidth: 96, fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", opacity: 0.6 }}>{label}</span>
      {clubLogo(club) && <img src={clubLogo(club)} alt="" width={18} height={18} style={{ objectFit: "contain" }} />}
      <span style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: "block", fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</strong>
        <small style={{ opacity: 0.6, fontSize: 11 }}>
          {name === clubName(club) ? extra : `${clubName(club)}${extra ? ` · ${extra}` : ""}`}
        </small>
      </span>
      <b style={{ fontSize: 18 }}>{value}</b>
    </li>
  );

  return (
    <section
      aria-label="Cup leaders"
      style={{ margin: "18px 0 8px", padding: "12px 14px", borderRadius: 14, background: "rgba(12,18,32,.55)", border: "1px solid rgba(255,255,255,.08)" }}
    >
      <h3 style={{ margin: "0 0 4px", fontSize: 12, letterSpacing: ".12em", textTransform: "uppercase", opacity: 0.7 }}>The cup so far</h3>
      {stats.counted === 0 ? (
        <p style={{ margin: "6px 0 2px", fontSize: 12, opacity: 0.7 }}>{emptyNote}</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {stats.scorer && row("Top scorer", stats.scorer.name, stats.scorer.club, stats.scorer.value, stats.scorer.extra)}
          {stats.assists && row("Most assists", stats.assists.name, stats.assists.club, stats.assists.value, stats.assists.extra)}
          {stats.bestAttack && row("Most goals", clubName(stats.bestAttack.club), stats.bestAttack.club, stats.bestAttack.goals, `${stats.bestAttack.played} ties`)}
        </ul>
      )}
    </section>
  );
}
