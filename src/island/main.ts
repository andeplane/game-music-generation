import * as T from 'three';
import type { GameEvent, Mood } from '../music';
import * as map from './map';
import { initialLook, looks, type Look } from './looks';
import { buildWorld } from './world';
import { atmosphere } from './sky';
import { createChest, createHero, createFirstPersonSword } from './models';
import { element, guideButtons, announce, music, canvas } from './hud';
import { controls } from './controls';
import { Swing, selectTarget } from './melee';
import { guard, stagger, windup } from './guard';
import { createImpacts } from './impacts';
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
const fieldOfView = { default: 54, portrait: 66, firstPerson: 73, hands: 65 };
const camera = new T.PerspectiveCamera(fieldOfView.default, 1, 0.055, 285);
let firstPerson = false;
// A separate camera keeps the hand in frame even when standing against a cave wall.
const hands = new T.Scene();
const handCamera = new T.PerspectiveCamera(fieldOfView.hands, 1, 0.01, 10);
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
  guard({ x: 11, z: 12 }, 0),
  guard({ x: 9.3, z: 12 }, 1),
  guard({ x: 12.7, z: 12 }, 2),
];
const impacts = createImpacts();
const swing = new Swing();
const reticle = element('reticle');
let groveYaw = 0;
const actors = new T.Group();
const treasure = map.landmarks.chest;
chest.root.position.set(treasure.x, map.height(treasure.x, treasure.z), treasure.z);
chest.root.rotation.y = 1;
actors.add(impacts.root, hero.root, chest.root, ...enemies.map((e) => e.root));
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
  const thirdPersonFov = width < h ? fieldOfView.portrait : fieldOfView.default;
  camera.fov = firstPerson ? fieldOfView.firstPerson : thirdPersonFov;
  handCamera.aspect = camera.aspect;
  handCamera.updateProjectionMatrix();
  camera.updateProjectionMatrix();
  const pixels = chosen.shape === 'block';
  renderer.setPixelRatio(pixels ? Math.min(0.8, 540 / width) : Math.min(1.6, devicePixelRatio));
  canvas.style.imageRendering = pixels ? 'pixelated' : 'auto';
  const updateCanvasStyle = false;
  renderer.setSize(width, h, updateCanvasStyle);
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
const heroPos = { ...map.spawn };
let yaw = 0,
  tilt = 0.12,
  facing = 0,
  walking = 0,
  alt = map.height(map.spawn.x, map.spawn.z);
const maxHearts = 3;
const guardRespawnSeconds = 30;
const celebrationSeconds = 10;
let clock = 0,
  hitStop = 0,
  hearts = maxHearts,
  invulnerable = 0,
  respawn = 0,
  celebrate = 0,
  open = 0,
  escaped = 0;
let arrival: map.Site | undefined, destination: map.Site | undefined;
let waypoints: map.Point[] = [];
const found = new Set<map.Site>();
let mood: Mood = 'calm';
const guide = guideButtons(chooseSite);
function approach(site: map.Site) {
  switch (site) {
    case 'grove': {
      const { x, z } = map.landmarks.grove;
      groveYaw = heroPos.z < z ? Math.PI : 0;
      return { x, z: z + 3.18 * Math.cos(groveYaw) };
    }
    case 'summit':
      return { x: -0.6, z: -30.2 };
    case 'chest':
      // Stand in front of the chest, facing the lid.
      return { x: treasure.x + 1.4, z: treasure.z + 0.8 };
    default:
      return map.landmarks[site];
  }
}

function chooseSite(site: map.Site) {
  if (site === destination) {
    stopWalk();
    return;
  }
  const end = approach(site);
  const path = map.pathTo(heroPos, end, world.pass);
  if (!path.length) {
    announce('Step onto the trail and try again');
    return;
  }
  arrival = undefined;
  destination = site;
  waypoints = path;
  guide.walkTo(site);
}
function stopWalk() {
  arrival = undefined;
  destination = undefined;
  waypoints = [];
  guide.walkTo();
}
stopWalk();
const discoveryEvent: Record<map.Site, GameEvent> = {
  grove: 'danger',
  chest: 'pickup',
  cave: 'solved',
  summit: 'checkpoint',
  beach: 'found',
};

function discover(site: map.Site) {
  if (found.has(site)) return;
  found.add(site);
  guide.mark(site);
  announce(map.landmarks[site].name + '  ·  ' + found.size + ' / 5 discoveries');
  if (site === 'grove') invulnerable = clock + 3.5;
  if (site === 'chest') celebrate = clock + celebrationSeconds;
  music.handle(discoveryEvent[site]);
}
function aim(from: number, to: number, rate: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * rate;
}
function guardPitch(e: map.Point) {
  const d = map.dist(e, heroPos);
  return Math.atan2(
    0.83 + map.height(heroPos.x, heroPos.z) - map.height(e.x, e.z),
    Math.max(d, 1.86),
  );
}
function target() {
  return selectTarget(
    heroPos,
    yaw,
    firstPerson ? tilt : undefined,
    enemies,
    map.height,
    world.pass,
  );
}
function attack() {
  swing.press();
}
function beginCut() {
  const e = target();
  facing = !firstPerson && e ? Math.atan2(heroPos.x - e.x, heroPos.z - e.z) : yaw;
}
function strike() {
  const e = target();
  if (!e) return;
  const d = map.dist(e, heroPos);
  const dx = (e.x - heroPos.x) / d,
    dz = (e.z - heroPos.z) / d;
  e.hit = stagger;
  e.charge = 0;
  e.health--;
  e.spin = swing.reverse ? -1 : 1;
  const knockback = e.health ? 0.96 : 1.54;
  e.dx = dx * knockback;
  e.dz = dz * knockback;
  impacts.burst(new T.Vector3(e.x - dx * 0.28, map.height(e.x, e.z) + 0.65, e.z - dz * 0.28), {
    defeated: !e.health,
    reverse: swing.reverse,
  });
  hitStop = e.health ? 0.06 : 0.085;
  reticle.classList.add('hit');
  if (!respawn && enemies.every((e) => !e.health)) {
    respawn = clock + guardRespawnSeconds;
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
    tilt = firstPerson ? map.clamp(tilt + dy, -1.48, 1.48) : map.clamp(tilt + dy, -0.2, 0.68);
  },
  (active) => {
    firstPerson = active;
    if (active && map.dist(heroPos, map.landmarks.grove) < 6 && !respawn) {
      // Frame a nearby guard on entry, even on the downhill side of the path.
      const e = target();
      if (e) tilt = guardPitch(e);
    }
    if (!active) {
      tilt = map.clamp(tilt, -0.2, 0.68);
      facing = yaw;
    }
    resize();
  },
);
const walkDeadzone = 0.04;
const waypointRadius = 0.13;
const cornerRadius = 1.55;
const movementSpeed = { guide: 6.6, run: 8, walk: 4.8 };

function guideDirection(site: map.Site): map.Point | undefined {
  while (waypoints.length && map.dist(heroPos, waypoints[0]) < waypointRadius) waypoints.shift();
  const next = waypoints[0];
  if (next) return { x: next.x - heroPos.x, z: next.z - heroPos.z };
  stopWalk();
  arrival = site;
  if (site === 'grove') {
    yaw = facing = groveYaw;
    tilt = firstPerson ? guardPitch(enemies[0]) : 0.56;
  }
}

function moveHero({ x, z }: map.Point) {
  if (world.pass(x, z)) {
    heroPos.x = x;
    heroPos.z = z;
  } else if (destination) {
    // A corner of a tree can intersect a segment between two clear grid points.
    const next = waypoints[0];
    if (map.dist(heroPos, next) < cornerRadius && world.pass(next.x, next.z))
      Object.assign(heroPos, next);
    else stopWalk();
  } else if (world.pass(x, heroPos.z)) heroPos.x = x;
  else if (world.pass(heroPos.x, z)) heroPos.z = z;
}

function walk(dt: number) {
  const keys = input();
  const manual = {
    z: keys.z * Math.cos(yaw) - keys.x * Math.sin(yaw),
    x: keys.x * Math.cos(yaw) + keys.z * Math.sin(yaw),
  };
  if (destination) tilt = aim(tilt, 0.18, dt * 4);
  const speed = keys.run ? movementSpeed.run : movementSpeed.walk;
  const step = dt * (destination ? movementSpeed.guide : speed);
  const direction = destination ? (guideDirection(destination) ?? manual) : manual;
  const mag = Math.hypot(direction.x, direction.z);
  if (mag > walkDeadzone) {
    const angle = Math.atan2(-direction.x, -direction.z);
    if (destination) yaw = aim(yaw, angle, 1 - Math.exp(-dt * 3));
    if (!swing.active) facing = aim(facing, angle, 1 - Math.exp(-dt * 16));
    const scale = destination ? Math.min(step / mag, 1) : step / Math.max(1, mag);
    moveHero({ x: heroPos.x + direction.x * scale, z: heroPos.z + direction.z * scale });
  }
  walking += (Number(mag > walkDeadzone) - walking) * (1 - Math.exp(-dt * 12));
}

function showHealth() {
  const el = element('hearts');
  el.textContent =
    Array(hearts).fill('♥').join(' ') +
    ' ' +
    Array(maxHearts - hearts)
      .fill('♡')
      .join(' ');
  el.setAttribute('aria-label', hearts + ' hearts');
}
type Guard = ReturnType<typeof guard>;
const guardSpacing = 1.15;
const collisionEpsilon = 0.001;
const guardReach = 2.05;
const breakChargeDistance = 2.35;
const groveAlertRadius = 7.3;
const respawnRadius = 8;
const damageCooldown = 5;

function resetGuards(range: number) {
  if (respawn && clock > respawn && range > respawnRadius) {
    respawn = 0;
    for (const e of enemies) {
      e.health = 2;
      Object.assign(e, e.home);
    }
  }
}

function recoil(e: Guard, dt: number) {
  // Start from the compressed pose and ease back under their own weight.
  const before = e.hit / stagger;
  e.hit = Math.max(0, e.hit - dt);
  const delta = before ** 3 - (e.hit / stagger) ** 3;
  const x = e.x + delta * e.dx,
    z = e.z + delta * e.dz;
  if (world.pass(x, z)) {
    e.x = x;
    e.z = z;
  }
  e.draw(clock, heroPos);
}

function separate(e: Guard, next: map.Point, dt: number) {
  for (const other of enemies) {
    if (other === e || !other.health) continue;
    const gap = map.dist(e, other);
    if (gap < guardSpacing && gap > collisionEpsilon) {
      const push = ((guardSpacing - gap) * dt * 8) / gap;
      next.x += push * (e.x - other.x);
      next.z += push * (e.z - other.z);
    }
  }
}

const chase = { speed: 1.65, stopDistance: 1.86, keepApart: true };
const returnHome = { speed: 2.1, stopDistance: 0, keepApart: false };

function moveGuard(e: Guard, goal: map.Point, movement: typeof chase, dt: number) {
  const a = Math.atan2(e.x - goal.x, e.z - goal.z);
  const step = Math.min(
    dt * movement.speed,
    Math.max(0, map.dist(e, goal) - movement.stopDistance),
  );
  const next = { x: e.x - Math.sin(a) * step, z: e.z - Math.cos(a) * step };
  if (movement.keepApart) separate(e, next, dt);
  if (world.pass(next.x, next.z)) {
    e.x = next.x;
    e.z = next.z;
  }
  return step > collisionEpsilon;
}

function hurtHero() {
  invulnerable = clock + damageCooldown;
  hearts--;
  if (hearts === 0) {
    hearts = maxHearts;
    Object.assign(heroPos, map.spawn);
    stopWalk();
    yaw = facing = 0;
    escaped = clock + damageCooldown;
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

function updateGuard(e: Guard, { alert, d }: { alert: boolean; d: number }, dt: number) {
  if (e.hit > 0) {
    recoil(e, dt);
    return;
  }
  if (!e.health) return;
  const moving = alert ? moveGuard(e, heroPos, chase, dt) : moveGuard(e, e.home, returnHome, dt);
  // A crouch precedes the hop. Retreating avoids it and striking interrupts it.
  if (!alert || clock < invulnerable || d > breakChargeDistance) e.charge = 0;
  else if (d <= guardReach || e.charge) e.charge += dt;
  e.draw(clock, heroPos, moving);
  if (e.charge >= windup) {
    e.charge = 0;
    hurtHero();
  }
}

function combat(dt: number) {
  const range = map.dist(heroPos, map.landmarks.grove);
  resetGuards(range);
  let danger = Infinity;
  for (const e of enemies) {
    // Use distance before movement for both the music and the windup.
    const d = map.dist(e, heroPos);
    const alert = range < groveAlertRadius && e.health > 0 && destination !== 'grove';
    if (alert) danger = Math.min(danger, d);
    updateGuard(e, { alert, d }, dt);
  }
  return danger;
}

const campRadius = 5;
const battleRange = 4.5;
const suspenseRange = 9;
const intensity: Partial<Record<Mood, number>> = { battle: 0.95, suspense: 0.78, calm: 0.35 };
const defaultIntensity = 0.54;

function nearbySite(): map.Site | undefined {
  if (map.inCave(heroPos.x, heroPos.z)) return 'cave';
  if (map.dist(heroPos, map.landmarks.summit) < 4) return 'summit';
  if (map.dist(heroPos, map.landmarks.beach) < 5) return 'beach';
  if (map.dist(heroPos, treasure) < 2.55) return 'chest';
  if (map.dist(heroPos, map.landmarks.grove) < 7) return 'grove';
}

const siteMood: Partial<Record<map.Site, Mood>> = {
  cave: 'mystery',
  summit: 'triumph',
  beach: 'wonder',
};

function sceneMood(danger: number, here: map.Site | undefined): Mood {
  if (danger < battleRange) return 'battle';
  if (danger < suspenseRange) return 'suspense';
  if (escaped > clock) return 'relief';
  return explorationMood(here);
}

function explorationMood(here: map.Site | undefined): Mood {
  const local = here && siteMood[here];
  if (local) return local;
  if (here === 'chest' && clock < celebrate) return 'playful';
  if (map.dist(heroPos, map.landmarks.grove) < suspenseRange && !respawn) return 'suspense';
  return map.dist(heroPos, map.spawn) < campRadius ? 'calm' : 'adventure';
}

function score(danger: number) {
  const here = nearbySite();
  if (here) discover(here);
  const loc = here
    ? map.landmarks[here].name
    : map.dist(heroPos, map.spawn) < campRadius
      ? 'Windward Island'
      : 'Whispering Wood';
  if (element('place').textContent !== loc) element('place').textContent = loc;
  const next = sceneMood(danger, here);
  if (next !== mood) {
    mood = next;
    music.setMood(mood);
    music.setIntensity(intensity[mood] ?? defaultIntensity);
  }
}

let distance = 5.6,
  combatView = 0;
function cameraBlocked({ x: px, z: pz }: map.Point) {
  const wall = px > 3.3 && px < 16.7 && pz < -2 && pz > -15.5 && !map.walkable(px, pz);
  const trunk = world.trees.some(
    (tree) => Math.abs(tree.x - px) < 1.05 && map.dist(tree, { x: px, z: pz }) < 0.92,
  );
  return wall || trunk;
}

function follow(dt: number) {
  const { x, z } = heroPos;
  const ground = map.height(x, z);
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
    const viewing: Record<map.Site, [number, number]> = {
      summit: [2.93, 0.43],
      beach: [2.59, 0.27],
      chest: [0.72, 0.24],
      cave: [0, 0.115],
      grove: [groveYaw, 0.56],
    };
    const [angle, pitch] = viewing[arrival];
    const rate = 1 - Math.exp(-dt * 3);
    yaw = aim(yaw, angle, rate);
    tilt = aim(tilt, pitch, rate);
    if (!swing.active) facing = aim(facing, angle, rate);
  }
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  // Swing the camera over the shoulder so the hero doesn't cover the guard.
  const fighting = map.dist(heroPos, map.landmarks.grove) < 6.6 && !respawn;
  combatView += (Number(fighting) - combatView) * (1 - Math.exp(-dt * 5));
  const angle = yaw - 0.62 * combatView;
  const backX = Math.sin(angle),
    backZ = Math.cos(angle);
  let allowed = map.inCave(x, z) ? 4.15 : 5.6 - 1.38 * combatView;
  let slope = Math.tan(tilt);
  for (let d = 0.4; d <= allowed; d += 0.18) {
    const px = x + backX * d,
      pz = z + backZ * d;
    slope = Math.max(slope, (map.height(px, pz) - alt - 0.84) / d);
    if (cameraBlocked({ x: px, z: pz })) {
      allowed = Math.max(0.38, d - 0.28);
      break;
    }
  }
  distance = Math.min(allowed, distance + dt * 6);
  const lift = distance < 1.5 ? 1.65 : 1.27;
  const py = alt + lift + distance * slope;
  const cx = x + distance * backX,
    cz = z + distance * backZ;
  camera.position.set(cx, Math.max(map.height(cx, cz) + 0.45, py), cz);
  const focus = 0.95 * combatView;
  camera.lookAt(x - dx * focus, alt + lift - 0.45 * focus, z - dz * focus);
  hero.root.visible = distance > 1.36;
  hero.root.position.set(x, ground, z);
  hero.root.rotation.y = facing;
  shadow.position.set(x, ground + 0.044, z);
}
function advance(dt: number) {
  if (hitStop > 0) {
    hitStop -= dt;
    return;
  }
  clock += dt;
  walk(dt);
  if (swing.active && swing.progress === 0) beginCut();
  if (swing.advance(dt)) strike();
  if (!swing.active || swing.progress > 0.73) reticle.classList.remove('hit');
  const danger = combat(hitStop > 0 ? 0 : dt);
  score(danger);
  if (found.has('chest')) open = map.clamp(open + dt * 1.8);
}
const simulationStep = 1 / 60;
const largestFrame = 0.25;
const secondsPerMillisecond = 0.001;
let last = performance.now();
function render(now: number) {
  const dt = map.clamp((now - last) * secondsPerMillisecond, 0, largestFrame);
  last = now;
  for (let remaining = dt; remaining > 0; remaining -= simulationStep) {
    const held = hitStop > 0;
    advance(Math.min(remaining, simulationStep));
    // Never skip the visible impact pose, even on a long frame.
    if (!held && hitStop > 0) break;
  }
  follow(dt);
  if (firstPerson) sword.animate(clock, walking, swing.progress, camera.aspect, swing.reverse);
  else hero.animate(clock, walking, swing.progress, swing.reverse);
  for (const enemy of enemies) enemy.updateBar(camera);
  impacts.update(dt, camera);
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
