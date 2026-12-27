import { isOff } from './arrange';
import { addDays, Day, dayOf, daysBetween } from './dates';
import { activeTopics, Plan, schedulingSkills, targetOf } from './plan';
import { Doc, Mistake, Skill, Topic } from './types';

/**
 * What went wrong, in the user's own words. Each one comes back as an exercise of
 * its own until it has stayed away twice.
 */

/** A topic's row has to stay small enough to sync. */
export const MOST_MISTAKES = 20;
export const MISTAKE_LENGTH = 160;
/** Days until it comes back: after it was made, and after it stayed away once. */
export const SOON = 2;
export const LATER = 5;
/** This close to an exam, two a day instead of one, and the ones made again and again return. */
export const EXAM_RUN = 14;

export type MistakeStep = { kind: 'mistake'; mistake: Mistake; topic: Topic; skill: Skill };

const same = (text: string) => text.trim().toLowerCase().replace(/[.!\s]+$/, '').replace(/\s+/g, ' ');

/** How it stood before the first thing that happened to it on `day`, so the day can be taken back. */
const kept = (m: Mistake, day: Day): Mistake['before'] =>
  m.before?.day === day ? m.before : { day, times: m.times, clean: m.clean, due_on: m.due_on, done_on: m.done_on, fixed_on: m.fixed_on };

/** Written down. The same words again count as the same mistake made once more. */
export function noted(list: Mistake[], text: string, day: Day, id: string): Mistake[] {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, MISTAKE_LENGTH);
  if (!clean) return list;
  if (list.some((m) => same(m.text) === same(clean))) {
    return list.map((m) => (same(m.text) === same(clean) ? { ...m, before: kept(m, day), times: m.times + 1, clean: 0, due_on: addDays(day, SOON), fixed_on: null } : m));
  }
  const next = [...list, { id, text: clean, made_on: day, times: 1, clean: 0, due_on: addDays(day, SOON), done_on: null, fixed_on: null, before: null }];
  while (next.length > MOST_MISTAKES) {
    // One that is fixed goes first, and then the oldest.
    const fixed = next.findIndex((m) => m.fixed_on);
    next.splice(fixed >= 0 ? fixed : 0, 1);
  }
  return next;
}

/** Practised: it happened again, or it stayed away. Twice away and it is fixed. */
export function practised(list: Mistake[], id: string, again: boolean, day: Day): Mistake[] {
  return list.map((m) => {
    if (m.id !== id) return m;
    const base = { ...m, before: kept(m, day), done_on: day };
    if (again) return { ...base, times: m.times + 1, clean: 0, due_on: addDays(day, SOON), fixed_on: null };
    const clean = m.clean + 1;
    return { ...base, clean, due_on: addDays(day, LATER), fixed_on: m.fixed_on ?? (clean >= 2 ? day : null) };
  });
}

/** The last thing done to one of them on `day` taken back. */
export const restored = (m: Mistake, day: Day): Mistake => {
  if (m.before?.day !== day) return m;
  const { day: _, ...was } = m.before;
  return { ...m, ...was, before: null };
};

/** As the list was before `day`. */
export function beforeDay(list: Mistake[], day: Day): Mistake[] {
  return list.some((m) => m.made_on === day || m.before?.day === day) ? list.filter((m) => m.made_on !== day).map((m) => restored(m, day)) : list;
}

/** Not fixed yet, the ones made most often first. */
export const openMistakes = (topic: Topic): Mistake[] => topic.mistakes.filter((m) => !m.fixed_on).sort((a, b) => b.times - a.times);

/**
 * The mistakes to work on today. A topic that is in the day anyway shows its own,
 * so those are left out. Finishing one does not bring another.
 */
export function mistakesToday(doc: Doc, plan: Plan): MistakeStep[] {
  const { day } = plan;
  if (plan.light || isOff(doc, day)) return [];
  const inDay = new Set([...plan.focus.map((i) => i.topic.id), ...doc.reviews.filter((r) => dayOf(r.rated_at) === day).map((r) => r.topic_id)]);
  const skills = new Map(schedulingSkills(doc, day).map((s) => [s.id, s]));
  let done = 0;
  const found: (MistakeStep & { near: boolean })[] = [];
  for (const topic of activeTopics(doc, day)) {
    const skill = skills.get(topic.skill_id);
    if (!skill) continue;
    const exam = targetOf(doc, skill);
    const left = exam ? daysBetween(day, exam) : Infinity;
    const near = left >= 0 && left <= EXAM_RUN;
    for (const m of topic.mistakes) {
      if (m.done_on === day) {
        done++;
        continue;
      }
      if (inDay.has(topic.id) || m.made_on === day || m.before?.day === day) continue;
      const often = near && m.times >= 2;
      const seen = m.done_on && m.done_on > m.made_on ? m.done_on : m.made_on;
      // A fixed one that kept happening is looked at once more before the exam.
      const due = m.fixed_on ? often && seen < addDays(exam!, -EXAM_RUN) : m.due_on <= day || (often && daysBetween(seen, day) >= 3);
      if (due) found.push({ kind: 'mistake', mistake: m, topic, skill, near });
    }
  }
  found.sort((a, b) => Number(b.near) - Number(a.near) || b.mistake.times - a.mistake.times || (a.mistake.due_on < b.mistake.due_on ? -1 : a.mistake.due_on > b.mistake.due_on ? 1 : 0));
  const out: MistakeStep[] = [];
  for (const { near, ...step } of found) if (done + out.length < (near ? 2 : 1)) out.push(step);
  return out;
}
