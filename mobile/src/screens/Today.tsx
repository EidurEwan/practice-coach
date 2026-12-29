import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { addDays, dayOf, Day, daysBetween, formatLong, formatShort, inWords } from '../engine/dates';
import { activeTopics, buildPlan, endedSeasons, methodShort } from '../engine/plan';
import { doneOn, oneMore, Step, stepLine, stepsFor } from '../engine/session';
import { Doc } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { ON_HUE, ON_HUE_INK, space, TOUCH } from '../theme/tokens';
import { DropScene, Play, pours, Settle } from '../ui/drops';
import { reverted } from '../ui/feedback';
import { Icon, IconName } from '../ui/icon';
import { Logo } from '../ui/logo';
import { dropPath, fitWord, hanging, TAIL_DEPTH, TAIL_MOST } from '../ui/metaball';
import { Pond, PondDrop } from '../ui/pond';
import { CLEAR, Spot } from '../ui/pourShape';
import { Card, IconButton, Press, Row, TextButton, Txt } from '../ui/primitives';
import { Screen, TAB_BAR, useWide } from '../ui/shell';
import { iconOf } from '../ui/subjectIcon';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const things = (n: number) => `${WORDS[n] ?? n} ${n === 1 ? 'thing' : 'things'}`;

const NONE: never[] = [];

/** The big drop's size, and how much of the page is left under it for the rest. */
export function useDropSize() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const page = Math.min(width - (wide ? space.side : 0), space.column);
  return {
    page,
    r: Math.min(160, (page - 60) / 2, height < 700 ? 132 : 160),
    floor: height - (wide ? 0 : TAB_BAR + Math.max(0, insets.bottom - 8)),
  };
}

/**
 * The day as one drop. The big one is what to do now, the ones hanging from it
 * are what is left, and when it has run out the day is finished. Only the big
 * drop can be pressed, because the order is the app's to decide.
 */
export function TodayScreen() {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const wide = useWide();
  const { doc, day, plan, situation } = store;
  const { page, r, floor } = useDropSize();
  /** Where the words in the big drop landed. The drop is drawn to fit them. */
  const [box, setBox] = useState<{ y: number; height: number } | null>(null);

  const steps = useMemo(() => stepsFor(doc, plan), [doc, plan]);
  const done = doneOn(doc, plan);

  /** The day was finished a moment ago: its last drop runs out over the list. Null when there is nothing left to run. */
  const [poured, setPoured] = useState<number | null>(() => (pours() && !t.reduceMotion && finishedOn(doc, day).count ? 0 : null));
  const [spots, setSpots] = useState<Spot[] | null>(null);
  const pouring = poured !== null && !steps.length;
  const seasons = useMemo(() => endedSeasons(doc, day), [day, doc]);
  const empty = !steps.length && !done && !doc.topics.some((x) => !x.archived_at);

  const off = situation.kind === 'off';
  // Only until the first thing is done. After that the day is like any other.
  const back = situation.kind === 'back' && !done;
  const spread = back && doc.topics.some((x) => x.arranged?.why === 'back' && x.due_on > day);

  const top = steps.length && !off ? describe(steps[0], day) : null;
  const waiting = steps.length > 1;
  const scale = box ? Math.max(0.5, Math.min(TAIL_MOST, (floor - box.y - box.height - 16) / TAIL_DEPTH)) : 1;
  const drops = useMemo(() => {
    if (!steps.length || off) return NONE;
    if (!box) return null;
    return hanging(steps.map((s) => dropOf(s, t.hue)), { top: box.y, height: box.height, r, scale });
  }, [box, off, r, scale, steps, t.hue]);

  const icons = useMemo(() => Object.fromEntries(steps.map((s) => [stepLine(s).key, iconOf(stepLine(s).skill)])), [steps]);

  // The drops can be pulled about. It does nothing, except that they are drops.
  const scene = useRef<Play>(null);
  // A page with more under the drops has to scroll instead.
  const fits = useRef(true);
  fits.current = !seasons.length;
  const [lead] = useState(() => new Animated.ValueXY());
  const [pull] = useState(() =>
    PanResponder.create({
      // Start is a button of its own and is asked first, but a pull may begin on it too.
      onStartShouldSetPanResponder: (e) => fits.current && !!scene.current?.grab(e.nativeEvent.pageX, e.nativeEvent.pageY),
      onMoveShouldSetPanResponder: (_, g) => fits.current && Math.hypot(g.dx, g.dy) > 5 && !!scene.current?.grab(g.x0, g.y0),
      onPanResponderMove: (_, g) => scene.current?.pull(g.dx, g.dy),
      onPanResponderRelease: () => scene.current?.release(),
      onPanResponderTerminate: () => scene.current?.release(),
      onPanResponderTerminationRequest: () => false,
    }),
  );

  return (
    <Screen style={{ flexGrow: 1 }}>
      <DropScene icons={icons} play={scene} onLead={(x, y) => lead.setValue({ x, y })} drops={drops} width={page} pour={pouring ? { spots, onLand: setPoured, onEnd: () => setPoured(null) } : null} />
      <Settle>
        <Row style={{ minHeight: TOUCH, justifyContent: 'space-between' }}>
          {/* The side panel has the logo and the settings already. On a phone the date shares their line, and is short to fit. */}
          {wide ? null : <Logo height={30} />}
          <Txt v="secondary" c={t.c.mut} accessibilityLabel={formatLong(day)} style={{ marginLeft: wide ? 0 : 'auto', marginRight: wide ? 0 : 4 }}>
            {wide ? formatLong(day) : formatShort(day)}
          </Txt>
          {wide ? null : <IconButton name="settings" label="Settings" edge="right" onPress={() => nav.go({ name: 'settings' })} />}
        </Row>
      </Settle>

      {empty ? (
        <Empty />
      ) : top ? (
        <>
          {back ? (
            <Headline under={`${WORDS[steps.length] ?? steps.length} to start with.${spread ? ' The rest is spread over the coming days.' : ''}`}>Welcome back</Headline>
          ) : (
            <Headline>{`${things(steps.length)} ${done ? 'left' : 'today'}`}</Headline>
          )}
          <Animated.View
            {...pull.panHandlers}
            onLayout={(e) => {
              const { y, height: h } = e.nativeEvent.layout;
              setBox((b) => (b && b.y === y && b.height === h ? b : { y, height: h }));
            }}
            style={{ alignSelf: 'center', transform: lead.getTranslateTransform() }}
          >
            <Settle key={top.key}>
              <Core r={r} icon={iconOf(top.skill)} sub={top.skill.name} title={top.title} {...top.how} color={ON_HUE}>
                <DropButton label={done ? 'Continue' : 'Start'} name={top.title} bg={ON_HUE} fg={ON_HUE_INK} onPress={() => nav.go({ name: 'session' })} />
              </Core>
            </Settle>
          </Animated.View>
          <View {...pull.panHandlers} style={{ height: waiting ? TAIL_DEPTH * scale : 0 }} />
        </>
      ) : (
        <Settle delay={pouring ? CLEAR : undefined}>
          <Done poured={pouring ? poured : null} onSpots={setSpots} />
        </Settle>
      )}

      {seasons.map(({ skill, topics }) => (
        <Card key={skill.id} padding={22} style={{ marginTop: 24 }}>
          <Txt v="heading">{`${skill.name} has reached its exam date`}</Txt>
          <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4 }}>
            {`Nothing from it comes up any more. ${topics === 1 ? 'Its topic is' : `Its ${topics} topics are`} kept.`}
          </Txt>
          <Row gap={24} style={{ marginTop: 6, marginBottom: -8 }}>
            <TextButton label="Keep practising" color={t.c.tx} onPress={() => store.updateSkill(skill.id, { target_date: null })} />
            <TextButton label="Archive it" onPress={() => store.archiveSkill(skill.id)} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

/** How much there is, as big as the other pages' titles. A little smaller where it would push the drop down or not fit its line. */
function Headline({ children, under }: { children: string; under?: string }) {
  const t = useTheme();
  const wide = useWide();
  const { width, height } = useWindowDimensions();
  const small = width < 350 || height < 700;
  const gap = small ? 14 : 24;
  return (
    <Settle>
      <View style={{ marginTop: wide ? -6 : 4, marginBottom: under ? 2 : gap }}>
        <Txt v="screenTitle" accessibilityRole="header" style={small ? { fontSize: 28, lineHeight: 34 } : null}>
          {children}
        </Txt>
      </View>
      {under ? (
        <Txt v="small" c={t.c.mut} style={{ marginBottom: small ? 12 : 22 }}>
          {under}
        </Txt>
      ) : null}
    </Settle>
  );
}

/* ---------------------------------------------------------- the big drop */

/** What there is to do, as an icon and a few words. `say` is the whole of it, for whoever cannot see the icon. */
export type How = { howIcon?: IconName; how: string; say?: string };

/** When homework is due. The icon says that it is homework. */
export function dueHow(due: Day, day: Day): How {
  const left = daysBetween(day, due);
  if (left < 0) return { howIcon: 'homework', how: `Was due ${formatShort(due)}`, say: `Homework, was due ${formatLong(due)}` };
  const when = left <= 1 ? inWords(left) : left < 7 ? formatLong(due).split(' ')[0] : formatShort(due);
  return { howIcon: 'homework', how: when[0].toUpperCase() + when.slice(1), say: `Homework, due ${when}` };
}

function describe(step: Step, day: Day) {
  const line = stepLine(step);
  const how: How =
    step.kind === 'homework'
      ? dueHow(step.homework.due_on, day)
      : step.kind === 'mistake'
        ? { howIcon: 'mistake', how: step.mistake.text, say: `A mistake to fix: ${step.mistake.text}` }
        : step.kind === 'exam'
          ? { howIcon: 'cap', how: `Exam ${inWords(daysBetween(day, step.on))}` }
          : { howIcon: 'pencil', how: methodShort(step.item), say: step.item.method };
  return { ...line, how };
}

/** The same thing keeps its key from screen to screen, which is what lets it move between them. */
export function dropOf(step: Step, hue: (i: number) => string): { key: string; color: string } {
  const { key, skill } = stepLine(step);
  return { key, color: hue(skill.hue_index) };
}

/** A title that needs smaller type to stay at a glance. */
export const isLong = (title: string) => title.length > 30;

/** Words laid out to sit inside a circle of radius `r`, which stretches when they need more. */
export function Core({ r, icon, sub, title, how, howIcon, say, color, children }: How & { r: number; icon?: IconName; sub?: string; title: string; color: string; children: React.ReactNode }) {
  const size = fitWord(title, isLong(title) || r < 140 ? 25 : 32, r * 1.54);
  // A pull on the drop must not select its words.
  return (
    <View style={{ width: r * 1.54, minHeight: r * 2, paddingVertical: r * 0.21, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? (
        <View style={{ marginBottom: r < 140 ? 4 : 10 }}>
          <Icon name={icon} size={r < 140 ? 38 : 52} weight={1.7} color={color} />
        </View>
      ) : null}
      {sub ? (
        <Txt v="rowTitle" c={color} numberOfLines={1} style={{ userSelect: 'none', textAlign: 'center' }}>
          {sub}
        </Txt>
      ) : null}
      <Txt c={color} style={{ userSelect: 'none', marginTop: 4, marginBottom: 10, fontSize: size, lineHeight: Math.round(size * 1.2), fontWeight: '600', letterSpacing: -0.7, textAlign: 'center' }}>
        {title}
      </Txt>
      <Row gap={8} style={{ marginBottom: 20, maxWidth: '100%' }}>
        {howIcon ? <Icon name={howIcon} size={22} color={color} /> : null}
        <Txt v={howIcon ? 'rowTitle' : 'secondary'} c={color} accessibilityLabel={say} style={{ userSelect: 'none', flexShrink: 1, textAlign: 'center' }}>
          {how}
        </Txt>
      </Row>
      {children}
    </View>
  );
}

export function DropButton({ label, name, bg, fg, onPress }: { label: string; name?: string; bg: string; fg: string; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={name ? `${label}: ${name}` : label}
      style={{ minWidth: 148, minHeight: 52, paddingHorizontal: 24, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}
    >
      <Txt v="heading" c={fg}>
        {label}
      </Txt>
    </Press>
  );
}

/* --------------------------------------------------------------- finished */

/** When a break is over. A week on it would be today's own name, so from there it is the date. */
function startWords(until: Day, day: Day): string {
  const left = daysBetween(day, until);
  if (left <= 1) return 'tomorrow';
  return `on ${left < 7 ? formatLong(until).split(' ')[0] : formatLong(until)}`;
}

/** What was done on a day: homework, practice exams, mistakes, and one entry per topic, from its last rating. */
function finishedOn(doc: Doc, day: Day) {
  const others = doc.skills.flatMap((skill) => [
    ...skill.homework.filter((h) => h.done_on === day).map((h) => ({ skill, key: h.id, title: h.title, when: 'finished' })),
    ...(skill.practice_exams.includes(day) ? [{ skill, key: `${skill.id}-practice`, title: 'Practice exam', when: 'finished' }] : []),
    ...doc.topics.flatMap((x) => (x.skill_id === skill.id ? x.mistakes.filter((m) => m.done_on === day).map((m) => ({ skill, key: m.id, title: m.text, when: m.fixed_on === day ? 'fixed' : 'practised' })) : [])),
  ]);
  const last = new Map<string, (typeof doc.reviews)[number]>();
  for (const r of doc.reviews) if (dayOf(r.rated_at) === day) last.set(r.topic_id, r);
  const topics = [...last.values()].flatMap((r) => {
    const topic = doc.topics.find((x) => x.id === r.topic_id);
    const skill = topic && doc.skills.find((s) => s.id === topic.skill_id);
    return topic && skill ? [{ topic, skill }] : [];
  });
  return { others, topics, count: others.length + topics.length };
}

/** The day has run out, or was a day off from the start. */
function Done({ poured, onSpots }: { poured: number | null; onSpots: (spots: Spot[]) => void }) {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const { doc, day, plan, situation } = store;
  const off = situation.kind === 'off' ? situation.until : null;

  const finished = useMemo(() => finishedOn(doc, day), [day, doc]);
  const wide = useWide();
  const { page, floor } = useDropSize();
  const inset = useSafeAreaInsets().top;

  const next = useMemo(() => {
    const coming = activeTopics(doc, day)
      .map((x) => x.due_on)
      .filter((d) => d > day)
      .sort();
    return coming.length ? { on: coming[0], count: coming.filter((d) => d === coming[0]).length } : null;
  }, [day, doc]);

  // Soonest first.
  const coming = finished.topics.slice().sort((a, b) => (a.topic.due_on < b.topic.due_on ? -1 : a.topic.due_on > b.topic.due_on ? 1 : 0));
  // One Undo, for the whole day.
  // It takes back more than one tap's worth, so a second tap has to mean it.
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const id = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(id);
  }, [asking]);
  const undoDay = () => {
    if (finished.count > 1 && !asking) return setAsking(true);
    reverted();
    store.resetDay();
  };

  const items: PondDrop[] = [
    ...finished.others.map(({ skill, key, title, when }) => ({
      key,
      color: t.hue(skill.hue_index),
      title,
      when,
      days: null,
    })),
    ...coming.map(({ topic, skill }) => {
      const days = Math.max(0, daysBetween(day, topic.due_on));
      return {
        key: topic.id,
        color: t.hue(skill.hue_index),
        title: topic.title,
        when: days ? inWords(days) : 'still waiting',
        days,
      };
    }),
  ];

  const any = finished.count > 0;
  const more = useMemo(() => buildPlan(doc, day, oneMore(plan)).focus.length > 0, [day, doc, plan]);
  const when = next ? inWords(daysBetween(day, next.on)) : '';

  // The drops say the rest themselves.
  const note = off
    ? `You can close the app. You start again ${startWords(off, day)}.`
    : next
      ? any
        ? null
        : `You can close the app. ${things(next.count)} ${next.count === 1 ? 'comes' : 'come'} back ${when}.`
      : plan.backlog.length
        ? 'The rest joins the next days. You can close the app.'
        : 'Add what you cover next, and it gets a day to come back.';
  // Under the date and two lines of heading, and over the button when there is one.
  const room = Math.max(240, floor - inset - (wide ? 180 : 176) - (note ? 56 : 0) - (more ? 68 : 0));

  return (
    <>
      <View style={{ marginTop: wide ? 26 : 8 }}>
        <Txt v="screenTitle" accessibilityRole="header">
          {/* On a phone it takes two lines either way. Broken here, the second has room for Undo. */}
          {off ? 'Day off' : any ? (wide ? "You're done for today" : "You're done\nfor today") : 'Nothing to do today'}
        </Txt>
        {any ? (
          <View style={{ position: 'absolute', right: 0, bottom: -4 }}>
            <TextButton label={asking ? `Undo all ${finished.count}?` : 'Undo day'} onPress={undoDay} />
          </View>
        ) : null}
      </View>
      {note ? (
        <Txt c={t.c.mut} style={{ marginTop: 8 }}>
          {note}
        </Txt>
      ) : null}

      {any ? (
        <View style={{ marginTop: 22 }}>
          <Pond items={items} width={page - 2 * space.gutter} room={room} poured={poured} onSpots={onSpots} />
        </View>
      ) : null}

      {more ? (
        <View style={{ marginTop: 24, alignItems: 'flex-start' }}>
          <TextButton label={off ? 'Practise anyway' : 'Do one more anyway'} onPress={() => nav.go({ name: 'session', more: true })} />
        </View>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------- nothing added */

function Empty() {
  const t = useTheme();
  const nav = useNav();
  const { r } = useDropSize();
  const [height, setHeight] = useState(0);
  const hasSubject = useStore().doc.skills.some((s) => !s.archived_at);
  return (
    <>
      <Headline>Nothing to do yet</Headline>
      <View style={{ alignSelf: 'center' }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
        {height ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: r * -0.23, top: 0 }}>
            <Svg width={r * 2} height={height}>
              <Path d={dropPath({ x: r, y: height - r, r: r - 1.5 }, height - 2 * r)} fill="none" stroke={t.c.edge} strokeWidth={2} strokeDasharray="1 9" strokeLinecap="round" />
            </Svg>
          </View>
        ) : null}
        <Core
          r={r}
          title="Your first drop goes here"
          how={hasSubject ? 'Add what you have studied. Each topic gets a day to come back.' : 'Add a subject, then what you have studied. Each topic gets a day to come back.'}
          color={t.c.tx}
        >
          <DropButton label={hasSubject ? 'Add topics' : 'Add a subject'} bg={t.c.acc} fg={t.c.accFg} onPress={() => nav.go(hasSubject ? { name: 'add' } : { name: 'subjects' })} />
        </Core>
      </View>
    </>
  );
}
