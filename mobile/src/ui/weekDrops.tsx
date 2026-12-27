import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import { formatShort } from '../engine/dates';
import { Week } from '../engine/weeks';
import { useTheme } from '../theme/theme';
import { Bridge, useDrawId } from './bridge';
import { usePanelWidth } from './bento';
import { Txt } from './primitives';

/** The widest a week's drop gets, so a few of them do not turn into balloons. */
const WIDEST = 22;
/** How tall the fullest week is. */
const TALL = 76;
/** Room a month's name needs before the next one. */
const NAME = 36;

/**
 * One long drop a week, taller the more is in it. An exam sits on its week as a
 * drop in the subject's colour, and days off are a pale one.
 */
export function WeekDrops({ weeks, label }: { weeks: Week[]; label: string }) {
  const t = useTheme();
  const id = useDrawId();
  const width = usePanelWidth();
  const cell = Math.min(WIDEST * 2, width / weeks.length);
  const r = Math.min(WIDEST, cell * 0.68) / 2;
  const most = Math.max(1, ...weeks.map((w) => w.count));
  /** From one drop resting on another to the next. */
  const step = 2 * r + 2;

  const columns = weeks.map((w, i) => {
    // The middle of its upper end, up from the middle of its lower one.
    const reach = (TALL - 2 * r) * (w.count / most);
    const colours = [...w.exams.map((s) => t.hue(s.hue_index)), ...(w.off ? [t.c.edge] : [])];
    const marks = colours.map((color, k) => ({ color, up: w.count ? reach + (k + 1) * step : k * step }));
    return { key: w.from, x: (i + 0.5) * cell, count: w.count, reach, marks };
  });
  const height = Math.max(...columns.map((c) => Math.max(c.count ? c.reach : 0, ...c.marks.map((m) => m.up)))) + 2 * r + 2;
  const floor = height - r - 1;

  let taken = -Infinity;
  const names = weeks.flatMap((w, i) => {
    const month = formatShort(w.from).split(' ')[2];
    const x = columns[i].x - r;
    if ((i && month === formatShort(weeks[i - 1].from).split(' ')[2]) || x < taken || (i && x + NAME > width)) return [];
    taken = x + NAME;
    return [{ x, text: i ? month : 'Now' }];
  });

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={height}>
        {columns.map((c, i) => {
          const [first] = c.marks;
          const head = { x: c.x, y: floor - c.reach, r };
          return (
            <React.Fragment key={c.key}>
              {c.count ? (
                <>
                  <Rect x={c.x - r} y={head.y - r} width={2 * r} height={c.reach + 2 * r} rx={r} fill={t.c.acc} />
                  {first ? <Bridge id={`${id}${i}`} a={head} b={{ x: c.x, y: floor - first.up, r }} from={t.c.acc} to={first.color} /> : null}
                </>
              ) : first ? null : (
                <Circle cx={c.x} cy={floor} r={Math.max(2, r * 0.35)} fill={t.c.edge} />
              )}
              {c.marks.map((m, k) => (
                <Circle key={k} cx={c.x} cy={floor - m.up} r={r} fill={m.color} />
              ))}
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={{ height: 20, marginTop: 4 }}>
        {names.map((n) => (
          <Txt key={n.x} v="small" c={t.c.mut} style={{ position: 'absolute', left: n.x }}>
            {n.text}
          </Txt>
        ))}
      </View>
    </View>
  );
}
