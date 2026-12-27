import { addDays } from '../dates';
import { buildPlan } from '../plan';
import { unfinished } from '../resetDay';
import { applyRating } from '../schedule';
import { doneOn, stepsFor } from '../session';
import { Doc, Rating, Review } from '../types';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-09';
const at = (day: string) => `${day}T12:00:00.000Z`;

/** Rates like the store does. */
function rate(d: Doc, id: string, rating: Rating, day: string): Doc {
  const t = d.topics.find((x) => x.id === id)!;
  const s = d.skills.find((x) => x.id === t.skill_id)!;
  const { plateau: _p, weakened: _w, ...outcome } = applyRating(t, s.genre, rating, day, s.calibration);
  const review: Review = {
    id: `${id} ${d.reviews.length}`, topic_id: id, rating, felt_shaky: false, rated_at: at(day),
    prev_interval: t.interval_days, next_interval: outcome.interval_days, updated_at: at(day),
  };
  return {
    ...d,
    topics: d.topics.map((x) => (x.id === id ? { ...x, ...outcome, last_reviewed_at: rating === 'pushed' ? x.last_reviewed_at : at(day) } : x)),
    reviews: [...d.reviews, review],
  };
}

function day(genre: 'reasoning' | 'language') {
  const s = skill({
    genre,
    homework: [{ id: 'h', title: 'Sheet', due_on: addDays(DAY, 1), done_on: null, not_before: null }],
  });
  let d = doc({
    skills: [s],
    topics: ['a', 'b'].map((id) => topic({ id, title: id, skill_id: s.id, state: 'new', repetition: 1, interval_days: 1, due_on: '2026-08-01', created_at: at('2026-07-31') })),
  });
  d = rate(d, 'a', 'ok', '2026-08-01');
  d = rate(d, 'a', 'hard', '2026-08-04');
  d = rate(d, 'b', 'easy', '2026-08-02');
  return { ...d, topics: d.topics.map((t) => ({ ...t, due_on: DAY })) };
}

describe('starting the day again', () => {
  it.each(['reasoning', 'language'] as const)('puts the topics back as they were (%s)', (genre) => {
    const before = day(genre);
    for (const ratings of [['ok', 'easy'], ['hard', 'failed'], ['pushed', 'ok']] as Rating[][]) {
      const after = rate(rate(before, 'a', ratings[0], DAY), 'b', ratings[1], DAY);
      const back = unfinished(after, DAY, 'now');
      expect(back.reviews).toEqual(before.reviews);
      back.topics.forEach((t, i) => expect({ ...t, ease: expect.closeTo(t.ease, 5), updated_at: '' }).toEqual({ ...before.topics[i], updated_at: '' }));
    }
  });

  it('opens homework again, finished or put off', () => {
    const d = day('reasoning');
    for (const h of [{ done_on: DAY }, { not_before: addDays(DAY, 1) }]) {
      const with_ = { ...d, skills: d.skills.map((s) => ({ ...s, homework: s.homework.map((x) => ({ ...x, ...h })) })) };
      expect(unfinished(with_, DAY, 'now').skills[0].homework).toEqual(d.skills[0].homework);
    }
  });

  it('gives a finished day all its steps back', () => {
    const before = day('reasoning');
    const back = unfinished(rate(rate(before, 'a', 'ok', DAY), 'b', 'ok', DAY), DAY, 'now');
    const plan = buildPlan(back, DAY);
    expect(stepsFor(back, plan)).toHaveLength(3);
    expect(doneOn(back, plan)).toBe(0);
  });

  it('puts back exactly what it saw before the day, even a topic that was not due yet', () => {
    const d = day('language');
    const before = { ...d, topics: d.topics.map((t, i) => ({ ...t, due_on: addDays(DAY, i ? 9 : -3) })) };
    const after = rate(rate(rate(before, 'a', 'failed', DAY), 'a', 'hard', DAY), 'b', 'easy', DAY);
    const renamed = { ...after, topics: after.topics.map((t) => (t.id === 'a' ? { ...t, title: 'New name' } : t)) };
    const back = unfinished(renamed, DAY, 'now', new Map(before.topics.map((t) => [t.id, t])));
    expect(back.topics).toEqual(before.topics.map((t) => ({ ...t, title: t.id === 'a' ? 'New name' : t.title, updated_at: 'now' })));
    expect(back.reviews).toEqual(before.reviews);
  });

  it('leaves a day with nothing done alone', () => {
    const d = day('reasoning');
    const back = unfinished(d, DAY, 'now');
    back.topics.forEach((t, i) => expect(t).toBe(d.topics[i]));
    expect(back.skills[0]).toBe(d.skills[0]);
  });
});
