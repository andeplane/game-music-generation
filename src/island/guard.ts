import * as T from 'three';
import { createEnemy } from './models';
import { height, clamp, smooth } from './map';

export const stagger = 0.46;
export const windup = 0.5;
const pip = new T.PlaneGeometry(1, 1);
const frame = new T.MeshBasicMaterial({ color: '#381e2b' });
const hp = new T.MeshBasicMaterial({ color: '#ff7751' });
const lost = new T.MeshBasicMaterial({ color: '#ffe694' });

// Two small health segments follow the creature, including during recoil.
// Only the segment that was just lost drains in gold.
function healthBar() {
  const root = new T.Group();
  const back = new T.Mesh(pip, frame);
  back.scale.set(0.56, 0.085, 1);
  root.add(back);
  const sections = [0, 1].map((i) => {
    const mark = new T.Mesh(pip, hp);
    mark.position.z = 0.005;
    root.add(mark);
    return mark;
  });
  function update(health: number, remaining: number, camera: T.Camera) {
    root.quaternion.copy(camera.quaternion);
    const d = camera.position.distanceTo(root.position);
    root.visible = d < 8 && (health > 0 || remaining > 0.15);
    if (!root.visible) return;
    root.scale.setScalar(clamp(0.27 * d, 0.65, 1.8));
    sections.forEach((mark, i) => {
      const full = i < health;
      mark.material = full ? hp : lost;
      const length = full ? 1 : i === health ? smooth(0.15, 0.34, remaining) : 0;
      mark.visible = length > 0;
      mark.scale.set(0.247 * length, 0.046, 1);
      mark.position.x = -0.255 + 0.262 * i + 0.1235 * length;
    });
  }
  return { root, update };
}

export function guard(x: number, z: number, id: number) {
  const model = createEnemy();
  const bar = healthBar();
  const floor = new T.Mesh(
    new T.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x211632,
      opacity: 0.34,
      transparent: true,
      depthWrite: false,
    }),
  );
  const root = new T.Group();
  root.add(model.root, bar.root, floor);
  const state = { root, x, z, id, home: { x, z }, health: 2, hit: 0, charge: 0, dx: 0, dz: 0, spin: 1 };
  function draw(clock: number, hero: { x: number; z: number }, moving: boolean) {
    const { hit, health, x, z } = state;
    root.visible = !!health || hit > 0;
    if (!root.visible) return;
    const ground = height(x, z);
    const t = 1 - hit / stagger,
      dying = !health;
    const hop = Math.sin(Math.PI * t);
    const p = state.charge / windup;
    const leap = Math.sin(Math.PI * clamp((p - 0.65) / 0.35));
    const crouch = smooth(0, 0.6, p) * (1 - smooth(0.6, 0.8, p));
    const y = ground + hop * (dying ? 0.57 : 0.32) + leap * 0.23;
    const a = Math.atan2(x - hero.x, z - hero.z);
    const tilt = dying ? t * t * 4.6 : hop * 0.31;
    model.root.position.set(x - 0.47 * leap * Math.sin(a), y, z - 0.47 * leap * Math.cos(a));
    model.root.rotation.set(tilt, a, state.spin * tilt * 0.84, 'YXZ');
    model.root.scale.setScalar(dying ? 1 - smooth(0.34, 1, t) : 1);
    model.animate(clock + id * 0.45, moving ? 1 : 0, (1 - t) ** 2, state.spin, crouch);
    floor.position.set(x, ground + 0.038, z);
    floor.scale.setScalar(model.root.scale.x * (1 - hop * 0.35));
    bar.root.position.set(x, ground + 1.47 + 0.18 * hop, z);
  }
  return Object.assign(state, {
    draw,
    updateBar(camera: T.Camera) {
      if (root.visible) bar.update(state.health, state.hit, camera);
    },
  });
}
