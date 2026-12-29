import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { motion, NATIVE_DRIVER, ON_HUE } from '../theme/tokens';
import { useDrawId } from './bridge';
import { mixHex, tintOf } from './controlShape';
import { IconMark, IconName } from './icon';
import { blendEnds, Drop, dropPath, joint, jointPath, mix, neckLine, outlines, pair } from './metaball';
import { bounce, useFades } from './motion';
import { LINE, pourAt, pourMs, Spot } from './pourShape';
import { dropAt, give, Grab, settled as isStill, still, swing, Swing, tucked } from './sway';

export { Beads } from './beads';
export { Strand } from './strand';
export type { StrandRow } from './strand';

/**
 * Drops and what joins each to the one before it. The first lies on top of the
 * ones behind it. Where two colours touch, the one behind takes on the other's
 * from that side. That fades in and out, however suddenly they meet.
 *
 * Each has an outline, a light tint of its own colour (see `outlines`). All of it lies behind all of the drops, so what touches has one line around the whole.
 */
export function Art({ drops, id, width, line = LINE }: { drops: Drop[]; id: string; width: number; line?: number }) {
  const lines = outlines(drops, line, width);
  // By the one behind only: when a drop divides, what lies over the last one changes name and not colour.
  const joints = drops.slice(1).map((b, i) => ({ a: drops[i], b, key: b.key, j: joint(drops[i], b, undefined, b.cling) }));
  const fades = useFades(Object.fromEntries(joints.map((p) => [p.key, !!p.j])));
  // The next one shortens a blend only as far as it holds on. In practice it waits behind the first, where it holds nothing.
  const pairs = joints.map((p, i) => ({ ...p, ends: blendEnds(p.a, p.b, drops[i + 2], fades[drops[i + 2]?.key] ?? 0) }));
  /** What each blend starts from: the colour the one in front has there, which may be on its way from another. */
  const starts: string[] = [];
  pairs.forEach(({ a, b, key, ends: e }, i) => {
    let there = a.color;
    if (i) {
      const f = pairs[i - 1].ends;
      const [vx, vy] = [f.x2 - f.x1, f.y2 - f.y1];
      const along = ((e.x1 - f.x1) * vx + (e.y1 - f.y1) * vy) / (vx * vx + vy * vy || 1);
      // Two that still lie over each other have a blend too short to go by, which would jump.
      const real = Math.min(1, Math.hypot(vx, vy) / (0.4 * Math.max(1, a.r)));
      there = mixHex(a.color, mixHex(starts[i - 1], a.color, along), real);
    }
    starts.push(mixHex(b.color, there, fades[key] ?? 0));
  });
  const blended = (i: number) => starts[i] !== pairs[i].b.color;
  const fill = (i: number) => (blended(i) ? `url(#${id}${i})` : pairs[i].b.color);
  const stroke = (i: number) => (blended(i) ? `url(#${id}${i}o)` : tintOf(pairs[i].b.color));
  return (
    <>
      {pairs.map(({ b, key, ends }, i) => (
        <React.Fragment key={key}>
          {blended(i) ? (
            <Defs>
              <LinearGradient id={`${id}${i}`} gradientUnits="userSpaceOnUse" {...ends}>
                <Stop offset="0" stopColor={starts[i]} />
                <Stop offset="1" stopColor={b.color} />
              </LinearGradient>
              <LinearGradient id={`${id}${i}o`} gradientUnits="userSpaceOnUse" {...ends}>
                <Stop offset="0" stopColor={tintOf(starts[i])} />
                <Stop offset="1" stopColor={tintOf(b.color)} />
              </LinearGradient>
            </Defs>
          ) : null}
        </React.Fragment>
      ))}
      {drops
        .map((d, i) => (d.r > 0.5 && lines[i] > 0.02 ? <Path key={`${d.key} o`} d={dropPath(d, d.stretch)} fill="none" stroke={i ? stroke(i - 1) : tintOf(d.color)} strokeWidth={2 * lines[i]} /> : null))
        .reverse()}
      {pairs.map(({ key, j }, i) => {
        const line = Math.min(lines[i], lines[i + 1]);
        return j && line > 0.02 ? <Path key={`${key} neck o`} d={jointPath(j)} fill="none" stroke={stroke(i)} strokeWidth={2 * neckLine(j, line)} strokeLinejoin="round" /> : null;
      })}
      {pairs.map(({ key, j }, i) => (j ? <Path key={key} d={jointPath(j)} fill={fill(i)} /> : null))}
      {drops.map((d, i) => (d.r > 0.5 ? <Path key={d.key} d={dropPath(d, d.stretch)} fill={i ? fill(i - 1) : d.color} /> : null)).reverse()}
    </>
  );
}

/** An icon shows on a drop that is big enough for it, and is gone by the time the drop is so big that words stand in it. */
const iconSeen = (r: number) => Math.max(0, Math.min(1, (r - 13) / 5, (84 - r) / 24));

/**
 * After the splash no icon goes along with the growing. The first drop gets its
 * own with its words, and the others fade in on drops that have come to rest.
 */
export const iconOpens = (index: number, ms: number) => (index ? Math.max(0, Math.min(1, (ms - index * BEHIND - OPEN_MS * 0.55) / 260)) : 0);

/* ----------------------------------------------------------------- scene */

/**
 * Today and practice are two screens drawing the same drops. Whatever one was
 * showing when it closed is where the other starts, so the drop swells out of
 * one screen into the next instead of being swapped for another.
 */
let live = 0;
/** `opening` when it is the splash that left them. Those are placed in the window, and the first screen takes a while to be drawn. */
let carried: { drops: Drop[]; at: number; pours?: boolean; opening?: boolean } | null = null;
/** Whether a scene that has just gone left its drops for the next one. */
const waiting = () => !!carried?.drops.length && Date.now() - carried.at < (carried.opening ? 3000 : 120);
/** Known by its name, because it becomes the first drop of the day whatever that is. */
const OPENING = 'opening';
const OPEN_MS = 1250;
/** Each drop follows the one it hangs from by this much. */
const BEHIND = 70;
/** Grows with a bounce. It overshoots its place by less than its size, or it would jump into the headline. */
function opened(from: Drop, to: Drop, index: number, ms: number): Drop {
  const e = bounce((ms - index * BEHIND) / OPEN_MS);
  const place = mix(from, to, e > 1 ? 1 + (e - 1) * 0.35 : e);
  return { ...place, r: Math.max(0, from.r + (to.r - from.r) * e), color: mixHex(from.color, to.color, Math.min(1, e)) };
}
export function handOver(drop: Drop, pour: boolean) {
  carried = { drops: [{ ...drop, key: OPENING }], at: Date.now(), pours: pour, opening: true };
}
/** For a page that has faded out: its drops went with it, and the next scene must not wait for them. */
export function forgetDrops() {
  carried = null;
}

/** The day is finished: the drop just left behind is to run out over the list of what was done. */
export function letPour() {
  if (carried && waiting()) carried.pours = true;
}
/** Asked by the page that shows that list, as it is first drawn. */
export const pours = () => waiting() && !!carried?.pours;

export type Pour = {
  /** Where the list's own drops are, in the window. Null until they are measured. */
  spots: Spot[] | null;
  onLand: (rows: number) => void;
  /** The list draws its own drops from here on. */
  onEnd: () => void;
};

/** For a scene that can be played with. */
export type Play = {
  /** Takes hold of the drop at a place in the window. False when there is none. */
  grab: (x: number, y: number) => boolean;
  /** How far the finger has gone since. */
  pull: (dx: number, dy: number) => void;
  release: () => void;
};

/** The day's drops pour out once, the first time they are seen. */
let poured = false;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * `asked` is when a tap last changed the words in the drop. A new size right
 * after one is eased into; any other new size is a window or a font settling.
 */
export function DropScene({ drops, width, icons, asked, pour, play, onLead }: { drops: Drop[] | null; width: number; /** What stands on each drop, by its key. */ icons?: Record<string, IconName>; asked?: { readonly current: number }; pour?: Pour | null; play?: React.Ref<Play>; onLead?: (x: number, y: number) => void }) {
  const t = useTheme();
  const id = useDrawId();
  const [shown, setShown] = useState<Drop[]>([]);
  /** How long the first screen has been growing out of the splash. Null at any other time. */
  const [opening, setOpening] = useState<number | null>(null);
  const now = useRef<Drop[]>([]);
  const started = useRef(false);
  const run = useRef<{ pairs: { from: Drop; to: Drop }[]; at: number; ms: number; opening: boolean } | null>(null);
  const frame = useRef(0);
  const view = useRef<View>(null);
  const pouring = useRef(pour);
  pouring.current = pour;

  const draw = (next: Drop[]) => {
    now.current = next;
    setShown(next);
  };

  /** How far each drop is from its place: pulled there, or still on its way out. Empty at rest. */
  const [sway, setSway] = useState<Swing[]>([]);
  const swings = useRef<Swing[]>([]);
  const held = useRef<Grab | null>(null);
  const beat = useRef(0);
  const moveTo = (next: Swing[]) => {
    swings.current = next;
    setSway(next);
    onLead?.(next[0]?.x ?? 0, next[0]?.y ?? 0);
  };
  const swung = () => now.current.map((d, i) => ({ ...d, x: d.x + (swings.current[i]?.x ?? 0), y: d.y + (swings.current[i]?.y ?? 0) }));
  const startSwing = (from: Swing[]) => {
    cancelAnimationFrame(beat.current);
    moveTo(from);
    let at = Date.now();
    const step = () => {
      const t1 = Date.now();
      const next = swing(swings.current, held.current, (t1 - at) / 1000);
      at = t1;
      if (!held.current && isStill(next)) return moveTo([]);
      moveTo(next);
      beat.current = requestAnimationFrame(step);
    };
    beat.current = requestAnimationFrame(step);
  };
  /** Another movement takes over, from where the drops are. */
  const stopSwing = () => {
    cancelAnimationFrame(beat.current);
    held.current = null;
    if (!swings.current.length) return;
    now.current = swung();
    moveTo([]);
  };
  const grabbed = useRef(0);
  const pulled = useRef(false);
  useImperativeHandle(play, () => ({
    grab: (x, y) => {
      const box = view.current?.getBoundingClientRect?.();
      if (!box || t.reduceMotion || run.current || pouring.current) return false;
      const index = dropAt(swung(), x - box.x - width / 2, y - box.y);
      if (index < 0) return false;
      grabbed.current = index;
      pulled.current = false;
      const s = swings.current[index] ?? still();
      held.current = { index, x: s.x, y: s.y };
      startSwing(swings.current.length ? swings.current : now.current.map(still));
      return true;
    },
    pull: (dx, dy) => {
      // The big one carries the words, so it gives less.
      if (Math.hypot(dx, dy) > 5) pulled.current = true;
      if (held.current) held.current = { index: grabbed.current, ...give(dx, dy, grabbed.current ? 110 : 44) };
    },
    release: () => {
      const poked = held.current && !pulled.current ? grabbed.current : -1;
      held.current = null;
      // Only touched: it gives a little, and the rest feel it.
      if (poked >= 0) swings.current = swings.current.map((s, i) => (i === poked ? { ...s, vy: s.vy + (i ? 800 : 480) } : s));
    },
  }));

  useLayoutEffect(() => {
    live += 1;
    if (carried && waiting()) {
      const box = carried.opening ? view.current?.getBoundingClientRect?.() : null;
      if (box || !carried.opening) {
        started.current = true;
        draw(box ? carried.drops.map((d) => ({ ...d, x: d.x - box.x - width / 2, y: d.y - box.y })) : carried.drops);
      }
    }
    carried = null;
    return () => {
      live -= 1;
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(beat.current);
      carried = { drops: swung(), at: Date.now() };
    };
  }, []);

  const keys = drops?.map((d) => d.key).join('\n');
  const settled = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    if (!drops || pouring.current) return;
    const moved = settled.current !== keys;
    settled.current = keys;

    const travel = (ms: number) => {
      cancelAnimationFrame(frame.current);
      // The logo's drops have just run into this one, and it goes on at that speed.
      const opening = now.current[0]?.key === OPENING;
      if (drops.length) now.current = now.current.map((d) => (d.key === OPENING ? { ...d, key: drops[0].key } : d));
      run.current = { pairs: pair(now.current, drops), at: Date.now(), ms: opening ? OPEN_MS + drops.length * BEHIND : ms, opening };
      const step = () => {
        const r = run.current;
        if (!r) return;
        const p = Math.min(1, (Date.now() - r.at) / r.ms);
        setOpening(r.opening && p < 1 ? Date.now() - r.at : null);
        if (p < 1) {
          draw(r.pairs.map((x, i) => (r.opening ? opened(x.from, x.to, i, Date.now() - r.at) : mix(x.from, x.to, ease(p)))));
          frame.current = requestAnimationFrame(step);
        } else {
          run.current = null;
          draw(r.pairs.map((x) => x.to).filter((d) => d.r > 0 && d.y + d.r > 0));
        }
      };
      step();
    };

    // The words grew or the window turned: keep up without making a show of it.
    if (!moved) {
      const tapped = !!asked && Date.now() - asked.current < 500;
      if (tapped && !t.reduceMotion && run.current?.ms !== motion.swell) travel(motion.disclose);
      else if (run.current) run.current.pairs = run.current.pairs.map((p) => ({ from: p.from, to: drops.find((d) => d.key === p.to.key) ?? p.to }));
      else draw(drops);
      return;
    }
    const first = !started.current;
    started.current = true;
    if (first && play && !poured && !t.reduceMotion && drops.length > 1) {
      draw(drops);
      startSwing(tucked(drops));
      poured = true;
      return;
    }
    if (play && drops.length) poured = true;
    stopSwing();
    if (first || t.reduceMotion) {
      cancelAnimationFrame(frame.current);
      run.current = null;
      setOpening(null);
      draw(drops);
      return;
    }
    travel(motion.swell);
    // `keys` stands for what is in `drops`; its numbers are read fresh each time.
  }, [asked, drops, keys, !pour, t.reduceMotion]);

  // Declared after the effect above, so an undo halfway starts from what is on screen.
  const ready = !!pour?.spots;
  useLayoutEffect(() => {
    if (!ready) return;
    const start = now.current[0];
    // Nowhere to run to, so it floats off like any other.
    if (!start || !pouring.current?.spots?.length) return pouring.current?.onEnd();
    const at = Date.now();
    let landed = 0;
    let seen: Spot[] | null = null;
    let spots: Spot[] = [];
    const step = () => {
      const p = pouring.current;
      if (!p?.spots) return;
      const ms = Date.now() - at;
      if (p.spots !== seen) {
        // From the window to this drawing. Once for each measurement, so scrolling makes no difference.
        const box = view.current!.getBoundingClientRect!();
        seen = p.spots;
        spots = seen.map((s) => ({ ...s, x: s.x - box.x - width / 2, y: s.y - box.y }));
      }
      if (ms >= pourMs(spots.length)) {
        draw([]);
        return p.onEnd();
      }
      const next = pourAt(start, spots, ms);
      draw(next.drops);
      if (next.landed !== landed) p.onLand((landed = next.landed));
      frame.current = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame.current);
    // The rest is read as it goes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const mid = width / 2;
  const placed = shown.map((d, i) => ({ ...d, x: d.x + mid + (sway[i]?.x ?? 0), y: d.y + (sway[i]?.y ?? 0) }));
  const tall = Math.max(1, ...placed.map((d) => d.y + d.r + LINE + 1));
  return (
    <View ref={view} pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={tall}>
        <Art drops={placed} id={id} width={width} />
        {placed.map((d, i) => {
          const [name, seen] = [icons?.[d.key], iconSeen(d.r) * (opening === null ? 1 : iconOpens(i, opening))];
          return name && seen ? <IconMark key={d.key} name={name} color={ON_HUE} weight={1.9} size={Math.min(36, d.r * 0.88)} x={d.x} y={d.y} opacity={seen} /> : null;
        })}
      </Svg>
    </View>
  );
}

/** Words arrive once the drop under them has, and are simply there when nothing moved. */
export function Settle({ children, style, still, ready = true, delay = motion.swell * 0.55 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; still?: boolean; ready?: boolean; delay?: number }) {
  const t = useTheme();
  const [wait] = useState(() => !still && (live > 0 || waiting()) && !t.reduceMotion);
  const v = useRef(new Animated.Value(wait ? 0 : 1)).current;
  useEffect(() => {
    if (!wait || !ready) return;
    Animated.timing(v, { toValue: 1, delay, duration: motion.swell * 0.4, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER }).start();
    // The delay counts from when it is first drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, v, wait]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}
