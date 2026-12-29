/**
 * The rules of a room message, with nothing else in them.
 *
 * The screen and the test both read this file, so what the composer allows is exactly what the
 * test proves: a body is trimmed, one space between words, no markup, at most 300 characters.
 * supabase/083 keeps the same rules at the table, so a client that skips this file still cannot
 * store anything else.
 */

/** the longest message the room accepts, in characters (083 holds the same limit) */
export const MAX_BODY = 300;

/** one match of the room's season: a comment hangs on this, not on a row that could change */
export type FixtureRef = { season: string; matchday: number; home_club: string; away_club: string };

/** a row of public.room_messages, as the page reads it */
export type ChatRow = {
  id: string;
  user_id: string;
  body: string;
  season: string | null;
  matchday: number | null;
  home_club: string | null;
  away_club: string | null;
  created_at: string;
};

/**
 * What is stored for what he typed.
 *
 * Angle brackets go (the game prints a message as text; the table refuses them too), a newline or
 * a tab becomes one space so a message stays one line in the thread, and the result is trimmed and
 * cut to the limit. Typing nothing but spaces gives an empty body, which cannot be sent.
 */
export function cleanBody(raw: string): string {
  return String(raw ?? "")
    .replace(/[<>]/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BODY)
    .trim();
}

/** Whether the composer can send what is in it. */
export function canSend(raw: string): boolean {
  const body = cleanBody(raw);
  return body.length > 0 && body.length <= MAX_BODY;
}

/** The identity of a fixture in the stream: two comments on the same match carry the same key. */
export function fixtureKey(fixture: FixtureRef | null | undefined): string {
  if (!fixture) return "";
  return `${fixture.season}|${fixture.matchday}|${fixture.home_club}|${fixture.away_club}`;
}

/** The fixture a message comments on, or null when it is plain room chat. */
export function rowFixture(row: Pick<ChatRow, "season" | "matchday" | "home_club" | "away_club">): FixtureRef | null {
  if (!row.season || row.matchday === null || row.matchday === undefined || !row.home_club || !row.away_club) return null;
  return { season: row.season, matchday: row.matchday, home_club: row.home_club, away_club: row.away_club };
}

const at = (iso: string) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * The messages he has not read: everything after his mark that another manager wrote.
 * His own messages are never "new", and with no mark yet everything is new (a first visit).
 */
export function unreadRows<T extends { user_id: string; created_at: string }>(rows: T[], me: string, mark: string | null): T[] {
  const from = mark ? at(mark) : -1;
  return rows.filter((r) => r.user_id !== me && at(r.created_at) > from);
}

/** How many messages the room holds that he has not read, for the dot on the menu. */
export function unreadCount(rows: { user_id: string; created_at: string }[], me: string, mark: string | null): number {
  return unreadRows(rows, me, mark).length;
}

/** The id of the first unread message: the thread draws the "new" line above it. */
export function firstUnreadId(rows: ChatRow[], me: string, mark: string | null): string | null {
  return unreadRows(rows, me, mark)[0]?.id ?? null;
}

/** The newest time in a page of messages, which is what the read mark is moved to. */
export function newestAt(rows: { created_at: string }[]): string | null {
  let newest: string | null = null;
  for (const r of rows) if (newest === null || at(r.created_at) > at(newest)) newest = r.created_at;
  return newest;
}

const DAY = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long" });

/** The heading over a day of messages: today, yesterday, or the date. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return "النهاردة";
  if (days === 1) return "امبارح";
  return DAY.format(d);
}

/** The clock on a message, in his own time. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}

/** The day a message belongs to, so the thread can group them. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
