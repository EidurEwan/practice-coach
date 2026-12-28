import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { useDrawId } from './bridge';
import { Art, handOver } from './drops';
import { LINE } from './pourShape';
import { GATHER, SPLASH_HOLD, splashDrops, splashStays, WORD, WORD_AT } from './splashShape';

/** Takes away the logo the page came with. Whatever is drawn after it has to be there already. */
export function clearPageSplash() {
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.getElementById('splash')?.remove();
}

/** Since the app was opened. */
const sinceOpened = () => globalThis.performance?.now?.() ?? SPLASH_HOLD;

/**
 * Takes over from the logo on the page, runs its drops together, and leaves the
 * one that is left to the first screen, which grows its own out of it. `pour`
 * when that screen has a list for it to run out over. Until `ready` it holds the logo,
 * so that nothing on that screen changes just after it has opened.
 */
export function Splash({ ready, pour, onDone }: { ready: boolean; pour: boolean; onDone: () => void }) {
  const t = useTheme();
  const id = useDrawId();
  const { width, height } = useWindowDimensions();
  const [p, setP] = useState(0);
  const latest = useRef({ width, height, pour, onDone, still: t.reduceMotion });
  latest.current = { width, height, pour, onDone, still: t.reduceMotion };

  const mounted = useRef(Date.now());
  const frame = useRef(0);
  const started = useRef(false);

  useLayoutEffect(clearPageSplash, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    if (started.current) return;
    const start = () => {
      started.current = true;
      if (latest.current.still) return latest.current.onDone();
      const at = Date.now();
      const step = () => {
        const now = Math.min(1, (Date.now() - at) / GATHER);
        setP(now);
        if (now < 1) {
          frame.current = requestAnimationFrame(step);
          return;
        }
        const { width: w, height: h, pour: pours, onDone: done } = latest.current;
        handOver(splashDrops(w, h, 1)[0], pours);
        done();
      };
      step();
    };
    const wait = setTimeout(start, splashStays(ready, sinceOpened(), Date.now() - mounted.current));
    return () => clearTimeout(wait);
  }, [ready]);

  return (
    <View accessible accessibilityLabel="Interval" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        {/* The logo has no outline, and the day's drops do. */}
        <Art drops={splashDrops(width, height, p)} id={id} width={width} line={LINE * p} />
        <G transform={`translate(${width / 2} ${height / 2 + WORD_AT})`} opacity={Math.max(0, 1 - 2 * p)}>
          <Path d={WORD} fill={t.c.tx} />
        </G>
      </Svg>
    </View>
  );
}
