import * as T from 'three';
import type { Mood } from '../music';
import {
  spawn,
  landmarks,
  type Site,
  type Point,
  dist,
  pathTo,
  height,
  inCave,
  clamp,
  walkable,
} from './map';
import { initialLook, looks, type Look } from './looks';
import { buildWorld } from './world';
import { atmosphere } from './sky';
import { createChest, createEnemy, createHero, createFirstPersonSword } from './models';
import { element, guideButtons, announce, music, canvas } from './hud';
import { controls } from './controls';
import './style.css';

const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!context) {
  element<HTMLDialogElement>('fallback').showModal();
  throw Error('WebGL 2 unavailable');
}
const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const camera = new T.PerspectiveCamera(54, 1, 0.055, 285);
let firstPerson = false;
// A separate camera keeps the hand in frame even when standing against a cave wall.
const hands = new T.Scene();
const handCamera = new T.PerspectiveCamera(65, 1, 0.01, 10);
const sword = createFirstPersonSword();
const keyLight = new T.DirectionalLight('#fff1ce', 1.75);
keyLight.position.set(-3, 5, 2);
hands.add(sword.root, keyLight, new T.HemisphereLight('#fffaf6', '#b3cfdd', 1.9));
const params = new URLSearchParams(location.search);
const selector = element<HTMLSelectElement>('style');
for (const look of looks) selector.add(new Option(look.name, look.id));
let chosen = initialLook(params.get('style'));
let scene = new T.Scene();
let world: ReturnType<typeof buildWorld>, sky: ReturnType<typeof atmosphere>;
const hero = createHero(),
  chest = createChest();
const enemies = [
  [11, 11],
  [13, 14],
  [10, 14],
].map(([x, z], i) => ({
  ...createEnemy(),
  home: { x, z },
  x,
  z,
  hit: 0,
  health: 2,
  id: i,
}));
const actors = new T.Group();
const treasure = landmarks.chest;
chest.root.position.set(treasure.x, height(treasure.x, treasure.z), treasure.z);
chest.root.rotation.y = 1;
actors.add(hero.root, chest.root, ...enemies.map((e) => e.root));
const shadowGeometry = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
const shadowMat = new T.MeshBasicMaterial({
  transparent: true,
  opacity: 0.27,
  color: 0x211632,
  depthWrite: false,
});
const shadow = new T.Mesh(shadowGeometry, shadowMat);
shadow.scale.set(0.58, 1, 0.43);
actors.add(shadow);
function resize() {
  const width = innerWidth,
    h = innerHeight;
  camera.aspect = width / h;
  camera.fov = firstPerson ? 73 : width < h ? 66 : 54;
  handCamera.aspect = camera.aspect;
  handCamera.updateProjectionMatrix();
  camera.updateProjectionMatrix();
  const pixels = chosen.shape === 'block';
  renderer.setPixelRatio(pixels ? Math.min(0.8, 540 / width) : Math.min(1.6, devicePixelRatio));
  canvas.style.imageRendering = pixels ? 'pixelated' : 'auto';
  renderer.setSize(width, h, false);
}
function changeStyle(style: Look) {
  scene.remove(actors);
  scene.traverse((object) => {
    if (object instanceof T.Mesh || object instanceof T.Points) {
      object.geometry.dispose();
      for (const mat of [object.material].flat()) mat.dispose();
      if (object instanceof T.InstancedMesh) object.dispose();
    }
    if (object instanceof T.Light) object.dispose();
  });
  chosen = style;
  keyLight.color.set(style.light);
  selector.value = chosen.id;
  scene = new T.Scene();
  sky = atmosphere(scene, chosen);
  world = buildWorld(scene, chosen);
  resize();
  renderer.shadowMap.needsUpdate = true;
  scene.add(actors);
}
selector.onchange = () => {
  changeStyle(looks[selector.selectedIndex]);
  params.set('style', chosen.id);
  history.replaceState(null, '', '?' + params);
  selector.blur();
};
window.addEventListener('resize', resize);
changeStyle(chosen);
const heroPos = { ...spawn };
let yaw = 0,
  tilt = 0.12,
  facing = 0,
  walking = 0,
  alt = height(spawn.x, spawn.z);
let clock = 0,
  swing = 0,
  hearts = 3,
  invulnerable = 0,
  respawn = 0,
  celebrate = 0,
  open = 0,
  escaped = 0;
let arrival: Site | undefined, destination: Site | undefined;
let waypoints: Point[] = [];
const found = new Set<Site>();
let mood: Mood = 'calm';
const guide = guideButtons((site) => {
  if (site === destination) {
    stopWalk();
    return;
  }
  // Stand in front of the chest, facing the lid.
  const end =
    site === 'summit'
      ? { x: -0.6, z: -30.2 }
      : site === 'chest'
        ? { x: treasure.x + 1.4, z: treasure.z + 0.8 }
        : landmarks[site];
  const path = pathTo(heroPos, end, world.pass);
  if (!path.length) {
    announce('Step onto the trail and try again');
    return;
  }
  arrival = undefined;
  destination = site;
  waypoints = path;
  guide.walkTo(site);
});
function stopWalk() {
  arrival = undefined;
  destination = undefined;
  waypoints = [];
  guide.walkTo();
}
stopWalk();
function discover(site: Site) {
  if (found.has(site)) return;
  found.add(site);
  guide.mark(site);
  announce(landmarks[site].name + '  ·  ' + found.size + ' / 5 discoveries');
  if (site === 'grove') invulnerable = clock + 3.5;
  if (site === 'chest') {
    celebrate = clock + 10;
    music.handle('pickup');
  } else if (site === 'grove') music.handle('danger');
  else if (site === 'cave') music.handle('solved');
  else if (site === 'summit') music.handle('checkpoint');
  else music.handle('found');
}
function aim(from: number, to: number, rate: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * rate;
}
function attack() {
  if (swing > 0) return;
  swing = 0.49;
  for (const e of enemies) {
    const d = dist(e, heroPos);
    if (e.health <= 0 || d > 2.65) continue;
    facing = Math.atan2(heroPos.x - e.x, heroPos.z - e.z);
    e.hit = 0.27;
    e.health--;
    e.x -= Math.sin(facing) * 0.7;
    e.z -= Math.cos(facing) * 0.7;
  }
  if (!respawn && enemies.every((e) => !e.health)) {
    respawn = clock + 30;
    escaped = clock + 8;
    music.handle('dodged');
    announce('Grove cleared  ·  Safe for 30 seconds');
  }
}
const input = controls(
  stopWalk,
  attack,
  (dx, dy) => {
    if (dx || dy) arrival = undefined;
    yaw += dx;
    tilt = firstPerson ? clamp(tilt + dy, -1.48, 1.48) : clamp(tilt + dy, -0.2, 0.68);
  },
  (active) => {
    firstPerson = active;
    if (!active) {
      tilt = clamp(tilt, -0.2, 0.68);
      facing = yaw;
    }
    resize();
  },
);
function walk(dt: number) {
  const keys = input();
  let dz = keys.z * Math.cos(yaw) - keys.x * Math.sin(yaw);
  let dx = keys.x * Math.cos(yaw) + keys.z * Math.sin(yaw);
  if (destination) tilt = aim(tilt, 0.18, dt * 4);
  const step = dt * (destination ? 6.6 : keys.run ? 8 : 4.8);
  if (destination) {
    while (waypoints.length && dist(heroPos, waypoints[0]) < 0.13) waypoints.shift();
    if (!waypoints.length) {
      const reached = destination;
      stopWalk();
      arrival = reached;
    } else {
      dx = waypoints[0].x - heroPos.x;
      dz = waypoints[0].z - heroPos.z;
    }
  }
  const mag = Math.hypot(dx, dz);
  if (mag > 0.04) {
    const angle = Math.atan2(-dx, -dz);
    if (destination) yaw = aim(yaw, angle, 1 - Math.exp(-dt * 3));
    if (!swing) facing = aim(facing, angle, 1 - Math.exp(-dt * 16));
    const scale = destination ? Math.min(step / mag, 1) : step / Math.max(1, mag);
    const x = heroPos.x + dx * scale,
      z = heroPos.z + dz * scale;
    if (world.pass(x, z)) {
      heroPos.x = x;
      heroPos.z = z;
    } else if (destination) {
      // A corner of a tree can intersect a segment between two clear grid points.
      const next = waypoints[0];
      if (dist(heroPos, next) < 1.55 && world.pass(next.x, next.z)) Object.assign(heroPos, next);
      else stopWalk();
    } else if (world.pass(x, heroPos.z)) heroPos.x = x;
    else if (world.pass(heroPos.x, z)) heroPos.z = z;
  }
  walking += (Number(mag > 0.04) - walking) * (1 - Math.exp(-dt * 12));
}

function showHealth() {
  const el = element('hearts');
  el.textContent =
    Array(hearts).fill('♥').join(' ') +
    ' ' +
    Array(3 - hearts)
      .fill('♡')
      .join(' ');
  el.setAttribute('aria-label', hearts + ' hearts');
}
function combat(dt: number) {
  const range = dist(heroPos, landmarks.grove);
  if (respawn && clock > respawn && range > 8) {
    respawn = 0;
    for (const e of enemies) {
      e.health = 2;
      Object.assign(e, e.home);
    }
  }
  let danger = Infinity;
  for (const e of enemies) {
    e.hit = Math.max(0, e.hit - dt);
    e.root.visible = e.health > 0 || e.hit > 0;
    if (!e.root.visible) continue;
    const d = dist(e, heroPos),
      alert = range < 7.3 && e.health > 0;
    if (alert) danger = Math.min(danger, d);
    const target = alert ? heroPos : e.home;
    const a = Math.atan2(e.x - target.x, e.z - target.z);
    if (dist(e, target) > (alert ? 1.16 : 0.2) && !e.hit) {
      e.x -= Math.sin(a) * dt * (alert ? 1.45 : 2.1);
      e.z -= Math.cos(a) * dt * (alert ? 1.45 : 2.1);
    }
    e.root.position.set(e.x, height(e.x, e.z), e.z);
    e.root.rotation.y = a;
    e.root.scale.setScalar(e.health ? 1 : e.hit / 0.27);
    e.animate(clock + e.id * 0.45, alert ? 1 : 0, e.hit / 0.27);
    if (alert && d < 1.45 && clock > invulnerable && e.health && !e.hit) {
      invulnerable = clock + 5;
      hearts--;
      if (hearts === 0) {
        hearts = 3;
        Object.assign(heroPos, spawn);
        stopWalk();
        yaw = facing = 0;
        escaped = clock + 5;
        music.handle('failed');
        announce('Back at camp  ·  Hearts restored');
      } else {
        music.handle('startled');
        announce(
          firstPerson
            ? 'Danger  ·  Left-click to swing'
            : 'Danger  ·  Swing with Space or tap the sword',
        );
      }
      showHealth();
    }
  }
  return danger;
}

function score(danger: number) {
  const { x, z } = heroPos;
  const here: Site | undefined = inCave(x, z)
    ? 'cave'
    : dist(heroPos, landmarks.summit) < 4
      ? 'summit'
      : dist(heroPos, landmarks.beach) < 5
        ? 'beach'
        : dist(heroPos, treasure) < 2.55
          ? 'chest'
          : dist(heroPos, landmarks.grove) < 7
            ? 'grove'
            : undefined;
  if (here) discover(here);
  const loc = here
    ? landmarks[here].name
    : dist(heroPos, spawn) < 5
      ? 'Windward Island'
      : 'Whispering Wood';
  if (element('place').textContent !== loc) element('place').textContent = loc;
  const next: Mood =
    danger < 4.5
      ? 'battle'
      : danger < 9
        ? 'suspense'
        : escaped > clock
          ? 'relief'
          : here === 'cave'
            ? 'mystery'
            : here === 'summit'
              ? 'triumph'
              : here === 'beach'
                ? 'wonder'
                : here === 'chest' && clock < celebrate
                  ? 'playful'
                  : dist(heroPos, landmarks.grove) < 9 && !respawn
                    ? 'suspense'
                    : dist(heroPos, spawn) < 5
                      ? 'calm'
                      : 'adventure';
  if (next !== mood) {
    mood = next;
    music.setMood(mood);
    music.setIntensity(
      mood === 'battle' ? 0.95 : mood === 'suspense' ? 0.78 : mood === 'calm' ? 0.35 : 0.54,
    );
  }
}

let distance = 5.6;
function follow(dt: number) {
  const { x, z } = heroPos;
  const ground = height(x, z);
  alt += (ground - alt) * (1 - Math.exp(-dt * 17));
  if (firstPerson) {
    hero.root.visible = false;
    shadow.visible = false;
    camera.position.set(x, Math.max(ground + 1.18, alt + 1.52), z);
    camera.rotation.set(-tilt, yaw, 0, 'YXZ');
    return;
  }
  shadow.visible = true;
  if (arrival) {
    const viewing: Record<Site, [number, number]> = {
      summit: [2.93, 0.43],
      beach: [2.59, 0.27],
      chest: [0.72, 0.24],
      cave: [0, 0.115],
      grove: [Math.PI, 0.35],
    };
    const [angle, pitch] = viewing[arrival];
    const rate = 1 - Math.exp(-dt * 3);
    yaw = aim(yaw, angle, rate);
    tilt = aim(tilt, pitch, rate);
    if (!swing) facing = aim(facing, angle, rate);
  }
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  let allowed = inCave(x, z) ? 4.15 : 5.6;
  let slope = Math.tan(tilt);
  for (let d = 0.4; d <= allowed; d += 0.18) {
    const px = x + dx * d,
      pz = z + dz * d;
    const wall = px > 3.3 && px < 16.7 && pz < -2 && pz > -15.5 && !walkable(px, pz);
    const trunk = world.trees.some(
      (tree) => Math.abs(tree.x - px) < 1.05 && dist(tree, { x: px, z: pz }) < 0.92,
    );
    slope = Math.max(slope, (height(px, pz) - alt - 0.84) / d);
    if (wall || trunk) {
      allowed = Math.max(0.38, d - 0.28);
      break;
    }
  }
  distance = Math.min(allowed, distance + dt * 6);
  const lift = distance < 1.5 ? 1.65 : 1.27;
  const py = alt + lift + distance * slope;
  const cx = x + distance * dx,
    cz = z + distance * dz;
  camera.position.set(cx, Math.max(height(cx, cz) + 0.45, py), cz);
  camera.lookAt(x, alt + lift, z);
  hero.root.visible = distance > 1.36;
  hero.root.position.set(x, ground, z);
  hero.root.rotation.y = facing;
  shadow.position.set(x, ground + 0.044, z);
}
function advance(dt: number) {
  clock += dt;
  swing = Math.max(0, swing - dt);
  walk(dt);
  const danger = combat(dt);
  score(danger);
  if (found.has('chest')) open = clamp(open + dt * 1.8);
}
let last = performance.now();
function render(now: number) {
  const dt = clamp((now - last) * 0.001, 0, 0.25);
  last = now;
  for (let remaining = dt; remaining > 0; remaining -= 1 / 60) advance(Math.min(remaining, 1 / 60));
  follow(dt);
  const progress = swing ? 1 - swing / 0.49 : 0;
  if (firstPerson) sword.animate(clock, walking, progress, camera.aspect);
  else hero.animate(clock, walking, progress);
  chest.animate(clock, open);
  sky(camera, clock);
  world.flag(clock);
  renderer.render(scene, camera);
  if (firstPerson) {
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(hands, handCamera);
    renderer.autoClear = true;
  }
  if (canvas.dataset.ready !== chosen.id) canvas.dataset.ready = chosen.id;
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
