// The books as the finances screen prints them: every line on the step the screen shows, and every
// total built from those lines, so the column adds up - income lines to Income, spending lines to
// Spending, Income less Spending to the Net, Opening plus Net to the Balance, and the last row of
// the ledger on that same balance. Before this, each figure was rounded on its own and the screen
// could read "Opening €2.6M + Net €137.8M" beside a balance of €140.5M.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFinance, displayFinance, MONEY_STEP } from "../supabase/functions/_shared/src/lib/football/finance.ts";

const match = (matchday, result, goalsFor, goalsAgainst) => ({
  matchday,
  opponentId: "ghazl-el-mahalla",
  home: matchday % 2 === 0,
  goalsFor,
  goalsAgainst,
  result,
});

const season = [
  match(1, "win", 3, 0),
  match(2, "win", 2, 1),
  match(3, "draw", 1, 1),
  match(4, "loss", 0, 2),
  match(5, "win", 4, 2),
  match(6, "win", 1, 0),
  match(7, "draw", 0, 0),
  match(8, "win", 5, 0),
  match(9, "loss", 1, 3),
  match(10, "win", 2, 0),
  match(11, "win", 3, 2),
];

const books = (club = "zed", extra = {}) =>
  displayFinance(buildFinance(club, season, extra.transfersNet ?? 0, extra.federationNet ?? 0, extra.prizesCarried ?? 0, extra.sponsorPerWin ?? 0, extra.sponsorSince ?? 0));

const onGrid = (v) => Math.abs(v - Math.round(v / MONEY_STEP) * MONEY_STEP) < 1e-6;

test("every printed figure sits on the step the screen shows", () => {
  const b = books();
  const values = [b.opening, b.totalIncome, b.totalExpenses, b.net, b.balance, ...Object.values(b.incomeByType), ...Object.values(b.expensesByType)];
  for (const v of values) assert.ok(onGrid(v), `${v} is not on the ${MONEY_STEP} step`);
  for (const row of b.ledger) {
    for (const v of [row.totalIncome, row.totalExpenses, row.net, row.balanceAfter]) assert.ok(onGrid(v), `${v} is not on the step`);
  }
});

test("the income lines add up to the income total", () => {
  const b = books();
  const lines = Object.values(b.incomeByType).reduce((a, c) => a + c, 0);
  assert.equal(lines, b.totalIncome);
});

test("the spending lines add up to the spending total", () => {
  const b = books();
  const lines = Object.values(b.expensesByType).reduce((a, c) => a + c, 0);
  assert.equal(lines, b.totalExpenses);
});

test("income less spending is the net", () => {
  const b = books();
  assert.equal(b.totalIncome - b.totalExpenses, b.net);
});

test("opening plus net is the balance", () => {
  const b = books();
  assert.equal(b.opening + b.net, b.balance);
});

test("the ledger walks from the opening balance to the printed balance, round by round", () => {
  const b = books();
  let running = b.opening;
  for (const row of b.ledger) {
    running += row.net;
    assert.equal(row.balanceAfter, running, `round ${row.matchday}`);
  }
  assert.equal(running, b.balance);
});

test("the same holds with transfers, fines and carried prize money in the opening", () => {
  const b = books("zed", { transfersNet: 12_345_678, federationNet: -1_234_567, prizesCarried: 9_876_543, sponsorPerWin: 700_000, sponsorSince: 5 });
  assert.equal(Object.values(b.incomeByType).reduce((a, c) => a + c, 0), b.totalIncome);
  assert.equal(Object.values(b.expensesByType).reduce((a, c) => a + c, 0), b.totalExpenses);
  assert.equal(b.totalIncome - b.totalExpenses, b.net);
  assert.equal(b.opening + b.net, b.balance);
  let running = b.opening;
  for (const row of b.ledger) { running += row.net; assert.equal(row.balanceAfter, running); }
  assert.equal(running, b.balance);
});

test("a club that has played nothing still adds up", () => {
  const b = displayFinance(buildFinance("zed", []));
  assert.equal(b.totalIncome, 0);
  assert.equal(b.totalExpenses, 0);
  assert.equal(b.net, 0);
  assert.equal(b.balance, b.opening);
  assert.equal(b.ledger.length, 0);
});
