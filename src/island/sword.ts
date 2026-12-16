import * as THREE from 'three';
import { Facets, joint, luminous, sides, palette } from './facets';

const { leather, seam, honey, brass, glint, ice, blue } = palette;
const V = THREE.Vector3;
const pi = Math.PI;

export function makeBlade(parent: THREE.Group) {
  const blade = joint(parent);
  const f = new Facets();
  f.rod(seam, [0, -0.164, 0], [0, 0.105, 0], 0.027);
  f.oval(brass, [0, -0.158, 0], [0.049, 0.057, 0.049]);
  f.rod(brass, [0, 0.063, 0], [0, 0.139, 0], 0.058);
  for (const side of sides) {
    f.rod(brass, [0, 0.091, 0], [side * 0.141, 0.126, 0], [0.052, 0.029], 5);
    f.oval(glint, [side * 0.143, 0.129, 0], [0.029, 0.041, 0.03]);
  }
  f.oval(0x10a8a9, [0, 0.098, 0], [0.045, 0.042, 0.067]);
  const mid = new V(0, 0.141, 0.037),
    heel = new V(0, 0.141, -0.037),
    tip = new V(0, 0.906, 0);
  for (const side of sides) {
    const edge = new V(side * 0.065, 0.143, 0);
    const corner = new V(side * 0.049, 0.739, 0);
    const high = new V(0, 0.744, 0.023),
      low = new V(0, 0.744, -0.023);
    f.quad(side > 0 ? 0xcffaff : 0x90cfe3, mid, edge, corner, high);
    f.quad(side > 0 ? 0x93d8ee : 0xe8ffff, heel, edge, corner, low);
    f.triangle(0xf1ffff, corner, high, tip);
    f.triangle(0xb2eefa, corner, low, tip);
  }
  f.build(blade);
  const light = new Facets();
  light.rod(ice, [0, 0.204, 0.038], [0, 0.677, 0.026], [0.009, 0.003], 4);
  light.rod(ice, [0, 0.204, -0.038], [0, 0.677, -0.026], [0.009, 0.003], 4);
  light.build(blade, luminous);
  return blade;
}

// Both views use the same beat. The wrist accelerates through contact at
// 0.38, coasts to the end of the cut, then settles back into the walk cycle.
export class SwordStroke {
  private start = 0;
  private hit = 0;
  private end = 0;
  private idle = 1;
  returnDip = 0;

  at(t: number) {
    const smooth = THREE.MathUtils.smoothstep;
    const wind = smooth(t, 0, 0.21);
    const pass = smooth(t, 0.21, 0.55);
    const recover = smooth(t, 0.55, 1);
    const active = wind - recover;
    // Interpolate a quadratic through all three poses, including the middle.
    this.idle = 1 - active;
    this.hit = active * 4 * pass * (1 - pass);
    this.start = active * (1 - pass) - this.hit * 0.5;
    this.end = active * pass - this.hit * 0.5;
    this.returnDip = Math.sin(pi * recover);
  }

  mix(rest: number, wind: number, contact: number, follow: number) {
    return rest * this.idle + wind * this.start + contact * this.hit + follow * this.end;
  }
}

// Resample the exact blade axis, even on a slow frame or during a hit pause.
// Several rows of vertex alpha give the ribbon a bright rim and a soft wake.
export function makeSwordSweep(
  parent: THREE.Group,
  sample: (progress: number, hand: THREE.Vector3, axis: THREE.Vector3) => void,
) {
  const hand = new V();
  const axis = new V();
  const rows = 18;
  const profile = [0, 0.042, 0.105, 0.27, 0.65, 1];
  const opacity = [0, 0.91, 0.63, 0.29, 0.1, 0];
  const colors = [ice, 0xf2ffff, 0xb6ffff, 0x68eafa, 0x68bcef, 0x4085e9];
  const n = profile.length;
  const points = new THREE.BufferAttribute(new Float32Array((rows + 1) * n * 3), 3);
  points.setUsage(THREE.DynamicDrawUsage);
  const tint: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < n; j++) {
      const color = new THREE.Color(colors[j]);
      tint.push(color.r, color.g, color.b, opacity[j] * (1 - i / rows) ** 0.72);
      if (i === rows || j === n - 1) continue;
      const p = i * n + j;
      indices.push(p, p + 1, p + n, p + 1, p + n + 1, p + n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', points);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 4));
  geo.setIndex(indices);
  const paint = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  paint.forceSinglePass = true;
  const sweep = new THREE.Mesh(geo, paint);
  sweep.frustumCulled = false;
  parent.add(sweep);

  function updateSweep(progress: number) {
    sweep.visible = progress > 0.21 && progress < 0.65;
    if (!sweep.visible) {
      sample(progress, hand, axis);
      return;
    }
    const smooth = THREE.MathUtils.smoothstep;
    paint.opacity = smooth(progress, 0.21, 0.315) * (1 - smooth(progress, 0.49, 0.65));
    // Oldest first so the final sample also poses the visible character.
    for (let i = rows; i >= 0; i--) {
      const u = i / rows;
      sample(progress - u * Math.min(0.207, progress - 0.21), hand, axis);
      const width = 0.61 * (1 - u) ** 0.76;
      for (let j = 0; j < n; j++) {
        const r = 0.905 - width * profile[j];
        points.setXYZ(i * n + j, hand.x + r * axis.x, hand.y + r * axis.y, hand.z + r * axis.z);
      }
    }
    points.needsUpdate = true;
  }
  return updateSweep;
}

// Keyframes are asymmetric so both swings pass through the reticle.
const forehand = {
  wind: { x: 0.377, y: -0.118, z: -0.762, yaw: 0.552, pitch: 0.997, roll: -0.59 },
  contact: { x: 0.174, y: -0.279, roll: -0.315 },
  follow: { x: -0.13, y: -0.445, yaw: -1.492, pitch: -0.193, roll: 0.58 },
};
const backhand = {
  wind: { x: 0.028, y: -0.409, z: -0.79, yaw: -1.43, pitch: -0.056, roll: 0.42 },
  contact: { x: 0.16, y: -0.218, roll: 0.315 },
  follow: { x: 0.359, y: -0.171, yaw: 1.11, pitch: 0.783, roll: -0.6 },
};

/** View model for a separate 65° vertical field of view, looking down -Z. */
export function createFirstPersonSword() {
  const root = new THREE.Group();
  const grip = joint(root);
  makeBlade(grip);
  const glove = new Facets();
  glove.oval(seam, [0.045, -0.017, 0.005], [0.067, 0.094, 0.085]);
  for (let i = 0; i < 4; i++) {
    const y = 0.036 - i * 0.034;
    glove.rod(i === 3 ? seam : leather, [-0.035, y, 0.032], [0.056, y, 0.053], [0.019, 0.022]);
    glove.oval(leather, [-0.035, y, 0.013], [0.023, 0.022, 0.044]);
  }
  glove.rod(leather, [0.06, -0.048, 0.068], [-0.014, 0.026, 0.067], [0.034, 0.023]);
  glove.oval(honey, [-0.012, 0.024, 0.068], [0.026, 0.024, 0.022]);
  glove.build(grip);

  // The sleeve always runs off the bottom right of the frame, even on the follow-through.
  const sleeve = joint(root);
  const arm = new Facets();
  arm.stack(blue, [
    [0.08, 0.067, 0.067],
    [0.58, 0.104, 0.104],
    [1, 0.134, 0.134],
  ]);
  arm.stack(leather, [
    [0.02, 0.062, 0.068],
    [0.18, 0.085, 0.085],
    [0.46, 0.094, 0.094],
  ]);
  arm.stack(brass, [
    [0.11, 0.084, 0.084],
    [0.16, 0.088, 0.088],
  ]);
  arm.stack(honey, [
    [0.35, 0.098, 0.098],
    [0.46, 0.104, 0.104],
  ]);
  arm.stack(glint, [
    [0.43, 0.105, 0.105],
    [0.46, 0.105, 0.105],
  ]);
  arm.build(sleeve);

  const up = new V(0, 1, 0);
  const armAxis = new V();
  const stroke = new SwordStroke();
  let width = 1,
    sway = 0,
    bob = 0,
    reverse = false;

  function sampleHand(progress: number, hand: THREE.Vector3, axis: THREE.Vector3) {
    stroke.at(progress);
    const dip = stroke.returnDip;
    const pose = reverse ? backhand : forehand;
    const { x, y } = pose.contact;
    const radius = 0.599;
    hand.set(
      stroke.mix(0.341 * width + sway, pose.wind.x * width, x * width, pose.follow.x * width) +
        dip * 0.061,
      stroke.mix(-0.399 + bob, pose.wind.y, y, pose.follow.y) - dip * 0.069,
      stroke.mix(-0.83, pose.wind.z, -1.016, -0.882) + dip * 0.056,
    );
    // Aim a point on the blade through the reticle at contact on every aspect.
    const pitchAtHit = Math.asin(-y / radius);
    const yawAtHit = Math.asin((-x * width) / (radius * Math.cos(pitchAtHit)));
    const yaw = stroke.mix(-0.143 + sway, pose.wind.yaw, yawAtHit, pose.follow.yaw);
    const pitch =
      stroke.mix(0.722 + bob, pose.wind.pitch, pitchAtHit, pose.follow.pitch) - dip * 0.144;
    axis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    grip.position.copy(hand);
    grip.quaternion.setFromUnitVectors(up, axis);
    grip.rotateY(
      stroke.mix(-0.235, pose.wind.roll, pose.contact.roll, pose.follow.roll) + 0.277 * dip,
    );
  }
  const sweep = makeSwordSweep(root, sampleHand);

  function animate(
    time: number,
    walk: number,
    attack: number,
    aspect: number,
    reverseSwing = false,
  ) {
    width = Math.min(aspect, 2.25);
    sway = Math.sin(time * 10.45) * walk * 0.019 + Math.sin(time * 1.58) * 0.006;
    bob = Math.cos(time * 20.9) * walk * 0.012 + Math.sin(time * 2.8) * 0.008;
    reverse = reverseSwing;
    sweep(attack);
    sleeve.position.set(0.049, -0.014, 0.026).applyQuaternion(grip.quaternion).add(grip.position);
    armAxis.set(0.49 * width, -0.65, -0.48).sub(sleeve.position);
    sleeve.scale.y = armAxis.length();
    sleeve.quaternion.setFromUnitVectors(up, armAxis.normalize());
  }
  animate(0, 0, 0, 16 / 9);
  return { root, animate };
}
