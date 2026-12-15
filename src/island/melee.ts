import { dist, type Point } from './map';

// The two character animations share a normalized contact frame.
const duration = 0.46;
const contact = 0.38;
const contactTime = contact * duration;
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
      if (this.progress >= 0.25) this.queued = true;
      return;
    }
    this.reverse = this.idle < 0.58 && !this.reverse;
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
export function selectTarget<T extends Point & { health: number }>(
  hero: Point,
  yaw: number,
  pitch: number | undefined,
  enemies: T[],
  ground: (x: number, z: number) => number,
  pass: (x: number, z: number) => boolean,
): T | undefined {
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw);
  let best: T | undefined,
    score = Infinity;
  for (const enemy of enemies) {
    if (!enemy.health) continue;
    const d = dist(hero, enemy);
    if (d > reach || d < 0.001) continue;
    const dx = enemy.x - hero.x,
      dz = enemy.z - hero.z;
    const alignment = (fx * dx + fz * dz) / d;
    if (alignment < (pitch === undefined ? 0.25 : 0.61)) continue;
    const dy = ground(hero.x, hero.z) - ground(enemy.x, enemy.z);
    if (Math.abs(dy) > 1.65) continue;
    const elevation = pitch === undefined ? 0 : Math.abs(pitch - Math.atan2(0.76 + dy, d));
    if (elevation > 0.72) continue;
    // An enemy behind a tree or around a corner shouldn't take damage.
    let blocked = false;
    for (let r = 0.25; r < d - 0.2; r += 0.25) {
      if (!pass(hero.x + (dx * r) / d, hero.z + (dz * r) / d)) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    const error = 1 - alignment + elevation * 0.17 + d * 0.065;
    if (error < score) {
      best = enemy;
      score = error;
    }
  }
  return best;
}
