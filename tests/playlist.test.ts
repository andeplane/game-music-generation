import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawTrack, rememberTrack } from '../src/music/playlist';

const ids = ['bay', 'reef', 'cove', 'shore'];

test('each cycle visits every track, with a fresh opener and no consecutive repeats', () => {
  let history: string[] = [];
  let last: string | undefined, opener: string | undefined;
  let state = 71;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const orders = new Set<string>();
  function playCycle() {
    const played: string[] = [];
    for (let i = 0; i < ids.length; i++) {
      const draw = drawTrack(ids, Object.freeze(history), random);
      assert.notEqual(draw.id, last);
      last = draw.id;
      played.push(draw.id);
      assert.deepEqual(draw.history, played);
      history = structuredClone(draw.history);
    }
    return played;
  }
  for (let cycle = 0; cycle < 50; cycle++) {
    const played = playCycle();
    assert.deepEqual(new Set(played), new Set(ids));
    assert.notEqual(played[0], opener);
    opener = played[0];
    orders.add(played.join('/'));
  }
  assert(orders.size > ids.length);
});

test('manual selection, stale storage and catalogue changes preserve the latest valid plays', () => {
  const history = Object.freeze(['gone', 'bay', 7, 'shore', 'bay', 'cove', null]);
  const kept = rememberTrack(ids, history, 'bay');
  assert.deepEqual(kept, ['shore', 'cove', 'bay']);
  assert.equal(drawTrack(ids, kept).id, 'reef');
  assert.deepEqual(rememberTrack(ids, ids, 'reef'), ['reef']);
  assert.equal(drawTrack([...ids, 'tide'], ids).id, 'tide');
  for (const bad of [null, { bad: true }, 42, 'bay']) {
    assert.deepEqual(drawTrack(ids, bad, () => 0).history, ['bay']);
  }
});

test('small catalogues, duplicate IDs and invalid inputs', () => {
  assert.deepEqual(drawTrack(['a'], ['a']), { id: 'a', history: ['a'] });
  assert.equal(drawTrack(['a', 'b', 'a'], ['a', 'b']).id, 'a');
  assert.equal(drawTrack(['a', 'b', 'c'], ['a', 'b', 'c']).id, 'b');
  assert.throws(() => drawTrack([]));
  for (const invalid of [-1, 1, NaN])
    assert.throws(() => drawTrack(ids, [], () => invalid), /random number/);
  assert.throws(() => rememberTrack(ids, [], 'gone'));
});
