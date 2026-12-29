import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Linking, Platform, ScrollView, StyleProp, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { comesBackIn } from '../engine/arrange';
import { backIn, daysBetween, inWords } from '../engine/dates';
import { mistakeMessage, writeExamMessage } from '../engine/claude';
import { ExamStep, numbered } from '../engine/exams';
import { LATER, MistakeStep, openMistakes, SOON } from '../engine/mistakes';
import { buildPlan, methodShort, PlanItem } from '../engine/plan';
import { previewRatings } from '../engine/schedule';
import { claudePrompt, doneOn, HomeworkStep, needsRepair, oneMore, repairSteps, Step, stepLine, stepsFor } from '../engine/session';
import { Rating, Skill } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { RATING_HELP, RATING_LABEL } from '../theme/colors';
import { useTheme } from '../theme/theme';
import { HIDDEN, motion, NATIVE_DRIVER, ON_HUE, ON_HUE_INK, space, TOUCH } from '../theme/tokens';
import { AnswerBeads, reshapes, takeIn } from '../ui/beads';
import { beadRow } from '../ui/beadShape';
import { DropScene, letPour, Settle } from '../ui/drops';
import { finished, reverted, tapped } from '../ui/feedback';
import { Icon, IconName } from '../ui/icon';
import { Field, IconButton, Press, PrimaryButton, Row, Txt } from '../ui/primitives';
import { fitWord, swollen } from '../ui/metaball';
import { shareText } from '../ui/share';
import { iconOf } from '../ui/subjectIcon';
import { useTopColour } from '../ui/topColour';
import { ExamResultSheet, WorkSheet } from './exerciseParts';
import { dropOf, dueHow, isLong } from './Today';

/** The four ratings in the order of their rows, and of the 1–4 keys. */
const KEYED: Rating[] = ['failed', 'hard', 'ok', 'easy'];

/**
 * The day's drops one at a time, each swollen to fill the top of the screen in
 * its subject's colour: what to do in it, how it went below. There is no list here on
 * purpose. Choosing is the part the app does.
 */
export function SessionScreen({ more = false }: { more?: boolean }) {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const { doc, day } = store;

  /** Fixed on arrival, so "one more" is one more and not an open end. */
  const [extra] = useState(() => (more ? oneMore(store.plan) : 0));
  /** An undone rating brings its topic straight back, wherever it now ranks. */
  const [pinned, setPinned] = useState<string | null>(null);
  /** Failed and Hard ask what went wrong before moving on. `often` when it was the third in a row. */
  const [weak, setWeak] = useState<{ id: string; title: string; skill: Skill; often: boolean; missed: boolean } | null>(null);
  /** Homework or a mistake just done, so a slip can be taken back like a rating can. */
  const [handed, setHanded] = useState<{ title: string; now: string; undo: () => void } | null>(null);
  /** The sheet over the card: Claude for a topic, or how a practice exam went. */
  const [helping, setHelping] = useState(false);

  const plan = useMemo(() => (extra ? buildPlan(doc, day, extra) : store.plan), [day, doc, extra, store.plan]);
  const steps = useMemo(() => stepsFor(doc, plan), [doc, plan]);
  const done = doneOn(doc, plan);
  const step = steps.find((s) => s.kind === 'topic' && s.item.topic.id === pinned) ?? steps[0] ?? null;
  /** A rating with something else done after it. It is no longer the one before this. */
  const [passed, setPassed] = useState<string | null>(null);
  const last = store.undoable?.reviewId === passed ? null : store.undoable;

  // The last drop is gone, so the day is over. Today says so, and says what is next.
  const over = !step && !weak;
  useEffect(() => {
    if (!over) return;
    letPour();
    nav.go({ name: 'today' });
  }, [nav, over]);

  // The next topic's buttons land where the last one's were, so the second half
  // of a double tap would rate something nobody has looked at yet.
  const settled = useRef(0);
  const ready = () => {
    if (Date.now() < settled.current) return false;
    settled.current = Date.now() + motion.swell;
    return true;
  };

  const rate = (item: PlanItem, rating: Rating, mistakes?: string[]) => {
    if (!ready()) return;
    setHanded(null);
    takeIn(KEYED.indexOf(rating));
    const lastOne = steps.length <= 1;
    const result = store.rate(item.topic.id, rating);
    setPinned(null);
    if (lastOne) finished();
    else tapped();
    if (mistakes) store.noteMistakes(item.topic.id, mistakes);
    if (!mistakes?.length && (rating === 'failed' || rating === 'hard')) setWeak({ id: item.topic.id, title: item.topic.title, skill: item.skill, often: !!result?.weakened, missed: rating === 'failed' });
  };

  const homeworkDone = (s: HomeworkStep) => {
    if (!ready()) return;
    setHanded({ title: s.homework.title, now: 'finished', undo: () => store.setHomeworkDone(s.skill.id, s.homework.id, false) });
    takeIn(1);
    if (steps.length <= 1) finished();
    else tapped();
    setPassed(store.undoable?.reviewId ?? null);
    store.setHomeworkDone(s.skill.id, s.homework.id, true);
  };

  const homeworkLater = (s: HomeworkStep) => {
    if (!ready()) return;
    setHanded(null);
    takeIn(0);
    setPassed(store.undoable?.reviewId ?? null);
    store.putOffHomework(s.skill.id, s.homework.id);
  };

  const mistakeDone = (s: MistakeStep, again: boolean) => {
    if (!ready()) return;
    const undo = () => store.undoMistake(s.topic.id, s.mistake.id);
    setHanded({ title: s.topic.title, now: again ? backIn(SOON) : staysAway(s) ? 'fixed' : backIn(LATER), undo });
    takeIn(again ? 0 : 1);
    if (steps.length <= 1) finished();
    else tapped();
    setPassed(store.undoable?.reviewId ?? null);
    store.practiseMistake(s.topic.id, s.mistake.id, again);
  };

  const examLater = (s: ExamStep) => {
    if (!ready()) return;
    setHanded(null);
    takeIn(0);
    setPassed(store.undoable?.reviewId ?? null);
    store.putOffPractice(s.skill.id);
  };

  // The web build is used at a desk: 1–4 rate, Esc leaves.
  const leave = () => nav.go({ name: 'today' });
  const keys = useRef({ step, weak, rate, leave, helping });
  keys.current = { step, weak, rate, leave, helping };
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const now = keys.current;
      if (now.helping) return;
      if (e.key === 'Escape') return now.leave();
      const k = Number(e.key);
      if (now.step?.kind === 'topic' && !now.weak && k >= 1 && k <= 4) {
        e.preventDefault();
        now.rate(now.step.item, KEYED[k - 1]);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (over) return <View style={{ flex: 1 }} />;

  // From the topic itself, since a day off or an exam can move it from what the rating gave.
  const lastDue = last && doc.topics.find((x) => x.id === last.topic.id)?.due_on;
  const before = last
    ? {
        title: last.title,
        now: backIn(lastDue ? daysBetween(day, lastDue) : last.nextInterval),
        undo: () => {
          setPinned(last.topic.id);
          setWeak(null);
          store.undo();
        },
      }
    : handed
      ? {
          ...handed,
          undo: () => {
            handed.undo();
            setHanded(null);
          },
        }
      : null;

  let card: React.ReactNode;
  if (weak) {
    card = (
      <WhichPart
        key={`weak ${weak.id}`}
        title={weak.title}
        skill={weak.skill}
        often={weak.often}
        missed={weak.missed}
        onDone={(sub) => {
          if (sub && weak.often) store.updateTopic(weak.id, { sub_skill: sub });
          if (sub) store.noteMistakes(weak.id, [sub]);
          setWeak(null);
        }}
      />
    );
  } else if (step!.kind === 'homework') {
    const s = step as HomeworkStep;
    card = <HomeworkCard key={s.homework.id} step={s} onDone={() => homeworkDone(s)} onLater={() => homeworkLater(s)} />;
  } else if (step!.kind === 'mistake') {
    const s = step as MistakeStep;
    card = <MistakeCard key={s.mistake.id} step={s} onDone={(again) => mistakeDone(s, again)} />;
  } else if (step!.kind === 'exam') {
    const s = step as ExamStep;
    card = <ExamCard key={s.skill.id} step={s} onDone={() => setHelping(true)} onLater={() => examLater(s)} />;
  } else {
    const { item } = step as { item: PlanItem };
    card = <TopicCard key={item.topic.id} item={item} onRate={(r) => rate(item, r)} onClaude={() => setHelping(true)} />;
  }

  // What is on now first, whatever its rank, then the rest in order.
  const shown = (s: Step) => ({ ...dropOf(s, t.hue), icon: iconOf(stepLine(s).skill) });
  const now = weak ? { key: weak.id, color: t.hue(weak.skill.hue_index), icon: iconOf(weak.skill) } : shown(step!);
  const queue = [now, ...steps.map(shown).filter((d) => d.key !== now.key)];

  const item = !weak && step?.kind === 'topic' ? step.item : undefined;
  const exam = !weak && step?.kind === 'exam' ? step : undefined;
  const close = () => setHelping(false);

  return (
    <>
    <Frame
      queue={queue}
      count={{ at: steps.length && !weak ? done + 1 : done, of: done + steps.length }}
      before={before}
      onStop={leave}
    >
      {card}
    </Frame>
    <WorkSheet
      open={helping && !!item}
      onClose={close}
      topic={item?.topic}
      skill={item?.skill}
      questions={item ? claudePrompt(item, needsRepair(doc, item.topic.id)) : ''}
      onSave={(reply) => {
        close();
        if (item) rate(item, reply.rating, reply.mistakes);
      }}
    />
    <ExamResultSheet
      open={helping && !!exam}
      onClose={close}
      skill={exam?.skill}
      onSave={(results) => {
        close();
        if (!exam || !ready()) return;
        setHanded(null);
        takeIn(1);
        finished();
        store.finishPractice(exam.skill.id, results);
      }}
    />
    </>
  );
}

/* -------------------------------------------------------------- the frame */

/** The one that is on, and how many the day has. */
type Count = { at: number; of: number };
type Pieces = { count: Count; before: { title: string; now: string; undo: () => void } | null; onStop: () => void; onUpper: (height: number) => void; arrived: { current: boolean }; asked: { current: number }; sized: boolean; short: boolean };
const FrameContext = createContext<Pieces | null>(null);

/** The scene behind every card. It outlives them, which is how one drop turns into the next. */
export function Frame({ queue, count, before, onStop, children }: Pick<Pieces, 'count' | 'before' | 'onStop'> & { queue: { key: string; color: string; icon: IconName }[]; children: React.ReactNode }) {
  const t = useTheme();
  const win = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const arrived = useRef(false);
  /** When the words in the drop were last changed by a tap. */
  const asked = useRef(0);
  const [bottom, setBottom] = useState(0);
  const ids = queue.map((q) => `${q.key} ${q.color}`).join('\n');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drops = useMemo(() => (bottom ? swollen(queue, { width: win.width, bottom }) : null), [bottom, ids, win.width]);

  const top = queue[0].key;
  useTopColour(queue[0].color);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [top]);

  return (
    <FrameContext.Provider value={{ count, before, onStop, onUpper: setBottom, arrived, asked, sized: bottom > 0, short: win.height < 700 }}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
      >
        <DropScene drops={drops} width={win.width} icons={Object.fromEntries(queue.map((q) => [q.key, q.icon]))} asked={asked} />
        {children}
      </ScrollView>
    </FrameContext.Provider>
  );
}

const COLUMN = { width: '100%', maxWidth: space.column, alignSelf: 'center' } as const;

/** What stands in the drop. The drop is drawn as deep as this turns out to be. */
export function Upper({ skill, title, children }: { skill: Pick<Skill, 'name' | 'icon'>; title: string; children: React.ReactNode }) {
  const f = useContext(FrameContext)!;
  const insets = useSafeAreaInsets();
  const room = Math.min(useWindowDimensions().width, space.column) - 52;
  const size = fitWord(title, isLong(title) || f.short ? 27 : 36, room);
  return (
    <View onLayout={(e) => f.onUpper(e.nativeEvent.layout.height)} style={{ flexGrow: 1 }}>
      <Settle ready={f.sized} style={{ flexGrow: 1 }}>
        <View style={[COLUMN, { flexGrow: 1, paddingTop: insets.top + (f.short ? 8 : 16), paddingHorizontal: 26, paddingBottom: f.short ? 28 : 44 }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <IconButton name="close" label="Stop for now" edge="left" color={ON_HUE} onPress={f.onStop} />
            <Steps {...f.count} room={room - 2 * TOUCH} />
            {f.before ? (
              <IconButton
                name="undo"
                label={`Undo. ${f.before.title}: ${f.before.now}`}
                edge="right"
                color={ON_HUE}
                onPress={() => {
                  reverted();
                  f.before?.undo();
                }}
              />
            ) : (
              <View style={{ width: TOUCH }} />
            )}
          </Row>

          <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: f.short ? 4 : 16 }}>
            <Icon name={iconOf(skill)} size={f.short ? 44 : 64} weight={1.6} color={ON_HUE} />
            <Txt v="rowTitle" c={ON_HUE} style={{ marginTop: f.short ? 6 : 14, textAlign: 'center' }}>
              {skill.name}
            </Txt>
            <Txt
              v="topicTitle"
              accessibilityRole="header"
              c={ON_HUE}
              style={{ marginTop: 4, marginBottom: 14, fontSize: size, lineHeight: Math.round(size * 1.18), textAlign: 'center' }}
            >
              {title}
            </Txt>
            {children}
          </View>
        </View>
      </Settle>
    </View>
  );
}

/** Under the drop: one question and its answers. They stay where they are from one topic to the next. */
export function Lower({ question, children }: { question: string; children: React.ReactNode }) {
  const { arrived, short } = useContext(FrameContext)!;
  const insets = useSafeAreaInsets();
  const [still] = useState(arrived.current);
  useEffect(() => {
    arrived.current = true;
  }, [arrived]);
  return (
    <Settle still={still} style={[COLUMN, { paddingTop: short ? 42 : 58, paddingHorizontal: 24, paddingBottom: Math.max(short ? 8 : 20, insets.bottom + 8) }]}>
      <Txt v="section" style={{ marginBottom: 16, textAlign: 'center' }}>
        {question}
      </Txt>
      {children}
    </Settle>
  );
}

const OnHue = ({ children, bold, left }: { children: React.ReactNode; bold?: boolean; left?: boolean }) => (
  <Txt c={ON_HUE} style={{ maxWidth: left ? undefined : 300, textAlign: left ? 'left' : 'center', fontWeight: bold ? '600' : '400' }}>
    {children}
  </Txt>
);

/** An icon and a few words, on the subject's colour. */
export function Do({ icon, children, say, bold }: { icon: IconName; children: string; say?: string; bold?: boolean }) {
  return (
    <Row gap={10} style={{ maxWidth: 300 }}>
      <Icon name={icon} size={24} color={ON_HUE} />
      <Txt v="rowTitle" c={ON_HUE} accessibilityLabel={say} style={{ flexShrink: 1, fontWeight: bold ? '600' : '500' }}>
        {children}
      </Txt>
    </Row>
  );
}

/** Filled, like Start on Today, so that it is plainly a button. */
function Show({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={{ minHeight: 52, minWidth: 148, marginTop: 22, paddingHorizontal: 24, borderRadius: 26, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: ON_HUE }}>
      <Icon name="eye" size={26} color={ON_HUE_INK} />
      <Txt v="heading" c={ON_HUE_INK}>
        {label}
      </Txt>
    </Press>
  );
}

/** Something extra. It must not look like the next step. */
function Aside({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={{ minHeight: TOUCH, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="ask" size={20} color={ON_HUE} />
      <Txt v="secondary" c={ON_HUE} style={{ textDecorationLine: 'underline' }}>
        {label}
      </Txt>
    </Press>
  );
}

/** Where the day is: a dot for each thing in it, and a longer one for the one that is on. A very full day is counted instead. */
function Steps({ at, of, room }: { at: number; of: number; room: number }) {
  const name = `${at} of ${of}`;
  if (of * 14 + 16 > room)
    return (
      <Txt v="secondary" c={ON_HUE} style={{ fontWeight: '500' }}>
        {name}
      </Txt>
    );
  return (
    <Row gap={6} style={{ height: TOUCH }}>
      <View accessible accessibilityRole="image" accessibilityLabel={name} style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: of }, (_, i) => (
          <View key={i} style={{ width: i === at - 1 ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: ON_HUE, opacity: i < at ? 1 : 0.45 }} />
        ))}
      </View>
    </Row>
  );
}

/** What is seen is the icon and what is under it. `name` says all of it. */
type Answer = { key: string; icon: IconName; under: string; name: string; onPress: () => void };

export const RATING_ICON: Record<Rating, IconName> = { failed: 'no', hard: 'wave', ok: 'ok', easy: 'easy', pushed: 'skip' };

/** The answers as one string of beads, growing with how long each keeps the topic away. */
export function Answers({ answers }: { answers: Answer[] }) {
  const t = useTheme();
  const k = Math.min(1.1, useWindowDimensions().width / 390);
  const count = answers.length === 4 ? 4 : 2;
  const { beads, width, height } = beadRow(count, k);
  const [held, setHeld] = useState<number | null>(null);
  const [reshaped] = useState(() => reshapes(count));
  return (
    <View style={{ width, height, alignSelf: 'center' }}>
      <AnswerBeads count={count} k={k} held={held} />
      {answers.map((a, i) => (
        // The bead answers the finger, so the words on it hold still.
        <Press
          key={a.key}
          hitSlop={0}
          onPress={a.onPress}
          onPressIn={() => setHeld(i)}
          onPressOut={() => setHeld((h) => (h === i ? null : h))}
          accessibilityLabel={a.name}
          style={{
            position: 'absolute',
            left: beads[i].x - beads[i].r,
            top: beads[i].y - beads[i].r,
            width: 2 * beads[i].r,
            height: 2 * beads[i].r,
            borderRadius: beads[i].r,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Arrive on={count} opening={reshaped} delay={motion.blob * 0.5} style={{ alignItems: 'center' }}>
            <Icon name={a.icon} size={(count === 4 ? [26, 28, 30, 34][i] : 34) * Math.min(1, k)} weight={2.4} color={t.c.accFg} />
            {/* A bead cannot grow, so its words stop before they spill out of it. */}
            <Txt c={t.c.accFg} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ marginTop: 2, fontSize: count === 2 ? 16 : k < 0.9 ? 11 : 13, lineHeight: count === 2 ? 22 : 17, fontWeight: count === 2 ? '600' : '500' }}>
              {a.under}
            </Txt>
          </Arrive>
        </Press>
      ))}
    </View>
  );
}

/**
 * Words that wait for the drop under them. They fade in when `on` changes, and
 * on opening only if asked to. By default they wait for a drop that is growing.
 */
function Arrive({ on, opening = false, delay = motion.disclose * 0.8, style, children }: { on: unknown; opening?: boolean; delay?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { reduceMotion } = useTheme();
  const v = useRef(new Animated.Value(1)).current;
  const seen = useRef(opening ? undefined : on);
  useLayoutEffect(() => {
    if (seen.current === on) return;
    seen.current = on;
    if (reduceMotion) return v.setValue(1);
    // Not quite nothing: iOS gives no touches to a view it cannot see.
    v.setValue(HIDDEN);
    Animated.timing(v, { toValue: 1, delay, duration: motion.press, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER }).start();
  }, [delay, on, reduceMotion, v]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}

export const inBead = (days: number) => {
  const n = Math.max(1, Math.round(days));
  return `${n} ${n === 1 ? 'day' : 'days'}`;
};

/* ------------------------------------------------------------- one topic */

function TopicCard({ item, onRate, onClaude }: { item: PlanItem; onRate: (r: Rating) => void; onClaude: () => void }) {
  const { doc, day } = useStore();
  const { short, asked } = useContext(FrameContext)!;
  const [why, setWhy] = useState(false);
  const [open, setOpen] = useState(false);
  const { topic, skill } = item;
  const ask = (change: () => void) => {
    asked.current = Date.now();
    change();
  };
  const repair = needsRepair(doc, topic.id);
  const watch = openMistakes(topic).filter((m) => m.text !== topic.sub_skill).slice(0, 2);
  // Where each answer would really put it, days off and exams included.
  const previews = useMemo(
    () => previewRatings(topic, skill.genre, day, skill.calibration).map(({ rating, days }) => ({ rating, days: comesBackIn(doc, day, topic.id, rating, days) })),
    [day, doc, skill.calibration, skill.genre, topic],
  );

  return (
    <>
      <Upper skill={skill} title={topic.title}>
        <Arrive on={why} style={{ alignItems: 'center' }}>
          {why ? (
            <View style={{ gap: 8 }}>
              <OnHue bold>{item.method}</OnHue>
              {item.reasons.slice(0, 3).map((reason) => (
                <OnHue key={reason}>{reason}</OnHue>
              ))}
            </View>
          ) : repair ? (
            <View style={{ gap: 8 }}>
              <OnHue>This one failed twice, so fix it first:</OnHue>
              {repairSteps(skill.genre).map((line, i) => (
                <Row key={line} gap={10} align="flex-start">
                  <OnHue bold>{i + 1}</OnHue>
                  <View style={{ flexShrink: 1 }}>
                    <OnHue left>{line}</OnHue>
                  </View>
                </Row>
              ))}
            </View>
          ) : (
            <View style={{ gap: 8, alignItems: 'center' }}>
              <Do icon="pencil" say={item.method}>
                {methodShort(item)}
              </Do>
              {topic.sub_skill ? <OnHue>{`Start with: ${topic.sub_skill}`}</OnHue> : null}
            </View>
          )}

          {watch.length && !why ? (
            <View style={{ marginTop: 14, alignItems: 'center' }}>
              <Do bold icon="mistake" say={`Watch for: ${watch.map((m) => m.text).join('. ')}`}>
                {watch.map((m) => m.text).join('. ')}
              </Do>
            </View>
          ) : null}
          {topic.cue && !why ? (
            <View style={{ marginTop: 14 }}>
              <OnHue bold>{topic.cue}</OnHue>
            </View>
          ) : null}
          {/* Everything the answer pushes down waits with it. */}
          <Arrive on={open} style={{ alignItems: 'center' }}>
            {topic.answer || topic.encoding ? (
              open ? (
                <View style={{ marginTop: 16, alignItems: 'center', gap: 4 }}>
                  {topic.answer ? <OnHue bold>{topic.answer}</OnHue> : null}
                  {topic.encoding ? <OnHue>{`Your hook: ${topic.encoding}`}</OnHue> : null}
                </View>
              ) : (
                <Show label={topic.answer ? 'Show answer' : 'Show your hook'} onPress={() => ask(() => setOpen(true))} />
              )
            ) : null}
            {doc.settings.claude_questions ? <Aside label="Practise with Claude" onPress={onClaude} /> : null}
          </Arrive>
        </Arrive>
      </Upper>
      <Lower question="How did it go?">
        <Answers
          answers={previews.map(({ rating, days }) => ({
            key: rating,
            icon: RATING_ICON[rating],
            under: inBead(days),
            name: `${RATING_LABEL[rating]}. ${RATING_HELP[rating]}. ${backIn(days)}`,
            onPress: () => onRate(rating),
          }))}
        />
        <Row style={{ marginTop: short ? 8 : 28, marginHorizontal: 8, justifyContent: 'space-between' }}>
          <IconButton name="skip" size={26} label="Didn't get to it" onPress={() => onRate('pushed')} />
          <IconButton name="why" size={26} label={why ? 'Hide why' : 'Why this?'} expanded={why} onPress={() => ask(() => setWhy((w) => !w))} />
        </Row>
      </Lower>
    </>
  );
}

function ClaudeButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return copied ? (
    <Aside label="Copied. Open Claude and paste" onPress={() => void Linking.openURL('https://claude.ai/new').catch(() => undefined)} />
  ) : (
    <Aside
      label={label}
      onPress={async () => {
        if (await shareText(text)) setCopied(true);
      }}
    />
  );
}

/* -------------------------------------------------------------- homework */

function HomeworkCard({ step, onDone, onLater }: { step: HomeworkStep; onDone: () => void; onLater: () => void }) {
  const { day } = useStore();
  const { homework, skill } = step;
  const { how, say } = dueHow(homework.due_on, day);
  return (
    <>
      <Upper skill={skill} title={homework.title}>
        <Do icon="homework" say={say}>
          {how}
        </Do>
      </Upper>
      <Lower question="Is it finished?">
        <Answers
          answers={[
            { key: 'later', icon: 'skip', under: 'Not yet', name: 'Not finished yet. Back tomorrow', onPress: onLater },
            { key: 'done', icon: 'ok', under: "It's done", name: "It's done. Off your list", onPress: onDone },
          ]}
        />
        <View style={{ height: 24 }} />
      </Lower>
    </>
  );
}

/* ------------------------------------------------- mistakes and exams */

/** Whether staying away once more means that it is fixed. */
const staysAway = ({ mistake }: MistakeStep) => !!mistake.fixed_on || mistake.clean >= 1;

function MistakeCard({ step, onDone }: { step: MistakeStep; onDone: (again: boolean) => void }) {
  const { doc } = useStore();
  const { mistake, topic, skill } = step;
  return (
    <>
      <Upper skill={skill} title={topic.title}>
        <Do bold icon="mistake" say={`A mistake to fix: ${mistake.text}`}>
          {mistake.text}
        </Do>
        <View style={{ height: 12 }} />
        <OnHue>{skill.genre === 'reasoning' ? 'Do one problem where it can happen, and watch for it.' : 'Practise the part where it happens, and watch for it.'}</OnHue>
        {doc.settings.claude_questions ? <ClaudeButton label="Get a problem from Claude" text={mistakeMessage(mistake.text, topic, skill)} /> : null}
      </Upper>
      <Lower question="Did it happen again?">
        <Answers
          answers={[
            { key: 'again', icon: 'review', under: 'Yes', name: `Yes, it happened again. ${backIn(SOON)}`, onPress: () => onDone(true) },
            { key: 'clean', icon: 'ok', under: 'No', name: `No, it stayed away. ${staysAway(step) ? 'Fixed' : backIn(LATER)}`, onPress: () => onDone(false) },
          ]}
        />
        <View style={{ height: 24 }} />
      </Lower>
    </>
  );
}

function ExamCard({ step, onDone, onLater }: { step: ExamStep; onDone: () => void; onLater: () => void }) {
  const { doc, day } = useStore();
  const { skill, on } = step;
  // A different one each time, the newest first.
  const past = skill.past_exams[skill.past_exams.length - 1 - (skill.practice_exams.length % skill.past_exams.length)];
  const claude = doc.settings.claude_questions;
  return (
    <>
      <Upper skill={skill} title="Practice exam">
        <Do icon="cap">{`Exam ${inWords(daysBetween(day, on))}`}</Do>
        <View style={{ height: 8 }} />
        <Do icon="clock">A whole one, timed, no notes</Do>
        <View style={{ marginTop: 14 }}>
          <OnHue bold>{`Use: ${past.name}`}</OnHue>
        </View>
        {claude ? <ClaudeButton label="Get a new one from Claude" text={writeExamMessage(skill, numbered(doc, skill.id))} /> : null}
      </Upper>
      <Lower question="Have you done it?">
        <Answers
          answers={[
            { key: 'later', icon: 'skip', under: 'Not today', name: 'Not today. Back tomorrow', onPress: onLater },
            { key: 'done', icon: 'ok', under: "It's done", name: "It's done. Say how it went", onPress: onDone },
          ]}
        />
        <View style={{ height: 24 }} />
      </Lower>
    </>
  );
}

/* ------------------------------------------------------------ after a miss */

function WhichPart({ title, skill, often, missed, onDone }: { title: string; skill: Skill; often: boolean; missed: boolean; onDone: (sub: string | null) => void }) {
  const [sub, setSub] = useState('');
  const save = () => onDone(sub.trim() || null);
  return (
    <>
      <Upper skill={skill} title={title}>
        <OnHue>{often ? 'This has been hard three times running. Name the step, and next time starts there.' : 'Write it in a few words, and it comes back as an exercise of its own.'}</OnHue>
      </Upper>
      <Lower question={often ? 'Which part went wrong?' : 'What went wrong?'}>
        <Field value={sub} onChangeText={setSub} name={often ? 'Which part went wrong?' : 'What went wrong?'} placeholder={often ? 'The step where you get stuck' : 'Lost a sign when expanding'} onSubmitEditing={save} />
        <PrimaryButton label={sub.trim() ? 'Save and carry on' : missed || often ? 'Not sure, carry on' : 'Nothing, carry on'} onPress={save} style={{ marginTop: 10, marginBottom: 8 }} />
      </Lower>
    </>
  );
}
