import { dist, type Point, type Passable } from './map';

// The two character animations share a normalized contact frame.
const duration = 0.46;
const contact = 0.38;
const contactTime = contact * duration;
const bufferStart = 0.25;
const comboWindow = 0.58;
export class Swing {
  progress = 0;
  reverse = false;
  private queued = false;
  private idle = Infinity;
  private elapsed = 0;
  private running = false;

  get active() {
    return this.running;
  }

  press() {
    if (this.running) {
      // Buffer one follow-up during the cut and recovery. Never auto-repeat.
      if (this.progress >= bufferStart) this.queued = true;
      return;
    }
    this.reverse = this.idle < comboWindow && !this.reverse;
    this.running = true;
    this.idle = 0;
  }

  /** Returns true exactly once per swing, when the blade passes the center. */
  advance(dt: number) {
    if (!this.running) {
      this.idle += dt;
      return false;
    }
    const previous = this.elapsed;
    this.elapsed += dt;
    if (previous < contactTime && this.elapsed >= contactTime) {
      this.elapsed = contactTime;
      this.progress = contact;
      return true;
    }
    if (this.elapsed >= duration) {
      this.running = false;
      this.elapsed = this.progress = 0;
      if (this.queued) {
        this.queued = false;
        this.press();
      }
    } else this.progress = this.elapsed / duration;
    return false;
  }
}

export const reach = 2.7;
const minRange = 0.001;
const minAlignment = { thirdPerson: 0.25, firstPerson: 0.61 };
const maxHeightDifference = 1.65;
const aimHeight = 0.76;
const maxPitchError = 0.72;
const rayStep = 0.25;
const targetRadius = 0.2;
const pitchWeight = 0.17;
const distanceWeight = 0.065;
type Ground = (x: number, z: number) => number;
type Target = Point & { health: number };
type Aim = {
  hero: Point;
  fx: number;
  fz: number;
  pitch?: number;
  ground: Ground;
  pass: Passable;
};

// An enemy behind a tree or around a corner shouldn't take damage.
function lineOfSight({ hero, pass }: Aim, delta: Point, d: number) {
  for (let r = rayStep; r < d - targetRadius; r += rayStep) {
    if (!pass(hero.x + (delta.x * r) / d, hero.z + (delta.z * r) / d)) return false;
  }
  return true;
}

function targetError(enemy: Target, aim: Aim) {
  if (!enemy.health) return Infinity;
  const { hero, fx, fz, pitch, ground } = aim;
  const d = dist(hero, enemy);
  if (d > reach || d < minRange) return Infinity;
  const delta = { x: enemy.x - hero.x, z: enemy.z - hero.z };
  const alignment = (fx * delta.x + fz * delta.z) / d;
  if (alignment < (pitch === undefined ? minAlignment.thirdPerson : minAlignment.firstPerson))
    return Infinity;
  const dy = ground(hero.x, hero.z) - ground(enemy.x, enemy.z);
  if (Math.abs(dy) > maxHeightDifference) return Infinity;
  const elevation = pitch === undefined ? 0 : Math.abs(pitch - Math.atan2(aimHeight + dy, d));
  if (elevation > maxPitchError || !lineOfSight(aim, delta, d)) return Infinity;
  return 1 - alignment + elevation * pitchWeight + d * distanceWeight;
}

export function selectTarget<T extends Target>(
  hero: Point,
  yaw: number,
  pitch: number | undefined,
  enemies: T[],
  ground: Ground,
  pass: Passable,
): T | undefined {
  const aim = { hero, fx: -Math.sin(yaw), fz: -Math.cos(yaw), pitch, ground, pass };
  let best: T | undefined,
    score = Infinity;
  for (const enemy of enemies) {
    const error = targetError(enemy, aim);
    if (error < score) {
      best = enemy;
      score = error;
    }
  }
  return best;
}
