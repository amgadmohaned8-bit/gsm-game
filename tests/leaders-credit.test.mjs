// The league's two lists credit a goal to the club that played the fixture, never to the club the
// player is owned by today. `room_player_owner` holds one row per player for the whole room, and the
// room's CAF competitions write their own clubs into it, so reading it threw league goals away: the
// Golden Boot was missing Lucas Ribeiro's seven for Pyramids because his owner row says tp-mazembe,
// and a player who moved was named at the club he joined.
//
// Run: node --test tests/leaders-credit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { goalCredits, sideClub } = await import(new URL('leaderCredit.ts', shared));
const { computeCupStats } = await import(new URL('cupStats.ts', shared));
const { computeStats } = await import(new URL('stats.ts', shared));

const PYRAMIDS = 'pyramids';
const MASRY = 'al-masry';

test('a goal by a player whose owner row points at a CAF club is credited to the club that played', () => {
  const [goal, assist] = goalCredits(
    { type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro', assistId: 'pyramids-8', assist: 'Mostafa Fathi' },
    PYRAMIDS,
    MASRY
  );
  assert.equal(goal.club, PYRAMIDS, 'his owner row says tp-mazembe; the list must say the club he scored for');
  assert.equal(goal.key, 'goals');
  assert.equal(assist.club, PYRAMIDS, 'the assist is credited to the same side as the goal');
  assert.equal(assist.key, 'assists');
});

test('the away side is credited to the away club, and a goal with no assist credits one man', () => {
  const credits = goalCredits({ type: 'goal', team: 'away', playerId: 'al-masry-9', player: 'Karim Bambo' }, PYRAMIDS, MASRY);
  assert.equal(credits.length, 1);
  assert.equal(credits[0].club, MASRY);
  assert.equal(sideClub({ team: 'away' }, PYRAMIDS, MASRY), MASRY);
  assert.equal(sideClub({ team: 'home' }, PYRAMIDS, MASRY), PYRAMIDS);
});

test('anything that is not a goal credits nobody', () => {
  assert.deepEqual(goalCredits({ type: 'chance', team: 'home', playerId: 'x' }, PYRAMIDS, MASRY), []);
  assert.deepEqual(goalCredits({ type: 'goal', team: 'home' }, PYRAMIDS, MASRY), []);
});

test('the served list does not read an owner table at all, so no CAF row can move or drop a league player', () => {
  const fn = fs.readFileSync(new URL('../supabase/functions/room-leaders/index.ts', import.meta.url), 'utf8');
  assert.equal(/room_player_owner/.test(fn), false, 'room-leaders must not read room_player_owner');
  assert.equal(/player_base_owner/.test(fn), false, 'room-leaders must not read player_base_owner');
  assert.equal(/clubOf\(/.test(fn), false, 'the old owner-first club lookup has to be gone');
});

test('the served rule and the browser fallback give the same goals, assists and club', () => {
  const matches = [
    {
      home_club: PYRAMIDS,
      away_club: MASRY,
      home_score: 2,
      away_score: 1,
      status: 'completed',
      matchday: 9,
      season: '2026-2027',
      events: [
        { type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro', assistId: 'pyramids-8', assist: 'Mostafa Fathi' },
        { type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro' },
        { type: 'goal', team: 'away', playerId: 'al-masry-9', player: 'Karim Bambo', assistId: 'al-masry-4', assist: 'A man' },
      ],
    },
  ];
  const served = new Map();
  for (const m of matches) {
    for (const e of m.events) {
      for (const c of goalCredits(e, m.home_club, m.away_club)) {
        const had = served.get(c.id) ?? { goals: 0, assists: 0, club: c.club };
        had[c.key] += 1;
        had.club = c.club;
        served.set(c.id, had);
      }
    }
  }
  const browser = computeStats({ matches });
  const fallback = new Map([...browser.scorers, ...browser.assisters].map((p) => [p.id, { goals: p.goals, assists: p.assists, club: p.club }]));
  for (const [id, row] of served) {
    const other = fallback.get(id);
    assert.ok(other, `the fallback lost ${id}`);
    assert.deepEqual({ goals: row.goals, assists: row.assists, club: row.club }, { goals: other.goals, assists: other.assists, club: other.club }, `they disagree about ${id}`);
  }
  assert.deepEqual(served.get('mk-1113'), { goals: 2, assists: 0, club: PYRAMIDS });
  assert.deepEqual(served.get('pyramids-8'), { goals: 0, assists: 1, club: PYRAMIDS });
  assert.deepEqual(served.get('al-masry-9'), { goals: 1, assists: 0, club: MASRY });
});

test('a player who moved is listed at the club he scored for last, in both', () => {
  const matches = [
    { home_club: PYRAMIDS, away_club: MASRY, home_score: 1, away_score: 0, status: 'completed', matchday: 9, season: '2026-2027',
      events: [{ type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro' }] },
    { home_club: MASRY, away_club: PYRAMIDS, home_score: 1, away_score: 0, status: 'completed', matchday: 12, season: '2026-2027',
      events: [{ type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro' }] },
  ];
  const served = [];
  for (const m of matches) for (const e of m.events) served.push(...goalCredits(e, m.home_club, m.away_club));
  assert.equal(served.at(-1).club, MASRY, 'the club he scored for in his last goal');
  const browser = computeStats({ matches });
  assert.equal(browser.scorers.find((p) => p.id === 'mk-1113').club, MASRY);
  assert.equal(browser.scorers.find((p) => p.id === 'mk-1113').goals, 2);
});

test('a CAF tie keeps its own clubs: the tie panel credits the side that played, not the league club', () => {
  const tie = {
    home_club: 'tp-mazembe',
    away_club: 'simba-sc',
    home_score: 2,
    away_score: 0,
    events: [
      { type: 'goal', team: 'home', playerId: 'mk-1113', player: 'Lucas Ribeiro', assistId: 'mk-1170', assist: 'A man' },
      { type: 'goal', team: 'home', playerId: 'mk-1170', player: 'A man' },
    ],
  };
  const stats = computeCupStats([tie]);
  assert.equal(stats.scorer.club, 'tp-mazembe', 'the CAF list names the CAF club, and the league player does not leak into it as Pyramids');
  assert.equal(stats.scorer.value, 1);
  assert.equal(stats.assists.club, 'tp-mazembe');
  assert.equal(stats.bestAttack.club, 'tp-mazembe');
});
