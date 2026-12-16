import * as THREE from 'three';
import { seeded, type TerrainField } from './map';

const V = THREE.Vector3;
const C = THREE.Color;
type Point = THREE.Vector3;
type Tint = THREE.Color;

// Keep all the static geometry in three batches: sunlit stone, the interior,
// and soft, additive light around the crystals.
class Batch {
  private vertices: number[] = [];
  private colors: number[] = [];

  triangle(a: Point, b: Point, c: Point, tint: Tint | [Tint, Tint, Tint]) {
    const [ca, cb, cc] = Array.isArray(tint) ? tint : [tint, tint, tint];
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }

  addTo(scene: THREE.Scene, material: THREE.Material, { shadows = false } = {}) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (shadows) geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = shadows;
    scene.add(mesh);
  }
}

type XYZ = [number, number, number];
type Face = (a: Point, b: Point, c: Point) => void;
type Rand = () => number;
type Shell = { stone: Face; tunnel: Face; height: TerrainField; rand: Rand };
type Cluster = [number, number, number, Tint];
const tau = Math.PI * 2;
const centerX = 10;
const entranceZ = -2.1;
const segments = 13;

function bridge(a: Point[], b: Point[], face: Face) {
  for (let i = 1; i < a.length; i++) {
    face(a[i - 1], b[i - 1], a[i]);
    face(a[i], b[i - 1], b[i]);
  }
}

function passage({ stone, tunnel, height, rand }: Shell) {
  // Matched half-rings connect the inside to the outside without cracks.
  const inner = [
    [3.57, 3.56],
    [3.61, 4.89],
    [3.55, 6.27],
    [3.46, 7.57],
    [3.04, 8.86],
    [2.12, 9.48],
    [1.16, 9.87],
    [0, 9.95],
  ];
  const outer = [
    [6.54, 0],
    [6.49, 5.84],
    [6.37, 7.63],
    [6.02, 9.18],
    [5.19, 10.27],
    [3.66, 11.06],
    [1.97, 11.39],
    [0, 11.72],
  ];
  function ring(profile: number[][], z: number, side: 'inner' | 'outer') {
    const points: Point[] = [];
    for (let j = 0; j < profile.length * 2 - 1; j++) {
      const index = profile.length - 1 - Math.abs(j - profile.length + 1);
      const [w, y] = profile[index];
      const x = centerX + (j < profile.length ? -w : w) + 0.18 * (rand() - 0.5);
      const base = side === 'outer' && index === 0 ? Math.min(2.2, height(x, z) - 0.8) : y;
      points.push(new V(x, base + 0.34 * (rand() - 0.5), z));
    }
    return points;
  }
  let arch = ring(inner, entranceZ, 'inner'),
    ridge = ring(outer, entranceZ, 'outer');
  bridge(arch, ridge, stone);
  for (let i = 1; i <= segments; i++) {
    const shell = ring(outer, entranceZ - (13.3 * i) / segments, 'outer');
    const path = ring(inner, entranceZ - (12 * i) / segments, 'inner');
    bridge(ridge, shell, stone);
    bridge(arch, path, tunnel);
    ridge = shell;
    arch = path;
  }
  for (let i = 1; i < arch.length; i++) {
    tunnel(arch[i - 1], arch[i], new V(centerX, 5.52, -14.32));
    stone(ridge[i - 1], ridge[i], new V(centerX, 4, -15.4));
  }
  tunnel(arch[0], arch[arch.length - 1], new V(centerX, 5.52, -14.32));
  stone(ridge[0], ridge[ridge.length - 1], new V(centerX, 4, -15.4));

  // The flush floor eases from warm stone at the threshold into deep indigo.
  const floorRow = (z: number) =>
    Array.from({ length: 12 }, (_, i) => new V(6.2 + (i * 7.6) / 11, 4.026 + rand() * 0.009, z));
  let row = floorRow(-2.09);
  for (let i = 1; i <= 17; i++) {
    const next = floorRow(-2.09 - i * 0.735);
    bridge(row, next, tunnel);
    row = next;
  }
}

function rockfall({ stone, tunnel, height, rand }: Shell) {
  const lump = new THREE.IcosahedronGeometry(1, 0);
  const points = lump.getAttribute('position');
  function boulder([x, y, z]: XYZ, [w, h, d]: XYZ, face: Face = stone) {
    const angle = rand() * tau;
    const vertex = (i: number) => {
      const p = new V().fromBufferAttribute(points, i);
      const dx = p.x * Math.cos(angle) + p.z * Math.sin(angle);
      const dz = p.z * Math.cos(angle) - p.x * Math.sin(angle);
      return new V(x + dx * w, y + (p.y + 0.09 * dx) * h, z + dz * d);
    };
    for (let i = 0; i < points.count; i += 3) {
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(i + 2);
      face(a, b, c);
    }
  }

  function entranceSide(side: number) {
    boulder([centerX + side * 4.88, 4.36, -2.09], [1.77, 2.88, 1.41]);
    boulder([centerX + side * 4.7, 6.67, -2.42], [1.51, 2.01, 1.23]);
    boulder([centerX + side * 4.48, 8.65, -2.48], [1.49, 1.87, 1.42]);
    boulder([centerX + side * 3.35, 10.09, -2.32], [1.36, 1.39, 1.25]);
    boulder([centerX + side * 1.69, 10.76, -2.57], [1.63, 1.24, 1.22]);
    for (let i = 0; i < 20; i++) {
      const r = 0.11 + rand() * 0.38;
      boulder(
        [centerX + side * (3.32 + rand() * 0.12), 4.05, -2.74 - rand() * 10.8],
        [r, r * 1.13, r * 1.49],
        tunnel,
      );
    }
    for (let i = 0; i < 12; i++) {
      const x = centerX + side * (4.25 + rand() * 2.1),
        z = -1.92 + rand() * 0.58;
      const r = 0.25 + rand() * 0.67;
      boulder([x, height(x, z) + 0.27 * r, z], [r, r * (0.6 + rand()), r]);
    }
  }
  for (const side of [-1, 1]) entranceSide(side);
  boulder([centerX, 11.09, -2.3], [1.42, 1.55, 1.44]);
  for (let i = 0; i < 30; i++) {
    const x = centerX + (rand() - 0.5) * 9.2,
      z = -4.44 - rand() * 8.49;
    const r = 1.22 + rand() * 1.07;
    boulder([x, 11.5 - 0.054 * (x - centerX) ** 2, z], [r, r * (0.66 + rand() * 0.36), r * 1.13]);
  }
  lump.dispose();
}

function ivy(outside: Batch, rand: Rand) {
  // Little curtains of ivy break up the outline of the entrance.
  const vine = new C('#346548'),
    fern = new C('#7d9e48');
  for (let i = 0; i < 24; i++) {
    const x = centerX + (i % 2 ? -1 : 1) * (2.91 + rand() * 2.14);
    const y = 10.61 - (Math.abs(x - centerX) - 3) * 0.71;
    const drop = 4 + Math.floor(rand() * 8);
    let previous = new V(x, y, -1.71);
    for (let j = 1; j < drop; j++) {
      const p = new V(
        x + Math.sin(i + j * 0.61) * 0.105,
        y - j * 0.22,
        -1.09 + Math.sin(j) * 0.062,
      );
      const tip = new V(p.x + (j % 2 ? -0.23 : 0.23), p.y - 0.143, p.z + 0.096);
      outside.triangle(previous, p, tip, [vine, fern, vine]);
      previous = p;
    }
  }
}

function crystals(inside: Batch, glow: Batch, clusters: Cluster[], rand: Rand) {
  const ice = new C('#e6ffff'),
    black = new C(0);
  function crystal(base: Point, axis: Point, radius: number, tint: Tint) {
    const tip = base.clone().add(axis);
    const band = base.clone().addScaledVector(axis, 0.77);
    const baseRadius = radius * 0.69;
    const edge = (p: Point, angle: number, r = radius) =>
      new V(p.x + Math.cos(angle) * r, p.y, p.z + Math.sin(angle) * r);
    const start = rand() * tau;
    for (let i = 0; i < 5; i++) {
      const a = start + (i * tau) / 5,
        b = start + ((i + 1) * tau) / 5;
      const low = tint.clone().multiplyScalar(0.045 + rand() * 0.09);
      const high = tint.clone().multiplyScalar(0.42 + rand() * 0.61);
      const peak = high.clone().lerp(ice, 0.27 + rand() * 0.42);
      const p = edge(base, a, baseRadius),
        q = edge(base, b, baseRadius);
      const l = edge(band, a),
        r = edge(band, b);
      inside.triangle(p, q, l, [low, low, high]);
      inside.triangle(l, q, r, [high, low, high]);
      inside.triangle(l, r, tip, [peak, peak, ice]);
    }
  }

  function halo(p: Point, radius: number, tint: Tint) {
    const rim = (a: number) =>
      new V(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius * 1.23, p.z);
    for (let i = 0; i < 16; i++) {
      glow.triangle(p, rim((i * tau) / 16), rim(((i + 1) * tau) / 16), [tint, black, black]);
    }
  }

  for (const cluster of clusters) growCluster(cluster, crystal, halo, rand);
}

type Crystal = (base: Point, axis: Point, radius: number, tint: Tint) => void;
type Halo = (p: Point, radius: number, tint: Tint) => void;

function growCluster([x, z, h, tint]: Cluster, crystal: Crystal, halo: Halo, rand: Rand) {
  const inward = x < centerX ? 1 : -1;
  crystal(new V(x, 3.93, z), new V(0.19 * inward, h, 0.08), 0.15 + h * 0.065, tint);
  for (let j = 0; j < 6; j++) {
    const a = (tau * j) / 6;
    const p = new V(x + Math.cos(a) * 0.195, 3.91, z + Math.sin(a) * 0.27);
    const axis = new V(0.113 * Math.cos(a), h * (0.35 + rand() * 0.39), 0.336 * Math.sin(a));
    crystal(p, axis, 0.096 + h * 0.031, tint);
  }
  const core = new V(x + 0.19 * inward, 4 + h * 0.61, z + 0.335);
  halo(core, h * 0.74, tint.clone().multiplyScalar(0.171));
  halo(core, h * 0.37, tint.clone().multiplyScalar(0.164));
  for (let j = 0; j < 12; j++) {
    const p = new V(x + rand() * 1.17 * inward, 4.27 + rand() * (h + 0.61), z + rand() * 0.84);
    halo(p, 0.032 + rand() * 0.052, tint);
  }
}

export function buildCave(scene: THREE.Scene, rockColor: string, height: TerrainField): void {
  const outside = new Batch(),
    inside = new Batch(),
    glow = new Batch();
  const rock = new C(rockColor),
    slate = new C('#192139');
  const cyan = new C('#4deeff'),
    violet = new C('#bc71ff');
  const rand = seeded(8723);

  // Reserve the central strip for walking and looking up at the arch.
  const clusters: Cluster[] = [
    [6.64, -2.32, 1.86, cyan],
    [13.33, -2.55, 1.22, violet],
    [6.64, -5.15, 0.79, violet],
    [13.36, -6.6, 2.22, cyan],
    [6.61, -8.65, 2.47, violet],
    [13.38, -10.73, 1.3, violet],
    [6.67, -11.7, 1.15, cyan],
    [8.24, -13.72, 2.64, cyan],
    [11.76, -13.6, 1.93, violet],
  ];
  // Bake spill into the stone so that the cave stays dark under any sky.
  function shade(p: Point, value: number) {
    const daylight = THREE.MathUtils.smoothstep(p.z, -6.5, -1.94);
    const color = slate.clone().lerp(rock, 0.51 * daylight);
    for (const [x, z, h, tint] of clusters) {
      const d2 = (x - p.x) ** 2 + (z - p.z) ** 2 + (4 + h * 0.54 - p.y) ** 2;
      color.add(tint.clone().multiplyScalar((0.52 * h) / (1 + d2 * 1.8) ** 1.64));
    }
    return color.multiplyScalar(value);
  }

  function tunnel(a: Point, b: Point, c: Point) {
    const v = 0.69 + rand() * 0.39;
    inside.triangle(a, b, c, [shade(a, v), shade(b, v), shade(c, v)]);
  }
  function stone(a: Point, b: Point, c: Point) {
    outside.triangle(a, b, c, rock.clone().multiplyScalar(0.68 + rand() * 0.43));
  }

  const shell = { stone, tunnel, height, rand };
  passage(shell);
  rockfall(shell);
  ivy(outside, rand);
  crystals(inside, glow, clusters, rand);

  const light = new THREE.PointLight(0x71daff, 10, 7.7, 1.8);
  light.position.set(10.78, 6.91, -8.21);
  scene.add(light);
  const facets = { vertexColors: true, side: THREE.DoubleSide } as const;
  outside.addTo(scene, new THREE.MeshLambertMaterial(facets), { shadows: true });
  inside.addTo(scene, new THREE.MeshBasicMaterial(facets));
  glow.addTo(
    scene,
    new THREE.MeshBasicMaterial({
      ...facets,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}
