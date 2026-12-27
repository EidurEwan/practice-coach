import { buildPlan } from '../plan';
import { claudePrompt, doneOn, homeworkFor, needsRepair, pruneHomework, putOff, stepsFor } from '../session';
import { Homework, Rating, Review } from '../types';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-09';
let n = 0;
const hw = (over: Partial<Homework> = {}): Homework => ({
  id: `hw-${++n}`, title: 'Sheet 3', due_on: '2026-08-11', done_on: null, not_before: null, ...over,
});
const review = (topic_id: string, rating: Rating, day = DAY, hour = 12): Review => ({
  id: `r-${++n}`, topic_id, rating, felt_shaky: false,
  rated_at: new Date(`${day}T${hour}:00:00`).toISOString(), prev_interval: 1, next_interval: 1, updated_at: '',
});
const due = (count: number, skill_id: string) => Array.from({ length: count }, (_, i) => topic({ skill_id, title: `T${i}` }));

describe('a day that ends', () => {
  const s = skill();
  const settings = { ...doc().settings, daily_capacity: 4 };

  it('does not refill from the backlog as it is cleared', () => {
    const topics = due(10, s.id);
    const rated = topics.slice(0, 4).map((t) => ({ ...t, due_on: '2026-08-20' }));
    const d = doc({ skills: [s], settings, topics: [...rated, ...topics.slice(4)], reviews: rated.map((t) => review(t.id, 'ok')) });
    const plan = buildPlan(d, DAY);
    expect(plan.done).toBe(4);
    expect(plan.focus).toHaveLength(0);
    expect(plan.backlog).toHaveLength(6);
    expect(buildPlan(d, DAY, 1).focus).toHaveLength(1);
    expect(buildPlan(d, '2026-08-10').focus).toHaveLength(4);
  });

  it('counts a topic once, and not at all while it is still due', () => {
    const [a, b] = due(2, s.id);
    const moved = { ...a, due_on: '2026-08-10' };
    const d = doc({ skills: [s], settings, topics: [moved, b], reviews: [review(a.id, 'pushed'), review(a.id, 'ok'), review(b.id, 'ok')] });
    expect(buildPlan(d, DAY).done).toBe(1);
    expect(buildPlan(d, DAY).focus).toHaveLength(1);
  });

  it('gives a pushed topic its room but does not call it done', () => {
    const [a, b] = due(2, s.id).map((t) => ({ ...t, due_on: '2026-08-10' }));
    const d = doc({ skills: [s], settings, topics: [a, b], reviews: [review(a.id, 'pushed'), review(b.id, 'ok')] });
    const plan = buildPlan(d, DAY);
    expect(plan.done).toBe(2);
    expect(doneOn(d, plan)).toBe(1);
  });

  it('never mixes a shaky look-alike into the session', () => {
    const [a, b, c] = due(3, s.id);
    const pairs = [{ id: 'p', topic_a: a.id, topic_b: b.id, created_at: '', updated_at: '' }];
    const plan = buildPlan(doc({ skills: [s], settings, pairs, topics: [a, b, c] }), DAY);
    expect(plan.focus.find((i) => i.topic.id === a.id)!.partner!.id).toBe(c.id);
    const held = plan.backlog[0];
    expect(held.reasons[0]).toContain('Held apart');
    expect(held.reasons.join(' ')).not.toContain('because .');
  });

  it('keeps a confusable pair off the same day once the first is rated', () => {
    const [a, b] = due(2, s.id);
    const pairs = [{ id: 'p', topic_a: a.id, topic_b: b.id, created_at: '', updated_at: '' }];
    const d = doc({ skills: [s], settings, pairs, topics: [{ ...a, due_on: '2026-08-10' }, b], reviews: [review(a.id, 'ok')] });
    expect(buildPlan(d, DAY).focus).toHaveLength(0);
  });
});

describe('homework', () => {
  it('counts everything due by tomorrow from the start, so a day never grows as it is done', () => {
    const list = (done_on: string | null) => [hw({ id: 'a', due_on: '2026-08-10', done_on }), hw({ id: 'b', due_on: '2026-08-10' }), hw({ id: 'c', due_on: '2026-08-12' })];
    const left = (d: ReturnType<typeof doc>) => stepsFor(d, buildPlan(d, DAY)).length;
    expect(left(doc({ skills: [skill({ homework: list(null) })] }))).toBe(2);
    expect(left(doc({ skills: [skill({ homework: list(DAY) })] }))).toBe(1);
  });

  it('joins the day three days out, nearest deadline first, ahead of topics', () => {
    const s = skill({ homework: [hw({ due_on: '2026-08-12', title: 'later' }), hw({ due_on: '2026-08-10', title: 'soon' })] });
    const d = doc({ skills: [s], topics: due(2, s.id) });
    const steps = stepsFor(d, buildPlan(d, DAY));
    expect(steps.map((x) => x.kind)).toEqual(['homework', 'topic', 'topic']);
    expect(homeworkFor(d, DAY)!.homework.title).toBe('soon');
    expect(homeworkFor(doc({ skills: [skill({ homework: [hw({ due_on: '2026-08-13' })] })] }), DAY)).toBeNull();
  });

  it('is one a day, unless the next is due by tomorrow', () => {
    const done = hw({ done_on: DAY });
    const d = (due_on: string) => doc({ skills: [skill({ homework: [done, hw({ due_on })] })] });
    expect(homeworkFor(d('2026-08-11'), DAY)).toBeNull();
    expect(homeworkFor(d('2026-08-10'), DAY)).not.toBeNull();
    expect(doneOn(d('2026-08-11'), buildPlan(d('2026-08-11'), DAY))).toBe(1);
  });

  it('stays out until tomorrow when put off, and survives being overdue', () => {
    const later = putOff(hw({ due_on: DAY }), DAY);
    const d = doc({ skills: [skill({ homework: [later] })] });
    expect(homeworkFor(d, DAY)).toBeNull();
    expect(homeworkFor(d, '2026-08-10')).not.toBeNull();
  });

  it('is silent for a paused or archived skill', () => {
    expect(homeworkFor(doc({ skills: [skill({ paused_at: 'x', homework: [hw()] })] }), DAY)).toBeNull();
    expect(homeworkFor(doc({ skills: [skill({ archived_at: 'x', homework: [hw()] })] }), DAY)).toBeNull();
  });

  it('still turns up after the skill\u2019s target date has passed', () => {
    expect(homeworkFor(doc({ skills: [skill({ target_date: '2026-08-01', homework: [hw()] })] }), DAY)).not.toBeNull();
  });

  it('forgets finished work after two weeks, never open work', () => {
    const list = [hw({ done_on: '2026-07-01' }), hw({ done_on: '2026-08-01' }), hw({ due_on: '2026-01-01' })];
    expect(pruneHomework(list, DAY)).toHaveLength(2);
  });
});

describe('repair', () => {
  it('follows two failures running, ignoring days it was pushed back', () => {
    const f1 = review('t', 'failed', '2026-08-05');
    const f2 = review('t', 'failed', '2026-08-06');
    expect(needsRepair(doc({ reviews: [f1] }), 't')).toBe(false);
    expect(needsRepair(doc({ reviews: [f2, f1, review('t', 'pushed', '2026-08-07')] }), 't')).toBe(true);
    expect(needsRepair(doc({ reviews: [f1, f2, review('t', 'hard', '2026-08-08')] }), 't')).toBe(false);
  });
});

describe('the Claude prompt', () => {
  it('names the topic and its partner, and gives nothing else away', () => {
    const s = skill({ level: 'HL' });
    const [a, b] = [topic({ skill_id: s.id, title: 'Vectors', sub_skill: 'Cross product' }), topic({ skill_id: s.id, title: 'Planes' })];
    const other = skill({ name: 'Spanish', genre: 'language' });
    const d = doc({ skills: [s, other], topics: [a, b, topic({ skill_id: other.id, title: 'Preterite' })] });
    const item = buildPlan(d, DAY).focus.find((i) => i.topic.id === a.id)!;
    const text = claudePrompt(item, false);
    expect(text).toContain('"Vectors" in Maths AA HL (HL)');
    expect(text).toContain('Cross product');
    expect(text).toContain('"Planes"');
    expect(text).not.toContain('Spanish');
    expect(text).not.toContain('2026');
    expect(claudePrompt(item, true)).toContain('wrong twice');
  });
});
