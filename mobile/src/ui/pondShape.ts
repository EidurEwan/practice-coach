import { Circle, wide } from './metaball';
import { give, Grab, spring, Swing } from './sway';

/**
 * The finished day: one drop for each thing done, bigger the longer it stays
 * away. Where they go, how big they are and how they give when one is pushed.
 */

export type PondItem = {
  title: string;
  /** Days until it is back. Null for something that is finished for good. */
  days: number | null;
  /** Lines of small print under the title. */
  notes: number;
};
export type Placed = Circle & { size: number; width: number };

/** Room for two outlines (see LINE) and a little between them. */
const GAP = 10;
const NOTE = 19;
const LARGEST = 18;
const SMALLEST = 12.5;
const SPACE = 0.28;

/** How the title sits in a drop: the largest type that fits, and the width it has. Null when it does not. */
export function wordsIn(title: string, r: number, notes: number): { size: number; width: number } | null {
  const words = title.split(/\s+/).filter(Boolean).map(wide);
  for (let size = LARGEST; size >= SMALLEST; size -= 0.5) {
    for (let lines = 1; lines <= 4; lines++) {
      const half = (lines * size * 1.2 + notes * NOTE) / 2;
      if (half >= r * 0.86) break;
      // Not at the very corner of the text: first and last lines are seldom full.
      const width = 2 * Math.sqrt(r * r - (half * 0.86) ** 2) - 12;
      const fits = width / size;
      let used = 1;
      let row = 0;
      let ok = true;
      for (const w of words) {
        if (w > fits) ok = false;
        if (row && row + SPACE + w > fits) {
          used += 1;
          row = w;
        } else row += (row ? SPACE : 0) + w;
      }
      if (ok && used <= lines) return { size, width };
    }
  }
  return null;
}

/** A day is small, two months or more is as big as it gets. */
export const baseRadius = (days: number | null) => (days === null ? 46 : 42 + 30 * Math.min(1, Math.log2(1 + Math.max(0, days)) / 6));

/**
 * One stream, winding down the page in the order things come back: each holds
 * on to the one before it, and lies as far to its other side as there is room.
 */
function wind(radii: number[], width: number): { circles: Circle[]; height: number } {
  const circles: Circle[] = [];
  radii.forEach((r, i) => {
    if (!i) return void circles.push({ x: r, y: r, r });
    const from = circles[i - 1];
    const reach = from.r + r + GAP;
    let best: Circle | null = null;
    let most = -Infinity;
    // Beside it first, then further and further under it, then the other way.
    for (let n = 0; n <= 72 && most < 0; n++) {
      const aside = (i % 2 ? 1 : -1) * reach * 0.94 * (1 - n / 36);
      const x = Math.min(width - r, Math.max(r, from.x + aside));
      const c = { x, y: from.y + Math.sqrt(reach * reach - (x - from.x) ** 2), r };
      const free = Math.min(1e9, ...circles.slice(0, -1).map((o) => Math.hypot(c.x - o.x, c.y - o.y) - o.r - r - GAP));
      if (free > most) {
        best = c;
        most = free;
      }
    }
    circles.push(best!);
  });
  const left = Math.min(...circles.map((c) => c.x - c.r));
  const right = Math.max(...circles.map((c) => c.x + c.r));
  const top = Math.min(...circles.map((c) => c.y - c.r));
  const placed = circles.map((c) => ({ ...c, x: c.x + (width - left - right) / 2, y: c.y - top }));
  return { circles: placed, height: Math.max(0, ...placed.map((c) => c.y + c.r)) };
}

/** As big as fits in `room`, and never so small that the words would not. Then the page scrolls. */
export function packPond(items: PondItem[], width: number, room: number): { drops: Placed[]; height: number } {
  const most = width / 2;
  let out: { drops: Placed[]; height: number } = { drops: [], height: 0 };
  for (let unit = 1.5; unit >= 0.89; unit -= 0.05) {
    const words: { size: number; width: number }[] = [];
    const radii = items.map((it) => {
      let r = Math.min(most, baseRadius(it.days) * unit);
      let w = wordsIn(it.title, r, it.notes);
      while (!w && r < most) w = wordsIn(it.title, (r = Math.min(most, r + 2)), it.notes);
      words.push(w ?? { size: SMALLEST, width: r * 1.5 });
      return r;
    });
    const { circles, height } = wind(radii, width);
    out = { drops: circles.map((c, i) => ({ ...c, ...words[i] })), height };
    if (height <= room) break;
  }
  return out;
}

/** `seconds` later, with one of them on the finger: it shoves the ones it runs into. */
export function shove(circles: Circle[], from: Swing[], grab: Grab | null, seconds: number): Swing[] {
  return spring(from, seconds, (i, now) => {
    if (!grab) return { x: 0, y: 0 };
    if (grab.index === i) return { x: grab.x, y: grab.y, tight: true };
    const [c, h, o] = [circles[i], circles[grab.index], now[grab.index]];
    const [dx, dy] = [c.x - h.x - o.x, c.y - h.y - o.y];
    const d = Math.hypot(dx, dy) || 1;
    const over = Math.max(0, c.r + h.r + GAP - d) * 0.8;
    return { x: (dx / d) * over, y: (dy / d) * over };
  });
}

/** How far a drop follows a finger here. */
export const follow = (dx: number, dy: number) => give(dx, dy, 90);
