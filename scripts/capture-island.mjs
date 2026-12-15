import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/';
const dir = '.qa/previews';
const looks = ['cove', 'ember', 'bits', 'moon', 'bloom'];
await mkdir(dir, { recursive: true });
const b = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
  executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
});
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 280));
      errors.push(m.text());
    }
  });
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await page.goto(new URL('island.html?style=cove', base).href);
  for (const [i, id] of looks.entries()) {
    if (i) await page.selectOption('#style', id);
    await page.waitForSelector('#island[data-ready="' + id + '"]', { timeout: 20000 });
    await page.screenshot({ path: dir + '/' + id + '.png', timeout: 25000 });
    console.log('Rendered', id);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: dir + '/mobile.png' });
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
