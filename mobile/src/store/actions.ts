import { arrange } from '../engine/arrange';
import { addDays, Day, parseDay } from '../engine/dates';
import { MOST_EXAMS, ratingFor, weighed } from '../engine/exams';
import { Genre, PhysicalKind } from '../engine/genres';
import { noted, practised, restored } from '../engine/mistakes';
import { redistribute } from '../engine/plan';
import { applyLog, applyRating, newTopicDefaults } from '../engine/schedule';
import { pruneHomework, putOff } from '../engine/session';
import { Doc, Homework, LogEntry, Mistake, Pair, Rating, Review, Settings, Skill, Topic } from '../engine/types';
import { keptSubSkill, laterStamp, nextHue, undone } from './rules';
import { uid } from './uid';

/**
 * Everything that can be done to the document, each as a plain function from one
 * document to the next. Nothing here saves or draws: the keeper does that with
 * whatever comes out. `at` stamps what changed, and a row that did not stays the same object.
 */

export type NewSkill = { name: string; genre: Genre; physical_kind: PhysicalKind | null; level?: string | null; target_date?: Day | null; calibration?: number };

/** The parts of a skill that can be changed after it is made. */
export type SkillEdit = Partial<Pick<Skill, 'name' | 'level' | 'target_date' | 'calibration' | 'genre' | 'physical_kind' | 'icon'>>;

/** The parts of a topic that can be edited by hand. */
export type TopicEdit = Partial<Pick<Topic, 'title' | 'sub_skill' | 'cue' | 'answer' | 'encoding' | 'exam_weight'>>;

export type LogInput = {
  skillId: string;
  /** Set when logging against something already tracked. */
  topicId?: string | null;
  title: string;
  subSkill?: string | null;
  feltShaky: boolean;
  studiedOn: Day;
  confusableWith?: string[];
  /** For a card. Optional on every genre. */
  cue?: string | null;
  answer?: string | null;
  /** Required for a new memorization fact, see `needsEncoding`. */
  encoding?: string | null;
};

const change = <T extends { id: string; updated_at: string }>(rows: T[], id: string, patch: Partial<T>, at: string): T[] =>
  rows.some((r) => r.id === id) ? rows.map((r) => (r.id === id ? { ...r, ...patch, updated_at: at } : r)) : rows;

const words = (v: string | null | undefined) => v?.trim() || null;

/* ---------------------------------------------------------------- subjects */

export function addSkill(doc: Doc, input: NewSkill, at: string): { doc: Doc; skill: Skill } {
  const skill: Skill = {
    id: uid(),
    name: input.name.trim(),
    genre: input.genre,
    physical_kind: input.physical_kind,
    hue_index: nextHue(doc.skills),
    icon: null,
    level: words(input.level),
    target_date: input.target_date ?? null,
    calibration: input.calibration ?? 1,
    paused_at: null,
    homework: [],
    past_exams: [],
    practice_exams: [],
    exam_not_before: null,
    archived_at: null,
    created_at: at,
    updated_at: at,
  };
  return { doc: { ...doc, skills: [...doc.skills, skill] }, skill };
}

export const patchSkill = (doc: Doc, id: string, patch: Partial<Skill>, at: string): Doc => ({ ...doc, skills: change(doc.skills, id, patch, at) });

/** A new exam date starts a new season, so it ends a pause. */
export function editSkill(doc: Doc, id: string, edit: SkillEdit, at: string): Doc {
  const patch: Partial<Skill> = { ...edit };
  if (!edit.name?.trim()) delete patch.name;
  else patch.name = edit.name.trim();
  if (edit.level !== undefined) patch.level = words(edit.level);
  if (edit.genre && edit.genre !== 'physical') patch.physical_kind = null;
  if (edit.genre === 'physical' && edit.physical_kind === undefined) patch.physical_kind = 'closed';
  if (edit.target_date) patch.paused_at = null;
  return patchSkill(doc, id, patch, at);
}

/**
 * A subject and everything that was only there because of it. A topic left behind
 * would be in no list, and could be neither seen nor removed. Sync sweeps the same
 * way on other devices (`sweepOrphans`).
 */
export function dropSkill(doc: Doc, id: string): Doc {
  const topics = new Set(doc.topics.filter((t) => t.skill_id === id).map((t) => t.id));
  return {
    ...doc,
    skills: doc.skills.filter((s) => s.id !== id),
    topics: doc.topics.filter((t) => t.skill_id !== id),
    reviews: doc.reviews.filter((r) => !topics.has(r.topic_id)),
    log_entries: doc.log_entries.filter((e) => e.skill_id !== id),
    pairs: doc.pairs.filter((p) => !topics.has(p.topic_a) && !topics.has(p.topic_b)),
  };
}

/** What dropping it would take along. */
export function footprint(doc: Doc, id: string): { topics: number; ratings: number; logs: number } {
  const without = dropSkill(doc, id);
  return {
    topics: doc.topics.length - without.topics.length,
    ratings: doc.reviews.length - without.reviews.length,
    logs: doc.log_entries.length - without.log_entries.length,
  };
}

/* ---------------------------------------------------------------- homework */

function homework(doc: Doc, skillId: string, day: Day, at: string, to: (list: Homework[]) => Homework[]): Doc {
  const skill = doc.skills.find((s) => s.id === skillId);
  return skill ? patchSkill(doc, skillId, { homework: pruneHomework(to(skill.homework), day) }, at) : doc;
}

export function addHomework(doc: Doc, skillId: string, title: string, dueOn: Day, day: Day, at: string): Doc {
  const clean = title.trim().slice(0, 200);
  return clean ? homework(doc, skillId, day, at, (l) => [...l, { id: uid(), title: clean, due_on: dueOn, done_on: null, not_before: null }]) : doc;
}
export const finishHomework = (doc: Doc, skillId: string, id: string, done: boolean, day: Day, at: string) =>
  homework(doc, skillId, day, at, (l) => l.map((h) => (h.id === id ? { ...h, done_on: done ? day : null } : h)));
export const delayHomework = (doc: Doc, skillId: string, id: string, day: Day, at: string) =>
  homework(doc, skillId, day, at, (l) => l.map((h) => (h.id === id ? putOff(h, day) : h)));
export const dropHomework = (doc: Doc, skillId: string, id: string, day: Day, at: string) => homework(doc, skillId, day, at, (l) => l.filter((h) => h.id !== id));

/* ------------------------------------------------------------------ topics */

export const patchTopic = (doc: Doc, id: string, patch: Partial<Topic>, at: string): Doc => ({ ...doc, topics: change(doc.topics, id, patch, at) });

/** A title is never emptied. Any other words may be. */
export function editTopic(doc: Doc, id: string, edit: TopicEdit, at: string): Doc {
  const patch: Partial<Topic> = {};
  if (edit.exam_weight !== undefined) patch.exam_weight = edit.exam_weight;
  if (edit.title?.trim()) patch.title = edit.title.trim();
  for (const k of ['sub_skill', 'cue', 'answer', 'encoding'] as const) if (edit[k] !== undefined) patch[k] = words(edit[k]);
  return patchTopic(doc, id, patch, at);
}

const newTopic = (skill: Skill, input: Pick<LogInput, 'title' | 'subSkill' | 'cue' | 'answer' | 'encoding'>, shaky: boolean, on: Day, at: string): Topic => ({
  id: uid(),
  skill_id: skill.id,
  title: input.title.trim(),
  sub_skill: words(input.subSkill),
  cue: words(input.cue),
  answer: words(input.answer),
  encoding: words(input.encoding),
  exam_weight: 1,
  mistakes: [],
  asked: {},
  last_reviewed_at: null,
  archived_at: null,
  created_at: at,
  updated_at: at,
  ...newTopicDefaults(skill.genre, shaky, on, skill.calibration),
});

const newEntry = (topic: Topic, subSkill: string | null, on: Day, flags: string[], at: string): LogEntry => ({
  id: uid(),
  skill_id: topic.skill_id,
  topic_id: topic.id,
  sub_skill: subSkill,
  studied_on: on,
  flags,
  created_at: at,
  updated_at: at,
});

/** Something studied: a new topic, or one more time with a known one. */
export function study(doc: Doc, input: LogInput, day: Day, at: string): { doc: Doc; topic: Topic } {
  const { skillId, topicId, subSkill, feltShaky, studiedOn } = input;
  const skill = doc.skills.find((s) => s.id === skillId);
  if (!skill) throw new Error('That subject is not here any more.');
  const existing = topicId ? doc.topics.find((t) => t.id === topicId) : undefined;

  const topic: Topic = existing
    ? {
        ...existing,
        ...applyLog(existing, skill.genre, studiedOn, feltShaky, skill.calibration),
        sub_skill: keptSubSkill(subSkill, existing.sub_skill),
        cue: keptSubSkill(input.cue, existing.cue),
        answer: keptSubSkill(input.answer, existing.answer),
        encoding: keptSubSkill(input.encoding, existing.encoding),
        // Studying it is practice too, so recall is counted from this day.
        last_reviewed_at: laterStamp(existing.last_reviewed_at, studiedOn === day ? at : parseDay(studiedOn).toISOString()),
        updated_at: at,
      }
    : newTopic(skill, input, feltShaky, studiedOn, at);

  const pairs: Pair[] = (input.confusableWith ?? []).map((other) => ({ id: uid(), topic_a: topic.id, topic_b: other, created_at: at, updated_at: at }));
  const apart = pairs.flatMap((p) => doc.topics.filter((t) => t.id === p.topic_b).map((t) => `held apart from ${t.title}`));

  return {
    topic,
    doc: {
      ...doc,
      topics: existing ? doc.topics.map((t) => (t.id === topic.id ? topic : t)) : [...doc.topics, topic],
      log_entries: [...doc.log_entries, newEntry(topic, words(subSkill), studiedOn, [...(feltShaky ? ['felt shaky'] : []), ...apart], at)],
      pairs: pairs.length ? [...doc.pairs, ...pairs] : doc.pairs,
    },
  };
}

/** One new topic for each title that the subject does not have yet. */
export function studyMany(doc: Doc, skillId: string, titles: string[], studiedOn: Day, at: string): { doc: Doc; added: number } {
  const skill = doc.skills.find((s) => s.id === skillId);
  if (!skill) return { doc, added: 0 };
  const same = (title: string) => title.trim().toLowerCase();
  const known = new Set(doc.topics.filter((t) => t.skill_id === skillId && !t.archived_at).map((t) => same(t.title)));
  const topics: Topic[] = [];
  for (const title of titles) {
    if (!title.trim() || known.has(same(title))) continue;
    known.add(same(title));
    topics.push(newTopic(skill, { title }, false, studiedOn, at));
  }
  if (!topics.length) return { doc, added: 0 };
  const entries = topics.map((t) => newEntry(t, null, studiedOn, [], at));
  return { doc: { ...doc, topics: [...doc.topics, ...topics], log_entries: [...doc.log_entries, ...entries] }, added: topics.length };
}

/* ----------------------------------------------------------------- ratings */

export type Rated = { doc: Doc; before: Topic; review: Review; weakened: boolean; plateau: boolean };

/** Null when the topic or its subject is not there any more. */
export function rate(doc: Doc, topicId: string, rating: Rating, on: Day, day: Day, at: string): Rated | null {
  const before = doc.topics.find((t) => t.id === topicId);
  const skill = before && doc.skills.find((s) => s.id === before.skill_id);
  if (!before || !skill) return null;
  const { plateau, weakened, ...schedule } = applyRating(before, skill.genre, rating, on, skill.calibration);
  // For an earlier day it is noted at midday, which is the same date wherever it is read.
  const ratedAt = on === day ? at : parseDay(on).toISOString();
  const after: Topic = {
    ...before,
    ...schedule,
    // Not getting to it is not practice: recall keeps fading from the last time.
    last_reviewed_at: rating === 'pushed' ? before.last_reviewed_at : ratedAt,
    updated_at: at,
  };
  const review: Review = {
    id: uid(),
    topic_id: topicId,
    rating,
    felt_shaky: false,
    rated_at: ratedAt,
    prev_interval: before.interval_days,
    next_interval: schedule.interval_days,
    updated_at: at,
  };
  return { doc: { ...doc, topics: doc.topics.map((t) => (t.id === topicId ? after : t)), reviews: [...doc.reviews, review] }, before, review, weakened, plateau };
}

/**
 * The topic as it was before a rating, but stamped as a new edit. With its old
 * stamp it would lose to the rated copy if that has synced, and the rating would be back.
 */
export function takeBack(doc: Doc, before: Topic, reviewId: string, at: string): Doc {
  return {
    ...doc,
    topics: doc.topics.map((t) => (t.id === before.id ? { ...undone(before, t), updated_at: at } : t)),
    reviews: doc.reviews.filter((r) => r.id !== reviewId),
  };
}

/* ---------------------------------------------------------------- mistakes */

function mistakes(doc: Doc, topicId: string, at: string, to: (list: Mistake[]) => Mistake[]): Doc {
  const topic = doc.topics.find((t) => t.id === topicId);
  return topic ? patchTopic(doc, topicId, { mistakes: to(topic.mistakes) }, at) : doc;
}
export const noteMistakes = (doc: Doc, topicId: string, texts: string[], day: Day, at: string) =>
  texts.some((x) => x.trim()) ? mistakes(doc, topicId, at, (l) => texts.reduce((all, x) => noted(all, x, day, uid()), l)) : doc;
export const practiseMistake = (doc: Doc, topicId: string, id: string, again: boolean, day: Day, at: string) => mistakes(doc, topicId, at, (l) => practised(l, id, again, day));
export const restoreMistake = (doc: Doc, topicId: string, id: string, day: Day, at: string) => mistakes(doc, topicId, at, (l) => l.map((m) => (m.id === id ? restored(m, day) : m)));
export const dropMistake = (doc: Doc, topicId: string, id: string, at: string) => mistakes(doc, topicId, at, (l) => l.filter((m) => m.id !== id));

/* ------------------------------------------------------------------- exams */

/** The subject's topics after `to`, weighed again by the exams it has now. */
function reweigh(doc: Doc, skillId: string, exams: Skill['past_exams'], at: string, to: (t: Topic) => Topic): Doc {
  const mine = doc.topics.filter((t) => t.skill_id === skillId && !t.archived_at);
  const next = new Map(weighed(mine.map(to), exams).map((t, i) => [t.id, t === mine[i] ? t : { ...t, updated_at: at }]));
  return patchSkill({ ...doc, topics: doc.topics.map((t) => next.get(t.id) ?? t) }, skillId, { past_exams: exams }, at);
}

/** `points` is what each topic was worth. What was not on it is left out. */
export function addPastExam(doc: Doc, skillId: string, name: string, points: Map<string, number>, at: string): Doc {
  const skill = doc.skills.find((s) => s.id === skillId);
  if (!skill || skill.past_exams.length >= MOST_EXAMS) return doc;
  const exam = { id: uid(), name: name.trim().slice(0, 60) || 'Past exam' };
  return reweigh(doc, skillId, [...skill.past_exams, exam], at, (t) => ((points.get(t.id) ?? 0) > 0 ? { ...t, asked: { ...t.asked, [exam.id]: points.get(t.id)! } } : t));
}

export function dropPastExam(doc: Doc, skillId: string, id: string, at: string): Doc {
  const skill = doc.skills.find((s) => s.id === skillId);
  if (!skill) return doc;
  const left = skill.past_exams.filter((e) => e.id !== id);
  return reweigh(doc, skillId, left, at, (t) => {
    if (!(id in t.asked)) return t;
    const { [id]: _, ...asked } = t.asked;
    // With the last exam gone, nothing says that it counts a lot any more.
    return { ...t, asked, exam_weight: left.length ? t.exam_weight : Math.min(1, t.exam_weight) };
  });
}

export const delayPractice = (doc: Doc, skillId: string, day: Day, at: string) => patchSkill(doc, skillId, { exam_not_before: addDays(day, 1) }, at);

/** How a topic went in a practice exam: the share of its points, and what cost the rest. */
export type ExamResult = { topicId: string; percent: number; mistake?: string };

/** Each topic that was on it is rated by how it went, and that is what plans the days after. */
export function finishPractice(doc: Doc, skillId: string, results: ExamResult[], day: Day, at: string): { doc: Doc; before: Topic[] } {
  const skill = doc.skills.find((s) => s.id === skillId);
  if (!skill) return { doc, before: [] };
  let next = patchSkill(doc, skillId, { practice_exams: [...skill.practice_exams.filter((d) => d !== day), day].slice(-4), exam_not_before: null }, at);
  const before: Topic[] = [];
  for (const r of results) {
    const done = rate(next, r.topicId, ratingFor(r.percent), day, day, at);
    if (!done) continue;
    before.push(done.before);
    next = noteMistakes(done.doc, r.topicId, r.mistake ? [r.mistake] : [], day, at);
  }
  return { doc: next, before };
}

/** Moves what is too much for `day` to the days after it. */
export function spread(doc: Doc, day: Day, at: string): { doc: Doc; moved: number } {
  const to = new Map(redistribute(arrange(doc, day), day).map((m) => [m.id, m.due_on]));
  if (!to.size) return { doc, moved: 0 };
  return { doc: { ...doc, topics: doc.topics.map((t) => (to.has(t.id) ? { ...t, due_on: to.get(t.id)!, updated_at: at } : t)) }, moved: to.size };
}

/* -------------------------------------------------------------- everything */

export const editSettings = (doc: Doc, patch: Partial<Settings>, at: string): Doc => ({ ...doc, settings: { ...doc.settings, ...patch, updated_at: at } });

/**
 * Every row and the settings as a new edit. A file replaces what is here, and has
 * to win over what is synced too: with the stamps it was exported with, any row
 * changed since would come back with the next sync.
 */
export function restamp(doc: Doc, at: string): Doc {
  const stamp = <T extends { updated_at: string }>(rows: T[]) => rows.map((r) => ({ ...r, updated_at: at }));
  return {
    skills: stamp(doc.skills),
    topics: stamp(doc.topics),
    reviews: stamp(doc.reviews),
    log_entries: stamp(doc.log_entries),
    pairs: stamp(doc.pairs),
    settings: { ...doc.settings, updated_at: at },
  };
}
