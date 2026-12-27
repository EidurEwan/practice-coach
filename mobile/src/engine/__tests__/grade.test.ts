import { futures } from '../analytics';
import { examGrades, qualityOf, rangeOf } from '../grade';
import { shine, skyOf, starSize, SKY_WEEKS } from '../sky';
import { Rating, Review, Topic } from '../types';
import { doc, skill, topic } from './factory';

const TODAY = '2026-08-09';
let n = 0;
const review = (topic_id: string, rating: Rating): Review => {
  const at = new Date(Date.UTC(2026, 6, 1, 9, n++)).toISOString();
  return { id: `r${n}`, topic_id, rating, felt_shaky: false, rated_at: at, prev_interval: 1, next_interval: 5, updated_at: at };
};
const s = skill({ target_date: '2026-09-20' });
const practised = (over: Partial<Topic> = {}) => topic({ skill_id: s.id, last_reviewed_at: '2026-08-05T09:00:00.000Z', due_on: '2026-08-10', ...over });

describe('the two futures of a topic', () => {
  const x = practised();
  const d = doc({ skills: [s], topics: [x] });

  test('start together and part, with keeping on never the worse one', () => {
    const [now, ...later] = futures(d, x, s, TODAY, [TODAY, '2026-08-20', '2026-09-20']);
    expect(now.keep).toEqual(now.stop);
    for (const f of later) expect(f.keep.recall!).toBeGreaterThan(f.stop.recall!);
  });

  test('one never practised has nothing to remember until it is', () => {
    const fresh = topic({ skill_id: s.id, state: 'new', due_on: '2026-08-12' });
    const f = futures(doc({ skills: [s], topics: [fresh] }), fresh, s, TODAY, [TODAY, '2026-08-20']);
    expect(f.map((w) => w.stop.recall)).toEqual([null, null]);
    expect(f[0].keep.recall).toBeNull();
    expect(f[1].keep.recall).toBeGreaterThan(0.5);
  });

  test('a paused subject gets no reviews, so both are the same', () => {
    const paused = { ...s, paused_at: TODAY };
    const [f] = futures(doc({ skills: [paused], topics: [x] }), x, paused, TODAY, ['2026-09-20']);
    expect(f.keep).toEqual(f.stop);
  });
});

describe('the grade', () => {
  test('the newest ratings count most', () => {
    const d = (rs: Rating[]) => doc({ reviews: rs.map((r) => review('a', r)) });
    expect(qualityOf('a', d(['failed', 'hard', 'easy']))!).toBeGreaterThan(qualityOf('a', d(['easy', 'hard', 'failed']))!);
    expect(qualityOf('a', d(['pushed']))).toBeNull();
  });

  test('stays between 0 and 10, in halves', () => {
    for (let p = 0; p <= 1.001; p += 0.05) {
      const { low, high } = rangeOf(Math.min(1, p));
      expect(low).toBeGreaterThanOrEqual(0);
      expect(high).toBeLessThanOrEqual(10);
      expect(low).toBeLessThanOrEqual(high);
      expect(low * 2).toBe(Math.round(low * 2));
    }
  });

  const a = practised();
  const b = practised();
  const c = topic({ skill_id: s.id, state: 'new' });

  test('waits until half of the exam has been practised', () => {
    const d = doc({ skills: [s], topics: [a, b, c, topic({ skill_id: s.id, state: 'new' }), topic({ skill_id: s.id, state: 'new' })], reviews: [review(a.id, 'ok')] });
    expect(examGrades(d, TODAY)[0]).toMatchObject({ ready: false, more: 2 });
  });

  test('keeping on beats stopping, and the weak topic is named', () => {
    const d = doc({ skills: [s], topics: [a, b], reviews: [review(a.id, 'ok'), review(b.id, 'failed')] });
    const [g] = examGrades(d, TODAY);
    if (!g.ready) throw new Error('should be ready');
    expect(g.keep.low).toBeGreaterThan(g.stop.low);
    expect(g.costs?.id).toBe(b.id);
  });

  test('a topic counts by its weight, and not at all when it is not in the exam', () => {
    const reviews = [review(a.id, 'easy'), review(b.id, 'failed')];
    const grade = (weight: number) => {
      const [g] = examGrades(doc({ skills: [s], topics: [a, { ...b, exam_weight: weight }], reviews }), TODAY);
      return g.ready ? g.keep.low + g.keep.high : NaN;
    };
    expect(grade(0)).toBeGreaterThan(grade(1));
    expect(grade(1)).toBeGreaterThan(grade(2));
  });

  test('only for an exam still to come, in a subject still going', () => {
    const at = (over: object) => examGrades(doc({ skills: [{ ...s, ...over }], topics: [a], reviews: [review(a.id, 'ok')] }), TODAY).length;
    expect([at({}), at({ target_date: null }), at({ target_date: TODAY }), at({ paused_at: TODAY }), at({ archived_at: TODAY })]).toEqual([1, 0, 0, 0, 0]);
  });
});

describe('the sky', () => {
  const topics = Array.from({ length: 11 }, () => practised());
  const d = doc({ skills: [s, skill()], topics });

  test('keeps every star inside, apart, and in place as memory changes', () => {
    for (const width of [320, 390, 720]) {
      const { stars, height, names } = skyOf(d, TODAY, width);
      expect(names).toHaveLength(1);
      expect(stars).toHaveLength(11);
      stars.forEach((p, i) => {
        expect(p.weeks).toHaveLength(SKY_WEEKS + 1);
        expect(p.x).toBeGreaterThan(14);
        expect(p.x).toBeLessThan(width - 14);
        expect(p.y).toBeLessThan(height - 14);
        for (const q of stars.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(44);
      });
      const later = skyOf({ ...d, topics: topics.map((x) => ({ ...x, interval_days: 90 })) }, TODAY, width);
      expect(later.stars.map((p) => [p.x, p.y])).toEqual(stars.map((p) => [p.x, p.y]));
    }
  });

  test('stars grow with what lasts and shine with what is remembered', () => {
    expect([starSize(0), starSize(180), starSize(5000)]).toEqual([5, 14, 14]);
    expect([shine(0.2), shine(1)]).toEqual([0, 1]);
  });
});
