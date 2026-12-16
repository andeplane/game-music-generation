import * as THREE from 'three';
import { Facets, joint, solid, luminous, sides, palette } from './facets';
import { makeHead, makePack, makeLeg, makeArm, streamer } from './hero-parts';
import { makeBlade, makeSwordSweep, SwordStroke } from './sword';

export { createChest } from './chest';
export { createFirstPersonSword } from './sword';

const { leather, seam, brass, glint, red, wine } = palette;
const V = THREE.Vector3;
const tau = Math.PI * 2;

export function createHero() {
  const root = new THREE.Group();
  const body = joint(root, 0, 0.625);
  const f = new Facets();
  f.stack(
    0x09535f,
    [
      [-0.099, 0.243, 0.19],
      [0.033, 0.212, 0.142],
      [0.094, 0.186, 0.14],
    ],
    10,
  );
  f.stack(
    0x29a49e,
    [
      [-0.087, 0.246, 0.191],
      [0.014, 0.212, 0.156],
      [0.162, 0.188, 0.14],
      [0.438, 0.249, 0.174],
      [0.516, 0.203, 0.154],
      [0.544, 0.151, 0.127],
    ],
    10,
  );
  f.stack(
    brass,
    [
      [-0.084, 0.249, 0.195],
      [-0.061, 0.243, 0.191],
    ],
    10,
  );
  f.stack(
    seam,
    [
      [0.072, 0.216, 0.163],
      [0.152, 0.207, 0.16],
    ],
    10,
  );
  f.box(brass, [0, 0.112, -0.159], [0.135, 0.082, 0.037], 0.014);
  f.box(leather, [0, 0.112, -0.177], [0.081, 0.044, 0.016]);
  for (const s of sides) {
    f.rod(leather, [s * 0.159, 0.488, 0.059], [s * 0.135, 0.152, -0.116], 0.032);
    f.rod(leather, [s * 0.139, 0.478, -0.111], [s * 0.118, 0.146, -0.135], 0.03);
    f.box(brass, [s * 0.128, 0.36, -0.16], [0.049, 0.052, 0.021], 0.004);
  }
  // Scarlet mantle above a layered teal tunic.
  f.stack(
    wine,
    [
      [0.392, 0.332, 0.187],
      [0.529, 0.272, 0.19],
      [0.568, 0.211, 0.182],
    ],
    10,
  );
  f.stack(
    red,
    [
      [0.418, 0.334, 0.191],
      [0.559, 0.261, 0.203],
      [0.581, 0.211, 0.193],
    ],
    10,
  );
  f.stack(
    0xff492e,
    [
      [0.529, 0.237, 0.231],
      [0.587, 0.251, 0.224],
      [0.625, 0.218, 0.218],
    ],
    10,
  );
  f.oval(brass, [0.116, 0.522, -0.193], [0.049, 0.053, 0.024]);
  f.oval(red, [-0.199, 0.559, 0.159], [0.091, 0.097, 0.086]);
  f.build(body);

  const head = makeHead(body),
    pack = makePack(body);
  const tails = [streamer(body, -1, 1.08), streamer(body, 1, 0.57)];
  const legs = sides.map((side) => makeLeg(root, side));
  const arms = sides.map((side) => makeArm(body, side));
  const blade = makeBlade(body);
  const up = new V(0, 1, 0);
  const inverse = new THREE.Quaternion();
  const stroke = new SwordStroke();
  let step = 0,
    stride = 0,
    breath = 0,
    reverse = false;

  const mix: SwordStroke['mix'] = (rest, right, center, left) =>
    reverse ? stroke.mix(rest, left, center, right) : stroke.mix(rest, right, center, left);

  function poseUpperBody(progress: number) {
    stroke.at(progress);
    const yaw = mix(-0.154 * step, -0.53, 0.19, 0.86);
    const height = 0.626 - 0.052 * step * step;
    body.position.set(
      mix(0, 0.038, -0.016, -0.063),
      height + mix(0.007 * breath * (1 - stride), -0.027, -0.058, -0.072),
      mix(0, 0.034, -0.131, -0.064),
    );
    body.rotation.set(
      mix(0.132 * stride, -0.066, 0.224, 0.171),
      yaw,
      mix(-0.036 * step, 0.126, -0.036, -0.164),
      'YXZ',
    );

    const { shoulder, elbow } = arms[1];
    shoulder.rotation.set(
      mix(-0.13 - step * 0.61, 1.31, 1.196, 0.97),
      mix(0, -0.416, 0.281, 0.82),
      mix(0.26 + 0.04 * breath, 0.58, 0.13, -0.19),
      'YXZ',
    );
    elbow.rotation.x = mix(0.42 + 0.47 * stride, 0.87, 0.225, 0.61);
    blade.position
      .set(0, -0.202, 0)
      .applyQuaternion(elbow.quaternion)
      .add(elbow.position)
      .applyQuaternion(shoulder.quaternion)
      .add(shoulder.position);

    return yaw;
  }

  const sweep = makeSwordSweep(root, (progress, hand, axis) => {
    const yaw = poseUpperBody(progress);
    // Evaluate the ribbon in hero space, independent of the rotating torso.
    hand.copy(blade.position).applyQuaternion(body.quaternion).add(body.position);
    const elevation = mix(0.335 + 0.05 * breath, 0.71, reverse ? 0.152 : 0.08, -0.42);
    const reach = Math.cos(elevation);
    const contact = Math.asin(THREE.MathUtils.clamp(-hand.x / (0.59 * reach), -1, 1));
    const angle = mix(1.17 - 0.13 * step + yaw, 1.54, contact, -1.48);
    axis.set(Math.sin(angle) * reach, Math.sin(elevation), -Math.cos(angle) * reach);
    inverse.copy(body.quaternion).invert();
    blade.quaternion.setFromUnitVectors(up, axis).premultiply(inverse);
    blade.rotateY(mix(0, -0.41, reverse ? 0.51 : -0.51, 0.24));
  });

  function animate(time: number, walk: number, attack: number, reverseSwing = false) {
    const t = time * 10.45;
    stride = THREE.MathUtils.clamp(walk, 0, 1);
    step = Math.sin(t) * stride;
    breath = Math.sin(time * 2.8);
    reverse = reverseSwing;
    sweep(attack);
    const turn = body.rotation.y + 0.154 * step;
    head.rotation.set(
      -body.rotation.x * 0.88 + 0.036 * breath,
      0.08 * step - 0.74 * turn + 0.058 * Math.sin(time * 1.31),
      0.032 * step - 0.42 * body.rotation.z,
    );
    pack.rotation.z = 0.036 * Math.cos(t) * stride - 0.099 * turn;
    for (const tail of tails) tail(time, stride);
    for (const leg of legs) leg(t, stride, Math.min(body.position.y, 0.626));
    const { shoulder, elbow } = arms[0];
    shoulder.rotation.set(
      stroke.mix(-0.13 + step * 0.61, 0.11, -0.82, -0.32) - 0.47 * turn,
      -0.23 * turn,
      stroke.mix(-0.26 - 0.04 * breath, -0.53, -0.72, -0.47),
      'YXZ',
    );
    elbow.rotation.x = stroke.mix(0.42 + 0.47 * stride, 0.85, 0.43, 0.68);
  }
  animate(0, 0, 0);
  return { root, animate };
}

export function createEnemy() {
  const root = new THREE.Group();
  const body = joint(root, 0, 0.52);
  const f = new Facets();
  const mint = 0x5aeacf,
    leaf = 0x82ad36;
  // A forest seed with a matte face under a tufted hood of moss.
  f.stack(
    0x19253e,
    [
      [-0.369, 0.257, 0.249],
      [-0.248, 0.408, 0.362],
      [0.05, 0.475, 0.416],
      [0.26, 0.397, 0.333],
      [0.372, 0.218, 0.213],
    ],
    12,
  );
  f.stack(
    0x255a47,
    [
      [0.047, 0.498, 0.435],
      [0.247, 0.465, 0.391],
      [0.364, 0.321, 0.28],
      [0.41, 0.116, 0.101],
    ],
    12,
  );
  for (let i = 0; i < 11; i++) {
    const a = (i * tau) / 11;
    const x = Math.sin(a),
      z = Math.cos(a);
    f.oval(
      i % 2 ? leaf : 0x50873d,
      [0.362 * x, 0.209 + 0.055 * Math.cos(a * 3), z * 0.307],
      [0.177, 0.163, 0.159],
      x * 0.33,
    );
    if (z > -0.65)
      f.rod(
        0x39743d,
        [x * 0.38, 0.167, z * 0.336],
        [x * 0.54, -0.064, z * 0.457],
        [0.103, 0.003],
        5,
      );
  }
  for (const s of sides) {
    f.oval(0x23404b, [s * 0.439, -0.148, -0.024], [0.115, 0.183, 0.15], s * 0.21);
    f.oval(0x54914f, [s * 0.467, -0.027, -0.002], [0.13, 0.094, 0.14]);
    f.rod(glint, [s * 0.104, -0.19, -0.345], [s * 0.099, -0.271, -0.338], [0.036, 0.002], 5);
    f.rod(0x217f77, [s * 0.199, 0.212, -0.088], [s * 0.375, 0.522, -0.037], [0.129, 0.098], 5);
    f.rod(mint, [s * 0.375, 0.522, -0.037], [s * 0.403, 0.749, 0.022], [0.099, 0.001], 5);
    f.oval(0xa3c440, [s * 0.121, 0.39, 0.088], [0.084, 0.201, 0.089], s * -0.66);
    f.rod(0xb3d342, [s * 0.234, 0.121, -0.365], [s * 0.009, 0.076, -0.409], [0.044, 0.03], 5);
  }
  f.oval(mint, [0, 0.206, -0.404], [0.089, 0.117, 0.055]);
  const coat = solid.clone();
  coat.emissive.set('#ffac54');
  f.build(body, coat);
  const eyeGroup = joint(body, 0, -0.048, -0.383);
  const eyes = new Facets();
  for (const s of sides) {
    eyes.oval(0xff9531, [s * 0.166, 0, 0], [0.091, 0.059, 0.042], s * 0.52);
    eyes.oval(0xfff49c, [s * 0.163, 0, -0.02], [0.066, 0.043, 0.038], s * 0.52);
  }
  eyes.build(eyeGroup, luminous);
  const feet = sides.map((s) => {
    const foot = joint(root, s * 0.202);
    const shoe = new Facets();
    shoe.stack(
      0x182638,
      [
        [0, 0.131, 0.127, 0, -0.036],
        [0.084, 0.152, 0.169, 0, -0.055],
        [0.289, 0.092, 0.087],
      ],
      8,
    );
    for (const toe of sides)
      shoe.oval(0x426364, [0.048 * toe, 0.093, -0.178], [0.057, 0.052, 0.069]);
    shoe.build(foot, coat);
    return foot;
  });
  function animate(time: number, walk: number, hit: number, direction = 1, crouch = 0) {
    const beat = time * 10;
    const bounce =
      (Math.sin(time * 3.4) * 0.013 + walk * Math.abs(Math.cos(beat)) * 0.064) * (1 - hit);
    const bend = direction * hit;
    // The coat belongs to this one creature. Its neighbors keep their own colors.
    coat.emissiveIntensity = THREE.MathUtils.smoothstep(hit, 0.32, 0.98) * 0.81 + crouch * 0.26;
    body.position.set(
      -bend * 0.14,
      0.52 + bounce - hit * 0.055 - crouch * 0.13,
      hit * 0.15 - crouch * 0.075,
    );
    body.rotation.set(
      hit * 0.53 - crouch * 0.32,
      -0.19 * Math.sin(beat) * walk + bend * 0.38,
      0.12 * walk * Math.sin(beat) + bend * 0.56,
    );
    body.scale.set(
      1 + 0.18 * hit + crouch * 0.12,
      1 - 0.32 * hit + bounce * 0.4 - 0.21 * crouch,
      1 + 0.14 * hit,
    );
    const blink = Math.max(0, Math.sin(time * 1.8)) ** 80;
    eyeGroup.scale.set(1 + 0.2 * hit, hit > 0.06 ? 0.14 : 1 - 0.833 * blink + 0.35 * crouch, 1);
    for (let i = 0; i < 2; i++) {
      const step = walk * Math.sin(beat) * sides[i];
      feet[i].position.set(
        (0.202 + 0.105 * hit) * sides[i],
        0.11 * Math.max(0, walk * Math.cos(beat) * sides[i]) + 0.13 * hit,
        -0.111 * step - hit * 0.1,
      );
      feet[i].rotation.x = 0.2 * step + hit * 0.84;
    }
  }
  animate(0, 0, 0);
  return { root, animate };
}
