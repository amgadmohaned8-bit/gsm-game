/**
 * What a data load should do to the screen it is feeding.
 *
 * A quiet load is the refresh a screen asks for after it has already saved something. The screen
 * must stay where it is, and a failure there is NOT a failure to load: the manager's change went
 * through, so nothing on screen may suggest retrying the change itself.
 *
 * Pure on purpose: the hook that uses it needs a browser, this does not, so the decision table can
 * be tested on its own.
 */
export type LoadOutcome = { quiet: boolean; ok: boolean };

export function loadEffects(outcome: LoadOutcome) {
  return {
    showLoading: !outcome.quiet,
    pageError: !outcome.quiet && !outcome.ok,
    refreshNotice: outcome.quiet && !outcome.ok,
    keepScreen: outcome.quiet,
  };
}

export const QUIET_REFRESH_FAILED =
  "That went through, but this screen could not re-read the club afterwards, so the numbers below may be behind. Nothing needs doing - they catch up the next time you open the screen.";
