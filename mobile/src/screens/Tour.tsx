import React, { useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backIn } from '../engine/dates';
import { newTopicDefaults, previewRatings } from '../engine/schedule';
import { Rating, Topic } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { ACCOUNTS_ENABLED } from '../sync/availability';
import { RATING_HELP, RATING_LABEL } from '../theme/colors';
import { useTheme } from '../theme/theme';
import { ON_HUE, ON_HUE_INK, space, TOUCH } from '../theme/tokens';
import { takeIn } from '../ui/beads';
import { DropScene, Settle } from '../ui/drops';
import { tapped } from '../ui/feedback';
import { Close } from '../ui/icons';
import { Logo } from '../ui/logo';
import { Drop, hanging, TAIL_DEPTH, TAIL_MOST } from '../ui/metaball';
import { Press, PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { Screen, useWide } from '../ui/shell';
import { Footer } from './Onboarding';
import { Answers, Do, Frame, inBead, Lower, RATING_ICON, Upper } from './Session';
import { Core, DropButton, useDropSize } from './Today';

/**
 * One day in three pages, played through with an example: what is next, how it
 * went, when it is back. Drawn with the parts of the real day, so that one is
 * known already. Nothing here is saved. Shown before setup, and from Settings.
 */
export function TourScreen({ step, rating }: { step: number; rating?: Rating }) {
  if (step <= 1) return <Next />;
  return step === 2 ? <HowItWent /> : <WhenItsBack first={rating ?? 'ok'} />;
}

const EXAMPLE = { subject: 'Spanish', title: 'Past tense endings', how: 'Recall it, write a sentence' };
/** The example first, then others only seen as drops. The numbers are places in the row of subject colours. */
const DAY = [
  { key: 'tour a', hue: 0, icon: 'speech' },
  { key: 'tour b', hue: 1, icon: 'atom' },
  { key: 'tour c', hue: 2, icon: 'columns' },
  { key: 'tour d', hue: 0, icon: 'speech' },
] as const;
const ICONS = Object.fromEntries(DAY.map((d) => [d.key, d.icon]));
const ORDER: Rating[] = ['failed', 'hard', 'ok', 'easy'];

const useQueue = () => {
  const t = useTheme();
  return useMemo(() => DAY.map(({ key, hue, icon }) => ({ key, icon, color: t.hue(hue) })), [t]);
};

/** Where the tour goes when it is over: on to setup, or back to where it was asked for. */
function useLeave() {
  const nav = useNav();
  const seen = useStore().doc.settings.onboarded;
  return { seen, leave: () => nav.go(seen ? { name: 'settings' } : { name: 'onboarding', step: 1 }) };
}

function Next() {
  const t = useTheme();
  const nav = useNav();
  const { seen, leave } = useLeave();
  const { page, r } = useDropSize();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const queue = useQueue();
  const account = ACCOUNTS_ENABLED && !seen;
  const [box, setBox] = useState<{ y: number; height: number } | null>(null);
  const floor = height - insets.bottom - (account ? 72 : 16);
  const scale = box ? Math.max(0.5, Math.min(TAIL_MOST, (floor - box.y - box.height - 16) / TAIL_DEPTH)) : 1;
  const drops = useMemo(() => (box ? hanging(queue, { top: box.y, height: box.height, r, scale }) : null), [box, queue, r, scale]);
  const short = height < 700;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Screen style={{ flexGrow: 1 }} bottomPadding={0}>
          <DropScene drops={drops} icons={ICONS} width={page} />
          <Settle>
            <Row style={{ minHeight: TOUCH, justifyContent: 'space-between' }}>
              <Logo height={30} />
              {seen ? (
                <Press onPress={leave} accessibilityLabel="Close" style={{ width: TOUCH, height: TOUCH, marginRight: -11, alignItems: 'center', justifyContent: 'center' }}>
                  <Close color={t.c.mut} />
                </Press>
              ) : (
                <TextButton label="Skip the example" onPress={leave} />
              )}
            </Row>
            <Txt v={short ? 'section' : 'screenTitle'} accessibilityRole="header" style={{ marginTop: short ? 4 : 8 }}>
              The app picks what you study next
            </Txt>
            <Txt v={short ? 'secondary' : 'body'} c={t.c.mut} style={{ marginTop: short ? 2 : 8, marginBottom: short ? 14 : 24 }}>
              Here is an example. The big drop is what to do now, and the rest waits its turn.
            </Txt>
          </Settle>
          <View
            onLayout={(e) => {
              const { y, height: h } = e.nativeEvent.layout;
              setBox((b) => (b && b.y === y && b.height === h ? b : { y, height: h }));
            }}
            style={{ alignSelf: 'center' }}
          >
            <Settle>
              <Core r={r} icon="speech" howIcon="pencil" sub={EXAMPLE.subject} title={EXAMPLE.title} how={EXAMPLE.how} color={ON_HUE}>
                <DropButton label="Start" bg={ON_HUE} fg={ON_HUE_INK} onPress={() => nav.go({ name: 'tour', step: 2 })} />
              </Core>
            </Settle>
          </View>
          <View style={{ height: TAIL_DEPTH * scale }} />
        </Screen>
      </View>
      {account ? (
        <Settle>
          <Footer>
            <TextButton label="I already have an account" onPress={() => nav.go({ name: 'account', from: 'onboarding', step: 'welcome' })} />
          </Footer>
        </Settle>
      ) : null}
    </View>
  );
}

/** What the real schedule would do with a topic that has been back a few times. */
function useBack(): Record<Rating, number> {
  const { day } = useStore();
  return useMemo(() => {
    const topic = { ...newTopicDefaults('language', false, day), state: 'learning', interval_days: 6, repetition: 3 } as Topic;
    return Object.fromEntries(previewRatings(topic, 'language', day).map((p) => [p.rating, Math.max(1, Math.round(p.days))])) as Record<Rating, number>;
  }, [day]);
}

/** `named` has the names of the answers under their icons, for the first time they are seen. */
function ExampleAnswers({ named, onAnswer }: { named?: boolean; onAnswer: (rating: Rating) => void }) {
  const back = useBack();
  return (
    <Answers
      answers={ORDER.map((rating, i) => ({
        key: rating,
        icon: RATING_ICON[rating],
        under: named ? RATING_LABEL[rating] : inBead(back[rating]),
        name: `${RATING_LABEL[rating]}. ${RATING_HELP[rating]}. ${backIn(back[rating])}`,
        onPress: () => {
          tapped();
          takeIn(i);
          onAnswer(rating);
        },
      }))}
    />
  );
}

function HowItWent() {
  const t = useTheme();
  const nav = useNav();
  const queue = useQueue();
  return (
    <Frame queue={queue} count={{ at: 1, of: DAY.length }} before={null} onStop={nav.back}>
      <Upper skill={{ name: EXAMPLE.subject, icon: 'speech' }} title={EXAMPLE.title}>
        <Do icon="pencil">{EXAMPLE.how}</Do>
      </Upper>
      <Lower question="How did it go?">
        <ExampleAnswers named onAnswer={(rating) => nav.go({ name: 'tour', step: 3, rating })} />
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 16, textAlign: 'center' }}>
          You study on paper first, then say honestly how it went. Try any answer.
        </Txt>
      </Lower>
    </Frame>
  );
}

const MARKS = [
  { days: 0, label: 'Today' },
  { days: 7, label: 'A week' },
  { days: 30, label: 'A month' },
];

function WhenItsBack({ first }: { first: Rating }) {
  const t = useTheme();
  const { seen, leave } = useLeave();
  const back = useBack();
  const wide = useWide();
  const { page } = useDropSize();
  /** What a taller page has over the shortest, shared out so none of it gathers at the bottom. */
  const spare = Math.max(0, Math.min(180, useWindowDimensions().height - 640));
  const short = spare < 60;
  const [rating, setRating] = useState(first);
  const [box, setBox] = useState<number | null>(null);
  const asked = useRef(0);

  // The first days are far apart and the later ones close, or a week and a month would not both fit.
  const inner = page - 2 * space.gutter;
  const last = Math.max(30, back.easy);
  const at = (days: number) => 22 + ((inner - 66) * Math.log1p(days)) / Math.log1p(last);
  const tall = 84 + spare * 0.5;
  const color = t.hue(DAY[0].hue);
  const days = back[rating];
  const r = 17 + spare * 0.05 + (14 + spare * 0.1) * (Math.log1p(days) / Math.log1p(last));
  const x = at(days) - inner / 2;
  const drops = useMemo<Drop[] | null>(() => (box === null ? null : [{ key: DAY[0].key, color, x, y: box + tall - r - 6, r, stretch: 0 }]), [box, color, r, tall, x]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Screen bottomPadding={8}>
          <DropScene drops={drops} width={page} asked={asked} />
          <Settle style={{ paddingTop: wide || short ? 0 : 28 }}>
            <Txt v="screenTitle" accessibilityRole="header" accessibilityLiveRegion="polite">
              {`${RATING_LABEL[rating]}.\nB${backIn(days).slice(1)}.`}
            </Txt>
            <Txt c={t.c.mut} style={{ marginTop: 8 }}>
              The better it went, the longer it stays away. That leaves time for the rest.
            </Txt>
          </Settle>
          <View onLayout={(e) => setBox(e.nativeEvent.layout.y)} style={{ height: tall + 30, marginTop: 4 + spare * 0.15 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={{ position: 'absolute', left: 0, right: 0, top: tall, height: 2, borderRadius: 1, backgroundColor: t.c.edge }} />
            {MARKS.map((m) => (
              <View key={m.label} style={{ position: 'absolute', left: at(m.days) - 40, width: 80, top: tall - 4, alignItems: 'center' }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.c.edge }} />
                <Txt v="small" c={t.c.mut} maxFontSizeMultiplier={1.2} style={{ marginTop: 4 }}>
                  {m.label}
                </Txt>
              </View>
            ))}
          </View>
          <Txt v="section" style={{ marginTop: 14 + spare * 0.2, marginBottom: 14, textAlign: 'center' }}>
            Try another answer
          </Txt>
          <ExampleAnswers
            onAnswer={(next) => {
              asked.current = Date.now();
              setRating(next);
            }}
          />
        </Screen>
      </View>
      <Footer>
        <PrimaryButton label={seen ? 'Done' : 'Set up mine'} onPress={leave} />
      </Footer>
    </View>
  );
}
