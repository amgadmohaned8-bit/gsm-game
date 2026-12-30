// The night of 2026-12-29: six Egyptian legends went on sale at 23:00 Cairo, in the middle of the
// 2026-12-29/30 market period, instead of waiting for the boundary two days later. The rotation
// after them had to be untouched, so these checks are about the boundary on both sides of it.
//
// 2026-12-30: the owner put Egyptians in the coming drops, so the 25 new Egyptian lines (mk-1525 to
// mk-1549) go in front of the European block. Later that day he moved them again: a legend's batch
// now arrives at 00:00 Cairo on the second day of its period, so the first Egyptian drop is 1
// January (not the 2026-12-31 boundary) and the next ones follow on 3, 5 and 7 January. Abdallah
// El-Said (mk-1527) came out, which leaves four drops of six; the European block follows on
// 2027-01-09 and 2027-01-11.
//
// Imports the shared copy of the market, which is the code the Edge Functions run: Node 22 strips
// the types on import, and the shared copy is the one whose imports are plain relative paths.
//
// Run: node --test tests/legend-release.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { visibleRegional, periodOf, nextRefresh } = await import(new URL('market.ts', shared));

// Cairo is UTC+2 all year, so every wall clock below is written as the UTC instant it stands for.
const cairo = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 2, mi, 0);
const BEFORE = cairo(2026, 12, 29, 22, 59);
const RELEASE = cairo(2026, 12, 29, 23, 0);
const LATER_THAT_NIGHT = cairo(2026, 12, 30, 12, 0);
const LAST_MINUTE = cairo(2026, 12, 30, 23, 59);
const BOUNDARY = cairo(2026, 12, 31, 0, 0);

const six = ['mk-1522', 'mk-1523', 'mk-1524', 'mk-1459', 'mk-1462', 'mk-1463']; // El-Gohary, Soliman, El-Sayed, Younes, El-Nahhas, Shobair
const onSale = (now) => new Map(visibleRegional(now).map((e) => [e.player.id, e]));
const ids = (now) => new Set(onSale(now).keys());

test('the release lands inside the 2026-12-29/30 period, and the next boundary is 2026-12-31 00:00 Cairo', () => {
  assert.equal(periodOf(BEFORE), 10408);
  assert.equal(periodOf(RELEASE), 10408);
  assert.equal(periodOf(LAST_MINUTE), 10408);
  assert.equal(periodOf(BOUNDARY), 10409);
  assert.equal(nextRefresh(RELEASE), BOUNDARY);
});

test('one minute before 23:00 none of the six is on sale, and that period shows the batch it always did', () => {
  const before = onSale(BEFORE);
  for (const id of six) assert.equal(before.has(id), false, `${id} went on sale early`);
  // the six of the 2026-12-29/30 rotation are still the ones that were due: since 2026-12-30 a
  // legend's batch arrives on the second day of its period, so they are on sale from 00:00 that day
  const secondDay = onSale(cairo(2026, 12, 30));
  for (const name of ['Karim Ziani', 'Rafik Saifi', 'Marouane Chamakh', 'Mbark Boussoufa', 'Youssef Hadji', 'Riadh Bouazizi']) {
    const entry = [...secondDay.values()].find((e) => e.player.name === name);
    assert.ok(entry, `${name} should be on sale from the second day of this period`);
  }
});

test('from 23:00 the six are on sale and marked as just arrived', () => {
  const after = onSale(RELEASE);
  for (const id of six) {
    const entry = after.get(id);
    assert.ok(entry, `${id} is not on sale at 23:00`);
    assert.equal(entry.isNew, true, `${id} is not marked new`);
    assert.equal(entry.leaving, false, `${id} would leave at the next refresh`);
  }
});

test('nothing else arrives and nothing leaves early: the only difference is the six', () => {
  const before = ids(BEFORE);
  const after = ids(RELEASE);
  const added = [...after].filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !after.has(id));
  assert.deepEqual(added.sort(), [...six].sort());
  assert.deepEqual(removed, []);
});

test('they stay on sale through the period and the boundary, and stop being new at it', () => {
  for (const now of [LATER_THAT_NIGHT, LAST_MINUTE]) {
    const sale = onSale(now);
    for (const id of six) {
      assert.ok(sale.has(id), `${id} dropped off during the period`);
      assert.equal(sale.get(id).isNew, true);
    }
  }
  const afterBoundary = onSale(BOUNDARY);
  for (const id of six) {
    assert.ok(afterBoundary.has(id), `${id} left at the boundary`);
    assert.equal(afterBoundary.get(id).isNew, false, `${id} is still marked new after the boundary`);
  }
});

test('nothing Egyptian arrives at the 2026-12-31 boundary: the drop waits for 1 January', () => {
  const sale = onSale(BOUNDARY);
  for (const name of ['Hassan El-Shazly', 'Ahmed Ramzy', 'Hussein Hegazi', 'Mahmoud Mokhtar El-Tetsh', 'Mohamed Youssef', 'Sherif Abdel-Fadil']) {
    const entry = [...sale.values()].find((e) => e.player.name === name);
    assert.ok(!entry, `${name} went on sale at the boundary instead of 1 January`);
  }
  // the men released on the night of 2026-12-29 are still there, one period older
  for (const id of six) assert.ok(sale.has(id));
});

test('at 00:00 Cairo on 1 January the six Egyptians arrive, without Abdallah El-Said', () => {
  const sale = onSale(cairo(2027, 1, 1));
  const egyptians = ['Hassan El-Shazly', 'Ahmed Ramzy', 'Hussein Hegazi', 'Mahmoud Mokhtar El-Tetsh', 'Mohamed Youssef', 'Sherif Abdel-Fadil'];
  for (const name of egyptians) {
    const entry = [...sale.values()].find((e) => e.player.name === name);
    assert.ok(entry, `${name} did not arrive on 1 January`);
    assert.equal(entry.isNew, true, `${name} is not marked new on 1 January`);
  }
  // the owner took him out: no line of his, and nothing on sale under that name
  assert.ok(![...sale.values()].some((e) => e.player.name === 'Abdallah El-Said'), 'Abdallah El-Said is on sale');
  // the European block that used to be due at the boundary is untouched and whole, behind them
  const later = onSale(cairo(2027, 1, 9));
  for (const name of ['Radhi Jaidi', 'Ziad Jaziri', 'Johan Cruyff', 'Michel Platini', 'Marco van Basten', 'Franco Baresi']) {
    const entry = [...later.values()].find((e) => e.player.name === name);
    assert.ok(entry, `${name} did not arrive on 2027-01-09`);
    assert.equal(entry.isNew, true, `${name} is not marked new on 2027-01-09`);
    const early = [...sale.values()].find((e) => e.player.name === name);
    assert.ok(!early, `${name} is on sale on 1 January, before his own date`);
  }
});
