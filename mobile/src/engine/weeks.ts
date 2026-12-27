import { breaksOf, examRun, nextOn } from './arrange';
import { addDays, Day, daysBetween, weekStart } from './dates';
import { activeTopics, Exam, examsAhead } from './plan';
import { projectedDates } from './schedule';
import { DaysOff, Doc, Skill } from './types';

/**
 * The weeks up to the last exam, and about how much is in each. Past the dates
 * already set this is an estimate: it takes every answer to be OK. For looking
 * at only. The days themselves are `arrange`'s.
 */

/** As far as it looks, in weeks. A year of them would be too thin to read. */
export const MOST_WEEKS = 26;
/** More reviews than one topic can have in that time. */
const REVIEWS = 40;

export type Week = {
  /** Its Monday. The first one has only what is left of it. */
  from: Day;
  /** How many reviews. */
  count: number;
  exams: Skill[];
  /** How many of its days are off. */
  off: number;
};

export type WeeksAhead = { weeks: Week[]; exams: Exam[]; breaks: DaysOff[] };

/** Null without an exam to lead up to. Takes an arranged document. */
export function weeksAhead(doc: Doc, day: Day): WeeksAhead | null {
  const exams = examsAhead(doc, day);
  if (!exams.length) return null;
  const start = weekStart(day);
  const last = exams[exams.length - 1].day;
  const n = Math.min(MOST_WEEKS, Math.floor(daysBetween(start, last) / 7) + 1);
  const end = addDays(start, n * 7 - 1);

  const load = new Map<Day, number>();
  const put = (d: Day) => load.set(d, (load.get(d) ?? 0) + 1);
  /** The study days before an exam a topic still has to come round on. */
  const once: Day[][] = [];

  const skills = new Map(doc.skills.map((s) => [s.id, { skill: s, run: examRun(doc, s, day) }]));
  for (const topic of activeTopics(doc, day)) {
    const { skill, run } = skills.get(topic.skill_id)!;
    const due = topic.due_on < day ? day : topic.due_on;
    const days = projectedDates({ ...topic, due_on: due }, skill.genre, REVIEWS, skill.calibration).map((x) => nextOn(doc, x.day));
    // A subject with an exam of its own is over after it.
    const until = run && skill.target_date ? run.last : end;
    if (run && topic.exam_weight > 0 && !days.some((d) => d >= run.first && d <= run.last)) {
      const near = run.near.filter((d) => d >= day);
      if (near.length) once.push(near);
    }
    for (const d of days) if (d <= until && d <= end) put(d);
  }
  // The emptiest day of those it can be on, as `arrange` does.
  for (const near of once) put(near.reduce((a, b) => ((load.get(b) ?? 0) < (load.get(a) ?? 0) ? b : a)));

  const breaks = breaksOf(doc).filter((b) => b.to >= day && b.from <= end);
  const weeks = Array.from({ length: n }, (_, i): Week => {
    const from = addDays(start, i * 7);
    const days = Array.from({ length: 7 }, (_, k) => addDays(from, k)).filter((d) => d >= day);
    return {
      from,
      count: days.reduce((sum, d) => sum + (load.get(d) ?? 0), 0),
      exams: exams.filter((e) => days.includes(e.day)).map((e) => e.skill),
      off: days.filter((d) => breaks.some((b) => b.from <= d && d <= b.to)).length,
    };
  });
  return { weeks, exams, breaks };
}

/** The fullest week, the first of them on a tie. Null when there is nothing in any. */
export function busiest(weeks: Week[]): Week | null {
  const top = weeks.reduce((a, b) => (b.count > a.count ? b : a));
  return top.count ? top : null;
}
