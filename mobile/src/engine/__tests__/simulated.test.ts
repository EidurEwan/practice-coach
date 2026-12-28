import { activity, summary } from '../analytics';
import { readExam, readWork } from '../claude';
import { addDays } from '../dates';
import { buildPlan } from '../plan';
import { proficiencyAcross } from '../proficiency';
import { Review } from '../types';
import { doc, skill, topic } from './factory';

/** What a simulated semester turned up. */

const DAY = '2026-08-12';

describe("Claude's answers, however they are written", () => {
  const hard = { rating: 'hard', mistakes: ['Lost a sign'] };
  test.each([
    ['as asked', 'RESULT: Hard\nMISTAKE: Lost a sign'],
    ['bold', '**RESULT:** Hard\n**MISTAKE:** Lost a sign'],
    ['with a remark', 'RESULT: Hard (needed a hint)\nMISTAKE: Lost a sign'],
    ['with a dash', 'RESULT: Hard – got there with a hint\nMISTAKE: Lost a sign'],
    ['as a heading', '### RESULT: Hard\nMISTAKE: Lost a sign'],
    ['numbered', 'RESULT: Hard\nMISTAKE 1: Lost a sign'],
    ['on one line', 'RESULT: Hard MISTAKE: Lost a sign'],
    ['in brackets', 'RESULT: <Hard>\nMISTAKE: Lost a sign'],
    ['as a table', '| RESULT | Hard |\n|---|---|\n| MISTAKE | Lost a sign |'],
  ])('%s', (_, text) => expect(readWork(text)).toEqual(hard));

  test('is not guessed from a sentence, a choice or the message itself', () => {
    for (const text of ['Result: hard to say', 'RESULT: Hard, OK or Easy', 'RESULT: <result>', 'It went OK.']) expect(readWork(text)).toBeNull();
  });
  test('writes a formula the way it is typed', () => {
    expect(readWork('RESULT: Hard\nMISTAKE: Forgot $\\frac{1}{2}$ before $e^{2x}$')!.mistakes).toEqual(['Forgot 1/2 before e^2x']);
  });

  const topics = [topic({ id: 'a' }), topic({ id: 'b' })];
  const share = (text: string) => readExam(text, topics, true);
  test.each([['80%'], ['80 percent'], ['8/10'], ['8 out of 10'], ['about 80%'], ['80% (lost a sign)'], ['4/5 points'], ['80']])('a share as %s', (v) => expect(share(`TOPIC 1: ${v}`)!.topics.get('a')).toBe(80));
  test('points alone are no share, and what cannot be read is counted', () => {
    expect(share('TOPIC 1: 8 points')).toBeNull();
    expect(share('TOPIC 1 (Vectors): 80%\nTOPIC 2: 70-80%')).toMatchObject({ unread: 1 });
  });
  test('points on a past exam', () => {
    expect([...readExam('EXAM: Spring 2025\nTOPIC 1: 25 pts\nTOPIC 2: 15/100 points', topics)!.topics.values()]).toEqual([25, 15]);
    expect(readExam('| TOPIC 1 | Vectors | 25 points |', topics)!.topics.get('a')).toBe(25);
    expect([...readExam('TOPIC 1: 80% TOPIC 2: 40%', topics, true)!.topics.values()]).toEqual([80, 40]);
  });
});

describe('progress', () => {
  const at = (d: number) => new Date(2026, 7, d, 10).toISOString();
  const rated = (id: string, d: number, next_interval: number): Review => ({ id: `${id}${d}`, topic_id: id, rating: 'ok', felt_shaky: false, rated_at: at(d), prev_interval: 1, next_interval, updated_at: at(d) });
  const known = topic({ id: 'a', interval_days: 10, last_reviewed_at: at(10), created_at: at(1) });
  const fresh = topic({ id: 'b', interval_days: 2, created_at: at(11) });

  test('of a subject stays when a topic is added, and when that one is first practised', () => {
    const reviews = [rated('a', 10, 10)];
    expect(proficiencyAcross([known], reviews)).toBe(40);
    expect(proficiencyAcross([known, fresh], reviews)).toBe(40);
    expect(proficiencyAcross([known, { ...fresh, last_reviewed_at: at(12) }], [...reviews, rated('b', 12, 2)])).toBe(40);
  });
  test('goes on once the average is past it', () => {
    expect(proficiencyAcross([known, { ...fresh, interval_days: 35, last_reviewed_at: at(12) }], [rated('a', 10, 10), rated('b', 12, 35)])).toBe(50);
  });

  test('what was covered before the app is not a day studied', () => {
    const entry = (studied_on: string) => ({ id: studied_on, skill_id: 's', topic_id: null, sub_skill: null, studied_on, flags: [], created_at: at(12), updated_at: at(12) });
    const d = doc({ skills: [skill({ id: 's', created_at: at(12) })], log_entries: [entry('2026-08-10'), entry('2026-08-11')] });
    expect(summary(d, DAY).practised30).toBe(0);
    expect(activity(d, DAY, 2).every((x) => x.count === 0)).toBe(true);
    expect(summary({ ...d, log_entries: [...d.log_entries, entry(DAY)] }, DAY).practised30).toBe(1);
  });
});

describe('the order when behind', () => {
  const order = (d: ReturnType<typeof doc>) => buildPlan(d, DAY).due.map((i) => i.topic.id);
  const s = skill({ id: 's' });

  test('lateness counts against the gap of the topic', () => {
    expect(order(doc({ skills: [s], topics: [topic({ id: 'monthly', skill_id: 's', interval_days: 22, due_on: addDays(DAY, -3) }), topic({ id: 'daily', skill_id: 's', interval_days: 1, due_on: addDays(DAY, -2) })] }))).toEqual(['daily', 'monthly']);
  });

  test('an exam within the week goes first, the nearest one before the other', () => {
    const soon = skill({ id: 'soon', target_date: addDays(DAY, 2) });
    const next = skill({ id: 'next', target_date: addDays(DAY, 6) });
    const far = skill({ id: 'far', target_date: addDays(DAY, 12) });
    const of = (id: string, late: number, over = {}) => topic({ id, skill_id: id.split(' ')[0], interval_days: 5, due_on: addDays(DAY, -late), last_reviewed_at: new Date(2026, 7, 10).toISOString(), ...over });
    const d = doc({ skills: [far, next, soon], topics: [of('far a', 9, { exam_weight: 2 }), of('next a', 4, { exam_weight: 2 }), of('soon a', 0), of('soon off', 1, { exam_weight: 0 })] });
    expect(order(d)).toEqual(['soon a', 'next a', 'far a', 'soon off']);
    const plan = buildPlan(d, DAY);
    expect(plan.due[0].reasons[0]).toBe('The exam is on Fri 14 Aug, so this subject goes first.');
    expect(plan.due[1].reasons).toContain('It was due 4 days ago.');
  });
});
