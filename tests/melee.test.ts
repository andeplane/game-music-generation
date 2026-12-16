import assert from 'node:assert/strict';
import test from 'node:test';
import type { Point, Passable, height } from '../src/island/map';
import { reach, selectTarget, Swing } from '../src/island/melee';

test('a swing hits once at 38% even when an update skips across contact', () => {
  const swing = new Swing();
  assert.equal(swing.advance(1), false);
  swing.press();
  assert.equal(swing.advance(0.16), false);
  assert.ok(swing.progress < 0.38);
  assert.equal(swing.advance(0.06), true);
  assert.equal(swing.progress, 0.38);
  assert.equal(swing.advance(0), false);
  assert.equal(swing.advance(0.04), false);
  assert.equal(swing.advance(0.26), false);
  assert.equal(swing.active, false);
  assert.equal(swing.progress, 0);
});

test('windup clicks are ignored, repeated later clicks buffer just one return swing', () => {
  const swing = new Swing();
  swing.press();
  swing.advance(0.04);
  swing.press();
  assert.equal(swing.advance(0.15), true);
  swing.advance(0.3);
  assert.equal(swing.active, false);

  swing.advance(1);
  swing.press();
  assert.equal(swing.reverse, false);
  swing.advance(0.13);
  swing.press();
  assert.equal(swing.advance(0.06), true);
  swing.press();
  swing.advance(0.21);
  swing.press();
  swing.advance(0.09);
  assert.equal(swing.active, true);
  assert.equal(swing.reverse, true);
  assert.equal(swing.progress, 0);
  assert.equal(swing.advance(0.2), true);
  assert.equal(swing.advance(0.3), false);
  assert.equal(swing.active, false);
});

test('quick separate clicks alternate direction and a pause resets the next stroke', () => {
  const swing = new Swing();
  for (const reverse of [false, true, false]) {
    swing.press();
    assert.equal(swing.reverse, reverse);
    assert.equal(swing.advance(0.2), true);
    swing.advance(0.3);
    swing.advance(0.1);
  }
  swing.advance(0.6);
  swing.press();
  assert.equal(swing.reverse, false);
});

const hero = { x: 0, z: 0 };
const flat = () => 0;
const clear = () => true;
const foe = ({ x, z }: Point, health = 2) => ({ x, z, health });

test('both views pick one centered nearby enemy regardless of array order', () => {
  const near = foe({ x: 0, z: -1.5 });
  const far = foe({ x: 0, z: -2.5 });
  const peripheral = foe({ x: 0.9, z: -0.9 });
  for (const pitch of [undefined, 0.4]) {
    for (const targets of [
      [far, peripheral, near],
      [near, peripheral, far],
    ]) {
      assert.equal(selectTarget(hero, 0, pitch, targets, flat, clear), near);
    }
  }
});

test('first person follows aim while third person allows a wider swing', () => {
  const side = foe({ x: 1.6, z: -0.9 });
  assert.equal(selectTarget(hero, 0, undefined, [side], flat, clear), side);
  assert.equal(selectTarget(hero, 0, 0.4, [side], flat, clear), undefined);
  const ahead = foe({ x: 0, z: -1.8 });
  assert.equal(selectTarget(hero, 0, -0.7, [ahead], flat, clear), undefined);
  assert.equal(selectTarget(hero, 0, 0.4, [ahead], flat, clear), ahead);
});

test('dead, overlapping, behind, distant and vertically separated enemies miss', () => {
  const invalid = [
    foe({ x: 0, z: -1.5 }, 0),
    foe({ x: 0, z: 0 }),
    foe({ x: 0, z: 1.5 }),
    foe({ x: 0, z: -reach - 0.01 }),
  ];
  const atReach = foe({ x: 0, z: -reach });
  for (const pitch of [undefined, 0.3]) {
    assert.equal(selectTarget(hero, 0, pitch, invalid, flat, clear), undefined);
    assert.equal(selectTarget(hero, 0, pitch, [atReach], flat, clear), atReach);
    for (const cliff of [-2, 2]) {
      const ground: typeof height = (_x, z) => (z < -1 ? cliff : 0);
      assert.equal(selectTarget(hero, 0, pitch, [atReach], ground, clear), undefined);
    }
  }
});

test('an obstacle blocks the direct hit and leaves a clear alternative eligible', () => {
  const blocked = foe({ x: 0, z: -2 });
  const visible = foe({ x: 1, z: -2 });
  const path: Passable = (x, z) => Math.hypot(x, z + 1) > 0.28;
  for (const pitch of [undefined, 0.35]) {
    assert.equal(selectTarget(hero, 0, pitch, [blocked], flat, path), undefined);
    assert.equal(selectTarget(hero, 0, pitch, [blocked, visible], flat, path), visible);
  }
});

test('aim rotates around the hero at arbitrary yaw, including wrapped angles', () => {
  const origin = { x: 11, z: -7 };
  const ahead = foe({ x: 9.8, z: -8.6 });
  const behind = foe({ x: 12.2, z: -5.4 });
  const north = foe({ x: 11, z: -8.5 });
  for (const yaw of [Math.atan2(3, 4), Math.atan2(3, 4) - 2 * Math.PI]) {
    for (const pitch of [undefined, 0.37]) {
      assert.equal(selectTarget(origin, yaw, pitch, [north, behind, ahead], flat, clear), ahead);
      assert.equal(
        selectTarget(origin, yaw + Math.PI, pitch, [north, behind, ahead], flat, clear),
        behind,
      );
    }
  }
});
