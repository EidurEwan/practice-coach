import { mixHex } from './controlShape';
import { Circle, Drop, mix } from './metaball';
import { easeInOut } from './motion';

/**
 * How a finished day ends. The last drop shrinks to the first thing that was
 * done, and goes on from one to the next, dividing at each: what it leaves
 * behind is that thing's own drop.
 */

/** How wide the outline is, of the day's drops and of the subjects. */
export const LINE = 4.5;

/** Where a thing's own drop is. */
export type Spot = Circle & { color: string };

const GATHER = 660;
/** By then the drop is small enough for the words above it. */
export const CLEAR = 560;
const EACH = 280;
/** However much was done, the end is not something to wait for. */
const LONGEST = 1700;
const SWELL = 340;

/** They rest 10 apart and hold on to each other, until one is pulled this far. */
export const CLING = 40;

const smooth = (p: number) => p * p * (3 - 2 * p);
/** Swells a touch too far and comes back. */
const swell = (p: number) => 1 + 2 * (p - 1) ** 3 + (p - 1) ** 2;
const runMs = (count: number) => Math.min(LONGEST, EACH * Math.max(1, count - 1));

export const pourMs = (count: number) => GATHER + runMs(count) + SWELL;

/**
 * The picture `ms` into it: the moving drop first, then what it has left, the
 * latest first. `landed` have been reached. It ends exactly on `spots`.
 */
export function pourAt(start: Drop, spots: Spot[], ms: number): { drops: Drop[]; landed: number } {
  const last = spots.length - 1;
  const run = runMs(spots.length);
  /** It carries what is still to be left. */
  const FULL = 1.15;

  if (ms < GATHER) {
    const p = easeInOut(Math.max(0, ms / GATHER));
    const s = spots[0];
    const ball = { key: 'pour', x: s.x, y: s.y, r: s.r * FULL, stretch: 0, color: s.color };
    return { drops: [{ ...mix(start, ball, p), color: mixHex(start.color, ball.color, p) }], landed: 0 };
  }

  const p = Math.min(1, (ms - GATHER) / run);
  const at = p * last;
  const i = Math.min(last, Math.floor(at));
  const slip = smooth(at - i);
  const a = spots[i];
  const b = spots[Math.min(last, i + 1)];
  const m = (u: number, v: number) => u + (v - u) * slip;
  const drops: Drop[] = [{ key: 'pour', x: m(a.x, b.x), y: m(a.y, b.y), r: m(a.r, b.r) * (FULL + (1 - FULL) * p), stretch: 0, color: mixHex(a.color, b.color, slip) }];

  for (let n = slip > 0 ? i : i - 1; n >= 0; n--) {
    const s = spots[n];
    const age = Math.min(1, (ms - GATHER - (n / last) * run) / SWELL);
    drops.push({ key: `pour${n}`, x: s.x, y: s.y, r: s.r * (0.8 + 0.2 * swell(age)), color: s.color, stretch: 0, cling: CLING });
  }
  return { drops, landed: i + 1 };
}
