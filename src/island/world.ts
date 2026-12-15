import * as T from 'three';
import { plantGrove } from './grove';
import { buildCave } from './cave';
import type { Look } from './looks';
import { clamp, dist, height, landmarks, seeded, shore, sites, smooth, trail, walkable } from './map';

const tau = Math.PI * 2;
const color = (hex: string) => new T.Color(hex);
const lambert = (hex: string) => new T.MeshLambertMaterial({ color: hex, flatShading: true });
function paintLand(scene: T.Scene, look: Look) {
  const n = 224;
  const terrain = new T.PlaneGeometry(112, 112, n, n);
  terrain.rotateX(-Math.PI / 2);
  const pos = terrain.attributes.position;
  const tones = [];
  const sand = color(look.sand),
    land = color(look.land),
    path = color(look.path),
    rock = color(look.rock);
  const rng = seeded(2231);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const h = height(x, z),
      edge = shore(x, z),
      p = trail(x, z);
    pos.setY(i, h);
    const shade =
      1 +
      0.052 * Math.sin(2 * x + z) * Math.cos(z - x) +
      0.07 * Math.cos(0.61 * x - 0.32 * z) +
      0.045 * (rng() - 0.5);
    const c = land
      .clone()
      .lerp(rock, smooth(10, 17, h) * smooth(3, 7, p))
      .lerp(path, 1 - smooth(0.75, 1.36, p + 0.12 * Math.sin(z * 1.75)))
      .lerp(sand, 1 - smooth(5, 8, edge));
    c.multiplyScalar(
      shade * (1 - 0.72 * smooth(3.3, 2.7, Math.abs(x - 10)) * smooth(-2, -6, z) * smooth(-14, -12, z)),
    );
    tones.push(c.r, c.g, c.b);
  }
  terrain.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
  terrain.computeVertexNormals();
  const ground = new T.Mesh(
    terrain,
    new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
}

function plants(scene: T.Scene, look: Look) {
  const random = seeded(1207);
  const trees: { x: number; y: number; z: number; size: number }[] = [],
    patches: typeof trees = [];
  function tree(x: number, z: number, size: number) {
    trees.push({ x, z, size, y: height(x, z) });
  }
  tree(-4.8, 24, 9.2);
  tree(4.6, 23, 8.5);
  tree(6.4, 18.5, 9.6);
  tree(-6.2, 20, 6.1);
  tree(-8.7, 14, 5);
  tree(9, 9, 6);
  tree(-4.5, 10, 5.7);
  for (let i = 0; i < 2200 && trees.length < 440; i++) {
    const x = random() * 94 - 47,
      z = random() * 94 - 47,
      size = (4 + 6.1 * random()) * (1 - smooth(8, 24, height(x, z)) * 0.6);
    if (
      shore(x, z) < 7 ||
      trail(x, z) < 2 ||
      height(x, z) > 19 ||
      sites.some((id) => dist(landmarks[id], { x, z }) < 3.7)
    )
      continue;
    if (z > -18 && z < 1.2 && x > 1 && x < 18) continue;
    if (z > 4 && z < 36 && Math.abs(x) < Math.max(4.5, (28 - z) * 0.62)) continue;
    if (z < 14 && z > -27 && Math.abs(x) < 3.5) continue;
    if (trees.some((t) => dist({ x, z }, t) < (size + t.size) * 0.185)) continue;
    tree(x, z, size);
  }
  for (let i = 0; i < 5200; i++) {
    const x = i < 2000 ? random() * 22 - 11 : random() * 85 - 42.5,
      z = i < 2000 ? random() * 20 + 10 : random() * 85 - 42.5;
    if (
      !walkable(x, z) ||
      shore(x, z) < 6 ||
      trail(x, z) < 1.05 ||
      (x > 6 && x < 14 && z < -2 && z > -15)
    )
      continue;
    if (i < 2000 && random() > 0.45) continue;
    patches.push({ x, z, y: height(x, z), size: random() * 0.95 + 0.62 });
  }
  plantGrove(scene, look, trees, patches, random, height);
  return trees;
}

function details(scene: T.Scene, look: Look) {
  const random = seeded(141);
  const block = look.shape === 'block';
  const matrix = new T.Object3D();
  const stones = new T.InstancedMesh(
    block ? new T.BoxGeometry(1.6, 1.6, 1.6) : new T.DodecahedronGeometry(1),
    lambert(look.rock),
    1000,
  );
  let count = 0;
  function stone(x: number, y: number, z: number, s: number, sy: number, sz: number, tone: T.Color) {
    matrix.position.set(x, y, z);
    matrix.scale.set(s, sy, sz);
    matrix.rotation.set(0, block ? 0 : random() * tau, block ? 0 : random() * 0.46 - 0.23);
    matrix.updateMatrix();
    stones.setMatrixAt(count, matrix.matrix);
    stones.setColorAt(count++, tone);
  }
  for (let i = 0; i < 810; i++) {
    let x = random() * 102 - 51,
      z = random() * 102 - 51;
    if (i < 140) {
      x = random() * 33 - 16;
      z = -32 + random() * 28 - 14;
    }
    if (i >= 140 && i < 370) {
      x = random() * 14 - 7;
      z = 11 + random() * 20;
    }
    const y = height(x, z),
      p = trail(x, z);
    if (
      y < -1.6 ||
      p < 0.9 ||
      (!walkable(x, z) && y > 0) ||
      sites.some((id) => dist(landmarks[id], { x, z }) < 2.7)
    )
      continue;
    if (Math.hypot(x - 1, z + 32) < 6 || (z < -18 && z > -31 && Math.abs(x) < 4)) continue;
    const s = Math.min(
      p - 0.64,
      (0.13 + random() ** 2) *
        (y > 9 ? 3.7 : y < 1 ? 1.74 : z > 10 && z < 32 && Math.abs(x) < 7 ? 0.24 : 0.66),
    );
    stone(
      x,
      y - 0.08 * s,
      z,
      s,
      s * (0.38 + random() * 0.94),
      s * 0.8,
      color('#ffffff').multiplyScalar(0.56 + 0.7 * random()),
    );
  }
  for (let i = 0; i < 25; i++) {
    const a = random() * tau,
      d = 69 + random() * 41;
    for (let j = 0; j < 5; j++)
      stone(
        Math.sin(a) * d + random() * 12,
        -2,
        Math.cos(a) * d + random() * 10,
        6 + random() * 5,
        4 + random() * 11,
        9,
        color('#8fb6c3'),
      );
  }
  stones.count = count;
  stones.castShadow = stones.receiveShadow = true;
  scene.add(stones);
  const peak = landmarks.summit,
    y = height(peak.x, peak.z);
  const pole = new T.Mesh(new T.CylinderGeometry(0.062, 0.093, 4.65, 7), lambert('#51312a'));
  pole.position.set(peak.x, y + 2.25, peak.z);
  const banner = new T.Mesh(
    new T.PlaneGeometry(2.65, 1.42, 12, 3),
    new T.MeshBasicMaterial({ color: '#ef4431', side: T.DoubleSide }),
  );
  banner.position.set(peak.x + 1.32, y + 3.77, peak.z);
  scene.add(pole, banner);
  const attr = banner.geometry.attributes.position;
  return (t: number) => {
    for (let i = 0; i < attr.count; i++)
      attr.setZ(i, 0.21 * (attr.getX(i) + 1.325) * Math.sin(attr.getX(i) * 3 - t * 4));
    attr.needsUpdate = true;
  };
}

export function buildWorld(scene: T.Scene, look: Look) {
  paintLand(scene, look);
  const trees = plants(scene, look);
  const flag = details(scene, look);
  buildCave(scene, look.rock, height);
  const pass = (x: number, z: number) =>
    walkable(x, z) &&
    !trees.some(
      (tree) => Math.abs(tree.x - x) < 0.7 && dist(tree, { x, z }) < clamp(tree.size * 0.064, 0.42, 0.7),
    );
  return { pass, flag, trees };
}
