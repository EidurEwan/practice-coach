import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, TextInput, View, ViewProps } from 'react-native';
import { useTheme } from '../theme/theme';
import { motion, NATIVE_DRIVER } from '../theme/tokens';
import { forgetDrops } from '../ui/drops';
import { Leaving } from '../ui/topColour';
import { DRIFT, FADE, Side, sideOf } from './pageMoves';
import { Route } from './router';

type Render = (route: Route) => React.ReactNode;
type Size = { width: number; height: number };

/** A mounted page. It owns its values, so a move that is turned round carries on from what is on screen. */
type Page = { key: string; route: Route; opacity: Animated.Value; x: Animated.Value };

type Stage = {
  now: Page;
  /** The page being replaced, held at the size it had. */
  old: { page: Page; size: Size | null } | null;
  side: Side;
  /** Counts the page changes, so the end of one move cannot clear up after another. */
  turn: number;
  /**
   * What is mounted, oldest first. The order never changes while a page lives:
   * the web forgets the scroll position of anything moved among its siblings.
   */
  pages: Page[];
};

/** Faint enough not to be seen. A phone ignores taps on something at zero. */
const HIDDEN = 0.02;

const pageAt = (key: string, route: Route, opacity = 1, x = 0): Page => ({ key, route, opacity: new Animated.Value(opacity), x: new Animated.Value(x) });

function replaced(stage: Stage, key: string, route: Route, size: Size | null, still: boolean): Stage {
  const { now, turn } = stage;
  const side = still ? null : sideOf(now.route, route);
  if (side === null) {
    const page = pageAt(key, route);
    return { now: page, old: null, side: 0, turn: turn + 1, pages: [page] };
  }
  // Back to the page that was just leaving: the same one turns round.
  const back = stage.old?.page.key === key ? { ...stage.old.page, route } : null;
  const page = back ?? pageAt(key, route, HIDDEN, side * DRIFT);
  const pages = back ? stage.pages.map((p) => (p.key === key ? page : p)) : [now, page];
  return { now: page, old: { page: now, size }, side, turn: turn + 1, pages };
}

/** The page on screen, and the one it takes over from while it does. `render` draws a page for a route. */
export function Pages({ route, pageKey, render }: { route: Route; pageKey: string; render: Render }) {
  const { reduceMotion } = useTheme();
  const box = useRef<View>(null);
  const size = useRef<Size | null>(null);
  const [stage, setStage] = useState<Stage>(() => {
    const page = pageAt(pageKey, route);
    return { now: page, old: null, side: 0, turn: 0, pages: [page] };
  });

  // Changed while rendering, so the new page is in the same commit as the bar around it.
  if (stage.now.key !== pageKey) {
    setStage(replaced(stage, pageKey, route, size.current, reduceMotion));
  } else if (stage.now.route !== route) {
    const now = { ...stage.now, route };
    setStage({ ...stage, now, pages: stage.pages.map((p) => (p.key === pageKey ? now : p)) });
  }

  const { turn } = stage;
  // Before the first paint, so what is seen first is already the start of the move.
  useLayoutEffect(() => {
    // Measured now as well as on layout, which reports too late for a quick second tap.
    const b = box.current?.getBoundingClientRect?.();
    if (b) size.current = { width: b.width, height: b.height };

    const { now, old, side } = stage;
    if (!old) return;
    // The keyboard goes with the field it was up for. On the web `inert` does this.
    if (Platform.OS !== 'web') TextInput.State.blurTextInput(TextInput.State.currentlyFocusedInput());

    const to = (value: Animated.Value, toValue: number, duration: number, easing: (t: number) => number) =>
      Animated.timing(value, { toValue, duration, easing, useNativeDriver: NATIVE_DRIVER });
    const glide = Easing.bezier(0.22, 1, 0.36, 1);
    const move = Animated.parallel([
      to(old.page.opacity, 0, FADE.out.ms, FADE.out.ease),
      to(old.page.x, -side * DRIFT, motion.page, glide),
      to(now.opacity, 1, FADE.in.ms, FADE.in.ease),
      to(now.x, 0, motion.page, glide),
    ]);
    move.start(({ finished }) => {
      if (finished) setStage((s) => (s.turn === turn ? { ...s, old: null, pages: [s.now] } : s));
    });
    return () => move.stop();
    // `turn` stands for the whole stage: nothing else in it starts a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  // Runs after the old page is taken down, and after a scene that took its place has picked up its drops.
  const fading = !!stage.old;
  useLayoutEffect(() => {
    if (!fading) forgetDrops();
  }, [fading]);

  return (
    <View
      ref={box}
      style={{ flex: 1 }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        size.current = { width, height };
      }}
    >
      {stage.pages.map((p) => (
        <PageView key={p.key} page={p} render={render} leaving={p.key !== stage.now.key} size={p.key === stage.now.key ? null : (stage.old?.size ?? null)} />
      ))}
    </View>
  );
}

/** Out of reach of fingers, the keyboard and screen readers. */
const INERT = (Platform.OS === 'web' ? { inert: true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' }) as ViewProps;

/** Memoised, so the end of a move does not draw the page that stays all over again. */
const PageView = memo(function PageView({ page, render, leaving, size }: { page: Page; render: Render; leaving: boolean; size: Size | null }) {
  return (
    <Animated.View
      {...(leaving ? INERT : null)}
      style={[
        // Held at its own size, so it does not lay itself out again when the bar comes or goes.
        leaving ? [size ? { position: 'absolute', left: 0, top: 0, ...size } : StyleSheet.absoluteFill, { pointerEvents: 'none' }] : { flex: 1 },
        { opacity: page.opacity, transform: [{ translateX: page.x }] },
      ]}
    >
      <Leaving.Provider value={leaving}>{render(page.route)}</Leaving.Provider>
    </Animated.View>
  );
});
