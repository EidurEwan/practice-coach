import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { HIDDEN, motion, NATIVE_DRIVER, ON_HUE } from '../theme/tokens';
import { useDrawId } from './bridge';
import { mixHex, tintOf } from './controlShape';
import { Icon, IconName } from './icon';
import { Circle, dropPath, fitWord, packSubjects, placeBetween } from './metaball';
import { Blob, useBlobs, useTween } from './motion';
import { LINE } from './pourShape';
import { Press, Txt } from './primitives';
import { inside, mixShape, nearest, neck, restDome, Shape, shift } from './subjectShape';

/* -------------------------------------------------------- from one to the other */

/**
 * The list and a subject's page are two screens drawing the same drop. Each
 * leaves its shape here, measured from the window, so the other can start there.
 */
type Left = { id: string; shape: Shape };
/** The circle just tapped. It goes stale at once, in case nothing opened. */
let tapped: (Left & { at: number }) | null = null;
/** The dome on screen now, so whatever replaces its page can still see it. */
let dome: Left | null = null;

type Point = { x: number; y: number };

/** The circle this page was opened from, or null when it was reached any other way. */
export function useOpenedFrom(id: string): Shape | null {
  const { reduceMotion } = useTheme();
  const [from] = useState(() => (!reduceMotion && tapped?.id === id && Date.now() - tapped.at < 300 ? tapped.shape : null));
  useEffect(() => {
    tapped = null;
  }, []);
  return from;
}

/** Words that settle in once the drop has grown, and are simply there when it did not. */
export function Arrive({ when, style, children }: { when: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(when ? HIDDEN : 1)).current;
  useEffect(() => {
    if (!when) return;
    const run = Animated.timing(v, { toValue: 1, delay: motion.swell * 0.55, duration: motion.swell * 0.4, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER });
    run.start();
    return () => run.stop();
  }, [v, when]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}

/* ---------------------------------------------------------------- the dome */

/** The colour over a subject's page, grown out of the circle that was tapped. Lies behind the whole page. */
export function SubjectDome({ id, color, width, height, from }: { id: string; color: string; width: number; height: number; from: Shape | null }) {
  const ref = useRef<View>(null);
  const [origin, setOrigin] = useState<Point | null>(null);
  const measure = () => {
    const box = ref.current?.getBoundingClientRect();
    if (box) setOrigin((o) => (o?.x === box.x && o.y === box.y ? o : { x: box.x, y: box.y }));
  };
  useLayoutEffect(measure, []);

  const e = useTween(from && !(origin && height) ? 0 : 1, motion.swell);
  const rest = height ? restDome(width, height) : null;
  const start = e < 1 && from && origin ? shift(from, -origin.x, -origin.y) : null;
  const shape = start && rest ? mixShape(start, rest, e) : (start ?? rest);

  useLayoutEffect(() => {
    dome = shape && origin ? { id, shape: shift(shape, origin.x, origin.y) } : null;
  });
  useLayoutEffect(
    () => () => {
      dome = null;
    },
    [],
  );

  return (
    <View ref={ref} onLayout={measure} pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shape ? (
        <Svg width={width} height={start ? Math.max(height, start.y + start.r + LINE + 2) : height}>
          {/* The circle's outline, lost in the page as it fills it. */}
          {start ? <Path d={dropPath(shape, shape.stretch)} fill="none" stroke={tintOf(color)} strokeWidth={2 * LINE * (1 - e)} /> : null}
          <Path d={dropPath(shape, shape.stretch)} fill={color} />
        </Svg>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------- the circles */

export type SubjectItem = {
  id: string;
  name: string;
  color: string;
  icon: IconName;
  topics: number;
  /** Proficiency. 0 for none yet. */
  percent: number;
  /** In place of the percent, for one that is stopped or empty. */
  note?: string;
  /** All of it in words. */
  label: string;
};

/** How far something is between `a` and 1, for what appears late in a movement. */
const after = (a: number, e: number) => Math.max(HIDDEN, Math.min(1, (e - a) / (1 - a)));

/** What takes a resting circle to where it is drawn now. Nothing at all once it is there. */
function towards(rest: Circle, now: Circle | undefined): ViewStyle | null {
  if (!now) return null;
  const [dx, dy, dr] = [now.x - rest.x, now.y - rest.y, now.r - rest.r];
  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dr) < 0.01) return null;
  return { transform: [{ translateX: dx }, { translateY: dy }, { scale: now.r / rest.r }] };
}

const ADD = 'new subject';

/**
 * Every subject as a circle in its colour, bigger the more there is in it. With
 * `onAdd` a small one without a colour comes after them, for the next subject.
 */
export function SubjectDrops({ subjects, onOpen, onAdd }: { subjects: SubjectItem[]; onOpen: (id: string) => void; onAdd?: () => void }) {
  const t = useTheme();
  const drawId = useDrawId();
  const windowWidth = useWindowDimensions().width;
  const box = useRef<View>(null);
  const [width, setWidth] = useState(0);
  const [origin, setOrigin] = useState<Point | null>(null);
  const { circles, spare, height } = useMemo(() => {
    const room = width || 342;
    const packed = packSubjects(subjects, room);
    const last = placeBetween(packed.circles, 40 * Math.min(1.15, room / 342), room);
    return { circles: packed.circles, spare: last, height: onAdd ? Math.max(packed.height, last.y + last.r) : packed.height };
  }, [subjects, width, !onAdd]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming back from a subject's page, its dome shrinks into its circle.
  const [back] = useState(() => (!t.reduceMotion && dome && subjects.some((s) => s.id === dome?.id) ? dome : null));
  useLayoutEffect(() => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    setOrigin({ x: b.x, y: b.y });
    setWidth(b.width);
  }, []);
  const e = useTween(back && !(origin && width) ? 0 : 1, motion.swell);
  const home = back ? circles[subjects.findIndex((s) => s.id === back.id)] : undefined;
  const shrinking = back && origin && home && e < 1 ? mixShape(shift(back.shape, -origin.x, -origin.y), { ...home, stretch: 0 }, e) : null;

  // A new circle buds off its nearest neighbour, and one that goes sinks into it.
  const target: Blob[] = width ? subjects.map((s, i) => ({ key: s.id, color: s.color, ...circles[i] })) : [];
  if (width && onAdd) target.push({ key: ADD, color: t.c.surf, ...spare });
  const on = subjects.map((s) => `${s.id} ${s.topics} ${s.name}`).join('\n');
  const ties = useRef<{ on: string; hosts: Record<string, string> }>({ on, hosts: {} });
  const bud = (b: Blob, hosts: Blob[]): Partial<Circle> => {
    const host = nearest(b, hosts);
    if (!host) return {};
    if (ties.current.on !== on) ties.current = { on, hosts: {} };
    ties.current.hosts[b.key] = host.key;
    return inside(host, b);
  };
  /** What the last frame drew. */
  const shownNow = useRef<Blob[]>([]);
  const shown = useBlobs(target, on, {
    enter: (b, _, next) => bud(b, shownNow.current.filter((s) => next.some((n) => n.key === s.key))),
    leave: (b, _, prev) => bud(b, target.filter((n) => n.key !== ADD && prev.some((p) => p.key === n.key))),
  });

  /** What each circle looks like at this moment, for the page a tap opens. */
  const looks = useRef<(id: string) => Shape | undefined>(() => undefined);
  useLayoutEffect(() => {
    shownNow.current = shown;
    looks.current = (id) => {
      if (shrinking && id === back?.id) return shrinking;
      const c = shown.find((b) => b.key === id);
      return c && { x: c.x, y: c.y, r: c.r, stretch: 0 };
    };
  });

  const open = useCallback(
    (id: string, width?: number) => {
      const b = box.current?.getBoundingClientRect();
      const look = looks.current(id);
      // A pressed circle is a little smaller, and the page starts from what was seen.
      const shape = look && width ? { ...look, r: Math.min(look.r, width / 2) } : look;
      tapped = b && shape ? { id, shape: shift(shape, b.x, b.y), at: Date.now() } : null;
      onOpen(id);
    },
    [onOpen],
  );

  const hosts = ties.current.on === on ? ties.current.hosts : {};
  const necks = shown.flatMap((b) => {
    const host = shown.find((h) => h.key === hosts[b.key]);
    const n = host && neck(host, b);
    return n ? [{ ...n, key: b.key, from: host.color, to: b.color }] : [];
  });
  /** The white one's outline is a little darker than it, as nothing is lighter. */
  const outline = (color: string) => (onAdd && color === t.c.surf ? mixHex(color, t.c.tx, 0.2) : tintOf(color));

  return (
    // The zIndex keeps the circles' own order, below, to themselves.
    <View ref={box} style={{ marginTop: 22, height, zIndex: 0 }} onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)}>
      {/* The outlines, all of them behind all of the circles, so what is joined has one around the whole. */}
      {shown.map((b) => {
        const r = b.r + LINE * Math.min(1, b.r / 12);
        return shrinking && b.key === back?.id ? null : (
          <View
            key={`${b.key} outline`}
            pointerEvents="none"
            style={{ position: 'absolute', left: b.x - r, top: b.y - r, width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: outline(b.color), opacity: shrinking ? after(0.5, e) : 1, zIndex: -2 }}
          />
        );
      })}
      {necks.length ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, zIndex: -2 }}>
          <Svg width={width} height={Math.max(height, ...shown.map((b) => b.y + b.r)) + LINE}>
            {necks.map((n, i) => (
              <React.Fragment key={n.key}>
                <Defs>
                  <LinearGradient id={`${drawId}${i}o`} gradientUnits="userSpaceOnUse" x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2}>
                    <Stop offset="0" stopColor={outline(n.from)} />
                    <Stop offset="1" stopColor={outline(n.to)} />
                  </LinearGradient>
                </Defs>
                {/* Thinner with the neck, so that it lets go with it. */}
                <Path d={n.d} fill="none" stroke={`url(#${drawId}${i}o)`} strokeWidth={2 * LINE * Math.min(1, n.half / (3 * LINE))} strokeLinejoin="round" />
              </React.Fragment>
            ))}
          </Svg>
        </View>
      ) : null}
      {necks.length ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, zIndex: -1 }}>
          <Svg width={width} height={Math.max(height, ...shown.map((b) => b.y + b.r))}>
            {necks.map((n, i) => (
              <React.Fragment key={n.key}>
                <Defs>
                  <LinearGradient id={`${drawId}${i}`} gradientUnits="userSpaceOnUse" x1={n.x1} y1={n.y1} x2={n.x2} y2={n.y2}>
                    <Stop offset="0" stopColor={n.from} />
                    <Stop offset="1" stopColor={n.to} />
                  </LinearGradient>
                </Defs>
                <Path d={n.d} fill={`url(#${drawId}${i})`} />
              </React.Fragment>
            ))}
          </Svg>
        </View>
      ) : null}

      {/* One on its way out is only its colour. */}
      {shown.map((b) =>
        b.key === ADD || subjects.some((s) => s.id === b.key) ? null : (
          <View key={b.key} pointerEvents="none" style={{ position: 'absolute', left: b.x - b.r, top: b.y - b.r, width: 2 * b.r, height: 2 * b.r, borderRadius: b.r, backgroundColor: b.color, zIndex: -1 }} />
        ),
      )}

      {width
        ? subjects.map((s, i) => {
            const rest = circles[i];
            const { x, y, r } = rest;
            const moving = towards(rest, shown.find((b) => b.key === s.id));
            const mine = s.id === back?.id;
            return (
              <View
                key={s.id}
                style={[
                  { position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r },
                  moving,
                  // A bud comes out from behind the one it leaves.
                  moving && hosts[s.id] ? { zIndex: -1 } : null,
                  shrinking ? { opacity: after(mine ? 0.8 : 0.5, e), zIndex: mine ? 2 : 0 } : null,
                ]}
              >
                {/* The shrinking drop is its colour until it is home, so that no edge of the circle shows beside it. */}
                <SubjectCircle item={s} r={r} bare={!!shrinking && mine} onOpen={open} />
              </View>
            );
          })
        : null}

      {width && onAdd ? (
        <View
          style={[
            { position: 'absolute', left: spare.x - spare.r, top: spare.y - spare.r },
            towards(spare, shown.find((b) => b.key === ADD)),
            shrinking ? { opacity: after(0.5, e) } : null,
          ]}
        >
          <Press
            scale={0.94}
            hitSlop={0}
            onPress={onAdd}
            accessibilityLabel="New subject"
            style={{ width: 2 * spare.r, height: 2 * spare.r, borderRadius: spare.r, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.surf }}
          >
            <Icon name="plus" size={32} color={t.c.tx} />
          </Press>
        </View>
      ) : null}

      {shrinking && origin ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: -origin.x, top: -origin.y, zIndex: 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={windowWidth} height={Math.max(back!.shape.y + back!.shape.r, origin.y + home!.y + home!.r) + LINE + 2}>
            <Path d={dropPath(shift(shrinking, origin.x, origin.y), shrinking.stretch)} fill="none" stroke={tintOf(subjects.find((s) => s.id === back!.id)!.color)} strokeWidth={2 * LINE * e} />
            <Path d={dropPath(shift(shrinking, origin.x, origin.y), shrinking.stretch)} fill={subjects.find((s) => s.id === back!.id)!.color} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

/** How much of a larger system type the names follow. */
const LARGER = 1.15;

/** A circle and its words, which stay as they are while it is carried about. */
const SubjectCircle = memo(function SubjectCircle({ item, r, bare, onOpen }: { item: SubjectItem; r: number; /** Only its words. */ bare: boolean; onOpen: (id: string, width?: number) => void }) {
  // Larger system type makes the name wider too, and it may not break for that either.
  const larger = Math.max(1, Math.min(LARGER, useWindowDimensions().fontScale || 1));
  // As wide as the circle is a little below its middle.
  const room = 2 * (r - 10) * 0.93;
  const base = r > 100 ? 24 : r > 82 ? 21 : 18;
  // On one line when that costs little, else broken between its words.
  const whole = fitWord(item.name.replace(/\s+/g, '-'), base, room / larger);
  const size = whole >= base * 0.8 ? whole : fitWord(item.name, base, room / larger);
  const about = item.note ?? (item.percent ? `${item.percent}%` : '');
  return (
    <Press
      scale={0.96}
      hitSlop={0}
      onPress={(ev) => onOpen(item.id, (ev?.currentTarget as unknown as View | undefined)?.getBoundingClientRect?.().width)}
      accessibilityLabel={item.label}
      style={{ width: 2 * r, height: 2 * r, borderRadius: r, paddingHorizontal: r - room / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bare ? 'transparent' : item.color }}
    >
      <Icon name={item.icon} size={Math.round(Math.max(28, r * 0.54))} weight={1.8} color={ON_HUE} />
      <Txt c={ON_HUE} numberOfLines={2} maxFontSizeMultiplier={LARGER} style={{ marginTop: 5, fontSize: size, lineHeight: size * 1.2, fontWeight: '600', letterSpacing: -0.3, textAlign: 'center' }}>
        {item.name}
      </Txt>
      {about ? (
        <Txt v="rowTitle" c={ON_HUE} maxFontSizeMultiplier={1.15} style={{ marginTop: 2, lineHeight: 20, fontWeight: '600' }}>
          {about}
        </Txt>
      ) : null}
    </Press>
  );
});
