import { Circle } from './metaball';
import { easeInOut } from './motion';

/**
 * The shapes small controls take on their way from one state to the next. At
 * either end each is exactly what the control looks like at rest.
 */

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The front of a travelling drop sets off at once; the back holds on, then catches up. */
export const ahead = (t: number) => 1 - (1 - clamp(t / 0.75)) ** 3;
export const behind = (t: number) => easeInOut(clamp((t - 0.2) / 0.8));

type Bar = { width: number; height: number; top: number; corner: number };

/** A rounded bar with its front at `a` and its back at `b`: the further apart, the thinner its waist, if it is a long one. */
export function stretchPath(a: number, b: number, { width, height, top, corner }: Bar): string {
  const left = Math.min(a, b);
  const right = Math.max(a, b) + width;
  const bottom = top + height;
  const c = Math.min(corner, height / 2, width / 2);
  // A round one has no flat side to draw in. It would look like a dumbbell, so it only gets longer.
  const waist = 0.22 * height * clamp(Math.abs(a - b) / width) * clamp(width / height - 1);
  const x0 = left + c;
  const x1 = right - c;
  const mid = (x0 + x1) / 2;
  const k = (x1 - x0) / 4;
  const n = (...v: number[]) => v.map((x) => x.toFixed(2)).join(' ');
  const arc = (x: number, y: number) => `A${n(c, c)} 0 0 1 ${n(x, y)}`;
  return (
    `M${n(x0, top)}C${n(x0 + k, top, mid - k, top + waist, mid, top + waist)}C${n(mid + k, top + waist, x1 - k, top, x1, top)}` +
    `${arc(right, top + c)}V${n(bottom - c)}${arc(x1, bottom)}` +
    `C${n(x1 - k, bottom, mid + k, bottom - waist, mid, bottom - waist)}C${n(mid - k, bottom - waist, x0 + k, bottom, x0, bottom)}` +
    `${arc(left, bottom - c)}V${n(top + c)}${arc(x0, top)}Z`
  );
}

/** How much of place `i` in a row a bar between `a` and `b` lies over, from 0 to 1. */
export function covered(i: number, a: number, b: number): number {
  return clamp(Math.min(i, Math.max(a, b)) - Math.max(i, Math.min(a, b)) + 1);
}

/** What is left bare around a fill growing from the middle: round until it is as tall as its box, then wider. */
export function fillInset(p: number, width: number, height: number): { x: number; y: number } {
  const half = (clamp(p) * width) / 2;
  return { x: Math.round(width / 2 - half), y: Math.round(Math.max(0, height / 2 - half)) };
}

/** The two ends of a travelling circle, each smaller the further apart they are. */
export function splitCircle(a: Circle, b: Circle): [Circle, Circle] {
  const size = 1 - 0.2 * clamp(Math.hypot(a.x - b.x, a.y - b.y) / (4 * Math.max(1, a.r, b.r)));
  return [
    { ...a, r: a.r * size },
    { ...b, r: b.r * size },
  ];
}

/** The outline that goes with a colour. */
export const tintOf = (color: string) => mixHex(color, '#ffffff', 0.5);

/** Between two #rrggbb colours. */
export function mixHex(a: string, b: string, p: number): string {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * p).toString(16).padStart(2, '0')).join('')}`;
}
