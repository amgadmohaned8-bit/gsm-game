// @ts-nocheck
// Sponsor deals: four slots, one per stand. A sponsor pays the same rate wherever
// it sits, and its name is painted as white letters across that stand's seat rows.
// The rate is paid for every win, not for the season.

import type { SupabaseClient } from "@supabase/supabase-js";

export type StandKey = "main" | "north" | "south" | "east";

export type Sponsor = {
  key: string;
  name: string;
  rate: number;
  logo: string;
  /** the brand's own colour: the chosen stand's seats take it */
  seat: string;
  /** the mark on those seats: white on a dark brand, ink on a light one */
  ink: string;
  /** a mark drawn on transparency needs turning white to sit on its own colour */
  invert: boolean;
};

/** The approved rates, paid on every win. */
export const SPONSORS: Sponsor[] = [
  { key: "eand", name: "Etisalat", rate: 1_500_000, logo: "/sponsor-logos/eand.png", seat: "#c8102e", ink: "#ffffff", invert: true },
  { key: "vodafone", name: "Vodafone", rate: 1_000_000, logo: "/sponsor-logos/vodafone.png", seat: "#e60000", ink: "#ffffff", invert: true },
  { key: "pepsi", name: "Pepsi", rate: 750_000, logo: "/sponsor-logos/pepsi.png", seat: "#0b4ea2", ink: "#ffffff", invert: false },
  { key: "palmhills", name: "Palm Hills", rate: 500_000, logo: "/sponsor-logos/palmhills.png", seat: "#0f6b3f", ink: "#ffffff", invert: true },
  { key: "samsung", name: "Samsung", rate: 350_000, logo: "/sponsor-logos/samsung.png", seat: "#1428a0", ink: "#ffffff", invert: true },
  { key: "oppo", name: "OPPO", rate: 250_000, logo: "/sponsor-logos/oppo.png", seat: "#0f8a44", ink: "#ffffff", invert: true },
];

export const STANDS: { key: StandKey; label: string }[] = [
  { key: "main", label: "Main stand" },
  { key: "north", label: "North stand" },
  { key: "south", label: "South stand" },
  { key: "east", label: "East stand" },
];

export type Slots = Record<StandKey, string | null>;

export const EMPTY_SLOTS: Slots = { main: null, north: null, south: null, east: null };

/**
 * A deal pays for the matches played after it was made, never for the ones
 * already behind the club. A deal saved before this date (the ones made while
 * the screen was being built) counts from the next match played after it.
 */
export const DEALS_COUNT_FROM = "2026-12-19T00:55:00+02:00";

type StoredSlots = Slots & { since?: string };

/** The moment this set of deals starts paying, as an ISO string. */
export function dealsSince(slots: Slots): string {
  return (slots as StoredSlots).since ?? DEALS_COUNT_FROM;
}

export const sponsorOf = (key: string | null) => (key ? SPONSORS.find((s) => s.key === key) ?? null : null);

export function totalIncome(slots: Slots): number {
  return STANDS.reduce((sum, s) => sum + (sponsorOf(slots[s.key])?.rate ?? 0), 0);
}

export function formatMoney(value: number): string {
  return "€" + Math.round(value).toLocaleString("en-GB");
}

/** A manager can run more than one club, so a deal belongs to a club in a season. */
const keyOf = (club: string, season: string) => `gsm-sponsors:${club}:${season}`;

function readLocal(key: string): Slots | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Slots>;
    return { ...EMPTY_SLOTS, ...parsed };
  } catch {
    return null;
  }
}

function writeLocal(key: string, slots: Slots) {
  const stamped = { ...slots, since: dealsSince(slots) };
  try {
    localStorage.setItem(key, JSON.stringify(stamped));
  } catch {
    /* a device with storage turned off just keeps the deal for this visit */
  }
}

/**
 * The deals this device already knows, read at once and without a request.
 * Screens that show money use it so the balance can include the sponsor money
 * on the first paint; the sponsors screen writes the database copy.
 */
export function dealsOnDevice(club: string, season: string): Slots {
  return readLocal(keyOf(club, season)) ?? EMPTY_SLOTS;
}

/**
 * The deals this manager made for this club this season. The device copy answers
 * at once; the database copy is what follows him to another phone.
 */
export async function loadSlots(
  client: SupabaseClient,
  userId: string,
  club: string,
  season: string
): Promise<Slots> {
  const key = keyOf(club, season);
  const local = readLocal(key);
  try {
    const { data, error } = await client.from("manager_prefs").select("v").eq("user_id", userId).eq("k", key).maybeSingle();
    if (error || !data?.v) return local ?? EMPTY_SLOTS;
    const parsed = JSON.parse(data.v as string) as Partial<Slots>;
    const remote = { ...EMPTY_SLOTS, ...parsed };
    writeLocal(key, remote);
    return remote;
  } catch {
    return local ?? EMPTY_SLOTS;
  }
}

/** Saves on the device and in the database. The device copy is what the screen redraws from. */
export async function saveSlots(
  client: SupabaseClient,
  userId: string,
  club: string,
  season: string,
  slots: Slots
): Promise<void> {
  const key = keyOf(club, season);
  // the deals start paying from the next match: the moment they were saved rides with them
  const stamped = { ...slots, since: new Date().toISOString() };
  writeLocal(key, stamped);
  try {
    await client.from("manager_prefs").upsert(
      { user_id: userId, k: key, v: JSON.stringify(stamped), ts: Date.now() },
      { onConflict: "user_id,k" }
    );
  } catch {
    /* without the table the deal still stands on this device */
  }
}
