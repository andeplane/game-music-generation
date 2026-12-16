import * as THREE from 'three';
import { Facets, joint, solid, sides, palette } from './facets';

const { leather, seam, honey, brass, glint, blue, dark, skin, red, wine } = palette;
const V = THREE.Vector3;
const pi = Math.PI;
const tau = Math.PI * 2;

// A folded ribbon with two tapering tails. Both start inside the collar.
export function streamer(parent: THREE.Group, side: -1 | 1, length: number) {
  const ribbon = joint(parent, side * 0.18, 0.584, 0.146);
  const geo = new THREE.BufferGeometry();
  const count = 9,
    positions = new THREE.BufferAttribute(new Float32Array((count + 1) * 9), 3);
  const segments: { index: number; u: number; halfWidth: number; arc: number }[] = [];
  const indices: number[] = [],
    colors: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = 3 * i;
    const u = i / count;
    segments.push({ index: p, u, halfWidth: 0.07 * (1 - 0.43 * u), arc: 0.06 * Math.sin(u * pi) });
    for (const color of [wine, red, i === count - 1 ? glint : 0xff5031]) {
      const c = new THREE.Color(color);
      colors.push(c.r, c.g, c.b);
    }
    if (i < count)
      indices.push(p, p + 1, p + 3, p + 1, p + 4, p + 3, p + 1, p + 2, p + 4, p + 2, p + 5, p + 4);
  }
  geo.setAttribute('position', positions);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const tail = new THREE.Mesh(geo, solid);
  tail.castShadow = true;
  tail.frustumCulled = false;
  ribbon.add(tail);
  return (time: number, walk: number) => {
    for (const { index, u, halfWidth, arc } of segments) {
      const angle = time * (3.8 + walk * 1.7) - u * 6 + side;
      const x = side * (0.4 - 0.12 * walk) * length * u + Math.cos(angle) * u * 0.052;
      const y = length * u * (-0.39 + 0.24 * walk + 0.1 * Math.sin(angle)) + arc;
      const z = u * length * (0.59 + 0.18 * walk) + arc;
      positions.setXYZ(index, x, y - halfWidth, z);
      positions.setXYZ(index + 1, x + 0.023 * side, y, z + (u === 1 ? -0.06 : 0.017));
      positions.setXYZ(index + 2, x, y + halfWidth, z + 0.033 * Math.sin(angle));
    }
    positions.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

// All character roots face -Z, with Y on the ground at the feet.
export function makeHead(parent: THREE.Group) {
  const head = joint(parent, 0, 0.772, -0.027);
  const f = new Facets();
  f.stack(
    skin,
    [
      [-0.196, 0.105, 0.12, 0, -0.035],
      [-0.122, 0.203, 0.189, 0, -0.023],
      [0.043, 0.241, 0.223],
      [0.162, 0.202, 0.182],
      [0.21, 0.144, 0.108],
    ],
    12,
  );
  for (const side of sides) {
    f.oval(skin, [side * 0.23, -0.027, 0], [0.063, 0.082, 0.044], side * -0.46);
    f.oval(0x522534, [side * 0.096, -0.035, -0.196], [0.023, 0.041, 0.014]);
    f.oval(0xfff1ce, [side * 0.089, -0.015, -0.209], [0.008, 0.009, 0.006]);
    f.rod(0x48232c, [side * 0.065, 0.021, -0.214], [side * 0.129, 0.034, -0.19], 0.01);
    f.oval(0xd36e51, [side * 0.14, -0.079, -0.166], [0.039, 0.017, 0.012]);
    f.oval(brass, [side * 0.244, -0.096, 0.007], [0.023, 0.027, 0.019]);
  }
  f.rod(0x803e36, [-0.028, -0.128, -0.205], [0.031, -0.13, -0.204], 0.006);
  // Hair grows in overlapping tufts with highlights on the crown.
  f.stack(
    0x281f31,
    [
      [0.02, 0.268, 0.25, 0, 0.03],
      [0.125, 0.294, 0.274],
      [0.259, 0.216, 0.21],
      [0.304, 0.117, 0.11],
    ],
    10,
  );
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * tau;
    const x = Math.sin(a),
      z = Math.cos(a);
    const reach = z < -0.62 ? 0.041 : z < -0.15 ? -0.111 : -0.18;
    f.stack(
      i % 3 === 0 ? 0x492a32 : 0x352333,
      [
        [reach + 0.041 * Math.sin(i * 5), 0.013, 0.016, x * 0.242 + 0.04, z * 0.246 + 0.008],
        [0.052, 0.118, 0.103, x * 0.195, z * 0.203 + 0.019],
        [0.173, 0.125, 0.114, x * 0.181, z * 0.176 + 0.015],
        [0.239, 0.064, 0.057, x * 0.139 - 0.027, z * 0.121 + 0.004],
      ],
      6,
    );
  }
  f.oval(0x452837, [-0.084, 0.242, -0.076], [0.206, 0.098, 0.184], 0.2);
  f.rod(0x442739, [0.048, 0.241, 0.045], [-0.145, 0.354, -0.089], [0.109, 0.008]);
  f.rod(0x55303a, [-0.108, 0.203, 0.053], [-0.326, 0.268, 0.09], [0.107, 0.006]);
  f.rod(0x392332, [0.124, 0.208, -0.065], [0.299, 0.316, -0.109], [0.125, 0.009]);
  f.rod(0x432632, [0.195, 0.107, -0.109], [0.347, 0.115, -0.165], [0.126, 0.004]);
  f.rod(0x342333, [0.254, 0.036, -0.104], [0.339, -0.063, -0.151], [0.09, 0.002]);
  f.build(head);
  return head;
}

export function makePack(parent: THREE.Group) {
  const bag = joint(parent, 0, 0.316, 0.2);
  const f = new Facets();
  f.box(seam, [0, 0, 0], [0.381, 0.369, 0.198], 0.046);
  f.box(honey, [0, 0.005, 0.022], [0.362, 0.35, 0.18], 0.04);
  f.box(leather, [0, 0.089, 0.089], [0.377, 0.153, 0.067], 0.027);
  f.box(0x9b502a, [0, 0.105, 0.107], [0.35, 0.105, 0.047], 0.02);
  // A brass compass rose on the flap.
  f.rod(seam, [0, 0.062, 0.113], [0, 0.062, 0.14], 0.073);
  f.rod(brass, [0, 0.062, 0.14], [0, 0.062, 0.149], [0.066, 0.06], 10);
  f.rod(0x225260, [0, 0.062, 0.15], [0, 0.062, 0.157], 0.046, 10);
  for (const side of sides) {
    f.triangle(
      glint,
      new V(-0.021, 0.062, 0.161),
      new V(0.022, 0.062, 0.161),
      new V(0, 0.062 + side * 0.06, 0.161),
    );
    f.box(seam, [side * 0.124, 0.007, 0.127], [0.047, 0.258, 0.027], 0.009);
    f.box(brass, [side * 0.124, -0.037, 0.143], [0.066, 0.044, 0.022], 0.006);
    f.box(leather, [side * 0.124, -0.037, 0.155], [0.038, 0.021, 0.006]);
    f.box(leather, [side * 0.2, -0.046, 0.013], [0.075, 0.14, 0.136], 0.017);
    f.box(honey, [side * 0.201, -0.004, 0.019], [0.083, 0.043, 0.147], 0.014);
  }
  f.rod(0xc69861, [-0.241, 0.187, 0.019], [0.241, 0.187, 0.019], 0.079, 10);
  for (const side of sides) {
    f.rod(0xf6d89e, [side * 0.239, 0.187, 0.019], [side * 0.251, 0.187, 0.019], 0.064);
    f.rod(leather, [side * 0.108, 0.187, 0.019], [side * 0.141, 0.187, 0.019], 0.087, 10);
  }
  f.build(bag);
  return bag;
}

export function makeLeg(parent: THREE.Group, side: number) {
  const hip = joint(parent, side * 0.109);
  const knee = joint(hip, 0, -0.27);
  const ankle = joint(knee, 0, -0.253);
  const upper = new Facets();
  upper.stack(
    dark,
    [
      [-0.292, 0.077, 0.076],
      [-0.213, 0.087, 0.089],
      [-0.082, 0.102, 0.115],
      [0.04, 0.084, 0.103],
    ],
    8,
  );
  upper.stack(
    0x473040,
    [
      [-0.192, 0.093, 0.103],
      [-0.161, 0.097, 0.107],
    ],
    8,
  );
  upper.build(hip);
  const shin = new Facets();
  shin.oval(dark, [0, -0.014, 0], [0.085, 0.093, 0.085]);
  shin.stack(
    leather,
    [
      [-0.261, 0.066, 0.076],
      [-0.087, 0.084, 0.09],
      [-0.045, 0.079, 0.089],
    ],
    8,
  );
  shin.stack(
    honey,
    [
      [-0.113, 0.092, 0.097],
      [-0.057, 0.099, 0.104],
    ],
    8,
  );
  shin.box(brass, [side * 0.089, -0.081, 0], [0.018, 0.035, 0.045], 0.006);
  shin.build(knee);
  const shoe = new Facets();
  shoe.box(seam, [0, -0.088, -0.039], [0.177, 0.046, 0.292], 0.018);
  shoe.box(leather, [0, -0.034, -0.041], [0.175, 0.108, 0.284], 0.043);
  shoe.box(0x633126, [0, -0.006, -0.026], [0.176, 0.124, 0.139], 0.02);
  shoe.build(ankle);

  return (phase: number, amount: number, height: number) => {
    const travel = side * Math.sin(phase) * amount;
    const lift = Math.max(0, side * Math.cos(phase)) ** 2 * amount;
    const forward = 0.237 * travel,
      down = height - 0.111 - 0.122 * lift;
    const reach = Math.min(0.5229, Math.hypot(forward, down));
    const d = 0.27,
      e = 0.253;
    hip.position.y = height;
    hip.rotation.x =
      Math.atan2(forward, down) + Math.acos((d * d + reach * reach - e * e) / (2 * d * reach));
    knee.rotation.x = -Math.acos((reach * reach - d * d - e * e) / (2 * d * e));
    ankle.rotation.x = -hip.rotation.x - knee.rotation.x - 0.31 * lift;
    ankle.rotation.y = -side * 0.09;
  };
}

export function makeArm(parent: THREE.Group, side: number) {
  const shoulder = joint(parent, side * 0.215, 0.457, 0);
  const elbow = joint(shoulder, 0, -0.224, 0);
  const upper = new Facets();
  upper.stack(
    blue,
    [
      [-0.24, 0.071, 0.081],
      [-0.128, 0.083, 0.09],
      [-0.008, 0.105, 0.106],
      [0.049, 0.057, 0.059],
    ],
    8,
  );
  upper.stack(
    0x3bb9ac,
    [
      [-0.16, 0.093, 0.096],
      [-0.037, 0.11, 0.116],
      [0.045, 0.09, 0.092],
    ],
    8,
  );
  upper.stack(
    brass,
    [
      [-0.172, 0.093, 0.097],
      [-0.147, 0.098, 0.102],
    ],
    8,
  );
  upper.build(shoulder);
  const hand = new Facets();
  hand.oval(0xecd2a7, [0, -0.039, 0], [0.084, 0.096, 0.095]);
  hand.stack(
    leather,
    [
      [-0.191, 0.061, 0.078],
      [-0.094, 0.079, 0.087],
      [-0.056, 0.074, 0.084],
    ],
    8,
  );
  hand.stack(
    honey,
    [
      [-0.111, 0.084, 0.091],
      [-0.072, 0.083, 0.092],
    ],
    8,
  );
  hand.oval(seam, [0, -0.2, 0], [0.083, 0.093, 0.089]);
  hand.oval(0x7f3a24, [-side * 0.058, -0.191, -0.029], [0.039, 0.044, 0.052]);
  hand.build(elbow);
  return { shoulder, elbow };
}
