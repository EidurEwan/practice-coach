import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme/theme';
import { motion, NATIVE_DRIVER } from '../theme/tokens';
import { useTween } from './motion';

/** How content changes inside a page, always in answer to a tap. What is there when a page opens is simply there. */

/** How long one tab's content takes to replace another's, and how far it comes from. */
export const SWAP = 220;
export const SWAP_FROM = 22;

/** Quick to answer, then settling. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * Opens in place while it has children: what is under it makes room, and closes
 * up again. Only a movement has a fixed height. At rest it is as tall as its
 * content, which can grow, wrap or be typed in as it likes. Space around the
 * content has to be padding in `style`, because a margin would not be measured.
 */
export function Unfold({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const open = !!children;
  const p = useTween(open ? 1 : 0, motion.disclose, easeOut);
  const [height, setHeight] = useState(0);
  const inner = useRef<View>(null);
  // What was there folds away as it was: a choice made in it must not redraw it on its way out.
  const last = useRef(children);
  // Measured before it is first seen, so it never shows at its full height and then starts over.
  useLayoutEffect(() => {
    const h = inner.current?.getBoundingClientRect?.().height;
    if (h) setHeight(h);
  }, [open]);
  useLayoutEffect(() => {
    if (open) last.current = children;
  });

  if (!open && p === 0) return null;
  const moving = p < 1 || !open;
  return (
    // The same two views throughout, and never merged away on a phone, so a field inside keeps its focus.
    <View collapsable={false} pointerEvents={open ? 'auto' : 'none'} style={moving ? { height: p * height, overflow: 'hidden' } : undefined}>
      <View ref={inner} collapsable={false} onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={[style, moving ? { opacity: p } : undefined]}>
        {open ? children : last.current}
      </View>
    </View>
  );
}

/**
 * Comes in from `from` points to the side, once, when mounted. Give it a `key`
 * per tab. 0 is no movement, for a page that has just opened. It starts partly
 * visible: from nothing, the place would blink empty.
 */
export function Arrive({ from, children }: { from: number; children: React.ReactNode }) {
  const t = useTheme();
  const [start] = useState(t.reduceMotion ? 0 : from);
  const v = useRef(new Animated.Value(start ? 0 : 1)).current;
  useEffect(() => {
    if (!start) return;
    const run = Animated.timing(v, { toValue: 1, duration: SWAP, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE_DRIVER });
    run.start();
    return () => run.stop();
  }, [start, v]);
  if (!start) return <View>{children}</View>;
  return (
    <Animated.View
      style={{
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [start, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
