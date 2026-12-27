import { MISTAKE_LENGTH } from './mistakes';
import { Rating, Skill, Topic } from './types';

/**
 * Everything Claude is asked, and how its answers are read. For now the user carries
 * both between the apps (`ui/handoff.tsx`). A built-in version would send the same
 * messages and read the same answers, so only that file would change.
 *
 * A message names the subject and its topics. It holds no history and no dates.
 */

const about = (skill: Skill) => `${skill.name}${skill.level ? ` (${skill.level})` : ''}`;
const listed = (topics: Topic[]) => topics.map((t, i) => `${i + 1}. ${t.title}`).join('\n');
const MISTAKE = '<what went wrong, at most 12 words>';

/** How a round of practice has to end, so the app can read it. */
export const ENDING = [
  'When we are finished, end with these lines and nothing after them. The result is Failed, Hard, OK or Easy.',
  'RESULT: <result>',
  `MISTAKE: ${MISTAKE}`,
  'Write one MISTAKE line for each different mistake, at most three, and none if there were none.',
].join('\n');

export function checkMessage(topic: Topic, skill: Skill): string {
  const known = topic.mistakes.filter((m) => !m.fixed_on).slice(-5);
  return [
    `Here is a photo of my written work on "${topic.title}" in ${about(skill)}.`,
    'Read it line by line and find the first step that is wrong. Tell me which line it is and give me a hint, not the solution. Wait for me to try again.',
    'If you cannot read something, ask me instead of guessing. If it is all correct, say so.',
    known.length ? `Mistakes I have made before. If it is one of these, use the same words:\n${known.map((m) => `- ${m.text}`).join('\n')}` : null,
    ENDING,
  ]
    .filter(Boolean)
    .join('\n');
}

export const mistakeMessage = (text: string, topic: Topic, skill: Skill): string =>
  [
    `I am practising "${topic.title}" in ${about(skill)}. A mistake I make: ${text}.`,
    'Give me one problem where it is easy to make that mistake. Do not say where in the problem.',
    'Wait for my answer, then tell me if I made the mistake again.',
  ].join('\n');

export const pastExamMessage = (skill: Skill, topics: Topic[]): string =>
  [
    `Here is a past exam in ${about(skill)}. These are my topics:`,
    listed(topics),
    'Work out how many points of the exam belong to each topic. Leave out topics that are not on it, and do not add any.',
    'End with one line for each topic that is on it, with its number from the list, and nothing after them:',
    'EXAM: <year or name of the exam>',
    'TOPIC <number>: <points>',
  ].join('\n');

export const writeExamMessage = (skill: Skill, topics: Topic[]): string =>
  [
    `Write a practice exam in ${about(skill)}, as long as a real one. If I attach a past exam, follow its style and difficulty but do not reuse its problems.`,
    'My topics:',
    topics.map((t, i) => `${i + 1}. ${t.title}${t.exam_weight >= 2 ? ' (counts a lot)' : t.exam_weight === 0 ? ' (not on the exam)' : ''}`).join('\n'),
    'Show the points for each problem. Do not show answers, hints, or which topic a problem is from.',
    'Check with your own solution that every problem can be solved, but keep it to yourself. I will send you photos of my answers.',
  ].join('\n');

export const markExamMessage = (skill: Skill, topics: Topic[]): string =>
  [
    `Here are photos of my answers to a practice exam in ${about(skill)}. If the exam is not in this chat, it is in the photos.`,
    'Mark it the way an examiner would, with points for correct steps. If you cannot read something, ask me. These are my topics:',
    listed(topics),
    'Then end with one line for each topic that was on it, with its number from the list and the share of its points I got, and nothing after them:',
    'TOPIC <number>: <percent>%',
    `MISTAKE <number>: ${MISTAKE}`,
    'Write a MISTAKE line only where I lost points, at most one for each topic.',
  ].join('\n');

/* ---------------------------------------------------------------- answers */

/** Without the marks a chat adds around a line. */
const lines = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/[*_`]{1,3}/g, '').replace(/^[\s>•-]+/, '').trim());

/** What a mistake line says. The example in the message, sent back as it was, says nothing. */
const said = (text: string): string | null => {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, MISTAKE_LENGTH);
  return !clean || clean.startsWith('<') || /^(none|no mistakes?|n\/a)\.?$/i.test(clean) ? null : clean;
};

export type WorkReply = { rating: Rating; mistakes: string[] };

/** Null when there is no result in it. The last one counts, if there are more. */
export function readWork(text: string): WorkReply | null {
  let rating: Rating | null = null;
  const mistakes: string[] = [];
  for (const l of lines(text)) {
    const r = /^result\s*:\s*(failed|hard|ok|okay|easy)\s*\.?$/i.exec(l);
    if (r) rating = (r[1].toLowerCase() === 'okay' ? 'ok' : r[1].toLowerCase()) as Rating;
    const m = /^mistake\s*:\s*(.+)$/i.exec(l);
    const what = m && said(m[1]);
    if (what && !mistakes.includes(what)) mistakes.push(what);
  }
  return rating ? { rating, mistakes: mistakes.slice(0, 3) } : null;
}

export type ExamReply = { name: string | null; topics: Map<string, number>; mistakes: Map<string, string> };

/** A number for each topic: points in a past exam, or the share that was right. Null when there are none. */
export function readExam(text: string, topics: Topic[]): ExamReply | null {
  const out: ExamReply = { name: null, topics: new Map(), mistakes: new Map() };
  for (const l of lines(text)) {
    const name = /^exam\s*:\s*(.+)$/i.exec(l);
    if (name && !name[1].startsWith('<')) out.name = name[1].trim().slice(0, 60);
    const t = /^topic\s*(\d+)[^:]*:\s*(\d+(?:[.,]\d+)?)\s*(?:%|points?|p)?\s*\.?$/i.exec(l);
    const topic = t && topics[Number(t[1]) - 1];
    if (t && topic) out.topics.set(topic.id, Number(t[2].replace(',', '.')));
    const m = /^mistake\s*(\d+)[^:]*:\s*(.+)$/i.exec(l);
    const on = m && topics[Number(m[1]) - 1];
    const what = m && said(m[2]);
    if (on && what) out.mistakes.set(on.id, what);
  }
  return out.topics.size ? out : null;
}
