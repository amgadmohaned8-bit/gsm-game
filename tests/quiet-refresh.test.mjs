// The rule that keeps a saved change from looking like a failed one.
//
// After a manager trains a player or signs one, the screen refreshes. If that refresh fails, the
// change still went through: the screen must not fall back to the "could not load, try again"
// state, because that reads as "your signing failed" and invites a second one.
//
// Run: node --test tests/quiet-refresh.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEffects, QUIET_REFRESH_FAILED } from '../lib/football/refreshOutcome.ts';

test('a normal load that works shows the loading state and then clears it', () => {
  const e = loadEffects({ quiet: false, ok: true });
  assert.equal(e.showLoading, true);
  assert.equal(e.pageError, false);
  assert.equal(e.refreshNotice, false);
});

test('a normal load that fails shows the page error', () => {
  const e = loadEffects({ quiet: false, ok: false });
  assert.equal(e.pageError, true);
  assert.equal(e.refreshNotice, false);
});

test('a quiet refresh that works touches nothing: the screen stays as it is', () => {
  const e = loadEffects({ quiet: true, ok: true });
  assert.equal(e.keepScreen, true);
  assert.equal(e.showLoading, false);
  assert.equal(e.pageError, false);
  assert.equal(e.refreshNotice, false);
});

test('a quiet refresh that fails keeps the screen and shows a notice, never the page error', () => {
  const e = loadEffects({ quiet: true, ok: false });
  assert.equal(e.keepScreen, true);
  assert.equal(e.refreshNotice, true);
  assert.equal(e.pageError, false);
  assert.equal(e.showLoading, false);
});

test('the notice says the change went through and never asks for a retry', () => {
  assert.match(QUIET_REFRESH_FAILED, /went through/i);
  assert.doesNotMatch(QUIET_REFRESH_FAILED, /try again|retry|failed/i);
});
