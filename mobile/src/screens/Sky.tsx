import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { addDays, daysBetween, formatLong, inWords } from '../engine/dates';
import { shine, SKY_WEEKS, skyOf, Star, starSize } from '../engine/sky';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { Night, useTheme } from '../theme/theme';
import { HUES, space } from '../theme/tokens';
import { mixHex } from '../ui/controlShape';
import { useTween } from '../ui/motion';
import { Press, Segmented, Txt } from '../ui/primitives';
import { TitleBar, useWide } from '../ui/shell';
import { useTopColour } from '../ui/topColour';

type Mode = 'keep' | 'stop';

/** Always night, whatever the app is set to: a star has to shine. */
export function SkyScreen() {
  return (
    <Night>
      <SkyPage />
    </Night>
  );
}

function SkyPage() {
  const t = useTheme();
  useTopColour(t.c.bg);
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { doc, day } = useStore();
  const width = Math.min(useWindowDimensions().width - (useWide() ? space.side : 0), 720);
  const [week, setWeek] = useState(0);
  const [mode, setMode] = useState<Mode>('keep');
  const [picked, setPicked] = useState<string | null>(null);
  const sky = useMemo(() => skyOf(doc, day, width), [doc, day, width]);
  const star = sky.stars.find((s) => s.topic.id === picked);
  const mixedUp = doc.pairs
    .flatMap((p) => (p.topic_a === picked ? [p.topic_b] : p.topic_b === picked ? [p.topic_a] : []))
    .flatMap((id) => sky.stars.find((s) => s.topic.id === id)?.topic.title ?? []);

  return (
    <View style={{ flex: 1, backgroundColor: t.c.bg }}>
      <View style={{ width, alignSelf: 'center', paddingHorizontal: space.gutter, paddingTop: insets.top + 16 }}>
        <TitleBar title="Memory sky" onBack={nav.back} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ width, alignSelf: 'center', paddingTop: 12, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        {sky.stars.length ? (
          <Stars sky={sky} week={week} mode={mode} picked={picked} onPick={(id) => setPicked((p) => (p === id ? null : id))} />
        ) : (
          <Txt c={t.c.mut} style={{ paddingHorizontal: space.gutter }}>
            Every topic you write down becomes a star here.
          </Txt>
        )}
      </ScrollView>
      <View style={{ width, alignSelf: 'center', paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: Math.max(16, insets.bottom + 8) }}>
        <View accessibilityLiveRegion="polite" style={{ minHeight: 74 }}>
          {star ? (
            <>
              <Txt v="section">{star.topic.title}</Txt>
              <Txt v="secondary" c={t.c.mut}>
                {about(star, week, mode, day)}
                {mixedUp.length ? ` Easy to mix up with ${mixedUp.join(' and ')}.` : ''}
              </Txt>
            </>
          ) : (
            <Txt v="secondary" c={t.c.mut}>
              A bright star is fresh in your memory, a big one lasts long, and a ring is not practised yet. Tap one to read about it.
            </Txt>
          )}
        </View>
        <Txt v="rowTitle" style={{ marginTop: 8 }}>
          {week ? `${week === 1 ? 'In a week' : `In ${week} weeks`}, ${formatLong(addDays(day, week * 7))}` : 'Today'}
        </Txt>
        <Ahead value={week} max={SKY_WEEKS} width={width - 2 * space.gutter} onChange={setWeek} />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { key: 'keep', label: 'Keep going' },
            { key: 'stop', label: 'Stop today' },
          ]}
        />
      </View>
    </View>
  );
}

/** What a star says for itself. An estimate, so never more exact than "about". */
function about(star: Star, week: number, mode: Mode, day: string): string {
  const { recall, days } = star.weeks[week][mode];
  if (recall === null) return week && mode === 'stop' ? 'Never practised, so there is nothing to keep.' : 'Not practised yet.';
  const left = daysBetween(day, star.topic.due_on);
  const chance = `About ${Math.round(recall * 100)}% likely to be remembered${week ? ' then' : ''}.`;
  const lasts = ` It holds for ${days === 1 ? 'a day' : `${Math.round(days)} days`} at a time.`;
  return `${chance}${lasts}${week || star.skill.paused_at ? '' : left <= 0 ? ' It comes back today.' : ` It comes back ${inWords(left)}.`}`;
}

/* --------------------------------------------------------------- the stars */

function Stars({ sky, week, mode, picked, onPick }: { sky: ReturnType<typeof skyOf>; week: number; mode: Mode; picked: string | null; onPick: (id: string) => void }) {
  const t = useTheme();
  const { doc } = useStore();
  const keep = useTween(mode === 'keep' ? 1 : 0);
  const { stars, names, width, height, cell } = sky;

  const looks = stars.map((s) => {
    const { keep: k, stop } = s.weeks[week];
    const hue = t.hue(s.skill.hue_index);
    const mix = (a: number, b: number) => b + (a - b) * keep;
    // Practised in one of the two futures only: a ring in the other.
    const recall = (keep >= 0.5 ? k : stop).recall === null ? null : mix(k.recall ?? 0, stop.recall ?? 0);
    const light = recall === null ? 0 : shine(recall);
    return { recall, r: starSize(mix(k.days, stop.days)), light, color: mixHex(mixHex(hue, t.c.bg, 0.3), mixHex(hue, '#ffffff', 0.5), light) };
  });
  const lines = names.map(({ skill }) => ({
    id: skill.id,
    color: mixHex(t.hue(skill.hue_index), '#ffffff', 0.25),
    d: stars
      .filter((s) => s.skill.id === skill.id)
      .map((s, i) => `${i ? 'L' : 'M'}${s.x.toFixed(2)} ${s.y.toFixed(2)}`)
      .join(''),
  }));
  const pairs = doc.pairs.flatMap((p) => {
    const a = stars.find((s) => s.topic.id === p.topic_a);
    const b = stars.find((s) => s.topic.id === p.topic_b);
    // Bent, so it does not lie along the line of a constellation.
    return a && b ? [{ id: p.id, d: `M${a.x} ${a.y}Q${(a.x + b.x) / 2 - (b.y - a.y) * 0.18} ${(a.y + b.y) / 2 + (b.x - a.x) * 0.18} ${b.x} ${b.y}` }] : [];
  });

  // Lines, then names over them, then the stars in front of both.
  return (
    <View style={{ width, height }}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          {lines.map((l) => (
            <Path key={l.id} d={l.d} fill="none" stroke={l.color} strokeWidth={1.5} strokeOpacity={0.45} strokeLinejoin="round" />
          ))}
          {pairs.map((p) => (
            <Path key={p.id} d={p.d} fill="none" stroke={t.c.mut} strokeWidth={1.5} strokeOpacity={0.7} strokeLinecap="round" strokeDasharray="1 6" />
          ))}
        </Svg>
      </View>
      {names.map(({ skill, y }) => (
        <Txt key={skill.id} v="section" accessibilityRole="header" c={mixHex(HUES[skill.hue_index % HUES.length], '#ffffff', 0.6)} style={{ position: 'absolute', left: space.gutter, right: space.gutter, top: y + 4 }} numberOfLines={1}>
          {skill.name}
        </Txt>
      ))}
      {stars.map((s, i) => {
        const w = cell - 6;
        const left = Math.max(4, Math.min(width - w - 4, s.x - w / 2));
        const { recall } = looks[i];
        return (
          <Press
            key={s.topic.id}
            scale={1}
            hitSlop={0}
            onPress={() => onPick(s.topic.id)}
            accessibilityState={{ selected: picked === s.topic.id }}
            accessibilityLabel={`${s.topic.title}, ${recall === null ? 'not practised yet' : `about ${Math.round(recall * 100)}% remembered`}`}
            style={{ position: 'absolute', left, top: s.y - 22, width: w, paddingTop: 42, minHeight: 78, alignItems: 'center' }}
          >
            <Txt v="badge" c={picked === s.topic.id ? t.c.tx : t.c.mut} numberOfLines={2} maxFontSizeMultiplier={1.15} style={{ fontWeight: '500', textAlign: 'center', backgroundColor: t.c.bg, paddingHorizontal: 3 }}>
              {s.topic.title}
            </Txt>
          </Press>
        );
      })}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          {stars.map((s, i) => {
            const { recall, r, light, color } = looks[i];
            return (
              <React.Fragment key={s.topic.id}>
                {light > 0 ? <Circle cx={s.x} cy={s.y} r={r * 2.1} fill={color} fillOpacity={0.12 * light} /> : null}
                {light > 0 ? <Circle cx={s.x} cy={s.y} r={r * 1.5} fill={color} fillOpacity={0.22 * light} /> : null}
                {/* The line stops at its edge. */}
                <Circle cx={s.x} cy={s.y} r={r} fill={recall === null ? t.c.bg : color} stroke={recall === null ? t.c.edge : t.c.bg} strokeWidth={1.5} />
                {picked === s.topic.id ? <Circle cx={s.x} cy={s.y} r={r + 6} fill="none" stroke={t.c.tx} strokeWidth={2} /> : null}
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- the weeks */

/** A drop on a line, moved a week at a time. */
function Ahead({ value, max, width, onChange }: { value: number; max: number; width: number; onChange: (v: number) => void }) {
  const t = useTheme();
  const r = 12;
  const at = r + (value / max) * (width - 2 * r);
  const pick = (x: number) => onChange(Math.max(0, Math.min(max, Math.round(((x - r) / (width - 2 * r)) * max))));
  const step = (by: number) => onChange(Math.max(0, Math.min(max, value + by)));
  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
      onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      accessible
      tabIndex={0}
      role="slider"
      aria-label="Weeks ahead"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...({
        onKeyDown: (e: { key?: string; preventDefault?: () => void }) => {
          const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
          if (!by) return;
          e.preventDefault?.();
          step(by);
        },
      } as object)}
      style={{ width, height: 48, justifyContent: 'center', marginBottom: 6 }}
    >
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: t.c.sunk }}>
        <View style={{ width: at, height: 6, borderRadius: 3, backgroundColor: t.c.acc }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: at - r, top: 24 - r, width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: t.c.acc }} />
    </View>
  );
}
