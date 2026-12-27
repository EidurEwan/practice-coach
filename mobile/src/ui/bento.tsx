import React, { createContext, useContext } from 'react';
import { StyleProp, useWindowDimensions, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';
import { useWide } from './shell';

const GAP = 20;
const EDGE = 18;

/** What the page has across, and how many panels fit beside each other in it. One on a phone. */
export function useGrid(): { room: number; columns: number } {
  const window = useWindowDimensions().width - (useWide() ? space.side : 0);
  const room = Math.min(window, space.grid) - 2 * space.gutter;
  const columns = room >= 940 ? 3 : room >= 620 ? 2 : 1;
  return { room: columns > 1 ? room : Math.min(room, space.column - 2 * space.gutter), columns };
}

/** For the page around a grid, which is wider than a column of text. */
export function useGridPage(): ViewStyle | null {
  return useGrid().columns > 1 ? { maxWidth: space.grid } : null;
}

const Inside = createContext(0);
/** The width inside the panel this is on, for what has to be drawn to size. */
export const usePanelWidth = () => useContext(Inside);

/** What belongs together, on one surface over the coloured world. `width` is what the panel has across, for what is drawn to size in it. */
export function Panel({ children, style, width }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; width?: number }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.c.surf, borderRadius: radius.card, paddingHorizontal: EDGE, paddingVertical: 16 }, style]}>
      {width ? <Inside.Provider value={width - 2 * EDGE}>{children}</Inside.Provider> : children}
    </View>
  );
}

const LONG = 76;
const FLARE = 21;

/** Holds two panels together the way a neck holds two drops. Across the gap, or down it. */
function Neck({ down, style }: { down?: boolean; style: ViewStyle }) {
  const t = useTheme();
  const m = GAP / 2;
  const [w, h] = [GAP + 2, LONG];
  // A hair wider than the gap, so no line shows where it meets the panels.
  const d = `M-1 0H0Q0 ${FLARE} ${m} ${FLARE}Q${GAP} ${FLARE} ${GAP} 0H${GAP + 1}V${h}H${GAP}Q${GAP} ${h - FLARE} ${m} ${h - FLARE}Q0 ${h - FLARE} 0 ${h}H-1Z`;
  return (
    <View pointerEvents="none" style={[{ position: 'absolute' }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={down ? h : w} height={down ? w : h} viewBox={down ? `0 -1 ${h} ${w}` : `-1 0 ${w} ${h}`}>
        <Path d={d} fill={t.c.surf} transform={down ? `matrix(0 1 1 0 0 0)` : undefined} />
      </Svg>
    </View>
  );
}

type Weighted = { weight?: number };

/**
 * Panels under each other on a phone, and on anything wider a grid that is one
 * liquid shape: rows in reading order, each filled from side to side, a panel as
 * wide as its `weight` asks. `bare` leaves the panels out on a phone.
 */
export function Bento({ children, per, bare, gap = 14, style }: { children: React.ReactNode; per?: number; bare?: boolean; gap?: number; style?: StyleProp<ViewStyle> }) {
  const { room, columns } = useGrid();
  const items = React.Children.toArray(children).filter(React.isValidElement) as React.ReactElement<Weighted>[];
  if (columns === 1) {
    return (
      <View style={[bare ? null : { gap }, style]}>
        {bare ? items : items.map((x) => (
          <Panel key={x.key}>
            <Inside.Provider value={room - 2 * EDGE}>{x}</Inside.Provider>
          </Panel>
        ))}
      </View>
    );
  }

  const n = Math.min(columns, per ?? columns);
  const rows: React.ReactElement<Weighted>[][] = [];
  items.forEach((x, i) => (i % n ? rows[rows.length - 1].push(x) : rows.push([x])));
  // One left over would be a very long panel, so the last two rows share.
  if (n > 2 && rows.length > 1 && rows[rows.length - 1].length === 1) rows[rows.length - 1].unshift(rows[rows.length - 2].pop()!);
  return (
    <View style={[{ gap: GAP }, style]}>
      {rows.map((row, y) => {
        const all = row.reduce((sum, x) => sum + (x.props.weight ?? 1), 0);
        const free = room - GAP * (row.length - 1);
        return (
          <View key={row[0].key} style={{ flexDirection: 'row', gap: GAP }}>
            {row.map((x, i) => {
              const width = (free * (x.props.weight ?? 1)) / all;
              return (
                <View key={x.key} style={{ width }}>
                  <Panel style={{ flex: 1, paddingVertical: 20 }}>
                    <Inside.Provider value={width - 2 * EDGE}>{x}</Inside.Provider>
                  </Panel>
                  {i ? <Neck style={{ left: -GAP - 1, top: '50%', marginTop: -LONG / 2 }} /> : null}
                  {/* From side to side, so it runs through the rows like one stream. */}
                  {y && i === (y % 2 ? row.length - 1 : 0) ? <Neck down style={{ top: -GAP - 1, ...(y % 2 ? { right: 56 } : { left: 56 }) }} /> : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}
