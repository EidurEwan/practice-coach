import { Circle, Joint, joint, jointPath } from './metaball';

/** Where the beads under a practice question sit, and how they lean on each other. */

export type Bead = Circle & { key: string };
/** How far each bead is pressed: 1 is held down, 0 at rest, below 0 drawn in. */
export type Lean = Record<string, number>;

/** Left to right across a phone 390 wide: the middle of each bead and its size. */
const ROWS: Record<2 | 4, [string, number, number][]> = {
  4: [
    ['a', 59, 37],
    ['b', 136.5, 40.5],
    ['c', 221.5, 44.5],
    ['d', 315.5, 49.5],
  ],
  2: [
    ['a', 122, 66],
    ['d', 262, 72],
  ],
};

/** In a row of two, `a` holds `b` and `d` holds `c`. Splitting lets them out, merging takes them back. */
export const HOLDER: Record<string, string> = { b: 'a', c: 'd' };

const SWELL = 0.07;
const GIVE = 0.04;
/** Space around the beads for one that swells. */
const SPARE = 8;

function size(count: 2 | 4, k: number) {
  const row = ROWS[count];
  const [, x0, r0] = row[0];
  const [, x1, r1] = row[row.length - 1];
  return { left: x0 - r0, width: (x1 + r1 - x0 + r0) * k, height: 2 * r1 * k };
}

export type Room = { side: number; top: number; bottom: number };

/** `room` is what the other row needs around this one while beads travel between the two. */
export function beadRow(count: 2 | 4, k: number): { beads: Bead[]; width: number; height: number; room: Room } {
  const { left, width, height } = size(count, k);
  const other = size(count === 4 ? 2 : 4, k);
  return {
    beads: ROWS[count].map(([key, x, r]) => ({ key, x: (x - left) * k, y: height / 2, r: r * k })),
    width,
    height,
    room: { side: Math.max(0, (other.width - width) / 2) + SPARE, top: SPARE, bottom: Math.max(0, other.height - height) + SPARE },
  };
}

/** A pressed bead swells, and the ones beside it shrink towards it, which thickens the necks between them. */
export function leanBeads<B extends Bead>(beads: B[], lean: Lean): B[] {
  const of = (i: number) => (beads[i] && lean[beads[i].key]) || 0;
  return beads.map((b, i) => ({
    ...b,
    x: b.x + b.r * GIVE * (of(i + 1) - of(i - 1)),
    r: b.r * (1 + SWELL * of(i) - GIVE * (of(i - 1) + of(i + 1))),
  }));
}

/** An answer taken in: up, a little under, and back to rest. */
export const gulp = (p: number) => Math.sin(2 * Math.PI * p) * (1 - p);

/* ----------------------------------------------------------- setup's steps */

/** The first dot, the second one filling and moving in as `p` goes from 0 to 1, and the neck between them. */
export function stepDots(p: number): { first: Circle; second: Circle; neck: string | null } {
  const first = { x: 9, y: 9, r: 9 };
  const second = { x: 35 - 2 * p, y: 9, r: 9 * p };
  const thick = Math.max(0, (p - 0.45) / 0.55);
  const j = thick ? joint(first, second, 40) : null;
  return { first, second, neck: j && jointPath(squeeze(j, first.y, thick)) };
}

/** A level joint made thinner, so it can start as a thread. Its ends stay inside their circles. */
function squeeze(j: Joint, y: number, thick: number): Joint {
  const to = ([px, py]: [number, number]): [number, number] => [px, y + (py - y) * thick];
  return { p1: to(j.p1), p2: to(j.p2), p3: to(j.p3), p4: to(j.p4), h1: to(j.h1), h2: to(j.h2), h3: to(j.h3), h4: to(j.h4) };
}
