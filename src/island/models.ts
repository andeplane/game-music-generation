import * as THREE from 'three';

// Geometry is batched by moving joint. The faces stay flat while each facet
// picks up the same light as the surrounding island.
type Point = [number, number, number];
type Ring = [height: number, radiusX: number, radiusZ: number, x?: number, z?: number];
const V = THREE.Vector3;
const pi = Math.PI;
const tau = pi * 2;
const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const luminous = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const sphere = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');

function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

class Facets {
  private points: number[] = [];
  private paint: number[] = [];
  private shade = new THREE.Color();

  triangle(color: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    this.shade.setHex(color);
    for (const p of [a, b, c]) {
      this.points.push(p.x, p.y, p.z);
      this.paint.push(this.shade.r, this.shade.g, this.shade.b);
    }
  }

  quad(color: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    this.triangle(color, a, b, c);
    this.triangle(color, a, c, d);
  }

  rings(color: number, layers: THREE.Vector3[][]) {
    for (let i = 0; i < layers.length - 1; i++) {
      const a = layers[i],
        b = layers[i + 1];
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length;
        this.quad(color, a[j], a[k], b[k], b[j]);
      }
    }
    const base = layers[0],
      top = layers[layers.length - 1];
    for (let i = 1; i < base.length - 1; i++) {
      this.triangle(color, base[0], base[i + 1], base[i]);
      this.triangle(color, top[0], top[i], top[i + 1]);
    }
  }

  stack(color: number, levels: Ring[], n = 9) {
    this.rings(
      color,
      levels.map(([y, rx, rz, x = 0, z = 0]) =>
        Array.from({ length: n }, (_, i) => {
          const a = (tau * (i + 0.5)) / n;
          return new V(x + rx * Math.sin(a), y, z + rz * Math.cos(a));
        }),
      ),
    );
  }

  box(color: number, [x, y, z]: Point, [width, height, depth]: Point, bevel = 0) {
    const w = width / 2,
      h = height / 2,
      d = depth / 2;
    const edge = Math.min(bevel, w * 0.85, h * 0.85, d * 0.85);
    const ring = (dy: number, inset: number) => {
      const a = w - inset,
        b = d - inset,
        cut = edge - inset;
      return [
        [-a + cut, b],
        [a - cut, b],
        [a, b - cut],
        [a, -b + cut],
        [a - cut, -b],
        [-a + cut, -b],
        [-a, -b + cut],
        [-a, b - cut],
      ]
        .filter((_, i) => edge || !(i % 2))
        .map(([dx, dz]) => new V(x + dx, y + dy, z + dz));
    };
    this.rings(
      color,
      edge
        ? [ring(-h, edge * 0.75), ring(-h + edge, 0), ring(h - edge, 0), ring(h, edge * 0.75)]
        : [ring(-h, 0), ring(h, 0)],
    );
  }

  rod(color: number, start: Point, end: Point, a: number, b = a, sides = 7) {
    const p = new V(...start),
      q = new V(...end),
      axis = q.clone().sub(p).normalize();
    const x = new V(0, Math.abs(axis.z) > 0.91 ? 1 : 0, Math.abs(axis.z) > 0.91 ? 0 : 1)
      .cross(axis)
      .normalize();
    const z = x.clone().cross(axis);
    const cap = (center: THREE.Vector3, r: number) =>
      Array.from({ length: sides }, (_, i) => {
        const t = (tau * i) / sides;
        return center
          .clone()
          .addScaledVector(x, r * Math.sin(t))
          .addScaledVector(z, r * Math.cos(t));
      });
    this.rings(color, [cap(p, a), cap(q, b)]);
  }

  oval(color: number, center: Point, size: Point, roll = 0) {
    const [x, y, z] = center;
    const c = Math.cos(roll),
      s = Math.sin(roll);
    const point = (i: number) => {
      const dx = sphere.getX(i) * size[0],
        dy = sphere.getY(i) * size[1];
      return new V(x + dx * c - dy * s, y + dy * c + dx * s, z + sphere.getZ(i) * size[2]);
    };
    for (let i = 0; i < sphere.count; i += 3) this.triangle(color, point(i), point(i + 1), point(i + 2));
  }

  build(parent: THREE.Object3D, material: THREE.Material = solid) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.paint, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = material === solid;
    mesh.receiveShadow = material === solid;
    parent.add(mesh);
    return mesh;
  }
}

const leather = 0x834128,
  seam = 0x40212a,
  honey = 0xc27237;
const brass = 0xecaa49,
  glint = 0xffdf8a,
  ice = 0x87f8f1,
  blue = 0x157779;
const dark = 0x25304a,
  skin = 0xd88b60,
  red = 0xe13632,
  wine = 0x8f1f37;
const sides = [-1, 1];

// A folded ribbon with two tapering tails. Both start inside the collar.
function streamer(parent: THREE.Group, side: number, length: number) {
  const ribbon = joint(parent, side * 0.18, 0.584, 0.146);
  const geo = new THREE.BufferGeometry();
  const count = 9,
    positions = new THREE.BufferAttribute(new Float32Array((count + 1) * 9), 3);
  const indices: number[] = [],
    colors: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = 3 * i;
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
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const angle = time * (3.8 + walk * 1.7) - u * 6 + side;
      const x = side * (0.4 - 0.12 * walk) * length * u + Math.cos(angle) * u * 0.052;
      const y = length * u * (-0.39 + 0.24 * walk + 0.1 * Math.sin(angle)) + 0.06 * Math.sin(u * pi);
      const z = u * length * (0.59 + 0.18 * walk) + 0.06 * Math.sin(u * pi);
      const h = 0.07 * (1 - 0.43 * u);
      positions.setXYZ(i * 3, x, y - h, z);
      positions.setXYZ(i * 3 + 1, x + 0.023 * side, y, z + (i === count ? -0.06 : 0.017));
      positions.setXYZ(i * 3 + 2, x, y + h, z + 0.033 * Math.sin(angle));
    }
    positions.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

// All character roots face -Z, with Y on the ground at the feet.
function makeHead(parent: THREE.Group) {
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
  f.rod(0x442739, [0.048, 0.241, 0.045], [-0.145, 0.354, -0.089], 0.109, 0.008);
  f.rod(0x55303a, [-0.108, 0.203, 0.053], [-0.326, 0.268, 0.09], 0.107, 0.006);
  f.rod(0x392332, [0.124, 0.208, -0.065], [0.299, 0.316, -0.109], 0.125, 0.009);
  f.rod(0x432632, [0.195, 0.107, -0.109], [0.347, 0.115, -0.165], 0.126, 0.004);
  f.rod(0x342333, [0.254, 0.036, -0.104], [0.339, -0.063, -0.151], 0.09, 0.002);
  f.build(head);
  return head;
}

function makePack(parent: THREE.Group) {
  const bag = joint(parent, 0, 0.316, 0.2);
  const f = new Facets();
  f.box(seam, [0, 0, 0], [0.381, 0.369, 0.198], 0.046);
  f.box(honey, [0, 0.005, 0.022], [0.362, 0.35, 0.18], 0.04);
  f.box(leather, [0, 0.089, 0.089], [0.377, 0.153, 0.067], 0.027);
  f.box(0x9b502a, [0, 0.105, 0.107], [0.35, 0.105, 0.047], 0.02);
  // A brass compass rose on the flap.
  f.rod(seam, [0, 0.062, 0.113], [0, 0.062, 0.14], 0.073);
  f.rod(brass, [0, 0.062, 0.14], [0, 0.062, 0.149], 0.066, 0.06, 10);
  f.rod(0x225260, [0, 0.062, 0.15], [0, 0.062, 0.157], 0.046, 0.046, 10);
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
  f.rod(0xc69861, [-0.241, 0.187, 0.019], [0.241, 0.187, 0.019], 0.079, 0.079, 10);
  for (const side of sides) {
    f.rod(0xf6d89e, [side * 0.239, 0.187, 0.019], [side * 0.251, 0.187, 0.019], 0.064);
    f.rod(leather, [side * 0.108, 0.187, 0.019], [side * 0.141, 0.187, 0.019], 0.087, 0.087, 10);
  }
  f.build(bag);
  return bag;
}

function makeLeg(parent: THREE.Group, side: number) {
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

function makeBlade(parent: THREE.Group) {
  const blade = joint(parent);
  const f = new Facets();
  f.rod(seam, [0, -0.164, 0], [0, 0.105, 0], 0.027);
  f.oval(brass, [0, -0.158, 0], [0.049, 0.057, 0.049]);
  f.rod(brass, [0, 0.063, 0], [0, 0.139, 0], 0.058);
  for (const side of sides) {
    f.rod(brass, [0, 0.091, 0], [side * 0.141, 0.126, 0], 0.052, 0.029, 5);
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
  light.rod(ice, [0, 0.204, 0.038], [0, 0.677, 0.026], 0.009, 0.003, 4);
  light.rod(ice, [0, 0.204, -0.038], [0, 0.677, -0.026], 0.009, 0.003, 4);
  light.build(blade, luminous);
  return blade;
}

function makeArm(parent: THREE.Group, side: number) {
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

// Both views use the same beat. The wrist accelerates through contact at
// 0.38, coasts to the end of the cut, then settles back into the walk cycle.
class SwordStroke {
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
function makeSwordSweep(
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

  return (progress: number) => {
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
  };
}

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

  const mix = (rest: number, right: number, center: number, left: number) =>
    reverse ? stroke.mix(rest, left, center, right) : stroke.mix(rest, right, center, left);

  const sweep = makeSwordSweep(root, (progress, hand, axis) => {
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
      f.rod(0x39743d, [x * 0.38, 0.167, z * 0.336], [x * 0.54, -0.064, z * 0.457], 0.103, 0.003, 5);
  }
  for (const s of sides) {
    f.oval(0x23404b, [s * 0.439, -0.148, -0.024], [0.115, 0.183, 0.15], s * 0.21);
    f.oval(0x54914f, [s * 0.467, -0.027, -0.002], [0.13, 0.094, 0.14]);
    f.rod(glint, [s * 0.104, -0.19, -0.345], [s * 0.099, -0.271, -0.338], 0.036, 0.002, 5);
    f.rod(0x217f77, [s * 0.199, 0.212, -0.088], [s * 0.375, 0.522, -0.037], 0.129, 0.098, 5);
    f.rod(mint, [s * 0.375, 0.522, -0.037], [s * 0.403, 0.749, 0.022], 0.099, 0.001, 5);
    f.oval(0xa3c440, [s * 0.121, 0.39, 0.088], [0.084, 0.201, 0.089], s * -0.66);
    f.rod(0xb3d342, [s * 0.234, 0.121, -0.365], [s * 0.009, 0.076, -0.409], 0.044, 0.03, 5);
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
    for (const toe of sides) shoe.oval(0x426364, [0.048 * toe, 0.093, -0.178], [0.057, 0.052, 0.069]);
    shoe.build(foot, coat);
    return foot;
  });
  function animate(time: number, walk: number, hit: number, direction = 1, crouch = 0) {
    const beat = time * 10;
    const bounce = (Math.sin(time * 3.4) * 0.013 + walk * Math.abs(Math.cos(beat)) * 0.064) * (1 - hit);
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

export function createChest() {
  const root = new THREE.Group();
  const base = new Facets();
  base.box(seam, [0, 0.26, 0], [1.25, 0.477, 0.785], 0.023);
  for (let i = 0; i < 3; i++) {
    base.box(i === 1 ? leather : 0x985028, [0, 0.153 + i * 0.116, 0], [1.263, 0.107, 0.805], 0.009);
  }
  base.box(brass, [0, 0.062, 0], [1.328, 0.119, 0.86], 0.025);
  base.box(brass, [0, 0.477, 0], [1.324, 0.079, 0.855], 0.018);
  for (const x of [-0.587, -0.365, 0.365, 0.587]) {
    base.box(brass, [x, 0.25, 0], [0.118, 0.458, 0.84], 0.009);
    for (const s of sides) {
      for (const y of [0.195, 0.369]) base.oval(glint, [x, y, s * 0.42], [0.026, 0.026, 0.023]);
    }
  }
  for (const s of sides) {
    base.box(leather, [s * 0.65, 0.257, 0], [0.021, 0.298, 0.527], 0.008);
    base.rod(brass, [s * 0.643, 0.331, -0.141], [s * 0.643, 0.331, 0.141], 0.043);
  }
  base.box(seam, [0, 0.524, 0], [1.136, 0.031, 0.71]);
  // Coins pile up into the hollow part of the arched lid.
  for (let i = 0; i < 37; i++) {
    const a = i * 2.4,
      r = Math.sqrt(i / 37);
    const h = 0.551 + (1 - r) * 0.151;
    const x = 0.461 * r * Math.cos(a),
      z = 0.258 * r * Math.sin(a);
    base.rod(i % 3 ? brass : glint, [x, 0.529, z], [x, h, z], 0.088, 0.088, 9);
  }
  base.oval(ice, [-0.157, 0.65, 0.102], [0.071, 0.138, 0.079], 0.32);
  base.oval(red, [0.261, 0.605, 0.102], [0.069, 0.097, 0.071], -0.55);
  base.build(root);

  const hinge = joint(root, 0, 0.548, -0.412);
  const lid = new Facets();
  // Build the slats, lining and straps around a common hinge axis.
  const arc = (x: number, a: number, r: number) => new V(x, Math.sin(a) * r, 0.412 + Math.cos(a) * r);
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 10,
      b = ((i + 1) * pi) / 10;
    const panel = (x: number, w: number, r: number, color: number) => {
      lid.quad(color, arc(x, a, r), arc(x + w, a, r), arc(x + w, b, r), arc(x, b, r));
    };
    panel(-0.622, 1.244, 0.409, i % 2 ? honey : 0x994529);
    panel(-0.622, 1.244, 0.371, 0x572638);
    for (const s of sides) {
      lid.triangle(leather, arc(s * 0.623, a, 0.411), arc(s * 0.623, b, 0.411), arc(s * 0.623, 0, 0));
      for (const x of [s * 0.368, s * 0.588]) {
        panel(x - 0.064, 0.128, 0.43, brass);
        for (const side of sides) {
          const edge = x + side * 0.064;
          lid.quad(
            honey,
            arc(edge, a, 0.406),
            arc(edge, b, 0.406),
            arc(edge, b, 0.43),
            arc(edge, a, 0.43),
          );
        }
        if (i % 2 === 0) {
          const p = arc(x, (a + b) * 0.5, 0.428);
          lid.oval(glint, [p.x, p.y, p.z], [0.023, 0.023, 0.023]);
        }
      }
    }
  }
  for (const s of sides) lid.box(brass, [0, 0, 0.412 + s * 0.391], [1.326, 0.055, 0.081], 0.009);
  lid.box(leather, [0, -0.037, 0.844], [0.292, 0.282, 0.049], 0.015);
  lid.box(brass, [0, -0.037, 0.871], [0.23, 0.235, 0.048], 0.016);
  lid.rod(seam, [0, -0.033, 0.893], [0, -0.033, 0.917], 0.109, 0.098, 4);
  lid.oval(0x0fc1be, [0, -0.033, 0.933], [0.074, 0.103, 0.051]);
  lid.oval(ice, [-0.018, -0.001, 0.967], [0.019, 0.024, 0.013]);
  lid.build(hinge);
  const sparkle = new Facets();
  for (let i = 0; i < 9; i++) {
    const x = 0.475 * Math.cos(i * 2.4),
      y = 0.812 + i * 0.083,
      z = 0.227 * Math.sin(i * 2.4);
    const k = i % 3 === 1 ? 1 : 0.58;
    sparkle.oval(glint, [x, y, z], [0.019 * k, 0.082 * k, 0.018 * k]);
    sparkle.oval(0xfffae1, [x, y, z], [0.061 * k, 0.021 * k, 0.057 * k]);
  }
  const loot = sparkle.build(root, luminous);
  function animate(time: number, open: number) {
    hinge.rotation.x = -1.925 * THREE.MathUtils.smoothstep(open, 0, 1);
    loot.visible = open > 0.26;
    loot.rotation.y = 0.35 * time;
    const bloom = THREE.MathUtils.smoothstep(open, 0.26, 1);
    loot.position.y = 0.042 * Math.sin(4 * time) + 0.544 * (1 - bloom);
    loot.scale.setScalar(bloom * (1 + 0.081 * Math.sin(4 * time)));
  }
  animate(0, 0);
  return { root, animate };
}

/** View model for a separate 65° vertical field of view, looking down -Z. */
export function createFirstPersonSword() {
  const root = new THREE.Group();
  const grip = joint(root);
  makeBlade(grip);
  const glove = new Facets();
  glove.oval(seam, [0.045, -0.017, 0.005], [0.067, 0.094, 0.085]);
  for (let i = 0; i < 4; i++) {
    const y = 0.036 - i * 0.034;
    glove.rod(i === 3 ? seam : leather, [-0.035, y, 0.032], [0.056, y, 0.053], 0.019, 0.022);
    glove.oval(leather, [-0.035, y, 0.013], [0.023, 0.022, 0.044]);
  }
  glove.rod(leather, [0.06, -0.048, 0.068], [-0.014, 0.026, 0.067], 0.034, 0.023);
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

  const sweep = makeSwordSweep(root, (progress, hand, axis) => {
    stroke.at(progress);
    const dip = stroke.returnDip;
    const x = reverse ? 0.16 : 0.174;
    const y = reverse ? -0.218 : -0.279;
    const radius = 0.599;
    hand.set(
      stroke.mix(
        0.341 * width + sway,
        (reverse ? 0.028 : 0.377) * width,
        x * width,
        (reverse ? 0.359 : -0.13) * width,
      ) +
        dip * 0.061,
      stroke.mix(-0.399 + bob, reverse ? -0.409 : -0.118, y, reverse ? -0.171 : -0.445) - dip * 0.069,
      stroke.mix(-0.83, reverse ? -0.79 : -0.762, -1.016, -0.882) + dip * 0.056,
    );
    // Aim a point on the blade through the reticle at contact on every aspect.
    const pitchAtHit = Math.asin(-y / radius);
    const yawAtHit = Math.asin((-x * width) / (radius * Math.cos(pitchAtHit)));
    const yaw = stroke.mix(-0.143 + sway, reverse ? -1.43 : 0.552, yawAtHit, reverse ? 1.11 : -1.492);
    const pitch =
      stroke.mix(0.722 + bob, reverse ? -0.056 : 0.997, pitchAtHit, reverse ? 0.783 : -0.193) -
      dip * 0.144;
    axis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    grip.position.copy(hand);
    grip.quaternion.setFromUnitVectors(up, axis);
    grip.rotateY(
      stroke.mix(-0.235, reverse ? 0.42 : -0.59, reverse ? 0.315 : -0.315, reverse ? -0.6 : 0.58) +
        0.277 * dip,
    );
  });

  function animate(time: number, walk: number, attack: number, aspect: number, reverseSwing = false) {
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
