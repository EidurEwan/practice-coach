import React, { ComponentProps, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { addDays, Day, dayOf, daysBetween, formatShort, inWords } from '../engine/dates';
import { needsEncoding, parseSyllabus } from '../engine/intake';
import { schedulingSkills } from '../engine/plan';
import { Skill } from '../engine/types';
import { useNav } from '../nav/router';
import { useStore } from '../store/store';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { AddedTopics, EntryLine, RemoveButton, SubjectChips } from '../ui/adding';
import { mixHex } from '../ui/controlShape';
import { DayPicker } from '../ui/DayPicker';
import { Strand } from '../ui/drops';
import { committed } from '../ui/feedback';
import { useTween } from '../ui/motion';
import { Chip, Field, Press, PrimaryButton, Row, TextButton, Toggle, Txt } from '../ui/primitives';
import { Screen, Sheet, TitleBar } from '../ui/shell';
import { Arrive, SWAP, SWAP_FROM, Unfold } from '../ui/swap';

type Kind = 'topics' | 'homework';

/**
 * After class: name it, press Add, done. Each entry is saved as it is added,
 * so there is nothing to confirm and nothing to lose by leaving.
 */
export function AddScreen({ subject }: { subject?: string }) {
  const t = useTheme();
  const nav = useNav();
  const { doc } = useStore();
  const skills = doc.skills.filter((s) => !s.archived_at);
  const [skillId, setSkillId] = useState(subject ?? skills[0]?.id ?? '');
  const [kind, setKind] = useState<Kind>('topics');
  // The side new content comes from: nowhere until a tab is pressed.
  const [from, setFrom] = useState(0);
  const skill = skills.find((s) => s.id === skillId) ?? skills[0];

  const leave = () => (nav.canGoBack ? nav.back() : nav.go({ name: 'today' }));

  const show = (k: Kind) => {
    if (k === kind) return;
    setFrom(k === 'homework' ? SWAP_FROM : -SWAP_FROM);
    setKind(k);
  };

  return (
    <Screen>
      <TitleBar title="Add" right={<TextButton label="Done" color={t.c.tx} onPress={leave} />} />
      {skill ? (
        <>
          <Row gap={22} style={{ marginBottom: 12 }}>
            {(['topics', 'homework'] as const).map((k) => (
              <Tab key={k} label={k === 'topics' ? 'Topics' : 'Homework'} on={kind === k} onPress={() => show(k)} />
            ))}
          </Row>
          <SubjectChips skills={skills} value={skill.id} onChange={setSkillId} />
          <View style={{ height: 24 }} />
          <Entry skill={skill} kind={kind} from={from} />
        </>
      ) : (
        <View style={{ marginTop: 12 }}>
          <Txt>Topics and homework belong to a subject, so add that first.</Txt>
          <PrimaryButton label="Add a subject" onPress={() => nav.go({ name: 'subjects' })} style={{ marginTop: 20 }} />
        </View>
      )}
    </Screen>
  );
}

function Tab({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  const lit = useTween(on ? 1 : 0, SWAP);
  return (
    <Press accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress} style={{ minHeight: TOUCH, justifyContent: 'center' }}>
      <Txt c={mixHex(t.c.mut, t.c.tx, lit)} style={{ fontWeight: on ? '600' : '500' }}>
        {label}
      </Txt>
    </Press>
  );
}

/** What a tab puts around the one line they share. */
type Form = { above?: React.ReactNode; line: ComponentProps<typeof EntryLine>; below: React.ReactNode };

/**
 * Both tabs are kept, so each has its own words, but there is only one line on
 * the page. It never leaves: what opens above it moves it to its new place.
 */
function Entry({ skill, kind, from }: { skill: Skill; kind: Kind; from: number }) {
  const topics = useTopics(skill);
  const homework = useHomework(skill);
  const { above, line, below } = kind === 'topics' ? topics : homework;
  return (
    <>
      <Unfold>{above ? <Arrive from={from}>{above}</Arrive> : null}</Unfold>
      <EntryLine {...line} />
      <Arrive key={kind} from={from}>
        {below}
      </Arrive>
    </>
  );
}

/* ---------------------------------------------------------------- topics */

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function useTopics(skill: Skill): Form {
  const t = useTheme();
  const store = useStore();
  const { doc, day } = store;
  const list = useRef<View>(null);
  const [title, setTitle] = useState('');
  const [on, setOn] = useState<Day | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [sub, setSub] = useState('');
  const [cue, setCue] = useState('');
  const [answer, setAnswer] = useState('');
  const [hook, setHook] = useState('');
  const [shaky, setShaky] = useState(false);
  const [pairs, setPairs] = useState<string[]>([]);
  // What is typed stays when the subject changes. Only the look-alikes belong to the old one.
  const [of, setOf] = useState(skill.id);
  if (of !== skill.id) {
    setOf(skill.id);
    setPairs([]);
  }

  const studied = on ?? day;
  const topics = useMemo(() => doc.topics.filter((x) => !x.archived_at && x.skill_id === skill.id), [doc.topics, skill.id]);
  const known = title.trim() ? topics.find((x) => same(x.title, title)) : undefined;
  const wantsHook = needsEncoding(skill.genre, null);
  const missingHook = needsEncoding(skill.genre, hook);
  const today = doc.log_entries.filter((e) => e.topic_id && dayOf(e.created_at) === day).slice().reverse();

  const save = (again: boolean) => {
    if (!title.trim() || (known && !again) || (!known && missingHook)) return false;
    store.logStudy({
      skillId: skill.id,
      topicId: known?.id ?? null,
      title,
      subSkill: sub,
      feltShaky: shaky,
      studiedOn: studied,
      confusableWith: pairs,
      cue,
      answer,
      encoding: hook,
    });
    committed();
    setTitle('');
    setSub('');
    setCue('');
    setAnswer('');
    setHook('');
    setShaky(false);
    setPairs([]);
    return true;
  };

  const line: Form['line'] = {
    label: 'What did you cover?',
    placeholder: 'One topic at a time',
    value: title,
    onChange: setTitle,
    onAdd: () => save(false),
    disabled: !!known || missingHook,
    color: t.hue(skill.hue_index),
    list,
  };

  const below = (
    <>
      {known ? (
        <View style={{ marginTop: 10 }}>
          <Txt v="secondary" c={t.c.mut}>
            {`Already in your schedule. It comes back ${inWords(daysBetween(day, known.due_on))} on its own.`}
          </Txt>
          <TextButton label="I studied it again" color={t.c.tx} onPress={() => save(true)} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}

      <Unfold style={{ paddingTop: 16 }}>
        {wantsHook && !known ? (
          <>
            <Field label="How will you remember it?" value={hook} onChangeText={setHook} placeholder="A picture, a rhyme, a story" onSubmitEditing={() => save(false)} />
            <Txt v="small" c={t.c.mut} style={{ marginTop: 6 }}>
              A fact needs a hook before it is worth repeating.
            </Txt>
          </>
        ) : null}
      </Unfold>

      <Unfold style={{ paddingTop: 18, gap: 16 }}>
        {more ? (
          <>
            <Field label="Question" value={cue} onChangeText={setCue} placeholder="What you should be asked" />
            <Field label="Answer" value={answer} onChangeText={setAnswer} placeholder="Hidden until you ask for it" />
            <Field label="The hard part" value={sub} onChangeText={setSub} placeholder="The step that trips you up" />
            <Row gap={16}>
              <View style={{ flex: 1 }}>
                <Txt v="rowTitle">It felt shaky</Txt>
                <Txt v="small" c={t.c.mut}>
                  Comes back sooner
                </Txt>
              </View>
              <Toggle label="It felt shaky" value={shaky} onChange={setShaky} />
            </Row>
            {topics.length ? (
              <View>
                <Txt v="rowTitle">Easy to mix up with</Txt>
                <Txt v="small" c={t.c.mut} style={{ marginBottom: 8 }}>
                  Kept on different days until both are strong
                </Txt>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {topics
                    .filter((x) => x.id !== known?.id)
                    .slice(-6)
                    .map((x) => (
                      <Chip
                        key={x.id}
                        label={x.title}
                        selected={pairs.includes(x.id)}
                        onPress={() => setPairs((p) => (p.includes(x.id) ? p.filter((id) => id !== x.id) : [...p, x.id]))}
                      />
                    ))}
                </Row>
              </View>
            ) : null}
          </>
        ) : null}
      </Unfold>

      <Unfold style={{ paddingTop: 18 }}>
        {dateOpen ? (
          <>
            <Txt v="rowTitle" style={{ marginBottom: 8 }}>
              Studied on
            </Txt>
            <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 8 }}>
              {[
                ['Today', day],
                ['Yesterday', addDays(day, -1)],
                ['A week ago', addDays(day, -7)],
              ].map(([label, d]) => (
                <Chip
                  key={label}
                  label={label}
                  selected={studied === d}
                  onPress={() => {
                    setOn(d === day ? null : d);
                    setDateOpen(false);
                  }}
                />
              ))}
            </Row>
            <DayPicker
              value={studied}
              min={addDays(day, -365)}
              max={day}
              onChange={(d) => {
                setOn(d === day ? null : d);
                setDateOpen(false);
              }}
            />
          </>
        ) : null}
      </Unfold>

      <Row gap={20} style={{ marginTop: 6, flexWrap: 'wrap' }}>
        <TextButton label={studied === day ? 'Studied today' : `Studied ${formatShort(studied)}`} color={studied === day ? undefined : t.c.tx} onPress={() => setDateOpen((x) => !x)} />
        <TextButton label={more ? 'Fewer details' : 'More details'} onPress={() => setMore((x) => !x)} />
        {wantsHook ? null : <TextButton label="Paste a list" onPress={() => setPasting(true)} />}
      </Row>

      <View style={{ height: 14 }} />
      <View ref={list}>
        <AddedTopics entries={today} />
      </View>

      <PasteSheet open={pasting} onClose={() => setPasting(false)} skill={skill} known={topics.map((x) => x.title)} studied={studied} />
    </>
  );

  return { line, below };
}

/** A course page or a contents list, one topic a line. */
function PasteSheet({ open, onClose, skill, known, studied }: { open: boolean; onClose: () => void; skill: Skill; known: string[]; studied: Day }) {
  const t = useTheme();
  const store = useStore();
  const [text, setText] = useState('');
  const fresh = parseSyllabus(text).filter((x) => !known.some((k) => same(k, x)));
  const n = fresh.length;
  return (
    <Sheet open={open} onClose={onClose}>
      <Txt v="sheetTitle">Paste a list</Txt>
      <Txt v="secondary" c={t.c.mut} style={{ marginTop: 4, marginBottom: 16 }}>
        {`One topic on each line, only what you have covered in ${skill.name}. Numbers and bullets are removed.`}
      </Txt>
      <Field value={text} onChangeText={setText} placeholder={'1. First topic\n2. Second topic'} name="Topics, one on each line" multiline autoCapitalize="none" />
      <PrimaryButton
        label={n ? `Add ${n} ${n === 1 ? 'topic' : 'topics'}` : 'Add topics'}
        disabled={!n}
        style={{ marginTop: 14 }}
        onPress={() => {
          store.logMany(skill.id, fresh, studied);
          committed();
          setText('');
          onClose();
        }}
      />
      <TextButton label="Cancel" onPress={onClose} style={{ marginTop: 4 }} />
    </Sheet>
  );
}

/* -------------------------------------------------------------- homework */

function useHomework(skill: Skill): Form {
  const t = useTheme();
  const store = useStore();
  const { doc, day } = store;
  const list = useRef<View>(null);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<Day>(addDays(day, 7));
  const [picking, setPicking] = useState(false);
  const quick: [string, Day][] = [
    ['Tomorrow', addDays(day, 1)],
    ['In 3 days', addDays(day, 3)],
    ['In a week', addDays(day, 7)],
  ];
  const custom = !quick.some(([, d]) => d === due);
  const open = schedulingSkills(doc)
    .flatMap((s) => s.homework.filter((h) => !h.done_on || h.done_on === day).map((h) => ({ s, h })))
    .sort((a, b) => (a.h.due_on < b.h.due_on ? -1 : 1));

  const add = () => {
    if (!title.trim()) return false;
    store.addHomework(skill.id, title, due);
    committed();
    setTitle('');
    setPicking(false);
    return true;
  };

  const above = (
    <>
      <Txt v="rowTitle" style={{ marginBottom: 10 }}>
        Due
      </Txt>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {quick.map(([label, d]) => (
          <Chip
            key={label}
            label={label}
            selected={due === d}
            onPress={() => {
              setDue(d);
              setPicking(false);
            }}
          />
        ))}
        <Chip label={custom ? formatShort(due) : 'Pick a date'} selected={custom} onPress={() => setPicking((p) => !p)} />
      </Row>
      <Unfold style={{ paddingTop: 12 }}>
        {picking ? (
          <DayPicker
            value={due}
            min={day}
            onChange={(d) => {
              setDue(d);
              setPicking(false);
            }}
          />
        ) : null}
      </Unfold>
      <View style={{ height: 24 }} />
    </>
  );

  const line: Form['line'] = {
    label: 'What do you hand in?',
    placeholder: 'Problem sheet 4',
    value: title,
    onChange: setTitle,
    onAdd: add,
    color: t.hue(skill.hue_index),
    list,
  };

  const below = (
    <>
      <Txt v="small" c={t.c.mut} style={{ marginTop: 8 }}>
        It comes up in your day from three days before.
      </Txt>

      <View style={{ height: 18 }} />
      <View ref={list}>
        <Strand
          fromAbove
          rows={open.map(({ s, h }) => {
            const left = daysBetween(day, h.due_on);
            return {
              key: h.id,
              color: t.hue(s.hue_index),
              children: (
                <Row gap={12}>
                  <View style={{ flex: 1, paddingVertical: 4 }}>
                    <Txt v="rowTitle">{h.title}</Txt>
                    <Txt v="small" c={t.c.mut}>
                      {h.done_on ? 'finished' : left < 0 ? `was due ${formatShort(h.due_on)}` : `due ${left <= 1 ? inWords(left) : formatShort(h.due_on)}`}
                    </Txt>
                  </View>
                  <Press onPress={() => store.setHomeworkDone(s.id, h.id, !h.done_on)} accessibilityLabel={`${h.done_on ? 'Not finished' : 'Finished'}: ${h.title}`} style={{ minHeight: TOUCH, justifyContent: 'center' }}>
                    <Txt v="label">{h.done_on ? 'Undo' : 'Finish'}</Txt>
                  </Press>
                  <RemoveButton label={`Remove ${h.title}`} onPress={() => store.removeHomework(s.id, h.id)} />
                </Row>
              ),
            };
          })}
        />
      </View>
    </>
  );

  return { above, line, below };
}
