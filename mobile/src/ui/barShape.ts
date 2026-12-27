import { Circle, joint, Joint } from './metaball';

/** Outlines for the bottom bar and the sheet that rises over it. */

const n = (v: number) => v.toFixed(2);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The bar's drop: its middle line, its half height, how far in it starts, and the size of its round end. */
export const BAR = { cy: 42, r: 30, left: 16, end: 34 } as const;

export function barLayout(width: number) {
  // A narrow phone gives up some of the waist, so the labels keep their room.
  const waist = Math.max(76, Math.min(96, width - 294));
  const add = width - 54;
  return { waist, add, cell: (add - waist + 16 - 22) / 3 };
}

/** The bar without its round end, while that is somewhere else. `right` is the middle of its last curve. */
export function barPath(right: number): string {
  const { left, cy, r } = BAR;
  const arc = `A${r} ${r} 0 0 1`;
  return `M${left + r} ${cy - r}H${n(right)}${arc} ${n(right + r)} ${cy}${arc} ${n(right)} ${cy + r}H${left + r}${arc} ${left} ${cy}${arc} ${left + r} ${cy - r}Z`;
}

/** How much further than at rest the round end can go before its neck breaks. */
const REACH = 90;

/**
 * The neck between the bar and its round end, once that is on its way. At
 * `rest` apart it is the one pillPath draws; further off it thins until it
 * lets go. Null when there is none. `sink` is how far the bar itself is out of sight.
 */
export function barNeck({ right, drop, rest, sink }: { right: number; drop: Circle; rest: number; sink: number }): Joint | null {
  const a = { x: right, y: BAR.cy, r: BAR.r };
  const far = Math.hypot(drop.x - a.x, drop.y - a.y) - rest;
  const hold = Math.sqrt(clamp(1 - far / REACH)) * (1 - sink * sink);
  const full = hold > 0.02 ? joint(a, drop, Infinity) : null;
  if (!full) return null;

  const g = Math.atan2(drop.y - a.y, drop.x - a.x);
  /** One corner: `d` is its side of the middle line, `out` the way from this circle to the other. */
  const corner = (c: Circle, p: number[], h: number[], out: number, d: 1 | -1) => {
    const turn = Math.atan2(p[1] - c.y, p[0] - c.x) - out;
    let off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * hold;
    // Past the bar's own curve it would come out of the flat edge as a corner.
    if (c === a) off = Math.max(0, Math.min(off, Math.PI / 2 - d * out));
    const angle = out + d * off;
    const cos = Math.cos(off);
    // Short of the middle line, or the two sides would cross.
    const len = Math.min(Math.hypot(h[0] - p[0], h[1] - p[1]), cos > 0.01 ? (0.62 * c.r * Math.sin(off)) / cos : Infinity);
    const at: [number, number] = [c.x + c.r * Math.cos(angle), c.y + c.r * Math.sin(angle)];
    const handle: [number, number] = [at[0] + d * len * Math.sin(angle), at[1] - d * len * Math.cos(angle)];
    return [at, handle] as const;
  };
  const [p1, h1] = corner(a, full.p1, full.h1, g, 1);
  const [p2, h2] = corner(a, full.p2, full.h2, g, -1);
  const [p3, h3] = corner(drop, full.p3, full.h3, g + Math.PI, -1);
  const [p4, h4] = corner(drop, full.p4, full.h4, g + Math.PI, 1);
  return { p1, p2, p3, p4, h1, h2, h3, h4 };
}

/**
 * The highlight on its way between tabs. `left` and `right` are its outer
 * edges; past `rest`, its own width, it gets thinner and draws in at the middle.
 */
export function glidePath({ left, right, cy, r, rest }: { left: number; right: number; cy: number; r: number; rest: number }): string {
  const pull = Math.max(0, (right - left) / rest - 1);
  const end = r * (1 - 0.16 * Math.min(1, pull));
  const waist = end * (1 - 0.6 * Math.min(1, pull));
  const a = left + end;
  const b = right - end;
  const mid = (a + b) / 2;
  const q = (b - a) / 4;
  // Each end in quarters, or rounding makes it tremble (see dropPath).
  const arc = `A${n(end)} ${n(end)} 0 0 1`;
  return (
    `M${n(a)} ${n(cy - end)}C${n(a + q)} ${n(cy - end)} ${n(mid - q)} ${n(cy - waist)} ${n(mid)} ${n(cy - waist)}` +
    `C${n(mid + q)} ${n(cy - waist)} ${n(b - q)} ${n(cy - end)} ${n(b)} ${n(cy - end)}${arc} ${n(right)} ${n(cy)}${arc} ${n(b)} ${n(cy + end)}` +
    `C${n(b - q)} ${n(cy + end)} ${n(mid + q)} ${n(cy + waist)} ${n(mid)} ${n(cy + waist)}` +
    `C${n(mid - q)} ${n(cy + waist)} ${n(a + q)} ${n(cy + end)} ${n(a)} ${n(cy + end)}${arc} ${n(left)} ${n(cy)}${arc} ${n(a)} ${n(cy - end)}Z`
  );
}

/** A sheet's top edge pushed up by `rise` in the middle, flat again where its corners start. `base` is where it lies at rest. */
export function surfacePath({ width, corner, base, rise }: { width: number; corner: number; base: number; rise: number }): string {
  const mid = width / 2;
  const q = (mid - corner) / 2;
  return (
    `M${n(corner)} ${n(base)}C${n(corner + q)} ${n(base)} ${n(mid - q)} ${n(base - rise)} ${n(mid)} ${n(base - rise)}` +
    `C${n(mid + q)} ${n(base - rise)} ${n(width - corner - q)} ${n(base)} ${n(width - corner)} ${n(base)}Z`
  );
}

/** How far a sheet follows a finger that has moved `dy`: all the way down, and not up. */
export const pulled = (dy: number) => Math.max(0, dy);

/** Whether a sheet let go of goes down for good: pulled far enough, or thrown (`vy` in pixels a millisecond). */
export function letsGo(dy: number, vy: number, height: number): boolean {
  if (dy <= 0 || vy < -0.2) return false;
  return vy > 0.5 || dy > Math.min(140, height * 0.35);
}
