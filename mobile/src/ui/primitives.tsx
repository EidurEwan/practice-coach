import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { HIT_SLOP, motion, NATIVE_DRIVER, ON_HUE, radius, TOUCH, type, uiFont } from '../theme/tokens';
import { ahead, behind, covered, fillInset, mixHex, stretchPath } from './controlShape';
import { Icon, IconName, SubjectBadge } from './icon';
import { Circle } from './metaball';
import { useBlobs, useTween } from './motion';

/* -------------------------------------------------------------------- text */

type TxtProps = TextProps & {
  v?: keyof typeof type;
  c?: string;
  children?: React.ReactNode;
};

/** All type comes off the scale; `c` is the only per-call colour decision. */
export function Txt({ v = 'body', c, style, children, ...rest }: TxtProps) {
  const t = useTheme();
  const { fontWeight, fontFamily, ...look } = StyleSheet.flatten([type[v] as TextStyle, { color: c ?? t.c.tx }, style]);
  return (
    <Text {...rest} style={[look, { fontFamily: fontFamily ?? uiFont(fontWeight) }]}>
      {children}
    </Text>
  );
}

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Txt v="label" style={style}>
      {children}
    </Txt>
  );
}

/* ------------------------------------------------------------------- press */

type PressProps = PressableProps & {
  /** How far the press scales down. 0.97 for buttons, 0.94 for round ones. */
  scale?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

/**
 * Every tappable thing in the app dips by the same amount for the same time.
 * The transform sits on the pressable itself so callers can lay it out — a
 * wrapper would swallow `flex: 1`.
 */
export function Press({ scale = 0.97, style, children, ...rest }: PressProps) {
  const t = useTheme();
  const v = useRef(new Animated.Value(1)).current;

  const to = (value: number) =>
    Animated.timing(v, {
      toValue: value,
      duration: t.reduceMotion ? 0 : motion.press,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: NATIVE_DRIVER,
    }).start();

  return (
    <AnimatedPressable
      accessibilityRole="button"
      hitSlop={HIT_SLOP}
      onPressIn={() => to(scale)}
      onPressOut={() => to(1)}
      {...rest}
      style={[style, { transform: [{ scale: v }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* --------------------------------------------------------------- animation */

/**
 * Disclosures drop in from above. Screens and lists do not animate on entry —
 * content that is already loaded should simply be there.
 */
function Enter({
  children,
  delay = 0,
  from = 10,
  duration = motion.rise,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  from?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const v = useRef(new Animated.Value(t.reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (t.reduceMotion) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [delay, duration, t.reduceMotion, v]);

  return (
    <Animated.View
      style={[
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function Disclose({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Enter from={-6} duration={motion.disclose} style={style}>
      {children}
    </Enter>
  );
}

/**
 * The mark on what is chosen, on its way to a new choice: its front goes ahead
 * and its back follows. Places are counted, not measured, so only a new choice
 * moves it and never a new layout. At rest the control draws the mark itself.
 */
export function useTravel(to: Circle | null, on: string) {
  const target = to ? [{ ...to, key: 'mark', color: '' }] : [];
  const [front] = useBlobs(target, on, { ease: ahead });
  const [back] = useBlobs(target, on, { ease: behind });
  const there = (c?: Circle) => (to && c ? c.x === to.x && c.y === to.y && c.r === to.r : !to && !c);
  return { front, back, moving: !there(front) || !there(back) };
}

function useSize() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s?.width === width && s.height === height ? s : { width, height }));
  };
  return [size, onLayout] as const;
}

/* ------------------------------------------------------------------- shell */

export function Card({
  children,
  style,
  padding = 18,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
}) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.c.sunk, borderRadius: radius.card, padding }, style]}>
      {children}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: t.c.line }, style]} />;
}

export function Row({
  children,
  gap = 8,
  style,
  align = 'center',
}: {
  children: React.ReactNode;
  gap?: number;
  align?: ViewStyle['alignItems'];
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[{ flexDirection: 'row', alignItems: align, gap }, style]}>{children}</View>;
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />;
}

/** One line of a list: a subject, a name, and when. */
export function LineItem({ color, icon, title, note, children }: { color: string; icon?: IconName; title: string; note?: string; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ minHeight: 46, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {icon ? <SubjectBadge icon={icon} color={color} /> : <Dot color={color} size={20} />}
      <Txt v="rowTitle" style={{ flex: 1 }}>
        {title}
      </Txt>
      {note ? (
        <Txt v="secondary" c={t.c.mut}>
          {note}
        </Txt>
      ) : null}
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ badges */

export function Badge({ text, fg, bg }: { text: string; fg?: string; bg?: string }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.badge, backgroundColor: bg ?? t.c.sunk }}>
      <Txt v="badge" c={fg ?? t.c.fnt}>
        {text}
      </Txt>
    </View>
  );
}

/* ------------------------------------------------------------------- chips */

const CHIP_PAD = 16;

export function Chip({
  label,
  selected,
  onPress,
  hue,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** A subject's colour, which it fills with when chosen. */
  hue?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const [size, onLayout] = useSize();
  const target = selected ? 1 : 0;
  const p = useTween(target, motion.blob, ahead);
  const filling = !!size && p !== target;
  const fill = hue ?? t.c.acc;
  const text = (c: string) => (
    <Txt v="secondary" c={c} numberOfLines={1} style={{ fontWeight: '500' }}>
      {label}
    </Txt>
  );
  const chosen = text(hue ? ON_HUE : t.c.accFg);

  return (
    <Press
      onPress={onPress}
      onLayout={onLayout}
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      style={[
        {
          minHeight: TOUCH,
          maxWidth: '100%',
          paddingHorizontal: CHIP_PAD,
          borderRadius: radius.chip,
          justifyContent: 'center',
          backgroundColor: selected && !filling ? fill : t.c.sunk,
        },
        style,
      ]}
    >
      {selected && !filling ? chosen : text(t.c.tx)}
      {filling ? (
        <ChipFill inset={fillInset(p, size.width, size.height)} color={fill} pad={StyleSheet.flatten(style)?.paddingHorizontal ?? CHIP_PAD}>
          {chosen}
        </ChipFill>
      ) : null}
    </Press>
  );
}

/**
 * The fill carries its own copy of the label and cuts it off at its edge, so
 * every letter is in the colour that reads on what is behind it.
 */
function ChipFill({ inset: { x, y }, color, pad, children }: { inset: { x: number; y: number }; color: string; pad: ViewStyle['paddingHorizontal']; children: React.ReactNode }) {
  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: x, right: x, top: y, bottom: y, borderRadius: radius.chip, overflow: 'hidden', backgroundColor: color }}
    >
      <View style={{ position: 'absolute', left: -x, right: -x, top: -y, bottom: -y, paddingHorizontal: pad, justifyContent: 'center' }}>{children}</View>
    </View>
  );
}

/* -------------------------------------------------------------- segmented */

/** Between the options, and around them. */
const SEG_GAP = 4;

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  height = TOUCH,
}: {
  /** With an icon, that is what is seen and the label is only its name. */
  options: { key: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (key: T) => void;
  height?: number;
}) {
  const t = useTheme();
  const [size, onLayout] = useSize();
  const chosen = options.findIndex((o) => o.key === value);
  const { front, back, moving } = useTravel(chosen < 0 ? null : { x: chosen, y: 0, r: 1 }, value);
  const travelling = moving && !!size && !!front && !!back;
  // Every option is as wide as the next, so the row's width gives them all.
  const width = size ? (size.width - SEG_GAP * (options.length + 1)) / options.length : 0;
  const left = (place: number) => SEG_GAP + place * (width + SEG_GAP);

  return (
    <View onLayout={onLayout} style={{ flexDirection: 'row', gap: SEG_GAP, backgroundColor: t.c.sunk, borderRadius: radius.input, padding: SEG_GAP }}>
      {travelling ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={size.width} height={size.height}>
            <Path
              d={stretchPath(left(front.x), left(back.x), { width, height: size.height - 2 * SEG_GAP, top: SEG_GAP, corner: radius.chip })}
              fill={t.c.raised}
            />
          </Svg>
        </View>
      ) : null}
      {options.map((o, i) => {
        const on = o.key === value;
        const lit = travelling ? covered(i, front.x, back.x) : on ? 1 : 0;
        return (
          <Press
            key={o.key}
            scale={0.98}
            onPress={() => onChange(o.key)}
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              minHeight: height,
              borderRadius: radius.chip,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on && !travelling ? t.c.raised : 'transparent',
            }}
          >
            {o.icon ? (
              <Icon name={o.icon} size={20} color={mixHex(t.c.mut, t.c.tx, lit)} />
            ) : (
              <Txt v="secondary" c={mixHex(t.c.mut, t.c.tx, lit)} style={{ fontWeight: '600' }} numberOfLines={1}>
                {o.label}
              </Txt>
            )}
          </Press>
        );
      })}
    </View>
  );
}

/* ----------------------------------------------------------------- buttons */

export function PrimaryButton({
  label,
  onPress,
  disabled,
  tone,
  style,
  icon,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  /**
   * `done` is the confirmed state a form settles into after it commits.
   * `danger` is for an action that destroys something and cannot be undone —
   * it reads as a button rather than a link so it can be the primary action on
   * a confirmation, while never being mistaken for the accent one.
   */
  tone?: 'accent' | 'dark' | 'surface' | 'done' | 'danger';
  style?: StyleProp<ViewStyle>;
  icon?: React.ReactNode;
}) {
  const t = useTheme();
  const look = {
    accent: { bg: t.c.acc, fg: t.c.accFg, border: 'transparent' },
    dark: { bg: t.c.tx, fg: t.c.bg, border: 'transparent' },
    surface: { bg: t.c.surf, fg: t.c.tx, border: t.c.line },
    done: { bg: t.c.grnT, fg: t.c.grn, border: 'transparent' },
    danger: { bg: t.c.redT, fg: t.c.red, border: t.c.red },
  }[tone ?? 'accent'];

  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      style={[
        {
          minHeight: 56,
          borderRadius: radius.button,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 9,
          paddingHorizontal: 16,
          backgroundColor: look.bg,
          borderWidth: look.border === 'transparent' ? 0 : 1,
          borderColor: look.border,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon}
      <Txt v="heading" c={look.fg} style={{ textAlign: 'center' }}>
        {label}
      </Txt>
    </Press>
  );
}

export function TextButton({
  label,
  onPress,
  color,
  style,
}: {
  label: string;
  onPress?: () => void;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Press
      onPress={onPress}
      style={[{ minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Txt v={color ? 'body' : 'secondary'} c={color ?? t.c.mut} style={{ fontWeight: color ? '600' : '400' }}>
        {label}
      </Txt>
    </Press>
  );
}

/** A small filled button with an icon and its words, for the top of a page. */
export function PillButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} style={{ minHeight: TOUCH, paddingLeft: 14, paddingRight: 18, borderRadius: TOUCH / 2, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.c.surf }}>
      <Icon name={icon} size={22} color={t.c.tx} />
      <Txt v="rowTitle">{label}</Txt>
    </Press>
  );
}

/** A button that is only an icon. It always has a name, for whoever cannot see it. */
export function IconButton({ name, label, onPress, color, size = 24, expanded, edge }: { name: IconName; label: string; onPress: () => void; color?: string; size?: number; expanded?: boolean; edge?: 'left' | 'right' }) {
  const t = useTheme();
  // At an edge the drawing lines up with the page, and the room for the finger reaches past it.
  const out = -(TOUCH - size) / 2;
  return (
    <Press
      onPress={onPress}
      hitSlop={0}
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      style={{ width: TOUCH, height: TOUCH, marginLeft: edge === 'left' ? out : 0, marginRight: edge === 'right' ? out : 0, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={name} size={size} color={color ?? t.c.mut} />
    </Press>
  );
}

/* ------------------------------------------------------------------ inputs */

export function Field({
  value,
  onChangeText,
  placeholder,
  label,
  name,
  hint,
  secure,
  autoCapitalize = 'sentences',
  keyboardType,
  onSubmitEditing,
  multiline,
  keepFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  label?: string;
  /** What a screen reader calls it, when the label is drawn elsewhere. */
  name?: string;
  hint?: string;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
  keyboardType?: 'default' | 'email-address' | 'number-pad';
  onSubmitEditing?: () => void;
  /** For pasting a list: grows to a few lines and wraps instead of scrolling sideways. */
  multiline?: boolean;
  /** Enter submits without closing the keyboard, for adding several in a row. */
  keepFocus?: boolean;
}) {
  const t = useTheme();
  const [focused, setFocused] = React.useState(false);
  return (
    <View>
      {label ? (
        <Row gap={8} align="baseline" style={{ marginBottom: 7 }}>
          {/* Quieter than what is typed under it. */}
          <Txt v="small" c={t.c.mut} style={{ fontWeight: '500' }}>
            {label}
          </Txt>
          <View style={{ flex: 1 }} />
          {hint ? (
            <Txt v="small" c={t.c.fnt}>
              {hint}
            </Txt>
          ) : null}
        </Row>
      ) : null}
      <View
        style={{
          minHeight: 56,
          borderRadius: radius.input,
          backgroundColor: 'transparent',
          borderWidth: 2,
          // Focus is the only thing that moves on a field.
          borderColor: focused ? t.c.acc : t.c.edge,
          justifyContent: 'center',
          paddingHorizontal: 20,
        }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={t.c.fnt}
          secureTextEntry={secure}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardType={keyboardType}
          onSubmitEditing={onSubmitEditing}
          blurOnSubmit={keepFocus ? false : undefined}
          multiline={multiline}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label ?? name ?? placeholder}
          // The field draws its own focus ring; the browser's would sit on top of it.
          style={[
            { fontFamily: uiFont(), fontSize: 17, color: t.c.tx, paddingVertical: 12, minWidth: 0 },
            multiline ? { minHeight: 132, textAlignVertical: 'top', lineHeight: 22 } : null,
            NO_OUTLINE,
          ]}
        />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ toggle */

const KNOB = { width: 26, height: 26, top: 4, corner: 13 };
const KNOB_TRAVEL = 22;

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  const t = useTheme();
  const { front, back, moving } = useTravel({ x: value ? 1 : 0, y: 0, r: 1 }, String(value));
  const p = moving ? (front.x + back.x) / 2 : value ? 1 : 0;
  const knob = mixHex('#ffffff', t.c.accFg, p);
  const left = (place: number) => KNOB.top + place * KNOB_TRAVEL;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      hitSlop={HIT_SLOP}
      style={{ width: 56, height: 34, borderRadius: radius.pill, backgroundColor: mixHex('#74818f', t.c.acc, p) }}
    >
      {moving ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={56} height={34}>
            <Path d={stretchPath(left(front.x), left(back.x), KNOB)} fill={knob} />
          </Svg>
        </View>
      ) : (
        <View style={{ position: 'absolute', top: KNOB.top, left: left(p), width: KNOB.width, height: KNOB.height, borderRadius: radius.pill, backgroundColor: knob }} />
      )}
    </Pressable>
  );
}

/* -------------------------------------------------------------------- pips */

export function Pips({ pips, color }: { pips: { filled: boolean; width: number }[]; color: string }) {
  const t = useTheme();
  return (
    <Row gap={3}>
      {pips.map((p, i) => (
        <View
          key={i}
          style={{
            width: p.width,
            height: 5,
            borderRadius: radius.pill,
            backgroundColor: p.filled ? color : t.c.sunk,
          }}
        />
      ))}
    </Row>
  );
}

/* ------------------------------------------------------------ capacity bar */

/**
 * Sweeps on mount and animates whenever the day's load changes. Driven by
 * scaleX rather than width so it runs on the UI thread — a width animation
 * needs the JS thread, which is the one thing busy while the app is opening.
 */
export function CapacityBar({ ratio }: { ratio: number }) {
  const t = useTheme();
  const target = Math.max(0, Math.min(1, ratio));
  const v = useRef(new Animated.Value(t.reduceMotion ? target : 0)).current;

  useEffect(() => {
    Animated.timing(v, {
      toValue: target,
      duration: t.reduceMotion ? 0 : motion.rise,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [t.reduceMotion, target, v]);

  return (
    <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: t.c.sunk, overflow: 'hidden' }}>
      <Animated.View
        style={{
          height: '100%',
          width: '100%',
          borderRadius: radius.pill,
          backgroundColor: t.c.acc,
          transformOrigin: 'left',
          transform: [{ scaleX: v }],
        }}
      />
    </View>
  );
}
