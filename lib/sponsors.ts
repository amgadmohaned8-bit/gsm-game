// Sponsor deals: four slots, one per stand. A sponsor pays the same rate wherever
// it sits, and its name is painted as white letters across that stand's seat rows.

import type { SupabaseClient } from "@supabase/supabase-js";

export type StandKey = "main" | "north" | "south" | "east";

export type Sponsor = {
  key: string;
  name: string;
  rate: number;
  logo: string;
};

/** The approved rates, per season. */
export const SPONSORS: Sponsor[] = [
  { key: "eand", name: "Etisalat", rate: 1_500_000, logo: "/sponsor-logos/eand.png" },
  { key: "vodafone", name: "Vodafone", rate: 1_000_000, logo: "/sponsor-logos/vodafone.png" },
  { key: "pepsi", name: "Pepsi", rate: 750_000, logo: "/sponsor-logos/pepsi.png" },
  { key: "palmhills", name: "Palm Hills", rate: 500_000, logo: "/sponsor-logos/palmhills.png" },
  { key: "samsung", name: "Samsung", rate: 350_000, logo: "/sponsor-logos/samsung.png" },
  { key: "oppo", name: "OPPO", rate: 250_000, logo: "/sponsor-logos/oppo.png" },
];

export const STANDS: { key: StandKey; label: string }[] = [
  { key: "main", label: "Main stand" },
  { key: "north", label: "North stand" },
  { key: "south", label: "South stand" },
  { key: "east", label: "East stand" },
];

export type Slots = Record<StandKey, string | null>;

export const EMPTY_SLOTS: Slots = { main: null, north: null, south: null, east: null };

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
  try {
    localStorage.setItem(key, JSON.stringify(slots));
  } catch {
    /* a device with storage turned off just keeps the deal for this visit */
  }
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
  writeLocal(key, slots);
  try {
    await client.from("manager_prefs").upsert(
      { user_id: userId, k: key, v: JSON.stringify(slots), ts: Date.now() },
      { onConflict: "user_id,k" }
    );
  } catch {
    /* without the table the deal still stands on this device */
  }
}
