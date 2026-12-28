import React, { useState } from 'react';
import { View } from 'react-native';
import { detectGenre, GENRE_PLAIN } from '../engine/genres';
import { coveredEarlier } from '../engine/schedule';
import { useNav } from '../nav/router';
import { DEFAULT_STUDY_TIME, HAS_CALENDAR, openEvent } from '../notify/calendar';
import { timeLabel } from '../notify/reminders';
import { savePrefs } from '../notify/schedule';
import { nextHue } from '../store/rules';
import { useStore } from '../store/store';
import { useAuth } from '../sync/auth';
import { ACCOUNTS_ENABLED } from '../sync/availability';
import { useTheme } from '../theme/theme';
import { TOUCH } from '../theme/tokens';
import { AddedTopics, EntryLine, RemoveButton } from '../ui/adding';
import { committed } from '../ui/feedback';
import { Back } from '../ui/icons';
import { StepDots } from '../ui/beads';
import { Strand } from '../ui/drops';
import { Press, PrimaryButton, Row, TextButton, Txt } from '../ui/primitives';
import { Screen } from '../ui/shell';
import { StudyTime } from '../ui/StudyTime';
import { EditSubjectSheet, ExamRow } from './skillParts';

/** Two questions, then the first day. How it all works was shown just before (see Tour). Step 1 asks for the subjects, and each has a step after that. On the web a time to study comes last. */
export function OnboardingScreen({ step }: { step: number }) {
  const nav = useNav();
  const store = useStore();
  const finish = () => {
    store.updateSettings({ onboarded: true });
    // The first day opens with a walk around the app.
    nav.look(0);
  };
  const next = () => nav.go({ name: 'onboarding', step: step + 1 });
  if (step <= 1) return <Subjects onNext={next} onSkip={finish} onBack={nav.canGoBack ? nav.back : undefined} />;
  const subjects = store.doc.skills.filter((s) => !s.archived_at).length;
  if (HAS_CALENDAR && step - 2 >= Math.max(1, subjects)) return <Time onNext={finish} onBack={nav.back} />;
  return <Topics index={step - 2} onNext={(last) => (last && !HAS_CALENDAR ? finish() : next())} onBack={nav.back} />;
}

/** Without `n` it is not one of the two questions, and has no number. */
function Step({ n, title, about, onBack, children, footer }: { n?: number; title: string; about: string; onBack?: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Screen>
          <Row gap={12} style={{ minHeight: TOUCH }}>
            {onBack ? (
              <Press onPress={onBack} accessibilityLabel="Back" style={{ width: TOUCH, height: TOUCH, marginLeft: -12, marginRight: -12, alignItems: 'center', justifyContent: 'center' }}>
                <Back size={24} color={t.c.tx} />
              </Press>
            ) : null}
            {/* Two drops, fused once both steps are reached. */}
            {n ? <StepDots step={n} /> : null}
            {n ? (
              <Txt v="secondary" c={t.c.mut}>
                {`Step ${n} of 2`}
              </Txt>
            ) : null}
          </Row>
          <Txt v="screenTitle" accessibilityRole="header" style={{ marginTop: 14 }}>
            {title}
          </Txt>
          <Txt c={t.c.mut} style={{ marginTop: 8, marginBottom: 24 }}>
            {about}
          </Txt>
          {children}
        </Screen>
      </View>
      {/* Its own block under the list, so it stays put as the list grows. */}
      <Footer>{footer}</Footer>
    </View>
  );
}

/** Wrapped, so the block is as tall as what is in it. */
export function Footer({ children }: { children: React.ReactNode }) {
  return (
    <View>
      <Screen scroll={false} bottomPadding={12} style={{ flex: 0, paddingTop: 8 }}>
        {children}
      </Screen>
    </View>
  );
}

function Subjects({ onNext, onSkip, onBack }: { onNext: () => void; onSkip: () => void; onBack?: () => void }) {
  const t = useTheme();
  const nav = useNav();
  const auth = useAuth();
  const store = useStore();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const skills = store.doc.skills.filter((s) => !s.archived_at);

  const add = () => {
    const clean = name.trim();
    if (!clean) return false;
    const known = skills.some((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (!known) {
      const { genre } = detectGenre(clean);
      store.createSkill({ name: clean, genre, physical_kind: genre === 'physical' ? 'closed' : null });
      committed();
    }
    setName('');
    return !known;
  };

  const remove = (id: string) => {
    // Going back a step can reach a subject that already has topics. Those are kept.
    if (store.skillFootprint(id).topics) store.archiveSkill(id);
    else void store.deleteSkill(id).catch(() => undefined);
  };

  const ready = skills.length > 0 || !!name.trim();

  return (
    <Step
      n={1}
      title="What are you studying?"
      about="One is enough to start with."
      onBack={onBack}
      footer={
        <>
          <PrimaryButton
            label="Next"
            disabled={!ready}
            onPress={() => {
              // A name typed but not yet added was meant, so it comes along.
              add();
              onNext();
            }}
          />
          {ACCOUNTS_ENABLED && !auth.signedIn ? (
            <TextButton label="I already have an account" onPress={() => nav.go({ name: 'account', from: 'onboarding', step: 'welcome' })} />
          ) : skills.length ? null : (
            <TextButton label="Skip for now" onPress={onSkip} />
          )}
        </>
      }
    >
      <EntryLine quiet label="Subject" placeholder="Linear algebra" value={name} onChange={setName} onAdd={add} color={t.hue(nextHue(store.doc.skills))} />
      <View style={{ height: 14 }} />
      <Strand
        minHeight={56}
        fromAbove
        // Newest first, under the line it was typed in, like the topics.
        rows={skills.slice().reverse().map((s) => ({
          key: s.id,
          color: t.hue(s.hue_index),
          children: (
            <Row gap={12}>
              <Press scale={1} hitSlop={0} onPress={() => setEditing(s.id)} accessibilityLabel={`${s.name}, ${GENRE_PLAIN[s.genre]}. Change`} style={{ flex: 1, minHeight: 56, justifyContent: 'center' }}>
                <Txt v="rowTitle">{s.name}</Txt>
                <Txt v="small" c={t.c.mut}>
                  {GENRE_PLAIN[s.genre]}
                  <Txt v="small" style={{ fontWeight: '600' }}>
                    {'   Change'}
                  </Txt>
                </Txt>
              </Press>
              <RemoveButton label={`Remove ${s.name}`} onPress={() => remove(s.id)} />
            </Row>
          ),
        }))}
      />
      <EditSubjectSheet short skill={skills.find((s) => s.id === editing) ?? null} onClose={() => setEditing(null)} />
    </Step>
  );
}

/** One subject at a time, in the order they were added, so there is none to switch between. */
function Topics({ index, onNext, onBack }: { index: number; onNext: (last: boolean) => void; onBack: () => void }) {
  const t = useTheme();
  const store = useStore();
  const { doc, day, plan } = store;
  const skills = doc.skills.filter((s) => !s.archived_at);
  const [title, setTitle] = useState('');
  const skill = skills[index];
  const after = skills[index + 1];
  const known = doc.topics.some((x) => !x.archived_at && x.skill_id === skill?.id && x.title.toLowerCase() === title.trim().toLowerCase());

  const add = () => {
    if (!skill || !title.trim() || known) return;
    const { length } = doc.topics;
    store.logMany(skill.id, [title], coveredEarlier(length, skill.genre, skill.calibration, doc.settings.daily_capacity, day));
    committed();
    setTitle('');
  };

  const all = doc.topics.filter((x) => !x.archived_at).length;
  const today = plan.focus.length;

  return (
    <Step
      n={2}
      title={skill ? `What have you covered in ${skill.name}?` : 'No subjects yet'}
      about={skill ? 'A chapter, a method or a word list.' : 'Go back and add one, or do it later.'}
      onBack={onBack}
      footer={
        <>
          {/* What the list turns into, while it is being made. */}
          <Txt v="secondary" c={t.c.mut} style={{ textAlign: 'center', marginBottom: 10 }}>
            {!all ? 'You can also add them later.' : today < all ? `${today} for today, ${all - today} for the days after` : `${all} for today`}
          </Txt>
          <PrimaryButton
            label={after ? `Next: ${after.name}` : HAS_CALENDAR ? 'Next' : 'See today'}
            onPress={() => {
              add();
              onNext(!after);
            }}
          />
        </>
      }
    >
      {skill ? (
        <>
          <EntryLine quiet label="Topic" placeholder="One topic" value={title} onChange={setTitle} onAdd={add} disabled={known} color={t.hue(skill.hue_index)} />
          {known ? (
            <Txt v="secondary" c={t.c.mut} style={{ marginTop: 8 }}>
              Already on your list.
            </Txt>
          ) : null}
          <View style={{ marginTop: 14 }}>
            <ExamRow key={skill.id} value={skill.target_date} onChange={(target_date) => store.updateSkill(skill.id, { target_date })} />
          </View>
          <View style={{ marginTop: 8 }}>
            <AddedTopics entries={doc.log_entries.filter((e) => e.skill_id === skill.id).slice().reverse()} />
          </View>
        </>
      ) : null}
    </Step>
  );
}

/** A time that is the same every day, so that starting does not have to be decided either. */
function Time({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [time, setTime] = useState(DEFAULT_STUDY_TIME);
  const [added, setAdded] = useState(false);
  const add = () => {
    openEvent(time);
    void savePrefs({ enabled: true, time });
    setAdded(true);
  };
  return (
    <Step
      title={added ? `Every day at ${timeLabel(time)}` : 'When do you want to study?'}
      about={added ? 'Save the event in your calendar, then come back here.' : 'It goes in your calendar as a daily event with an alert.'}
      onBack={onBack}
      footer={
        <>
          <PrimaryButton label={added ? 'See today' : 'Add to calendar'} onPress={added ? onNext : add} />
          <TextButton label={added ? 'Open the event again' : 'Skip'} onPress={added ? add : onNext} />
        </>
      }
    >
      {added ? null : <StudyTime value={time} onChange={setTime} />}
    </Step>
  );
}
