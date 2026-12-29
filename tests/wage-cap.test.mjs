// The wage cap is out (owner, 2026-12-29: «شيل سقف الاجور»). A club's wage bill used to be read
// against a ceiling its size carried, and the transfer screens said the ceiling was what stopped a
// deal. It is a figure now, and nothing refuses a signing for it.
//
// This checks the rule the screens and the Edge Functions share (supabase/functions/_shared/src,
// built from lib/football by scripts/build-edge.mjs): the cap is gone, a signing that would put the
// bill over the old ceiling goes through, and the limits that are not the wage cap still refuse.
//
// Run: node --test tests/wage-cap.test.mjs   (the web CI runs it with the other test files)
import test from 'node:test';
import assert from 'node:assert/strict';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const contracts = await import(new URL('contracts.ts', shared));
const transfers = await import(new URL('transfers.ts', shared));

const { wageBill } = contracts;
const { canBuy, MAX_SQUAD } = transfers;

const player = (id, rating = 95, age = 24) => ({
  id,
  club: 'arsenal',
  number: null,
  name: `Player ${id}`,
  position: 'MF',
  nationality: 'EG',
  age,
  rating,
});

/* the ceiling an elite club used to carry, from the helper that used to hold it */
const OLD_ELITE_CAP = 160;

test('no wage cap is left in the shared rules', () => {
  assert.equal(contracts.wageBudget, undefined, 'the cap itself is no longer exported');
  assert.equal(contracts.wageRoom, undefined, 'the cap-and-room helper is no longer exported');
  assert.equal(typeof wageBill, 'function', 'the bill is still there, as a figure');
});

test('a signing that puts the wage bill over the old cap is accepted now', () => {
  // fourteen stars, so the bill is past the ceiling an elite club used to carry
  const squad = Array.from({ length: 14 }, (_, i) => player(`p${i}`));
  const bill = wageBill('arsenal', squad, [], []);
  assert.ok(bill > OLD_ELITE_CAP, `the bill (${bill}) is over the old cap`);

  const why = canBuy({ balance: 500, fee: 120, squadSize: squad.length, windowOpen: true });
  assert.equal(why, null, 'a club with money and room in its squad signs him anyway');
});

test('the squad size still refuses a signing', () => {
  const why = canBuy({ balance: 500, fee: 10, squadSize: MAX_SQUAD, windowOpen: true });
  assert.match(String(why), /squad is full/i);
});

test('the money in the club still refuses a signing', () => {
  const why = canBuy({ balance: 20, fee: 40, squadSize: 20, windowOpen: true });
  assert.match(String(why), /more than/i);
});

test('a closed window and a bank freeze still refuse a signing', () => {
  const closed = canBuy({ balance: 500, fee: 10, squadSize: 20, windowOpen: false });
  assert.match(String(closed), /window is closed/i);

  const banned = canBuy({ balance: 500, fee: 10, squadSize: 20, windowOpen: true, ban: 'The bank has banned new signings until your overdue debt is paid.' });
  assert.match(String(banned), /bank has banned/i);
});
