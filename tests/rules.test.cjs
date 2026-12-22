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
test('nominations drawn by the board: ties over the cap by lot, single names step back', () => {
  assert.deepEqual(rules.nominees({ a: 'A', b: 'B', c: 'C', d: 'D', e: 'E' }, 2, 3, () => 0).length, 2);
  assert.deepEqual(rules.nominees({ a: 'A', b: 'A', c: 'B', d: 'B', e: 'C' }, 3, 4, Math.random), ['A', 'B']);
  // One name alone would leave no choice, so a single nomination still counts then.
  assert.deepEqual(rules.nominees({ a: 'A', b: 'A', c: 'B' }, 2, 3, Math.random), ['A', 'B']);
});
test('soldier survives one attack; doctor first, bodyguard after; roleblocker does not matter', () => {
  const army = { ...roles, C: 'soldier' };
  assert.deepEqual(night({ roles: army }), { attacked: 'C', died: '', saved: false, bodyguardSaved: false, bodyguardName: '', soldierSaved: true });
  assert.equal(night({ roles: army, soldierUsed: ['C'] }).died, 'C');
  assert.equal(night({ roles: army, protectedName: 'C' }).soldierSaved, undefined);
  assert.equal(night({ roles: army, bodyguardTarget: 'C' }).died, '');
  assert.equal(night({ roles: army, blockedName: 'C' }).soldierSaved, true);
});
test('spy counts for parity but does not attack; without attackers the citizens win', () => {
  const team = { ...roles, C: 'spy' };
  assert.equal(night({ roles: team, pendingKill: 'P', blockedName: 'M' }), null);
  assert.equal(rules.winner(students, team, new Set(['M'])), 'citizen');
  assert.equal(rules.winner(['M', 'C', 'P', 'D'], team, new Set()), 'mafia');
  assert.ok(rules.validateRoster(students, { ...roles, M: 'spy' }, {}));
});
test('priest revives one dead student, once, unless blocked or dead', () => {
  const church = { ...roles, P: 'priest' };
  const pray = (over = {}, priests) => rules.resolveRevival({ students, roles: church, dead: new Set(['C']), reviveTarget: 'C', blockedName: '', priestUsed: [], ...over }, priests);
  assert.deepEqual(pray(), { name: 'C', by: 'P' });
  assert.equal(pray({ priestUsed: ['P'] }), null);
  assert.equal(pray({ blockedName: 'P' }), null);
  assert.equal(pray({ dead: new Set(['C', 'P']) }), null);
  assert.equal(pray({ reviveTarget: 'D' }), null);
  assert.equal(pray({}, ['D']), null);
});
test('recommended roles always make a valid game', () => {
  for (let total = 4; total <= 60; total += 1) {
    const counts = rules.recommendedRoles(total);
    const names = Array.from({ length: total }, (_, i) => `N${i}`);
    const dealt = {}; let i = 0;
    Object.entries(counts).forEach(([role, count]) => { for (let k = 0; k < count; k += 1) { dealt[names[i]] = role; i += 1; } });
    assert.ok(total - i >= 2, `${total}: two plain citizens`);
    names.slice(i).forEach((name) => { dealt[name] = 'citizen'; });
    assert.equal(rules.validateRoster(names, dealt, {}), '', String(total));
  }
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
