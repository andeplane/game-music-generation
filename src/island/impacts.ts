import * as T from 'three';

const tau = 2 * Math.PI;
const white = new T.Color('#fffef3');
const lemon = new T.Color('#fff296');
const gold = new T.Color('#ffc02c');
const amber = new T.Color('#f07813');
const greens = [
  [new T.Color('#d3f46b'), new T.Color('#63ad40'), new T.Color('#2c703c')],
  [new T.Color('#a9e885'), new T.Color('#3caa68'), new T.Color('#24624a')],
  [lemon, gold, amber],
];
const saturate = (v: number) => Math.max(0, Math.min(1, v));

export function createImpacts() {
  const root = new T.Group();
  root.name = 'Leaf bursts';
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  material.forceSinglePass = true;
  const eye = new T.Vector3();
  const view = new T.Quaternion();
  const toEye = new T.Vector3();

  // One draw per active hit. The ring, flares, sparks and leaves use at most
  // 492 vertices together, all written into the same reusable buffers.
  function makeHit(index: number) {
    const geo = new T.BufferGeometry();
    const points = new T.BufferAttribute(new Float32Array(512 * 3), 3).setUsage(T.DynamicDrawUsage);
    const colors = new T.BufferAttribute(new Float32Array(512 * 4), 4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', points);
    geo.setAttribute('color', colors);
    const mesh = new T.Mesh(geo, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    root.add(mesh);

    const gravity = new T.Vector3();
    let age = 0,
      first = true,
      defeated = false,
      mirror = 1,
      count = 0;
    const phase = index * 2.39996;

    function vertex(x: number, y: number, z: number, color: T.Color, opacity: number) {
      points.setXYZ(count, x, y, z);
      colors.setXYZW(count++, color.r, color.g, color.b, opacity);
    }

    // Sparks are weighted toward the tip. Flash rays widen near the center.
    function streak(
      a: number,
      start: number,
      end: number,
      width: number,
      z: number,
      head: T.Color,
      tail: T.Color,
      alpha: number,
      widest = 0.63,
    ) {
      const x = Math.cos(a),
        y = Math.sin(a);
      const mid = start + (end - start) * widest;
      for (const side of [-width, width]) {
        vertex(x * start, y * start, z, tail, alpha * 0.65);
        vertex(x * mid - y * side, y * mid + x * side, z, head, alpha);
        vertex(x * end, y * end, z, head, alpha);
      }
    }

    function ring(t: number) {
      if (t >= 1) return;
      const r = 0.074 + 0.29 * (1 - (1 - t) ** 3);
      const opacity = 0.92 * (1 - t * t);
      function edge(i: number, outer: boolean) {
        const a = (i * tau) / 32;
        const d = outer ? r : r - (0.016 + 0.007 * Math.sin(a * 3)) * (1 - t);
        vertex(
          d * Math.cos(a),
          0.91 * d * Math.sin(a),
          -0.045 + d * Math.sin(a) * 0.22,
          outer ? lemon : gold,
          outer ? opacity : opacity * 0.46,
        );
      }
      for (let i = 0; i < 32; i++) {
        edge(i, false);
        edge(i, true);
        edge(i + 1, false);
        edge(i + 1, false);
        edge(i, true);
        edge(i + 1, true);
      }
    }

    function flash(t: number) {
      if (t >= 1) return;
      const strength = 1 - t * t;
      const reach = (0.77 + 0.29 * Math.sin(t * Math.PI)) * (1 - 0.34 * t);
      for (let i = 0; i < 8; i++) {
        const angle = 0.68 + (i * tau) / 8 + Math.sin(i * 3.64 + phase) * 0.09;
        const length = (i % 4 === 0 ? 0.364 : i % 2 ? 0.141 : 0.232) * reach;
        streak(angle, 0, length, 0.031 * strength, 0, gold, amber, strength, 0.18);
        streak(angle, -0.018, length * 0.86, 0.019 * strength, 0.004, white, white, strength, 0.2);
      }
    }

    function sparks(t: number) {
      const n = defeated ? 14 : 9;
      for (let i = 0; i < n; i++) {
        const progress = t / (0.345 + Math.sin(i * 17 + phase) * 0.088);
        if (progress >= 1) continue;
        const a = (i * tau) / n + phase + 0.21 * Math.sin(i * 7.2);
        const r = 0.115 + (0.41 + 0.106 * Math.sin(i * 5)) * (1 - (1 - progress) ** 2);
        const z = 0.029 + progress * 0.11 * Math.cos(i * 4);
        const k = 1 - progress;
        streak(a, r - 0.161 * k, r, 0.015 * k, z, i % 3 ? lemon : white, amber, k);
        if (i % 4 === 0) streak(a, r - 0.063 * k, r, 0.008 * k, z, white, gold, k);
      }
    }

    // Folded leaves spin around their midribs while drifting under world gravity.
    function leaves(t: number) {
      for (let i = 0; i < (defeated ? 8 : 3); i++) {
        const a = i * 2.4 + phase;
        const life = 0.58 + Math.sin(a * 5) * 0.11;
        if (t >= life) continue;
        const radius = 0.066 + (0.48 + 0.14 * Math.sin(a * 7)) * (1 - Math.exp(-5 * t));
        const x = radius * Math.cos(a) + gravity.x * t * t;
        const y = radius * Math.sin(a) + gravity.y * t * t + t * 1.17;
        const z = t * 0.37 * Math.sin(a * 3) + gravity.z * t * t;
        const turn = a + t * (i % 2 ? 8 : -10);
        const roll = a * 4 + t * 14;
        const size = (0.083 + 0.018 * Math.cos(a)) * saturate(14 * t) * saturate((life - t) * 7);
        const dx = size * Math.cos(turn),
          dy = size * Math.sin(turn);
        const [light, mid, dark] = greens[i % greens.length];
        for (const side of [-0.5, 0.5]) {
          const edge = side > 0 ? light : dark;
          const ex = x - dy * side * Math.cos(roll);
          const ey = y + dx * side * Math.cos(roll);
          const ez = z + size * side * Math.sin(roll);
          for (const tip of [-0.8, 1]) {
            vertex(x + dx * tip, y + dy * tip, z, tip > 0 ? light : dark, 1);
            vertex(ex, ey, ez, edge, 1);
            vertex(x, y, z + size * 0.19, mid, 1);
          }
        }
      }
    }

    function launch(position: T.Vector3, lethal: boolean, reverse: boolean) {
      defeated = lethal;
      mirror = reverse ? -1 : 1;
      age = 0;
      first = true;
      mesh.position.copy(position);
      mesh.visible = true;
      geo.setDrawRange(0, 0);
    }

    function step(dt: number) {
      if (!mesh.visible) return;
      if (first) {
        // Orient once at contact. Panning away never drags the burst with the view.
        toEye.subVectors(eye, mesh.position);
        const distance = toEye.length();
        const scale = (defeated ? 1.39 : 1) * T.MathUtils.clamp(0.77 + 0.085 * distance, 0.82, 1.38);
        mesh.position.addScaledVector(toEye.normalize(), Math.min(0.31, distance * 0.18));
        mesh.quaternion.copy(view);
        mesh.scale.set(mirror * scale, scale, scale);
        gravity.set(0, -4.15, 0).applyQuaternion(view.clone().invert());
        gravity.x *= mirror;
        first = false;
      } else {
        age += dt;
      }
      const t = age / (defeated ? 1.14 : 0.89);
      if (t >= 0.7) {
        mesh.visible = false;
        return;
      }
      count = 0;
      ring(t / 0.265);
      leaves(t);
      sparks(t);
      flash(t / 0.15);
      geo.setDrawRange(0, count);
      points.needsUpdate = true;
      colors.needsUpdate = true;
    }
    return { launch, step };
  }

  // Three simultaneous targets, with room for two overlapping follow-up swings.
  const hits = Array.from({ length: 9 }, (_, index) => makeHit(index));
  let next = 0;
  function burst(position: T.Vector3, defeated: boolean, reverse: boolean): void {
    hits[next].launch(position, defeated, reverse);
    next = (next + 1) % hits.length;
  }
  function update(dt: number, camera: T.Camera): void {
    camera.getWorldPosition(eye);
    camera.getWorldQuaternion(view);
    for (const hit of hits) hit.step(dt);
  }
  return { root, burst, update };
}
