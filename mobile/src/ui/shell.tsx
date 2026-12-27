import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  useWindowDimensions,
  View,
  ViewProps,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { GUIDE } from '../nav/guide';
import { Route, useNav } from '../nav/router';
import { useTheme } from '../theme/theme';
import { motion, NATIVE_DRIVER, radius, space, TOUCH } from '../theme/tokens';
import { BAR, barLayout, barNeck, barPath, glidePath, letsGo, pulled, surfacePath } from './barShape';
import { SideGuide } from './guide';
import { Back, Plus, PlanGlyph, SettingsGlyph, SubjectsGlyph, TodayGlyph } from './icons';
import { Logo } from './logo';
import { jointPath, pillPath } from './metaball';
import { useTween, wobble } from './motion';
import { fly, land, placeBar, useFlight, useFlying } from './plusFlight';
import { Press, Txt } from './primitives';

/** Wide enough for the side panel instead of the floating tab bar. */
export function useWide(): boolean {
  return useWindowDimensions().width >= space.wide;
}

/** For a movement whose shape does its own easing. */
const linear = (p: number) => p;

/* ------------------------------------------------------------------ screen */

/**
 * Every scrolling screen. It clears the status bar itself: there is no bar
 * across the top, so the title is the first thing on the page.
 */
export function Screen({
  children,
  scroll = true,
  style,
  bottomPadding = space.scrollBottom,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
  bottomPadding?: number;
}) {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const padding: ViewStyle = {
    width: '100%',
    maxWidth: space.column,
    alignSelf: 'center',
    paddingHorizontal: space.gutter,
    paddingTop: insets.top + (wide ? 36 : 16),
    paddingBottom: bottomPadding + insets.bottom,
  };

  if (!scroll) return <View style={[{ flex: 1 }, padding, style]}>{children}</View>;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[padding, style]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

/* -------------------------------------------------------------- navigation */

const TAB_META = [
  { key: 'today' as const, label: 'Today', Icon: TodayGlyph },
  { key: 'plan' as const, label: 'Plan', Icon: PlanGlyph },
  { key: 'subjects' as const, label: 'Subjects', Icon: SubjectsGlyph },
];

/** The wide-window navigation: the same places, down the left. */
export function SideNav() {
  const t = useTheme();
  const nav = useNav();
  const item = (key: string, label: string, Icon: (p: { color: string }) => React.ReactNode, onPress: () => void) => {
    // On the walk, what the words are about is lit, also where the page itself has no place here.
    const on = key === (nav.guide === null || nav.route.name === 'settings' ? nav.route.name : GUIDE[nav.guide].at);
    return (
      <Press
        key={key}
        scale={0.99}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={label}
        onPress={onPress}
        style={{ minHeight: 48, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: on ? t.c.line : 'transparent' }}
      >
        <Icon color={t.c.tx} />
        <Txt v="rowTitle">{label}</Txt>
      </Press>
    );
  };
  return (
    <View style={{ width: space.side, backgroundColor: t.c.sunk, paddingHorizontal: 16, paddingVertical: 28 }}>
      <View style={{ paddingHorizontal: 6, marginBottom: 22 }}>
        <Logo height={34} />
      </View>
      <View style={{ gap: 4 }}>
        {TAB_META.map(({ key, label, Icon }) => item(key, label, Icon, () => nav.go({ name: key } as Route)))}
        {item('add', 'Add', Plus, () => nav.go({ name: 'add' }))}
      </View>
      <SideGuide />
      <View style={{ flex: 1 }} />
      {item('settings', 'Settings', SettingsGlyph, () => nav.go({ name: 'settings' }))}
    </View>
  );
}

/** The bar's own height, without the phone's inset under it. */
export const TAB_BAR = 84;

/** How far above the bar its neck can still be holding on to the drop that left it. */
const NECK = 190;

/**
 * The bar itself. Its round end swells while Add is held, and the neck thickens
 * with it. When that end leaves for Add's field, the neck is drawn out after it.
 */
function BarShape({ width, swell, sink, down }: { width: number; swell: number; sink: number; down: number }) {
  const t = useTheme();
  const flight = useFlight();
  const window = useWindowDimensions().width;
  const { add, waist } = barLayout(width);
  const right = add - waist + 12 * swell;
  const drop = flight && { ...flight.drop, x: flight.drop.x - flight.corner.x, y: flight.drop.y - flight.corner.y - down };
  const neck = drop && barNeck({ right, drop, rest: add - right, sink });
  const wide = width + Math.max(0, window - width) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={width} height={TAB_BAR}>
        <Path d={drop ? barPath(right) : pillPath({ left: BAR.left, right, cy: BAR.cy, r: BAR.r, bx: add, br: BAR.end + 3 * swell })} fill={t.c.acc} />
      </Svg>
      {neck ? (
        <View style={{ position: 'absolute', left: 0, top: -NECK }}>
          <Svg width={wide} height={NECK + TAB_BAR} viewBox={`0 ${-NECK} ${wide} ${NECK + TAB_BAR}`}>
            <Path d={jointPath(neck)} fill={t.c.acc} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

/** Out of reach of fingers, the keyboard and screen readers. */
const INERT = (Platform.OS === 'web' ? { inert: true, pointerEvents: 'none' } : { 'aria-hidden': true, pointerEvents: 'none' }) as ViewProps;

/**
 * Carries the bar in and out of sight. It gives up its room at once, so a page
 * never waits for it, and only sinks away over what has taken its place. What
 * stands on the bar is handed in, so that moving does not draw it again.
 */
function BarBody({ width, shown, held, children }: { width: number; shown: boolean; held: boolean; children: React.ReactNode }) {
  const t = useTheme();
  const { name } = useNav().route;
  const under = Math.max(0, useSafeAreaInsets().bottom - 8);
  const { add } = barLayout(width);
  const swell = useTween(held ? 1 : 0, held ? motion.press : motion.blob, held ? undefined : wobble);
  const sink = useTween(shown ? 0 : 1, motion.page);
  const down = sink * (TAB_BAR + under);

  // Itself unmoved, so it is measured where the bar rests.
  const box = useRef<View>(null);
  const corner = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    placeBar(() => {
      const b = box.current?.getBoundingClientRect?.();
      if (b?.width) corner.current = { x: b.x + (b.width - width) / 2, y: b.y };
      const c = corner.current;
      return c && { corner: c, end: { x: c.x + add, y: c.y + BAR.cy + down, r: BAR.end + 3 * swell } };
    });
  });
  useLayoutEffect(() => () => placeBar(null), []);

  // The page is mounted before this runs, so its field is known in the same frame.
  const last = useRef({ name, shown });
  useLayoutEffect(() => {
    const was = last.current;
    last.current = { name, shown };
    if (t.reduceMotion) return land();
    if (was.name === name) return;
    if (name === 'add' && was.shown) fly('field');
    else if (was.name === 'add' && shown) fly('bar');
    // One already going home follows the bar out of sight. Any other has nowhere left to go.
    else if (name === 'add' || was.name === 'add') land();
  }, [name, shown, t.reduceMotion]);

  if (!shown && sink === 1) return null;
  return (
    <View ref={box} {...(shown ? null : INERT)} style={shown ? null : { position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View style={{ alignItems: 'center', paddingBottom: under, transform: down ? [{ translateY: down }] : undefined }}>
        <View style={{ width, height: TAB_BAR }}>
          <BarShape width={width} swell={swell} sink={sink} down={down} />
          {children}
        </View>
      </View>
    </View>
  );
}

/**
 * The lighter drop behind the current tab. The end facing the new tab goes
 * first and the other follows. It travels in tabs, not pixels, so a window
 * that changes size does not set it off.
 */
function Highlight({ width, index }: { width: number; index: number }) {
  const t = useTheme();
  const { cell } = barLayout(width);
  const at = useRef(index);
  const onward = index > at.current;
  const left = useTween(index, onward ? motion.blob : motion.pill);
  const right = useTween(index, onward ? motion.pill : motion.blob);
  // Judged from where it is, so one that is turned round midway never crosses itself.
  useLayoutEffect(() => {
    at.current = (left + right) / 2;
  }, [left, right]);

  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={width} height={TAB_BAR}>
        <Path d={glidePath({ left: 22 + left * cell, right: 22 + (right + 1) * cell, cy: BAR.cy, r: 25, rest: cell })} fill={t.dark ? '#d5dde4' : '#2e3b4c'} />
      </Svg>
    </View>
  );
}

/**
 * Three places and one action, as one drop: the end of the bar swells into Add.
 * It sits under the page, never over it.
 */
export function TabBar({ shown }: { shown: boolean }) {
  const t = useTheme();
  const nav = useNav();
  const width = Math.min(useWindowDimensions().width, 430);
  const { add, cell } = barLayout(width);
  const [held, setHeld] = useState(false);
  const away = useFlying();
  const off = t.dark ? '#55606d' : '#b4bfca';
  // The tab it was left on stays lit while the bar goes.
  const [tab, setTab] = useState(nav.route.name);
  // The walk also shows pages without a tab, and then the tab they are opened from is lit.
  const at = nav.guide === null ? null : GUIDE[nav.guide].at;
  const lit = at && at !== 'add' ? at : nav.route.name;
  if (shown && tab !== lit) setTab(lit);

  return (
    <BarBody width={width} shown={shown} held={held && shown}>
      <Highlight width={width} index={TAB_META.findIndex(({ key }) => key === tab)} />
      {TAB_META.map(({ key, label, Icon }, i) => {
        const on = tab === key;
        const color = on ? t.c.accFg : off;
        return (
          <Press
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            hitSlop={0}
            onPress={() => nav.go({ name: key } as Route)}
            style={{
              position: 'absolute',
              left: 22 + i * cell,
              top: 17,
              width: cell,
              height: 50,
              borderRadius: 25,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
            }}
          >
            <Icon size={20} color={color} />
            {/* The bar's height is fixed, so its labels stop growing before they are cut off. */}
            <Txt v="tab" c={color} maxFontSizeMultiplier={1.15} numberOfLines={1}>
              {label}
            </Txt>
          </Press>
        );
      })}
      <Press
        hitSlop={0}
        // The bar swells under it instead of the button shrinking.
        onPressIn={() => setHeld(true)}
        onPressOut={() => setHeld(false)}
        onPress={() => nav.go({ name: 'add' })}
        accessibilityLabel="Add topics or homework"
        style={{ position: 'absolute', left: add - 32, top: 10, width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' }}
      >
        {away ? null : <Plus size={28} color={t.c.accFg} />}
      </Press>
    </BarBody>
  );
}

/* ------------------------------------------------------------------- sheet */

const BULGE = 14;

/** In a browser a finger on these moves the sheet, not the page behind it. */
const GRIP = (Platform.OS === 'web' ? { touchAction: 'none', cursor: 'grab' } : null) as ViewStyle | null;
const HOLD = (Platform.OS === 'web' ? { overscrollBehavior: 'contain' } : null) as ViewStyle | null;

/** The sheet's surface, pushed up in the middle while it moves and flat whenever it is still. */
function SheetSurface({ open, width }: { open: boolean; width: number }) {
  const t = useTheme();
  // Starts down, because it is first drawn as the sheet sets off.
  const [up, setUp] = useState(false);
  useLayoutEffect(() => setUp(open), [open]);
  const p = useTween(up ? 1 : 0, up ? motion.sheetIn : motion.sheetOut, linear);
  if (p <= 0 || p >= 1) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -BULGE }}>
      <Svg width={width} height={BULGE + 1}>
        <Path d={surfacePath({ width, corner: radius.sheet, base: BULGE + 1, rise: 1 + (BULGE - 1) * Math.sin(Math.PI * p) })} fill={t.c.surf} />
      </Svg>
    </View>
  );
}

export function Sheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const side = Math.max(0, (width - space.column) / 2);
  const v = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = React.useState(open);

  /** How far it has been pulled from where it rests. */
  const pull = useRef(new Animated.Value(0)).current;
  const thrown = useRef(false);
  const room = useRef({ sheet: 0, view: 0, content: 0, y: 0 }).current;
  const [scrolls, setScrolls] = useState(false);
  const measure = () => setScrolls(room.content > room.view + 1);
  const now = useRef({ open, onClose, still: t.reduceMotion });
  now.current = { open, onClose, still: t.reduceMotion };
  const [drag] = useState(() => {
    const back = () => {
      if (now.current.still) pull.setValue(0);
      else Animated.spring(pull, { toValue: 0, speed: 16, bounciness: 0, overshootClamping: true, useNativeDriver: NATIVE_DRIVER }).start();
    };
    return PanResponder.create({
      // Anywhere on it, as long as what is in it cannot scroll up any further. A drag in a field selects its text.
      onMoveShouldSetPanResponderCapture: (e, g) =>
        now.current.open && g.dy > 6 && g.dy > 1.5 * Math.abs(g.dx) && room.y <= 0 && !/^(INPUT|TEXTAREA)$/.test((e.target as unknown as Element | null)?.tagName ?? ''),
      onPanResponderGrant: () => pull.stopAnimation(),
      onPanResponderMove: (_, g) => {
        if (Platform.OS === 'web') window.getSelection()?.removeAllRanges();
        pull.setValue(pulled(g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (!letsGo(g.dy, g.vy, room.sheet)) return back();
        thrown.current = true;
        now.current.onClose();
        // Whoever opened it may keep it open.
        setTimeout(() => {
          if (!now.current.open) return;
          thrown.current = false;
          back();
        }, 60);
      },
      onPanResponderTerminate: back,
      onPanResponderTerminationRequest: () => false,
    });
  });

  useEffect(() => {
    if (open) {
      setMounted(true);
      thrown.current = false;
      room.y = 0;
      pull.setValue(0);
      Animated.timing(v, {
        toValue: 1,
        duration: t.reduceMotion ? 0 : motion.sheetIn,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: NATIVE_DRIVER,
      }).start();
    } else if (mounted) {
      Animated.timing(v, {
        toValue: 0,
        duration: t.reduceMotion ? 0 : motion.sheetOut,
        // Let go of, it is already moving.
        easing: thrown.current ? Easing.out(Easing.quad) : Easing.bezier(0.4, 0, 1, 1),
        useNativeDriver: NATIVE_DRIVER,
      }).start(({ finished }) => finished && setMounted(false));
    }
  }, [mounted, open, pull, room, t.reduceMotion, v]);

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Animated.View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', opacity: Animated.multiply(v, pull.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: 'clamp' })) }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>
      <Animated.View
        {...drag.panHandlers}
        onLayout={(e) => {
          room.sheet = e.nativeEvent.layout.height;
        }}
        style={[
          {
            position: 'absolute',
            left: side,
            right: side,
            bottom: 0,
            maxHeight: height * 0.82,
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            backgroundColor: t.c.surf,
            paddingHorizontal: space.gutter,
            paddingTop: 10,
            paddingBottom: 34 + insets.bottom,
            transform: [{ translateY: Animated.add(v.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), pull) }],
          },
          t.sheetShadow,
        ]}
      >
        <SheetSurface open={open} width={width - 2 * side} />
        {/* Reaches past its own edges, so the handle is easy to get hold of. */}
        <View style={[{ marginTop: -10, marginHorizontal: -space.gutter, paddingTop: 10, paddingBottom: 16, alignItems: 'center' }, GRIP]}>
          <View style={{ width: 38, height: 4, borderRadius: radius.pill, backgroundColor: t.c.line }} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          // With nothing to scroll, the whole sheet can be dragged.
          scrollEnabled={scrolls}
          bounces={false}
          scrollEventThrottle={16}
          onScroll={(e) => {
            room.y = e.nativeEvent.contentOffset.y;
          }}
          onLayout={(e) => {
            room.view = e.nativeEvent.layout.height;
            measure();
          }}
          onContentSizeChange={(_, h) => {
            room.content = h;
            measure();
          }}
          style={HOLD}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/* ---------------------------------------------------------- back-and-title */

export function TitleBar({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: TOUCH }}>
        {onBack ? (
          <Press onPress={onBack} accessibilityLabel="Back" style={{ width: TOUCH, height: TOUCH, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
            <Back size={24} color={t.c.tx} />
          </Press>
        ) : (
          <Txt v="screenTitle" style={{ flex: 1 }}>
            {title}
          </Txt>
        )}
        {right}
      </View>
      {onBack ? <Txt v="screenTitle">{title}</Txt> : null}
      {subtitle ? (
        <Txt c={t.c.mut} style={{ marginTop: 6 }}>
          {subtitle}
        </Txt>
      ) : null}
    </View>
  );
}
