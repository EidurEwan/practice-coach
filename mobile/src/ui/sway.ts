import { Circle } from './metaball';

/**
 * How a string of drops gives when one of them is pulled, and swings back when
 * it is let go. Each drop is a weight on a spring to its own place, and is
 * drawn along by the one it hangs from. Offsets only: where the drops belong
 * is decided elsewhere.
 */

export type Swing = { x: number; y: number; vx: number; vy: number };
export type Grab = { index: number; x: number; y: number };

export const still = (): Swing => ({ x: 0, y: 0, vx: 0, vy: 0 });

const SPRING = 150;
/** Under 1 it goes a little too far and comes back, the way a drop does. */
const DAMPING = 2 * 0.55 * Math.sqrt(SPRING);
/** How much of a movement reaches the next drop, down the string and up it. */
const DOWN = 0.85;
const UP = 0.3;
const STEP = 1 / 120;

/** The further it is pulled the less it gives. It never leaves its place by more than `most`. */
export function give(dx: number, dy: number, most: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  const k = d ? (most * (1 - 1 / ((d * 0.7) / most + 1))) / d : 0;
  return { x: dx * k, y: dy * k };
}

/** The drop under a finger, or the nearest one within reach of it. */
export function dropAt(drops: Circle[], x: number, y: number): number {
  let best = -1;
  let least = 28;
  drops.forEach((d, i) => {
    const away = Math.hypot(d.x - x, d.y - y) - d.r;
    if (away < least) {
      least = away;
      best = i;
    }
  });
  return best;
}

/** `seconds` later, each on a spring to where `target` wants it. One on the finger is held tight. */
export function spring(from: Swing[], seconds: number, target: (index: number, now: Swing[]) => { x: number; y: number; tight?: boolean }): Swing[] {
  let now = from;
  for (let left = Math.min(0.05, seconds); left > 1e-6; left -= STEP) {
    const dt = Math.min(STEP, left);
    now = now.map((s, i) => {
      const to = target(i, now);
      const k = to.tight ? 900 : SPRING;
      const c = to.tight ? 60 : DAMPING;
      const vx = s.vx + (k * (to.x - s.x) - c * s.vx) * dt;
      const vy = s.vy + (k * (to.y - s.y) - c * s.vy) * dt;
      return { x: s.x + vx * dt, y: s.y + vy * dt, vx, vy };
    });
  }
  return now;
}

/** `seconds` later. A held drop is on the finger, and those around it follow. */
export function swing(from: Swing[], grab: Grab | null, seconds: number): Swing[] {
  return spring(from, seconds, (i, now) => {
    if (grab && grab.index === i) return { x: grab.x, y: grab.y, tight: true };
    const near = grab && i < grab.index ? now[i + 1] : now[i - 1];
    const share = grab && i < grab.index ? UP : DOWN;
    return near ? { x: near.x * share, y: near.y * share } : { x: 0, y: 0 };
  });
}

export const settled = (s: Swing[]) => s.every((o) => Math.abs(o.x) + Math.abs(o.y) < 0.15 && Math.abs(o.vx) + Math.abs(o.vy) < 2);

/** Everything that hangs is still inside the big drop, on the way out. */
export function tucked(drops: Circle[]): Swing[] {
  const [big] = drops;
  return drops.map((d, i) => (i ? { x: (big.x - d.x) * 0.8, y: big.y + big.r - d.r * 1.3 - d.y, vx: 0, vy: 0 } : still()));
}
