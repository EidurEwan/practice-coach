import { futures } from './analytics';
import { Day } from './dates';
import { targetOf } from './plan';
import { Doc, Rating, Skill, Topic } from './types';

/**
 * What an exam might give, out of 10. Each topic is worth its share of the
 * exam. If you remember it on the day you get what your ratings say you can
 * do, and if not, a little. It only knows the topics that are written down.
 */

/** The share of the points still expected on something forgotten. A guess. */
const FORGOTTEN = 0.15;
/** The share expected on something you do remember, by how it went. */
const POINTS: Record<Exclude<Rating, 'pushed'>, number> = { failed: 0.3, hard: 0.65, ok: 0.9, easy: 1 };
/** Before this much of the exam has been practised, a grade would be made up. */
const READY = 0.5;
/** Problems on a typical exam. The fewer there are, the more it matters which come up. */
const PROBLEMS = 8;

/** How the last three went, the newest counting most. Null when never rated. */
export function qualityOf(topicId: string, doc: Doc): number | null {
  const last = doc.reviews
    .filter((r) => r.topic_id === topicId && r.rating !== 'pushed')
    .sort((a, b) => (a.rated_at < b.rated_at ? 1 : -1))
    .slice(0, 3);
  if (!last.length) return null;
  const weights = last.map((_, i) => 3 - i);
  return last.reduce((sum, r, i) => sum + POINTS[r.rating as Exclude<Rating, 'pushed'>] * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
}

export type GradeRange = { low: number; high: number };

/** The middle, give or take the luck of which topics come up, to the nearest half. */
export function rangeOf(share: number): GradeRange {
  const spread = Math.sqrt((share * (1 - share)) / PROBLEMS);
  const half = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 20) / 2;
  return { low: half(share - spread), high: half(share + spread) };
}

export type ExamGrade = { skill: Skill; on: Day } & (
  | { ready: true; keep: GradeRange; stop: GradeRange; costs: Topic | null }
  /** How many more topics have to be practised first. */
  | { ready: false; more: number }
);

export function examGrades(doc: Doc, today: Day): ExamGrade[] {
  return doc.skills.flatMap((skill): ExamGrade[] => {
    const on = skill.archived_at || skill.paused_at ? null : targetOf(doc, skill);
    if (!on || on <= today) return [];
    const topics = doc.topics.filter((x) => !x.archived_at && x.skill_id === skill.id && x.exam_weight > 0);
    if (!topics.length) return [];
    const total = topics.reduce((sum, x) => sum + x.exam_weight, 0);

    const rows = topics.map((topic) => ({ topic, share: topic.exam_weight / total, quality: qualityOf(topic.id, doc), then: futures(doc, topic, skill, today, [on])[0] }));
    const rated = rows.filter((r) => r.quality !== null);
    let known = rated.reduce((sum, r) => sum + r.share, 0);
    if (known < READY - 1e-9) {
      const left = rows.filter((r) => r.quality === null).sort((a, b) => b.share - a.share);
      let more = 0;
      while (known < READY - 1e-9 && more < left.length) known += left[more++].share;
      return [{ skill, on, ready: false, more }];
    }

    // One not practised yet is taken to go the way the others do.
    const usual = rated.reduce((sum, r) => sum + r.quality! * r.share, 0) / known;
    const points = (recall: number | null, quality: number | null) => {
      const r = recall ?? 0;
      return r * (quality ?? usual) + (1 - r) * FORGOTTEN;
    };
    const keep = rows.map((r) => r.share * points(r.then.keep.recall, r.quality));
    const stop = rows.map((r) => r.share * points(r.then.stop.recall, r.quality));
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

    const lost = rows.map((r, i) => ({ topic: r.topic, points: r.share - keep[i] })).sort((a, b) => b.points - a.points);
    // Worth naming only when it stands out from the rest.
    const stands = lost.length > 1 && lost[0].points > lost[1].points * 1.15 && lost[0].points > 0.02;
    return [{ skill, on, ready: true, keep: rangeOf(sum(keep)), stop: rangeOf(sum(stop)), costs: stands ? lost[0].topic : null }];
  });
}
