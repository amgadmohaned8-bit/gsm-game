"use client";

/**
 * Which played rounds this manager has already watched - or waved away.
 *
 * It lives on the device, like the game's other screen options (lib/settings.ts): it decides
 * nothing about a match, it only says whether the prompt should stay quiet. A round he has seen
 * on this device never asks again, and the prompt never lists a backlog: it speaks about the
 * newest round only.
 */

const key = (userId: string, season: string) => `gsm-replay-seen:${userId}:${season}`;

export function seenRounds(userId: string, season: string): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId, season)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

export function isRoundSeen(userId: string, season: string, matchday: number): boolean {
  return seenRounds(userId, season).includes(matchday);
}

/** the round stops asking: he watched it, or he put it away */
export function markRoundSeen(userId: string, season: string, matchday: number) {
  try {
    const seen = new Set(seenRounds(userId, season));
    seen.add(matchday);
    localStorage.setItem(key(userId, season), JSON.stringify([...seen].slice(-80)));
    window.dispatchEvent(new CustomEvent("gsm:replay-seen", { detail: { matchday } }));
  } catch {
    /* a browser that refuses storage simply asks again next time */
  }
}
