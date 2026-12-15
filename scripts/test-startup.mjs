import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
});
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 410 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
    // Mimic a browser that never settles the first resume, even after the page loads.
    const resume = AudioContext.prototype.resume;
    let blocked;
    AudioContext.prototype.resume = function () {
      blocked ??= this;
      return this === blocked ? new Promise(() => {}) : resume.call(this);
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) {
        const analyser = this.context.createAnalyser();
        connect.call(this, analyser);
        analyser.fftSize = 8192;
        const pcm = new Float32Array(analyser.fftSize);
        const monitor = setInterval(() => {
          analyser.getFloatTimeDomainData(pcm);
          if (pcm.some((x) => Math.abs(x) > 0.0001)) {
            window.hasSound = true;
            clearInterval(monitor);
          }
        }, 20);
      }
      return connect.call(this, dest, ...args);
    };
  });
  // No external recording can finish. The first bar must be playable anyway.
  let requests = 0;
  await page.route('**/recordings/**', () => {
    requests++;
  });
  await page.goto(new URL('island.html', base).href);
  await page.waitForSelector('#island[data-ready=cove]');
  await page.locator('#sound').click();
  await page.locator('#mood', { hasText: /retry/i }).waitFor({ timeout: 8000 });
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false');
  await page.locator('#sound').click();
  await page.waitForFunction(
    () => window.hasSound && document.querySelector('#mood').textContent === 'Calm',
    null,
    { timeout: 4500 },
  );
  assert.ok(requests > 0);
  assert.deepEqual(errors, []);
  console.log('Audio retry passed with storage disabled and all external recordings stalled.');
} finally {
  await browser.close();
}
