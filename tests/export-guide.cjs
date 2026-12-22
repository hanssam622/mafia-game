const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../guide.html')).href);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth));
    fs.mkdirSync(path.resolve(__dirname, '../output/pdf'), { recursive: true });
    await page.pdf({ path: path.resolve(__dirname, '../output/pdf/classroom-mafia-guide.pdf'), printBackground: true, preferCSSPageSize: true });
    await page.screenshot({ path: '/tmp/mafia-qa/guide-web.png', fullPage: true });
    console.log('Created output/pdf/classroom-mafia-guide.pdf');
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
