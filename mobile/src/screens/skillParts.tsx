import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { lastPractised, recallOn } from '../engine/analytics';
import { STRENGTHS, strengthOf } from '../engine/bands';
import { Day, daysBetween, formatShort, formatWithYear, inWords } from '../engine/dates';
import { curveFor, detectGenre, Genre, GENRE_PLAIN, GENRES, PhysicalKind } from '../engine/genres';
import { needsEncoding } from '../engine/intake';
import { targetOf } from '../engine/plan';
import { proficiencyOf, toNext } from '../engine/proficiency';
import { calibrationFrom, RecallAnswer } from '../engine/schedule';
import { Skill, Topic } from '../engine/types';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { ON_HUE, radius, TOUCH } from '../theme/tokens';
import { DayPicker } from '../ui/DayPicker';
import { Icon, IconName } from '../ui/icon';
import { Chevron } from '../ui/icons';
import { Chip, Disclose, Field, Label, Press, PrimaryButton, Row, Segmented, TextButton, Txt } from '../ui/primitives';
import { Level } from '../ui/level';
import { Sheet } from '../ui/shell';
import { iconFor, iconOf, SUBJECT_ICONS } from '../ui/subjectIcon';

/* ------------------------------------------------------- shared settings */

/** A row that names a setting, shows its value, and opens to change it. */
function Opens({ label, value, mark, open, onToggle, children }: { label: string; value: string; /** An icon that stands for the value, before it. */ mark?: IconName; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.c.line }}>
      <Press scale={1} onPress={onToggle} accessibilityState={{ expanded: open }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Txt v="rowTitle">{label}</Txt>
        <Txt v="secondary" c={t.c.mut} numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>
          {value}
        </Txt>
        {mark ? <Icon name={mark} size={24} color={t.c.tx} /> : null}
        <Chevron open={open} color={t.c.mut} />
      </Press>
      {open ? <Disclose style={{ paddingBottom: 16 }}>{children}</Disclose> : null}
    </View>
  );
}

function KindPicker({ genre, kind, onGenre, onKind }: { genre: Genre; kind: PhysicalKind; onGenre: (g: Genre) => void; onKind: (k: PhysicalKind) => void }) {
  return (
    <>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {GENRES.map((g) => (
          <Chip key={g} label={GENRE_PLAIN[g]} selected={genre === g} onPress={() => onGenre(g)} />
        ))}
      </Row>
      {genre === 'physical' ? (
        <View style={{ marginTop: 12 }}>
          <Segmented
            value={kind}
            onChange={onKind}
            options={[
              { key: 'closed', label: 'Always the same' },
              { key: 'open', label: 'Changes each time' },
            ]}
          />
        </View>
      ) : null}
    </>
  );
}

function IconPicker({ value, color, onChange }: { value: IconName; color: string; onChange: (icon: IconName) => void }) {
  const t = useTheme();
  return (
    <Row gap={5} style={{ flexWrap: 'wrap' }}>
      {SUBJECT_ICONS.map(({ icon, label }) => {
        const on = icon === value;
        return (
          <Press
            key={icon}
            hitSlop={0}
            onPress={() => onChange(icon)}
            accessibilityLabel={label}
            accessibilityState={{ selected: on }}
            style={{ width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? color : t.c.sunk }}
          >
            <Icon name={icon} color={on ? ON_HUE : t.c.tx} />
          </Press>
        );
      })}
    </Row>
  );
}

/** One row that asks for the exam. Nothing has to be set. */
export function ExamRow({ value, onChange }: { value: Day | null; onChange: (d: Day | null) => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: t.c.line }}>
      <Opens label="Exam date" value={value ? formatWithYear(value) : 'If you know it'} open={open} onToggle={() => setOpen((o) => !o)}>
        <ExamDate
          value={value}
          onChange={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      </Opens>
    </View>
  );
}

function ExamDate({ value, onChange }: { value: Day | null; onChange: (d: Day | null) => void }) {
  const t = useTheme();
  const { day } = useStore();
  return (
    <>
      <Txt v="small" c={t.c.mut} style={{ marginBottom: 8 }}>
        Practice becomes exam-like in the weeks before, and stops after it. Nothing is deleted.
      </Txt>
      <DayPicker value={value} min={day} onChange={onChange} />
      {value ? <TextButton label="No exam date" onPress={() => onChange(null)} /> : null}
    </>
  );
}

/* ----------------------------------------------------------- new subject */

/** A name is all it takes. How it is practised follows from the name, and can be corrected. */
export function NewSubjectSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded?: (s: Skill) => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      <NewSubject onClose={onClose} onAdded={onAdded} />
    </Sheet>
  );
}

function NewSubject({ onClose, onAdded }: { onClose: () => void; onAdded?: (s: Skill) => void }) {
  const t = useTheme();
  const store = useStore();
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<Genre | null>(null);
  const [kind, setKind] = useState<PhysicalKind>('closed');
  const [target, setTarget] = useState<Day | null>(null);
  const [part, setPart] = useState<'kind' | 'exam' | null>(null);
  const genre = chosen ?? detectGenre(name).genre;

  const add = () => {
    if (!name.trim()) return;
    const s = store.createSkill({ name, genre, physical_kind: genre === 'physical' ? kind : null, target_date: target });
    onClose();
    onAdded?.(s);
  };

  return (
    <View>
      <Txt v="sheetTitle" style={{ marginBottom: 16 }}>
        New subject
      </Txt>
      <Field value={name} onChangeText={setName} placeholder="Linear algebra" name="Subject" onSubmitEditing={add} />
      {name.trim() ? (
        <View style={{ marginTop: 14 }}>
          <Opens label="Practised by" value={GENRE_PLAIN[genre]} open={part === 'kind'} onToggle={() => setPart(part === 'kind' ? null : 'kind')}>
            <KindPicker genre={genre} kind={kind} onGenre={setChosen} onKind={setKind} />
          </Opens>
          <Opens label="Exam date" value={target ? formatWithYear(target) : 'Not set'} open={part === 'exam'} onToggle={() => setPart(part === 'exam' ? null : 'exam')}>
            <ExamDate
              value={target}
              onChange={(d) => {
                setTarget(d);
                setPart(null);
              }}
            />
          </Opens>
          <View style={{ height: 1, backgroundColor: t.c.line }} />
        </View>
      ) : null}
      <PrimaryButton label="Add subject" disabled={!name.trim()} onPress={add} style={{ marginTop: 18 }} />
      <TextButton label="Cancel" onPress={onClose} style={{ marginTop: 4 }} />
    </View>
  );
}

/* ---------------------------------------------------------- edit subject */

/** Everything about a subject that can change, and the ways to put it away. */
export function EditSubjectSheet({ skill, onClose, onGone, short }: { skill: Skill | null; onClose: () => void; onGone?: () => void; short?: boolean }) {
  return (
    <Sheet open={!!skill} onClose={onClose}>
      {skill ? <EditSubject key={skill.id} skill={skill} onClose={onClose} onGone={onGone} short={short} /> : null}
    </Sheet>
  );
}

function EditSubject({ skill, onClose, onGone, short }: { skill: Skill; onClose: () => void; onGone?: () => void; short?: boolean }) {
  const t = useTheme();
  const store = useStore();
  const [name, setName] = useState(skill.name);
  const [level, setLevel] = useState(skill.level ?? '');
  const [target, setTarget] = useState<Day | null>(skill.target_date);
  const [genre, setGenre] = useState<Genre>(skill.genre);
  const [kind, setKind] = useState<PhysicalKind>(skill.physical_kind ?? 'closed');
  const [icon, setIcon] = useState(skill.icon);
  const [calibration, setCalibration] = useState(skill.calibration);
  const estimates = useStore().doc.settings.claude_questions;
  const [part, setPart] = useState<'kind' | 'exam' | 'icon' | 'level' | 'gaps' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toggle = (p: typeof part) => () => setPart((x) => (x === p ? null : p));

  if (deleting) return <DeleteSubject skill={skill} onKeep={() => setDeleting(false)} onGone={() => { onClose(); onGone?.(); }} />;

  const save = () => {
    store.updateSkill(skill.id, { name, level, target_date: target, genre, physical_kind: genre === 'physical' ? kind : null, calibration, icon });
    onClose();
  };

  return (
    <View>
      <Txt v="sheetTitle" style={{ marginBottom: 16 }}>
        Edit subject
      </Txt>
      <Field value={name} onChangeText={setName} placeholder={skill.name} name="Name" />
      <View style={{ height: 14 }} />
      <Opens label="Icon" value={SUBJECT_ICONS.find((x) => x.icon === iconOf({ name, icon }))!.label} mark={iconOf({ name, icon })} open={part === 'icon'} onToggle={toggle('icon')}>
        <IconPicker
          value={iconOf({ name, icon })}
          color={t.hue(skill.hue_index)}
          onChange={(next) => {
            // The one its name asks for keeps following the name.
            setIcon(next === iconFor(name) ? null : next);
            setPart(null);
          }}
        />
      </Opens>
      <Opens label="Practised by" value={GENRE_PLAIN[genre]} open={part === 'kind'} onToggle={toggle('kind')}>
        <KindPicker genre={genre} kind={kind} onGenre={setGenre} onKind={setKind} />
        {genre !== skill.genre ? (
          <Txt v="small" c={t.c.mut} style={{ marginTop: 10 }}>
            Days already set stay as they are. The change starts with each topic's next rating.
          </Txt>
        ) : null}
      </Opens>
      <Opens label="Exam date" value={target ? formatWithYear(target) : 'Not set'} open={part === 'exam'} onToggle={toggle('exam')}>
        <ExamDate
          value={target}
          onChange={(d) => {
            setTarget(d);
            setPart(null);
          }}
        />
      </Opens>
      {short ? null : (
        <>
          <Opens label="Level" value={level.trim() || 'Not set'} open={part === 'level'} onToggle={toggle('level')}>
            <Field value={level} onChangeText={setLevel} placeholder="First year, HL, Grade 6" name="Level" />
          </Opens>
          {/* Part of the memory estimate. One already set stays in reach, so it can be undone. */}
          {estimates || calibration !== 1 ? (
            <Opens
              label="How fast you forget"
              value={calibration === 1 ? 'Usual' : calibration > 1 ? 'Slower than usual' : 'Faster than usual'}
              open={part === 'gaps'}
              onToggle={toggle('gaps')}
            >
              <Diagnostic
                genre={genre}
                current={calibration}
                onApply={(f) => {
                  setCalibration(f);
                  setPart(null);
                }}
              />
            </Opens>
          ) : null}
        </>
      )}
      <View style={{ height: 1, backgroundColor: t.c.line }} />

      <PrimaryButton label="Save" onPress={save} disabled={!name.trim()} style={{ marginTop: 18 }} />
      {short ? (
        <TextButton label="Cancel" onPress={onClose} style={{ marginTop: 4 }} />
      ) : (
        <Row style={{ marginTop: 6, justifyContent: 'space-between' }}>
          <TextButton
            label={skill.paused_at ? 'Resume' : 'Pause'}
            onPress={() => {
              if (skill.paused_at) store.resumeSkill(skill.id);
              else store.pauseSkill(skill.id);
              onClose();
            }}
          />
          <TextButton
            label="Archive"
            onPress={() => {
              store.archiveSkill(skill.id);
              onClose();
              onGone?.();
            }}
          />
          <TextButton label="Delete" onPress={() => setDeleting(true)} />
        </Row>
      )}
    </View>
  );
}

/**
 * Deleting takes the topics and their history too, so it says how much that is
 * and offers Archive, which is nearly always what was meant.
 */
function DeleteSubject({ skill, onKeep, onGone }: { skill: Skill; onKeep: () => void; onGone: () => void }) {
  const t = useTheme();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const { topics, ratings } = store.skillFootprint(skill.id);
  return (
    <View>
      <Txt v="sheetTitle">{`Delete ${skill.name}?`}</Txt>
      <Txt c={t.c.mut} style={{ marginTop: 8 }}>
        {`${topics} ${topics === 1 ? 'topic' : 'topics'} and ${ratings} ${ratings === 1 ? 'rating' : 'ratings'} go with it, and it cannot be undone. Archiving hides the subject and keeps everything.`}
      </Txt>
      <PrimaryButton
        label="Archive instead"
        style={{ marginTop: 20 }}
        onPress={() => {
          store.archiveSkill(skill.id);
          onGone();
        }}
      />
      <PrimaryButton
        label={busy ? 'Deleting' : 'Delete it'}
        tone="danger"
        disabled={busy}
        style={{ marginTop: 10 }}
        onPress={() => {
          setBusy(true);
          store
            .deleteSkill(skill.id)
            .catch(() => undefined)
            .finally(onGone);
        }}
      />
      <TextButton label="Keep it" onPress={onKeep} style={{ marginTop: 4 }} />
    </View>
  );
}

/* ------------------------------------------------------------ diagnostic */

const AGO = [2, 4, 7, 14, 30];

type Answer = { daysAgo: number; recall: RecallAnswer };

/**
 * The forgetting-rate diagnostic: up to three real recall attempts, each at
 * something learned a known number of days ago and not looked at since. The
 * factor and what it does to the curve update as the answers change, so the
 * consequence is visible before it is applied.
 */
function Diagnostic({
  genre,
  current,
  onApply,
}: {
  genre: Genre;
  current: number;
  onApply: (factor: number) => void;
}) {
  const t = useTheme();
  const [answers, setAnswers] = useState<Answer[]>([{ daysAgo: 7, recall: 'partly' }]);
  const factor = calibrationFrom(answers);
  const base = curveFor(genre).slice(0, 5);
  const scaled = base.map((d) => Math.max(1, Math.round(d * factor)));
  const set = (i: number, patch: Partial<Answer>) => setAnswers((a) => a.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  return (
    <View>
      <Txt v="secondary" c={t.c.mut} style={{ lineHeight: 19 }}>
        Think of something from this subject you learned once and have not looked at since. Try to recall it before
        checking, then say how it went. Three tries give a steadier answer.
      </Txt>

      {answers.map((a, i) => (
        <View key={i} style={{ marginTop: 14, padding: 12, borderRadius: radius.input, backgroundColor: t.c.sunk }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Label>{`Try ${i + 1}`}</Label>
            {answers.length > 1 ? (
              <Press onPress={() => setAnswers((x) => x.filter((_, k) => k !== i))} style={{ minHeight: TOUCH, justifyContent: 'center' }}>
                <Txt v="secondary" c={t.c.fnt}>
                  Remove
                </Txt>
              </Press>
            ) : null}
          </Row>
          <Txt v="secondary" c={t.c.fnt} style={{ marginTop: 8 }}>
            Learned this many days ago
          </Txt>
          <Row gap={6} style={{ marginTop: 6, flexWrap: 'wrap' }}>
            {AGO.map((d) => (
              <Chip key={d} label={`${d}`} selected={a.daysAgo === d} onPress={() => set(i, { daysAgo: d })} style={{ paddingHorizontal: 14 }} />
            ))}
          </Row>
          <Txt v="secondary" c={t.c.fnt} style={{ marginTop: 10 }}>
            Did it come back?
          </Txt>
          <View style={{ marginTop: 6 }}>
            <Segmented
              value={a.recall}
              onChange={(recall) => set(i, { recall })}
              options={[
                { key: 'no', label: 'No' },
                { key: 'partly', label: 'Partly' },
                { key: 'yes', label: 'Yes, fully' },
              ]}
            />
          </View>
        </View>
      ))}

      {answers.length < 3 ? (
        <TextButton label="Add another try" onPress={() => setAnswers((a) => [...a, { daysAgo: 7, recall: 'partly' }])} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
      ) : null}

      <View style={{ marginTop: 12, padding: 14, borderRadius: radius.input, borderWidth: 1, borderColor: t.c.line }}>
        <Row style={{ justifyContent: 'space-between' }} align="baseline">
          <Txt v="rowTitle">
            {factor === 1 ? 'You are about average' : factor > 1 ? `Gaps get ${Math.round((factor - 1) * 100)}% longer` : `Gaps get ${Math.round((1 - factor) * 100)}% shorter`}
          </Txt>
        </Row>
        <Txt v="secondary" c={t.c.fnt} style={{ marginTop: 6 }}>
          {`Usual: ${base.join(', ')} days`}
        </Txt>
        <Txt v="secondary" c={t.c.tx} style={{ marginTop: 2 }}>
          {`Yours: ${scaled.join(', ')} days`}
        </Txt>
      </View>

      <PrimaryButton
        label={factor === current ? 'No change' : 'Use these gaps'}
        disabled={factor === current}
        onPress={() => onApply(factor)}
        style={{ marginTop: 12 }}
      />
      {current !== 1 ? <TextButton label="Go back to the usual gaps" onPress={() => onApply(1)} /> : null}
    </View>
  );
}

/* ------------------------------------------------------------- one topic */

/** One topic: where it stands, and its words. */
export function TopicSheet({ topic, skill, onClose }: { topic: Topic | null; skill: Skill; onClose: () => void }) {
  return (
    <Sheet open={!!topic} onClose={onClose}>
      {topic ? <TopicDetail key={topic.id} topic={topic} skill={skill} onDone={onClose} /> : null}
    </Sheet>
  );
}

/** Why it comes back on another day than its last rating gave. */
const MOVED = {
  exam: 'Moved to before the exam.',
  off: 'Moved because of a day off.',
  back: 'Moved to a later day while you catch up.',
};

function TopicDetail({ topic, skill, onDone }: { topic: Topic; skill: Skill; onDone: () => void }) {
  const t = useTheme();
  const store = useStore();
  const { day, doc } = store;
  const [title, setTitle] = useState(topic.title);
  const [sub, setSub] = useState(topic.sub_skill ?? '');
  const [cue, setCue] = useState(topic.cue ?? '');
  const [answer, setAnswer] = useState(topic.answer ?? '');
  const [encoding, setEncoding] = useState(topic.encoding ?? '');
  const [weight, setWeight] = useState(topic.exam_weight);
  const exam = doc.settings.claude_questions || skill.past_exams.length ? targetOf(doc, skill) : null;

  const reviews = useMemo(() => doc.reviews.filter((r) => r.topic_id === topic.id && r.rating !== 'pushed').length, [doc.reviews, topic.id]);
  const known = proficiencyOf(topic, doc.reviews);
  const next = toNext(topic, skill);
  const left = daysBetween(day, topic.due_on);
  const dirty =
    title !== topic.title ||
    sub !== (topic.sub_skill ?? '') ||
    cue !== (topic.cue ?? '') ||
    answer !== (topic.answer ?? '') ||
    encoding !== (topic.encoding ?? '') ||
    weight !== topic.exam_weight;

  const when = left <= 0 ? 'Waiting for you today' : left === 1 ? 'Comes back tomorrow' : `Comes back ${formatShort(topic.due_on)}, ${inWords(left)}`;
  const count = reviews === 0 ? 'Not practised yet' : `Practised ${reviews === 1 ? 'once' : `${reviews} times`}`;

  return (
    <View>
      <Txt v="sheetTitle">{topic.title}</Txt>
      <Txt v="rowTitle" style={{ marginTop: 6 }}>
        {when}
      </Txt>
      {topic.arranged && left > 0 ? (
        <Txt v="small" c={t.c.mut}>
          {MOVED[topic.arranged.why]}
        </Txt>
      ) : null}
      <Txt v="secondary" c={t.c.mut} style={{ marginTop: 2 }}>
        {`${count}. ${STRENGTHS[strengthOf(topic.interval_days)]} so far.`}
        {topic.penalty < 1 ? ' It has been hard several times, so it comes back sooner.' : ''}
      </Txt>
      <View style={{ marginTop: 22, marginBottom: 28, gap: 6 }}>
        <Row align="baseline" style={{ justifyContent: 'space-between' }}>
          <Txt v="rowTitle">Proficiency</Txt>
          <Txt v="figure">{`${known.percent}%`}</Txt>
        </Row>
        <Level percent={known.percent} color={t.hue(skill.hue_index)} />
        <Txt v="small" c={t.c.mut}>
          {known.slipping ? 'It has been slipping. ' : ''}
          {next ? `${next.oks} OK ${next.oks === 1 ? 'rating' : 'ratings in a row'} from “${next.name}”.` : 'As strong as it gets. Each review keeps it there.'}
          {doc.settings.claude_questions && known.practised && lastPractised(topic) < day ? ` The chance that you remember it today is about ${Math.round(recallOn(topic, doc.reviews, day) * 100)}%.` : ''}
        </Txt>
      </View>
      {exam && exam >= day ? (
        <View style={{ marginBottom: 32, gap: 8 }}>
          <Txt v="rowTitle">In the exam</Txt>
          <Segmented
            value={String(weight)}
            onChange={(w) => setWeight(Number(w))}
            options={[
              { key: '0', label: 'Not on it' },
              { key: '1', label: 'As usual' },
              { key: '2', label: 'A lot' },
            ]}
          />
        </View>
      ) : null}
      <Txt v="section" accessibilityRole="header" style={{ marginBottom: 12 }}>
        Your notes
      </Txt>
      <View style={{ gap: 14 }}>
        <Field label="Topic" value={title} onChangeText={setTitle} placeholder="Name" />
        <Field label="Question" value={cue} onChangeText={setCue} placeholder="What you should be asked" />
        <Field label="Answer" value={answer} onChangeText={setAnswer} placeholder="Hidden until you ask for it" />
        <Field label="The hard part" value={sub} onChangeText={setSub} placeholder="The step that trips you up" />
        <Field
          label="Your hook"
          value={encoding}
          onChangeText={setEncoding}
          placeholder="A picture, a rhyme, a story"
          hint={needsEncoding(skill.genre, encoding) ? 'Helps a fact stick' : undefined}
        />
      </View>
      <PrimaryButton
        label="Save"
        disabled={!dirty || !title.trim()}
        style={{ marginTop: 20 }}
        onPress={() => {
          store.updateTopic(topic.id, { title, sub_skill: sub, cue, answer, encoding, exam_weight: weight });
          onDone();
        }}
      />
      <TextButton
        label="Archive this topic"
        onPress={() => {
          store.archiveTopic(topic.id);
          onDone();
        }}
        style={{ marginTop: 4 }}
      />
    </View>
  );
}
