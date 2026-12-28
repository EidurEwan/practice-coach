import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle as SvgCircle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { Bridge, useDrawId } from './bridge';
import { mixHex } from './controlShape';
import { useTween } from './motion';
import { UNDER_STRIP } from './topColour';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Across and down as shares of the window, and a radius as a share of its shorter side. */
type Spot = readonly [number, number, number];

/** Where the big pale drops are behind each page. In pairs that hold together. */
const PLACES: Record<string, readonly Spot[]> = {
  today: [[0.98, 0.08, 0.36], [0.6, 0.0, 0.16], [0.0, 0.66, 0.34], [0.2, 0.9, 0.2], [0.98, 0.8, 0.3]],
  plan: [[0.86, 0.0, 0.4], [1.0, 0.31, 0.2], [0.0, 0.42, 0.26], [0.08, 0.72, 0.36], [0.95, 0.86, 0.34]],
  subjects: [[0.12, 0.02, 0.38], [0.52, 0.09, 0.14], [1.0, 0.24, 0.3], [0.94, 0.62, 0.22], [0.1, 0.84, 0.42]],
  add: [[0.96, 0.05, 0.42], [0.62, 0.22, 0.16], [0.0, 0.52, 0.24], [0.2, 0.74, 0.3], [0.9, 0.92, 0.42]],
  other: [[0.92, 0.04, 0.42], [0.98, 0.33, 0.18], [0.0, 0.34, 0.26], [0.04, 0.68, 0.36], [0.9, 0.9, 0.32]],
};
/** Which of the subjects' colours each has. */
const COLOURS = [0, 0, 1, 1, 2];

/** Slower than the page in front of it, as something further away is. */
const DRIFT = 900;

/**
 * The world behind the pages: the subjects' own colours, very pale, as drops too
 * big to fit. They flow on to other places when another page is opened, and are
 * still the rest of the time.
 */
export function Backdrop() {
  const t = useTheme();
  const id = useDrawId();
  const { name } = useNav().route;
  const { width, height } = useWindowDimensions();
  // With the page running up behind the clock there is no strip, and the drops go all the way.
  const { top } = useSafeAreaInsets();
  const strip = UNDER_STRIP && top === 0;
  const { skills } = useStore().doc;
  const colours = useMemo(() => {
    const hues = skills.filter((s) => !s.archived_at).map((s) => s.hue_index);
    const all = [...new Set([...hues, 0, 1, 2])];
    return COLOURS.map((c) => mixHex(t.c.bg, t.hue(all[c]), t.dark ? 0.24 : 0.16));
  }, [skills, t]);

  const to = PLACES[name] ?? PLACES.other;
  const move = useRef({ turn: 0, from: to, to });
  const seen = useRef(to);
  if (move.current.to !== to) move.current = { turn: move.current.turn + 1, from: seen.current, to };
  const { turn, from } = move.current;
  const p = Math.max(0, 1 - (turn - useTween(turn, DRIFT)));
  const now = to.map((s, i) => s.map((v, n) => from[i][n] + (v - from[i][n]) * p) as unknown as Spot);
  useLayoutEffect(() => {
    seen.current = now;
  });

  const side = Math.min(width, height, 620);
  const drops = now.map(([x, y, r]) => ({ x: x * width, y: y * height, r: r * side }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        {drops.slice(1).map((b, i) =>
          COLOURS[i] === COLOURS[i + 1] ? <Bridge key={i} id={`${id}${i}`} a={drops[i]} b={b} from={colours[i]} to={colours[i + 1]} cling={side * 0.3} /> : null,
        )}
        {drops.map((d, i) => (
          <SvgCircle key={i} cx={d.x} cy={d.y} r={d.r} fill={colours[i]} />
        ))}
        {/* The strip above is one flat colour. The drops fade into it, or they would be cut off in a line. */}
        {strip ? (
          <>
            <Defs>
              <LinearGradient id={`${id}strip`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={t.c.bg} stopOpacity={1} />
                <Stop offset="1" stopColor={t.c.bg} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={width} height={72} fill={`url(#${id}strip)`} />
          </>
        ) : null}
      </Svg>
    </View>
  );
}
