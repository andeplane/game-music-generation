import * as THREE from 'three';

const V = THREE.Vector3;
const C = THREE.Color;
type Point = THREE.Vector3;
type Tint = THREE.Color;

// Keep all the static geometry in three batches: sunlit stone, the interior,
// and soft, additive light around the crystals.
class Batch {
  private vertices: number[] = [];
  private colors: number[] = [];

  triangle(a: Point, b: Point, c: Point, ca: Tint, cb = ca, cc = ca) {
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }

  addTo(scene: THREE.Scene, material: THREE.Material, shadows = false) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (shadows) geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = shadows;
    scene.add(mesh);
  }
}

export function buildCave(
  scene: THREE.Scene,
  rockColor: string,
  height: (x: number, z: number) => number,
): void {
  const outside = new Batch(),
    inside = new Batch(),
    glow = new Batch();
  const rock = new C(rockColor),
    slate = new C('#192139');
  const cyan = new C('#4deeff'),
    violet = new C('#bc71ff');
  const ice = new C('#e6ffff'),
    black = new C(0);
  const tau = Math.PI * 2;
  let seed = 8723;
  function rand() {
    seed = Math.imul(seed, 1664525) + 1013904223;
    return (seed >>> 0) / 4294967296;
  }

  // Reserve the central strip for walking and looking up at the arch.
  const clusters: [number, number, number, Tint][] = [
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
    inside.triangle(a, b, c, shade(a, v), shade(b, v), shade(c, v));
  }
  function stone(a: Point, b: Point, c: Point) {
    outside.triangle(a, b, c, rock.clone().multiplyScalar(0.68 + rand() * 0.43));
  }
  function bridge(a: Point[], b: Point[], face: typeof stone) {
    for (let i = 1; i < a.length; i++) {
      face(a[i - 1], b[i - 1], a[i]);
      face(a[i], b[i - 1], b[i]);
    }
  }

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
  function ring(profile: number[][], z: number, exterior: boolean) {
    const points: Point[] = [];
    for (let j = 0; j < profile.length * 2 - 1; j++) {
      const index = profile.length - 1 - Math.abs(j - profile.length + 1);
      const [w, y] = profile[index];
      const x = 10 + (j < profile.length ? -w : w) + 0.18 * (rand() - 0.5);
      const base = exterior && index === 0 ? Math.min(2.2, height(x, z) - 0.8) : y;
      points.push(new V(x, base + 0.34 * (rand() - 0.5), z));
    }
    return points;
  }
  let arch = ring(inner, -2.1, false),
    ridge = ring(outer, -2.1, true);
  bridge(arch, ridge, stone);
  for (let i = 1; i <= 13; i++) {
    const shell = ring(outer, -2.1 - (13.3 * i) / 13, true);
    const path = ring(inner, -2.1 - (12 * i) / 13, false);
    bridge(ridge, shell, stone);
    bridge(arch, path, tunnel);
    ridge = shell;
    arch = path;
  }
  for (let i = 1; i < arch.length; i++) {
    tunnel(arch[i - 1], arch[i], new V(10, 5.52, -14.32));
    stone(ridge[i - 1], ridge[i], new V(10, 4, -15.4));
  }
  tunnel(arch[0], arch[arch.length - 1], new V(10, 5.52, -14.32));
  stone(ridge[0], ridge[ridge.length - 1], new V(10, 4, -15.4));

  // The flush floor eases from warm stone at the threshold into deep indigo.
  const floorRow = (z: number) =>
    Array.from({ length: 12 }, (_, i) => new V(6.2 + (i * 7.6) / 11, 4.026 + rand() * 0.009, z));
  let row = floorRow(-2.09);
  for (let i = 1; i <= 17; i++) {
    const next = floorRow(-2.09 - i * 0.735);
    bridge(row, next, tunnel);
    row = next;
  }

  const lump = new THREE.IcosahedronGeometry(1, 0);
  const points = lump.getAttribute('position');
  function boulder(x: number, y: number, z: number, w: number, h: number, d: number, interior = false) {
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
      if (interior) tunnel(a, b, c);
      else stone(a, b, c);
    }
  }

  for (const side of [-1, 1]) {
    boulder(10 + side * 4.88, 4.36, -2.09, 1.77, 2.88, 1.41);
    boulder(10 + side * 4.7, 6.67, -2.42, 1.51, 2.01, 1.23);
    boulder(10 + side * 4.48, 8.65, -2.48, 1.49, 1.87, 1.42);
    boulder(10 + side * 3.35, 10.09, -2.32, 1.36, 1.39, 1.25);
    boulder(10 + side * 1.69, 10.76, -2.57, 1.63, 1.24, 1.22);
    for (let i = 0; i < 20; i++) {
      const r = 0.11 + rand() * 0.38;
      boulder(
        10 + side * (3.32 + rand() * 0.12),
        4.05,
        -2.74 - rand() * 10.8,
        r,
        r * 1.13,
        r * 1.49,
        true,
      );
    }
    for (let i = 0; i < 12; i++) {
      const x = 10 + side * (4.25 + rand() * 2.1),
        z = -1.92 + rand() * 0.58;
      const r = 0.25 + rand() * 0.67;
      boulder(x, height(x, z) + 0.27 * r, z, r, r * (0.6 + rand()), r);
    }
  }
  boulder(10, 11.09, -2.3, 1.42, 1.55, 1.44);
  for (let i = 0; i < 30; i++) {
    const x = 10 + (rand() - 0.5) * 9.2,
      z = -4.44 - rand() * 8.49;
    const r = 1.22 + rand() * 1.07;
    boulder(x, 11.5 - 0.054 * (x - 10) ** 2, z, r, r * (0.66 + rand() * 0.36), r * 1.13);
  }
  lump.dispose();

  // Little curtains of ivy break up the outline of the entrance.
  const vine = new C('#346548'),
    fern = new C('#7d9e48');
  for (let i = 0; i < 24; i++) {
    const x = 10 + (i % 2 ? -1 : 1) * (2.91 + rand() * 2.14);
    const y = 10.61 - (Math.abs(x - 10) - 3) * 0.71;
    const drop = 4 + Math.floor(rand() * 8);
    let previous = new V(x, y, -1.71);
    for (let j = 1; j < drop; j++) {
      const p = new V(x + Math.sin(i + j * 0.61) * 0.105, y - j * 0.22, -1.09 + Math.sin(j) * 0.062);
      const tip = new V(p.x + (j % 2 ? -0.23 : 0.23), p.y - 0.143, p.z + 0.096);
      outside.triangle(previous, p, tip, vine, fern, vine);
      previous = p;
    }
  }

  function crystal(base: Point, axis: Point, radius: number, tint: Tint) {
    const tip = base.clone().add(axis);
    const band = base.clone().addScaledVector(axis, 0.77);
    const edge = (p: Point, a: number, r: number) =>
      new V(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
    const start = rand() * tau;
    for (let i = 0; i < 5; i++) {
      const a = start + (i * tau) / 5,
        b = start + ((i + 1) * tau) / 5;
      const low = tint.clone().multiplyScalar(0.045 + rand() * 0.09);
      const high = tint.clone().multiplyScalar(0.42 + rand() * 0.61);
      const peak = high.clone().lerp(ice, 0.27 + rand() * 0.42);
      const p = edge(base, a, radius * 0.69),
        q = edge(base, b, radius * 0.69);
      const l = edge(band, a, radius),
        r = edge(band, b, radius);
      inside.triangle(p, q, l, low, low, high);
      inside.triangle(l, q, r, high, low, high);
      inside.triangle(l, r, tip, peak, peak, ice);
    }
  }

  function halo(p: Point, radius: number, tint: Tint) {
    const rim = (a: number) => new V(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius * 1.23, p.z);
    for (let i = 0; i < 16; i++) {
      glow.triangle(p, rim((i * tau) / 16), rim(((i + 1) * tau) / 16), tint, black, black);
    }
  }

  for (const [x, z, h, tint] of clusters) {
    const inward = x < 10 ? 1 : -1;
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

  const light = new THREE.PointLight(0x71daff, 10, 7.7, 1.8);
  light.position.set(10.78, 6.91, -8.21);
  scene.add(light);
  const facets = { vertexColors: true, side: THREE.DoubleSide } as const;
  outside.addTo(scene, new THREE.MeshLambertMaterial(facets), true);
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
