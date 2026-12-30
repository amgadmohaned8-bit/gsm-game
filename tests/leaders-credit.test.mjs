// The league's lists count a goal for the club that played the fixture, never for the club the
// player is owned by today. `room_player_owner` holds one row per player for the whole room, and the
// room's CAF competitions write their own clubs into it, so reading that row to credit a goal threw
// league goals away: the Golden Boot was missing Lucas Ribeiro's seven for Pyramids because his
// owner row says tp-mazembe.
//
// The club shown beside a player's name is a separate question, and he asked for it on 30 Dec: a
// man he buys is listed with him, not with the club he came from. So the owner row is read for that
// label, through listedClub, and only when the club it names plays in this league: the CAF rows
// still cannot move a league player, and no goal is moved or dropped by the label.
//
// Run: node --test tests/leaders-credit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const shared = new URL('../supabase/functions/_shared/src/lib/football/', import.meta.url);
const { goalCredits, listedClub, sideClub } = await import(new URL('leaderCredit.ts', shared));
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

test('the served list reads an owner row for the club shown, never for the goals', () => {
  const fn = fs.readFileSync(new URL('../supabase/functions/room-leaders/index.ts', import.meta.url), 'utf8');
  assert.equal(/listedClub\(/.test(fn), true, 'the club beside a name comes from listedClub');
  assert.equal(/player_base_owner/.test(fn), false, 'room-leaders must not read player_base_owner');
  assert.equal(/clubOf\(/.test(fn), false, 'the old owner-first club lookup has to be gone');
});

test('a man bought back is listed at the club that holds him now, with every goal he scored', () => {
  const LEAGUE = new Set(['zed', 'sharqia-enppi']);
  // he scored nine for zed, was sold to enppi, scored two there, and zed has bought him back
  const matches = [
    { home_club: 'zed', away_club: 'sharqia-enppi', home_score: 3, away_score: 0, matchday: 8,
      events: [{ type: 'goal', team: 'home', playerId: 'pyramids-28', player: 'Zalaka' },
               { type: 'goal', team: 'home', playerId: 'pyramids-28', player: 'Zalaka' },
               { type: 'goal', team: 'home', playerId: 'pyramids-28', player: 'Zalaka' }] },
    { home_club: 'sharqia-enppi', away_club: 'zed', home_score: 2, away_score: 1, matchday: 30,
      events: [{ type: 'goal', team: 'home', playerId: 'pyramids-28', player: 'Zalaka' },
               { type: 'goal', team: 'home', playerId: 'pyramids-28', player: 'Zalaka' }] },
  ];
  const served = new Map();
  for (const m of matches) {
    for (const e of m.events) {
      for (const c of goalCredits(e, m.home_club, m.away_club)) {
        const had = served.get(c.id) ?? { goals: 0, club: c.club };
        had.goals += 1;
        had.club = c.club;
        served.set(c.id, had);
      }
    }
  }
  const playedFor = served.get('pyramids-28');
  assert.equal(playedFor.goals, 5, 'every goal he scored is counted, at both clubs');
  assert.equal(playedFor.club, 'sharqia-enppi', 'last played for enppi, which is the club the events name');
  const held = new Map([['pyramids-28', 'zed']]);
  assert.equal(listedClub(playedFor.club, 'pyramids-28', held, LEAGUE), 'zed', 'the list shows the club that holds him now');
  assert.equal(served.get('pyramids-28').goals, 5, 'the label does not change the count');
});

test('an owner row naming a club outside the league leaves the club he played for', () => {
  const LEAGUE = new Set([PYRAMIDS, MASRY]);
  const held = new Map([['mk-1113', 'tp-mazembe']]);
  assert.equal(listedClub(PYRAMIDS, 'mk-1113', held, LEAGUE), PYRAMIDS, 'a CAF row cannot move a league player');
  assert.equal(listedClub(MASRY, 'mk-1113', undefined, LEAGUE), MASRY, 'no owner row: the club he played for');
  assert.equal(listedClub(PYRAMIDS, 'pyramids-8', new Map(), LEAGUE), PYRAMIDS, 'an empty map is the same as none');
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
