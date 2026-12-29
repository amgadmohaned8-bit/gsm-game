/**
 * Which stands a capture run has to make, in order.
 *
 * Kept apart from `lib/stadiumCapture.ts` so the rule can be read and tested without a browser:
 * the capture module imports the app's Supabase client and mounts a 3D scene, neither of which
 * runs in a plain node test.
 *
 * The round already has a picture for most clubs most of the time. A stand that is stored is
 * never rendered again - that is what makes a second visit to the screen free - so the run is
 * only ever the stands the server says are still missing.
 */

export type PlannedStand = { id: string; need: unknown };

/** The stands to render now: the ones the round is missing, at most `max`, in the room's order. */
export function planStands<T extends PlannedStand>(clubs: readonly T[], max: number): T[] {
  const limit = Number.isFinite(max) ? Math.max(1, Math.floor(max)) : 1;
  return clubs.filter((club) => !!club.need).slice(0, limit);
}
