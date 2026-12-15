// Run against a dev server, preview build or the deployed GitHub Pages site.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
});

try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (!response.ok() && response.url().includes('/recordings/')) {
      errors.push(response.status() + ' ' + response.url());
    }
  });

  // Measure actual audio at the master output without rerouting playback.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        const samples = new Float32Array(meter.fftSize);
        window.hasAudio = () => {
          meter.getFloatTimeDomainData(samples);
          return samples.some((value) => Math.abs(value) > 0.0001);
        };
      }
      return connect.call(this, destination, ...args);
    };
  });

  await page.goto(base);
  await page.waitForFunction(() => !!window.tides);
  const island = page.getByRole('link', { name: 'Play island' });
  assert.equal(await island.evaluate((link) => link.href), new URL('./island.html', page.url()).href);
  for (const [width, height] of [
    [320, 568],
    [1180, 820],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(await island.isVisible(), 'Missing island link at ' + width);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Horizontal overflow at ' + width,
    );
  }

  const piece = await page.inputValue('#piece');
  const version = await page.inputValue('#seed');
  await page.selectOption('#blend', '5');
  await page.click('#pin');
  assert.ok(await page.isDisabled('#rotate'));
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(
    () => window.tides.state()?.live?.id === 'calm' && window.hasAudio(),
    undefined,
    { timeout: 90_000 },
  );

  await page.click('[data-mood="mystery"]');
  await page.waitForFunction(() => {
    const bar = window.tides.state().live;
    return bar.id === 'mystery' && bar.position > 0 && window.hasAudio();
  });
  assert.ok(
    await page.evaluate(() => window.tides.state().live.bar > 0),
    'Mood change reset the composition',
  );
  await page.click('[data-cue="reward"]');
  await page.locator('#toast', { hasText: 'Reward' }).waitFor();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Resume' }).waitFor();

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  const midi = await readFile(await download.path());
  assert.equal(midi.toString('ascii', 0, 4), 'MThd');
  await page.click('#stop');
  assert.equal(await page.evaluate(() => window.tides.state()), undefined);

  await page.reload();
  await page.waitForFunction(() => !!window.tides);
  assert.equal(await page.getAttribute('#pin', 'aria-pressed'), 'true');
  assert.equal(await page.inputValue('#piece'), piece);
  assert.equal(await page.inputValue('#seed'), version);
  assert.equal(await page.inputValue('#blend'), '5');
  assert.equal(await page.getAttribute('[data-mood="mystery"]', 'aria-pressed'), 'true');
  await page.goto(new URL('?piece=return&seed=71', base).href);
  await page.waitForFunction(() => !!window.tides);
  assert.equal(await page.inputValue('#piece'), 'return');
  assert.equal(await page.inputValue('#seed'), '71');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(() => window.tides.state()?.live?.id === 'calm' && window.hasAudio());
  await page.goto(base);
  await page.waitForFunction(() => !!window.tides);
  assert.equal(await page.inputValue('#piece'), piece);
  assert.equal(await page.inputValue('#seed'), version);
  assert.equal(await page.getAttribute('[data-mood="mystery"]', 'aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  console.log('Tides player passed layout, audio, mood, cue, MIDI and preference checks.');
} finally {
  await browser.close();
}
