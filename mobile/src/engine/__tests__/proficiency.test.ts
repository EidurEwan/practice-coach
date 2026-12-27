import { keepsSlipping, percentAt, proficiencyAcross, proficiencyOf, subjectLevels, toNext } from '../proficiency';
import { applyRating } from '../schedule';
import { Rating, Review } from '../types';
import { doc, skill, topic } from './factory';

let n = 0;
const review = (topic_id: string, rating: Rating, next_interval: number): Review => {
  const at = `2026-08-${String(1 + (n % 28)).padStart(2, '0')}T09:00:00.000Z`;
  return { id: `r${++n}`, topic_id, rating, felt_shaky: false, rated_at: at, prev_interval: 1, next_interval, updated_at: at };
};
beforeEach(() => {
  n = 0;
});

describe('proficiency', () => {
  test('goes from 0 to 100, always up, and by 20 a band', () => {
    let last = -1;
    for (let d = 1; d < 500; d++) {
      expect(percentAt(d)).toBeGreaterThanOrEqual(last);
      last = percentAt(d);
    }
    expect([3, 10, 35, 154, 365, 5000].map(percentAt)).toEqual([20, 40, 60, 80, 100, 100]);
    expect(percentAt(0)).toBe(0);
  });

  test('writing a topic down is not practising it', () => {
    const x = topic({ interval_days: 40 });
    expect(proficiencyOf(x, [])).toEqual({ percent: 0, practised: false, slipping: false });
    expect(proficiencyOf(x, [review(x.id, 'pushed', 1)]).practised).toBe(false);
  });

  test('never drops after a bad rating, and says it is slipping instead', () => {
    const x = topic({ interval_days: 1 });
    const before = [review(x.id, 'ok', 22)];
    const p = proficiencyOf(x, [...before, review(x.id, 'failed', 1)]);
    expect(p).toEqual({ percent: percentAt(22), practised: true, slipping: true });
    expect(proficiencyOf({ ...x, interval_days: 22 }, before).slipping).toBe(false);
  });

  test('a subject counts topics not practised yet as nothing', () => {
    const a = topic({ interval_days: 10 });
    const b = topic();
    expect(proficiencyAcross([a, b], [review(a.id, 'ok', 10)])).toBe(20);
    expect(proficiencyAcross([], [])).toBe(0);
  });

  test('says how many OKs it takes, the same as rating it would', () => {
    const s = skill();
    let x = topic({ skill_id: s.id, interval_days: 5 });
    const next = toNext(x, s)!;
    expect(next.name).toBe('Strong');
    for (let i = 0; i < next.oks; i++) {
      expect(toNext(x, s)).not.toBeNull();
      x = { ...x, ...applyRating(x, s.genre, 'ok', x.due_on, s.calibration) };
    }
    expect(toNext(x, s)).toBeNull();
  });
});

describe('across the subjects', () => {
  const s = skill();
  const gone = skill({ archived_at: '2026-08-01T09:00:00.000Z' });
  const a = topic({ skill_id: s.id });
  const b = topic({ skill_id: s.id });
  const c = topic({ skill_id: gone.id });

  test('leaves out archived subjects and those with no topics', () => {
    const d = doc({ skills: [s, gone, skill()], topics: [a, topic({ skill_id: s.id, archived_at: 'x' }), c] });
    expect(subjectLevels(d).map((l) => [l.skill.id, l.topics])).toEqual([[s.id, 1]]);
  });

  test('lists what went badly twice, until it goes well again', () => {
    const reviews = [review(a.id, 'failed', 1), review(b.id, 'hard', 1), review(b.id, 'failed', 1), review(b.id, 'hard', 1), review(a.id, 'hard', 1)];
    const d = doc({ skills: [s], topics: [a, b], reviews });
    expect(keepsSlipping(d, 5).map((x) => [x.topic.id, x.times])).toEqual([[b.id, 3], [a.id, 2]]);
    expect(keepsSlipping(d, 1)).toHaveLength(1);
    expect(keepsSlipping({ ...d, reviews: [...reviews, review(b.id, 'ok', 2)] }, 5).map((x) => x.topic.id)).toEqual([a.id]);
  });
});
