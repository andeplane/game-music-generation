import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/';
const b = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
  executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
});
try {
  await mkdir('.qa/routes', { recursive: true });
  const page = await b.newPage({ viewport: { width: 800, height: 520 } });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('Page error', e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const go = async (site, mood) => {
    console.log('Walking to', site);
    await page.locator('[data-site="' + site + '"]').click();
    await page.waitForSelector('[data-site="' + site + '"].done[aria-pressed=false]', {
      timeout: 65000,
    });
    console.log('Arrived', await page.innerText('#place'));
    await page.waitForFunction((m) => document.querySelector('#mood').textContent === m, mood, {
      timeout: 18000,
    });
    console.log('Playing', mood);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: '.qa/routes/' + site + '.png' });
  };
  await page.goto(new URL('island.html', base).href);
  await page.waitForSelector('#island[data-ready=cove]');
  await page.keyboard.down('w');
  await page.waitForSelector('#sound[aria-pressed=true]');
  await page.waitForFunction(() => document.querySelector('#place').textContent !== 'Windward Island');
  await page.keyboard.up('w');
  await page.waitForFunction(() => document.querySelector('#mood').textContent === 'Adventure');
  await go('chest', 'Playful');
  await go('beach', 'Wonder');
  await go('summit', 'Triumph');
  await go('cave', 'Mystery');
  await page.locator('[data-site=grove]').click();
  await page.waitForFunction(() => document.querySelector('#mood').textContent === 'Battle', {
    timeout: 65000,
  });
  console.log('Battle reached');
  await page.waitForSelector('[data-site=grove][aria-pressed=false]');
  await page.screenshot({ path: '.qa/routes/grove.png' });
  await page.mouse.click(400, 260);
  await page.waitForFunction(() => document.pointerLockElement === document.querySelector('#island'));
  await page.locator('#reticle').waitFor();
  assert.equal(await page.locator('#journey').isVisible(), false);
  await page.screenshot({ path: '.qa/routes/first-person.png' });
  for (let i = 0; i < 11; i++) {
    await page.mouse.click(400, 260);
    await page.waitForTimeout(640);
    if ((await page.innerText('#mood')) === 'Relief') break;
  }
  await page.waitForFunction(() => document.querySelector('#mood').textContent === 'Relief', null, {
    timeout: 10000,
  });
  assert.equal(await page.locator('nav .done').count(), 5);
  assert.equal(await page.innerText('#place'), 'Bramble Grove');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.pointerLockElement === null);
  await page.locator('#journey').waitFor();
  await page.locator('#sound').click();
  assert.equal(await page.innerText('#mood'), 'Music off');
  await page.locator('#sound').click();
  await page.waitForSelector('#music.playing');
  assert.deepEqual(errors, []);
  console.log('All five discoveries, pointer lock, click combat, release, mute and resume passed');
} finally {
  await b.close();
}
