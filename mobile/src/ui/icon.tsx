import React from 'react';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { ON_HUE } from '../theme/tokens';
import { IconName, ICONS } from './iconPaths';

export type { IconName } from './iconPaths';

/** The lines of an icon, for inside a drawing. `x` and `y` are its middle. */
export function IconMark({ name, color, weight = 2, size = 24, x = 12, y = 12, opacity }: { name: IconName; color: string; weight?: number; size?: number; x?: number; y?: number; opacity?: number }) {
  const { s, f } = ICONS[name] as { s?: string; f?: string };
  const k = size / 24;
  return (
    <G opacity={opacity} transform={k === 1 && x === 12 && y === 12 ? undefined : `translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`}>
      {f ? <Path d={f} fill={color} /> : null}
      {s ? <Path d={s} fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" /> : null}
    </G>
  );
}

/** An icon on its own. What it stands for is said by what holds it, or by `label`. */
export function Icon({ name, size = 24, color, weight, label }: { name: IconName; size?: number; color: string; weight?: number; label?: string }) {
  return (
    <View
      {...(label ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const, 'aria-hidden': true })}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <IconMark name={name} color={color} weight={weight} />
      </Svg>
    </View>
  );
}

/** A subject's icon on a circle in its colour. */
export function SubjectBadge({ icon, color, size = 32 }: { icon: IconName; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}>
      <Icon name={icon} size={Math.round(size * 0.62)} color={ON_HUE} />
    </View>
  );
}
