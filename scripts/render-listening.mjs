// See README for the baseline engine and recording snapshot.
//   node scripts/render-listening.mjs
// Set PW_EXECUTABLE_PATH to use an existing Chromium installation.
import { access, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const directory = '.qa/audio';
await access(directory + '/baseline/director.ts');
await access(directory + '/originals/recordings/index.json');

// Stereo, interleaved signed 16-bit little-endian PCM.
function wave(sampleRate, pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(4 * sampleRate, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// This entire function runs in Chromium. Each revision uses its own score,
// director and audio renderer. Only the clock and final PCM sink are offline.
async function listen({ revision, root }) {
  const { director } = await import(root + '/director.ts');
  const { ensemble, loadBank } = await import(root + '/ensemble.ts');
  const { unit, barTime, bpm, pivotNotes } = await import(root + '/score.ts');
  const sampleRate = 44100;
  const seed = 71;
  const track = 'return';
  const complete = revision === 'calm';
  const count = complete ? 32 : 24;
  const duration = count * barTime + 5;
  const events = [];
  const transitions = [];
  const bars = [];

  // Step directly to each scheduling window, preserving the director's
  // initial preroll, transition settings, bar counters and visit numbers.
  const clock = { currentTime: 0, state: 'running' };
  const music = director(clock, () => {}, {
    seed,
    track,
    mood: 'calm',
    onBar: (bar) => bars.push(bar),
    onTransition: (from, to, seconds) => transitions.push({ from, to, seconds }),
    onLate: () => {
      throw Error('Offline director missed a bar');
    },
  });
  music.start();
  for (let position = 1; position < count; position++) {
    clock.currentTime = music.state().next - 0.08;
    if (!complete && position === 16) music.setMood('mystery');
    if (!complete && position === 20) music.setMood('relief');
    music.pump();
  }
  music.dispose();
  if (bars.length !== count || transitions.length !== (complete ? 0 : 2))
    throw Error('Unexpected director schedule');
  const preroll = bars[0].start;

  // Events describe written duration, excluding the sample's natural release.
  function record(note, bar, pivot = false) {
    const { voice, midi, velocity } = note;
    const short = !pivot && note.len < 1.12;
    const articulation =
      note.articulation ?? (voice === 'cello' ? (short ? 'spiccato' : 'arco') : 'default');
    events.push({
      time: bar.start - preroll + note.at * unit,
      duration: note.len * unit,
      voice,
      midi,
      velocity,
      articulation,
      mood: bar.id,
      bar: bar.position + 1,
      scoreBar: bar.bar + 1,
      pivot,
    });
  }

  // Share one fully decoded bank between both contexts. No asynchronous
  // instrument upgrades or network timing can affect the choice of pitch.
  let bank;
  let samples;
  const peaks = {};
  for (const stem of ['mix', 'cello']) {
    const offset = Math.round(preroll * sampleRate);
    const ctx = new OfflineAudioContext(2, sampleRate * duration + offset, sampleRate);
    const base = revision === 'before' ? '/.qa/audio/originals/recordings/' : '/recordings/';
    bank ??= await loadBank(ctx, undefined, base);
    samples = Object.values(bank).flat().length;
    if (samples !== (revision === 'before' ? 61 : 64))
      throw Error('Unexpected recording count ' + samples);
    const band = ensemble(ctx, ctx.destination, bank);
    const solo = stem === 'cello';
    band.mix(0.57, solo ? 'cello' : null, 0.76);

    for (const bar of bars) {
      const change = transitions.find(({ to }) => to.position === bar.position);
      if (change) {
        const { from, to, seconds } = change;
        band.transition(from, to, seconds);
        if (!solo) for (const note of pivotNotes(from, to, seconds)) record(note, bar, true);
      }
      for (const note of bar.notes) {
        // Filter too, so the solo gain's initial ramp cannot leak other voices.
        if (!solo || note.voice === 'cello') band.play(note, bar.start, false);
        if (!solo) record(note, bar);
      }
    }

    const result = await ctx.startRendering();
    band.dispose();
    const left = result.getChannelData(0);
    const right = result.getChannelData(1);
    let peak = 0;
    // Send small chunks to Node instead of serializing millions of JS numbers.
    for (let start = offset; start < result.length; start += 8192) {
      const frames = Math.min(8192, result.length - start);
      const pcm = new DataView(new ArrayBuffer(frames * 4));
      for (let i = 0; i < frames; i++) {
        const l = left[start + i] * 0.5;
        const r = right[start + i] * 0.5;
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
        pcm.setInt16(i * 4, Math.round(l * 32767), true);
        pcm.setInt16(i * 4 + 2, Math.round(r * 32767), true);
      }
      await window.receivePCM(stem, btoa(String.fromCharCode(...new Uint8Array(pcm.buffer))));
    }
    if (!(peak > 0 && peak < 1)) throw Error('Invalid ' + stem + ' peak ' + peak);
    peaks[stem] = peak;
  }
  events.sort((a, b) => a.time - b.time);
  return { revision, track, seed, sampleRate, bpm, barTime, duration, samples, peaks, events };
}

const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  optimizeDeps: { noDiscovery: true },
  logLevel: 'error',
});
let browser;
try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PW_EXECUTABLE_PATH || undefined,
  });
  const page = await browser.newPage();
  await page.route('**/__listening', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Offline Tides</title>',
    }),
  );
  let chunks;
  await page.exposeFunction('receivePCM', (stem, data) =>
    chunks[stem].push(Buffer.from(data, 'base64')),
  );
  for (const [revision, root] of [
    ['before', '/' + directory + '/baseline'],
    ['after', '/src/music'],
    ['calm', '/src/music'],
  ]) {
    await page.goto(origin + '/__listening');
    chunks = { mix: [], cello: [] };
    const report = await page.evaluate(listen, { revision, root });
    const file = directory + '/' + revision;
    for (const [stem, suffix] of [
      ['mix', ''],
      ['cello', '-cello'],
    ]) {
      const pcm = Buffer.concat(chunks[stem]);
      if (pcm.length !== report.duration * report.sampleRate * 4) throw Error('Incomplete PCM');
      await writeFile(file + suffix + '.wav', wave(report.sampleRate, pcm));
    }
    await writeFile(file + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log(revision, report.events.length, 'events, peaks', report.peaks);
  }
} finally {
  await Promise.all([browser?.close(), server.close()]);
}
