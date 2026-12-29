/**
 * The maths behind every drop in the app: circles that merge when they are
 * near and pull apart when they are not. Plain path strings, no filters, so it
 * draws the same on a phone as in a browser.
 */

export type Circle = { x: number; y: number; r: number };
type Point = [number, number];

const at = (c: Circle, angle: number): Point => [c.x + c.r * Math.cos(angle), c.y + c.r * Math.sin(angle)];
const from = (p: Point, angle: number, d: number): Point => [p[0] + d * Math.cos(angle), p[1] + d * Math.sin(angle)];
const s = (p: Point) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
const acos = (v: number) => Math.acos(Math.max(-1, Math.min(1, v)));

export type Stretched = Circle & { stretch?: number };

/**
 * A stretched drop has straight sides above its middle, outside the circle its
 * joint is worked out from. This moves the end of a side out onto them, with
 * its handle along the edge, or the drop would stick out as a corner.
 */
function hug({ x, y, r, stretch = 0 }: Stretched, p: Point, h: Point): [Point, Point] {
  if (!stretch || p[1] >= y) return [p, h];
  const side = p[0] < x ? -1 : 1;
  const dy = Math.min(r, Math.max(0, y - stretch - p[1]));
  const dx = Math.sqrt(r * r - dy * dy);
  const len = Math.hypot(h[0] - p[0], h[1] - p[1]) * (h[1] < p[1] ? 1 : -1);
  const on: Point = [x + side * dx, p[1]];
  return [on, [on[0] - (side * dy * len) / r, on[1] - (dx * len) / r]];
}

export type Joint = { p1: Point; p2: Point; p3: Point; p4: Point; h1: Point; h2: Point; h3: Point; h4: Point };

/**
 * Where two circles join: two points on each, and the curve handles between
 * them. Null when they are too far apart to touch, or one is inside the other.
 * `reach` holds a joint open at a distance that would otherwise break it.
 * `cling` is how wide the gap may get before one that thins out lets go.
 */
export function joint(a: Stretched, b: Stretched, reach?: number, cling = 1.4 * Math.min(a.r, b.r)): Joint | null {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const sum = a.r + b.r;
  const max = reach ?? sum + cling;
  if (Math.min(a.r, b.r) < 1 || d >= max || d <= Math.abs(a.r - b.r) + 0.5) return null;

  let u1 = 0;
  let u2 = 0;
  if (d < sum) {
    u1 = acos((a.r * a.r + d * d - b.r * b.r) / (2 * a.r * d));
    u2 = acos((b.r * b.r + d * d - a.r * a.r) / (2 * b.r * d));
  }
  // Thins out towards the breaking point, so it lets go instead of vanishing.
  const k = d <= sum ? 1 : reach ? 1.25 : Math.sqrt(1 - (d - sum) / (max - sum));
  const v1 = 0.5 * k * Math.min(1, (3.2 * b.r) / a.r);
  const v2 = 0.5 * k * Math.min(1, (3.2 * a.r) / b.r);
  const g = Math.atan2(b.y - a.y, b.x - a.x);
  const spread = acos((a.r - b.r) / d);

  const a1 = g + u1 + (spread - u1) * v1;
  const a2 = g - u1 - (spread - u1) * v1;
  const a3 = g + Math.PI - u2 - (Math.PI - u2 - spread) * v2;
  const a4 = g - Math.PI + u2 + (Math.PI - u2 - spread) * v2;
  const p1 = at(a, a1);
  const p2 = at(a, a2);
  const p3 = at(b, a3);
  const p4 = at(b, a4);

  // A handle may not reach the middle line, or the two sides would cross.
  const q = Math.hypot(p1[0] - p3[0], p1[1] - p3[1]);
  const handle = (r: number, sin: number, cos: number) => Math.min(r * 1.2, q * 0.42, cos > 0.01 ? (0.62 * r * Math.abs(sin)) / cos : Infinity);
  const ha = handle(a.r, Math.sin(a1 - g), Math.cos(a1 - g));
  const hb = handle(b.r, Math.sin(a3 - g), -Math.cos(a3 - g));
  const turn = Math.PI / 2;
  const [q1, h1] = hug(a, p1, from(p1, a1 - turn, ha));
  const [q2, h2] = hug(a, p2, from(p2, a2 + turn, ha));
  const [q3, h3] = hug(b, p3, from(p3, a3 + turn, hb));
  const [q4, h4] = hug(b, p4, from(p4, a4 - turn, hb));
  return { p1: q1, p2: q2, p3: q3, p4: q4, h1, h2, h3, h4 };
}

export function jointPath(j: Joint): string {
  return `M${s(j.p1)}C${s(j.h1)} ${s(j.h3)} ${s(j.p3)}L${s(j.p4)}C${s(j.h4)} ${s(j.h2)} ${s(j.p2)}Z`;
}

/**
 * How wide each drop's outline is, on a page `width` wide. One that swells to
 * fill the page loses its own on the way, and so does what still hangs on it.
 * It only goes by where they are, so it is the same from one screen to the next.
 */
export function outlines(drops: Circle[], line: number, width: number): number[] {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const shares: number[] = [];
  drops.forEach((d, i) => {
    const own = 1 - clamp((d.r / width - 0.5) / 0.28);
    const front = drops[i - 1];
    const near = front ? clamp(1 - (Math.hypot(d.x - front.x, d.y - front.y) - d.r - front.r) / 40) : 0;
    shares.push(own * (1 - near * (1 - (shares[i - 1] ?? 1))));
  });
  return drops.map((d, i) => line * shares[i] * Math.min(1, d.r / 12));
}

/** How wide a joint's outline is: thinner with the joint, so that it lets go with it. */
export function neckLine(j: Joint, line: number): number {
  const across = Math.min(Math.hypot(j.p1[0] - j.p2[0], j.p1[1] - j.p2[1]), Math.hypot(j.p3[0] - j.p4[0], j.p3[1] - j.p4[1]));
  return line * Math.min(1, across / (6 * line || 1));
}

/** The two ends of a joint, for running one colour into the next. */
export function jointEnds(j: Joint) {
  return { x1: (j.p1[0] + j.p2[0]) / 2, y1: (j.p1[1] + j.p2[1]) / 2, x2: (j.p3[0] + j.p4[0]) / 2, y2: (j.p3[1] + j.p4[1]) / 2 };
}

/**
 * Where one colour runs into the next between two drops: from the edge of `a`
 * that faces `b`, over the gap. Close together there is hardly a gap, and the
 * change would be a line across the joint, so then it goes on into `b`, which
 * has to be filled with it too. Its far side always keeps its own colour, and
 * so does the side where the `next` one holds on to it: what joins those two
 * starts in one colour, and would show an edge against a change. `held` is how
 * far it holds on, from 0 to 1.
 */
export function blendEnds(a: Circle, b: Circle, next?: Circle, held = 1) {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  const gap = d - a.r - b.r;
  let length = Math.max(1, gap, Math.min(1.3 * Math.min(a.r, b.r), 0.75 * (d + b.r - a.r)));
  if (next) {
    const n = Math.hypot(next.x - b.x, next.y - b.y) || 1;
    const turn = acos(-(ux * (next.x - b.x) + uy * (next.y - b.y)) / n);
    const short = Math.min(length, Math.max(1, gap + b.r * (1 - Math.cos(Math.max(0, turn - 0.35)))));
    length += (short - length) * held;
  }
  const [x1, y1] = [a.x + ux * a.r, a.y + uy * a.r];
  return { x1, y1, x2: x1 + ux * length, y2: y1 + uy * length };
}

/** A circle, pulled upwards by `stretch` when what it holds needs more room. */
export function dropPath({ x, y, r }: Circle, stretch = 0): string {
  const n = (v: number) => v.toFixed(2);
  // In quarters: a half circle in one arc jumps by pixels when rounding makes it a hair too narrow.
  const to = (px: number, py: number) => `A${n(r)} ${n(r)} 0 0 1 ${n(px)} ${n(py)}`;
  const top = y - stretch;
  return `M${n(x - r)} ${n(top)}${to(x, top - r)}${to(x + r, top)}V${n(y)}${to(x, y + r)}${to(x - r, y)}Z`;
}

/** A pill whose right end has swollen into a round button at `bx`. */
export function pillPath({ left, right, cy, r, bx, br }: { left: number; right: number; cy: number; r: number; bx: number; br: number }): string {
  const j = joint({ x: right, y: cy, r }, { x: bx, y: cy, r: br }, r + br + 40);
  const x0 = left + r;
  if (!j) return `M${x0} ${cy - r}H${bx}A${r} ${r} 0 0 1 ${bx} ${cy + r}H${x0}A${r} ${r} 0 0 1 ${x0} ${cy - r}Z`;
  return (
    `M${x0} ${cy - r}H${right}A${r} ${r} 0 0 1 ${s(j.p2)}C${s(j.h2)} ${s(j.h4)} ${s(j.p4)}A${br} ${br} 0 1 1 ${s(j.p3)}` +
    `C${s(j.h3)} ${s(j.h1)} ${s(j.p1)}A${r} ${r} 0 0 1 ${right} ${cy + r}H${x0}A${r} ${r} 0 0 1 ${x0} ${cy - r}Z`
  );
}

/** The curve along the bottom of a full-width field of colour: a circle too big for the screen. */
export function domeRadius(width: number): number {
  const sag = Math.min(72, width * 0.165);
  return ((width / 2) ** 2 + sag * sag) / (2 * sag);
}

/* ------------------------------------------------------------ the day */

/** `x` is measured from the middle of the screen, so it holds at any width. */
export type Drop = Circle & {
  key: string;
  color: string;
  stretch: number;
  /** How wide the gap to the drop before it in the list may get before it lets go. */
  cling?: number;
};

/** Drops drawn under the first one. Past that the headline does the counting. */
export const TAIL = 4;
const TAIL_AT = [
  [-25, 38, 31],
  [19, 95, 26],
  [-7, 147, 21],
  [19, 190, 16],
];
/** The tail may grow this much where the page has room for it. */
export const TAIL_MOST = 1.45;
/** How far a full tail hangs below the big drop, at full size. */
export const TAIL_DEPTH = 206;

type Named = { key: string; color: string };

/** Today: one big drop filling `height` from `top`, the rest hanging from it. */
export function hanging(items: Named[], { top, height, r, scale }: { top: number; height: number; r: number; scale: number }): Drop[] {
  const bottom = top + height;
  return items.slice(0, TAIL + 1).map((it, i) => {
    if (!i) return { ...it, x: 0, y: bottom - r, r, stretch: height - 2 * r };
    const [x, y, tr] = TAIL_AT[i - 1];
    return { ...it, x: x * scale, y: bottom + y * scale, r: tr * scale, stretch: 0 };
  });
}

/** Practice: the first drop fills the top of the screen and the next one shows under it. */
export function swollen(items: Named[], { width, bottom }: { width: number; bottom: number }): Drop[] {
  const r = domeRadius(width);
  return items.slice(0, TAIL + 1).map((it, i) => {
    if (!i) return { ...it, x: 0, y: bottom - r, r, stretch: Math.max(0, bottom - r) };
    return i === 1 ? { ...it, x: 0, y: bottom + 14, r: 27, stretch: 0 } : { ...it, x: 0, y: bottom - 40, r: 8, stretch: 0 };
  });
}

/**
 * Pairs what is drawn with what should be. A finished drop floats off the top,
 * one that is taken back comes down again, and new ones grow where they belong.
 */
export function pair(before: Drop[], after: Drop[]): { from: Drop; to: Drop }[] {
  const above = (d: Drop): Drop => ({ ...d, y: -d.r * 1.6, stretch: 0 });
  const gone = before
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => !after.some((x) => x.key === d.key))
    .map(({ d, i }) => ({ from: d, to: i === 0 ? above(d) : { ...d, r: 0 } }));
  return [
    ...gone,
    ...after.map((to, i) => ({ from: before.find((d) => d.key === to.key) ?? (i === 0 ? above(to) : { ...to, r: 0 }), to })),
  ];
}

export function mix(from: Drop, to: Drop, e: number): Drop {
  const m = (a: number, b: number) => a + (b - a) * e;
  return { key: to.key, color: to.color, x: m(from.x, to.x), y: m(from.y, to.y), r: Math.max(0, m(from.r, to.r)), stretch: m(from.stretch, to.stretch) };
}

/** How wide a word is against its size: Poppins semibold, a little on the safe side. */
export const wide = (word: string) =>
  [...word].reduce((sum, c) => sum + (/[mwMW@%]/.test(c) ? 1 : /[iljI.,:;'|!()]/.test(c) ? 0.32 : /[frt-]/.test(c) ? 0.46 : /[A-Z]/.test(c) ? 0.78 : 0.68), 0);

/** The largest type, up to `base`, at which the longest word still fits on one line of `width`. */
export function fitWord(text: string, base: number, width: number): number {
  // By its letters, not only their number: "Programming" is far wider than "Relativity".
  const longest = Math.max(1, ...text.split(/\s+/).map((w) => Math.max(w.length * 0.62, wide(w))));
  return Math.max(12, Math.min(base, Math.floor(width / longest)));
}

/* ------------------------------------------------------------- subjects */

/** The outlines (see LINE) take 9 of it, and the rest is what is seen between them. */
const GAP = 18;

/**
 * Subjects as circles, bigger the more topics they hold. Each one goes in turn
 * to the highest place it fits, so an old subject never moves for a new one.
 */
export function packSubjects(subjects: { name: string; topics: number }[], width: number): { circles: Circle[]; height: number } {
  const unit = Math.min(1.15, width / 342);
  const most = Math.max(8, ...subjects.map((x) => x.topics));
  const circles: Circle[] = [];
  subjects.forEach(({ name, topics }, i) => {
    const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
    // Never smaller than its longest word, never wider than two thirds of the row.
    const size = Math.max(54 + 62 * Math.sqrt(topics / most), longest * 5.2 + 16);
    const r = Math.min(size * unit, width * 0.34);
    circles.push(placeUnder(circles, r, width, i % 2 === 1));
  });
  return { circles, height: Math.max(0, ...circles.map((c) => c.y + c.r)) };
}

/**
 * A place for the small circle that comes after them all: the highest hollow
 * under two others, as far from the one as from the other. Hanging from only
 * one, or pushed against the side, it looks left over.
 */
export function placeBetween(circles: Circle[], r: number, width: number): Circle {
  let best: Circle | null = null;
  circles.forEach((a, i) =>
    circles.slice(i + 1).forEach((b) => {
      const [p, q] = a.x <= b.x ? [a, b] : [b, a];
      const [rp, rq] = [p.r + r + GAP, q.r + r + GAP];
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d >= rp + rq) return;
      const along = (d * d + rp * rp - rq * rq) / (2 * d);
      const off = Math.sqrt(Math.max(0, rp * rp - along * along));
      const [ux, uy] = [(q.x - p.x) / d, (q.y - p.y) / d];
      const c = { x: p.x + ux * along - uy * off, y: p.y + uy * along + ux * off, r };
      // Held from both sides, or it is under one of them and only touched by the other.
      const held = c.x > p.x && c.x < q.x;
      const free = c.x >= r && c.x <= width - r && c.y >= r && circles.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > o.r + r + GAP - 0.01);
      if (held && free && (!best || c.y < best.y)) best = c;
    }),
  );
  if (best) return best;
  // Beside the last one, level with it, or under it where there is no room.
  const last = circles[circles.length - 1];
  const beside = last && [last.x + last.r + GAP + r, last.x - last.r - GAP - r].find((x) => x >= r && x <= width - r && circles.every((o) => Math.hypot(o.x - x, o.y - last.y) > o.r + r + GAP - 0.01));
  return beside === undefined ? placeUnder(circles, r, width, circles.length % 2 === 1) : { x: beside, y: last.y, r };
}

/** The highest free place for one more circle, looked for from the left or the right. */
export function placeUnder(circles: Circle[], r: number, width: number, fromRight: boolean): Circle {
  let best: Circle | null = null;
  const steps = 24;
  for (let n = 0; n <= steps; n++) {
    const t = fromRight ? 1 - n / steps : n / steps;
    const x = r + (width - 2 * r) * t;
    const y = circles.reduce((low, c) => {
      const reach = c.r + r + GAP;
      const dx = Math.abs(c.x - x);
      return dx < reach ? Math.max(low, c.y + Math.sqrt(reach * reach - dx * dx)) : low;
    }, r);
    if (!best || y < best.y - 0.5) best = { x, y, r };
  }
  return best!;
}
