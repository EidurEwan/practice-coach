import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { summary } from '../engine/analytics';
import { STRENGTHS, strengthOf } from '../engine/bands';
import { daysBetween, formatLong, formatShort, formatWithYear, inWords } from '../engine/dates';
import { seasonEnded, targetOf } from '../engine/plan';
import { proficiencyAcross, proficiencyOf } from '../engine/proficiency';
import { Review, Skill, Topic } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { ON_HUE, space, TOUCH } from '../theme/tokens';
import { Bento, useGridPage } from '../ui/bento';
import { Strand } from '../ui/drops';
import { Back, Chevron } from '../ui/icons';
import { Disclose, LineItem, Press, PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { Screen, TitleBar, useWide } from '../ui/shell';
import { useTopColour } from '../ui/topColour';
import { Arrive, SubjectDome, SubjectDrops, SubjectItem, useOpenedFrom } from '../ui/subjectDrops';
import { MistakesSheet, PastExamsSheet } from './exerciseParts';
import { EditSubjectSheet, NewSubjectSheet, TopicSheet } from './skillParts';

const count = (n: number) => (n === 0 ? 'No topics yet' : `${n} ${n === 1 ? 'topic' : 'topics'}`);

/* ----------------------------------------------------------- all of them */

export function SubjectsScreen() {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const { doc, day } = store;
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const skills = doc.skills.filter((s) => !s.archived_at);
  const archived = doc.skills.filter((s) => s.archived_at);
  const month = useMemo(() => summary(doc, day), [day, doc]);

  return (
    <Screen>
      <TitleBar title="Subjects" />

      {skills.length ? (
        <SubjectDrops
          subjects={skills.map((s) => circleOf(s, doc.topics.filter((x) => !x.archived_at && x.skill_id === s.id), doc.reviews, t.hue(s.hue_index), day))}
          onOpen={(id) => nav.go({ name: 'subject', id })}
          onAdd={() => setAdding(true)}
        />
      ) : (
        <>
          <Txt c={t.c.mut} style={{ marginTop: 6 }}>
            Add what you are studying. Each subject gets its own colour.
          </Txt>
          <PrimaryButton label="Add a subject" onPress={() => setAdding(true)} style={{ marginTop: 20 }} />
        </>
      )}

      {skills.length ? (
        <View style={{ marginTop: 24, alignItems: 'center' }}>
          {month.practised30 ? (
            <Txt v="secondary" c={t.c.mut}>
              {`${month.practised30} ${month.practised30 === 1 ? 'day' : 'days'} studied in the last 30`}
            </Txt>
          ) : null}
          <TextButton label="See progress" color={t.c.tx} onPress={() => nav.go({ name: 'progress' })} />
        </View>
      ) : null}

      {archived.length ? (
        <>
          <Press onPress={() => setShowArchived((v) => !v)} accessibilityState={{ expanded: showArchived }} style={{ marginTop: 10, minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
            <Txt v="secondary" c={t.c.mut}>
              {`${archived.length} archived`}
            </Txt>
            <Chevron open={showArchived} size={12} color={t.c.mut} />
          </Press>
          {showArchived ? (
            <Disclose>
              {archived.map((s) => (
                <LineItem key={s.id} color={t.hue(s.hue_index)} title={s.name}>
                  <TextButton label="Restore" color={t.c.tx} onPress={() => store.restoreSkill(s.id)} />
                </LineItem>
              ))}
            </Disclose>
          ) : null}
        </>
      ) : null}

      <NewSubjectSheet open={adding} onClose={() => setAdding(false)} onAdded={(s) => nav.go({ name: 'add', subject: s.id })} />
    </Screen>
  );
}

/** What happens next in it, in two or three words. */
function nextWords(skill: Skill, topics: Topic[], day: string): string {
  if (skill.paused_at) return 'Paused';
  if (seasonEnded(skill, day)) return 'Finished';
  if (!topics.length) return '';
  const due = topics.filter((x) => x.due_on <= day).length;
  if (due) return `${due} waiting`;
  return `Next ${inWords(daysBetween(day, topics.map((x) => x.due_on).sort()[0]))}`;
}

/** What a subject's circle shows, and says. */
function circleOf(skill: Skill, topics: Topic[], reviews: Review[], color: string, day: string): SubjectItem {
  const known = proficiencyAcross(topics, reviews);
  const next = nextWords(skill, topics, day);
  const stopped = skill.paused_at || seasonEnded(skill, day);
  return {
    id: skill.id,
    name: skill.name,
    color,
    topics: topics.length,
    about: topics.length ? count(topics.length) : 'No topics',
    note: stopped ? next : known ? `${known}% proficient` : '',
    brief: stopped ? next : known ? `${known}%` : '',
    label: [skill.name, count(topics.length), `proficiency ${known}%`, next].filter(Boolean).join(', '),
  };
}

/* ----------------------------------------------------------- one of them */

export function SubjectScreen({ id }: { id: string }) {
  const t = useTheme();
  const nav = useNav();
  const store = useStore();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const width = useWindowDimensions().width - (wide ? space.side : 0);
  const from = useOpenedFrom(id);
  const grid = useGridPage();
  /** How deep the drop at the top hangs, from what is written in it. */
  const [top, setTop] = useState(0);
  const { doc, day } = store;
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<'mistakes' | 'exams' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const skill = doc.skills.find((s) => s.id === id && !s.archived_at);
  // Deleted or archived from here, or by another device while it was open.
  const missing = !skill;
  useTopColour(skill && !wide ? t.hue(skill.hue_index) : null);
  useEffect(() => {
    if (missing) nav.go({ name: 'subjects' });
  }, [missing, nav]);
  if (!skill) return null;

  const topics = doc.topics.filter((x) => !x.archived_at && x.skill_id === id).sort((a, b) => (a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0));
  const archived = doc.topics.filter((x) => x.archived_at && x.skill_id === id);
  const exam = targetOf(doc, skill);
  const made = topics.flatMap((x) => x.mistakes);
  const toFix = made.filter((m) => !m.fixed_on).length;
  const over = seasonEnded(skill, day);
  const known = proficiencyAcross(topics, doc.reviews);
  const about = exam ? (exam < day ? `Exam was ${formatWithYear(exam)}` : `Exam on ${formatLong(exam)}`) : count(topics.length);
  const column = { width: '100%', maxWidth: space.column, alignSelf: 'center', paddingHorizontal: space.gutter } as const;

  return (
    <View style={{ flex: 1 }}>
      <SubjectDome id={id} color={t.hue(skill.hue_index)} width={width} height={top} from={from} />
      <View onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        <Arrive when={!!from} style={[column, { paddingTop: insets.top + 16, paddingBottom: 56 }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Press onPress={nav.back} accessibilityLabel="Back" style={{ width: TOUCH, height: TOUCH, marginLeft: -12, alignItems: 'center', justifyContent: 'center' }}>
              <Back size={24} color={ON_HUE} />
            </Press>
            <TextButton label="Edit" color={ON_HUE} onPress={() => setEditing(true)} />
          </Row>
          <Txt v="screenTitle" accessibilityRole="header" c={ON_HUE} style={{ marginTop: 12, textAlign: 'center' }}>
            {skill.name}
          </Txt>
          {known ? (
            <Txt v="heading" c={ON_HUE} style={{ marginTop: 6, textAlign: 'center' }}>
              {`${known}% proficient`}
            </Txt>
          ) : null}
          <Txt v="secondary" c={ON_HUE} style={{ marginTop: known ? 2 : 6, textAlign: 'center' }}>
            {about}
          </Txt>
        </Arrive>
      </View>

      <Arrive when={!!from} style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[column, grid, { paddingTop: 20, paddingBottom: 20 }]} showsVerticalScrollIndicator={false}>
          {skill.paused_at || over ? (
            <Row gap={12} style={{ marginBottom: 12, justifyContent: 'space-between' }}>
              <Txt c={t.c.mut} style={{ flex: 1 }}>
                {skill.paused_at ? 'Paused. Nothing from it comes up.' : 'The exam has passed, so nothing from it comes up.'}
              </Txt>
              <TextButton
                label={skill.paused_at ? 'Resume' : 'Keep practising'}
                color={t.c.tx}
                onPress={() => (skill.paused_at ? store.resumeSkill(id) : store.updateSkill(id, { target_date: null }))}
              />
            </Row>
          ) : null}

          {topics.length ? (
            <Bento bare>
            {STRENGTHS.map((name, g) => {
              const rows = topics.filter((x) => strengthOf(x.interval_days) === g);
              if (!rows.length) return null;
              return (
                <View key={name} style={{ marginBottom: grid ? 0 : 28 }}>
                  <Txt v="section" accessibilityRole="header" style={{ marginBottom: 4 }}>
                    {name}
                  </Txt>
                  {/* The better a topic holds, the bigger its drop. */}
                  <Strand
                    r={[8, 10.5, 13][g]}
                    gap={[24, 19, 14][g]}
                    minHeight={TOUCH}
                    rows={rows.map((x) => ({
                      key: x.id,
                      color: t.hue(skill.hue_index),
                      joined: true,
                      children: <TopicRow topic={x} reviews={doc.reviews} day={day} quiet={!!skill.paused_at || over} onPress={() => setOpenId(x.id)} />,
                    }))}
                  />
                </View>
              );
            })}
            </Bento>
          ) : (
            <Txt c={t.c.mut}>Write down what you have covered, and each topic gets a day to come back.</Txt>
          )}

          {made.length ? <More label="Your mistakes" note={toFix ? `${toFix} to fix` : 'All fixed'} onPress={() => setSheet('mistakes')} /> : null}
          {topics.length && ((exam && !over) || skill.past_exams.length) ? (
            <More label="Past exams" note={skill.past_exams.length ? String(skill.past_exams.length) : 'Add one'} onPress={() => setSheet('exams')} />
          ) : null}

          {archived.length ? (
            <>
              <Press onPress={() => setShowArchived((v) => !v)} accessibilityState={{ expanded: showArchived }} style={{ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
                <Txt v="secondary" c={t.c.mut}>
                  {`${archived.length} archived`}
                </Txt>
                <Chevron open={showArchived} size={12} color={t.c.mut} />
              </Press>
              {showArchived
                ? archived.map((x) => (
                    <Row key={x.id} gap={12}>
                      <Txt c={t.c.mut} style={{ flex: 1 }}>
                        {x.title}
                      </Txt>
                      <TextButton label="Restore" color={t.c.tx} onPress={() => store.restoreTopic(x.id)} />
                    </Row>
                  ))
                : null}
            </>
          ) : null}
        </ScrollView>
      </Arrive>

      <Arrive when={!!from} style={[column, { paddingTop: 12, paddingBottom: Math.max(16, insets.bottom + 8) }]}>
        <PrimaryButton label="Add topics" onPress={() => nav.go({ name: 'add', subject: id })} />
      </Arrive>

      <EditSubjectSheet skill={editing ? skill : null} onClose={() => setEditing(false)} />
      <MistakesSheet topics={topics} open={sheet === 'mistakes'} onClose={() => setSheet(null)} />
      <PastExamsSheet skill={skill} open={sheet === 'exams'} onClose={() => setSheet(null)} />
      <TopicSheet topic={topics.find((x) => x.id === openId) ?? null} skill={skill} onClose={() => setOpenId(null)} />
    </View>
  );
}

/** Something kept with the subject, under its topics. */
function More({ label, note, onPress }: { label: string; note: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press scale={1} hitSlop={0} onPress={onPress} accessibilityLabel={`${label}, ${note}`} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Txt v="rowTitle" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt v="secondary" c={t.c.mut}>
        {note}
      </Txt>
    </Press>
  );
}

function TopicRow({ topic, reviews, day, quiet, onPress }: { topic: Topic; reviews: Review[]; day: string; quiet: boolean; onPress: () => void }) {
  const t = useTheme();
  const { percent, practised, slipping } = proficiencyOf(topic, reviews);
  const left = daysBetween(day, topic.due_on);
  const when = quiet ? '' : left <= 0 ? 'today' : left === 1 ? 'tomorrow' : formatShort(topic.due_on).split(' ').slice(1).join(' ');
  return (
    <Press
      scale={1}
      hitSlop={0}
      onPress={onPress}
      accessibilityLabel={[topic.title, practised ? `proficiency ${percent}%` : 'not practised yet', slipping ? 'slipping' : '', when].filter(Boolean).join(', ')}
      style={{ minHeight: TOUCH, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <View style={{ flex: 1 }}>
        <Txt v="rowTitle">{topic.title}</Txt>
        {slipping ? (
          <Txt v="small" c={t.c.mut}>
            Slipping
          </Txt>
        ) : null}
      </View>
      {practised ? <Txt v="small">{`${percent}%`}</Txt> : null}
      <Txt v="small" c={t.c.mut} style={{ minWidth: 66, textAlign: 'right' }}>
        {when}
      </Txt>
    </Press>
  );
}
