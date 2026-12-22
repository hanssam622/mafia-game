// 자동 진행, 학생끼리 (no board) and dev.html through the real relay. Start it first:
//   (cd relay && npx wrangler dev --port 8799)
//   APP_ORIGIN=http://127.0.0.1:8799 node tests/modes.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:8799';
const out = process.env.QA_DIR || '/tmp/mafia-qa';
fs.mkdirSync(out, { recursive: true });
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 };

// Where to press. The page may be drawing itself anew at that very moment, and then there is no box yet.
async function boxOf(locator) {
  for (let i = 0; i < 40; i += 1) {
    const box = await locator.boundingBox();
    if (box) return box;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`nothing to press: ${locator}`);
}

async function launch() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const errors = [];
  const open = async (options) => {
    const context = await browser.newContext(options);
    context.setDefaultTimeout(15000);
    await context.route(/ssamnori/, (route) => route.abort());
    context.on('page', (page) => {
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('dialog', (dialog) => dialog.accept());
    });
    return context.newPage();
  };
  return { browser, errors, open };
}
async function shot(page, name) {
  if (process.env.QA_TRACE) console.log(`  ${name}`);
  await page.waitForFunction(() => [...document.images].filter((img) => img.getClientRects().length).every((img) => img.complete));
  await page.screenshot({ path: `${out}/${name}.png`, animations: 'disabled' });
}
const screenText = (page) => page.evaluate(() => document.querySelector('#screen').textContent.replace(/\s+/g, ' ').trim());
async function waitScreen(page, text, timeout = 20000) {
  try {
    await page.waitForFunction((needle) => document.querySelector('#screen').textContent.includes(needle), text, { timeout });
  } catch { throw new Error(`"${text}" never came up. On screen: ${(await screenText(page)).slice(0, 300)}`); }
}
async function giveName(page, name) {
  await page.locator('#nameInput').fill(name);
  await page.locator('[data-gender]').first().click();
  await page.locator('#nameForm button.primary').click();
}
// Plays the tablet's own screen the way a student would: hold the card, press a face, confirm.
async function act(page, choose = {}) {
  if (process.env.QA_TRACE) console.log(`  act ${JSON.stringify(choose)}`);
  return page.evaluate((wanted) => {
    const click = (node) => { node?.click(); return Boolean(node); };
    const pick = (attribute) => {
      const cards = [...document.querySelectorAll(`[${attribute}]:not(:disabled)`)];
      return cards.find((card) => card.getAttribute(attribute) === wanted.target) || cards.find((card) => card.getAttribute(attribute) !== wanted.avoid) || cards[0];
    };
    for (const attribute of ['data-vote', 'data-nominate', 'data-pick']) {
      if (document.querySelector(`[${attribute}]`)) { click(pick(attribute)); break; }
    }
    return click(document.querySelector('.action-bar .primary:not(:disabled):not([data-host])'));
  }, choose);
}

// 칠판 + 태블릿 with 자동 진행: after 게임 시작 nobody touches the board again.
async function runAuto() {
  const { browser, errors, open } = await launch();
  try {
    const board = await open({ viewport: { width: 1280, height: 720 } });
    await board.goto(`${origin}/index.html`);
    await board.locator('[data-action="set-play-mode"][data-mode="tablet"]').first().click();
    await board.waitForFunction(() => state.tablet.status === 'online');
    const auto = board.locator('[data-action="set-auto-play"]:visible').first();
    await auto.click();
    assert.equal(await board.evaluate(() => state.autoPlay), true);
    const joinUrl = await board.evaluate(() => state.tablet.joinUrl);
    const names = ['가윤', '나래', '다온', '라희', '마루'];
    const pads = [];
    for (const name of names) {
      const pad = await open(phone);
      await pad.goto(joinUrl);
      await pad.waitForSelector('#nameInput');
      await giveName(pad, name);
      await waitScreen(pad, '준비 완료');
      pads.push(pad);
    }
    await board.waitForFunction(() => state.students.length === 5);
    await shot(board, 'auto-setup');
    await board.evaluate(() => {
      const roles = { 가윤: 'mafia', 나래: 'soldier', 다온: 'police', 라희: 'citizen', 마루: 'doctor' };
      state.enabledRoles.soldier = true; Object.assign(state.roles, roles); state.rolesDealt = true; state.voiceOn = false; saveState();
      // Pages turn six times faster; the clocks are long enough for a slow computer.
      autoSpeed = 6; AUTO_TIMERS.role = 600; Object.keys(state.timers).forEach((kind) => { state.timers[kind] = 600; });
      startGameSession();
    });
    assert.equal(await board.evaluate(() => state.sessionActive || startProblem()), true);
    await waitScreen(pads[0], '내 역할 카드');
    await board.waitForSelector('#autoButton:not(.is-hidden)');
    // Paused: neither the clock nor the pages move.
    await board.locator('#autoButton').click();
    assert.equal(await board.evaluate(() => state.autoPaused && timerRun?.paused !== false), true);
    await pads[0].waitForFunction(() => /멈춤/.test(document.querySelector('#timerChip').textContent));
    await board.locator('#autoButton').click();
    for (const pad of pads) {
      const box = await boxOf(pad.locator('.role-card'));
      await pad.mouse.move(box.x + 60, box.y + 60); await pad.mouse.down(); await pad.mouse.up();
      await pad.locator('.action-bar .primary').click();
    }
    // The mafia attacks the soldier, who survives and is unmasked in front of the class.
    for (const [i, pad] of pads.entries()) {
      await pad.waitForSelector('[data-pick]');
      await act(pad, { target: i === 0 ? '나래' : '가윤' });
    }
    // Read the moment it is up: the page turns by itself.
    await board.waitForFunction(() => state.nightOutcome?.soldierSaved && state.nightRevealStep >= 5
      && /군인 나래 학생이\s*습격을 버텨 냈습니다!/.test(document.querySelector('#sceneMessage').textContent), null, { timeout: 15000 });
    await shot(board, 'auto-soldier');
    assert.equal(await board.evaluate(() => state.revealed.has('나래') && !state.dead.size), true);
    // Over half of the students end the discussion.
    await pads[1].waitForSelector('[data-action="ready"]', { timeout: 15000 });
    for (const pad of pads.slice(0, 3)) await pad.locator('[data-action="ready"]').click();
    await board.waitForFunction(() => nominationLive());
    for (const pad of pads) { await pad.waitForSelector('[data-nominate]'); await act(pad, { target: '가윤', avoid: '' }); }
    await board.waitForFunction(() => defenseLive(), null, { timeout: 15000 });
    await pads[0].locator('[data-action="defense-done"]').click();
    if (await board.evaluate(() => defenseLive() && state.defense.order.length > 1)) await board.evaluate(() => { while (defenseLive()) advanceDefense(); });
    for (const pad of pads) { await pad.waitForSelector('[data-vote]', { timeout: 15000 }); await act(pad, { target: '가윤' }); }
    await board.waitForFunction(() => state.phase === 'citizen' && state.endScreen === 'roles', null, { timeout: 25000 });
    await waitScreen(pads[1], '우리 진영이 이겼어요');
    assert.deepEqual(errors, []);
    console.log('자동 진행 (board untouched from start to end, pause, soldier, 토론 그만하기) ok');
  } finally {
    await browser.close();
  }
}

// 학생끼리: a phone makes the room and plays along; no board anywhere. The host's page is reloaded mid-game.
async function runGroup() {
  const { browser, errors, open } = await launch();
  try {
    const host = await open(phone);
    await host.goto(`${origin}/play.html`);
    await shot(host, 'group-code');
    await host.locator('.make-room a').click();
    await host.waitForSelector('#nameInput', { timeout: 15000 });
    await giveName(host, '방장');
    await host.waitForSelector('.host-room');
    const code = (await host.locator('.host-code').textContent()).trim();
    assert.match(code, /^[1-9]\d{4}$/);
    const engine = () => host.frames().find((frame) => frame.url().includes('engine=1'));
    const names = ['나래', '다온', '라희', '마루', '바다'];
    const pads = [];
    for (const name of names) {
      const pad = await open(phone);
      await pad.goto(`${origin}/play.html`);
      for (const digit of code) await pad.locator(`[data-key="${digit}"]`).click();
      await pad.waitForSelector('#nameInput');
      await giveName(pad, name);
      await waitScreen(pad, '방장이 게임을 시작하면');
      pads.push(pad);
    }
    await host.waitForFunction(() => /6명으로 게임 시작/.test(document.querySelector('.host-room .primary.wide')?.textContent || ''));
    await shot(host, 'group-lobby');
    // Choosing the roles by hand: add a priest, then set who has what for the test.
    await host.locator('[data-mode="custom"]').click();
    await host.locator('[data-host="role-count"][data-role="priest"]').last().click();
    await host.waitForFunction(() => /성직자 1/.test(document.querySelector('.host-mix').textContent));
    const all = [host, ...pads];
    await engine().evaluate(() => {
      const roles = { 방장: 'citizen', 나래: 'mafia', 다온: 'priest', 라희: 'police', 마루: 'citizen', 바다: 'medium' };
      Object.assign(state.roles, roles); state.enabledRoles.medium = true; state.roleCounts.medium = 1; state.rolesDealt = true; saveState();
      // Pages turn six times faster; the clocks are long enough for a slow computer.
      autoSpeed = 6; AUTO_TIMERS.role = 600; Object.keys(state.timers).forEach((kind) => { state.timers[kind] = 600; });
    });
    await host.locator('[data-host="start"]').click();
    const hold = async (pad) => {
      await waitScreen(pad, '내 역할 카드');
      const box = await boxOf(pad.locator('.role-card'));
      await pad.mouse.move(box.x + 60, box.y + 60); await pad.mouse.down();
      const text = await pad.locator('.card-front').innerText();
      await pad.mouse.up();
      await pad.locator('.action-bar .primary').click();
      return text;
    };
    assert.match(await hold(host), /시민/);
    for (const pad of pads) await hold(pad);
    // Nothing the host's page is told gives a role away.
    const told = await host.evaluate(() => new Promise((resolve) => {
      window.addEventListener('message', (event) => { if (event.data?.type === 'mafia:engine') resolve(JSON.stringify(event.data.report.students)); }, { once: true });
      document.querySelector('.engine-frame').contentWindow.postMessage({ type: 'mafia:engine-command', action: 'hello' }, location.origin);
    }));
    assert.doesNotMatch(told, /mafia|police|priest|medium/);

    const night = async (targets) => {
      for (const [i, pad] of all.entries()) {
        const { dead } = await engine().evaluate(() => ({ dead: [...state.dead] }));
        const name = ['방장', ...names][i];
        if (dead.includes(name)) continue;
        await pad.waitForSelector('[data-pick]', { timeout: 20000 });
        await act(pad, { target: targets[name], avoid: name });
      }
    };
    await night({ 나래: '마루', 방장: '나래', 다온: '나래', 라희: '나래', 마루: '나래', 바다: '나래' });
    await waitScreen(host, '마루 학생', 20000);
    await shot(host, 'group-dawn');
    // The host's phone reloads: the room, the game and everyone's knowledge are still there.
    await engine().waitForFunction(() => state.stepIndex > 0 && timerSegment()?.kind === 'discuss', null, { timeout: 25000 });
    await host.reload();
    await host.waitForSelector('.scene-card', { timeout: 20000 });
    await engine().waitForFunction(() => state.sessionActive && state.dead.has('마루') && state.roles['나래'] === 'mafia');
    await engine().evaluate(() => { autoSpeed = 6; });
    await waitScreen(host, '토론');
    await waitScreen(pads[3], '나는 탈락했어요');
    await shot(host, 'group-discuss');
    await shot(pads[3], 'group-dead');
    // The host's own menu: pause and go on.
    await host.locator('#hostButton').click();
    await shot(host, 'group-menu');
    await host.locator('[data-host="pause"]').click();
    await pads[0].waitForFunction(() => /멈춤/.test(document.querySelector('#timerChip').textContent));
    await host.locator('[data-host="pause"]').click();
    await host.waitForSelector('#hostSheet.is-hidden', { state: 'attached' });
    for (const pad of [host, pads[0], pads[1]]) await pad.locator('[data-action="ready"]').click();
    const living = [host, pads[0], pads[1], pads[2], pads[4]];
    for (const pad of living) { await pad.waitForSelector('[data-nominate]', { timeout: 15000 }); await act(pad, { target: '라희', avoid: '' }); }
    await engine().waitForFunction(() => defenseLive(), null, { timeout: 15000 });
    await waitScreen(host, '최후 변론');
    await shot(host, 'group-defense');
    await engine().evaluate(() => { while (defenseLive()) advanceDefense(); });
    for (const pad of living) { await pad.waitForSelector('[data-vote]', { timeout: 15000 }); await act(pad, { target: '라희' }); }
    await waitScreen(host, '개표 결과', 15000);
    // The clock of the scene before never stays on the next one.
    assert.equal(await host.locator('#timerChip:not(.is-hidden)').count(), 0, 'a clock over the counted votes');
    await shot(host, 'group-tally');
    await waitScreen(host, '아니었습니다!', 20000);
    await shot(host, 'group-verdict');
    // The second night: the priest brings 라희 back; the medium learns who the dead were.
    await night({ 나래: '방장', 방장: '나래', 다온: '라희', 바다: '나래' });
    await waitScreen(host, '되살아났습니다!', 30000).catch(async () => { throw new Error(`no revival: ${await screenText(host)}`); });
    await shot(pads[1], 'group-revival');
    await waitScreen(pads[2], '라희 학생이');
    await pads[4].waitForSelector('.report-button', { timeout: 20000 });
    const button = await boxOf(pads[4].locator('.report-button'));
    await pads[4].mouse.move(button.x + 20, button.y + 20); await pads[4].mouse.down();
    await pads[4].waitForFunction(() => /마루 → 시민/.test(document.querySelector('#infoSheet').textContent));
    await shot(pads[4], 'group-medium');
    await pads[4].mouse.up();
    // The host ends the game: everyone is back in the same room.
    await host.locator('#hostButton').click();
    await host.locator('[data-host="end"]').click();
    await host.waitForSelector('.host-room');
    await waitScreen(pads[0], '준비 완료');
    assert.deepEqual(errors, []);
    console.log('학생끼리 (host phone, typed room number, reload, scenes, revival, medium, host menu) ok');
  } finally {
    await browser.close();
  }
}

// dev.html: its own verification finds nothing wrong, and does find a leak that is put there on purpose.
async function runDev() {
  const { browser, errors, open } = await launch();
  try {
    const page = await open({ viewport: { width: 1600, height: 1100 } });
    await page.goto(`${origin}/dev.html`);
    const ready = () => page.waitForFunction(() => /준비 완료/.test(document.querySelector('#now').textContent), null, { timeout: 20000 });
    await ready();
    for (const [scene, label] of [['night', '밤 선택'], ['defense', '최후 변론'], ['vote', '투표'], ['verdict', '탈락 발표'], ['end', '게임 끝']]) {
      await page.locator(`[data-jump="${scene}"]`).click();
      await page.waitForFunction((text) => new RegExp(`${text}|게임 끝`).test(document.querySelector('#now').textContent), label, { timeout: 15000 });
      if (scene === 'defense') await shot(page, 'dev-defense');
    }
    const report = await page.evaluate((games) => MafiaDev.runChecks(games), Number(process.env.DEV_GAMES) || 24);
    await shot(page, 'dev-check');
    assert.deepEqual(report.problems, []);
    assert.equal(report.ended + report.stopped, report.games);
    // A tablet that is told who the mafia is.
    const leaky = await page.evaluate(async () => {
      const done = MafiaDev.runChecks(3);
      const timer = setInterval(() => {
        document.querySelectorAll('iframe').forEach((frame) => {
          const win = frame.contentWindow;
          if (!/check-/.test(frame.src) || !win.MafiaDebug || win.leaking) return;
          win.leaking = true;
          win.eval('const original = optionCard; optionCard = (name) => ({ ...original(name), tag: state.roles[name] });');
        });
      }, 1);
      const result = await done;
      clearInterval(timer);
      return result.problems;
    });
    assert.ok(leaky.some((entry) => entry.kind === '비밀 노출'), JSON.stringify(leaky));
    assert.deepEqual(errors, []);
    console.log(`dev.html (scene jumps, ${report.games} whole games, finds a planted leak) ok`);
  } finally {
    await browser.close();
  }
}

// 음성 안내 reads the script aloud, and never a name while it is night or what a role found out.
async function runVoice() {
  const { browser, errors, open } = await launch();
  try {
    const board = await open({ viewport: { width: 1280, height: 720 } });
    await board.addInitScript(() => {
      window.spoken = [];
      const voices = [{ lang: 'en-US', name: 'English' }, { lang: 'ko-KR', name: 'Korean' }];
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
      Object.defineProperty(window, 'speechSynthesis', { value: {
        getVoices: () => voices, cancel() {},
        speak(line) { window.spoken.push({ text: line.text, lang: line.voice.lang, scene: window.MafiaDebug.snapshot().scene, phase: state.phase }); line.onend(); }
      } });
    });
    await board.goto(`${origin}/index.html?dev=voice&room=1`);
    const { spoken, names } = await board.evaluate(async () => {
      const d = MafiaDebug;
      const names = ['가온', '나래', '다솜', '라온', '마루', '바다', '사랑', '아람', '자두', '차돌'];
      const roles = ['mafia', 'spy', 'police', 'reporter', 'medium', 'priest', 'detective', 'doctor', 'citizen', 'citizen'];
      d.speed(1e9);
      d.configure({ playMode: 'board', autoPlay: true, voiceOn: true, muted: false });
      d.setStudents(names);
      for (let game = 0; game < 4; game += 1) {
        d.assign(Object.fromEntries(names.map((name, i) => [name, roles[i]])));
        d.start();
        for (let i = 0; i < 1500 && d.snapshot().scene !== 'end'; i += 1) { d.boardPick(); d.tick(); await new Promise((r) => setTimeout(r)); }
        d.end();
      }
      return { spoken: window.spoken, names };
    });
    assert.ok(spoken.length > 40, `only ${spoken.length} lines`);
    assert.ok(spoken.every((line) => line.lang === 'ko-KR'));
    assert.ok(spoken.some((line) => /마피아 진영은 고개를 들어 서로 누구인지 확인하세요/.test(line.text)));
    const atNight = spoken.filter((line) => ['pick', 'page', 'night'].includes(line.scene));
    assert.ok(atNight.length > 10);
    atNight.forEach((line) => names.forEach((name) => assert.ok(!line.text.includes(name), line.text)));
    assert.deepEqual(errors, []);
    console.log(`음성 안내 (${spoken.length} lines, no names at night) ok`);
  } finally {
    await browser.close();
  }
}

// 투표 후보 수: set before the game, then more or fewer on the day, from the board or the teacher window.
async function runCandidates() {
  const { browser, errors, open } = await launch();
  const names = ['가온', '나래', '다솜', '라온', '마루', '바다', '사랑', '아람', '자두', '차돌', '카이', '타미'];
  const roles = Object.fromEntries(names.map((name, i) => [name, ['mafia', 'mafia', 'police', 'doctor'][i] || 'citizen']));
  const start = async (extra) => {
    const board = await open({ viewport: { width: 1280, height: 720 } });
    await board.addInitScript((saved) => { if (!localStorage.getItem('mafiaGameState')) localStorage.setItem('mafiaGameState', JSON.stringify(saved)); },
      { students: names, roles, rolesDealt: true, muted: true, joinMode: 'roster', candidateMode: 'students', ...extra });
    await board.goto(`${origin}/index.html`);
    await board.waitForSelector('[data-action="start-game"]');
    board.on('dialog', (dialog) => dialog.accept());
    return board;
  };
  const toVote = (board) => board.evaluate(() => { startGameSession(); state.stepIndex = STEPS.findIndex((step) => step.mode === 'voteCandidate'); renderStep(); });
  const chosen = (board) => board.evaluate(() => [...state.selectedVoteCandidates]);
  const step = (board, side) => board.locator(`#candidateStep button >> nth=${side === '+' ? 1 : 0}`).click();
  const tap = (board, name) => board.locator(`#circleBoard [data-name="${name}"]`).click();
  try {
    const board = await start({ playMode: 'tablet' });
    // The number is on the first screen, and speed mode always leaves someone to choose from.
    const planned = () => board.locator('.prep-rule .is-stepper b').textContent();
    assert.equal(await planned(), '3명', 'three to start with');
    await board.locator('.prep-rule [aria-label="투표 후보 수 줄이기"]').click();
    assert.equal(await planned(), '2명');
    await board.locator('.prep-rule [aria-label="투표 후보 수 늘리기"]').click();
    assert.equal(await planned(), '3명');
    await board.locator('.prep-rule [data-action="set-votes-out"][data-count="3"]').click();
    assert.equal(await planned(), '4명');
    assert.equal(await board.locator('.prep-rule [aria-label="투표 후보 수 줄이기"]').isDisabled(), true);
    await board.locator('.prep-rule [data-action="set-votes-out"][data-count="1"]').click();
    await board.locator('.prep-rule [aria-label="투표 후보 수 줄이기"]').click();
    await board.reload();
    await board.waitForSelector('.prep-rule .is-stepper b');
    assert.equal(await planned(), '2명', 'the number is remembered');

    const [teacher] = await Promise.all([board.context().waitForEvent('page'), board.locator('.setup-header-actions [data-action="open-teacher-window"]').click()]);
    await toVote(board);
    await board.evaluate(() => {
      const picks = { 가온: '나래', 다솜: '나래', 라온: '나래', 마루: '나래', 바다: '가온', 사랑: '가온', 아람: '가온', 자두: '다솜', 차돌: '다솜', 카이: '타미', 나래: '마루', 타미: '마루' };
      Object.entries(picks).forEach(([name, target]) => tabletNominate(name, target, true));
    });
    assert.deepEqual(await chosen(board), ['나래', '가온']);
    // ＋ brings the next most named; a student the teacher took off by hand does not come back with it.
    await step(board, '+');
    assert.equal((await chosen(board)).length, 3);
    assert.ok(['다솜', '마루'].includes((await chosen(board))[2]));
    await tap(board, '가온');
    await step(board, '+');
    assert.deepEqual((await chosen(board)).sort(), ['나래', '다솜', '마루']);
    await step(board, '+');
    await step(board, '+');
    assert.deepEqual((await chosen(board)).sort(), ['나래', '다솜', '마루', '타미']);
    assert.match(await board.locator('#toast').textContent(), /더 없어요/);
    await shot(board, 'candidates-plus');
    // − takes off the least named, never the last one; a face adds anyone.
    await step(board, '-');
    assert.deepEqual((await chosen(board)).sort(), ['나래', '다솜', '마루']);
    await tap(board, '차돌');
    await step(board, '-');
    assert.deepEqual((await chosen(board)).sort(), ['나래', '다솜', '마루']);
    // The same buttons in the teacher window, only while there is a list to change.
    await teacher.waitForFunction(() => document.querySelector('#teacherWindowControls .teacher-action-row .is-stepper b')?.textContent === '3명', null, { timeout: 15000 });
    await teacher.locator('.teacher-action-row [data-action="change-candidates"]').first().click();
    await board.waitForFunction(() => state.selectedVoteCandidates.size === 2);
    await teacher.waitForFunction(() => document.querySelector('.teacher-action-row .is-stepper b')?.textContent === '2명');
    assert.match(await teacher.locator('#teacherWindowStatus').textContent(), /후보 2명: 나래/);
    await shot(teacher, 'candidates-teacher');
    // 자막 배경: nothing behind the lines and names until the teacher asks for it, even mid-game.
    const plates = () => board.evaluate(() => ['#sceneMessage', '#circleBoard [data-name="가온"] span'].map((selector) => getComputedStyle(document.querySelector(selector)).backgroundColor !== 'rgba(0, 0, 0, 0)'));
    assert.deepEqual(await plates(), [false, false]);
    await teacher.locator('#teacherWindowControls [data-tab="rules"]').click();
    await teacher.locator('#teacherWindowControls [data-action="set-caption-plate"]').click();
    await board.waitForFunction(() => state.captionPlate);
    assert.deepEqual(await plates(), [true, true]);
    assert.equal(await board.evaluate(() => JSON.parse(localStorage.getItem('mafiaGameState')).captionPlate), true);
    await teacher.waitForSelector('#teacherWindowControls [data-action="set-caption-plate"][aria-checked="true"]');
    await teacher.locator('#teacherWindowControls [data-action="set-caption-plate"]').click();
    await board.waitForFunction(() => !state.captionPlate);
    assert.deepEqual(await plates(), [false, false]);
    await step(board, '-');
    assert.deepEqual(await chosen(board), ['나래']);
    assert.equal(await board.locator('#candidateStep button').first().isDisabled(), true);
    await board.locator('#nextButton').click();
    assert.equal(await board.locator('#candidateStep').isVisible(), false, 'no changes during 최후 변론');
    await teacher.waitForFunction(() => !document.querySelector('.teacher-action-row .is-stepper'));
    // Only for that day.
    assert.equal(await board.evaluate(() => { startNextRound(); return maxCandidates(); }), 2);

    // 자동 진행 waits again after every change.
    const auto = await start({ playMode: 'tablet', autoPlay: true, candidateCount: 2 });
    await toVote(auto);
    const waits = await auto.evaluate(() => {
      state.students.forEach((name, i) => tabletNominate(name, state.students[i < 6 ? (i ? 0 : 1) : i < 10 ? 1 : 2], true));
      tickAuto(); const first = autoRun.key; changeCandidates(1); tickAuto();
      return [first !== autoRun.key, Math.round((autoRun.endsAt - Date.now()) / 1000)];
    });
    assert.deepEqual(waits, [true, 8]);

    // Board only: the class may put up as many as were set, and ＋ makes room for one more.
    const plain = await start({ playMode: 'board', candidateCount: 3 });
    await toVote(plain);
    for (const name of ['가온', '나래', '다솜', '라온']) await tap(plain, name);
    assert.deepEqual(await chosen(plain), ['가온', '나래', '다솜']);
    await step(plain, '+');
    await tap(plain, '라온');
    assert.equal((await chosen(plain)).length, 4);
    await step(plain, '-');
    await step(plain, '-');
    assert.deepEqual(await chosen(plain), ['가온', '나래']);
    assert.deepEqual(errors, []);
    console.log('투표 후보 (set, more, fewer, teacher window, auto wait, board only) ok');
  } finally {
    await browser.close();
  }
}

if (require.main === module) runAuto().then(runGroup).then(runDev).then(runVoice).then(runCandidates).then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
module.exports = { runAuto, runGroup, runDev, runVoice, runCandidates };
