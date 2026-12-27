import { isOff } from './arrange';
import { addDays, Day, daysBetween } from './dates';
import { schedulingSkills, targetOf } from './plan';
import { Doc, Rating, Skill, Topic } from './types';

/**
 * Exam mode. Past exams say what counts, and a subject that has one gets two
 * practice exams before the real one. How those go is saved as ratings, so the
 * last days are planned from them.
 */

/** Practice exams from this many days before the exam, and the second from this many. */
const FIRST = 10;
const SECOND = 4;
/** None the day before, and this many days between two. */
const LAST = 2;
const APART = 3;

/** On a day with a practice exam, or a short day, this many topics are enough. */
export const LIGHT_TOPICS = 2;
export const MOST_EXAMS = 8;

export type ExamStep = { kind: 'exam'; skill: Skill; on: Day };

export const isShort = (doc: Doc, day: Day) => doc.settings.short_on === day;

/** The practice exams still to come before this subject's exam, `day` included. */
export function practiceDays(doc: Doc, skill: Skill, day: Day): Day[] {
  const exam = targetOf(doc, skill);
  if (!exam || exam <= day || !skill.past_exams.length || skill.archived_at || skill.paused_at) return [];
  const taken = skill.practice_exams.filter((d) => d >= addDays(exam, -FIRST) && d <= day);
  const out: Day[] = [];
  const start = addDays(exam, -FIRST);
  for (let d = start > day ? start : day; d <= addDays(exam, -LAST) && taken.length < 2; d = addDays(d, 1)) {
    if (isOff(doc, d) || isShort(doc, d) || (skill.exam_not_before && d < skill.exam_not_before)) continue;
    const before = taken[taken.length - 1];
    if (before && (daysBetween(d, exam) > SECOND || daysBetween(before, d) < APART)) continue;
    taken.push(d);
    out.push(d);
  }
  return out;
}

const tookOne = (doc: Doc, day: Day) => schedulingSkills(doc, day).some((s) => s.practice_exams.includes(day));

/** Today's practice exam. One a day: the subject whose exam is first. */
export function practiceToday(doc: Doc, day: Day): ExamStep | null {
  if (tookOne(doc, day)) return null;
  const steps = schedulingSkills(doc, day)
    .filter((s) => s.past_exams.length && practiceDays(doc, s, day)[0] === day)
    .map((skill): ExamStep => ({ kind: 'exam', skill, on: targetOf(doc, skill)! }));
  return steps.sort((a, b) => (a.on < b.on ? -1 : 1))[0] ?? null;
}

/** A day that holds less: asked for, or because of a practice exam. */
export const isLight = (doc: Doc, day: Day) => isShort(doc, day) || tookOne(doc, day) || !!practiceToday(doc, day);

/** The topics of a subject in the order Claude is given them. A new one goes last, so the numbers hold. */
export const numbered = (doc: Doc, skillId: string): Topic[] =>
  doc.topics.filter((t) => t.skill_id === skillId && !t.archived_at).sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1));

/**
 * How much each topic counts, from the past exams: a lot when it has had well over
 * an even share. Never "not on it", because not having come up yet is no promise.
 * One that was marked so by hand stays.
 */
export function weighed(topics: Topic[], exams: { id: string }[]): Topic[] {
  const share = new Map<string, number>();
  let counted = 0;
  for (const e of exams) {
    const total = topics.reduce((n, t) => n + (t.asked[e.id] ?? 0), 0);
    if (!total) continue;
    counted++;
    for (const t of topics) share.set(t.id, (share.get(t.id) ?? 0) + (t.asked[e.id] ?? 0) / total);
  }
  if (!counted) return topics;
  const lot = (1.5 * counted) / topics.length;
  return topics.map((t) => {
    const weight = t.exam_weight === 0 ? 0 : (share.get(t.id) ?? 0) >= lot - 1e-9 ? 2 : 1;
    return weight === t.exam_weight ? t : { ...t, exam_weight: weight };
  });
}

/** What a share of the points on a topic says about it. */
export const ratingFor = (percent: number): Rating => (percent < 40 ? 'failed' : percent < 75 ? 'hard' : 'ok');
