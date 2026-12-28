import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const PARS = '453443445443545434';
const score = (s, at = 1, m = false) => ({ s, m, at });
const make = scores => L.readRound('r1', {
  setup: { name: 'R', date: '2026-07-04', course: { name: 'C', pars: PARS }, mulligans: true, phoneAlerts: 'all',
    teams: { b: { name: 'Bogeys', order: 1 }, a: { name: 'Aces', order: 0 }, c: { name: 'Chips', order: 2 } } }, scores
});

test('starter courses are valid and add up to the earlier builds', () => {
  assert.deepEqual(L.STARTER_COURSES.map(c => [L.validPars(c.pars), L.parTotal(c.pars)]), [[true, 72], [true, 70]]);
});
test('teams keep the host order', () => assert.deepEqual(make({}).teams.map(t => t.name), ['Aces', 'Bogeys', 'Chips']));
test('a broken or missing round reads as no round', () => {
  assert.equal(L.readRound('x', null), null);
  assert.equal(L.readRound('x', { setup: { course: { pars: '44' } } }), null);
});
test('leaderboard: best to par first, not-started teams last even against an over-par team', () => {
  const r = L.leaderboard(make({ a: { h1: score(5) }, c: { h1: score(3) } }));
  assert.deepEqual(r.map(x => [x.pos, x.team.id, x.toPar]), [['1', 'c', -1], ['2', 'a', 1], ['–', 'b', 0]]);
});
test('leaderboard: ties share a position and the next team skips one', () => {
  const r = L.leaderboard(make({ a: { h1: score(4) }, b: { h2: score(5) }, c: { h1: score(6) } }));
  assert.deepEqual(r.map(x => x.pos), ['T1', 'T1', '3']);
});
test('a cleared hole (0) counts as no score', () => assert.equal(L.teamStats(make({ a: { h1: score(0) } }), 'a').thru, 0));
test('next hole goes forward and wraps for shotgun starts', () => {
  const r = make({ a: { h18: score(4), h1: score(4) } });
  assert.equal(L.nextOpenHole(r, 'a', 17), 2);
  assert.equal(L.nextOpenHole(r, 'a', 5), 6);
});
test('labels', () => {
  assert.deepEqual([[1, 3], [2, 5], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [9, 4]].map(a => L.scoreLabel(...a)),
    ['Hole in one', 'Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', '+5']);
});
test('new scores: finds new and changed holes, ignores clears and mulligan-only edits', () => {
  const r = make({});
  const got = L.newScores(r, { a: { h1: score(4), h2: score(4), h3: score(3) } },
    { a: { h1: score(3, 9), h2: score(4, 9, true), h3: score(0, 9) }, b: { h1: score(5, 5) } });
  assert.deepEqual(got.map(e => [e.team.id, e.hole, e.strokes]), [['b', 1, 5], ['a', 1, 3]]);
});
test('waiting scores show on top, but never over a newer one from the server', () => {
  const p = [{ rid: 'r', tid: 'a', hole: 1, s: 3, m: false, at: 5 }, { rid: 'other', tid: 'a', hole: 2, s: 3, m: false, at: 5 }];
  assert.deepEqual(L.mergePending({ a: { h1: score(4, 2) } }, p, 'r').a, { h1: score(3, 5) });
  assert.equal(L.mergePending({ a: { h1: score(4, 9) } }, p, 'r').a.h1.s, 4);
});

const spaced = [...PARS].join(' ');
for (const [name, text, want] of [
  ['spaces', spaced, PARS], ['solid digits', PARS, PARS], ['commas', [...PARS].join(','), PARS],
  ['one per line', [...PARS].join('\n'), PARS], ['nine holes', '4 4 3 5 4 4 3 4 5', '443544345'],
  ['totals in the row', 'Par 4 5 3 4 4 3 4 4 5 36 4 4 3 5 4 5 4 3 4 36 72', PARS],
  ['whole scorecard', 'Hole 1 2 3 4 5 6 7 8 9 Out\nBlue 401 520 165 380 402 171 390 410 533 3372\nPar 4 5 3 4 4 3 4 4 5 36\nHole 10 11 12 13 14 15 16 17 18 In\nPar 4 4 3 5 4 5 4 3 4 36', PARS],
  ['hole numbers, no Par label', '1 2 3 4 5 6 7 8 9\n4 5 3 4 4 3 4 4 5\n10 11 12 13 14 15 16 17 18\n4 4 3 5 4 5 4 3 4', PARS],
  ['hole,par file', 'hole,par\n' + [...PARS].map((p, i) => `${i + 1},${p}`).join('\r\n'), PARS],
  ['par row repeated for two tees', `Par ${spaced}\nPar ${spaced}`, PARS]
]) test('reads pars: ' + name, () => assert.deepEqual(L.parsePars(text), { pars: want }));
test('says so when the pars are not 9 or 18', () => {
  assert.match(L.parsePars('4 4 4').error, /found 3/);
  assert.match(L.parsePars('').error, /found 0/);
});
