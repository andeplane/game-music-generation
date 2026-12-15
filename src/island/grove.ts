import * as THREE from 'three';

export interface GrovePalette {
  leaves: string[];
  bark: string;
  grass: string;
  flowers: string[];
  shape: 'round' | 'pine' | 'block' | 'willow' | 'spires';
}

type Plant = { x: number; y: number; z: number; size: number };
type Point = THREE.Vector3;
type Tint = THREE.Color;
const tau = Math.PI * 2;

function offset(p: Point, dx: number, dy: number, dz: number) {
  return new THREE.Vector3(p.x + dx, p.y + dy, p.z + dz);
}

function radial(p: Point, angle: number, radius: number, height: number) {
  return offset(p, Math.cos(angle) * radius, height, Math.sin(angle) * radius);
}

// Flat normals for the facets and a gradual darkening toward the interior.
// Each spatial tile shares a single draw call for all its opaque surfaces.
class Surfaces {
  vertices: number[] = [];
  colors: number[] = [];

  face(a: Point, b: Point, c: Point, color: Tint, sa = 1, sb = sa, sc = sa) {
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const { r, g, b: blue } = color;
    this.colors.push(r * sa, g * sa, blue * sa, r * sb, g * sb, blue * sb, r * sc, g * sc, blue * sc);
  }

  join(bottom: Point[], top: Point[], color: Tint, low: number, high: number) {
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      this.face(bottom[i], top[i], top[j], color, low, high, high);
      this.face(bottom[i], top[j], bottom[j], color, low, high, low);
    }
  }

  // Used for both stems and branches. The cross-section follows the limb.
  limb(a: Point, b: Point, r0: number, r1: number, color: Tint, sides = 4) {
    const axis = b.clone().sub(a).normalize();
    const u = new THREE.Vector3(1, 0, 0);
    if (Math.abs(axis.x) > 0.9) u.set(0, 0, 1);
    const v = u.clone().cross(axis).normalize();
    u.crossVectors(axis, v);
    const bottom: Point[] = [],
      top: Point[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = (tau * i) / sides;
      const d = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
      bottom.push(a.clone().addScaledVector(d, r0));
      top.push(b.clone().addScaledVector(d, r1));
    }
    this.join(bottom, top, color, 0.57, 0.98);
  }

  box(center: Point, w: number, h: number, d: number, color: Tint) {
    const corners = (y: number) => [
      offset(center, w, y, -d),
      offset(center, w, y, d),
      offset(center, -w, y, d),
      offset(center, -w, y, -d),
    ];
    const base = corners(-h),
      crown = corners(h);
    this.join(base, crown, color, 0.54, 0.93);
    this.face(crown[0], crown[2], crown[1], color, 1.13);
    this.face(crown[0], crown[3], crown[2], color, 1.13);
    this.face(base[0], base[1], base[2], color, 0.48);
    this.face(base[0], base[2], base[3], color, 0.48);
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

export function plantGrove(
  scene: THREE.Scene,
  palette: GrovePalette,
  trees: Plant[],
  patches: Plant[],
  random: () => number,
  heightAt?: (x: number, z: number) => number,
): void {
  const leaves = palette.leaves.map((c) => new THREE.Color(c));
  const flowers = palette.flowers.map((c) => new THREE.Color(c));
  const bark = new THREE.Color(palette.bark);
  const grass = new THREE.Color(palette.grass);
  const pollen = new THREE.Color('#ffe695');
  const cream = new THREE.Color('#f8deaa');
  const shape = palette.shape;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const shade = new THREE.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const tiles = new Map<string, { p: Plant; tree: boolean; seed: number }[]>();
  function queue(p: Plant, tree: boolean) {
    const id = Math.floor(p.x / 32) + ',' + Math.floor(p.z / 32);
    const tile = tiles.get(id) ?? [];
    // One seed per plant. Changing the grove style cannot move the next prop.
    tile.push({ p, tree, seed: Math.floor(random() * 4294967296) ^ 0x69e4211d });
    tiles.set(id, tile);
  }
  for (const t of trees) queue(t, true);
  for (const p of patches) queue(p, false);

  let state = 0;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const pick = (pool: Tint[]) => pool[Math.floor(rand() * pool.length)] ?? grass;

  for (const [id, tile] of tiles) {
    const s = new Surfaces();
    const shadowVertices: number[] = [],
      shadowColors: number[] = [];
    function shadow(p: Point, radius: number, opacity: number) {
      const ring: Point[] = [];
      const count = 9;
      for (let i = 0; i < count; i++) {
        const edge = radial(p, (tau * i) / count, radius, 0);
        edge.y = (heightAt?.(edge.x, edge.z) ?? p.y) + 0.016;
        ring.push(edge);
      }
      for (let i = 0; i < count; i++) {
        const a = ring[i],
          b = ring[(i + 1) % count];
        shadowVertices.push(p.x, p.y + 0.024, p.z, b.x, b.y, b.z, a.x, a.y, a.z);
        shadowColors.push(0.012, 0.018, 0.026, opacity, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    }

    // Loft three irregular rings into a rounded, weeping or spear-like crown.
    function tuft(p: Point, radius: number, h: number, color: Tint, n = 6) {
      const angle = tau * rand();
      const spire = shape === 'spires';
      const lower: Point[] = [],
        middle: Point[] = [],
        upper: Point[] = [];
      for (let i = 0; i < n; i++) {
        const a = angle + (tau * i) / n,
          r = radius * between(0.86, 1.12);
        lower.push(radial(p, a, r * 0.68, h * between(-0.81, -0.56)));
        middle.push(radial(p, a + 0.24, r, h * between(-0.32, -0.06)));
        upper.push(radial(p, a + 0.53, r * (spire ? 0.42 : 0.73), h * between(0.27, 0.63)));
      }
      s.join(lower, middle, color, 0.41, 0.78);
      s.join(middle, upper, color, 0.78, 1.05);
      const peak = radial(p, angle, radius * (spire ? 0.48 : 0.18), h);
      const base = offset(p, 0, -h, 0);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        s.face(upper[i], peak, upper[j], color, 1.05, spire ? 1.55 : 1.22, 1.05);
        s.face(lower[i], lower[j], base, color, 0.42, 0.42, 0.25);
      }
    }

    function pineTier(p: Point, radius: number, h: number, color: Tint, angle: number) {
      const edge: Point[] = [],
        waist: Point[] = [];
      const peak = radial(p, angle, 0.13 * radius, h);
      const base = offset(p, 0, -0.035 * h, 0);
      for (let i = 0; i < 12; i++) {
        const a = angle + (tau * i) / 12;
        const r = radius * (i % 2 ? between(0.69, 0.83) : between(0.93, 1.14));
        edge.push(radial(p, a, r, (i % 2 ? 0.055 : -0.12) * h));
        waist.push(radial(p, a + 0.12, r * 0.51, between(0.32, 0.47) * h));
      }
      s.join(edge, waist, color, 0.87, 0.74);
      for (let i = 0; i < edge.length; i++) {
        const j = (i + 1) % edge.length;
        s.face(waist[i], peak, waist[j], color, 0.74, 1.18, 0.74);
        s.face(edge[i], edge[j], base, color, 0.45, 0.45, 0.21);
      }
    }
    function willowSpray(p: Point, a: number, size: number, color: Tint) {
      const end = radial(p, a, size * 0.033, -size * between(0.12, 0.29));
      const mid = radial(p, a, size * 0.046, -size * 0.092);
      const w = size * between(0.011, 0.026);
      const l = radial(p, a - Math.PI / 2, w, 0);
      const r = radial(p, a + Math.PI / 2, w, 0);
      const ml = radial(mid, a - Math.PI / 2, w * 0.73, 0);
      const mr = radial(mid, a + Math.PI / 2, w * 0.73, 0);
      s.face(l, r, ml, color, 0.65, 0.72, 0.79);
      s.face(r, mr, ml, color, 0.72, 0.86, 0.79);
      s.face(ml, mr, end, color, 0.79, 0.86, 1.35);
    }

    function voxelTree(p: Point, h: number) {
      const wood = bark.clone().multiplyScalar(between(0.72, 1.05));
      const x = rand() < 0.5 ? 1 : -1;
      const z = rand() < 0.5 ? 1 : -1;
      const block = (
        u: number,
        v: number,
        w: number,
        width: number,
        height: number,
        depth: number,
        tint: Tint,
      ) => s.box(offset(p, x * u * h, v * h, z * w * h), width * h, height * h, depth * h, tint);
      block(0, 0.13, 0, 0.053, 0.23, 0.053, wood);
      block(0, 0.48, 0, 0.04, 0.21, 0.04, wood);
      block(0.055, 0.43, 0, 0.16, 0.025, 0.029, wood);
      block(0.12, 0.52, 0, 0.033, 0.08, 0.033, wood);
      block(-0.027, 0.48, -0.07, 0.026, 0.034, 0.088, wood);
      block(-0.027, 0.54, -0.12, 0.028, 0.077, 0.031, wood);
      block(-0.015, 0.01, 0, 0.083, 0.051, 0.071, wood);
      const leaf = () => pick(leaves).clone().multiplyScalar(between(0.84, 1.12));
      block(0.012, 0.622, 0, 0.196, 0.114, 0.163, leaf());
      block(0.018, 0.768, -0.03, 0.166, 0.096, 0.152, leaf());
      block(-0.03, 0.91, -0.06, 0.113, 0.09, 0.107, leaf());
      block(0.174, 0.625, 0.004, 0.098, 0.125, 0.115, leaf());
      block(-0.136, 0.616, -0.103, 0.086, 0.099, 0.117, leaf());
      block(0.069, 0.727, 0.13, 0.096, 0.086, 0.096, leaf());
      for (let i = 0; i < 5; i++) {
        const a = (i * tau) / 5 + rand() * 0.5;
        block(
          0.198 * Math.cos(a),
          between(0.5, 0.73),
          0.156 * Math.sin(a),
          0.049,
          between(0.044, 0.09),
          0.049,
          leaf(),
        );
      }
    }

    function tree(p: Point, h: number) {
      shadow(p, h * 0.145, 0.43);
      shadow(p, h * 0.32, 0.15);
      if (shape === 'block') {
        voxelTree(p, h);
        return;
      }
      const a = rand() * tau;
      const wood = bark.clone().multiplyScalar(between(0.76, 1.12));
      const leaf = pick(leaves);
      const lean = (shape === 'willow' ? 0.084 : 0.045) * h;
      const heel = offset(p, 0, -0.108 * h, 0);
      const elbow = radial(p, a, lean, 0.305 * h);
      const head = radial(elbow, a + 2.15, lean * 0.77, 0.685 * h);
      s.limb(heel, elbow, 0.064 * h, 0.035 * h, wood, 6);
      const stem = elbow.clone().lerp(head, 0.72);
      s.limb(radial(elbow, a, -lean * 0.05, -0.025 * h), stem, 0.038 * h, 0.012 * h, wood, 6);
      for (let i = 0; i < 3; i++) {
        const toe = radial(p, a + (i * tau) / 3, between(0.087, 0.134) * h, -0.022 * h);
        const knee = radial(p, a, lean * 0.53, 0.125 * h);
        s.limb(knee, toe, h * 0.032, h * 0.009, wood);
      }
      if (shape === 'pine') {
        const width = between(0.175, 0.265);
        for (let i = 0; i < 4; i++) {
          const center = elbow.clone().lerp(head, 0.01 + i * 0.213);
          const color = leaf
            .clone()
            .lerp(pick(leaves), 0.45)
            .multiplyScalar(0.72 + 0.16 * i);
          pineTier(center, h * width * (1 - 0.16 * i), h * (0.33 - i * 0.029), color, a + i * 0.74);
        }
        return;
      }
      const spire = shape === 'spires';
      const willow = shape === 'willow';
      const width = between(0.88, 1.12);
      const crown = offset(head, 0, h * (spire ? -0.285 : -0.164), 0);
      tuft(crown, h * width * (spire ? 0.105 : 0.166), h * (spire ? 0.295 : 0.176), leaf, 7);
      for (let i = 0; i < 4; i++) {
        const theta = a + i * 2.4;
        const rise = (spire ? 0.52 : 0.565) + 0.065 * i + between(-0.023, 0.023);
        const lobe = radial(elbow, theta, between(0.104, 0.163) * width * h, (rise - 0.305) * h);
        const bough = elbow.clone().lerp(head, 0.02 + i * 0.092);
        s.limb(bough, lobe, h * 0.026, h * 0.011, wood);
        const tint = leaf
          .clone()
          .lerp(pick(leaves), 0.65)
          .multiplyScalar(0.81 + i * 0.064);
        const r = h * between(0.106, 0.153) * width;
        tuft(lobe, r * (spire ? 0.57 : 1), h * (spire ? 0.22 : 0.139), tint);
        if (willow) {
          for (let k = -2; k <= 2; k++) {
            const turn = theta + k * 0.45;
            willowSpray(radial(lobe, turn, r * 0.74, -0.016 * h), turn, h, tint);
          }
        } else if (i % 2 === 0) {
          const small = radial(lobe, theta - 0.55, r * 0.75, -0.026 * h);
          tuft(small, r * (spire ? 0.34 : 0.61), h * (spire ? 0.128 : 0.087), pick(leaves), 5);
        }
      }
    }

    function cap(p: Point, r: number, h: number, tint: Tint) {
      const base = offset(p, 0, -0.02, 0);
      const top = radial(p, rand() * tau, 0.18 * r, h);
      s.limb(base, top, r * 0.27, r * 0.18, cream, 3);
      const rim: Point[] = [];
      const bud = offset(top, 0, r * 0.62, 0);
      for (let i = 0; i < 6; i++) rim.push(radial(top, (tau * i) / 6, r, 0));
      for (let i = 0; i < 6; i++) {
        s.face(rim[i], bud, rim[(i + 1) % 6], tint, 0.76, 1.22, 0.76);
        s.face(rim[i], rim[(i + 1) % 6], top, cream, 0.68);
      }
    }

    function patch(p: Point, v: number) {
      const kind = rand();
      const a = rand() * tau;
      const base = offset(p, 0, -0.048 * v, 0);
      const tint = grass
        .clone()
        .lerp(pick(leaves), rand() * 0.32)
        .multiplyScalar(between(0.72, 1.28));
      if (kind < 0.038) {
        shadow(p, 0.21 * v, 0.29);
        const hat = pick(flowers);
        cap(p, 0.124 * v, 0.184 * v, hat);
        cap(radial(p, a, 0.16 * v, 0), 0.075 * v, 0.126 * v, hat);
        return;
      }
      if (kind < 0.14) {
        // Small flowering stems with a colored petal fan and golden center.
        const color = pick(flowers);
        const bud = radial(p, a, 0.067 * v, between(0.25, 0.47) * v);
        s.limb(base, bud, 0.017 * v, 0.01 * v, tint, 3);
        if (shape === 'block') {
          s.box(bud, v * 0.073, v * 0.053, v * 0.073, color);
          return;
        }
        const core = offset(bud, 0, 0.043 * v, 0);
        for (let i = 0; i < 5; i++) {
          const phi = a + (i * tau) / 5;
          const l = radial(bud, phi - 0.56, v * 0.042, 0.025 * v);
          const r = radial(bud, phi + 0.56, v * 0.042, 0.025 * v);
          const tip = radial(bud, phi, v * 0.108, (0.052 + 0.03 * Math.sin(phi)) * v);
          s.face(l, tip, r, color, 1.14);
          s.face(l, core, r, pollen);
        }
        return;
      }
      const fern = kind < 0.29;
      const count = fern ? 7 : 5;
      if (fern) shadow(p, 0.35 * v, 0.21);
      for (let i = 0; i < count; i++) {
        const phi = a + (i * tau) / count;
        const length = between(0.74, 1.26) * v;
        const r = fern ? 0.37 : between(0.09, 0.275);
        const h = fern ? 0.32 : between(0.16, 0.39);
        const foot = radial(base, phi, 0.047 * v, 0);
        const mid = radial(p, phi, r * length * 0.52, h * length * (fern ? 0.96 : 0.45));
        const tip = radial(p, phi, r * length, h * length * (fern ? 0.69 : 1));
        const w = length * (fern ? 0.066 : 0.034);
        const l = radial(mid, phi - Math.PI / 2, w, 0);
        const b = radial(mid, phi + Math.PI / 2, w, 0);
        s.face(foot, l, b, tint, 0.37, 0.92, 0.94);
        s.face(l, tip, b, tint, 0.92, 1.38, 0.94);
      }
    }

    for (const item of tile) {
      state = item.seed;
      const { x, y, z, size } = item.p;
      const position = new THREE.Vector3(x, y, z);
      if (item.tree) tree(position, size);
      else patch(position, size);
    }
    const mesh = new THREE.Mesh(s.build(), material);
    mesh.name = 'Grove ' + id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (shadowVertices.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(shadowVertices, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(shadowColors, 4));
      const contact = new THREE.Mesh(geo, shade);
      contact.name = 'Ground shade ' + id;
      scene.add(contact);
    }
  }
}
