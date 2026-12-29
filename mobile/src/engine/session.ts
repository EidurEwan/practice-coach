import { breaksOf, isOff, lastOn, nextOn } from './arrange';
import { addDays, Day, dayOf, daysBetween } from './dates';
import { ENDING } from './claude';
import { ExamStep, isShort, practiceDays, practiceToday } from './exams';
import { Genre } from './genres';
import { MistakeStep, mistakesToday } from './mistakes';
import { activeTopics, examsAhead, Plan, PlanItem, schedulingSkills } from './plan';
import { Doc, Homework, Skill } from './types';

/**
 * The day as a queue. Today offers one button; this decides what is behind it,
 * so there is never a list to choose from.
 */

/** Homework joins the day this many days before it is due. */
export const HOMEWORK_LEAD = 3;
/** Finished homework is kept this long, then dropped, so a skill's record stays small. */
export const HOMEWORK_KEEP = 14;

export type HomeworkStep = { kind: 'homework'; homework: Homework; skill: Skill };
export type TopicStep = { kind: 'topic'; item: PlanItem };
export type Step = HomeworkStep | TopicStep | MistakeStep | ExamStep;

/** What stands for a step wherever it is listed. The key stays with it from screen to screen. */
export function stepLine(s: Step): { key: string; title: string; skill: Skill } {
  switch (s.kind) {
    case 'homework':
      return { key: s.homework.id, title: s.homework.title, skill: s.skill };
    case 'exam':
      return { key: `${s.skill.id}-practice`, title: 'Practice exam', skill: s.skill };
    case 'mistake':
      return { key: s.mistake.id, title: s.topic.title, skill: s.skill };
    case 'topic':
      return { key: s.item.topic.id, title: s.item.topic.title, skill: s.item.skill };
  }
}

/**
 * The day's homework: the nearest deadline inside the lead time. One a day is
 * the rule, so finishing it does not summon the next, unless that one is due
 * by tomorrow. Waiting is no longer an option then, and it counts from the start.
 *
 * None on a day off. Work due during some days off counts as due on the last
 * day before them, so it comes up while there is still time.
 */
function homeworkToday(doc: Doc, day: Day): HomeworkStep[] {
  if (isOff(doc, day)) return [];
  // A target date ends the reviews, not a deadline: work still owed after the
  // exam has to keep turning up.
  const all = schedulingSkills(doc).flatMap((skill) => skill.homework.map((homework) => ({ skill, homework })));
  const left = (h: Homework) => daysBetween(day, lastOn(doc, h.due_on));
  const doneToday = all.some(({ homework }) => homework.done_on === day);
  // A short day only has the homework that cannot wait.
  const lead = doneToday || isShort(doc, day) ? 1 : HOMEWORK_LEAD;
  const open = all
    .filter(({ homework: h }) => !h.done_on && left(h) <= lead)
    .filter(({ homework: h }) => !h.not_before || h.not_before <= day)
    .sort((a, b) => (a.homework.due_on < b.homework.due_on ? -1 : a.homework.due_on > b.homework.due_on ? 1 : 0));
  return open.filter(({ homework: h }, i) => i === 0 || left(h) <= 1).map(({ skill, homework }) => ({ kind: 'homework', skill, homework }));
}

/** The homework to do first today, if there is any. */
export function homeworkFor(doc: Doc, day: Day): HomeworkStep | null {
  return homeworkToday(doc, day)[0] ?? null;
}

/** Everything left today, in the order it should be done. A deadline goes first, a mistake to fix last. */
export function stepsFor(doc: Doc, plan: Plan): Step[] {
  const topics: Step[] = plan.focus.map((item) => ({ kind: 'topic', item }));
  const exam = practiceToday(doc, plan.day);
  return [...homeworkToday(doc, plan.day), ...(exam ? [exam] : []), ...topics, ...mistakesToday(doc, plan)];
}

/**
 * The skill behind each thing finished on the plan's day, homework first.
 * Something pushed back takes up room in the day but was not done, so it is
 * not counted here.
 */
export function finishedOn(doc: Doc, plan: Plan): Skill[] {
  const out: Skill[] = [];
  for (const s of doc.skills){
    for (const h of s.homework) if (h.done_on === plan.day) out.push(s);
    if (s.practice_exams.includes(plan.day)) out.push(s);
    for (const t of doc.topics) if (t.skill_id === s.id) for (const m of t.mistakes) if (m.done_on === plan.day) out.push(s);
  }
  const stillDue = new Set(plan.due.map((i) => i.topic.id));
  const seen = new Set<string>();
  for (const r of doc.reviews) {
    if (r.rating === 'pushed' || seen.has(r.topic_id) || stillDue.has(r.topic_id) || dayOf(r.rated_at) !== plan.day) continue;
    seen.add(r.topic_id);
    const topic = doc.topics.find((x) => x.id === r.topic_id);
    const skill = topic && doc.skills.find((s) => s.id === topic.skill_id);
    if (skill) out.push(skill);
  }
  return out;
}

/** How many things have been finished on the plan's day, homework included. */
export function doneOn(doc: Doc, plan: Plan): number {
  return finishedOn(doc, plan).length;
}

/** "Not today": back tomorrow, deadline untouched. */
export function putOff(h: Homework, day: Day): Homework {
  return { ...h, not_before: addDays(day, 1) };
}

export function pruneHomework(list: Homework[], day: Day): Homework[] {
  return list.filter((h) => !h.done_on || daysBetween(h.done_on, day) <= HOMEWORK_KEEP);
}

/**
 * A topic that has failed twice running does not need a third attempt at the
 * same thing. It gets a repair instead: back to the source, then try again.
 */
export function needsRepair(doc: Doc, topicId: string): boolean {
  const last = doc.reviews
    .filter((r) => r.topic_id === topicId && r.rating !== 'pushed')
    .sort((a, b) => (a.rated_at < b.rated_at ? 1 : -1))
    .slice(0, 2);
  return last.length === 2 && last.every((r) => r.rating === 'failed');
}

export function repairSteps(genre: Genre): string[] {
  switch (genre) {
    case 'reasoning':
      return [
        'Open your notes at one worked example and follow every line.',
        'Close them and redo that same example from a blank page.',
        'Now try one you have not seen, then rate that one.',
      ];
    case 'conceptual':
      return [
        'Reread the short explanation in your notes, once.',
        'Close them and explain it out loud, saying why at each step.',
        'Check what you left out, explain it again, then rate that.',
      ];
    case 'memorization':
      return [
        'Look at the answer and make a new hook for it: an image, a rhyme, a story.',
        'Look away for a minute.',
        'Recall it from the hook alone, then rate that.',
      ];
    case 'language':
      return [
        'Read two example sentences that use it.',
        'Write one of your own without looking.',
        'Say it once from memory, then rate that.',
      ];
    case 'physical':
      return [
        'Slow it down until you can do it cleanly.',
        'Do five clean repetitions at that speed.',
        'Try it once at full speed, then rate that.',
      ];
  }
}

const ASK: Record<Genre, string> = {
  reasoning: 'Give me 3 problems to solve, each needing a slightly different approach.',
  conceptual: 'Give me 3 questions that make me explain how and why, not just define things.',
  memorization: 'Quiz me on 5 facts, mixing which direction you ask them in.',
  language: 'Give me 5 short exercises, at least two where I write my own sentence.',
  physical: 'Give me one short practice drill, and 3 things to check in my technique while I do it.',
};

/**
 * What the Claude button hands over. It names the topic and the method and
 * nothing else about the person: no history, no dates, no other subjects.
 */
export function claudePrompt(item: PlanItem, repair: boolean): string {
  const { topic, skill } = item;
  const also = item.collideWith ?? (skill.genre === 'reasoning' ? item.partner : null);
  return [
    `I am practising "${topic.title}" in ${skill.name}${skill.level ? ` (${skill.level})` : ''}.`,
    topic.sub_skill ? `The part I find hardest: ${topic.sub_skill}.` : null,
    repair ? 'I have got this wrong twice, so start with one worked example, then go easy.' : null,
    ASK[skill.genre],
    also && also.skill_id === topic.skill_id ? `Mix in one on "${also.title}" without telling me which it is.` : null,
    'Ask one at a time and wait for my answer. Do not show a solution until I have tried.',
    ENDING,
  ]
    .filter(Boolean)
    .join('\n');
}

/** How far past the limit "one more" has to reach: beyond everything already done today. */
export function oneMore(plan: Plan): number {
  return Math.max(0, plan.done - plan.capacity) + 1;
}

export type PlanLine = {
  key: string;
  title: string;
  skill: Skill;
  exam?: boolean;
  /** What it is when it is not a topic coming back. */
  kind?: 'homework' | 'due' | 'mistake' | 'exam';
  /** The title without the words that `kind` already says. */
  short?: string;
};
/** `off` is set on the first of some days off, and is the last of them. Such an entry has no lines, or only deadlines and exams. */
export type PlanDay = { day: Day; lines: PlanLine[]; off?: Day };

/** The Plan page looks this far ahead, today included. */
export const PLAN_DAYS = 14;

/**
 * What each coming day holds, days with nothing left out. Only dates that are
 * already set: the reviews after those depend on how the next ones go. A
 * deadline is listed on its own day however far off it is. An exam comes first
 * on its day. Days off are one
 * entry, on the first of them or today. Takes an arranged document.
 */
export function comingDays(doc: Doc, plan: Plan): { days: PlanDay[]; later: number } {
  const today = plan.day;
  const until = addDays(today, PLAN_DAYS - 1);
  const byDay = new Map<Day, PlanLine[]>();
  const put = (day: Day, line: PlanLine) => byDay.set(day, [...(byDay.get(day) ?? []), line]);

  for (const e of examsAhead(doc, today)) if (e.day <= until) put(e.day, { key: `${e.skill.id}-exam`, title: `${e.skill.name} exam`, skill: e.skill, exam: true, kind: 'exam' });

  const steps = stepsFor(doc, plan);
  for (const s of steps) {
    const line = stepLine(s);
    put(
      today,
      s.kind === 'mistake'
        ? { ...line, title: `A mistake to fix: ${s.topic.title}`, kind: 'mistake', short: s.topic.title }
        : s.kind === 'exam'
          ? { ...line, title: `${s.skill.name} practice exam`, kind: 'exam', short: 'Practice exam' }
          : s.kind === 'homework'
            ? { ...line, kind: 'homework' }
            : line,
    );
  }
  for (const skill of schedulingSkills(doc, today)) {
    for (const d of practiceDays(doc, skill, today)) if (d > today && d <= until) put(d, { key: `${skill.id}-practice`, title: `${skill.name} practice exam`, skill, kind: 'exam', short: 'Practice exam' });
  }
  // A light day is over when its few things are done, so the rest belongs to the next one.
  const rest = plan.light ? nextOn(doc, addDays(today, 1)) : today;
  for (const i of plan.backlog) put(rest, { key: i.topic.id, title: i.topic.title, skill: i.skill });

  const inDay = new Set(steps.map((s) => stepLine(s).key));
  const skills = schedulingSkills(doc);
  for (const skill of skills) {
    for (const h of skill.homework) {
      if (h.done_on) continue;
      if (h.due_on > today) put(h.due_on, { key: `${h.id}-due`, title: `${h.title} is due`, skill, kind: 'due', short: h.title });
      // Late work waits until after a day off, like everything else.
      else if (!inDay.has(h.id)) put(h.due_on < today ? nextOn(doc, today) : today, { key: h.id, title: h.due_on < today ? `${h.title} was due` : `${h.title} is due`, skill, kind: 'due', short: h.title });
    }
  }

  let later = 0;
  const coming = activeTopics(doc, today).filter((x) => x.due_on > today);
  for (const topic of coming) {
    if (topic.due_on > until) later += 1;
    else put(topic.due_on, { key: topic.id, title: topic.title, skill: skills.find((s) => s.id === topic.skill_id)! });
  }
  const off = new Map<Day, Day>();
  for (const b of breaksOf(doc)) {
    if (b.to < today || b.from > until) continue;
    const first = b.from < today ? today : b.from;
    off.set(first, b.to);
    if (!byDay.has(first)) byDay.set(first, []);
  }
  return { days: [...byDay].map(([day, lines]): PlanDay => (off.has(day) ? { day, lines, off: off.get(day) } : { day, lines })).sort((a, b) => (a.day < b.day ? -1 : 1)), later };
}
