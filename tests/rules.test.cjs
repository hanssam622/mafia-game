const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../game-rules.js');

const students = ['M', 'D', 'G', 'B', 'C', 'P', 'R'];
const roles = { M: 'mafia', D: 'doctor', G: 'bodyguard', B: 'roleblocker', C: 'citizen', P: 'police', R: 'reporter' };
const night = (overrides = {}) => rules.resolveNight({ students, roles, dead: new Set(), pendingKill: 'C', protectedName: '', bodyguardTarget: '', blockedName: '', ...overrides });

test('doctor rescue takes priority over bodyguard sacrifice', () => {
  assert.equal(night({ protectedName: 'C', bodyguardTarget: 'C' }).saved, true);
  assert.equal(night({ protectedName: 'C', bodyguardTarget: 'C' }).died, '');
});
test('unprotected victim dies, guard intercepts, blocked guard cannot intercept', () => {
  assert.equal(night().died, 'C');
  assert.equal(night({ bodyguardTarget: 'C' }).died, 'G');
  assert.equal(night({ bodyguardTarget: 'C', blockedName: 'G' }).died, 'C');
});
test('a blocked or dead doctor cannot heal', () => {
  assert.equal(night({ protectedName: 'C', blockedName: 'D' }).died, 'C');
  assert.equal(night({ protectedName: 'C', dead: new Set(['D']) }).died, 'C');
});
test('blocker prevents lone mafia attack, not a second mafia', () => {
  assert.equal(night({ blockedName: 'M' }), null);
  assert.equal(night({ blockedName: 'M', roles: { ...roles, P: 'godfather' } }).died, 'C');
});
test('doctor self save and multiple holders sharing an action', () => {
  assert.equal(night({ pendingKill: 'D', protectedName: 'D' }).saved, true);
  assert.equal(night({ roles: { ...roles, P: 'doctor' }, protectedName: 'C', blockedName: 'D' }).saved, true);
});
test('zero, tied, excessive and noninteger votes never eliminate a student', () => {
  assert.ok(rules.voteResult([['A', 0]], 5).error);
  assert.deepEqual(rules.voteResult([['A', 2], ['B', 2]], 5).tied, ['A', 'B']);
  assert.ok(rules.voteResult([['A', 6]], 5).error);
  assert.ok(rules.voteResult([['A', 1.5]], 5).error);
  assert.deepEqual(rules.voteResult([['A', 3], ['B', 2]], 5), { name: 'A', count: 3 });
  // Student nominations: top three, ties for third included, never more than five.
  assert.deepEqual(rules.nominees({}), []);
  assert.deepEqual(rules.nominees({ a: 'A', b: 'A', c: 'B' }), ['A', 'B']);
  assert.deepEqual(rules.nominees({ a: 'A', b: 'A', c: 'B', d: 'B', e: 'C', f: 'D', g: '' }), ['A', 'B', 'C', 'D']);
  assert.deepEqual(rules.nominees({ a: 'A', b: 'A', c: 'A', d: 'B', e: 'C', f: 'D', g: 'E', h: 'F' }), ['A']);
  assert.deepEqual(rules.nominees({ a: 'A', b: 'B', c: 'C', d: 'D', e: 'E', f: 'F' }), ['A', 'B', 'C', 'D', 'E', 'F']);
});
test('godfather is mafia for parity; eliminating all mafia wins for town', () => {
  assert.equal(rules.winner(['A', 'B'], { A: 'godfather', B: 'doctor' }, new Set()), 'mafia');
  assert.equal(rules.winner(students, roles, new Set(['M'])), 'citizen');
  assert.equal(rules.winner(students, roles, new Set()), '');
});
test('setup requires a valid team balance and four students', () => {
  assert.ok(rules.validateRoster(['M', 'C'], roles, {}));
  assert.ok(rules.validateRoster(['M', 'D', 'C', 'P'], { M: 'mafia', D: 'godfather', C: 'citizen', P: 'police' }, {}));
  assert.equal(rules.validateRoster(students, roles, {}), '');
});
test('shuffle keeps each item once and does not mutate its input', () => {
  const source = [1, 2, 3, 4];
  const shuffled = rules.shuffle(source, () => 0);
  assert.deepEqual(source, [1, 2, 3, 4]);
  assert.deepEqual([...shuffled].sort(), source);
  assert.notDeepEqual(shuffled, source);
});
test('tablet team picks: plurality wins, ties break at random, no picks mean no action', () => {
  assert.equal(rules.pluralityPick(['M', 'G'], { M: 'C', G: 'C' }), 'C');
  assert.equal(rules.pluralityPick(['M', 'G', 'X'], { M: 'C', G: 'D', X: 'D' }), 'D');
  assert.equal(rules.pluralityPick(['M', 'G'], { M: 'C', G: 'D' }, () => 0), 'C');
  assert.equal(rules.pluralityPick(['M', 'G'], { M: 'C', G: 'D' }, () => 0.99), 'D');
  assert.equal(rules.pluralityPick(['M'], { G: 'C' }), '');
  assert.equal(rules.pluralityPick([], {}), '');
});
test('speed mode: the most voted leave together; ties at the cut and "nobody" go to a revote', () => {
  const N = ' no-kill';
  // One seat is the classic vote.
  assert.deepEqual(rules.votedOut([['A', 3], ['B', 1]], 5), { out: ['A'] });
  assert.deepEqual(rules.votedOut([['A', 2], ['B', 2]], 5), { out: [], tied: ['A', 'B'], seats: 1 });
  assert.deepEqual(rules.votedOut([['A', 1], [N, 3]], 5, 1, N), { out: [] });
  assert.deepEqual(rules.votedOut([['A', 2], [N, 2]], 5, 1, N), { out: [], tied: ['A', N], seats: 1 });
  // Two or three seats.
  assert.deepEqual(rules.votedOut([['A', 4], ['B', 3], ['C', 1]], 9, 2), { out: ['A', 'B'] });
  assert.deepEqual(rules.votedOut([['A', 4], ['B', 2], ['C', 2]], 9, 2), { out: ['A'], tied: ['B', 'C'], seats: 1 });
  assert.deepEqual(rules.votedOut([['A', 3], ['B', 3], ['C', 1]], 9, 2), { out: ['A', 'B'] });
  assert.deepEqual(rules.votedOut([['A', 3], ['B', 3], ['C', 3]], 9, 2), { out: [], tied: ['A', 'B', 'C'], seats: 2 });
  // Nobody below "아무도 죽이지 말자" leaves; a student tied with it is decided by a revote.
  assert.deepEqual(rules.votedOut([['A', 5], [N, 3], ['B', 1]], 9, 3, N), { out: ['A'] });
  assert.deepEqual(rules.votedOut([['A', 5], ['B', 2], [N, 2], ['C', 0]], 9, 3, N), { out: ['A'], tied: ['B', N], seats: 1 });
  // Students without votes never leave, even with seats to spare.
  assert.deepEqual(rules.votedOut([['A', 5], ['B', 0]], 9, 3), { out: ['A'] });
  assert.ok(rules.votedOut([['A', 0]], 9, 2).error);
  assert.ok(rules.votedOut([['A', 6], ['B', 6]], 9, 2).error);
});
