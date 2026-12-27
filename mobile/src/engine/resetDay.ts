import { Day, dayOf } from './dates';
import { isPerItem } from './genres';
import { applyRating, EASE_MAX, EASE_MIN, newTopicDefaults } from './schedule';
import { beforeDay } from './mistakes';
import { Doc, Review, Topic } from './types';
import { undone } from '../store/rules';

/** What one rating of a deck did to its ease, the other way round. */
const EASE_BACK = { failed: 0.2, hard: 0.15, ok: 0, easy: -0.15, pushed: 0 };

/**
 * The document with everything done on `day` still to do. `started` has topics as
 * they were before their first rating of the day, and those go back exactly. A
 * rating does not save all that it changed, so for the others (the app was closed
 * since) it is worked out from the ratings before it, and they are due on `day`.
 */
export function unfinished(doc: Doc, day: Day, at: string, started: ReadonlyMap<string, Topic> = new Map()): Doc {
  const today = new Map<string, Review[]>();
  const earlier = new Map<string, Review[]>();
  for (const r of [...doc.reviews].sort((a, b) => (a.rated_at < b.rated_at ? -1 : 1))) {
    const into = dayOf(r.rated_at) === day ? today : earlier;
    into.set(r.topic_id, [...(into.get(r.topic_id) ?? []), r]);
  }

  const topics = doc.topics.map((topic) => {
    const back = unrated(topic);
    const mistakes = beforeDay(back.mistakes, day);
    return mistakes === back.mistakes ? back : { ...back, mistakes, updated_at: at };
  });

  function unrated(topic: Topic): Topic {
    const rated = today.get(topic.id);
    const skill = doc.skills.find((s) => s.id === topic.skill_id);
    if (!rated || !skill) return topic;
    const start = started.get(topic.id);
    if (start) return { ...undone(start, topic), updated_at: at };
    const past = earlier.get(topic.id) ?? [];

    let was: Topic = { ...topic, ...newTopicDefaults(skill.genre, false, dayOf(topic.created_at), skill.calibration) };
    for (const r of past) was = { ...was, ...applied(was, r) };

    const deck = isPerItem(skill.genre);
    const failed = rated.some((r) => r.rating === 'failed');
    const up = rated.filter((r) => r.rating === 'ok' || r.rating === 'easy' || (deck && r.rating === 'hard')).length;
    const practised = past.filter((r) => r.rating !== 'pushed');
    return {
      ...topic,
      state: past.length ? was.state : 'new',
      interval_days: rated[0].prev_interval,
      repetition: failed ? was.repetition : Math.max(0, topic.repetition - up),
      ease: deck ? Math.min(EASE_MAX, Math.max(EASE_MIN, topic.ease + rated.reduce((n, r) => n + EASE_BACK[r.rating], 0))) : topic.ease,
      streak: was.streak,
      penalty: was.penalty,
      format_rung: was.format_rung,
      due_on: day,
      last_reviewed_at: practised.length ? practised[practised.length - 1].rated_at : null,
      updated_at: at,
    };

    function applied(t: Topic, r: Review) {
      const { plateau: _p, weakened: _w, ...rest } = applyRating(t, skill!.genre, r.rating, dayOf(r.rated_at), skill!.calibration);
      return rest;
    }
  }

  const skills = doc.skills.map((skill) => {
    const s =
      skill.practice_exams.includes(day) || (skill.exam_not_before && skill.exam_not_before > day)
        ? { ...skill, practice_exams: skill.practice_exams.filter((d) => d !== day), exam_not_before: null, updated_at: at }
        : skill;
    return s.homework.some((h) => h.done_on === day || (h.not_before && h.not_before > day))
      ? { ...s, homework: s.homework.map((h) => ({ ...h, done_on: h.done_on === day ? null : h.done_on, not_before: h.not_before && h.not_before > day ? null : h.not_before })), updated_at: at }
      : s;
  });

  return { ...doc, topics, skills, reviews: doc.reviews.filter((r) => dayOf(r.rated_at) !== day) };
}
