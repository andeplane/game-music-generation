import * as T from 'three';
import { plantGrove, type Plant } from './grove';
import { buildCave } from './cave';
import type { Look } from './looks';
import * as map from './map';

const tau = Math.PI * 2;
const color = (hex: string) => new T.Color(hex);
const lambert = (hex: string) => new T.MeshLambertMaterial({ color: hex, flatShading: true });
function paintLand(scene: T.Scene, look: Look) {
  const subdivisions = 224;
  const span = 112;
  const terrain = new T.PlaneGeometry(span, span, subdivisions, subdivisions);
  terrain.rotateX(-Math.PI / 2);
  const pos = terrain.attributes.position;
  const tones = [];
  const sand = color(look.sand),
    land = color(look.land),
    path = color(look.path),
    rock = color(look.rock);
  const rng = map.seeded(2231);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const h = map.height(x, z),
      edge = map.shore(x, z),
      p = map.trail(x, z);
    pos.setY(i, h);
    const shade =
      1 +
      0.052 * Math.sin(2 * x + z) * Math.cos(z - x) +
      0.07 * Math.cos(0.61 * x - 0.32 * z) +
      0.045 * (rng() - 0.5);
    const c = land
      .clone()
      .lerp(rock, map.smooth(10, 17, h) * map.smooth(3, 7, p))
      .lerp(path, 1 - map.smooth(0.75, 1.36, p + 0.12 * Math.sin(z * 1.75)))
      .lerp(sand, 1 - map.smooth(5, 8, edge));
    c.multiplyScalar(
      shade *
        (1 -
          0.72 *
            map.smooth(3.3, 2.7, Math.abs(x - 10)) *
            map.smooth(-2, -6, z) *
            map.smooth(-14, -12, z)),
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

type Random = () => number;

function clearForTree({ x, z }: map.Point) {
  if (
    map.shore(x, z) < 7 ||
    map.trail(x, z) < 2 ||
    map.height(x, z) > 19 ||
    map.sites.some((id) => map.dist(map.landmarks[id], { x, z }) < 3.7)
  )
    return false;
  return !inClearing({ x, z });
}

function inClearing({ x, z }: map.Point) {
  if (z > -18 && z < 1.2 && x > 1 && x < 18) return true;
  if (z > 4 && z < 36 && Math.abs(x) < Math.max(4.5, (28 - z) * 0.62)) return true;
  return z < 14 && z > -27 && Math.abs(x) < 3.5;
}

function placeTrees(random: Random) {
  const trees: Plant[] = [];
  const treeAttempts = 2200;
  const treeLimit = 440;
  function tree({ x, z }: map.Point, size: number) {
    trees.push({ x, z, size, y: map.height(x, z) });
  }
  tree({ x: -4.8, z: 24 }, 9.2);
  tree({ x: 4.6, z: 23 }, 8.5);
  tree({ x: 6.4, z: 18.5 }, 9.6);
  tree({ x: -6.2, z: 20 }, 6.1);
  tree({ x: -8.7, z: 14 }, 5);
  tree({ x: 9, z: 9 }, 6);
  tree({ x: -4.5, z: 10 }, 5.7);
  for (let i = 0; i < treeAttempts && trees.length < treeLimit; i++) {
    const x = random() * 94 - 47,
      z = random() * 94 - 47,
      size = (4 + 6.1 * random()) * (1 - map.smooth(8, 24, map.height(x, z)) * 0.6);
    if (!clearForTree({ x, z })) continue;
    if (trees.some((t) => map.dist({ x, z }, t) < (size + t.size) * 0.185)) continue;
    tree({ x, z }, size);
  }
  return trees;
}

function clearForPatch({ x, z }: map.Point) {
  return (
    map.walkable(x, z) &&
    map.shore(x, z) >= 6 &&
    map.trail(x, z) >= 1.05 &&
    !(x > 6 && x < 14 && z < -2 && z > -15)
  );
}

function placePatches(random: Random) {
  const patches: Plant[] = [];
  const nearCamp = 2000;
  const patchAttempts = 5200;
  for (let i = 0; i < patchAttempts; i++) {
    const x = i < nearCamp ? random() * 22 - 11 : random() * 85 - 42.5,
      z = i < nearCamp ? random() * 20 + 10 : random() * 85 - 42.5;
    if (!clearForPatch({ x, z })) continue;
    if (i < nearCamp && random() > 0.45) continue;
    patches.push({ x, z, y: map.height(x, z), size: random() * 0.95 + 0.62 });
  }
  return patches;
}

function plants(scene: T.Scene, look: Look) {
  const random = map.seeded(1207);
  const trees = placeTrees(random);
  const patches = placePatches(random);
  plantGrove(scene, look, { trees, patches }, random, map.height);
  return trees;
}

function stoneSite(i: number, random: Random) {
  // Always draw both coordinates first to preserve the seeded layout.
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
  return { x, z, y: map.height(x, z), trailDistance: map.trail(x, z) };
}

type StoneSite = ReturnType<typeof stoneSite>;

function clearForStone({ x, z, y, trailDistance }: StoneSite) {
  if (
    y < -1.6 ||
    trailDistance < 0.9 ||
    (!map.walkable(x, z) && y > 0) ||
    map.sites.some((id) => map.dist(map.landmarks[id], { x, z }) < 2.7)
  )
    return false;
  if (Math.hypot(x - 1, z + 32) < 6 || (z < -18 && z > -31 && Math.abs(x) < 4)) return false;
  return true;
}

function stoneScale({ x, z, y }: StoneSite) {
  if (y > 9) return 3.7;
  if (y < 1) return 1.74;
  return z > 10 && z < 32 && Math.abs(x) < 7 ? 0.24 : 0.66;
}

type XYZ = [number, number, number];

function placeStones(scene: T.Scene, look: Look) {
  const random = map.seeded(141);
  const block = look.shape === 'block';
  const matrix = new T.Object3D();
  const islandAttempts = 810;
  const offshoreGroups = 25;
  const groupSize = 5;
  const capacity = 1000;
  const stones = new T.InstancedMesh(
    block ? new T.BoxGeometry(1.6, 1.6, 1.6) : new T.DodecahedronGeometry(1),
    lambert(look.rock),
    capacity,
  );
  let count = 0;
  function stone(position: XYZ, scale: XYZ, tone: T.Color) {
    matrix.position.set(...position);
    matrix.scale.set(...scale);
    matrix.rotation.set(0, block ? 0 : random() * tau, block ? 0 : random() * 0.46 - 0.23);
    matrix.updateMatrix();
    stones.setMatrixAt(count, matrix.matrix);
    stones.setColorAt(count++, tone);
  }
  for (let i = 0; i < islandAttempts; i++) {
    const site = stoneSite(i, random);
    if (!clearForStone(site)) continue;
    const { x, z, y, trailDistance } = site;
    const s = Math.min(trailDistance - 0.64, (0.13 + random() ** 2) * stoneScale(site));
    stone(
      [x, y - 0.08 * s, z],
      [s, s * (0.38 + random() * 0.94), s * 0.8],
      color('#ffffff').multiplyScalar(0.56 + 0.7 * random()),
    );
  }
  for (let i = 0; i < offshoreGroups; i++) {
    const a = random() * tau,
      d = 69 + random() * 41;
    for (let j = 0; j < groupSize; j++)
      stone(
        [Math.sin(a) * d + random() * 12, -2, Math.cos(a) * d + random() * 10],
        [6 + random() * 5, 4 + random() * 11, 9],
        color('#8fb6c3'),
      );
  }
  stones.count = count;
  stones.castShadow = stones.receiveShadow = true;
  scene.add(stones);
}

function summitFlag(scene: T.Scene) {
  const peak = map.landmarks.summit,
    y = map.height(peak.x, peak.z);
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
  placeStones(scene, look);
  const flag = summitFlag(scene);
  buildCave(scene, look.rock, map.height);
  const pass: map.Passable = (x, z) =>
    map.walkable(x, z) &&
    !trees.some(
      (tree) =>
        Math.abs(tree.x - x) < 0.7 &&
        map.dist(tree, { x, z }) < map.clamp(tree.size * 0.064, 0.42, 0.7),
    );
  return { pass, flag, trees };
}
