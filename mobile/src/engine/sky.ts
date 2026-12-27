import { Future, futures } from './analytics';
import { addDays, Day } from './dates';
import { Doc, Skill, Topic } from './types';

/** The memory sky: every topic is a star, and every subject a constellation. */

/** How far ahead it can be moved, a week at a time. */
export const SKY_WEEKS = 12;

export type Star = {
  topic: Topic;
  skill: Skill;
  x: number;
  y: number;
  /** One for each week from today. */
  weeks: { keep: Future; stop: Future }[];
};
export type Sky = { stars: Star[]; names: { skill: Skill; y: number }[]; width: number; height: number; cell: number };

export const CELL = 108;
const NAME = 44;
const EDGE = 14;

/** Same text, same number from 0 to 1, on every device. */
export function hash(text: string): number {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

/**
 * Where each star is depends on its subject, its order and its id, never on
 * memory, so the sky stays the one you know. Rows turn back on themselves, so
 * the line through a constellation never doubles back over a name.
 */
export function skyOf(doc: Doc, today: Day, width: number): Sky {
  const cols = Math.max(2, Math.floor((width - 2 * EDGE) / 112));
  const cell = (width - 2 * EDGE) / cols;
  const days = Array.from({ length: SKY_WEEKS + 1 }, (_, i) => addDays(today, i * 7));
  const stars: Star[] = [];
  const names: Sky['names'] = [];
  let top = 0;
  for (const skill of doc.skills.filter((s) => !s.archived_at)) {
    const topics = doc.topics.filter((x) => !x.archived_at && x.skill_id === skill.id);
    if (!topics.length) continue;
    names.push({ skill, y: top });
    top += NAME;
    topics.forEach((topic, i) => {
      const row = Math.floor(i / cols);
      const col = row % 2 ? cols - 1 - (i % cols) : i % cols;
      stars.push({
        topic,
        skill,
        x: EDGE + (col + 0.5) * cell + (hash(`${topic.id}x`) - 0.5) * 24,
        y: top + row * CELL + 30 + (hash(`${topic.id}y`) - 0.5) * 24,
        weeks: futures(doc, topic, skill, today, days),
      });
    });
    top += Math.ceil(topics.length / cols) * CELL + 12;
  }
  return { stars, names, width, height: top, cell };
}

/** Bigger the longer it lasts, up to half a year. */
export function starSize(days: number): number {
  return 5 + 9 * Math.min(1, Math.log1p(Math.max(0, days)) / Math.log1p(180));
}

/** How brightly it shines, 0 to 1. Below 40% there is hardly anything left to see. */
export const shine = (recall: number) => Math.max(0, Math.min(1, (recall - 0.4) / 0.6));
