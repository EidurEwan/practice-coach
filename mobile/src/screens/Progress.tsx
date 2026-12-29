import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { activity, outlook, summary } from '../engine/analytics';
import { STRENGTHS } from '../engine/bands';
import { formatLong } from '../engine/dates';
import { ExamGrade, examGrades, GradeRange } from '../engine/grade';
import { keepsSlipping, subjectLevels } from '../engine/proficiency';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { Bento, useGridPage, usePanelWidth } from '../ui/bento';
import { DayDots, GradeSpan, Level, TwoFutures } from '../ui/level';
import { Press, PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { SubjectBadge } from '../ui/icon';
import { iconOf } from '../ui/subjectIcon';
import { Screen, TitleBar } from '../ui/shell';
import { Unfold } from '../ui/swap';

const WEEKS = 12;
/** How far ahead the memory estimate looks, in days, and in how many steps. */
const AHEAD = 91;
const STEPS = 13;

const pct = (r: number) => `${Math.round(r * 100)}%`;
const daysOf = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * What has come of the work. It is only for looking: nothing here has to be
 * read to know what to do next, and nothing on it can be lost.
 */
export function ProgressScreen() {
  const t = useTheme();
  const nav = useNav();
  const { doc, day, updateSettings } = useStore();
  const page = useGridPage();
  const [how, setHow] = useState(false);

  const levels = useMemo(() => subjectLevels(doc), [doc]);
  const slips = useMemo(() => keepsSlipping(doc, 5), [doc]);
  const days = useMemo(() => activity(doc, day, WEEKS), [doc, day]);
  const month = useMemo(() => summary(doc, day), [doc, day]);
  const exams = useMemo(() => (doc.settings.claude_questions ? examGrades(doc, day) : []), [doc, day]);
  const estimated = doc.settings.claude_questions;
  const points = useMemo(() => (estimated ? outlook(doc, day, Array.from({ length: STEPS }, (_, i) => Math.round((i / (STEPS - 1)) * AHEAD))) : null), [doc, day, estimated]);
  const week = days.slice(-7).filter((d) => d.count).length;

  if (!levels.length) {
    return (
      <Screen>
        <TitleBar title="Progress" onBack={nav.back} />
        <Txt c={t.c.mut} style={{ marginTop: 6 }}>
          Write down what you have covered. Once you practise it, you can see here how well it holds.
        </Txt>
        <PrimaryButton label="Add topics" onPress={() => nav.go({ name: 'add' })} style={{ marginTop: 20 }} />
      </Screen>
    );
  }

  const went = month.recallRate30 === null ? '' : ` ${Math.round(month.recallRate30 * month.reviews30)} of ${month.reviews30} ratings were OK or Easy.`;
  const studied = `Studied on ${month.practised30} of the last 30 days.${went}`;

  return (
    <Screen style={page}>
      <TitleBar title="Progress" subtitle={week ? `Studied on ${daysOf(week)} this week` : undefined} onBack={nav.back} />

      <Bento style={{ marginTop: 22 }}>
      <Section title="Proficiency">
        {levels.map(({ skill, percent, topics, mix }) => {
          const about = mix.map((n, i) => (n ? `${n} ${STRENGTHS[i].toLowerCase()}` : '')).filter(Boolean).reverse().join(', ');
          return (
            <Press
              key={skill.id}
              scale={1}
              hitSlop={0}
              onPress={() => nav.go({ name: 'subject', id: skill.id })}
              accessibilityLabel={`${skill.name}, proficiency ${percent}%, ${topics} ${topics === 1 ? 'topic' : 'topics'}: ${about}`}
              style={{ paddingVertical: 10 }}
            >
              <Row gap={12} style={{ marginBottom: 6 }}>
                <SubjectBadge icon={iconOf(skill)} color={t.hue(skill.hue_index)} />
                <Txt v="rowTitle" style={{ flex: 1 }}>
                  {skill.name}
                </Txt>
                <Txt v="heading">{`${percent}%`}</Txt>
              </Row>
              <Level percent={percent} color={t.hue(skill.hue_index)} />
              <Txt v="small" c={t.c.mut} style={{ marginTop: 6 }}>
                {about}
              </Txt>
            </Press>
          );
        })}
        <TextButton label={how ? 'Hide how this works' : 'How this works'} onPress={() => setHow((x) => !x)} style={{ alignSelf: 'flex-start' }} />
        <Unfold style={{ paddingBottom: 6 }}>
          {how ? (
            <Txt v="secondary" c={t.c.mut}>
              Each time you rate a topic OK or Easy, it waits longer before it comes back. The longest wait it has earned is its proficiency: 10 days is 40%, five weeks is 60%, a year is 100%. A subject’s is the average of its topics. It never goes down, not even when you add new ones. A topic that no longer holds that long is marked as slipping.
            </Txt>
          ) : null}
        </Unfold>
      </Section>

      {/* A grade ahead matters more than an average. Without an exam it is only a hint. */}
      {exams.length ? <Grades exams={exams} weight={1.1} /> : null}
      {/* Without a first point nothing is being scheduled: every subject is paused or finished. */}
      {points?.[0].keepRecall ? <Memory points={points} weight={1.2} /> : null}
      {estimated && !exams.length ? <Grades exams={exams} /> : null}

      {slips.length ? (
        <Section title="Keeps slipping">
          {slips.map(({ topic, skill, times }) => (
            <Press
              key={topic.id}
              scale={1}
              hitSlop={0}
              onPress={() => nav.go({ name: 'subject', id: skill.id })}
              accessibilityLabel={`${topic.title}, ${skill.name}, failed or hard ${times} times`}
              style={{ minHeight: TOUCH, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 14 }}
            >
              <SubjectBadge icon={iconOf(skill)} color={t.hue(skill.hue_index)} />
              <Txt style={{ flex: 1 }}>{topic.title}</Txt>
              <Txt v="secondary" c={t.c.mut}>{`hard ${times} times`}</Txt>
            </Press>
          ))}
        </Section>
      ) : null}

      <Section title="The last 12 weeks" weight={1.2}>
        <View style={{ marginTop: 8 }}>
          <Dots days={days} label={studied} />
        </View>
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 10 }}>
          {studied}
        </Txt>
      </Section>

      {doc.settings.claude_questions ? null : (
        <Section title="Memory sky and grade prediction">
          <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4 }}>
            Both are worked out from an estimate of what you remember. Turning it on also adds a button for questions from Claude while you practise.
          </Txt>
          <TextButton label="Turn on the estimate" color={t.c.tx} onPress={() => updateSettings({ claude_questions: true })} style={{ alignSelf: 'flex-start' }} />
        </Section>
      )}
      </Bento>
    </Screen>
  );
}

function Dots(props: Omit<React.ComponentProps<typeof DayDots>, 'width'>) {
  return <DayDots {...props} width={usePanelWidth()} />;
}

function Section({ title, children }: { title: string; children: React.ReactNode; weight?: number }) {
  return (
    <View>
      <Txt v="section" accessibilityRole="header" style={{ marginBottom: 4 }}>
        {title}
      </Txt>
      {children}
    </View>
  );
}

/** An estimate, never a measurement, and called one. Part of the option in Settings. */
function Memory({ points }: { points: ReturnType<typeof outlook>; weight?: number }) {
  const t = useTheme();
  const nav = useNav();
  const width = usePanelWidth();
  const end = points[points.length - 1];
  const said = `In three months: ${pct(end.keepRecall)} if you keep going, ${pct(end.stopRecall)} if you stop today.`;

  return (
    <Section title="Memory, estimated">
      <Txt v="figure">{`About ${pct(points[0].keepRecall)}`}</Txt>
      <Txt v="secondary" c={t.c.mut} style={{ marginBottom: 14 }}>
        of your topics are probably still there today.
      </Txt>
      <TwoFutures keep={points.map((p) => p.keepRecall)} stop={points.map((p) => p.stopRecall)} width={width} label={said} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt v="small" c={t.c.mut}>
          Today
        </Txt>
        <Txt v="small" c={t.c.mut}>
          In three months
        </Txt>
      </Row>
      <Txt v="secondary" c={t.c.mut} style={{ marginTop: 8 }}>
        {said}
      </Txt>
      <TextButton label="See the memory sky" color={t.c.tx} onPress={() => nav.go({ name: 'sky' })} style={{ alignSelf: 'flex-start' }} />
    </Section>
  );
}

const said = ({ low, high }: GradeRange) => (low === high ? `${low}` : `${low} to ${high}`);

/** Where the exams are heading. A range, because it depends on which topics come up. */
function Grades({ exams }: { exams: ExamGrade[]; weight?: number }) {
  const t = useTheme();
  const width = usePanelWidth();
  const [how, setHow] = useState(false);
  return (
    <Section title="Grade prediction">
      {exams.length ? null : (
        <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4 }}>
          Give a subject an exam date, under Edit on its page, and its grade is predicted here.
        </Txt>
      )}
      {exams.map((e) => (
        <View key={e.skill.id} style={{ paddingVertical: 10 }}>
          <Txt v="rowTitle">{e.skill.name}</Txt>
          <Txt v="small" c={t.c.mut} style={{ marginBottom: 8 }}>
            {`Exam on ${formatLong(e.on)}`}
          </Txt>
          {e.ready ? (
            <>
              <Row align="baseline" gap={10} style={{ marginBottom: 6 }}>
                <Txt v="figure">{said(e.keep)}</Txt>
                <Txt v="secondary" c={t.c.mut}>
                  if you keep going
                </Txt>
              </Row>
              <GradeSpan low={e.keep.low} high={e.keep.high} color={t.hue(e.skill.hue_index)} width={width} />
              <Txt v="secondary" c={t.c.mut} style={{ marginTop: 14, marginBottom: 6 }}>
                {`${said(e.stop)} if you stop today`}
              </Txt>
              <GradeSpan low={e.stop.low} high={e.stop.high} color={t.c.edge} width={width} h={8} />
              {e.costs ? <Txt style={{ marginTop: 14 }}>{`${e.costs.title} is costing you most.`}</Txt> : null}
            </>
          ) : (
            <Txt v="secondary" c={t.c.mut}>{`Practise ${e.more} more ${e.more === 1 ? 'topic' : 'topics'} to see a prediction.`}</Txt>
          )}
        </View>
      ))}
      {exams.length ? (
        <>
          <TextButton label={how ? 'Hide how this is worked out' : 'How this is worked out'} onPress={() => setHow((x) => !x)} style={{ alignSelf: 'flex-start' }} />
          <Unfold style={{ paddingBottom: 6 }}>
            {how ? (
              <Txt v="secondary" c={t.c.mut}>
                It puts together how likely you are to remember each topic on the day and how your last ratings went. The grade is out of 10, and a range because it depends on what comes up. Only topics you have written down are counted. Tap a topic in its subject to say if it counts more or less in the exam.
              </Txt>
            ) : null}
          </Unfold>
        </>
      ) : null}
    </Section>
  );
}
