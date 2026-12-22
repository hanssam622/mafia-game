const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = process.env.APP_URL || pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const out = process.env.QA_DIR || '/tmp/mafia-qa';
fs.mkdirSync(out, { recursive: true });

async function visible(page, selector) { return page.locator(selector).isVisible(); }
async function capture(page, name) {
  await page.waitForFunction(() => [...document.images].filter((img) => img.getClientRects().length).every((img) => img.complete && img.naturalWidth));
  await page.evaluate(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))); });
  await page.screenshot({ path: `${out}/${name}.png`, animations: 'disabled' });
}
// The older tests skip 최후 변론 (on by default) to go straight to the vote; `settings` turns it back on.
async function startFixture(browser, count = 17, viewport = { width: 1280, height: 720 }, settings = {}) {
  const context = await browser.newContext({ viewport });
  const errors = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
  const page = await context.newPage();
  const students = Array.from({ length: count }, (_, index) => `학생${String(index + 1).padStart(2, '0')}`);
  const roles = Object.fromEntries(students.map((name, index) => [name, ['mafia', 'police', 'reporter', 'doctor'][index] || 'citizen']));
  await page.goto(url);
  await page.evaluate(({ students, roles, settings }) => localStorage.setItem('mafiaGameState', JSON.stringify({ students, roles, muted: true, defenseOn: false, ...settings })), { students, roles, settings });
  await page.reload();
  page.on('dialog', (dialog) => dialog.accept());
  return { context, page, errors, students };
}
async function begin(page) {
  await page.getByRole('button', { name: '이 화면에서 설정', exact: true }).click();
  await page.locator('#teacherModal [data-action="start-game"]').click();
}
async function next(page) { await page.locator('#nextButton').click(); }
// A night choice starts empty: take the first student, as the board used to do by itself.
async function confirmTarget(page) {
  await page.evaluate(() => { if (state.focusedPlayerIndex < 0) moveFocusedPlayer(1); });
  await page.locator('[data-action="confirm-target"]').click();
}
async function goTo(page, mode) {
  for (let i = 0; i < 50; i += 1) {
    const current = await page.evaluate(() => currentInteractiveMode());
    if (current === mode) return;
    if (await page.evaluate(() => isTargetSelectionMode())) {
      await confirmTarget(page);
    }
    await next(page);
  }
  throw new Error(`Could not reach ${mode}`);
}
async function pick(page, name) {
  await page.locator(`#circleBoard [data-name="${name}"]`).click();
  await page.keyboard.press('Enter');
}
async function layout(page) {
  return page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON();
    return { message: box('#sceneMessage'), board: box('#circleBoard'), preview: box('#targetPreview'), content: box('.stage-content'), height: innerHeight, width: innerWidth,
      overflow: document.documentElement.scrollHeight > innerHeight,
      broken: [...document.querySelectorAll('img')].filter((img) => img.getClientRects().length && (!img.complete || !img.naturalWidth)).map((img) => img.src) };
  });
}

async function run() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  try {
    for (const count of [10, 17, 25]) {
      const { context, page, errors } = await startFixture(browser, count);
      await capture(page, 'lobby');
      await page.getByRole('button', { name: '이 화면에서 설정', exact: true }).click();
      await capture(page, `teacher-${count}`);
      const cards = await page.locator('#teacherGrid').evaluate((grid) => [...grid.querySelectorAll('strong')].map((el) => ({ width: el.clientWidth, scroll: el.scrollWidth, bottom: el.getBoundingClientRect().bottom, parentBottom: el.closest('.teacher-card').getBoundingClientRect().bottom })));
      assert.ok(cards.every((card) => card.scroll <= card.width + 1 && card.bottom <= card.parentBottom), 'Teacher labels must fit');
      await page.locator('#teacherModal [data-action="start-game"]').click();
      await goTo(page, 'mafiaTarget');
      await page.waitForFunction(() => [...document.querySelectorAll('#circleBoard img')].every((img) => img.complete && img.naturalWidth));
      const bounds = await layout(page);
      assert.ok(bounds.message.bottom <= bounds.board.y, 'Message overlaps roster');
      assert.ok(bounds.board.bottom <= bounds.preview.y, 'Roster overlaps preview');
      assert.ok(bounds.preview.bottom <= bounds.height - 60, 'Preview overflows stage');
      assert.equal(bounds.overflow, false);
      assert.deepEqual(bounds.broken, []);
      await capture(page, `selection-${count}`);
      const index = await page.evaluate(() => state.stepIndex);
      const before = await page.locator('.target-details strong').textContent();
      await page.keyboard.press('ArrowRight');
      assert.notEqual(await page.locator('.target-details strong').textContent(), before);
      assert.equal(await page.evaluate(() => state.stepIndex), index);
      assert.equal(await page.evaluate(() => state.pendingKill), '');
      await next(page);
      assert.equal(await page.evaluate(() => state.stepIndex), index, 'Unconfirmed target cannot be skipped');
      await page.keyboard.press('Enter');
      assert.ok(await page.evaluate(() => state.pendingKill));
      assert.equal(await page.evaluate(() => state.stepIndex), index);
      await next(page);
      await goTo(page, 'policeCheck');
      assert.equal(await page.locator('.player-token.targeted').count(), 0);
      await pick(page, '학생01');
      assert.equal(await page.locator('.police-card span').textContent(), 'O');
      await next(page);
      await goTo(page, 'reporterReveal');
      await pick(page, '학생02');
      await next(page);
      await goTo(page, 'doctorSave');
      const victim = await page.evaluate(() => state.pendingKill);
      await pick(page, victim);
      await next(page);
      await goTo(page, 'nightResult');
      assert.equal(await page.locator('.grave').count(), 0);
      assert.equal(await page.locator('#sceneMessage').textContent(), '아침이 되었습니다.');
      for (let i = 0; i < 5; i++) await next(page);
      assert.ok((await page.locator('#sceneMessage').textContent()).includes('살리는데 성공'));
      assert.equal(await page.locator('.grave').count(), 0);
      await capture(page, 'rescue');
      await next(page);
      assert.ok(await visible(page, '#newspaperReveal'));
      assert.ok((await page.locator('.newspaper-card strong').textContent()).includes('경찰'));
      await capture(page, 'newspaper');
      await next(page);
      await page.keyboard.press('ArrowLeft');
      assert.ok(await visible(page, '#newspaperReveal'), 'Published article should still render on revisit');
      await goTo(page, 'voteCandidate');
      await page.locator('#circleBoard [data-name="학생01"]').click();
      await page.locator('#circleBoard [data-name="학생04"]').click();
      await next(page);
      assert.equal(await page.locator('[data-action="execute-vote"]').isDisabled(), true, '투표 확정 waits for a vote');
      assert.ok((await page.locator('#voteStatus').textContent()).includes('0표'));
      await page.locator('.vote-row').nth(0).locator('[data-delta="1"]').click();
      await page.locator('.vote-row').nth(1).locator('[data-delta="1"]').click();
      await page.locator('[data-action="execute-vote"]').click();
      assert.ok(await visible(page, '#revoteButton'));
      assert.equal(await page.evaluate(() => state.dead.size), 0);
      await page.locator('#revoteButton').click();
      await page.locator('.vote-row').nth(1).locator('[data-delta="1"]').click();
      await page.locator('[data-action="execute-vote"]').click();
      assert.equal(await visible(page, '#sceneArt'), false);
      assert.equal(await page.locator('.grave').count(), 0);
      for (let i = 0; i < 2; i++) { await next(page); assert.equal(await visible(page, '#sceneArt'), false); }
      await next(page);
      assert.ok(await visible(page, '.result-wrong'));
      assert.ok(await visible(page, '#sceneArt'));
      assert.equal(await page.locator('.grave').count(), 1);
      assert.ok((await page.locator('.grave img').getAttribute('src')).includes('citizen'));
      await capture(page, 'innocent');
      await next(page);
      assert.equal(await page.evaluate(() => state.round), 2);
      assert.equal(await page.evaluate(() => state.policeTarget), '');
      await page.reload();
      assert.equal(await page.evaluate(() => state.sessionActive), false);
      assert.equal(await page.evaluate(() => state.students.length), count);
      assert.equal(await page.evaluate(() => state.dead.size), 0);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS: ${count} students, selection/rescue/news/tie/innocent/new round/reload`);
    }
    {
      // "아무도 죽이지 말자": off at first, one tap on the first screen turns it on, and it is remembered.
      const { context, page, errors } = await startFixture(browser, 10);
      const toggle = () => page.locator('#prepRoom [data-action="set-no-kill-vote"]');
      assert.equal(await toggle().getAttribute('aria-checked'), 'false');
      await toggle().click();
      await page.waitForFunction(() => state.noKillVote === true);
      await page.reload();
      assert.equal(await toggle().getAttribute('aria-checked'), 'true');
      await begin(page);
      await goTo(page, 'voteCandidate');
      await page.locator('#circleBoard [data-name="학생05"]').click();
      await page.locator('#circleBoard [data-name="학생06"]').click();
      await next(page);
      const rows = () => page.locator('#voteTally .vote-row strong').allTextContents();
      assert.deepEqual(await rows(), ['학생05', '학생06', '아무도 죽이지 말자']);
      // A tie with a student goes to a revote between those two choices.
      await page.locator('.vote-row').nth(0).locator('[data-delta="1"]').click();
      await page.locator('.vote-row').nth(2).locator('[data-delta="1"]').click();
      await page.locator('[data-action="execute-vote"]').click();
      await page.locator('#revoteButton').click();
      assert.deepEqual(await rows(), ['학생05', '아무도 죽이지 말자']);
      await page.locator('.vote-row').nth(1).locator('[data-delta="1"]').click();
      await page.locator('.vote-row').nth(1).locator('[data-delta="1"]').click();
      const deaths = await page.evaluate(() => [...state.dead]);
      const graves = await page.locator('.grave').count();
      await page.locator('[data-action="execute-vote"]').click();
      assert.match(await page.locator('#sceneMessage').textContent(), /아무도 죽지 않았습니다.*2표/);
      assert.deepEqual(await page.evaluate(() => [...state.dead]), deaths, 'the vote kills nobody');
      assert.equal(await page.locator('.grave').count(), graves);
      await capture(page, 'no-kill');
      await next(page);
      assert.equal(await page.evaluate(() => state.round), 2, 'sparing everyone moves straight on to the night');
      // Turned off in the teacher settings during the game: the next vote is the classic one.
      await page.evaluate(() => { teacherTab = 'rules'; openTeacherGuide(); });
      await page.locator('#teacherModal [data-action="set-no-kill-vote"]').click();
      await page.waitForFunction(() => state.noKillVote === false);
      await page.evaluate(() => closeTeacherGuide());
      await goTo(page, 'voteCandidate');
      const suspect = await page.evaluate(() => alivePlayers().at(-1));
      await page.locator(`#circleBoard [data-name="${suspect}"]`).click();
      await next(page);
      assert.deepEqual(await rows(), [suspect]);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: "아무도 죽이지 말자" switch, tie revote, nobody dies, turned off mid-game');
    }
    {
      // Speed mode (2 out), 최후 변론, a role claim, the reporter's proof, and the timer.
      const { context, page, errors } = await startFixture(browser, 10, undefined, { defenseOn: true, votesOut: 2, timers: { discuss: 30, defense: 45 } });
      assert.equal(await page.locator('#prepRoom [data-action="set-votes-out"][data-count="2"]').getAttribute('aria-checked'), 'true');
      assert.equal(await page.locator('#prepRoom [data-action="set-defense"]').getAttribute('aria-checked'), 'true');
      assert.equal(await page.locator('#prepRoom [data-action="open-rule-settings"]').textContent(), '타이머 2개 켬');
      assert.match(await page.locator('#prepRoom [data-action="open-rule-settings"]').getAttribute('title'), /낮 토론 30초/);
      await begin(page);
      await goTo(page, 'mafiaTarget');
      await pick(page, '학생10');
      await next(page);
      await goTo(page, 'reporterReveal');
      await pick(page, '학생02');
      await next(page);
      await goTo(page, 'doctorSave');
      await pick(page, '학생10');
      await next(page);
      // A claim recorded by the teacher: the board shows the claimed role, marked as a claim.
      await page.evaluate(() => { teacherTab = 'students'; openTeacherGuide(); });
      await page.locator('#teacherModal select[data-declare="학생05"]').selectOption('doctor');
      await page.waitForFunction(() => state.declared['학생05'] === 'doctor');
      await page.evaluate(() => closeTeacherGuide());
      // The discussion has a 30 second clock; it pauses and resumes, and moves on when it runs out.
      for (let i = 0; i < 20 && await page.evaluate(() => !(STEPS[state.stepIndex]?.phase === 'day' && !STEPS[state.stepIndex]?.mode)); i++) {
        if (await page.evaluate(() => isTargetSelectionMode())) await confirmTarget(page);
        await next(page);
      }
      assert.equal(await page.evaluate(() => state.dead.size), 0, 'the doctor saved 학생10');
      await page.waitForSelector('#timerPill:not(.is-hidden)');
      assert.match(await page.locator('#timerPill').textContent(), /낮 토론0:(30|29)/);
      await page.locator('#timerPill').click();
      await page.waitForFunction(() => timerRun.paused);
      await page.locator('#timerPill').click();
      await page.waitForFunction(() => !timerRun.paused);
      // +30초 lengthens the discussion without restarting it.
      const leftBefore = await page.evaluate(() => timerLeft());
      await page.locator('#timerExtend').click();
      assert.ok(await page.evaluate(() => timerLeft()) > leftBefore + 25000);
      await page.evaluate(() => { timerRun.endsAt = Date.now() - 1; });
      await page.waitForFunction(() => STEPS[state.stepIndex]?.mode === 'voteCandidate');
      assert.equal(await page.locator('#circleBoard [data-name="학생05"] .role-tag').textContent(), '나는 의사!');
      assert.match(await page.locator('#circleBoard [data-name="학생05"] img').getAttribute('src'), /doctor/);
      assert.equal(await page.locator('#circleBoard [data-name="학생02"] .role-tag').textContent(), '확정 경찰');
      await page.locator('#circleBoard [data-name="학생05"]').click();
      await page.locator('#circleBoard [data-name="학생06"]').click();
      await page.locator('#circleBoard [data-name="학생07"]').click();
      assert.equal(await page.locator('#nextButton').textContent(), '최후 변론');
      await next(page);
      // 최후 변론: the three stand full-body, one lit at a time.
      assert.ok(await visible(page, '#defenseStage'));
      assert.equal(await visible(page, '#circleBoard'), false);
      assert.equal(await page.locator('.defense-person').count(), 3);
      assert.equal(await page.locator('.defense-person.is-speaking').getAttribute('data-name'), '학생05');
      assert.match(await page.locator('#sceneMessage').textContent(), /학생05 학생 차례 \(1 \/ 3\)/);
      assert.equal(await page.locator('#nextButton').textContent(), '다음 사람');
      await capture(page, 'defense');
      await next(page);
      assert.equal(await page.locator('.defense-person.is-speaking').getAttribute('data-name'), '학생06');
      await page.locator('[data-action="prev-step"]').click();
      assert.equal(await page.locator('.defense-person.is-speaking').getAttribute('data-name'), '학생05', '이전 goes back one speaker');
      await next(page);
      // The speaking time runs out: the turn passes on by itself.
      await page.waitForFunction(() => timerRun?.key === `defense:${state.round}:1`);
      await page.evaluate(() => { timerRun.endsAt = Date.now() - 1; });
      await page.waitForFunction(() => state.defense.index === 2);
      assert.equal(await page.locator('#nextButton').textContent(), '투표 시작');
      await next(page);
      assert.ok(await visible(page, '#voteModal'));
      assert.equal(await page.locator('#voteModalTitle').textContent(), '투표 진행 · 2명 탈락');
      // A tie at the cut: the leader is out, the tied two vote again for the last seat.
      const add = async (row, times) => { for (let i = 0; i < times; i++) await page.locator('.vote-row').nth(row).locator('[data-delta="1"]').click(); };
      await add(0, 3); await add(1, 2); await add(2, 2);
      await page.locator('[data-action="execute-vote"]').click();
      assert.match(await page.locator('#voteStatus').textContent(), /학생05 학생은 탈락이 정해졌습니다.*학생06, 학생07끼리 다시 투표해 1명/);
      await page.locator('#revoteButton').click();
      assert.equal(await page.locator('#voteModalTitle').textContent(), '투표 진행 · 1명 탈락');
      assert.deepEqual(await page.locator('#voteTally .vote-row strong').allTextContents(), ['학생06', '학생07']);
      await add(1, 1);
      await page.locator('[data-action="execute-vote"]').click();
      assert.match(await page.locator('#sceneMessage').textContent(), /학생05\(3표\), 학생07\(1표\) 학생이 탈락했습니다/);
      assert.equal(await page.locator('.grave').count(), 0);
      for (let i = 0; i < 3; i++) await next(page);
      assert.equal(await page.locator('.grave').count(), 1, 'the first is revealed before the second');
      assert.match(await page.locator('#sceneMessage').textContent(), /학생05 학생은.*아니었습니다/);
      for (let i = 0; i < 3; i++) await next(page);
      assert.equal(await page.locator('.grave').count(), 2);
      assert.match(await page.locator('#sceneMessage').textContent(), /학생07 학생은/);
      await next(page);
      assert.equal(await page.evaluate(() => state.round), 2);
      assert.deepEqual(await page.evaluate(() => [...state.dead].filter((name) => ['학생05', '학생07'].includes(name)).sort()), ['학생05', '학생07']);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: speed mode tie revote, 최후 변론 turns and timer, claimed/confirmed tags');
    }
    const { context, page, errors } = await startFixture(browser, 25);
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: '교사용 창 열기', exact: true }).click();
    const popup = await popupPromise;
    await popup.waitForFunction(() => document.querySelector('#connectionStatus').textContent === '게임 화면 연결됨');
    await popup.locator('[data-action="set-teacher-role"][data-role="mafia"]:visible').click();
    await popup.locator('#teacherWindowGrid [data-action="assign-role"][data-name="학생05"]').click();
    await page.waitForFunction(() => state.roles['학생05'] === 'mafia');
    await popup.getByRole('button', { name: '직업 설정', exact: true }).click();
    await popup.locator('[data-role-enabled="bodyguard"]:visible').check();
    await page.waitForFunction(() => state.enabledRoles.bodyguard);
    await capture(popup, 'roles');
    await popup.getByRole('button', { name: '게임 규칙', exact: true }).click();
    await popup.locator('[data-action="set-no-kill-vote"]:visible').click();
    await page.waitForFunction(() => state.noKillVote === true);
    await popup.waitForFunction(() => [...document.querySelectorAll('[data-action="set-no-kill-vote"]')].some((el) => el.getClientRects().length && el.getAttribute('aria-checked') === 'true'));
    await popup.locator('[data-action="set-votes-out"][data-count="2"]:visible').click();
    await page.waitForFunction(() => state.votesOut === 2);
    await popup.locator('[data-timer="discuss"]:visible').selectOption('60');
    await page.waitForFunction(() => state.timers.discuss === 60);
    await popup.waitForFunction(() => document.querySelector('[data-action="set-votes-out"][data-count="2"]:not([hidden])')?.getAttribute('aria-checked') === 'true');
    await capture(popup, 'rules');
    await popup.getByRole('button', { name: '학생 배정', exact: true }).click();
    await popup.locator('[data-action="start-game"]:visible').click();
    await page.waitForFunction(() => state.sessionActive);
    await goTo(page, 'mafiaTarget');
    await pick(page, '학생06');
    const step = await page.evaluate(() => state.stepIndex);
    await popup.getByRole('button', { name: '음향', exact: true }).click();
    await popup.locator('[data-setting="musicVolume"]:visible').fill('25');
    await popup.locator('[data-setting="musicVolume"]:visible').dispatchEvent('change');
    await page.waitForFunction(() => state.musicVolume === .25);
    assert.equal(await page.evaluate(() => state.stepIndex), step);
    assert.equal(await page.evaluate(() => state.pendingKill), '학생06');
    assert.ok(await popup.locator('[data-action="assign-role"]').first().isDisabled());
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS: file:// teacher popup command/snapshot sync without resetting night action');
  } finally { await browser.close(); }
}
module.exports = { startFixture, begin, next, goTo, pick, layout, capture, visible, url, run };
if (require.main === module) run().catch((error) => { console.error(error); process.exitCode = 1; });
