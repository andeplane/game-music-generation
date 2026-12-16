import * as THREE from 'three';

// Geometry is batched by moving joint. The faces stay flat while each facet
// picks up the same light as the surrounding island.
type Point = [number, number, number];
type Ring = [height: number, radiusX: number, radiusZ: number, x?: number, z?: number];
const V = THREE.Vector3;
const pi = Math.PI;
const tau = pi * 2;
export const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
export const luminous = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const sphere = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');

export function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

export class Facets {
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

  rod(color: number, start: Point, end: Point, radii: number | [number, number], sides = 7) {
    const [a, b] = typeof radii === 'number' ? [radii, radii] : radii;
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
export const sides = [-1, 1];
export const palette = { leather, seam, honey, brass, glint, ice, blue, dark, skin, red, wine };
