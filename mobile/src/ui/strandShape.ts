import { Circle } from './metaball';
import { Blob, BlobRules, easeInOut } from './motion';

/**
 * Where a strand's drops sit, bud from and go back to.
 *
 * A strand is one drop wide, so `x` is free. Here it carries how firmly a drop
 * holds on to the one under it, from 0 (apart) to 1 (fused), and so travels
 * with everything else.
 */

/** The foot of the list, moved like a drop so that what is below keeps step. */
export const END = 'strand-end';

/** A drop on its way out of, or into, another is a hair smaller, and so lies under it. */
const TUCKED = 0.96;

/** Less than nothing, so a drop from above stays unseen until the one falling to it (see fallAt) has landed. */
const LANDS = -2.3;

type Row = { key: string; color: string; joined?: boolean };

export function restBlobs(rows: Row[], heights: Record<string, number>, r: number, minHeight: number): Blob[] {
  // Until a new row is measured, a one-line row beside it is the best guess.
  const known = rows.flatMap((row) => heights[row.key] ?? []);
  const guess = known.length ? Math.min(...known) : minHeight;
  let y = 0;
  const dots = rows.map((row) => {
    const h = heights[row.key] ?? guess;
    const dot = { key: row.key, color: row.color, x: row.joined ? 1 : 0, y: y + h / 2, r };
    y += h;
    return dot;
  });
  return [...dots, { key: END, color: 'none', x: 0, y, r: 0 }];
}

/** The closest drop in `list` that is also in `others`, looking up before down. */
function neighbour(list: Blob[], index: number, others: Blob[]): { blob: Blob; above: boolean } | null {
  const find = (b: Blob) => (b.key === END ? undefined : others.find((o) => o.key === b.key));
  for (let i = index - 1; i >= 0; i--) {
    const blob = find(list[i]);
    if (blob) return { blob, above: true };
  }
  for (let i = index + 1; i < list.length; i++) {
    const blob = find(list[i]);
    if (blob) return { blob, above: false };
  }
  return null;
}

/** Tucked into a neighbour. Under one, it takes over that one's hold on the rest, so the strand never breaks between them. */
function tuck(b: Blob, near: ReturnType<typeof neighbour>): Partial<Circle> {
  if (!near) return {};
  return { x: near.above ? near.blob.x : b.x, y: near.blob.y, r: near.blob.r * TUCKED };
}

export function strandRules(drawn: () => Blob[], rest: Blob[], r: number, fromAbove: boolean): Required<BlobRules> {
  return {
    enter: (b, i, next) => (fromAbove && i === 0 ? { x: 0, y: 0, r: LANDS * r } : tuck(b, neighbour(next, i, drawn()))),
    leave: (b, i, prev) => tuck(b, neighbour(prev, i, rest)),
  };
}

/** The part of a drop a joint holds on to: less of it makes a thinner joint, down to none. */
export const grip = (c: Circle, hold: number): Circle => ({ ...c, r: c.r * hold });

/** The drop an entry line lets go of: out from under its button, then along to the list, `down` below it. */
export function fallAt(p: number, button: { x: number; y: number }, listX: number, down: number): Circle {
  return {
    x: button.x + (listX - button.x) * easeInOut(p),
    y: button.y + down * (1 - (1 - p) ** 2),
    r: (12 - 3 * p) * Math.min(1, (1 - p) * 4),
  };
}
