// Board + tablets through the real relay. Start it first:
//   (cd relay && npx wrangler dev --port 8799)
//   APP_ORIGIN=http://127.0.0.1:8799 node tests/tablet.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:8799';
const out = process.env.QA_DIR || '/tmp/mafia-qa';
fs.mkdirSync(out, { recursive: true });

const students = ['가윤', '나래', '다온', '라희', '마루', '바다'];
const roles = { 가윤: 'mafia', 나래: 'police', 다온: 'doctor', 라희: 'citizen', 마루: 'citizen', 바다: 'reporter' };
const withTablet = students.slice(0, 5); // 바다 has no tablet; the teacher fills in for them.
const picked = { 가윤: 'female', 나래: 'female', 다온: 'male', 라희: 'female', 마루: 'male' };

// Where to press. The page may be drawing itself anew at that very moment, and then there is no box yet.
async function boxOf(locator) {
  for (let i = 0; i < 40; i += 1) {
    const box = await locator.boundingBox();
    if (box) return box;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`nothing to press: ${locator}`);
}

async function shot(page, name) {
  await page.waitForFunction(() => [...document.images].filter((img) => img.getClientRects().length).every((img) => img.complete));
  await page.screenshot({ path: `${out}/tablet-${name}.png`, animations: 'disabled' });
}
async function next(board) { await board.locator('#nextButton').click(); }
async function stepMode(board) { return board.evaluate(() => STEPS[state.stepIndex]?.mode || ''); }
async function advanceTo(board, mode) {
  for (let i = 0; i < 30; i += 1) {
    if (await stepMode(board) === mode) return;
    await next(board);
  }
  throw new Error(`Could not reach ${mode}`);
}
async function screenOf(page) {
  return page.evaluate(() => document.querySelector('#screen').textContent.replace(/\s+/g, ' ').trim());
}
async function waitScreen(page, text) {
  await page.waitForFunction((needle) => document.querySelector('#screen').textContent.includes(needle), text, { timeout: 8000 });
}
async function hold(page, selector, read) {
  const box = await boxOf(page.locator(selector));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const value = await read();
  await page.mouse.up();
  return value;
}

async function run() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [];
  try {
    const board = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    board.on('pageerror', (error) => errors.push(`board: ${error.message}`));
    board.on('dialog', (dialog) => dialog.accept());
    await board.goto(`${origin}/index.html`);
    await board.evaluate(({ students, roles }) => {
      localStorage.clear();
      localStorage.setItem('mafiaGameState', JSON.stringify({ students, roles, rolesDealt: true, muted: true, defenseOn: false, playMode: 'tablet', joinMode: 'roster' }));
    }, { students, roles });
    await board.reload();
    await board.waitForFunction(() => state.tablet.status === 'online');
    assert.equal(await board.locator('#prepRoom .join-qr svg').count(), 1, 'prep room shows a QR code');
    const joinUrl = await board.evaluate(() => state.tablet.joinUrl);
    assert.match(joinUrl, /\/play\.html#[1-9][0-9]{4}\.[A-Za-z0-9_-]{22}$/);
    assert.equal(await board.locator('#prepRoom .join-code').getAttribute('aria-label'), `방 번호 ${await board.evaluate(() => state.tablet.roomCode)}`);

    const tablets = {};
    for (const name of withTablet) {
      const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 } })).newPage();
      page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
      await page.goto(joinUrl);
      await page.locator(`[data-claim="${name}"]`).click();
      // Each student says which character they are before taking the seat.
      assert.equal(await page.locator('[data-action="claim"]').isDisabled(), true, 'a character must be picked first');
      await page.locator(`.confirm-sheet [data-gender="${picked[name]}"]`).click();
      if (name === '가윤') await shot(page, 'claim');
      await page.locator('[data-action="claim"]').click();
      await waitScreen(page, '준비 완료');
      tablets[name] = page;
    }
    // A second device cannot take a name that is already seated.
    const intruder = await (await browser.newContext({ viewport: { width: 820, height: 1180 } })).newPage();
    await intruder.goto(joinUrl);
    await intruder.waitForSelector('[data-claim]');
    assert.equal(await intruder.locator('[data-claim="가윤"]').isDisabled(), true, 'claimed names are disabled');
    await intruder.close();

    await board.waitForFunction(() => Object.keys(state.tablet.online).length === 5);
    assert.deepEqual(await board.evaluate((names) => Object.fromEntries(names.map((name) => [name, state.genders[name]])), withTablet), picked, 'students pick their own character');
    assert.equal(await board.locator('#prepRoom .seat.is-on').count(), 5);
    assert.equal(await board.locator('#prepRoom .seat.is-none').count(), 1, '바다 has not joined');
    await shot(board, 'board-lobby');
    await shot(tablets['가윤'], 'wait');

    // Started from the board itself; 바다 has no tablet, so the board asks first (accepted above).
    await board.locator('#prepRoom [data-action="start-game"]').click();
    assert.equal(await stepMode(board), 'roleCheck');
    assert.deepEqual(await board.evaluate(() => ({ ...state.roles })), roles, 'roles set up beforehand are kept');
    assert.match(await board.locator('#tabletQrButton').textContent(), /5\/6/);
    await board.waitForSelector('#tabletProgress:not(.is-hidden)');

    for (const name of withTablet) {
      const page = tablets[name];
      await page.waitForSelector('[data-hold="role"]');
      assert.equal(await page.locator('[data-action="ack"]').isDisabled(), true, 'ack waits until the card was seen');
      assert.equal(await page.locator('.card-front').isVisible(), false, 'role stays hidden until held');
      const label = await hold(page, '[data-hold="role"]', () => page.locator('.card-front strong').textContent());
      assert.equal(label, { mafia: '마피아', police: '경찰', doctor: '의사', citizen: '시민' }[roles[name]]);
      if (name === '나래') {
        await page.locator('[data-hold="role"]').hover();
        await page.mouse.down();
        await shot(page, 'role-open');
        await page.mouse.up();
      }
      await page.locator('[data-action="ack"]').click();
    }
    await board.waitForFunction(() => tabletAckCount().done === 5);
    await shot(board, 'board-rolecheck');

    await advanceTo(board, 'tabletNight');
    for (const name of withTablet) await tablets[name].waitForSelector('[data-pick]');
    // The night screen reads the same for every role; what to pick shows only while 내 정보 is held.
    assert.match(await screenOf(tablets['라희']), /한 명을 골라 주세요/);
    assert.doesNotMatch(await screenOf(tablets['가윤']), /습격/);
    assert.match(await hold(tablets['라희'], '#infoButton', () => tablets['라희'].locator('#infoSheet .night-task').textContent()), /가장 의심되는 사람/);
    assert.match(await hold(tablets['가윤'], '#infoButton', () => tablets['가윤'].locator('#infoSheet .night-task').textContent()), /습격할 사람/);
    // Every role gets the same list; a choice the role cannot make only says so when tapped.
    const listOf = (page) => page.locator('[data-pick]').evaluateAll((cards) => cards.map((card) => card.dataset.pick));
    const mafiaList = await listOf(tablets['가윤']);
    for (const name of withTablet) assert.deepEqual(await listOf(tablets[name]), mafiaList, `${name} sees the same night list`);
    await tablets['가윤'].locator('[data-pick="가윤"]').click();
    assert.equal(await tablets['가윤'].locator('.pick-card.is-selected').count(), 0, 'mafia cannot target their own team');
    assert.match(await screenOf(tablets['가윤']), /고를 수 없어요/);

    const picks = { 가윤: '라희', 나래: '가윤', 다온: '마루', 라희: '마루', 마루: '다온' };
    for (const [name, target] of Object.entries(picks)) {
      const page = tablets[name];
      await page.locator(`[data-pick="${target}"]`).click();
      await page.locator('[data-action="confirm-pick"]').click();
      await waitScreen(page, '선택 완료');
    }
    await shot(tablets['가윤'], 'night-done');

    // The teacher picks for the reporter, who has no tablet, from the tablet tab.
    await board.evaluate(() => openTeacherGuide());
    await board.locator('#teacherModal [data-action="teacher-tab"][data-tab="tablet"]').click();
    // On the board itself roles and night picks stay hidden until the teacher asks to see them.
    assert.equal(await board.locator('#teacherModal select[data-proxy="pick"]').count(), 0);
    assert.doesNotMatch(await board.locator('#teacherModal .tablet-table').textContent(), /마피아|→/);
    await board.locator('#teacherModal [data-action="toggle-board-secrets"]').click();
    await board.locator('#teacherModal select[data-proxy="pick"][data-name="바다"]').selectOption('나래');
    await board.waitForFunction(() => state.tablet.night.confirmed['바다'] === true);
    await shot(board, 'teacher-tablet-tab');
    await board.evaluate(() => closeTeacherGuide());
    await board.waitForFunction(() => tabletNightCount().done === 6);

    await next(board);
    const night = await board.evaluate(() => ({ kill: state.pendingKill, saved: state.protectedName, police: state.policeTarget, reporter: state.reporterTarget }));
    assert.deepEqual(night, { kill: '라희', saved: '마루', police: '가윤', reporter: '나래' });
    for (const name of withTablet) await waitScreen(tablets[name], '칠판을 보세요');

    // Only the police tablet learns the investigation result.
    const note = await hold(tablets['나래'], '#infoButton', () => tablets['나래'].locator('#infoSheet .notes').textContent());
    assert.match(note, /가윤.*O/);
    // Everyone gets the same button for last night; only the police find a result inside.
    const report = (page) => hold(page, '[data-hold="report"]', () => page.locator('#infoSheet').textContent());
    assert.match(await report(tablets['나래']), /가윤\s*O\s*마피아예요/);
    assert.match(await report(tablets['라희']), /새로 알게 된 것이 없어요/);
    assert.equal(await screenOf(tablets['나래']), await screenOf(tablets['라희']), 'the police screen looks like any other');
    const citizenNotes = await hold(tablets['라희'], '#infoButton', () => tablets['라희'].locator('#infoSheet .notes').count());
    assert.equal(citizenNotes, 0);

    // A reconnecting tablet comes back to its own seat, not the lobby.
    await tablets['마루'].reload();
    await waitScreen(tablets['마루'], '칠판을 보세요');

    await advanceTo(board, 'reporterNews');
    await waitScreen(tablets['라희'], '탈락했어요');
    await advanceTo(board, 'voteCandidate');
    // Students nominate suspects on their tablets; the board shows only how many picked each.
    const nominations = { 가윤: '나래', 나래: '가윤', 다온: '가윤', 마루: '가윤' };
    for (const [name, target] of Object.entries(nominations)) {
      const page = tablets[name];
      await page.waitForSelector('[data-nominate]');
      assert.equal(await page.locator(`[data-nominate="${name}"]`).count(), 0, 'no one nominates themself');
      await page.locator(`[data-nominate="${target}"]`).click();
      if (name === '가윤') await shot(page, 'nominate');
      await page.locator('[data-action="confirm-nominate"]').click();
      await waitScreen(page, '지목 완료');
    }
    assert.equal(await tablets['라희'].locator('[data-nominate]').count(), 0, 'dead students do not nominate');
    await board.waitForFunction(() => tabletNominationCount().done === 4);
    assert.equal(await board.locator('#circleBoard [data-name="가윤"] .nominate-count').textContent(), '3');
    assert.match(await board.locator('#sceneMessage').textContent(), /4 \/ 5명/);
    await board.locator('#circleBoard [data-name="다온"]').click();
    assert.equal(await board.evaluate(() => state.selectedVoteCandidates.size), 0, 'the teacher waits for the nominations');
    await shot(board, 'board-nominate');
    // 바다 has no tablet: the teacher nominates for them, and the last nomination closes the round.
    await board.evaluate(() => tabletNominate('바다', '나래', true));
    assert.deepEqual(await board.evaluate(() => [...state.selectedVoteCandidates].sort()), ['가윤', '나래']);
    assert.match(await board.locator('#sceneMessage').textContent(), /후보 2명/);
    await waitScreen(tablets['다온'], '투표 후보');
    await next(board);
    await board.waitForSelector('#voteModal:not(.is-hidden) .vote-row.is-sealed');
    assert.equal(await board.locator('[data-action="reveal-ballot"]').isVisible(), true);
    assert.equal(await tablets['라희'].locator('[data-vote]').count(), 0, 'dead students do not vote');

    const ballots = { 가윤: '나래', 나래: '가윤', 다온: '가윤', 마루: '가윤' };
    for (const [name, target] of Object.entries(ballots)) {
      const page = tablets[name];
      await page.waitForSelector('[data-vote]');
      await page.locator(`[data-vote="${target}"]`).click();
      await page.locator('[data-action="cast-vote"]').click();
      await waitScreen(page, '투표 완료');
    }
    // Tablets show "voted" right away; the board hears about it one network hop later.
    await board.waitForFunction(() => /4 \/ 5/.test(document.querySelector('#voteStatus').textContent));
    await shot(board, 'board-ballot');
    await board.evaluate(() => tabletVote('바다', '가윤'));
    await board.waitForSelector('#voteModal [data-action="execute-vote"]:not(.is-hidden)');
    assert.deepEqual(await board.evaluate(() => [...state.votes]), [['가윤', 4], ['나래', 1]]);
    await board.locator('#voteModal [data-action="execute-vote"]').click();
    for (let i = 0; i < 6 && !['mafia', 'citizen'].includes(await board.evaluate(() => state.phase)); i += 1) await next(board);
    assert.equal(await board.evaluate(() => state.phase), 'citizen');
    // First end screen: the victory title with each mafia student in their own art.
    const lineup = (page) => page.locator('#roleReveal .reveal-person').evaluateAll((items) => items.map((item) => [item.dataset.name, item.dataset.role, item.classList.contains('is-dead'), item.querySelector('img').getAttribute('src')]));
    await board.waitForSelector('#roleReveal:not([hidden]) .reveal-person');
    assert.deepEqual(await lineup(board), [['가윤', 'mafia', true, './assets/mafia-female-cutout.webp']]);
    assert.match(await board.locator('#roleReveal .reveal-caption').textContent(), /마피아 진영\s*1명/);
    assert.equal(await board.locator('#victoryTitle').isVisible(), true);
    assert.equal(await board.locator('#nextButton').textContent(), '직업 공개');
    assert.equal(await board.locator('[data-action="prev-step"]').isDisabled(), true);
    await shot(board, 'board-victory');
    // Second end screen: the special citizen roles, one figure each; plain citizens are left out.
    await next(board);
    await board.waitForSelector('#roleReveal .reveal-heading');
    const badaArt = `./assets/reporter-${await board.evaluate(() => state.genders['바다'])}-cutout.webp`;
    assert.deepEqual(await lineup(board), [['나래', 'police', false, './assets/police-female-cutout.webp'], ['바다', 'reporter', false, badaArt], ['다온', 'doctor', false, './assets/doctor-male-cutout.webp']]);
    assert.equal(await board.locator('#victoryTitle').isVisible(), false);
    assert.equal(await board.locator('#nextButton').textContent(), '다음 게임 준비');
    await shot(board, 'board-roles');
    await board.locator('[data-action="prev-step"]').click();
    await board.waitForSelector('#roleReveal .reveal-caption');
    assert.equal(await board.evaluate(() => state.sessionActive), true, 'going back stays in the finished game');
    await next(board);
    await board.waitForSelector('#roleReveal .reveal-heading');


    await waitScreen(tablets['다온'], '우리 진영이 이겼어요');
    await waitScreen(tablets['가윤'], '아쉽게 졌어요');
    await shot(tablets['다온'], 'end');

    // The next game deals new roles; tablets stay seated and wait for it.
    await next(board);
    assert.equal(await board.evaluate(() => state.sessionActive), false);
    assert.equal(await board.evaluate(() => state.rolesDealt), false);
    assert.ok(await board.evaluate(() => state.students.every((name) => state.roles[name] === 'citizen')));
    await board.waitForSelector('#prepRoom [data-action="start-game"]');
    await waitScreen(tablets['다온'], '준비 완료');
    assert.deepEqual(errors, []);
    console.log('tablet flow (roster) ok');
  } finally {
    await browser.close();
  }
}

// Students type the room number and their own name; the board deals roles when the game starts.
async function runTyped() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [];
  try {
    const board = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    board.on('pageerror', (error) => errors.push(`board: ${error.message}`));
    board.on('dialog', (dialog) => dialog.accept());
    await board.goto(`${origin}/index.html`);
    await board.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('mafiaGameState', JSON.stringify({ students: ['명단학생'], muted: true, defenseOn: false, playMode: 'tablet' }));
    });
    await board.reload();
    await board.waitForFunction(() => state.tablet.status === 'online');
    assert.equal(await board.evaluate(() => state.joinMode), 'type', 'typing names is the default');
    assert.deepEqual(await board.evaluate(() => state.students), [], 'typed rooms start empty; the saved roster is kept aside');
    const room = await board.evaluate(() => state.tablet.roomCode);
    const joinUrl = await board.evaluate(() => state.tablet.joinUrl);

    const open = async (label) => {
      const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 } })).newPage();
      page.on('pageerror', (error) => errors.push(`${label}: ${error.message}`));
      return page;
    };
    const typeName = async (page, name, gender = 'female') => {
      await page.waitForSelector('#nameInput');
      await page.locator('#nameInput').fill(name);
      await page.locator(`[data-gender="${gender}"]`).click();
      await page.locator('#nameForm [type="submit"]').click();
    };

    // By room number on the keypad, without the QR link.
    const first = await open('first');
    await first.goto(`${origin}/play`);
    await first.waitForSelector('.keypad');
    for (const digit of room) await first.locator(`[data-key="${digit}"]`).click();
    await typeName(first, '가온');
    await waitScreen(first, '준비 완료');
    await shot(first, 'typed-wait');

    // A second tablet cannot take the same name.
    const second = await open('second');
    await second.goto(`${origin}/play.html`);
    await second.keyboard.type(room);
    await typeName(second, '가온', 'male');
    await second.waitForSelector('.form-error');
    assert.match(await second.locator('.form-error').textContent(), /번호를 붙여/);
    await typeName(second, '나온', 'male');
    await waitScreen(second, '준비 완료');

    const names = ['다온', '라온', '마온', '바온'];
    const others = {};
    for (const name of names) {
      const page = await open(name);
      await page.goto(joinUrl);
      await typeName(page, name);
      await waitScreen(page, '준비 완료');
      others[name] = page;
    }
    await board.waitForFunction(() => state.students.length === 6 && tabletJoinStats().on === 6);
    assert.equal(await board.evaluate(() => state.genders['나온']), 'male');
    await shot(board, 'typed-lobby');

    // Renaming on the tablet replaces the old name.
    await others['바온'].locator('[data-action="unclaim"]').click();
    await others['바온'].waitForSelector('#nameInput');
    await board.waitForFunction(() => !state.students.includes('바온'));
    await typeName(others['바온'], '사온');
    await waitScreen(others['바온'], '준비 완료');

    // The teacher taps a name on the board to take it out.
    await board.locator('#prepRoom [data-action="remove-seat"][data-name="라온"]').click();
    await others['라온'].waitForSelector('#nameInput');
    assert.equal(await board.locator('#prepRoom [data-action="start-game"]').isDisabled(), false, '5 students can start');
    await typeName(others['라온'], '라온');
    await board.waitForFunction(() => state.students.length === 6 && tabletJoinStats().on === 6);

    // Candidate picking is a teacher setting; students nominate by default.
    assert.equal(await board.evaluate(() => state.candidateMode), 'students');
    await board.getByRole('button', { name: '이 화면에서 설정', exact: true }).click();
    await board.locator('#teacherModal [data-action="teacher-tab"][data-tab="tablet"]').click();
    await board.locator('#teacherModal [data-action="set-candidate-mode"][data-mode="teacher"]').click();
    assert.equal(await board.evaluate(() => JSON.parse(localStorage.getItem('mafiaGameState')).candidateMode), 'teacher');
    await board.locator('#teacherModal [data-action="set-candidate-mode"][data-mode="students"]').click();
    await board.keyboard.press('Escape');

    // Start deals roles from 직업 설정 (mafia 2, police 1, reporter 1, doctor 1 by default).
    assert.equal(await board.evaluate(() => state.rolesDealt), false);
    await board.locator('#prepRoom [data-action="start-game"]').click();
    assert.equal(await stepMode(board), 'roleCheck');
    const dealt = await board.evaluate(() => state.students.map((name) => state.roles[name]).sort());
    assert.deepEqual(dealt, ['citizen', 'doctor', 'mafia', 'mafia', 'police', 'reporter']);
    await first.waitForSelector('[data-hold="role"]');
    assert.equal(await first.locator('#topBar').isVisible(), false, 'no way out once the game is on');

    // A new name cannot join a game that already started.
    const late = await open('late');
    await late.goto(joinUrl);
    await typeName(late, '늦게');
    await late.waitForSelector('.form-error');
    assert.match(await late.locator('.form-error').textContent(), /이미 시작/);

    // Ending mid-game keeps roles, so the same game can be replayed.
    const before = await board.evaluate(() => ({ ...state.roles }));
    await board.evaluate(() => resetSession());
    assert.deepEqual(await board.evaluate(() => ({ ...state.roles })), before);
    assert.equal(await board.evaluate(() => state.rolesDealt), true);
    assert.deepEqual(errors, []);
    console.log('tablet flow (typed names) ok');
  } finally {
    await browser.close();
  }
}

// Things that once went wrong in class: lost taps, dead connections, blocked picks, changed candidates.
async function runTrouble() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const names = ['가윤', '나래', '다온', '라희', '마루', '바다', '사랑', '아름'];
  const cast = { 가윤: 'mafia', 나래: 'police', 다온: 'roleblocker', 라희: 'mafia' };
  try {
    const board = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    board.on('dialog', (dialog) => dialog.accept());
    await board.goto(`${origin}/index.html`);
    await board.evaluate(({ names, cast }) => {
      localStorage.clear();
      localStorage.setItem('mafiaGameState', JSON.stringify({ students: names, roles: cast, rolesDealt: true, enabledRoles: { roleblocker: true }, muted: true, defenseOn: false, playMode: 'tablet', joinMode: 'roster' }));
    }, { names, cast });
    await board.reload();
    await board.waitForFunction(() => state.tablet.status === 'online');
    const police = await (await browser.newContext({ viewport: { width: 962, height: 500 } })).newPage();
    let opened = 0;
    let dead = 0;
    await police.routeWebSocket(/relay/, (socket) => {
      const id = ++opened;
      const server = socket.connectToServer();
      socket.onMessage((message) => { if (dead !== id) server.send(message); });
      server.onMessage((message) => { if (dead !== id) socket.send(message); });
    });
    await police.goto(await board.evaluate(() => state.tablet.joinUrl));

    // A friend takes a seat while a finger is on a name: the tap still counts.
    await police.waitForSelector('[data-claim="나래"]');
    const box = await boxOf(police.locator('[data-claim="나래"]'));
    await police.mouse.move(box.x + 20, box.y + 20);
    await police.mouse.down();
    await board.evaluate(() => { state.tablet.claims['아름'] = 'x'.repeat(24); saveState(); });
    await police.waitForTimeout(400);
    await police.mouse.up();
    await police.locator('.confirm-sheet [data-gender="female"]').click();
    await police.locator('[data-action="claim"]').click();
    await waitScreen(police, '준비 완료');

    await board.locator('#prepRoom [data-action="start-game"]').click();
    const onNext = await board.evaluate(() => {
      const box = document.querySelector('#nextButton').getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((x) => document.elementFromPoint(box.left + box.width * x, box.top + box.height / 2)?.id === 'nextButton');
    });
    assert.equal(onNext, true, 'nothing covers the next button');

    // The QR card covers the stage, so keys do not move the game behind it.
    await board.locator('#tabletQrButton').click();
    const step = await board.evaluate(() => state.stepIndex);
    await board.keyboard.press('ArrowRight');
    assert.equal(await board.evaluate(() => state.stepIndex), step);
    await board.keyboard.press('Escape');
    assert.equal(await board.locator('#tabletLobby').isVisible(), false);

    // The connection dies without closing just before the police choose: the choice arrives anyway.
    await advanceTo(board, 'tabletNight');
    await police.waitForSelector('[data-pick]');
    dead = opened;
    await police.locator('[data-pick="가윤"]').click();
    await police.locator('[data-action="confirm-pick"]').click();
    await board.waitForFunction(() => state.tablet.night.picks['나래'] === '가윤' && state.tablet.night.confirmed['나래'], null, { timeout: 20000 });

    // Only the blocked mafia student chose a target: nobody is attacked.
    await board.evaluate(() => { tabletPick('다온', '가윤', true); tabletPick('가윤', '사랑', true); });
    await next(board);
    assert.equal(await board.evaluate(() => state.pendingKill), '');
    assert.match(await hold(police, '[data-hold="report"]', () => police.locator('#infoSheet').textContent()), /가윤\s*O/);

    // Candidates changed after the vote was opened: the new ballot has the new candidates.
    await advanceTo(board, 'voteCandidate');
    await board.evaluate(() => alivePlayers().forEach((name) => tabletNominate(name, name === '바다' ? '마루' : '바다', true)));
    await next(board);
    await board.locator('#voteModal .modal-footer [data-action="close-vote"]').click();
    await board.evaluate(() => { handlePlayerPick('바다', 'voteCandidate'); handlePlayerPick('마루', 'voteCandidate'); handlePlayerPick('사랑', 'voteCandidate'); });
    const chosen = await board.evaluate(() => [...state.selectedVoteCandidates].sort());
    await next(board);
    assert.deepEqual(await board.evaluate(() => [...state.tablet.ballot.candidates].sort()), chosen);

    // The police forgot to choose: the tablet says so, and the newest note is on screen.
    await board.evaluate(() => {
      const target = state.tablet.ballot.candidates[0];
      alivePlayers().forEach((name) => tabletVote(name, target));
      executeVote();
    });
    await advanceTo(board, 'tabletNight');
    await next(board);
    await police.waitForFunction(() => document.querySelector('[data-hold="report"]')?.textContent.includes('2일차'));
    assert.match(await hold(police, '[data-hold="report"]', () => police.locator('#infoSheet').textContent()), /고르지 않았어요/);
    const first = await hold(police, '#infoButton', () => police.locator('#infoSheet .notes li').first().evaluate((item) => ({ text: item.textContent, top: item.getBoundingClientRect().top, bottom: item.getBoundingClientRect().bottom })));
    assert.ok(/2일차/.test(first.text) && first.top >= 0 && first.bottom <= 500, 'the newest note is visible on a short screen');
    console.log('tablet flow (trouble) ok');
  } finally {
    await browser.close();
  }
}

// "아무도 죽이지 말자" on a tablet ballot, in the teacher's proxy vote, and as the result.
async function runNoKill() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const names = ['가윤', '나래', '다온', '라희', '마루', '바다'];
  const cast = { 가윤: 'mafia', 나래: 'police' };
  try {
    const board = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    board.on('dialog', (dialog) => dialog.accept());
    await board.goto(`${origin}/index.html`);
    await board.evaluate(({ names, cast }) => {
      localStorage.clear();
      localStorage.setItem('mafiaGameState', JSON.stringify({ students: names, roles: cast, rolesDealt: true, muted: true, defenseOn: false, playMode: 'tablet', joinMode: 'roster', candidateMode: 'teacher', noKillVote: true }));
    }, { names, cast });
    await board.reload();
    await board.waitForFunction(() => state.tablet.status === 'online');
    const pad = await (await browser.newContext({ viewport: { width: 1080, height: 705 }, hasTouch: true })).newPage();
    await pad.goto(await board.evaluate(() => state.tablet.joinUrl));
    await pad.locator('[data-claim="다온"]').click();
    await pad.locator('.confirm-sheet [data-gender="male"]').click();
    await pad.locator('[data-action="claim"]').click();
    await waitScreen(pad, '준비 완료');

    await board.locator('#prepRoom [data-action="start-game"]').click();
    await advanceTo(board, 'voteCandidate');
    await board.evaluate(() => { handlePlayerPick('가윤', 'voteCandidate'); handlePlayerPick('나래', 'voteCandidate'); });
    await next(board);
    await pad.waitForSelector('[data-vote]');
    assert.deepEqual(await pad.locator('[data-vote] span').allTextContents(), ['가윤', '나래', '아무도 죽이지 말자']);
    await pad.locator('.pick-card.is-no-kill').click();
    assert.equal((await pad.locator('[data-action="cast-vote"]').textContent()).trim(), '‘아무도 죽이지 말자’에 투표하기');
    await shot(pad, 'no-kill-ballot');
    await pad.locator('[data-action="cast-vote"]').click();
    await board.waitForFunction(() => state.tablet.ballot.votes['다온'] === NO_KILL);

    // The teacher votes for a student without a tablet: the choice is in that list too.
    await board.evaluate(() => { teacherTab = 'tablet'; openTeacherGuide(); });
    const proxy = board.locator('#teacherModal select[data-proxy="vote"][data-name="가윤"]');
    assert.deepEqual(await proxy.locator('option').allTextContents(), ['대신 투표', '가윤', '나래', '아무도 죽이지 말자']);
    await proxy.selectOption({ label: '아무도 죽이지 말자' });
    await board.waitForFunction(() => state.tablet.ballot.votes['가윤'] === NO_KILL);
    await board.evaluate(() => closeTeacherGuide());
    await board.evaluate(() => alivePlayers().filter((name) => !state.tablet.ballot.votes[name]).forEach((name, index) => tabletVote(name, index ? NO_KILL : '나래')));
    await board.waitForSelector('#voteModal [data-action="execute-vote"]:not(.is-hidden)');
    assert.deepEqual(await board.evaluate(() => [...state.votes]), [['가윤', 0], ['나래', 1], [' no-kill', 5]]);
    await board.locator('#voteModal [data-action="execute-vote"]').click();
    assert.equal(await board.evaluate(() => state.dead.size), 0);
    assert.match(await board.locator('#sceneMessage').textContent(), /아무도 죽지 않았습니다/);
    await waitScreen(pad, '오늘은 아무도 죽지 않았어요');
    await next(board);
    assert.equal(await board.evaluate(() => state.round), 2);
    console.log('tablet flow (no-kill vote) ok');
  } finally {
    await browser.close();
  }
}

// "나는 경찰이다" from a tablet, 최후 변론 turns passed on from the speaker's tablet, a speed-mode
// ballot (2 out), and the board's clock on the tablets.
async function runDefense() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const names = ['가윤', '나래', '다온', '라희', '마루', '바다'];
  const cast = { 가윤: 'mafia', 나래: 'police' };
  try {
    const board = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    board.on('dialog', (dialog) => dialog.accept());
    await board.goto(`${origin}/index.html`);
    await board.evaluate(({ names, cast }) => {
      localStorage.clear();
      localStorage.setItem('mafiaGameState', JSON.stringify({ students: names, roles: cast, rolesDealt: true, muted: true, playMode: 'tablet', joinMode: 'roster', candidateMode: 'teacher', defenseOn: true, votesOut: 2, timers: { vote: 60 } }));
    }, { names, cast });
    await board.reload();
    await board.waitForFunction(() => state.tablet.status === 'online');
    const join = async (name, gender) => {
      const pad = await (await browser.newContext({ viewport: { width: 1080, height: 705 }, hasTouch: true })).newPage();
      await pad.goto(await board.evaluate(() => state.tablet.joinUrl));
      await pad.locator(`[data-claim="${name}"]`).click();
      await pad.locator(`.confirm-sheet [data-gender="${gender}"]`).click();
      await pad.locator('[data-action="claim"]').click();
      await waitScreen(pad, '준비 완료');
      return pad;
    };
    const daon = await join('다온', 'male');
    const rahee = await join('라희', 'female');

    await board.locator('#prepRoom [data-action="start-game"]').click();
    for (let i = 0; i < 30 && await board.evaluate(() => !(STEPS[state.stepIndex]?.phase === 'day' && !STEPS[state.stepIndex]?.mode)); i++) await next(board);
    // 다온 says they are the police (a lie: they are a citizen).
    await daon.locator('[data-action="open-declare"]').click();
    assert.deepEqual(await daon.locator('[data-declare] span').allTextContents(), ['나는 시민!', '나는 경찰!']);
    await shot(daon, 'declare-sheet');
    await daon.locator('[data-declare="police"]').click();
    await board.waitForFunction(() => state.declared['다온'] === 'police');
    await waitScreen(daon, '‘경찰’라고 밝혔어요');
    await waitScreen(rahee, '친구들이 밝힌 직업');
    assert.equal(await rahee.locator('.claims li .role-tag').textContent(), '나는 경찰!');
    await shot(rahee, 'claims');

    await next(board);
    await board.evaluate(() => ['다온', '라희', '마루'].forEach((name) => handlePlayerPick(name, 'voteCandidate')));
    assert.equal(await board.locator('#circleBoard [data-name="다온"] .role-tag').textContent(), '나는 경찰!');
    await next(board);
    await waitScreen(daon, '지금 내 차례예요');
    await waitScreen(rahee, '다온 학생 차례');
    await shot(daon, 'defense-mine');
    await shot(rahee, 'defense-other');
    await daon.locator('[data-action="defense-done"]').click();
    await board.waitForFunction(() => state.defense.index === 1);
    await waitScreen(rahee, '지금 내 차례예요');
    await rahee.locator('[data-action="defense-done"]').click();
    await board.waitForFunction(() => state.defense.index === 2);
    assert.equal(await board.locator('#nextButton').textContent(), '투표 시작');
    await next(board);
    await daon.waitForSelector('[data-vote]');
    assert.match(await screenOf(daon), /표를 가장 많이 받은 2명이 함께 탈락해요/);
    assert.equal(await daon.locator('[data-vote="다온"] .role-tag').textContent(), '나는 경찰!');
    await daon.waitForSelector('#timerChip:not(.is-hidden)');
    assert.match(await daon.locator('#timerChip').textContent(), /투표\s*[01]:\d\d/);
    await shot(daon, 'speed-ballot');
    await daon.locator('[data-vote="라희"]').click();
    await daon.locator('[data-action="cast-vote"]').click();
    await board.waitForFunction(() => state.tablet.ballot.votes['다온'] === '라희');
    // The clock runs out before everyone has voted: the count opens by itself.
    await board.evaluate(() => { tabletVote('가윤', '다온'); tabletVote('나래', '다온'); tabletVote('바다', '라희'); });
    await board.evaluate(() => { timerRun.endsAt = Date.now() - 1; });
    await board.waitForFunction(() => !state.tablet.ballot.open && state.tablet.ballot.revealed);
    await board.locator('#voteModal [data-action="execute-vote"]').click();
    assert.match(await board.locator('#sceneMessage').textContent(), /다온\(2표\), 라희\(2표\) 학생이 탈락했습니다/);
    // Each student learns they are out when the board reveals them, one after the other.
    for (let i = 0; i < 3; i++) await next(board);
    await waitScreen(daon, '탈락했어요');
    assert.doesNotMatch(await screenOf(rahee), /탈락했어요/);
    for (let i = 0; i < 3; i++) await next(board);
    await waitScreen(rahee, '탈락했어요');
    console.log('tablet flow (claims, 최후 변론, speed ballot, timer) ok');
  } finally {
    await browser.close();
  }
}

if (require.main === module) run().then(runTyped).then(runTrouble).then(runNoKill).then(runDefense).catch((error) => { console.error(error); process.exitCode = 1; });
module.exports = { run, runTyped, runTrouble, runNoKill, runDefense };
