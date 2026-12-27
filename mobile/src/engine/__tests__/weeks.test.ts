import { arrange } from '../arrange';
import { addDays, Day } from '../dates';
import { buildPlan, examsAhead } from '../plan';
import { comingDays } from '../session';
import { DEFAULT_SETTINGS, Settings, Skill, Topic } from '../types';
import { busiest, MOST_WEEKS, weeksAhead } from '../weeks';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-12'; // a Wednesday
const on = (n: number): Day => addDays(DAY, n);
const world = (skills: Skill[], topics: Topic[], settings: Partial<Settings> = {}) => arrange(doc({ skills, topics, settings: { ...DEFAULT_SETTINGS, ...settings } }), DAY);
const maths = (over: Partial<Skill> = {}) => skill({ id: 'm', name: 'Maths', ...over });
const at = (id: string, n: number, over: Partial<Topic> = {}) => topic({ id, skill_id: 'm', due_on: on(n), last_reviewed_at: `${on(n - 5)}T10:00:00.000Z`, ...over });
const total = (w: ReturnType<typeof weeksAhead>) => w!.weeks.reduce((n, x) => n + x.count, 0);

describe('exams ahead', () => {
  test('a subject has its own date, or the one in Settings when it has topics', () => {
    const d = world([maths({ target_date: on(30) }), skill({ id: 'b' }), skill({ id: 'empty' })], [topic({ skill_id: 'b' })], { exam_date: on(20) });
    expect(examsAhead(d, DAY).map((e) => [e.skill.id, e.day])).toEqual([['b', on(20)], ['m', on(30)]]);
  });

  test('one that is over, paused or archived is not', () => {
    const d = world([maths({ target_date: on(-1) }), skill({ target_date: on(5), paused_at: 'x' }), skill({ target_date: on(5), archived_at: 'x' })], []);
    expect(examsAhead(d, DAY)).toEqual([]);
    expect(weeksAhead(d, DAY)).toBeNull();
  });

  test('one within two weeks is first on its day in the plan, also today', () => {
    const d = world([maths({ target_date: on(3) }), skill({ id: 'b', name: 'Biology', target_date: DAY })], [at('x', 0)]);
    const { days } = comingDays(d, buildPlan(d, DAY));
    expect(days[0].lines[0]).toMatchObject({ title: 'Biology exam', exam: true });
    expect(days.find((x) => x.day === on(3))!.lines[0].title).toBe('Maths exam');
  });

  test('one further off is not among the days', () => {
    const d = world([maths({ target_date: on(14) })], []);
    expect(comingDays(d, buildPlan(d, DAY)).days).toEqual([]);
  });
});

describe('the weeks up to the last exam', () => {
  test('run from this Monday to the week of the exam', () => {
    const w = weeksAhead(world([maths({ target_date: on(30) })], [at('a', 0)]), DAY)!;
    expect(w.weeks.map((x) => x.from)).toEqual(['2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31', '2026-09-07']);
    expect(w.weeks.map((x) => x.exams.length)).toEqual([0, 0, 0, 0, 1]);
  });

  test('count nothing after a subject is over', () => {
    const early = maths({ target_date: on(10) });
    const other = skill({ id: 'b', target_date: on(60) });
    const w = weeksAhead(world([early, other], [at('a', 0), at('b', 2)]), DAY)!;
    expect(w.weeks.slice(2).every((x) => x.count === 0)).toBe(true);
    expect(total(w)).toBeGreaterThan(1);
  });

  test('bring a topic round before the exam that would come after it, once', () => {
    const far = (over = {}) => world([maths({ target_date: on(60) })], [at('a', 80, { interval_days: 90, last_reviewed_at: `${on(-10)}T10:00:00.000Z`, ...over })]);
    const w = weeksAhead(far(), DAY)!;
    expect(total(w)).toBe(1);
    expect(w.weeks.slice(-2).reduce((n, x) => n + x.count, 0)).toBe(1);
    expect(total(weeksAhead(far({ exam_weight: 0 }), DAY))).toBe(0);
  });

  test('agree with the days already set', () => {
    const d = world([maths({ target_date: on(20) })], Array.from({ length: 12 }, (_, i) => at(`t${i}`, i % 6, { interval_days: 30 })));
    const days = comingDays(d, buildPlan(d, DAY)).days.filter((x) => x.day <= '2026-08-16');
    const listed = days.reduce((n, x) => n + x.lines.length, 0);
    expect(weeksAhead(d, DAY)!.weeks[0].count).toBe(listed);
  });

  test('put nothing on days off, and say how many there are', () => {
    const off = [{ from: '2026-08-17', to: '2026-08-25' }];
    const w = weeksAhead(world([maths({ target_date: on(40) })], [at('a', 1), at('b', 6), at('c', 8)], { days_off: off }), DAY)!;
    expect(w.weeks.map((x) => x.off)).toEqual([0, 7, 2, 0, 0, 0, 0]);
    expect(w.weeks[1].count).toBe(0);
    expect(w.breaks).toEqual(off);
  });

  test('stop after half a year, however far the exam is', () => {
    const w = weeksAhead(world([maths({ target_date: on(400) })], [at('a', 0)]), DAY)!;
    expect(w.weeks).toHaveLength(MOST_WEEKS);
    expect(w.exams).toHaveLength(1);
  });

  test('count late work as today', () => {
    expect(weeksAhead(world([maths({ target_date: on(30) })], [at('a', -2)]), DAY)!.weeks[0].count).toBeGreaterThan(0);
  });

  test('the busiest is the first of the fullest, and none when all are empty', () => {
    const week = (from: Day, count: number) => ({ from, count, exams: [], off: 0 });
    expect(busiest([week('a', 2), week('b', 5), week('c', 5)])!.from).toBe('b');
    expect(busiest([week('a', 0)])).toBeNull();
  });
});
