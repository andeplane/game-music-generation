import * as THREE from 'three';
import { Facets, joint, luminous, sides, palette } from './facets';

const { leather, seam, honey, brass, glint, ice, red } = palette;
const V = THREE.Vector3;
const pi = Math.PI;

const slatCount = 10;
const hingeOffset = 0.412;
const strapRadius = 0.43;
const strapHalfWidth = 0.064;
type Polar = [angle: number, radius: number];
type Panel = { x: number; width: number; radius: number; color: number };

// Build the slats, lining and straps around a common hinge axis.
function arc(x: number, [angle, radius]: Polar) {
  return new V(x, Math.sin(angle) * radius, hingeOffset + Math.cos(angle) * radius);
}

function addSlat(lid: Facets, i: number) {
  const a = (i * pi) / slatCount,
    b = ((i + 1) * pi) / slatCount;
  const panel = ({ x, width, radius, color }: Panel) => {
    const start: Polar = [a, radius];
    const end: Polar = [b, radius];
    lid.quad(color, arc(x, start), arc(x + width, start), arc(x + width, end), arc(x, end));
  };
  const body = { x: -0.622, width: 1.244 };
  panel({ ...body, radius: 0.409, color: i % 2 ? honey : 0x994529 });
  panel({ ...body, radius: 0.371, color: 0x572638 });
  for (const s of sides) {
    const end = s * 0.623;
    lid.triangle(leather, arc(end, [a, 0.411]), arc(end, [b, 0.411]), arc(end, [0, 0]));
    for (const x of [s * 0.368, s * 0.588]) {
      panel({
        x: x - strapHalfWidth,
        width: 2 * strapHalfWidth,
        radius: strapRadius,
        color: brass,
      });
      addStrap(lid, x, { a, b, rivet: i % 2 === 0 });
    }
  }
}

function addStrap(
  lid: Facets,
  x: number,
  { a, b, rivet }: { a: number; b: number; rivet: boolean },
) {
  for (const side of sides) {
    const edge = x + side * strapHalfWidth;
    lid.quad(
      honey,
      arc(edge, [a, 0.406]),
      arc(edge, [b, 0.406]),
      arc(edge, [b, strapRadius]),
      arc(edge, [a, strapRadius]),
    );
  }
  if (rivet) {
    const p = arc(x, [(a + b) * 0.5, 0.428]);
    lid.oval(glint, [p.x, p.y, p.z], [0.023, 0.023, 0.023]);
  }
}

function chestBase(root: THREE.Group) {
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
    base.rod(i % 3 ? brass : glint, [x, 0.529, z], [x, h, z], 0.088, 9);
  }
  base.oval(ice, [-0.157, 0.65, 0.102], [0.071, 0.138, 0.079], 0.32);
  base.oval(red, [0.261, 0.605, 0.102], [0.069, 0.097, 0.071], -0.55);
  base.build(root);
}

export function createChest() {
  const root = new THREE.Group();
  chestBase(root);
  const hinge = joint(root, 0, 0.548, -hingeOffset);
  const lid = new Facets();
  for (let i = 0; i < slatCount; i++) addSlat(lid, i);
  for (const s of sides)
    lid.box(brass, [0, 0, hingeOffset + s * 0.391], [1.326, 0.055, 0.081], 0.009);
  lid.box(leather, [0, -0.037, 0.844], [0.292, 0.282, 0.049], 0.015);
  lid.box(brass, [0, -0.037, 0.871], [0.23, 0.235, 0.048], 0.016);
  lid.rod(seam, [0, -0.033, 0.893], [0, -0.033, 0.917], [0.109, 0.098], 4);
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
