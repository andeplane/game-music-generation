import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameMusic } from '../src/music';

test('the host can prepare music before user interaction and dispose without loading samples', async () => {
  const music = createGameMusic();
  music.setTrack('north');
  music.setMood('mystery');
  assert.equal(music.handle('encounter'), true);
  assert.equal(music.handle('pickup'), false);
  assert.equal(music.react('success'), false);
  music.setVolume(0);
  music.setIntensity(1);
  await music.pause();
  await music.dispose();
  await assert.rejects(music.start(), /disposed/);
});

test('invalid host inputs fail before creating an audio context', () => {
  assert.throws(() => createGameMusic({ volume: NaN }), RangeError);
  const music = createGameMusic();
  assert.throws(() => music.setIntensity(1.01), RangeError);
  assert.throws(() => music.setVolume(-0.1), RangeError);
  assert.throws(() => music.handle('unknown' as never), /Unknown game event/);
  assert.throws(() => music.setMood('unknown' as never), /Unknown mood/);
  assert.throws(() => music.react('unknown' as never), /Unknown cue/);
});
