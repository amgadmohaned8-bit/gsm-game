// The tifo style rules, including the third style. The point of this file is that the two
// existing styles still behave exactly as they did: a change that made cloth or cut-out
// stricter, looser, or sized differently would fail here.
//
// Run: node --test tests/tifo-style.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const lib = new URL('../lib/stadiumTifo.ts', import.meta.url);
const { TIFO_STYLES, TIFO_SIZES, TIFO_SIZE_FLOOR, TIFO_STYLE_FLOOR, clampTifoSize, isTifoStyle, isTifoSize, tifoSizeLabel } =
  await import(lib);

test('the two existing styles are still accepted', () => {
  assert.equal(isTifoStyle('cloth'), true);
  assert.equal(isTifoStyle('cutout'), true);
});

test('the third style is accepted and unknown ones are not', () => {
  assert.equal(isTifoStyle('sheets'), true);
  for (const bad of ['banner', 'Cloth', '', null, undefined, 0, {}, ['cloth']]) {
    assert.equal(isTifoStyle(bad), false, `${String(bad)} should not be a style`);
  }
});

test('the style list holds all three, in order, and nothing else', () => {
  assert.deepEqual(TIFO_STYLES, ['cloth', 'cutout', 'sheets']);
});

test('the size stops are unchanged', () => {
  assert.deepEqual([...TIFO_SIZES], [0.5, 0.65, 0.8, 0.9, 1]);
  assert.equal(tifoSizeLabel(0.65), '65%');
  assert.equal(tifoSizeLabel(1), '100%');
});

test('cloth and cut-out keep their floors and their clamping', () => {
  assert.equal(TIFO_STYLE_FLOOR.cloth, 0.5);
  assert.equal(TIFO_STYLE_FLOOR.cutout, TIFO_SIZE_FLOOR);
  // a cloth under half is lifted to half, as before
  assert.equal(clampTifoSize('cloth', 0.1), 0.5);
  assert.equal(clampTifoSize('cloth', 0.35), 0.5);
  assert.equal(clampTifoSize('cloth', 0.8), 0.8);
  // a board still reads at the database floor
  assert.equal(clampTifoSize('cutout', 0.1), 0.35);
  assert.equal(clampTifoSize('cutout', 0.35), 0.35);
  assert.equal(clampTifoSize('cutout', 1), 1);
  // the old forgiving inputs still work
  assert.equal(clampTifoSize('cloth', '0.9'), 0.9);
  assert.equal(clampTifoSize('cloth', 'nonsense'), 1);
  assert.equal(clampTifoSize('cutout', null), 1);
  assert.equal(clampTifoSize('cutout', 4), 1);
});

test('sheets has a floor and clamps like the other styles', () => {
  assert.equal(TIFO_STYLE_FLOOR.sheets, 0.5);
  assert.equal(clampTifoSize('sheets', 0.1), 0.5);
  assert.equal(clampTifoSize('sheets', 0.65), 0.65);
  assert.equal(clampTifoSize('sheets', 1), 1);
});

test('the size check still rejects what it always rejected', () => {
  assert.equal(isTifoSize(1), true);
  assert.equal(isTifoSize(TIFO_SIZE_FLOOR), true);
  assert.equal(isTifoSize(0.2), false);
  assert.equal(isTifoSize(1.2), false);
  assert.equal(isTifoSize('0.8'), false);
  assert.equal(isTifoSize(NaN), false);
});
