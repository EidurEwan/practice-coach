import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';

/** How far something has come, as a long drop filling up. The words beside it say the same. */
export function Level({ percent, color, height = 14 }: { percent: number; color: string; height?: number }) {
  const t = useTheme();
  return (
    <View aria-hidden style={{ height, borderRadius: height / 2, backgroundColor: t.c.sunk }}>
      {/* Never thinner than round. */}
      {percent > 0 ? <View style={{ width: `${percent}%`, minWidth: height, height, borderRadius: height / 2, backgroundColor: color }} /> : null}
    </View>
  );
}

/** A grade out of 10 that could fall anywhere along the drop. */
export function GradeSpan({ low, high, color, width, h = 14 }: { low: number; high: number; color: string; width: number; h?: number }) {
  const t = useTheme();
  const at = (g: number) => (g / 10) * (width - h);
  return (
    <View aria-hidden style={{ height: h, borderRadius: h / 2, backgroundColor: t.c.sunk }}>
      <View style={{ marginLeft: at(low), width: at(high) - at(low) + h, height: h, borderRadius: h / 2, backgroundColor: color }} />
    </View>
  );
}

/** Weeks as columns, Monday at the top. The more was done on a day, the bigger its drop. */
export function DayDots({ days, width, label }: { days: { day: string; count: number; future: boolean }[]; width: number; label: string }) {
  const t = useTheme();
  const cell = Math.min(28, width / Math.ceil(days.length / 7));
  const size = (count: number) => (cell / 2) * (count ? Math.min(0.88, 0.48 + 0.1 * count) : 0.16);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={cell * 7}>
        {days.map((d, i) =>
          d.future ? null : <Circle key={d.day} cx={(Math.floor(i / 7) + 0.5) * cell} cy={((i % 7) + 0.5) * cell} r={size(d.count)} fill={d.count ? t.c.acc : t.c.edge} />,
        )}
      </Svg>
    </View>
  );
}

/** Two futures from the same point, 0 to 100% from bottom to top. Keeping on is the solid one. */
export function TwoFutures({ keep, stop, width, label }: { keep: number[]; stop: number[]; width: number; label: string }) {
  const t = useTheme();
  const height = 120;
  const pad = 5;
  const x = (i: number) => pad + (i / (keep.length - 1)) * (width - 2 * pad);
  const y = (r: number) => pad + (1 - r) * (height - 2 * pad);
  const line = (rs: number[]) => rs.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(r).toFixed(2)}`).join('');
  const end = keep.length - 1;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={height}>
        <Path d={line(stop)} fill="none" stroke={t.c.edge} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 8" />
        <Path d={line(keep)} fill="none" stroke={t.c.acc} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={x(end)} cy={y(stop[end])} r={pad} fill={t.c.edge} />
        <Circle cx={x(end)} cy={y(keep[end])} r={pad} fill={t.c.acc} />
      </Svg>
    </View>
  );
}
