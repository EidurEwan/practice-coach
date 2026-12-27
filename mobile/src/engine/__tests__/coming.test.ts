import { strengthOf } from '../bands';
import { buildPlan } from '../plan';
import { coveredEarlier, newTopicDefaults } from '../schedule';
import { comingDays, oneMore } from '../session';
import { Homework } from '../types';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-09';
const hw = (over: Partial<Homework>): Homework => ({ id: 'h', title: 'Sheet 4', due_on: DAY, done_on: null, not_before: null, ...over });
const look = (d: ReturnType<typeof doc>) => {
  const { days, later } = comingDays(d, buildPlan(d, DAY));
  return { days: days.map((x) => [x.day, x.lines.map((l) => l.title)]), later };
};

describe('the coming days', () => {
  const s = skill({ id: 's' });

  test('list each day once, in order, and leave free days out', () => {
    const d = doc({
      skills: [s],
      topics: [
        topic({ id: 'c', skill_id: 's', title: 'C', due_on: '2026-08-12' }),
        topic({ id: 'a', skill_id: 's', title: 'A', due_on: '2026-08-05' }),
        topic({ id: 'b', skill_id: 's', title: 'B', due_on: '2026-08-12' }),
      ],
    });
    expect(look(d).days).toEqual([[DAY, ['A']], ['2026-08-12', ['C', 'B']]]);
  });

  test('count what lies past the two weeks instead of listing it', () => {
    const d = doc({ skills: [s], topics: [topic({ skill_id: 's', due_on: '2026-08-22', title: 'In' }), topic({ skill_id: 's', due_on: '2026-08-23' })] });
    expect(look(d)).toEqual({ days: [['2026-08-22', ['In']]], later: 1 });
  });

  test('show homework in the day it comes up and on its deadline', () => {
    const d = doc({ skills: [{ ...s, homework: [hw({ due_on: '2026-08-11' })] }] });
    expect(look(d).days).toEqual([[DAY, ['Sheet 4']], ['2026-08-11', ['Sheet 4 is due']]]);
  });

  test('never lose a deadline: a far one keeps its day, a missed second one stays today', () => {
    const d = doc({ skills: [{ ...s, homework: [hw({ due_on: '2026-10-01' }), hw({ id: 'x', title: 'X', due_on: '2026-08-07' }), hw({ id: 'y', title: 'Y', due_on: '2026-08-08' })] }] });
    expect(look(d).days).toEqual([[DAY, ['X', 'Y']], ['2026-10-01', ['Sheet 4 is due']]]);
  });

  test('leave out what is finished, paused or archived', () => {
    const d = doc({
      skills: [{ ...s, homework: [hw({ done_on: DAY })] }, skill({ id: 'p', paused_at: '2026-08-01T00:00:00.000Z' })],
      topics: [topic({ skill_id: 'p' }), topic({ skill_id: 's', archived_at: '2026-08-01T00:00:00.000Z' })],
    });
    expect(look(d).days).toEqual([]);
  });
});

test('one more reaches past everything already done, every time it is asked for', () => {
  const s = skill({ id: 's' });
  const d = doc({ skills: [s], topics: Array.from({ length: 12 }, (_, i) => topic({ id: `t${i}`, skill_id: 's' })) });
  d.settings.daily_capacity = 4;
  for (const done of [4, 5, 6]) {
    const rated = {
      ...d,
      topics: d.topics.map((x, i) => (i < done ? { ...x, due_on: '2026-08-20' } : x)),
      reviews: Array.from({ length: done }, (_, i) => ({ id: `r${i}`, topic_id: `t${i}`, rating: 'ok' as const, felt_shaky: false, rated_at: '2026-08-09T12:00:00.000Z', prev_interval: 1, next_interval: 2, updated_at: '' })),
    };
    const plan = buildPlan(rated, DAY);
    expect(plan.focus).toHaveLength(0);
    expect(buildPlan(rated, DAY, oneMore(plan)).focus).toHaveLength(1);
  }
});

test('five bands read as three', () => {
  expect([1, 5, 20, 60, 200].map(strengthOf)).toEqual([0, 1, 1, 2, 2]);
});

test('what was covered before setup starts coming back today, a few a day', () => {
  const due = [0, 3, 4, 8, 40].map((n) => newTopicDefaults('reasoning', false, coveredEarlier(n, 'reasoning', 1, 8, DAY), 1).due_on);
  expect(due).toEqual([DAY, DAY, '2026-08-10', '2026-08-11', '2026-08-11']);
});
