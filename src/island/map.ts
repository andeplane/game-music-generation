export type Point = { x: number; z: number };
// Keep terrain queries allocation-free when sampling each mesh vertex or path step.
export type TerrainField<T = number> = (x: number, z: number) => T;
export type Passable = TerrainField<boolean>;

export const spawn = { x: 0, z: 27 };
export const landmarks = {
  beach: { x: -26, z: 4, name: 'Shell Beach', icon: 'wave' },
  cave: { x: 10, z: -9, name: 'Crystal Cave', icon: 'gem' },
  summit: { x: 1, z: -32, name: 'Windward Peak', icon: 'peak' },
  chest: { x: -11, z: 9, name: 'Treasure', icon: 'box' },
  grove: { x: 11, z: 12, name: 'Bramble Grove', icon: 'leaf' },
} as const;
export type Site = keyof typeof landmarks;
export const sites = Object.keys(landmarks) as Site[];
export const routes: [number, number][][] = [
  [
    [0, 32],
    [0, 27],
    [-1.3, 22],
    [0, 18],
    [3, 14],
    [2, 10],
    [1, 6],
    [3, 2],
    [7, 0],
    [10, -3],
    [10, -11],
  ],
  [
    [1, 6],
    [-4, 7],
    [-11, 9],
    [-17, 6],
    [-26, 4],
  ],
  [
    [3, 14],
    [7, 16],
    [12, 12],
    [14, 5],
    [10, 1],
  ],
  [
    [1, 6],
    [-4, 0],
    [-7, -8],
    [-9, -15],
    [-6, -22],
    [0, -26],
    [1, -32],
  ],
];
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function smooth(a: number, b: number, v: number) {
  const u = clamp((v - a) / (b - a));
  return u * u * (3 - 2 * u);
}
const sq = (n: number) => n * n;
export const shore: TerrainField = (x, z) => {
  const th = Math.atan2(z, x);
  const edge = 48 + 3 * Math.sin(th * 3) + 2.8 * Math.cos(th * 5) + 1.4 * Math.sin(th * 9);
  const bay = 20 * Math.exp(-sq((z - 3) / 14)) * smooth(-6, -31, x);
  return edge - Math.hypot(x, z * 0.93) - bay;
};
export const height: TerrainField = (x, z) => {
  const coast = shore(x, z);
  const peak = Math.hypot(x - 1, (z + 32) * 0.84);
  const cliff = 19.4 * Math.pow(1 - smooth(2, 31, peak), 1.28);
  const hill = 3.4 * Math.exp(-sq((z - 27) / 10) - sq(x / 18));
  const ripples =
    0.65 * Math.sin(x * 0.16 + 0.7) * Math.cos(z * 0.23) +
    0.37 * Math.sin(z * 0.39 + x * 0.13) +
    0.11 * Math.sin(x * 0.77 + z * 0.61);
  const clear = smooth(
    0,
    3,
    Math.hypot(Math.max(0, Math.abs(x - 10) - 3.8), Math.max(0, z + 1.85, -14.65 - z)),
  );
  const ground = (4.2 + hill + ripples + cliff) * clear + 4 * (1 - clear);
  return coast < 0
    ? coast * 0.34
    : 0.15 * coast * (1 - smooth(3, 12, coast)) + smooth(3, 12, coast) * ground;
};
export const trail: TerrainField = (x, z) => {
  let best = 1e6;
  for (const route of routes)
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1],
        dx = route[i][0] - ax,
        dz = route[i][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      best = Math.min(best, sq(x - ax - t * dx) + sq(z - az - t * dz));
    }
  return Math.sqrt(best);
};
export const inCave: TerrainField<boolean> = (x, z) =>
  z < -3.3 && z > -13.6 && Math.abs(x - 10) < 3.4;
export const walkable: Passable = (x, z) => {
  if (shore(x, z) < 0.6) return false;
  const dx = Math.abs(x - 10);
  if (dx < 6.6 && z < -2.1 && z > -15.4 && (dx > 2.8 || z < -12.7)) return false;
  return true;
};
const multiplier = 1664525;
const increment = 1013904223;
const uint32Range = 4294967296;

export function seeded(initial: number) {
  let s = initial;
  return () => {
    s = (Math.imul(s, multiplier) + increment) >>> 0;
    return s / uint32Range;
  };
}

type SearchNode = Point & { cost: number; rank: number };
type Frontier = {
  end: Point;
  open: SearchNode[];
  best: Map<number, number>;
  previous: Map<number, Point>;
};

// Larger than the diameter of the island so that each grid cell has a unique key.
const stride = 256;
const key = (p: Point) => p.x * stride + p.z;
const arrivalRadius = 1.15;
const trailPenalty = 0.15;
const maxPenalty = 0.8;

function retrace(end: Point, last: Point, previous: Map<number, Point>) {
  const route: Point[] = [end];
  let cur: Point | undefined = last;
  while (cur && previous.has(key(cur))) {
    route.push(cur);
    cur = previous.get(key(cur));
  }
  return route.reverse();
}

function enqueue(node: Point, cost: number, parent: Point, frontier: Frontier) {
  const id = key(node);
  if (cost >= (frontier.best.get(id) ?? Infinity)) return;
  frontier.best.set(id, cost);
  frontier.previous.set(id, parent);
  frontier.open.push({ ...node, cost, rank: cost + dist(node, frontier.end) });
}

function expand(p: SearchNode, pass: Passable, frontier: Frontier) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const n = { x: p.x + dx, z: p.z + dz };
      if (!pass(n.x, n.z) || !pass(p.x + dx / 2, p.z + dz / 2)) continue;
      const penalty = Math.min(trail(n.x, n.z) * trailPenalty, maxPenalty);
      const cost = p.cost + Math.hypot(dx, dz) * (1 + penalty);
      enqueue(n, cost, p, frontier);
    }
  }
}

// A small navigation grid lets the tour use the same slopes, shoreline and obstacles as walking.
export function pathTo(start: Point, end: Point, pass: Passable) {
  const open = [{ x: Math.round(start.x), z: Math.round(start.z), cost: 0, rank: 0 }];
  const frontier: Frontier = {
    end,
    open,
    previous: new Map(),
    best: new Map([[key(open[0]), 0]]),
  };
  while (open.length) {
    open.sort((a, b) => b.rank - a.rank);
    const p = open.pop()!;
    if (p.cost > frontier.best.get(key(p))!) continue;
    if (dist(p, end) < arrivalRadius) return retrace(end, p, frontier.previous);
    expand(p, pass, frontier);
  }
  return [];
}
