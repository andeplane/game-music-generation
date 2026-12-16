import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeMidi } from '../src/music/midi';
import type { Note } from '../src/music/score';

const note: Note = { voice: 'piano', at: 0, len: 1, midi: 60, velocity: 0.5 };

function tracks(data: Uint8Array) {
  assert.ok(data instanceof Uint8Array);
  const file = Buffer.from(data),
    result: number[][] = [];
  assert.equal(file.toString('hex', 0, 10), '4d546864000000060001');
  assert.equal(file.readUInt16BE(12), 480);
  for (let pos = 14; pos < file.length; ) {
    assert.equal(file.toString('ascii', pos, pos + 4), 'MTrk');
    const end = pos + 8 + file.readUInt32BE(pos + 4);
    assert.ok(end <= file.length);
    result.push([...file.subarray(pos + 8, end)]);
    pos = end;
  }
  assert.equal(file.readUInt16BE(10), result.length);
  return result;
}

test('type 1 tempo, meter, names, GM programs, percussion channel and trailing rests', () => {
  const bars: Note[][] = [
    [
      { ...note, voice: 'harp' },
      { ...note, voice: 'drums', midi: 36 },
    ],
    [],
  ];
  const [conductor, harp, drums] = tracks(encodeMidi(bars, { name: '海', bpm: 120 }));
  // prettier-ignore
  assert.deepEqual(conductor, [
    0,255,3,3, ...Buffer.from('海'), 0,255,81,3, 7,161,32,
    0,255,88,4, 6,3,36,8, 0x96,0x40, 255,47,0,
  ]);
  // prettier-ignore
  assert.deepEqual(harp, [
    0,255,3,4, ...Buffer.from('Harp'), 0,0xc1,46, 0,0x91,60,64,
    0x81,0x70,0x81,60,0, 0x94,0x50,255,47,0,
  ]);
  // prettier-ignore
  assert.deepEqual(drums, [
    0,255,3,5, ...Buffer.from('Drums'), 0,0x99,36,64,
    0x81,0x70,0x89,36,0, 0x94,0x50,255,47,0,
  ]);
});

test('unisons collapse and retriggering across bars cannot release the new note early', () => {
  const first = { ...note, at: 5.5, len: 0.75 };
  const [, piano] = tracks(encodeMidi([[first, { ...first, velocity: 1 }], [note]]));
  // prettier-ignore
  assert.deepEqual(piano, [
    0,255,3,5, ...Buffer.from('Piano'), 0,0xc0,0,
    0x8a,0x28,0x90,60,127, 120,0x80,60,0, 0,0x90,60,64,
    0x81,0x70,0x80,60,0, 0x89,0x30,255,47,0,
  ]);
});

test('keeps tails and sub-tick attacks, omits muted voices, rejects invalid notes and tempo', () => {
  const bars: Note[][] = [
    [
      { ...note, voice: 'bells', velocity: 0 },
      { ...note, at: 5.9999, len: 1 },
    ],
  ];
  const output = tracks(encodeMidi(bars));
  assert.equal(output.length, 2);
  assert.deepEqual(output[1].slice(-7), [0x80, 60, 0, 0, 255, 47, 0]);
  for (const bad of [{ midi: 128 }, { midi: 0.5 }, { at: 6 }, { len: 0 }, { velocity: NaN }])
    assert.throws(() => encodeMidi([[{ ...note, ...bad }]]));
  assert.throws(
    () => encodeMidi([[{ ...note, voice: 'unknown' as Note['voice'] }]]),
    /Invalid MIDI note/,
  );
  assert.throws(() => encodeMidi(bars, { bpm: 0 }));
  assert.throws(() => encodeMidi([]));
});

test('large tick offsets and long UTF-8 names use variable-length quantities', () => {
  const name = '海'.repeat(43);
  const pickup = Array.from({ length: 12 }, () => []);
  const [conductor, piano] = tracks(encodeMidi([...pickup, [note]], { name }));
  assert.deepEqual(conductor.slice(0, 5), [0, 255, 3, 0x81, 1]);
  assert.deepEqual(conductor.slice(5, 5 + 129), [...Buffer.from(name)]);
  // Twelve bars at 1440 ticks per bar require three groups of seven bits.
  assert.deepEqual(piano.slice(12, 18), [0x81, 0x87, 0, 0x90, 60, 64]);
});

test('validates notes before removing muted ones and reports the offending bar', () => {
  assert.throws(
    () => encodeMidi([[], [{ ...note, midi: -1, velocity: 0 }]]),
    /Invalid MIDI note in bar 2/,
  );
  assert.throws(() => encodeMidi([[{ ...note, len: 2_000_000 }]]), /too long/);
});
