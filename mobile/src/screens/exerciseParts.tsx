import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { checkMessage, markExamMessage, pastExamMessage, readExam, readWork, WorkReply } from '../engine/claude';
import { formatShort } from '../engine/dates';
import { MOST_EXAMS, numbered } from '../engine/exams';
import { openMistakes } from '../engine/mistakes';
import { Rating, Skill, Topic } from '../engine/types';
import type { ExamResult } from '../store/actions';
import { useStore } from '../store/store';
import { RATING_LABEL } from '../theme/colors';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { Handoff } from '../ui/handoff';
import { Field, Press, PrimaryButton, Row, Segmented, TextButton, Txt } from '../ui/primitives';
import { Sheet } from '../ui/shell';

const RATINGS: Rating[] = ['failed', 'hard', 'ok', 'easy'];

/** A name that can be ticked. */
function Tick({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} scale={1} hitSlop={0} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? t.c.acc : t.c.edge, backgroundColor: on ? t.c.acc : 'transparent' }} />
      <Txt style={{ flex: 1 }}>{label}</Txt>
    </Press>
  );
}

const Lead = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const t = useTheme();
  return (
    <>
      <Txt v="sheetTitle">{title}</Txt>
      <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginBottom: 18 }}>
        {children}
      </Txt>
    </>
  );
};

/** Part of an answer that made no sense. Said, so that nothing is left out in silence. */
function Unread({ n }: { n: number }) {
  const t = useTheme();
  return (
    <Txt v="small" c={t.c.mut} style={{ marginBottom: 10 }}>
      {`${n === 1 ? 'One topic' : `${n} topics`} in it could not be read and ${n === 1 ? 'is' : 'are'} left out. Ask Claude to write ${n === 1 ? 'it' : 'them'} as the message says.`}
    </Txt>
  );
}

/* ------------------------------------------------------- a topic's work */

type WorkProps = { topic: Topic; skill: Skill; questions: string; onSave: (reply: WorkReply) => void };

/** Practice with Claude: it checks a photo of what was written, or asks. Its answer becomes the rating. */
export function WorkSheet({ open, onClose, ...rest }: Partial<WorkProps> & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {rest.topic ? <Work key={rest.topic.id} {...(rest as WorkProps)} /> : null}
    </Sheet>
  );
}

function Work({ topic, skill, questions, onSave }: WorkProps) {
  const [way, setWay] = useState<'check' | 'ask'>('check');
  const [reply, setReply] = useState('');
  const [rating, setRating] = useState<Rating | null>(null);
  const [mistakes, setMistakes] = useState<string[]>([]);
  const read = (text: string) => {
    const found = readWork(text);
    setReply(text);
    setRating(found?.rating ?? null);
    setMistakes(found?.mistakes ?? []);
  };
  return (
    <View>
      <Lead title="Practise with Claude">
        {way === 'check' ? 'Solve it on paper, take a photo and send it to Claude with this message.' : 'Send Claude this message and it asks you, one question at a time.'}
      </Lead>
      {rating ? null : (
        <View style={{ marginBottom: 14 }}>
          <Segmented
            value={way}
            onChange={setWay}
            options={[
              { key: 'check', label: 'Check my work' },
              { key: 'ask', label: 'Ask me' },
            ]}
          />
        </View>
      )}
      <Handoff message={way === 'check' ? checkMessage(topic, skill) : questions} reply={reply} onReply={read} problem={rating ? null : 'There is no RESULT line in it. Ask Claude for the result and paste that.'} />
      {rating ? (
        <View style={{ marginTop: 22, gap: 14 }}>
          <Txt v="rowTitle">Is this right?</Txt>
          <Segmented value={rating} onChange={setRating} options={RATINGS.map((key) => ({ key, label: RATING_LABEL[key] }))} />
          {mistakes.map((m, i) => (
            <Field key={i} label={i ? undefined : 'What went wrong'} name="What went wrong" value={m} onChangeText={(v) => setMistakes((all) => all.map((x, n) => (n === i ? v : x)))} />
          ))}
          <PrimaryButton label="Save" onPress={() => onSave({ rating, mistakes: mistakes.filter((m) => m.trim()) })} style={{ marginTop: 6 }} />
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------- after a practice exam */

type ResultProps = { skill: Skill; onSave: (results: ExamResult[]) => void };

export function ExamResultSheet({ open, onClose, skill, onSave }: Partial<ResultProps> & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {skill && onSave ? <Results key={skill.id} skill={skill} onSave={onSave} /> : null}
    </Sheet>
  );
}

function Results({ skill, onSave }: ResultProps) {
  const t = useTheme();
  const { doc } = useStore();
  const topics = useMemo(() => numbered(doc, skill.id), [doc, skill.id]);
  const [reply, setReply] = useState('');
  const [wrong, setWrong] = useState<string[]>([]);
  const claude = doc.settings.claude_questions;
  const read = useMemo(() => readExam(reply, topics, true), [reply, topics]);
  const save = () =>
    onSave(
      read
        ? [...read.topics].map(([topicId, percent]) => ({ topicId, percent: Math.min(100, percent), mistake: read.mistakes.get(topicId) }))
        : wrong.map((topicId) => ({ topicId, percent: 0 })),
    );
  return (
    <View>
      <Lead title="How did it go?">
        {claude ? 'Send Claude photos of your answers with this message, or tap what went wrong.' : 'Tap the topics that went wrong. They come back first.'}
      </Lead>
      {claude ? (
        <View style={{ marginBottom: 18 }}>
          <Handoff message={markExamMessage(skill, topics)} reply={reply} onReply={setReply} problem={read ? null : 'There are no TOPIC lines in it. Ask Claude for them and paste that.'} />
        </View>
      ) : null}
      {read?.unread ? <Unread n={read.unread} /> : null}
      {read
        ? topics
            .filter((x) => read.topics.has(x.id))
            .map((x) => (
              <Row key={x.id} gap={14} style={{ minHeight: TOUCH, paddingVertical: 4 }}>
                <View style={{ flex: 1 }}>
                  <Txt v="rowTitle">{x.title}</Txt>
                  {read.mistakes.has(x.id) ? (
                    <Txt v="small" c={t.c.mut}>
                      {read.mistakes.get(x.id)}
                    </Txt>
                  ) : null}
                </View>
                <Txt v="secondary">{`${Math.min(100, Math.round(read.topics.get(x.id)!))}%`}</Txt>
              </Row>
            ))
        : topics.map((x) => <Tick key={x.id} label={x.title} on={wrong.includes(x.id)} onPress={() => setWrong((w) => (w.includes(x.id) ? w.filter((id) => id !== x.id) : [...w, x.id]))} />)}
      <PrimaryButton label={read || wrong.length ? 'Save' : 'Nothing went wrong'} onPress={save} style={{ marginTop: 18 }} />
    </View>
  );
}

/* ------------------------------------------------------------ past exams */

export function PastExamsSheet({ skill, open, onClose }: { skill: Skill; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      <PastExams skill={skill} />
    </Sheet>
  );
}

function PastExams({ skill }: { skill: Skill }) {
  const store = useStore();
  const { doc } = store;
  const topics = useMemo(() => numbered(doc, skill.id), [doc, skill.id]);
  const [adding, setAdding] = useState(!skill.past_exams.length);
  const [name, setName] = useState('');
  const [reply, setReply] = useState('');
  const [points, setPoints] = useState<Map<string, number>>(new Map());
  const claude = doc.settings.claude_questions;
  const most = topics.filter((x) => x.exam_weight >= 2).map((x) => x.title);

  const read = (text: string) => {
    const found = readExam(text, topics);
    setReply(text);
    if (!found) return;
    setPoints(found.topics);
    if (found.name) setName(found.name);
  };
  const toggle = (id: string) =>
    setPoints((now) => {
      const next = new Map(now);
      // One ticked by hand counts as much as the others do on average.
      if (!next.delete(id)) next.set(id, now.size ? [...now.values()].reduce((a, b) => a + b, 0) / now.size : 1);
      return next;
    });

  if (!adding) {
    return (
      <View>
        <Lead title="Past exams">{most.length ? `Counts most: ${most.join(', ')}.` : 'All topics count about the same.'}</Lead>
        {skill.past_exams.map((e) => (
          <Row key={e.id} gap={12} style={{ minHeight: TOUCH }}>
            <Txt v="rowTitle" style={{ flex: 1 }}>
              {e.name}
            </Txt>
            <TextButton
              label="Remove"
              onPress={() => {
                store.removePastExam(skill.id, e.id);
                if (skill.past_exams.length === 1) setAdding(true);
              }}
            />
          </Row>
        ))}
        {skill.past_exams.length < MOST_EXAMS ? <PrimaryButton label="Add a past exam" onPress={() => setAdding(true)} style={{ marginTop: 18 }} /> : null}
      </View>
    );
  }
  return (
    <View>
      <Lead title="Add a past exam">What came up counts for more, and you get two practice exams before the real one.</Lead>
      {claude ? (
        <View style={{ marginBottom: 18 }}>
          <Txt v="secondary" style={{ marginBottom: 12 }}>
            Send Claude the exam with this message, or tick the topics yourself.
          </Txt>
          <Handoff message={pastExamMessage(skill, topics)} reply={reply} onReply={read} problem={readExam(reply, topics) ? null : 'There are no TOPIC lines in it. Ask Claude for them and paste that.'} />
        </View>
      ) : null}
      <Field label="Which exam" value={name} onChangeText={setName} placeholder="Spring 2025" />
      <Txt v="rowTitle" style={{ marginTop: 18, marginBottom: 4 }}>
        What came up?
      </Txt>
      {topics.map((x) => (
        <Tick key={x.id} label={x.title} on={points.has(x.id)} onPress={() => toggle(x.id)} />
      ))}
      <PrimaryButton
        label="Save"
        disabled={!points.size}
        onPress={() => {
          store.addPastExam(skill.id, name, points);
          setPoints(new Map());
          setName('');
          setReply('');
          setAdding(false);
        }}
        style={{ marginTop: 18 }}
      />
    </View>
  );
}

/* -------------------------------------------------------------- mistakes */

/** Every mistake in a subject, the ones made most often first. To look through, not to pick from. */
export function MistakesSheet({ topics, open, onClose }: { topics: Topic[]; open: boolean; onClose: () => void }) {
  const t = useTheme();
  const { removeMistake } = useStore();
  const all = topics.flatMap((topic) => topic.mistakes.map((m) => ({ topic, m })));
  const left = topics.flatMap((topic) => openMistakes(topic).map((m) => ({ topic, m }))).sort((a, b) => b.m.times - a.m.times);
  const fixed = all.filter(({ m }) => m.fixed_on).sort((a, b) => (a.m.fixed_on! < b.m.fixed_on! ? 1 : -1));
  const row = ({ topic, m }: (typeof all)[number]) => (
    <Row key={m.id} gap={12} style={{ paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt v="rowTitle">{m.text}</Txt>
        <Txt v="small" c={t.c.mut}>
          {[topic.title, m.times > 1 ? `${m.times} times` : '', m.fixed_on ? `fixed ${formatShort(m.fixed_on).split(' ').slice(1).join(' ')}` : ''].filter(Boolean).join(', ')}
        </Txt>
      </View>
      <TextButton label="Remove" onPress={() => removeMistake(topic.id, m.id)} />
    </Row>
  );
  return (
    <Sheet open={open} onClose={onClose}>
      <Lead title="Your mistakes">Each one comes back as an exercise until it has stayed away twice.</Lead>
      {left.map(row)}
      {fixed.length ? (
        <Txt v="section" style={{ marginTop: left.length ? 18 : 0, marginBottom: 4 }}>
          Fixed
        </Txt>
      ) : null}
      {fixed.map(row)}
      {all.length ? null : <Txt>None written down.</Txt>}
    </Sheet>
  );
}
