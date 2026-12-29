import { Circle, domeRadius } from './metaball';

/** The shapes a subject takes: a circle in the list, a dome over its own page. */

export type Shape = Circle & { stretch: number };

/** The dome over a subject's page, its lowest point at `height`. */
export function restDome(width: number, height: number): Shape {
  const r = domeRadius(width);
  return { x: width / 2, y: height - r, r, stretch: Math.max(0, height - r) };
}

export function mixShape(from: Shape, to: Shape, e: number): Shape {
  const m = (a: number, b: number) => a + (b - a) * e;
  return { x: m(from.x, to.x), y: m(from.y, to.y), r: m(from.r, to.r), stretch: m(from.stretch, to.stretch) };
}

/** The same shape, measured from somewhere else. */
export const shift = (s: Shape, dx: number, dy: number): Shape => ({ ...s, x: s.x + dx, y: s.y + dy });

const gapOf = (a: Circle, b: Circle) => Math.hypot(b.x - a.x, b.y - a.y) - a.r - b.r;

export function nearest<T extends Circle>(c: Circle, others: T[]): T | null {
  return others.reduce<T | null>((best, o) => (!best || gapOf(c, o) < gapOf(c, best) ? o : best), null);
}

/** A point well inside `host`, on the side that faces `c`: where a bud starts, or ends. */
export function inside(host: Circle, c: Circle): { x: number; y: number } {
  const d = Math.hypot(c.x - host.x, c.y - host.y) || 1;
  const k = (host.r * 0.5) / d;
  return { x: host.x + (c.x - host.x) * k, y: host.y + (c.y - host.y) * k };
}

/** Subjects rest further apart than this (see packSubjects), and a neck is gone before that. */
const APART = 8;

export type Neck = { d: string; half: number; x1: number; y1: number; x2: number; y2: number };

/**
 * What holds a budding circle to the one it leaves: two hollows, each touching
 * both circles, that deepen as they part until they meet. `joint` would still
 * hold at the distance subjects rest at, and they may not touch there.
 */
export function neck(a: Circle, b: Circle): Neck | null {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const gap = d - a.r - b.r;
  if (Math.min(a.r, b.r) < 1 || gap >= APART || d <= Math.abs(a.r - b.r) + 0.5) return null;
  const hollow = Math.min(26, 0.6 * a.r, 0.6 * b.r) * Math.min(1, 1 - gap / APART);

  // The hollow's centre: `along` the line between the two, and `off` it.
  const ra = a.r + hollow;
  const rb = b.r + hollow;
  const along = (d * d + ra * ra - rb * rb) / (2 * d);
  const off = Math.sqrt(Math.max(0, ra * ra - along * along));
  if (off <= hollow) return null;

  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  // From distances along and off the line to a place on the screen.
  const at = (l: number, o: number) => [a.x + ux * l - uy * o, a.y + uy * l + ux * o];
  const s = (p: number[]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const la = (along * a.r) / ra;
  const oa = (off * a.r) / ra;
  const lb = d + ((along - d) * b.r) / rb;
  const ob = (off * b.r) / rb;
  const R = hollow.toFixed(1);
  const [x1, y1] = at(la, 0);
  const [x2, y2] = at(lb, 0);
  return {
    d: `M${s(at(la, oa))}A${R} ${R} 0 0 1 ${s(at(lb, ob))}L${s(at(lb, -ob))}A${R} ${R} 0 0 1 ${s(at(la, -oa))}Z`,
    half: off - hollow,
    x1,
    y1,
    x2,
    y2,
  };
}
