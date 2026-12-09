import type { Player } from "@/lib/football/squads";

/**
 * A drawn portrait for a player who has no photograph yet.
 * The face is built from the player's id, so the same player always wears the same
 * face and no two players in a squad share one. The shirt takes the club's colours
 * from --kit and --kit-2, which the lineup page sets on its root element.
 */

const SKIN = ["#f2cdac", "#e6b78f", "#cf9569", "#b07a4f", "#8d5c37", "#6d4526"];
const HAIR = ["#171310", "#241a12", "#33241a", "#422d1d", "#0e0c0b"];

/** a stable 32-bit hash of the player id */
function seedOf(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export default function PlayerPortrait({ player, className = "" }: { player: Pick<Player, "id" | "name">; className?: string }) {
  const h = seedOf(player.id || player.name);
  const skin = SKIN[h % SKIN.length];
  const hairColour = HAIR[(h >>> 3) % HAIR.length];
  const cut = (h >>> 7) % 4;

  const hairFill = { fill: hairColour };
  const hair =
    cut === 0 ? (
      <path d="M17.8 27.5c0-11.4 6-16.6 14.2-16.6s14.2 5.2 14.2 16.6c0-7-5.2-10.6-14.2-10.6S17.8 20.5 17.8 27.5Z" {...hairFill} />
    ) : cut === 1 ? (
      <path d="M17.4 27c0-11 6.2-16.2 14.6-16.2S46.6 16 46.6 27c0-3.2-1.4-5.6-1.4-5.6-2.6 3.2-7.2 4.8-13.2 4.8s-10.6-1.6-13.2-4.8c0 0-1.4 2.4-1.4 5.6Z" {...hairFill} />
    ) : cut === 2 ? (
      <g {...hairFill}>
        <circle cx="22" cy="18.6" r="4.7" /><circle cx="28.2" cy="14.6" r="5" /><circle cx="34.6" cy="14.4" r="5" />
        <circle cx="40.6" cy="18.2" r="4.7" /><circle cx="42.6" cy="23.6" r="4.1" /><circle cx="21" cy="23.6" r="4.1" />
      </g>
    ) : (
      <path d="M18 26.4c0-10.4 5.8-15.6 14-15.6s14 5.2 14 15.6c0-2.6-.8-4.6-.8-4.6-3.8 1.6-8 2.2-13.2 2.2s-9.4-.6-13.2-2.2c0 0-.8 2-.8 4.6Z" {...hairFill} />
    );

  return (
    <svg className={`pp ${className}`} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" fill="#0d131f" />
      <circle cx="32" cy="26" r="21" fill="var(--kit, #a50044)" opacity=".34" />
      <g transform="translate(32 33) scale(1.22) translate(-32 -33)">
        <path d="M4 64c2.6-13 12.4-19.4 28-19.4S57.4 51 60 64Z" fill="var(--kit, #a50044)" />
        <path d="M26.6 44.4c1.6 2.4 4 3.6 5.4 3.6s3.8-1.2 5.4-3.6l4.2 2.2C39 51.2 25 51.2 22.4 46.6Z" fill="var(--kit-2, #004d98)" />
        <path d="M25.4 33.6h13.2v9.2c0 3.8-13.2 3.8-13.2 0Z" fill={skin} opacity=".7" />
        <ellipse cx="32" cy="27.4" rx="12.4" ry="13.8" fill={skin} />
        <path d="M32 13.6c-7 0-12.4 5-12.4 13.8 0 2.4.4 4.6 1 6.4-.6-2.6-.6-5 0-7 2.2 2 6.4 3 11.4 3s9.2-1 11.4-3c.6 2 .6 4.4 0 7 .6-1.8 1-4 1-6.4 0-8.8-5.4-13.8-12.4-13.8Z" fill="#000" opacity=".14" />
        <ellipse cx="19.4" cy="29" rx="2" ry="2.9" fill={skin} opacity=".85" />
        <ellipse cx="44.6" cy="29" rx="2" ry="2.9" fill={skin} opacity=".85" />
        {hair}
        <path d="M24.6 25.4c1.4-.9 3-.9 4.4 0M35 25.4c1.4-.9 3-.9 4.4 0" stroke="#3a2418" strokeWidth="1.5" fill="none" strokeLinecap="round" opacity=".75" />
        <ellipse cx="27" cy="28.4" rx="1.35" ry="1.6" fill="#20160f" />
        <ellipse cx="37" cy="28.4" rx="1.35" ry="1.6" fill="#20160f" />
        <path d="M32 30.6v3.4" stroke="#8a5238" strokeWidth="1.2" strokeLinecap="round" opacity=".5" />
        <path d="M29.6 36.4c1.6 1.1 3.2 1.1 4.8 0" stroke="#7d4a32" strokeWidth="1.4" fill="none" strokeLinecap="round" opacity=".6" />
        <path d="M44 20c-2.4-3.4-7-5.4-12-5.4" stroke="#fff" strokeWidth="1.6" fill="none" opacity=".16" strokeLinecap="round" />
      </g>
    </svg>
  );
}
