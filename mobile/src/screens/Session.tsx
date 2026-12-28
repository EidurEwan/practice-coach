import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Linking, Platform, ScrollView, StyleProp, useWindowDimensions, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { comesBackIn } from '../engine/arrange';
import { backIn, daysBetween, formatLong, inWords } from '../engine/dates';
import { mistakeMessage, writeExamMessage } from '../engine/claude';
import { ExamStep, numbered } from '../engine/exams';
import { LATER, MistakeStep, openMistakes, SOON } from '../engine/mistakes';
import { buildPlan, PlanItem } from '../engine/plan';
import { previewRatings } from '../engine/schedule';
import { claudePrompt, doneOn, HomeworkStep, needsRepair, oneMore, repairSteps, stepsFor } from '../engine/session';
import { Rating, Skill } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { RATING_HELP, RATING_LABEL } from '../theme/colors';
import { useTheme } from '../theme/theme';
import { motion, NATIVE_DRIVER, ON_HUE, space, TOUCH } from '../theme/tokens';
import { AnswerBeads, reshapes, takeIn } from '../ui/beads';
import { beadRow } from '../ui/beadShape';
import { DropScene, letPour, Settle } from '../ui/drops';
import { finished, reverted, tapped } from '../ui/feedback';
import { Close } from '../ui/icons';
import { Field, Press, PrimaryButton, Row, Txt } from '../ui/primitives';
import { fitWord, swollen } from '../ui/metaball';
import { shareText } from '../ui/share';
import { useTopColour } from '../ui/topColour';
import { ExamResultSheet, WorkSheet } from './exerciseParts';
import { dropOf, isLong } from './Today';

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
  const now = weak ? { key: weak.id, color: t.hue(weak.skill.hue_index) } : dropOf(step!, t.hue);
  const queue = [now, ...steps.map((s) => dropOf(s, t.hue)).filter((d) => d.key !== now.key)];

  const item = !weak && step?.kind === 'topic' ? step.item : undefined;
  const exam = !weak && step?.kind === 'exam' ? step : undefined;
  const close = () => setHelping(false);

  return (
    <>
    <Frame
      queue={queue}
      count={steps.length ? `${weak ? done : done + 1} of ${done + steps.length}` : `${done} of ${done}`}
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

type Pieces = { count: string; before: { title: string; now: string; undo: () => void } | null; onStop: () => void; onUpper: (height: number) => void; arrived: { current: boolean }; asked: { current: number }; sized: boolean; short: boolean };
const FrameContext = createContext<Pieces | null>(null);

/** The scene behind every card. It outlives them, which is how one drop turns into the next. */
export function Frame({ queue, count, before, onStop, children }: Pick<Pieces, 'count' | 'before' | 'onStop'> & { queue: { key: string; color: string }[]; children: React.ReactNode }) {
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
        <DropScene drops={drops} width={win.width} asked={asked} />
        {children}
      </ScrollView>
    </FrameContext.Provider>
  );
}

const COLUMN = { width: '100%', maxWidth: space.column, alignSelf: 'center' } as const;

/** What stands in the drop. The drop is drawn as deep as this turns out to be. */
export function Upper({ skill, title, children }: { skill: Pick<Skill, 'name'>; title: string; children: React.ReactNode }) {
  const f = useContext(FrameContext)!;
  const insets = useSafeAreaInsets();
  const room = Math.min(useWindowDimensions().width, space.column) - 52;
  const size = fitWord(title, isLong(title) || f.short ? 27 : 36, room);
  return (
    <View onLayout={(e) => f.onUpper(e.nativeEvent.layout.height)} style={{ flexGrow: 1 }}>
      <Settle ready={f.sized} style={{ flexGrow: 1 }}>
        <View style={[COLUMN, { flexGrow: 1, paddingTop: insets.top + (f.short ? 8 : 16), paddingHorizontal: 26, paddingBottom: f.short ? 28 : 44 }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Press onPress={f.onStop} accessibilityLabel="Stop for now" style={{ width: TOUCH, height: TOUCH, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
              <Close color={ON_HUE} />
            </Press>
            <Txt v="secondary" c={ON_HUE} style={{ fontWeight: '500' }}>
              {f.count}
            </Txt>
          </Row>
          {f.before ? (
            <Row gap={12} style={{ justifyContent: 'center' }}>
              {/* A long title gives way, never when it comes back. */}
              <Row gap={0} style={{ flexShrink: 1, minWidth: 0 }}>
                <Txt v="small" c={ON_HUE} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {f.before.title}
                </Txt>
                <Txt v="small" c={ON_HUE} numberOfLines={1} style={{ flexShrink: 0 }}>
                  {`: ${f.before.now}`}
                </Txt>
              </Row>
              <Press
                onPress={() => {
                  reverted();
                  f.before?.undo();
                }}
                style={{ minHeight: TOUCH, justifyContent: 'center' }}
              >
                <Txt v="small" c={ON_HUE} style={{ fontWeight: '600', textDecorationLine: 'underline' }}>
                  Undo
                </Txt>
              </Press>
            </Row>
          ) : null}

          <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: f.short ? 4 : 16 }}>
            <Txt v="secondary" c={ON_HUE} style={{ fontWeight: '500', textAlign: 'center' }}>
              {skill.name}
            </Txt>
            <Txt
              v="topicTitle"
              accessibilityRole="header"
              c={ON_HUE}
              style={{ marginTop: 8, marginBottom: 10, fontSize: size, lineHeight: Math.round(size * 1.18), textAlign: 'center' }}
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

export const OnHue = ({ children, bold, left }: { children: React.ReactNode; bold?: boolean; left?: boolean }) => (
  <Txt c={ON_HUE} style={{ maxWidth: left ? undefined : 300, textAlign: left ? 'left' : 'center', fontWeight: bold ? '600' : '400' }}>
    {children}
  </Txt>
);

/** A button on the subject's colour. The filled ones are below, where the rating is. */
function Outline({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      style={{ minHeight: 48, marginTop: 16, paddingHorizontal: 22, borderRadius: 24, borderWidth: 2, borderColor: 'rgba(255,255,255,0.75)', justifyContent: 'center' }}
    >
      <Txt c={ON_HUE} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </Press>
  );
}

/** Something extra. It must not look like the next step. */
function Aside({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={{ minHeight: TOUCH, marginTop: 10, justifyContent: 'center' }}>
      <Txt v="secondary" c={ON_HUE} style={{ textDecorationLine: 'underline' }}>
        {label}
      </Txt>
    </Press>
  );
}

type Answer = { key: string; label: string; when: string; name: string; onPress: () => void };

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
            {/* A bead cannot grow, so its words stop before they spill out of it. */}
            <Txt c={t.c.accFg} maxFontSizeMultiplier={1.15} style={{ fontSize: k < 0.9 ? 14 : 16, lineHeight: 21, fontWeight: '600' }}>
              {a.label}
            </Txt>
            <Txt c={t.c.accFg} maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ fontSize: k < 0.9 ? 11 : 12, lineHeight: 16 }}>
              {a.when}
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
    v.setValue(0.02);
    Animated.timing(v, { toValue: 1, delay, duration: motion.press, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE_DRIVER }).start();
  }, [delay, on, reduceMotion, v]);
  return <Animated.View style={[style, { opacity: v }]}>{children}</Animated.View>;
}

export const inBead = (days: number) => {
  const n = Math.max(1, Math.round(days));
  return n === 1 ? 'tomorrow' : `${n} days`;
};

function Quiet({ label, onPress, expanded }: { label: string; onPress: () => void; expanded?: boolean }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} accessibilityState={expanded === undefined ? undefined : { expanded }} style={{ minHeight: 48, justifyContent: 'center' }}>
      <Txt v="secondary" c={t.c.mut}>
        {label}
      </Txt>
    </Press>
  );
}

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
            <>
              <OnHue>{item.method}</OnHue>
              {topic.sub_skill ? <OnHue>{`Start with: ${topic.sub_skill}`}</OnHue> : null}
            </>
          )}

          {watch.length && !why ? (
            <View style={{ marginTop: 14 }}>
              <OnHue bold>{`Watch for: ${watch.map((m) => m.text).join('. ')}`}</OnHue>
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
                <Outline label={topic.answer ? 'Show the answer' : 'Show your hook'} onPress={() => ask(() => setOpen(true))} />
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
            label: RATING_LABEL[rating],
            when: inBead(days),
            name: `${RATING_LABEL[rating]}. ${RATING_HELP[rating]}. ${backIn(days)}`,
            onPress: () => onRate(rating),
          }))}
        />
        <Row style={{ marginTop: short ? 8 : 28, marginHorizontal: 8, justifyContent: 'space-between' }}>
          <Quiet label="Didn't get to it" onPress={() => onRate('pushed')} />
          <Quiet label={why ? 'Hide why' : 'Why this?'} expanded={why} onPress={() => ask(() => setWhy((w) => !w))} />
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
  const left = daysBetween(day, homework.due_on);
  const due = left < 0 ? `was due ${formatLong(homework.due_on)}` : left <= 1 ? `due ${inWords(left)}` : `due ${formatLong(homework.due_on)}`;
  return (
    <>
      <Upper skill={skill} title={homework.title}>
        <OnHue>{`Homework, ${due}. Do a part of it or finish it.`}</OnHue>
      </Upper>
      <Lower question="Is it finished?">
        <Answers
          answers={[
            { key: 'later', label: 'Not yet', when: 'back tomorrow', name: 'Not finished yet. Back tomorrow', onPress: onLater },
            { key: 'done', label: "It's done", when: 'off your list', name: "It's done. Off your list", onPress: onDone },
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
        <OnHue>A mistake to fix:</OnHue>
        <OnHue bold>{mistake.text}</OnHue>
        <View style={{ height: 12 }} />
        <OnHue>{skill.genre === 'reasoning' ? 'Do one problem where it can happen, and watch for it.' : 'Practise the part where it happens, and watch for it.'}</OnHue>
        {doc.settings.claude_questions ? <ClaudeButton label="Get a problem from Claude" text={mistakeMessage(mistake.text, topic, skill)} /> : null}
      </Upper>
      <Lower question="Did it happen again?">
        <Answers
          answers={[
            { key: 'again', label: 'Yes', when: inBead(SOON), name: `Yes, it happened again. ${backIn(SOON)}`, onPress: () => onDone(true) },
            { key: 'clean', label: 'No', when: staysAway(step) ? 'fixed' : inBead(LATER), name: `No, it stayed away. ${staysAway(step) ? 'Fixed' : backIn(LATER)}`, onPress: () => onDone(false) },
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
        <OnHue>{`The exam is ${inWords(daysBetween(day, on))}. Do a whole one on paper, with a clock and without notes.`}</OnHue>
        <View style={{ marginTop: 14 }}>
          <OnHue bold>{`Use: ${past.name}`}</OnHue>
        </View>
        {claude ? <ClaudeButton label="Get a new one from Claude" text={writeExamMessage(skill, numbered(doc, skill.id))} /> : null}
      </Upper>
      <Lower question="Have you done it?">
        <Answers
          answers={[
            { key: 'later', label: 'Not today', when: 'back tomorrow', name: 'Not today. Back tomorrow', onPress: onLater },
            { key: 'done', label: "It's done", when: 'see how it went', name: "It's done. Say how it went", onPress: onDone },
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
