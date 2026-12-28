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
  'When we are finished, end with these lines, written exactly like this, each on its own line and nothing after them.',
  'The result is one word: Failed (could not do it), Hard (slow, or needed a hint), OK or Easy.',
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

/** A row of a table as "first: last". The names of the topics may stand between the two. */
const row = (line: string) => {
  const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
  return line.trim().startsWith('|') && cells.length > 1 ? `${cells[0].replace(/:$/, '')}: ${cells[cells.length - 1]}` : line;
};

/** Without the marks a chat adds around a line, and with each answer on a line of its own. */
const lines = (text: string) =>
  text.split(/\r?\n/).flatMap((l) =>
    row(l.replace(/[*_`]{1,3}/g, ''))
      .replace(/^[\s>•#-]+/, '')
      .replace(/(\S)\s+(?=(?:RESULT|EXAM|MISTAKE(?:\s*\d+)?|TOPIC\s*\d+[^:]*):)/g, '$1\n')
      .split('\n')
      .map((x) => x.trim()),
  );

/** Formulas as they would be typed. */
const plain = (text: string) =>
  text
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\[()[\]]/g, '')
    .replace(/\\(?:cdot|times)\s*/g, '·')
    .replace(/\\(?:left|right)/g, '')
    .replace(/\\([a-z]+)/gi, '$1')
    .replace(/[{}]/g, '');

/** What a mistake line says. The example in the message, sent back as it was, says nothing. */
const said = (text: string): string | null => {
  const clean = plain(text).trim().replace(/\s+/g, ' ').slice(0, MISTAKE_LENGTH);
  return !clean || clean.startsWith('<') || /^(none|no mistakes?|n\/a)\.?$/i.test(clean) ? null : clean;
};

export type WorkReply = { rating: Rating; mistakes: string[] };

/** Null when there is no result in it. The last one counts, if there are more. */
export function readWork(text: string): WorkReply | null {
  let rating: Rating | null = null;
  const mistakes: string[] = [];
  for (const l of lines(text)) {
    // One word, and then nothing or a remark. "Hard to say" and "OK or Easy" are no result.
    const r = /^result\s*:\s*<?(failed|hard|okay|ok|easy)>?(?:$|\s*[.;:!(–—-]|,(?!\s*(?:failed|hard|ok|easy)))/i.exec(l);
    if (r) rating = (r[1].toLowerCase() === 'okay' ? 'ok' : r[1].toLowerCase()) as Rating;
    const m = /^mistake\s*\d*\s*:\s*(.+)$/i.exec(l);
    const what = m && said(m[1]);
    if (what && !mistakes.includes(what)) mistakes.push(what);
  }
  return rating ? { rating, mistakes: mistakes.slice(0, 3) } : null;
}

/** `unread` is how many topics had a line that made no sense. */
export type ExamReply = { name: string | null; topics: Map<string, number>; mistakes: Map<string, string>; unread: number };

const NUMBER = '(\\d+(?:[.,]\\d+)?)';
const AMOUNT = new RegExp(`^(?:(?:about|around|roughly|approximately|ca\\.?|[~≈])\\s*)?${NUMBER}(?:\\s*(?:/|out of|of)\\s*${NUMBER})?\\s*(%|percent|points?|pts?|p|marks?)?\\s*(?:$|[.,;(–—]|-(?!\\s*\\d))`, 'i');
const num = (s: string) => Number(s.replace(',', '.'));

/** "80%", "25 points" or "8/10". For a share, points alone say nothing without the most there was to get. */
function amount(text: string, share: boolean): number | null {
  const a = AMOUNT.exec(text);
  if (!a) return null;
  const [, got, most, unit] = a;
  if (!share) return num(got);
  if (most) return num(most) ? (100 * num(got)) / num(most) : null;
  return !unit || /^[%p]/i.test(unit) && !/^p(?:oint|t|$)/i.test(unit) ? num(got) : null;
}

/** A number for each topic: points in a past exam, or with `share` the percent that was right. Null when there are none. */
export function readExam(text: string, topics: Topic[], share = false): ExamReply | null {
  const out: ExamReply = { name: null, topics: new Map(), mistakes: new Map(), unread: 0 };
  const unread = new Set<string>();
  for (const l of lines(text)) {
    const name = /^exam\s*:\s*(.+)$/i.exec(l);
    if (name && !name[1].startsWith('<')) out.name = name[1].trim().slice(0, 60);
    const t = /^topic\s*(\d+)[^:]*:\s*(.+)$/i.exec(l);
    const topic = t && topics[Number(t[1]) - 1];
    if (t && topic) {
      const n = amount(t[2], share);
      if (n === null) unread.add(topic.id);
      else out.topics.set(topic.id, n);
    }
    const m = /^mistake\s*(\d+)[^:]*:\s*(.+)$/i.exec(l);
    const on = m && topics[Number(m[1]) - 1];
    const what = m && said(m[2]);
    if (on && what) out.mistakes.set(on.id, what);
  }
  out.unread = [...unread].filter((id) => !out.topics.has(id)).length;
  return out.topics.size ? out : null;
}
