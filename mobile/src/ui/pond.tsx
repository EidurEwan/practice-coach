import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { motion, ON_HUE } from '../theme/tokens';
import { useDrawId } from './bridge';
import { Art } from './drops';
import { Drop } from './metaball';
import { useTween } from './motion';
import { follow, packPond, shove } from './pondShape';
import { CLING, LINE, Spot } from './pourShape';
import { Txt } from './primitives';
import { dropAt, Grab, settled, still, Swing } from './sway';

export type PondDrop = {
  key: string;
  color: string;
  title: string;
  /** When it is back, in words, and in days. No days: finished for good. */
  when: string;
  days: number | null;
};

type Props = {
  items: PondDrop[];
  width: number;
  /** The height there is for it before the page has to scroll. */
  room: number;
  /** The day's last drop is dividing into these (see DropScene) and has reached this many. It draws them until it is done. */
  poured: number | null;
  /** Where they are in the window. Empty where that cannot be measured. */
  onSpots: (spots: Spot[]) => void;
};

/** What was done today, as one stream of drops. They can be pushed about, which does nothing else. */
export function Pond({ items, width, room, poured, onSpots }: Props) {
  const { reduceMotion } = useTheme();
  const id = useDrawId();
  const { drops, height } = useMemo(
    () => packPond(items.map((it) => ({ title: it.title, days: it.days, notes: 1 })), width, room),
    [items, width, room],
  );

  const box = useRef<View>(null);
  const shape = drops.map((d) => `${d.x} ${d.y} ${d.r}`).join('\n');
  useLayoutEffect(() => {
    if (poured === null) return;
    const at = box.current?.getBoundingClientRect?.();
    onSpots(at ? drops.map((d, i) => ({ x: at.x + d.x, y: at.y + d.y, r: d.r, color: items[i].color })) : []);
    // Where they are only changes with their shape.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  const [sway, setSway] = useState<Swing[]>([]);
  const now = useRef<Swing[]>([]);
  const held = useRef<Grab | null>(null);
  const pulled = useRef(false);
  const beat = useRef(0);
  useEffect(() => () => cancelAnimationFrame(beat.current), []);
  // Another set of drops: whatever was swinging is gone.
  useLayoutEffect(() => {
    cancelAnimationFrame(beat.current);
    held.current = null;
    now.current = [];
    setSway([]);
  }, [shape]);

  const grab = (x: number, y: number): boolean => {
    const at = box.current?.getBoundingClientRect?.();
    if (!at || reduceMotion || poured !== null || height > room) return false;
    const index = dropAt(drops.map((d, i) => ({ ...d, x: d.x + (now.current[i]?.x ?? 0), y: d.y + (now.current[i]?.y ?? 0) })), x - at.x, y - at.y);
    if (index < 0) return false;
    if (now.current.length !== drops.length) now.current = drops.map(still);
    held.current = { index, x: now.current[index].x, y: now.current[index].y };
    pulled.current = false;
    cancelAnimationFrame(beat.current);
    let last = Date.now();
    const step = () => {
      const t = Date.now();
      const next = shove(drops, now.current, held.current, (t - last) / 1000);
      last = t;
      const done = !held.current && settled(next);
      now.current = done ? [] : next;
      setSway(now.current);
      if (!done) beat.current = requestAnimationFrame(step);
    };
    beat.current = requestAnimationFrame(step);
    return true;
  };
  const release = () => {
    const h = held.current;
    held.current = null;
    if (h && !pulled.current) now.current = now.current.map((s, i) => (i === h.index ? { ...s, vy: s.vy + 420 } : s));
  };
  const act = useRef({ grab, release });
  act.current = { grab, release };
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: (e) => act.current.grab(e.nativeEvent.pageX, e.nativeEvent.pageY),
      onMoveShouldSetPanResponder: (_, g) => Math.hypot(g.dx, g.dy) > 5 && act.current.grab(g.x0, g.y0),
      onPanResponderMove: (_, g) => {
        if (Math.hypot(g.dx, g.dy) > 5) pulled.current = true;
        if (held.current) held.current = { index: held.current.index, ...follow(g.dx, g.dy) };
      },
      onPanResponderRelease: () => act.current.release(),
      onPanResponderTerminate: () => act.current.release(),
      onPanResponderTerminationRequest: () => false,
    }),
  );

  const off = (i: number) => ({ x: sway[i]?.x ?? 0, y: sway[i]?.y ?? 0 });
  // The other way round, so each lies over the one before it, as they came.
  const art: Drop[] = drops
    .map((d, i) => ({ key: items[i].key, color: items[i].color, x: d.x + off(i).x, y: d.y + off(i).y, r: d.r, stretch: 0, cling: CLING }))
    .reverse();
  return (
    <View ref={box} {...pan.panHandlers} style={{ width, height }}>
      {poured === null ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: -LINE, top: -LINE }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={width + 2 * LINE} height={height + 2 * LINE} viewBox={`${-LINE} ${-LINE} ${width + 2 * LINE} ${height + 2 * LINE}`} style={{ overflow: 'visible' }}>
            <Art drops={art} id={id} width={width} />
          </Svg>
        </View>
      ) : null}
      {drops.map((d, i) => (
        <Words key={items[i].key} item={items[i]} hidden={poured !== null && i >= poured} drop={d} x={off(i).x} y={off(i).y} />
      ))}
    </View>
  );
}

const lastHalf = (t: number) => Math.max(0, 2 * t - 1);

function Words({ item, drop, hidden, x, y }: { item: PondDrop; drop: { x: number; y: number; r: number; size: number; width: number }; hidden: boolean; x: number; y: number }) {
  const opacity = useTween(hidden ? 0 : 1, motion.blob, lastHalf);
  const { r, size } = drop;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: drop.x - r, top: drop.y - r, width: 2 * r, height: 2 * r, alignItems: 'center', justifyContent: 'center', opacity, transform: [{ translateX: x }, { translateY: y }] }}
    >
      <Txt
        c={ON_HUE}
        maxFontSizeMultiplier={1.1}
        numberOfLines={4}
        accessibilityLabel={`${item.title}, ${item.when}`}
        style={{ userSelect: 'none', width: drop.width, fontSize: size, lineHeight: Math.round(size * 1.2), fontWeight: '600', textAlign: 'center' }}
      >
        {item.title}
      </Txt>
      <Txt c={ON_HUE} maxFontSizeMultiplier={1.1} numberOfLines={1} accessible={false} style={{ userSelect: 'none', fontSize: 13, lineHeight: 19, textAlign: 'center' }}>
        {item.when}
      </Txt>
    </View>
  );
}
