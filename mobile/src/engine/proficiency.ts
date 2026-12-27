import { STRENGTHS, bandFor, strengthOf } from './bands';
import { dayOf } from './dates';
import { projectedChain } from './schedule';
import { Doc, Review, Skill, Topic } from './types';

/**
 * How well a topic is known, 0 to 100. It is read off your own ratings: the
 * longest gap the topic has earned, so it only counts what has been practised.
 *
 * It never goes down. A bad week is when a falling number does most harm, so a
 * topic that no longer holds as long as it did is marked as slipping instead.
 */
export type Proficiency = { percent: number; practised: boolean; slipping: boolean };

/** Gap in days against percent: each of the five bands is worth 20. */
const STEPS: [number, number][] = [
  [0.5, 0],
  [3, 20],
  [10, 40],
  [35, 60],
  [154, 80],
  [365, 100],
];

/** Gaps grow by multiplying, so equal steps in percent are equal steps on a log scale. */
export function percentAt(days: number): number {
  if (days <= STEPS[0][0]) return 0;
  for (let i = 1; i < STEPS.length; i++) {
    const [from, low] = STEPS[i - 1];
    const [to, high] = STEPS[i];
    if (days <= to) return Math.round(low + ((high - low) * Math.log(days / from)) / Math.log(to / from));
  }
  return 100;
}

const counts = (r: Review) => r.rating !== 'pushed';

export function proficiencyOf(topic: Topic, reviews: Review[]): Proficiency {
  const mine = reviews.filter((r) => r.topic_id === topic.id && counts(r));
  if (!mine.length && !topic.last_reviewed_at) return { percent: 0, practised: false, slipping: false };
  const best = Math.max(topic.interval_days, ...mine.map((r) => r.next_interval));
  return { percent: percentAt(best), practised: true, slipping: bandFor(topic.interval_days).level < bandFor(best).level };
}

/** The average over some topics. One not practised yet counts as nothing. */
export function proficiencyAcross(topics: Topic[], reviews: Review[]): number {
  if (!topics.length) return 0;
  return Math.round(topics.reduce((sum, x) => sum + proficiencyOf(x, reviews).percent, 0) / topics.length);
}

/** How many OK ratings in a row take it to the next of the three strengths. Null at the top. */
export function toNext(topic: Topic, skill: Skill): { oks: number; name: string } | null {
  const now = strengthOf(topic.interval_days);
  if (now === 2) return null;
  const at = projectedChain(topic, skill.genre, 12, skill.calibration).findIndex((days) => strengthOf(days) > now);
  return at < 0 ? null : { oks: at + 1, name: STRENGTHS[strengthOf(projectedChain(topic, skill.genre, at + 1, skill.calibration)[at])] };
}

export type SubjectLevel = { skill: Skill; percent: number; topics: number; mix: [number, number, number] };

const kept = (doc: Doc, skill: Skill) => doc.topics.filter((x) => !x.archived_at && x.skill_id === skill.id);

export function subjectLevels(doc: Doc): SubjectLevel[] {
  return doc.skills
    .filter((s) => !s.archived_at)
    .map((skill) => {
      const topics = kept(doc, skill);
      const mix: [number, number, number] = [0, 0, 0];
      for (const x of topics) mix[strengthOf(x.interval_days)] += 1;
      return { skill, percent: proficiencyAcross(topics, doc.reviews), topics: topics.length, mix };
    })
    .filter((s) => s.topics > 0);
}

export type Slip = { topic: Topic; skill: Skill; times: number };

/** Topics that went badly at least twice, the last time included. The worst first. */
export function keepsSlipping(doc: Doc, n: number): Slip[] {
  const out: (Slip & { last: string })[] = [];
  for (const skill of doc.skills.filter((s) => !s.archived_at)) {
    for (const topic of kept(doc, skill)) {
      const mine = doc.reviews.filter((r) => r.topic_id === topic.id && counts(r)).sort((a, b) => (a.rated_at < b.rated_at ? 1 : -1));
      const bad = mine.filter((r) => r.rating === 'failed' || r.rating === 'hard');
      if (bad.length >= 2 && bad[0] === mine[0]) out.push({ topic, skill, times: bad.length, last: dayOf(mine[0].rated_at) });
    }
  }
  return out
    .sort((a, b) => b.times - a.times || (a.last < b.last ? 1 : -1))
    .slice(0, n)
    .map(({ last: _, ...s }) => s);
}
