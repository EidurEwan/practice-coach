import * as act from '../../store/actions';
import { normaliseDoc } from '../../store/format';
import { arrange } from '../arrange';
import { checkMessage, ENDING, markExamMessage, pastExamMessage, readExam, readWork, writeExamMessage } from '../claude';
import { addDays, Day } from '../dates';
import { isLight, practiceDays, practiceToday, ratingFor, weighed } from '../exams';
import { beforeDay, mistakesToday, MOST_MISTAKES, noted, practised, restored } from '../mistakes';
import { buildPlan } from '../plan';
import { unfinished } from '../resetDay';
import { claudePrompt, comingDays, doneOn, stepLine, stepsFor } from '../session';
import { Doc, Mistake } from '../types';
import { doc, skill, topic } from './factory';

const DAY = '2026-08-12';
const AT = new Date(2026, 7, 12, 10).toISOString();
const on = (n: number) => addDays(DAY, n);
const s = skill({ id: 's', name: 'Maths' });
const due = (id: string, over = {}) => topic({ id, skill_id: 's', title: `Topic ${id}`, due_on: DAY, ...over });
const mistake = (over: Partial<Mistake> = {}): Mistake => ({ id: 'm', text: 'Lost a sign', made_on: on(-4), times: 1, clean: 0, due_on: on(-1), done_on: null, fixed_on: null, before: null, ...over });
const kinds = (d: Doc, day: Day = DAY) => stepsFor(d, buildPlan(d, day)).map((x) => `${x.kind} ${stepLine(x).key}`);

describe('a short day', () => {
  const short = { ...doc().settings, short_on: DAY };
  const topics = ['a', 'b', 'c', 'd', 'e'].map((id) => due(id));

  test('keeps the first two, and only for that day', () => {
    const d = doc({ skills: [s], topics, settings: short });
    expect(kinds(d)).toEqual(kinds({ ...d, settings: { ...short, short_on: null } }).slice(0, 2));
    const studied = ['a', 'b'].reduce((x, id) => act.rate(x, id, 'ok', DAY, DAY, AT)!.doc, d);
    expect(kinds(studied)).toEqual([]);
    expect(kinds(studied, on(1)).sort()).toEqual(expect.arrayContaining(['topic c', 'topic d', 'topic e']));
  });
  test('ends after two, counting what was done before it was asked for', () => {
    let d: Doc = doc({ skills: [s], topics });
    d = act.rate(d, 'a', 'ok', DAY, DAY, AT)!.doc;
    d = act.editSettings(d, { short_on: DAY }, AT);
    expect(kinds(d)).toHaveLength(1);
    d = act.rate(d, 'b', 'ok', DAY, DAY, AT)!.doc;
    expect(kinds(d)).toEqual([]);
    expect(buildPlan(d, DAY, 1).focus).toHaveLength(1);
  });
  test('keeps homework due tomorrow and lets the rest wait', () => {
    const hw = (id: string, n: number) => ({ id, title: id, due_on: on(n), done_on: null, not_before: null });
    const d = doc({ skills: [{ ...s, homework: [hw('soon', 1)] }, skill({ id: 'z', homework: [hw('wait', 3)] })], topics, settings: short });
    expect(kinds(d).filter((k) => k.startsWith('homework'))).toEqual(['homework soon']);
    expect(kinds({ ...d, skills: [d.skills[1]] })).toEqual([]);
  });
  test('has no mistakes to fix, and Plan lists what is left on the next study day', () => {
    const off = [{ from: on(1), to: on(1) }];
    const d = arrange(doc({ skills: [s], topics: [...topics, due('x', { due_on: on(20), mistakes: [mistake()] })], settings: { ...short, days_off: off } }), DAY);
    expect(kinds(d).some((k) => k.startsWith('mistake'))).toBe(false);
    const days = comingDays(d, buildPlan(d, DAY)).days;
    expect(days.find((x) => x.day === DAY)!.lines).toHaveLength(2);
    expect(days.find((x) => x.day === on(2))!.lines).toHaveLength(3);
  });
});

describe('mistakes', () => {
  test('the same words count as the same mistake, made again', () => {
    let l = noted([], '  Lost a   sign ', DAY, '1');
    expect(l).toMatchObject([{ text: 'Lost a sign', times: 1, due_on: on(2) }]);
    l = noted(l, 'lost a sign.', on(3), '2');
    expect(l).toMatchObject([{ id: '1', times: 2, due_on: on(5) }]);
    expect(noted(l, '   ', DAY, '3')).toBe(l);
  });
  test('a full list drops a fixed one before the oldest', () => {
    let l: Mistake[] = Array.from({ length: MOST_MISTAKES }, (_, i) => mistake({ id: `m${i}`, text: `t${i}`, fixed_on: i === 3 ? DAY : null }));
    l = noted(l, 'new', DAY, 'n');
    expect(l).toHaveLength(MOST_MISTAKES);
    expect(l.map((m) => m.id)).toEqual(expect.arrayContaining(['m0', 'n']));
    expect(l.some((m) => m.id === 'm3')).toBe(false);
  });
  test('stays away twice and is fixed, and happening again starts it over', () => {
    let l = practised([mistake()], 'm', false, DAY);
    expect(l[0]).toMatchObject({ clean: 1, fixed_on: null, due_on: on(5) });
    l = practised(l, 'm', false, on(5));
    expect(l[0].fixed_on).toBe(on(5));
    l = practised(l, 'm', true, on(9));
    expect(l[0]).toMatchObject({ clean: 0, times: 2, fixed_on: null, due_on: on(11) });
  });
  test('a day is taken back whole, and one tap too', () => {
    const was = mistake({ times: 2, clean: 1 });
    const l = noted(practised(practised([was], 'm', false, DAY), 'm', true, DAY), 'Another', DAY, 'n');
    expect(beforeDay(l, DAY)).toEqual([was]);
    expect(restored(practised([was], 'm', true, DAY)[0], DAY)).toEqual(was);
    const same = [was];
    expect(beforeDay(same, DAY)).toBe(same);
  });

  const away = (id: string, list: Mistake[], over = {}) => due(id, { due_on: on(20), mistakes: list, ...over });
  test('one a day, after the topics, and another does not follow it', () => {
    let d = doc({ skills: [s], topics: [due('a'), away('x', [mistake()]), away('y', [mistake({ id: 'often', times: 3 })])] });
    expect(kinds(d)).toEqual(['topic a', 'mistake often']);
    d = act.practiseMistake(d, 'y', 'often', false, DAY, AT);
    expect(kinds(d)).toEqual(['topic a']);
    expect(doneOn(d, buildPlan(d, DAY))).toBe(1);
  });
  test('not on its own when its topic is in the day, or was', () => {
    let d = doc({ skills: [s], topics: [due('a', { mistakes: [mistake()] })] });
    expect(kinds(d)).toEqual(['topic a']);
    d = act.rate(d, 'a', 'ok', DAY, DAY, AT)!.doc;
    expect(kinds(d)).toEqual([]);
  });
  test('before an exam two a day, and one that kept happening is looked at again', () => {
    const near = { ...s, target_date: on(9) };
    const old = mistake({ id: 'old', times: 3, made_on: on(-40), done_on: on(-20), fixed_on: on(-20) });
    const d = doc({ skills: [near], topics: [away('x', [old, mistake({ id: 'b' }), mistake({ id: 'c' })])] });
    expect(kinds(d)).toEqual(['mistake old', 'mistake b']);
    expect(kinds({ ...d, skills: [s] })).toEqual(['mistake b']);
    expect(kinds(act.practiseMistake(d, 'x', 'old', false, DAY, AT))).toEqual(['mistake b']);
  });
  test('none on a day off, from a paused subject or after the exam', () => {
    const d = doc({ skills: [s], topics: [away('x', [mistake()])] });
    expect(kinds(d)).toEqual(['mistake m']);
    expect(kinds({ ...d, settings: { ...d.settings, days_off: [{ from: DAY, to: DAY }] } })).toEqual([]);
    expect(kinds({ ...d, skills: [{ ...s, paused_at: AT }] })).toEqual([]);
    expect(kinds({ ...d, skills: [{ ...s, target_date: on(-1) }] })).toEqual([]);
  });
  test('an undone rating takes the mistake noted with it', () => {
    const d = doc({ skills: [s], topics: [due('a', { mistakes: [mistake()] })] });
    const r = act.rate(d, 'a', 'failed', DAY, DAY, AT)!;
    const n = act.noteMistakes(r.doc, 'a', ['New one', 'lost a sign'], DAY, AT);
    expect(n.topics[0].mistakes).toHaveLength(2);
    expect(act.takeBack(n, r.before, r.review.id, AT).topics[0].mistakes).toEqual([mistake()]);
    for (const started of [new Map([['a', r.before]]), undefined]) expect(unfinished(n, DAY, AT, started).topics[0].mistakes).toEqual([mistake()]);
  });
});

describe('exam mode', () => {
  const exam = (n: number, over = {}) => skill({ id: 's', name: 'Maths', target_date: on(n), past_exams: [{ id: 'e', name: '2025' }], ...over });
  const days = (n: number, over = {}, settings = {}) => {
    const k = exam(n, over);
    return practiceDays(doc({ skills: [k], settings: { ...doc().settings, ...settings } }), k, DAY);
  };

  test('two practice exams, ten and four days before', () => {
    expect(days(20)).toEqual([on(10), on(16)]);
    expect(days(10)).toEqual([DAY, on(6)]);
  });
  test('around days off, short days and "not today"', () => {
    expect(days(10, {}, { days_off: [{ from: DAY, to: on(1) }] })).toEqual([on(2), on(6)]);
    expect(days(10, {}, { short_on: DAY })[0]).toBe(on(1));
    expect(days(10, { exam_not_before: on(1) })[0]).toBe(on(1));
  });
  test('never the day before, never without a past exam, never two close together', () => {
    expect(days(1)).toEqual([]);
    expect(days(0)).toEqual([]);
    expect(days(3)).toEqual([DAY]);
    expect(days(4, { practice_exams: [on(-1)] })).toEqual([on(2)]);
    expect(days(10, { past_exams: [] })).toEqual([]);
    expect(days(4, { practice_exams: [on(-6), on(-3)] })).toEqual([]);
  });
  test('one from last season does not count', () => expect(days(10, { practice_exams: [on(-200)] })).toHaveLength(2));

  const topics = ['a', 'b', 'c', 'd'].map((id) => due(id));
  test('the day holds it and little else, before and after', () => {
    const d = doc({ skills: [exam(10)], topics });
    expect(kinds(d)[0]).toBe('exam s-practice');
    expect(kinds(d)).toHaveLength(3);
    const after = act.finishPractice(d, 's', [], DAY, AT).doc;
    expect(isLight(after, DAY)).toBe(true);
    expect(kinds(after)).toHaveLength(2);
    expect(doneOn(after, buildPlan(after, DAY))).toBe(1);
  });
  test('two subjects do not both have one on the same day', () => {
    const other = { ...exam(9), id: 'z' };
    const d = doc({ skills: [exam(10), other], topics: [...topics, topic({ skill_id: 'z' })] });
    expect(practiceToday(d, DAY)!.skill.id).toBe('z');
    expect(practiceToday(act.finishPractice(d, 'z', [], DAY, AT).doc, DAY)).toBeNull();
  });
  test('each topic is rated by how it went, and the day can be undone', () => {
    const d = doc({ skills: [exam(10)], topics });
    const done = act.finishPractice(d, 's', [{ topicId: 'a', percent: 20, mistake: 'Wrong basis' }, { topicId: 'b', percent: 90 }, { topicId: 'gone', percent: 10 }], DAY, AT);
    expect(done.doc.reviews.map((r) => [r.topic_id, r.rating])).toEqual([['a', 'failed'], ['b', 'ok']]);
    expect(done.doc.topics[0].mistakes[0].text).toBe('Wrong basis');
    expect(done.doc.topics[0].due_on < done.doc.topics[1].due_on).toBe(true);
    const back = unfinished(done.doc, DAY, AT, new Map(done.before.map((t) => [t.id, t])));
    expect(back.skills[0].practice_exams).toEqual([]);
    expect(back.reviews).toEqual([]);
    expect(back.topics.map((t) => ({ ...t, updated_at: '' }))).toEqual(topics.map((t) => ({ ...t, updated_at: '' })));
  });
  test('shares become ratings', () => expect([0, 39, 40, 74, 75, 100].map(ratingFor)).toEqual(['failed', 'failed', 'hard', 'hard', 'ok', 'ok']));
  test('Plan lists the ones to come', () => {
    const d = doc({ skills: [exam(13)], topics: topics.map((t) => ({ ...t, due_on: on(30) })) });
    const lines = comingDays(d, buildPlan(d, DAY)).days.flatMap((x) => x.lines.map((l) => [x.day, l.title]));
    expect(lines).toEqual(expect.arrayContaining([[on(3), 'Maths practice exam'], [on(9), 'Maths practice exam']]));
  });

  test('what came up counts more, each exam as much as another', () => {
    const t = (id: string, asked: Record<string, number>, exam_weight = 1) => due(id, { asked, exam_weight });
    const w = (list: ReturnType<typeof t>[], ids: string[]) => weighed(list, ids.map((id) => ({ id }))).map((x) => x.exam_weight);
    expect(w([t('a', { e: 60 }), t('b', { e: 20 }), t('c', { e: 20 }), t('d', {})], ['e'])).toEqual([2, 1, 1, 1]);
    expect(w([t('a', { e: 1 }), t('b', { e: 1 })], ['e'])).toEqual([1, 1]);
    expect(w([t('a', { e: 60 }, 0), t('b', {})], ['e'])).toEqual([0, 1]);
    expect(w([t('a', {}, 2)], [])).toEqual([2]);
    expect(w([t('a', { e: 100, f: 0 }), t('b', { f: 5 }), t('c', {}), t('d', {})], ['e', 'f'])).toEqual([2, 2, 1, 1]);
  });
  test('an exam comes and goes with what it changed', () => {
    const d = doc({ skills: [exam(20, { past_exams: [] })], topics });
    const added = act.addPastExam(d, 's', ' ', new Map([['a', 30], ['b', 5]]), AT);
    expect(added.skills[0].past_exams[0].name).toBe('Past exam');
    expect(added.topics.map((t) => t.exam_weight)).toEqual([2, 1, 1, 1]);
    const gone = act.dropPastExam(added, 's', added.skills[0].past_exams[0].id, AT);
    expect(gone.topics.map((t) => [t.exam_weight, t.asked])).toEqual(topics.map(() => [1, {}]));
  });
});

describe('what goes to Claude and comes back', () => {
  const list = [due('a'), due('b', { exam_weight: 2 }), due('c')];
  test('a result in a chat answer', () => {
    expect(readWork('Well done!\n\n**RESULT: Hard**\n- MISTAKE: Lost a sign\n* **MISTAKE:** `Wrong row`\nMISTAKE: none')).toEqual({ rating: 'hard', mistakes: ['Lost a sign', 'Wrong row'] });
    expect(readWork('RESULT: Failed\r\nRESULT: OK.')).toEqual({ rating: 'ok', mistakes: [] });
    expect(readWork('It went ok')).toBeNull();
  });
  test('the messages themselves are no answer', () => {
    const k = skill({ id: 's' });
    expect(readWork(ENDING)).toBeNull();
    expect(readWork(checkMessage(due('a', { mistakes: [mistake()] }), k))).toBeNull();
    for (const m of [pastExamMessage(k, list), markExamMessage(k, list), writeExamMessage(k, list)]) expect(readExam(m, list)).toBeNull();
  });
  test('numbers per topic, and only for topics that exist', () => {
    const r = readExam('EXAM: Spring 2025\n**TOPIC 1**: 20 points\nTOPIC 3 (Topic c): 12,5\nTOPIC 9: 4\nTOPIC 0: 4\nMISTAKE 3: Wrong basis', list)!;
    expect(r.name).toBe('Spring 2025');
    expect([...r.topics]).toEqual([['a', 20], ['c', 12.5]]);
    expect([...r.mistakes]).toEqual([['c', 'Wrong basis']]);
    expect([...readExam('TOPIC 2: 55%', list)!.topics]).toEqual([['b', 55]]);
  });
  test('the messages hold no dates', () => {
    const d = doc({ skills: [s], topics: [due('a', { mistakes: [mistake()] })] });
    const item = buildPlan(d, DAY).focus[0];
    expect(checkMessage(item.topic, s) + claudePrompt(item, false)).not.toContain('2026');
    expect(claudePrompt(item, false)).toContain('RESULT:');
  });
});

test('damaged rows are read without breaking the day', () => {
  const d = normaliseDoc({
    skills: [{ ...s, past_exams: [1, { id: 'e', name: 'x' }], practice_exams: ['no', DAY], exam_not_before: 5 }],
    topics: [{ ...due('a'), mistakes: ['x', { id: 'm', text: 'ok', made_on: 'never' }, { id: 'n', text: 'kept', made_on: DAY, due_on: 'bad', before: {} }], asked: { e: 'many', f: 3 } }],
    settings: { short_on: '2026-02-31' },
  });
  expect(d.skills[0]).toMatchObject({ past_exams: [{ id: 'e', name: 'x' }], practice_exams: [DAY], exam_not_before: null });
  expect(d.topics[0]).toMatchObject({ asked: { f: 3 }, mistakes: [{ id: 'n', due_on: DAY, times: 1, before: null }] });
  expect(d.settings.short_on).toBeNull();
  expect(mistakesToday(d, buildPlan(d, DAY))).toEqual([]);
});
