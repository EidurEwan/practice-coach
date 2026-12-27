import React, { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TextInput, TextStyle, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { daysBetween, inWords } from '../engine/dates';
import { LogEntry, Skill } from '../engine/types';
import { canTakeBack } from '../store/rules';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { motion, TOUCH, uiFont } from '../theme/tokens';
import { Bridge, useDrawId } from './bridge';
import { Strand } from './drops';
import { Close, Plus } from './icons';
import { pillPath } from './metaball';
import { useTween } from './motion';
import { dropField, placeField, useFlying } from './plusFlight';
import { Chip, Press, Row, Txt } from './primitives';
import { fallAt } from './strandShape';

/** What adding is made of, shared by Add and setup: a subject, one line, and the list so far. */

export function SubjectChips({ skills, value, onChange }: { skills: Skill[]; value: string; onChange: (id: string) => void }) {
  const t = useTheme();
  return (
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      {skills.map((s) => (
        <Chip key={s.id} label={s.name} hue={t.hue(s.hue_index)} selected={s.id === value} onPress={() => onChange(s.id)} />
      ))}
    </Row>
  );
}

const NO_OUTLINE = { outlineStyle: 'none' } as unknown as TextStyle;

/** The middle of the round end, down from the top of the field and in from its right. */
const END_Y = 34;
const END_IN = 33;
const END_R = 25;
/** Where a strand under the field has its drops. */
const LIST_X = 10;
/** Room around the field for its end to swell into. */
const PAD = 4;

/**
 * The outline. Its end swells while it is held, and its waist fills out a little
 * with focus. While its button is `away` the end stands open for it.
 */
function FieldShape({ width, focused, held, disabled, away }: { width: number; focused: boolean; held: boolean; disabled?: boolean; away: boolean }) {
  const t = useTheme();
  const swell = useTween(held ? 2 : 0, motion.press);
  const open = useTween(away ? 3 : 0, motion.pill);
  const ease = useTween(focused ? 4 : 0);
  const cx = width - END_IN;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -PAD, top: -PAD }}>
      <Svg width={width + 2 * PAD} height={68 + 2 * PAD} viewBox={`${-PAD} ${-PAD} ${width + 2 * PAD} ${68 + 2 * PAD}`}>
        <Path
          d={pillPath({ left: 1, right: cx - 73 + ease, cy: END_Y, r: 28, bx: cx, br: 32 + Math.max(swell, open) })}
          fill="none"
          stroke={focused ? t.c.acc : t.c.edge}
          strokeWidth={2}
        />
        {away ? null : <Circle cx={cx} cy={END_Y} r={END_R + swell} fill={disabled ? t.c.edge : t.c.acc} />}
      </Svg>
    </View>
  );
}

/** Further than this, with the details open, a drop would only fly past what is being filled in. */
const FAR = 200;

/** How far under the button a new first row begins. */
function fallTo(field: View | null, list?: View | null): number {
  if (!field || !list) return 48;
  return list.getBoundingClientRect().y - field.getBoundingClientRect().y - END_Y + 8;
}

const steady = (p: number) => p;

/** What was added, on its way from the button to the list. */
function FallingDrop({ width, color, down, onDone }: { width: number; color: string; down: number; onDone: () => void }) {
  const t = useTheme();
  const id = useDrawId();
  const [gone, setGone] = useState(false);
  useLayoutEffect(() => setGone(true), []);
  // Lands while the list is still making room for it.
  const p = useTween(gone ? 1 : 0, motion.blob * 0.7, steady);
  const done = p === 1;
  useEffect(() => {
    if (done) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  const button = { x: width - END_IN, y: END_Y, r: END_R };
  const drop = fallAt(p, button, LIST_X, down);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={END_Y + down + 14}>
        <Bridge id={id} a={button} b={drop} from={t.c.acc} to={color} />
        <Circle cx={drop.x} cy={drop.y} r={drop.r} fill={color} />
      </Svg>
    </View>
  );
}

/** One line that swells into its button. Enter adds too, and the keyboard stays up for the next one. */
export function EntryLine({
  value,
  onChange,
  onAdd,
  placeholder,
  label,
  disabled,
  color,
  list,
  quiet,
}: {
  value: string;
  onChange: (v: string) => void;
  /** Return false when nothing was added after all. */
  onAdd: () => void | boolean;
  placeholder: string;
  label: string;
  /** What is typed cannot be added as it is. Empty is not that: the button only waits. */
  disabled?: boolean;
  /** The subject's colour: what is added falls to the list as a drop of it. Without one, nothing falls. */
  color?: string;
  /** The list it falls to, when something stands between that and the field. */
  list?: RefObject<View | null>;
  /** The page's title already asks, so this only names the field. */
  quiet?: boolean;
}) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const [falling, setFalling] = useState<{ id: number; color: string; down: number }[]>([]);
  const field = useRef<View>(null);
  // Measured before it is first seen, or the outline and button blink in a frame late.
  useLayoutEffect(() => setWidth(field.current?.getBoundingClientRect?.().width ?? 0), []);
  // The button may still be on its way here from the bottom bar, or back.
  const away = useFlying();
  useLayoutEffect(() =>
    placeField(field, () => {
      const b = field.current?.getBoundingClientRect?.();
      return b?.width ? { x: b.x + b.width - END_IN, y: b.y + END_Y, r: END_R, waits: !!disabled } : null;
    }),
  );
  useLayoutEffect(() => () => dropField(field), []);
  const off = disabled || !value.trim();

  const add = () => {
    if (off || onAdd() === false || !color || t.reduceMotion) return;
    const down = fallTo(field.current, list?.current);
    if (down < FAR) setFalling((f) => [...f, { id: (f[f.length - 1]?.id ?? 0) + 1, color, down }]);
  };
  return (
    <View>
      <Txt v={quiet ? 'label' : 'section'} c={quiet ? t.c.mut : undefined} style={{ marginBottom: 10 }}>
        {label}
      </Txt>
      <View ref={field} style={{ height: 68 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width ? (
          <>
            {/* Under the field, so a drop comes out from behind the button. */}
            {falling.map((f) => (
              <FallingDrop key={f.id} width={width} color={f.color} down={f.down} onDone={() => setFalling((all) => all.filter((x) => x.id !== f.id))} />
            ))}
            <FieldShape width={width} focused={focused} held={held && !off} disabled={disabled} away={away} />
          </>
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={t.c.fnt}
          autoCorrect={false}
          onSubmitEditing={add}
          blurOnSubmit={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          style={[{ position: 'absolute', left: 22, right: 92, top: 6, height: 56, padding: 0, minWidth: 0, fontFamily: uiFont(), fontSize: 17, color: t.c.tx }, NO_OUTLINE]}
        />
        <Press
          onPress={add}
          disabled={off}
          // The round end swells under the finger, in place of the usual shrinking.
          onPressIn={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          hitSlop={0}
          accessibilityState={{ disabled: off }}
          accessibilityLabel={`Add: ${label}`}
          style={{ position: 'absolute', right: 5, top: 6, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' }}
        >
          {away ? null : <Plus size={24} color={t.c.accFg} />}
        </Press>
      </View>
    </View>
  );
}

export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} hitSlop={0} accessibilityLabel={label} style={{ width: TOUCH, height: TOUCH, marginRight: -13, alignItems: 'center', justifyContent: 'center' }}>
      <Close size={18} color={t.c.mut} />
    </Press>
  );
}

/** Topics as they were added, newest first, fused into one. A new one falls in from the line above. */
export function AddedTopics({ entries }: { entries: LogEntry[] }) {
  const t = useTheme();
  const store = useStore();
  const { doc, day } = store;
  const rows = entries.flatMap((e) => {
    const topic = doc.topics.find((x) => x.id === e.topic_id);
    const skill = doc.skills.find((s) => s.id === e.skill_id);
    return !topic || topic.archived_at || !skill ? [] : [{ e, topic, skill }];
  });
  return (
    <Strand
      fromAbove
      rows={rows.map(({ e, topic, skill }) => ({
        key: e.id,
        color: t.hue(skill.hue_index),
        joined: true,
        children: (
          <Row gap={12}>
            <Txt v="rowTitle" style={{ flex: 1 }} accessibilityLabel={`${topic.title}, ${skill.name}, comes back ${inWords(daysBetween(day, topic.due_on))}`}>
              {topic.title}
            </Txt>
            {canTakeBack(doc, e) ? <RemoveButton label={`Remove ${topic.title}`} onPress={() => store.removeEntry(e.id)} /> : null}
          </Row>
        ),
      }))}
    />
  );
}
