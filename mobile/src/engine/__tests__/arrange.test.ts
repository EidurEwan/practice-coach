import { futures, lastPractised, needsAttention } from '../analytics';
import { arrange, AWAY_DAYS, BACK_TOPICS, comesBackIn, isOff, nextOn, situationOn } from '../arrange';
import { addDays, Day, daysBetween, parseDay } from '../dates';
import { activeTopics, buildPlan, redistribute, targetOf } from '../plan';
import { applyRating } from '../schedule';
import { comingDays, homeworkFor, oneMore } from '../session';
import { DaysOff, Doc, Homework, LogEntry, Rating, Settings, Skill, Topic } from '../types';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-10'; // a Monday
const on = (n: number, from: Day = DAY) => addDays(from, n);
const noon = (day: Day) => parseDay(day).toISOString();

let n = 0;
/** A topic last practised `ago` days before `day` with a gap of `gap`, and the log that says so. */
type Seed = { t: Topic; log: LogEntry };
function studied(skillId: string, id: string, studiedOn: Day, gap: number, over: Partial<Topic> = {}): Seed {
  const at = noon(studiedOn);
  return {
    t: topic({ id, title: id, skill_id: skillId, interval_days: gap, due_on: addDays(studiedOn, gap), created_at: at, ...over }),
    log: { id: `log-${id}`, skill_id: skillId, topic_id: id, sub_skill: null, studied_on: studiedOn, flags: [], created_at: at, updated_at: at },
  };
}
/** Due `due` days from DAY, practised `gap` days before that. */
const due = (id: string, days: number, gap = 5, over: Partial<Topic> = {}) => studied('s', id, on(days - gap), gap, over);

function world(seeds: Seed[], settings: Partial<Settings> = {}, over: Partial<Skill> = {}): Doc {
  const d = doc({ skills: [skill({ id: 's', genre: 'conceptual', ...over })], topics: seeds.map((x) => x.t), log_entries: seeds.map((x) => x.log) });
  return { ...d, settings: { ...d.settings, ...settings } };
}

/** Something else done on `day`, so that it is not a day back. */
const active = (d: Doc, ...days: Day[]): Doc => ({
  ...d,
  log_entries: d.log_entries.concat(days.map((day) => ({ id: `a${++n}`, skill_id: 's', topic_id: null, sub_skill: null, studied_on: day, flags: [], created_at: noon(day), updated_at: noon(day) }))),
});

/** What the store's `rate` does. */
function rate(d: Doc, day: Day, id: string, rating: Rating = 'ok'): Doc {
  const t = d.topics.find((x) => x.id === id)!;
  const s = d.skills.find((x) => x.id === t.skill_id)!;
  const { plateau: _, weakened: __, ...o } = applyRating(t, s.genre, rating, day, s.calibration);
  const at = new Date(parseDay(day).getTime() + ++n).toISOString();
  return {
    ...d,
    topics: d.topics.map((x) => (x.id === id ? { ...t, ...o, last_reviewed_at: rating === 'pushed' ? t.last_reviewed_at : at } : x)),
    reviews: d.reviews.concat({ id: `r${n}`, topic_id: id, rating, felt_shaky: false, rated_at: at, prev_interval: t.interval_days, next_interval: o.interval_days, updated_at: at }),
  };
}

const at = (d: Doc, id: string) => d.topics.find((t) => t.id === id)!;
const dates = (d: Doc) => d.topics.map((t) => t.due_on);
const loads = (d: Doc) => dates(d).reduce<Record<Day, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
const twice = (d: Doc, day: Day) => {
  const once = arrange(d, day);
  expect(arrange(once, day)).toEqual(once);
  return once;
};

describe('nothing to arrange', () => {
  test('the document comes back as it was', () => {
    const d = active(world([due('a', 0), due('b', 3), due('c', -1)]), on(-1));
    expect(arrange(d, DAY)).toBe(d);
    expect(situationOn(d, DAY)).toEqual({ kind: 'normal' });
  });

  test('a topic that need not move is the same object, and the saved dates are untouched', () => {
    const d = world([due('a', 1), due('b', 40, 60)], { exam_date: on(20) });
    const before = JSON.stringify(d);
    const a = arrange(d, DAY);
    expect(at(a, 'a')).toBe(at(d, 'a'));
    expect(at(a, 'b')).not.toBe(at(d, 'b'));
    expect(JSON.stringify(d)).toBe(before);
  });

  test('taking the reason away puts an arranged document back', () => {
    const d = world([due('b', 40, 60)], { exam_date: on(20) });
    const a = arrange(d, DAY);
    expect(arrange(a, DAY)).toBe(a);
    expect(arrange({ ...a, settings: { ...a.settings, exam_date: null } }, DAY).topics).toEqual(d.topics);
    expect(arrange({ ...a, skills: a.skills.map((s) => ({ ...s, paused_at: noon(DAY) })) }, DAY).topics).toEqual(d.topics);
  });
});

describe('before an exam', () => {
  const EXAM = on(30);

  test('what would come after it comes once more in the last seven study days, spread out', () => {
    const d = world(Array.from({ length: 7 }, (_, i) => due(`t${i}`, 60, 60)), { exam_date: EXAM });
    const a = twice(d, DAY);
    expect(dates(a).sort()).toEqual([-7, -6, -5, -4, -3, -2, -1].map((x) => on(x, EXAM)));
    expect(at(a, 't0')).toMatchObject({ due_on: on(-1, EXAM), arranged: { from: on(60), why: 'exam' } });
  });

  test('on the exam day itself is too late, the day before is not', () => {
    const a = arrange(world([due('late', 30, 30), due('fine', 29, 30)], { exam_date: EXAM }), DAY);
    expect(at(a, 'late').due_on < EXAM).toBe(true);
    expect(at(a, 'fine').arranged).toBeUndefined();
  });

  test('not when it is not in the exam, or was practised in the last fourteen days', () => {
    const exam_date = on(10);
    const d = world([due('zero', 40, 60, { exam_weight: 0 }), due('fresh', 40, 43), due('edge', 40, 44), due('old', 40, 45)], { exam_date });
    const a = twice(d, DAY);
    expect(d.topics.map((t) => !!at(a, t.id).arranged)).toEqual([false, false, false, true]);
  });

  test('the most important get the room: weight first, then the shorter gap', () => {
    const d = world(
      [due('long', 90, 90), due('short', 90, 80), ...Array.from({ length: 13 }, (_, i) => due(`w${i}`, 90, 90, { exam_weight: 2 }))],
      { exam_date: EXAM, daily_capacity: 1 },
    );
    const a = twice(d, DAY);
    expect(at(a, 'long').arranged).toBeUndefined();
    expect(at(a, 'short').due_on).toBe(on(-14, EXAM));
    expect(Object.values(loads(a)).every((x) => x === 1)).toBe(true);
  });

  test('it grows past seven days only when they are full, and dates that stand keep their room', () => {
    const own = Array.from({ length: 7 }, (_, i) => studied('s', `own${i}`, DAY, 23 + i));
    const d = world([...own, due('x', 90, 90)], { exam_date: EXAM, daily_capacity: 1 });
    const a = twice(d, DAY);
    expect(at(a, 'x').due_on).toBe(on(-8, EXAM));
    expect(own.every((o) => !at(a, o.t.id).arranged)).toBe(true);
  });

  test('inside the stretch it uses the days that remain, today among them', () => {
    const d = active(world(Array.from({ length: 6 }, (_, i) => due(`t${i}`, 60, 90)), { exam_date: on(2) }), on(-1));
    expect(loads(twice(d, DAY))).toEqual({ [DAY]: 3, [on(1)]: 3 });
  });

  test('nothing on the exam day or after it, and a finished season stays finished', () => {
    for (const exam of [DAY, on(-3)]) {
      const d = active(world([due('a', 9, 40)], { exam_date: exam }), on(-1));
      expect(arrange(d, DAY)).toBe(d);
      const own = active(world([due('a', 9, 40)], {}, { target_date: exam }), on(-1));
      expect(arrange(own, DAY)).toBe(own);
    }
  });

  test('a subject’s own exam comes before the one in Settings', () => {
    const a = arrange(world([due('a', 90, 90)], { exam_date: on(60) }, { target_date: EXAM }), DAY);
    expect(at(a, 'a').due_on).toBe(on(-1, EXAM));
  });

  test('days off before it move the last study day back', () => {
    const days_off = [{ from: on(-5, EXAM), to: on(-1, EXAM) }];
    const d = world([due('a', 90, 90), due('in', 27, 27)], { exam_date: EXAM, days_off });
    const a = twice(d, DAY);
    expect(at(a, 'a').due_on <= on(-6, EXAM)).toBe(true);
    expect(at(a, 'in')).toMatchObject({ arranged: { why: 'exam' } });
    expect(at(a, 'in').due_on <= on(-6, EXAM)).toBe(true);
  });

  test('works across a year', () => {
    const d = world([studied('s', 'a', '2026-12-20', 60)], { exam_date: '2027-01-03', days_off: [{ from: '2026-12-31', to: '2027-01-02' }] });
    expect(at(twice(d, '2026-12-28'), 'a').arranged).toBeUndefined();
    const older = world([studied('s', 'a', '2026-12-10', 60)], d.settings);
    expect(at(twice(older, '2026-12-28'), 'a').due_on).toBe('2026-12-30');
  });
});

describe('days off', () => {
  const off = (from: number, to: number): DaysOff => ({ from: on(from), to: on(to) });

  test('a review set for one goes to the closest free day, before on a tie', () => {
    const days_off = [off(3, 5)];
    expect(at(arrange(world([due('mid', 4, 20)], { days_off }), DAY), 'mid')).toMatchObject({ due_on: on(2), arranged: { from: on(4), why: 'off' } });
    const a = twice(world([due('early', 3), due('mid', 4, 20), due('late', 5, 9)], { days_off }), DAY);
    expect(['early', 'mid', 'late'].map((id) => at(a, id).due_on)).toEqual([on(2), on(6), on(7)]);
  });

  test('touching and overlapping ones are one break', () => {
    const d = world([due('a', 5, 1)], { days_off: [off(6, 8), off(3, 5), off(4, 6)] });
    expect(nextOn(d, on(3))).toBe(on(9));
    // Practised the day before it, inside the break: only after is left.
    expect(at(twice(d, DAY), 'a').due_on).toBe(on(9));
  });

  test('never before today or on the day it was last practised', () => {
    const d = world([due('a', 1, 1)], { days_off: [off(1, 2)] });
    expect(at(twice(d, DAY), 'a').due_on).toBe(on(3));
  });

  test('when everything near is full it takes the emptiest day after', () => {
    const full = Array.from({ length: 8 }, (_, i) => due(`n${i}`, i < 1 ? 0 : i + 1));
    const d = active(world([...full, due('extra', 6, 9), due('a', 1, 9)], { daily_capacity: 1, days_off: [off(1, 1)] }), on(-1));
    expect(at(twice(d, DAY), 'a').due_on).toBe(on(2));
  });

  test('nothing is due on one, not even what was late, and it waits until after', () => {
    const d = active(world([due('late', -1), due('today', 0), due('next', 1)], { days_off: [off(0, 2)] }), on(-1));
    const a = twice(d, DAY);
    expect(situationOn(a, DAY)).toEqual({ kind: 'off', until: on(3) });
    expect(at(a, 'late')).toMatchObject({ due_on: on(3), arranged: { why: 'off' } });
    expect(dates(a).every((x) => x > on(2))).toBe(true);
    for (const p of [buildPlan(a, DAY), buildPlan(d, DAY)]) expect([p.due.length, p.focus.length, p.backlog.length]).toEqual([0, 0, 0]);
  });

  test('someone who practises anyway gets the next ones, one at a time', () => {
    let d = active(world([due('late', -1), due('b', 6), due('c', 9)], { days_off: [off(0, 2)] }), on(-1));
    const got: string[] = [];
    for (let i = 0; i < 3; i++) {
      const a = arrange(d, DAY);
      const extra = oneMore(buildPlan(a, DAY));
      const focus = buildPlan(a, DAY, extra).focus;
      expect(focus).toHaveLength(1);
      expect(focus[0].reasons[0]).toBe('You asked for more, and this one comes up next.');
      got.push(focus[0].topic.id);
      d = rate(d, DAY, got[i]);
      expect(buildPlan(arrange(d, DAY), DAY, extra).focus).toHaveLength(0);
    }
    expect(got).toEqual(['late', 'b', 'c']);
    expect(buildPlan(arrange(active(world([due('x', 5), due('y', 6)], { days_off: [off(0, 2)] }), on(-1)), DAY), DAY, 2).focus).toHaveLength(2);
  });

  test('afterwards it is spread over the seven days that follow, and is not late until they are over', () => {
    const d = active(world(Array.from({ length: 14 }, (_, i) => due(`t${i}`, 1 + (i % 3), 10)), { days_off: [off(1, 3)] }), DAY);
    const back = twice(d, on(4));
    expect(situationOn(back, on(4)).kind).toBe('normal');
    expect(loads(back)).toEqual(Object.fromEntries([4, 5, 6, 7, 8, 9, 10].map((x) => [on(x), 2])));
    expect(buildPlan(back, on(4)).due.every((i) => !i.flags.includes('overdue'))).toBe(true);
    expect(buildPlan(back, on(4)).due[0].reasons[0]).toBe('It was set for a day off, so it comes now.');
    const kept = active(d, ...[4, 5, 6, 7, 8, 9, 10].map((x) => on(x)));
    expect(dates(arrange(kept, on(10))).every((x) => x === on(10))).toBe(true);
    expect(buildPlan(arrange(kept, on(11)), on(11)).due.every((i) => i.flag === 'overdue')).toBe(true);
  });

  test('recall is counted from the date it was given', () => {
    const a = arrange(world([due('a', 4, 20)], { days_off: [off(3, 5)] }), DAY);
    expect(lastPractised(at(a, 'a'))).toBe(on(-16));
  });

  test('moving the overflow steps over them', () => {
    const d = active(world([due('a', 0), due('b', 0)], { daily_capacity: 1, days_off: [off(1, 2)] }), on(-1));
    expect(redistribute(arrange(d, DAY), DAY)).toEqual([{ id: 'b', due_on: on(3) }]);
  });
});

describe('homework and days off', () => {
  const hw = (over: Partial<Homework>): Homework => ({ id: `h${++n}`, title: 'Essay', due_on: DAY, done_on: null, not_before: null, ...over });
  const days_off = [{ from: on(4), to: on(8) }];

  test('work due during a break comes up three days before it, and none on a day off', () => {
    const d = world([], { days_off }, { homework: [hw({ due_on: on(7) })] });
    expect([-1, 0, 3, 4, 7, 9].map((x) => !!homeworkFor(d, on(x)))).toEqual([false, true, true, false, false, true]);
  });

  test('the plan has one entry for the break, with deadlines still on their days', () => {
    const d = active(world([due('a', 5)], { days_off }, { homework: [hw({ due_on: on(7) }), hw({ due_on: on(4), title: 'Lab' })] }), on(-1));
    const a = arrange(d, DAY);
    const { days } = comingDays(a, buildPlan(a, DAY));
    expect(days.filter((x) => x.off).map((x) => [x.day, x.off])).toEqual([[on(4), on(8)]]);
    expect(days.find((x) => x.day === on(4))!.lines.map((l) => l.title)).toEqual(['Lab is due']);
    expect(days.find((x) => x.day === on(7))!.lines.map((l) => l.title)).toEqual(['Essay is due']);
  });

  test('one that has begun stands at today, and late work waits until after it', () => {
    const d = arrange(world([due('a', 5)], { days_off }, { homework: [hw({ due_on: on(3) })] }), on(6));
    const { days } = comingDays(d, buildPlan(d, on(6)));
    expect(days[0]).toEqual({ day: on(6), off: on(8), lines: [] });
    expect(days[1].day).toBe(on(9));
    expect(days[1].lines.map((l) => l.title)).toEqual(expect.arrayContaining(['Essay was due', 'a']));
  });
});

describe('welcome back', () => {
  const pile = (count: number, over: Partial<Settings> = {}) =>
    active(world(Array.from({ length: count }, (_, i) => due(`t${i}`, -3 + (i % 3), 10)), over), on(-4));

  test('takes three missed days with something waiting', () => {
    expect(situationOn(pile(5), on(-1))).toEqual({ kind: 'normal' });
    expect(situationOn(pile(5), DAY)).toEqual({ kind: 'back', away: AWAY_DAYS });
    // Everything set for today: nothing was waiting.
    expect(situationOn(active(world([due('a', 0, 10)]), on(-4)), DAY).kind).toBe('normal');
  });

  test('days off do not count as missed', () => {
    const days_off = [{ from: on(-3), to: on(-2) }];
    expect(situationOn(pile(5, { days_off }), DAY).kind).toBe('normal');
    expect(situationOn(pile(5, { days_off }), on(2))).toEqual({ kind: 'back', away: 3 });
  });

  test('homework finished counts as being there', () => {
    const d = pile(5);
    const h: Homework = { id: 'h', title: 'H', due_on: on(-1), done_on: on(-1), not_before: null };
    expect(situationOn({ ...d, skills: d.skills.map((s) => ({ ...s, homework: [h] })) }, DAY).kind).toBe('normal');
  });

  test('someone who has just added topics never gets one', () => {
    const fresh = world([due('a', -2)]);
    const d = { ...fresh, topics: fresh.topics.map((t) => ({ ...t, created_at: noon(DAY) })), log_entries: fresh.log_entries.map((e) => ({ ...e, created_at: noon(DAY) })) };
    expect(situationOn(d, DAY).kind).toBe('normal');
    // Added after a while away, with an older date: it was not waiting.
    const old = active(d, on(-8));
    expect(situationOn(old, DAY).kind).toBe('normal');
  });

  test('the first day holds three, the longest wait first, and the rest is spread and not late', () => {
    const a = twice(pile(17), DAY);
    const plan = buildPlan(a, DAY);
    expect(plan.capacity).toBe(BACK_TOPICS);
    expect(plan.focus.map((i) => i.topic.arranged!.from)).toEqual([on(-3), on(-3), on(-3)]);
    expect(plan.backlog).toHaveLength(0);
    expect(plan.focus[0].flags).not.toContain('overdue');
    expect(plan.focus[0].reasons[0]).toBe('You were away, so it waited until today.');
    expect(needsAttention(a, DAY, 20).every((x) => !x.why.includes('overdue'))).toBe(true);
    expect(loads(a)).toEqual({ [DAY]: 3, ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((x) => [on(x), 2])) });
  });

  test('it goes past seven days when they are full', () => {
    const a = twice(pile(33, { daily_capacity: 4 }), DAY);
    expect(Object.values(loads(a)).every((x) => x <= 4)).toBe(true);
    expect(loads(a)[on(8)]).toBe(2);
  });

  test('stays one all day, one more still works, and nothing floods in the day after', () => {
    let d = pile(17);
    for (let i = 0; i < 3; i++) {
      const plan = buildPlan(arrange(d, DAY), DAY);
      expect(plan.focus).toHaveLength(3 - i);
      d = rate(d, DAY, plan.focus[0].topic.id);
      expect(situationOn(d, DAY).kind).toBe('back');
    }
    const plan = buildPlan(arrange(d, DAY), DAY);
    expect(plan.focus).toHaveLength(0);
    const more = buildPlan(arrange(d, DAY), DAY, oneMore(plan)).focus;
    expect(more).toHaveLength(1);
    d = rate(d, DAY, more[0].topic.id);
    expect(buildPlan(arrange(d, DAY), DAY, oneMore(plan)).focus).toHaveLength(0);

    const next = twice(d, on(1));
    expect(situationOn(next, on(1)).kind).toBe('normal');
    const due1 = buildPlan(next, on(1)).due;
    expect(due1.length).toBeLessThanOrEqual(4);
    expect(due1.every((i) => i.flag !== 'overdue')).toBe(true);
  });

  test('gone again, and it is a day back again', () => {
    const d = rate(pile(9), DAY, 't0');
    expect(situationOn(d, on(3)).kind).toBe('normal');
    expect(situationOn(d, on(4))).toEqual({ kind: 'back', away: 3 });
  });

  test('back after a break and some more: three first, the rest on days that are not off', () => {
    const days_off = [{ from: on(-6), to: on(-4) }, { from: on(2), to: on(3) }];
    const d = active(world(Array.from({ length: 12 }, (_, i) => due(`t${i}`, -6 + (i % 5), 10)), { days_off }), on(-7));
    const a = twice(d, DAY);
    expect(situationOn(a, DAY)).toEqual({ kind: 'back', away: 3 });
    expect(loads(a)[DAY]).toBe(3);
    expect(a.topics.every((t) => !isOff(a, t.due_on))).toBe(true);
  });
});

describe('the three together', () => {
  test('what waited lands before the exam, and off days stay free', () => {
    const exam_date = on(6);
    const days_off = [{ from: on(3), to: on(4) }];
    const seeds = [...Array.from({ length: 9 }, (_, i) => due(`t${i}`, -3 + (i % 3), 20)), ...Array.from({ length: 4 }, (_, i) => due(`far${i}`, 50, 90))];
    const d = active(world(seeds, { exam_date, days_off }), on(-4));
    const a = twice(d, DAY);
    expect(a.topics.every((t) => t.due_on < exam_date && !isOff(a, t.due_on))).toBe(true);
    expect(loads(a)[DAY]).toBe(3);
    expect(Object.values(loads(a)).every((x) => x <= a.settings.daily_capacity)).toBe(true);
  });

  test('the reason for an exam review is given once', () => {
    const d = active(world([due('a', 50, 90)], { exam_date: on(1) }), on(-1));
    const text = buildPlan(arrange(d, DAY), DAY).focus[0].reasons.join(' ');
    expect(text).toContain('The exam is on Tue 11 Aug, so it comes round once more before then.');
    expect(text.match(/The exam is on/g)).toHaveLength(1);
  });
});

describe('the plan near an exam', () => {
  test('what counts for more goes first among equals, before days late', () => {
    const d = active(world([due('a', -5, 30), due('b', -1, 30, { exam_weight: 2 }), due('zero', -9, 30, { exam_weight: 0 }), due('later', 0, 30, { exam_weight: 2 })], { exam_date: on(40), pre_deadline_days: 60 }), on(-1));
    const plan = buildPlan(d, DAY);
    expect(plan.due.map((i) => i.topic.id)).toEqual(['b', 'a', 'zero', 'later']);
    expect(plan.due.map((i) => i.flags.includes('deadline'))).toEqual([true, true, false, true]);
    expect(buildPlan({ ...d, settings: { ...d.settings, exam_date: null } }, DAY).due.map((i) => i.topic.id)).toEqual(['zero', 'a', 'b', 'later']);
  });

  test('the forecast has the review before the exam in it', () => {
    const d = world([due('a', 60, 90, { last_reviewed_at: noon(on(-30)) })], { exam_date: on(30) });
    const run = (x: Doc) => futures(x, x.topics[0], x.skills[0], DAY, [on(30)])[0];
    expect(run(d).keep.recall!).toBeGreaterThan(run(d).stop.recall!);
    expect(run(arrange(d, DAY)).keep.recall!).toBeGreaterThan(run(d).stop.recall!);
    const zero = { ...d, topics: d.topics.map((t) => ({ ...t, exam_weight: 0 })) };
    expect(run(zero).keep).toEqual(run(zero).stop);
  });
});

/** A repeatable stand-in for chance. */
function dice(seed: number) {
  let x = seed;
  return (below: number) => {
    x = (x * 48271) % 2147483647;
    return x % below;
  };
}

function randomWorld(seed: number): Doc {
  const roll = dice(seed);
  const examIn = 8 + roll(25);
  const seeds = Array.from({ length: 20 + roll(40) }, (_, i) => {
    const gap = 1 + roll(60);
    return studied(i % 3 ? 's' : 'other', `t${i}`, on(-1 - roll(gap + 6)), gap, { exam_weight: roll(3), repetition: roll(5) });
  });
  const from = 1 + roll(12);
  const d = world(seeds, { exam_date: roll(2) ? on(examIn) : null, daily_capacity: 4 + roll(5), days_off: roll(3) ? [{ from: on(from), to: on(from + roll(6)) }] : [] });
  return { ...d, skills: [...d.skills, skill({ id: 'other', genre: 'reasoning', target_date: roll(2) ? on(examIn + 4) : null })] };
}

describe('living through it', () => {
  test('days run one rating at a time: nothing joins today, nothing is lost, no day overfills', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed * 77);
      let d = randomWorld(seed);
      const skipFrom = 3 + roll(10);
      const skipped = seed % 2 ? 3 + roll(3) : 0;

      for (let i = 0; i < 24; i++) {
        const day = on(i);
        if (i >= skipFrom && i < skipFrom + skipped) continue;
        const start = twice(d, day);
        const today = new Set(buildPlan(start, day).due.map((x) => x.topic.id));
        const situation = situationOn(d, day);
        if (situation.kind === 'off') expect(today.size).toBe(0);

        for (let guard = 0; ; guard++) {
          expect(guard).toBeLessThan(80);
          const a = twice(d, day);
          expect(a.topics).toHaveLength(d.topics.length);
          expect(situationOn(a, day)).toEqual(situation);
          const live = activeTopics(a, day);
          for (const t of live) {
            expect(isOff(a, t.due_on)).toBe(false);
            if (t.due_on <= day) expect(today.has(t.id)).toBe(true);
          }
          // Only dates that stood, or what had to fit before an exam or after a break, may go over.
          const count = new Map<Day, Topic[]>();
          for (const t of live) if (t.due_on > day) count.set(t.due_on, (count.get(t.due_on) ?? []).concat(t));
          for (const [, on_] of count) {
            const stood = on_.filter((t) => !t.arranged).length;
            if (on_.some((t) => t.arranged?.why === 'exam')) expect(on_.length).toBeLessThanOrEqual(Math.max(d.settings.daily_capacity, stood));
          }

          const plan = buildPlan(a, day);
          if (situation.kind === 'back') expect(plan.capacity).toBeLessThanOrEqual(BACK_TOPICS);
          const next = plan.focus[0];
          if (!next) break;
          const rating: Rating = roll(10) ? 'ok' : (['hard', 'failed', 'pushed'] as const)[roll(3)];
          const usual = applyRating(next.topic, next.skill.genre, rating, day, next.skill.calibration).interval_days;
          const promised = comesBackIn(guard % 2 ? a : d, day, next.topic.id, rating, usual);
          d = rate(d, day, next.topic.id, rating);
          expect(daysBetween(day, at(arrange(d, day), next.topic.id).due_on)).toBe(promised);
        }
      }
    }
  });

  test('every topic that counts is practised in the last fourteen days when there is room', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const roll = dice(seed * 31);
      const EXAM = on(16 + roll(8));
      const off = roll(2) ? [{ from: on(-6, EXAM), to: on(-5, EXAM) }] : [];
      let d = active(world(
        Array.from({ length: 24 }, (_, i) => {
          const gap = 10 + roll(80);
          return studied('s', `t${i}`, on(-1 - roll(gap)), gap, { exam_weight: 1 + roll(2), repetition: 3 });
        }),
        { exam_date: EXAM, days_off: off, daily_capacity: 8 },
      ), on(-1));
      for (let day = DAY; day < EXAM; day = addDays(day, 1)) {
        for (;;) {
          const next = buildPlan(arrange(d, day), day).focus[0];
          if (!next) break;
          d = rate(d, day, next.topic.id);
        }
      }
      expect(targetOf(d, d.skills[0])).toBe(EXAM);
      for (const t of d.topics) expect(daysBetween(lastPractised(t), EXAM)).toBeLessThanOrEqual(14);
    }
  });

  test('a day with an extra one done does not grow either', () => {
    let d = active(world(Array.from({ length: 12 }, (_, i) => due(`t${i}`, 60, 90)), { exam_date: on(4), daily_capacity: 3 }), on(-1));
    const held = buildPlan(arrange(d, DAY), DAY).due.map((i) => i.topic.id);
    d = rate(d, DAY, d.topics.find((t) => !held.includes(t.id))!.id);
    expect(buildPlan(arrange(d, DAY), DAY).due.map((i) => i.topic.id)).toEqual(held);
  });
});

test('a long history stays quick', () => {
  const big = (size: number): Doc => {
    const roll = dice(9);
    const seeds = Array.from({ length: size }, (_, i) => studied('s', `t${i}`, on(-5 - roll(40)), 1 + roll(90)));
    const d = world(seeds, { exam_date: on(20), days_off: [{ from: on(5), to: on(9) }] });
    const reviews = Array.from({ length: size * 10 }, (_, i) => {
      const when = noon(on(-(i % 400) - 5));
      return { id: `r${i}`, topic_id: `t${i % size}`, rating: 'ok' as const, felt_shaky: false, rated_at: when, prev_interval: 3, next_interval: 5, updated_at: when };
    });
    return { ...d, reviews };
  };
  const time = (d: Doc) => {
    for (let i = 0; i < 5; i++) arrange(d, DAY);
    const runs = Array.from({ length: 9 }, () => {
      const t0 = performance.now();
      arrange(d, DAY);
      return performance.now() - t0;
    });
    return runs.sort((a, b) => a - b)[4];
  };
  const [small, large] = [time(big(300)), time(big(3000))];
  expect(small).toBeLessThan(60);
  // Ten times the topics. Quadratic work would take a hundred times as long.
  expect(large).toBeLessThan(Math.max(small, 1) * 40);
});
