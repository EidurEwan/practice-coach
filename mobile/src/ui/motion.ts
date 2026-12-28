import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTheme } from '../theme/theme';
import { motion } from '../theme/tokens';
import { Circle } from './metaball';

/**
 * How drops move, everywhere but the day's own scene (see DropScene). Shapes
 * are redrawn on every frame, because a joint has to thin, break and form as
 * its two ends move. Nothing here runs on its own: a movement answers a tap or
 * shows what changed, a first render is simply there, and reduced motion jumps.
 */

export type Blob = Circle & { key: string; color: string };

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Arrives a touch too far and settles back, the way a drop does. */
export const wobble = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** Shoots past its place, comes back a little short of it, and rests. For the opening only. */
export const bounce = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) * Math.exp(-3.6 * t) * Math.cos(2.2 * Math.PI * t));

type Pair = { from: Blob; to: Blob; leaving: boolean };
export type BlobRules = {
  /** Where a new blob starts. By default at its own place, with no size. */
  enter?: (b: Blob, index: number, next: Blob[]) => Partial<Circle>;
  /** Where one that is gone ends. By default at its own place, with no size. */
  leave?: (b: Blob, index: number, prev: Blob[]) => Partial<Circle>;
};

/** Matches what is drawn with what should be. One that leaves keeps its place in the order until it is gone. */
export function pairBlobs(prev: Blob[], next: Blob[], rules: BlobRules = {}): Pair[] {
  const out: Pair[] = next.map((to, i) => ({
    from: prev.find((b) => b.key === to.key) ?? { ...to, r: 0, ...rules.enter?.(to, i, next) },
    to,
    leaving: false,
  }));
  prev.forEach((from, i) => {
    if (next.some((b) => b.key === from.key)) return;
    const before = i ? out.findIndex((p) => p.to.key === prev[i - 1].key) : -1;
    out.splice(before + 1, 0, { from, to: { ...from, r: 0, ...rules.leave?.(from, i, prev) }, leaving: true });
  });
  return out;
}

export function mixBlob({ from, to }: Pair, e: number): Blob {
  const m = (a: number, b: number) => a + (b - a) * e;
  return { key: to.key, color: to.color, x: m(from.x, to.x), y: m(from.y, to.y), r: Math.max(0, m(from.r, to.r)) };
}

/**
 * Blobs that travel to wherever `target` puts them. They move when `on`
 * changes; any other change is a new measurement, which they follow at once.
 * The list still holds the ones on their way out, in order.
 */
export function useBlobs(target: Blob[], on: string, { ms = motion.blob, ease = easeInOut, ...rules }: BlobRules & { ms?: number; ease?: (t: number) => number } = {}): Blob[] {
  const { reduceMotion } = useTheme();
  const [shown, setShown] = useState(target);
  const now = useRef(target);
  const seen = useRef(on);
  const run = useRef<{ pairs: Pair[]; at: number } | null>(null);
  const frame = useRef(0);
  const shape = target.map((b) => `${b.key} ${b.color} ${b.x.toFixed(2)} ${b.y.toFixed(2)} ${b.r.toFixed(2)}`).join('\n');

  const draw = (next: Blob[]) => {
    now.current = next;
    setShown(next);
  };

  useLayoutEffect(() => {
    const moved = seen.current !== on;
    seen.current = on;
    if (!moved && run.current) {
      run.current.pairs = run.current.pairs.map((p) => (p.leaving ? p : { ...p, to: target.find((b) => b.key === p.to.key) ?? p.to }));
      return;
    }
    cancelAnimationFrame(frame.current);
    run.current = null;
    if (!moved || reduceMotion) return draw(target);
    run.current = { pairs: pairBlobs(now.current, target, rules), at: Date.now() };
    const step = () => {
      const r = run.current;
      if (!r) return;
      const p = Math.min(1, (Date.now() - r.at) / ms);
      if (p < 1) {
        draw(r.pairs.map((x) => mixBlob(x, ease(p))));
        frame.current = requestAnimationFrame(step);
      } else {
        run.current = null;
        draw(r.pairs.filter((x) => !x.leaving).map((x) => x.to));
      }
    };
    step();
    // `shape` stands for `target`; the rules are read when a movement starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, shape, reduceMotion]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return shown;
}

/**
 * How far each of `on` has faded in, 0 to 1. It takes its time however quickly
 * that changes. What is there when a drawing first has any is simply there.
 */
export function useFades(on: Record<string, boolean>, ms: number = motion.blob): Record<string, number> {
  const { reduceMotion } = useTheme();
  const full = () => Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v ? 1 : 0]));
  const [shown, setShown] = useState(full);
  const now = useRef(shown);
  const signature = JSON.stringify(on);
  useLayoutEffect(() => {
    const draw = (next: Record<string, number>) => {
      now.current = next;
      setShown(next);
    };
    if (reduceMotion || !Object.keys(now.current).length) return draw(full());
    let at = Date.now();
    let frame = 0;
    const step = () => {
      const by = (Date.now() - at) / ms;
      at = Date.now();
      let busy = false;
      const next = Object.fromEntries(
        Object.entries(on).map(([k, v]) => {
          const was = now.current[k] ?? 0;
          const is = v ? Math.min(1, was + by) : Math.max(0, was - by);
          if (is !== (v ? 1 : 0)) busy = true;
          return [k, is];
        }),
      );
      draw(next);
      if (busy) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
    // `signature` stands for `on`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, reduceMotion, ms]);
  return shown;
}

/** One number that travels to `target`, from wherever it is when that changes. */
export function useTween(target: number, ms: number = motion.blob, ease: (t: number) => number = easeInOut): number {
  const { reduceMotion } = useTheme();
  const [shown, setShown] = useState(target);
  const now = useRef(target);
  useLayoutEffect(() => {
    const set = (v: number) => {
      now.current = v;
      setShown(v);
    };
    const from = now.current;
    if (from === target) return;
    if (reduceMotion) return set(target);
    const at = Date.now();
    let frame = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - at) / ms);
      set(p < 1 ? from + (target - from) * ease(p) : target);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, reduceMotion]);
  return shown;
}
