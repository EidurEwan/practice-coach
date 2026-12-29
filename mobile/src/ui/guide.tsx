import React, { useRef, useState } from 'react';
import { Platform, useWindowDimensions, View, ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { GUIDE } from '../nav/guide';
import { useNav } from '../nav/router';
import { useTheme } from '../theme/theme';
import { motion, TOUCH } from '../theme/tokens';
import { BAR, barLayout } from './barShape';
import { useTween } from './motion';
import { Press, Row, Txt } from './primitives';

/** The space between the bar and what hangs over it, and the bar's own height (TAB_BAR in shell, which imports this). */
const GAP = 12;
const BAR_HEIGHT = 84;
const SIDE = 16;

const linear = (p: number) => p;
const INERT = (Platform.OS === 'web' ? { inert: true } : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' }) as ViewProps;

/** A drop of the bar's own ink with the words for this stop. It swells open, and to the size of what it says. */
function GuideDrop({ wide }: { wide?: boolean }) {
  const t = useTheme();
  const { guide, look } = useNav();
  const [tall, setTall] = useState(0);
  const h = useTween(guide === null ? 0 : tall, motion.blob);

  // The words fade over from one stop to the next. The last ones stay while it closes.
  const [words, setWords] = useState({ now: guide ?? 0, before: guide ?? 0, turn: 0 });
  if (guide !== null && guide !== words.now) setWords({ now: guide, before: h ? words.now : guide, turn: words.turn + 1 });
  const p = useTween(words.turn, motion.pill, linear) - words.turn;
  const stop = GUIDE[p < -0.5 ? words.before : words.now];
  const seen = Math.min(1, Math.abs(2 * p + 1));

  if (guide === null && h === 0) return null;
  const last = words.now === GUIDE.length - 1;
  return (
    <View {...(guide === null ? INERT : null)} style={{ height: h, borderRadius: Math.min(26, h / 2), backgroundColor: t.c.bar, overflow: 'hidden' }}>
      <View
        onLayout={(e) => setTall(e.nativeEvent.layout.height)}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 }}
      >
        <View accessibilityLiveRegion="polite" style={{ opacity: seen }}>
          <Txt v="section" c={t.c.barFg} accessibilityRole="header">
            {stop.title}
          </Txt>
          <Txt v="secondary" c={t.c.barFg} style={{ marginTop: 2 }}>
            {(wide && stop.aboutWide) || stop.about}
          </Txt>
        </View>
        <Row style={{ justifyContent: 'space-between', marginTop: 6 }}>
          {last ? (
            <View />
          ) : (
            <Press onPress={() => look(null)} hitSlop={0} style={{ minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center' }}>
              <Txt v="secondary" c={t.c.barFg}>
                End tour
              </Txt>
            </Press>
          )}
          <Press onPress={() => look(last ? null : words.now + 1)} hitSlop={0} style={{ minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center', alignItems: 'flex-end' }}>
            <Txt v="heading" c={t.c.barFg}>
              {last ? 'Done' : 'Next'}
            </Txt>
          </Press>
        </Row>
      </View>
    </View>
  );
}

/** In the side menu it stands under the places it talks about, over none of the page. */
export function SideGuide() {
  return (
    <View style={{ marginTop: 20 }}>
      <GuideDrop wide />
    </View>
  );
}

/** Over the bar, joined to it at the place it talks about. */
export function BarGuide() {
  const t = useTheme();
  const { guide } = useNav();
  const width = Math.min(useWindowDimensions().width, 430);
  const under = Math.max(0, useSafeAreaInsets().bottom - 8);
  const { add, cell } = barLayout(width);
  const last = useRef(0);
  if (guide !== null) last.current = guide;
  const { at } = GUIDE[last.current];
  const x = useTween(at === 'add' ? add : 22 + (['today', 'plan', 'subjects'].indexOf(at) + 0.5) * cell);
  const hold = useTween(guide === null ? 0 : 1, motion.pill);
  // The round end stands a little higher than the bar.
  const foot = BAR.cy - BAR.r + (at === 'add' ? 1 : 2);
  // Narrower there too, short of the drop's own corner.
  const flare = useTween(at === 'add' ? 14 : 20);
  const [w, m] = [flare * hold, 10 * hold];
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: under + BAR_HEIGHT, alignItems: 'center' }}>
      <View pointerEvents="box-none" style={{ width, paddingHorizontal: SIDE }}>
        <GuideDrop />
        {hold ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: -GAP - 4 }}>
            <Svg width={width} height={GAP + 6}>
              <Path
                d={`M${x - w} 0V2Q${x - m} 2 ${x - m} ${2 + foot / 2}Q${x - m} ${2 + foot} ${x - w} ${2 + foot}H${x + w}Q${x + m} ${2 + foot} ${x + m} ${2 + foot / 2}Q${x + m} 2 ${x + w} 2V0Z`}
                fill={t.c.bar}
              />
            </Svg>
          </View>
        ) : null}
      </View>
    </View>
  );
}
