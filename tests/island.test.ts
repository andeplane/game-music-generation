import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { dist, height, landmarks, pathTo, shore, sites, spawn, walkable } from '../src/island/map';
import { buildWorld } from '../src/island/world';
import { initialLook, looks } from '../src/island/looks';

test('Summer Cove opens by default and shared links keep their chosen style', () => {
  assert.equal(initialLook(null).id, 'cove');
  assert.equal(initialLook('unknown').id, 'cove');
  for (const look of looks) assert.equal(initialLook(look.id), look);
});

test('the cave passage and rear crystals stay above flat ground', () => {
  for (let z = -2.1; z >= -14.5; z -= 0.25) {
    for (let x = 6.5; x <= 13.5; x += 0.25) {
      assert.equal(height(x, z), 4);
      if (Math.abs(x - 10) < 2.8 && z >= -12.7) assert.ok(walkable(x, z));
    }
  }
});

test('beach is dry and the summit overlooks the forest', () => {
  const { beach, summit } = landmarks;
  assert.ok(shore(beach.x, beach.z) > 0.6 && height(beach.x, beach.z) < 1.5);
  assert.ok(height(summit.x, summit.z) > height(spawn.x, spawn.z) + 10);
});

test('every destination can be reached in sequence with actual tree and cave collisions', () => {
  const { pass } = buildWorld(new Scene(), looks[0]);
  for (const start of [spawn, ...Object.values(landmarks)]) {
    for (const site of sites) {
      const end = landmarks[site];
      if (start === end) continue;
      const route = pathTo(start, end, pass);
      assert.ok(route.length, 'Missing route to ' + site);
      assert.deepEqual(route.at(-1), end);
      let prev = start;
      for (const p of route) {
        assert.ok(pass(p.x, p.z));
        assert.ok(dist(prev, p) <= 1.5);
        prev = p;
      }
    }
  }
});
