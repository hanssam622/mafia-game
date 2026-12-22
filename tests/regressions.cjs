const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { startFixture, begin, next, goTo, pick, layout, capture, visible, url } = require('./browser.cjs');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  try {
    for (const [width, height] of [[1920, 1080], [768, 1024], [390, 844]]) {
      const { context, page, errors } = await startFixture(browser, 25, { width, height });
      await page.getByRole('button', { name: '이 화면에서 설정', exact: true }).click();
      await capture(page, `teacher-${width}`);
      const overflow = await page.locator('#teacherGrid').evaluate((grid) => [...grid.querySelectorAll('.teacher-card')].some((card) => card.getBoundingClientRect().bottom > grid.getBoundingClientRect().bottom + 1));
      assert.equal(overflow, false, 'Teacher cards must fit at every tested viewport');
      await page.locator('#teacherModal [data-action="start-game"]').click();
      await goTo(page, 'mafiaTarget');
      await capture(page, `selection-${width}`);
      const bounds = await layout(page);
      assert.ok(bounds.message.bottom <= bounds.board.y && bounds.board.bottom <= bounds.preview.y);
      assert.ok(bounds.preview.bottom <= height - 60);
      assert.equal(bounds.overflow, false);
      await page.locator('#circleBoard .player-token').first().click();
      assert.equal(await page.evaluate(() => state.pendingKill), '');
      await page.keyboard.press('Enter');
      const selected = await page.evaluate(() => state.pendingKill);
      // A harmless preference change cannot rewrite or advance the live round.
      await page.evaluate(() => setAudioSetting('musicVolume', .2));
      assert.equal(await page.evaluate(() => state.pendingKill), selected);
      await page.keyboard.press('PageDown');
      assert.ok(!(await page.evaluate(() => isTargetSelectionMode())));
      await goTo(page, 'mafiaAttack');
      await capture(page, `gunshot-${width}`);
      const sceneBounds = await page.evaluate(() => ({ text: document.querySelector('#sceneMessage').getBoundingClientRect().toJSON(), art: document.querySelector('#sceneArt').getBoundingClientRect().toJSON() }));
      assert.ok(sceneBounds.text.right <= sceneBounds.art.x || sceneBounds.text.bottom <= sceneBounds.art.y, 'Shooting text must not overlap art');
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS: ${width}x${height} teacher/selection/shot layout and controls`);
    }

    {
      const { context, page, errors } = await startFixture(browser, 10);
      await begin(page);
      await goTo(page, 'mafiaTarget'); await pick(page, '학생05'); await next(page);
      await goTo(page, 'reporterReveal'); await pick(page, '학생06'); await next(page);
      await goTo(page, 'doctorSave'); await pick(page, '학생04'); await next(page);
      await goTo(page, 'nightResult');
      assert.equal(await page.locator('.grave').count(), 0);
      for (let i = 0; i < 3; i++) { await next(page); assert.equal(await page.locator('.grave').count(), 0); }
      await next(page);
      assert.equal(await page.locator('.grave').count(), 1);
      await capture(page, 'night-death');
      await goTo(page, 'voteCandidate');
      await page.locator('[data-action="toggle-view"]').click();
      await capture(page, 'circle');
      await page.locator('#circleBoard [data-name="학생01"]').click(); await next(page);
      await page.locator('.vote-row [data-delta="1"]').click();
      await page.locator('[data-action="execute-vote"]').click();
      for (let i = 0; i < 3; i++) {
        assert.equal(await page.locator('.grave img[src*="mafia"]').count(), 0);
        assert.equal(await visible(page, '#sceneArt'), false);
        await next(page);
      }
      assert.ok(await visible(page, '.result-correct'));
      assert.equal(await page.locator('.grave img[src*="mafia"]').count(), 1);
      await capture(page, 'caught');
      await next(page);
      assert.equal(await page.evaluate(() => state.phase), 'citizen');
      await capture(page, 'victory');
      assert.ok(await visible(page, '#victoryTitle'));
      assert.equal(await visible(page, '#sceneArt'), false);
      assert.equal(await visible(page, '#newspaperReveal'), false);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: death grave timing, mafia verdict timing, citizen victory clean stage');
    }

    {
      const { context, page, errors } = await startFixture(browser, 10);
      await page.evaluate(() => { state.roles['학생06'] = 'bodyguard'; state.enabledRoles.bodyguard = true; saveState(); });
      await begin(page);
      await goTo(page, 'mafiaTarget'); await pick(page, '학생05'); await next(page);
      await goTo(page, 'doctorSave'); await pick(page, '학생04'); await next(page);
      await goTo(page, 'bodyguardSave'); await pick(page, '학생05'); await next(page);
      await goTo(page, 'nightResult');
      for (let i = 0; i < 6; i++) { assert.equal(await page.locator('.grave').count(), 0); await next(page); }
      assert.equal(await page.locator('.grave').count(), 1);
      assert.equal(await page.locator('.grave span').textContent(), '학생06');
      assert.equal(await page.evaluate(() => state.dead.has('학생05')), false);
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: bodyguard sacrifice only publicly shown at final reveal');
    }

    {
      const { context, page, errors } = await startFixture(browser, 10);
      await page.evaluate(() => { state.roles['학생06'] = 'roleblocker'; state.enabledRoles.roleblocker = true; saveState(); });
      await begin(page);
      await goTo(page, 'roleblockTarget'); await pick(page, '학생01'); await next(page);
      await goTo(page, 'nightResult');
      assert.equal(await page.evaluate(() => state.nightOutcome), null);
      await next(page);
      assert.ok((await page.locator('#sceneMessage').textContent()).includes('아무 일도'));
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: lone mafia blocked, no gunshot or phantom victim');
    }

    {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url);
      await page.evaluate(() => localStorage.setItem('mafiaGameState', '{broken'));
      await page.reload();
      assert.equal(await page.evaluate(() => state.students.length), 0);
      await page.getByRole('button', { name: '이 화면에서 설정', exact: true }).click();
      await page.locator('#teacherModal').getByRole('button', { name: '학생 명단 등록', exact: true }).click();
      await page.locator('#studentInput').fill('A\nA');
      await page.locator('[data-action="save-students"]').click();
      assert.equal(await visible(page, '#studentModal'), true);
      await page.locator('#studentInput').fill('<img src=x>\n__proto__\n학생3\n학생4');
      await page.locator('[data-action="save-students"]').click();
      assert.equal(await page.locator('img[src="x"]').count(), 0);
      assert.equal(await page.evaluate(() => state.roles['__proto__']), 'citizen');
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS: corrupt storage, duplicate names, literal HTML and prototype-like names');
    }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
