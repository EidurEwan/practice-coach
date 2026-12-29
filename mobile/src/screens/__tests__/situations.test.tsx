import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { doc, skill, topic } from '../../engine/__tests__/factory';
import * as arranging from '../../engine/arrange';
import { arrange, Situation, situationOn } from '../../engine/arrange';
import { addDays } from '../../engine/dates';
import * as planning from '../../engine/plan';
import * as queue from '../../engine/session';
import { Doc, Rating, Review } from '../../engine/types';
import type { Store, UndoEntry } from '../../store/store';
import { ThemeProvider } from '../../theme/theme';
import { PlanScreen } from '../Plan';
import { SessionScreen } from '../Session';
import { TopicSheet } from '../skillParts';
import { TodayScreen } from '../Today';

const DAY = '2026-08-12'; // a Wednesday
const mockNav = { go: jest.fn(), back: jest.fn(), canGoBack: false, route: { name: 'today' } };
let mockStore: Partial<Store>;

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../nav/router', () => ({ useNav: () => mockNav }));
jest.mock('../../store/store', () => ({ useStore: () => mockStore }));

// Spied on, not mocked: these files import each other, and a mock would break that circle.
const real = { buildPlan: planning.buildPlan, comingDays: queue.comingDays };
let comesBackIn: jest.SpyInstance;
let buildPlan: jest.SpyInstance;
let comingDays: jest.SpyInstance;

const maths = skill({ id: 'maths', name: 'Maths' });
const due = (id: string, over = {}) => topic({ id, skill_id: 'maths', title: `Topic ${id}`, due_on: DAY, ...over });
const later = (id: string, n: number, over = {}) => due(id, { due_on: addDays(DAY, n), ...over });
const rated = (id: string): Review => ({
  id: `r-${id}`, topic_id: id, rating: 'ok', felt_shaky: false, rated_at: new Date(2026, 7, 12, 10).toISOString(), prev_interval: 5, next_interval: 4, updated_at: '',
});

function given(d: Doc, situation: Situation, over: Partial<Store> = {}) {
  mockStore = { doc: d, day: DAY, plan: real.buildPlan(d, DAY), situation, undoable: null, ...over };
}

let tree: renderer.ReactTestRenderer | null = null;
function show(el: React.ReactElement) {
  const page = () => <ThemeProvider choice="light" onChoice={() => undefined}>{React.cloneElement(el)}</ThemeProvider>;
  act(() => {
    if (tree) tree.update(page());
    else tree = renderer.create(page());
  });
}
/** Every text on the page, each once, in order. */
const texts = () =>
  tree!.root
    .findAll((n) => (n.type as unknown) === 'Text' || n.type === Text)
    .filter((n) => !n.children.some((c) => typeof c !== 'string'))
    .map((n) => n.children.join(''))
    .filter((s, i, all) => s && all.indexOf(s) === i);
const labels = () => tree!.root.findAll((n) => typeof n.props.accessibilityLabel === 'string').map((n) => n.props.accessibilityLabel as string);
const page = () => texts().join('\n');
const press = (label: string) => {
  const hit = tree!.root.findAll((n) => typeof n.props.onPress === 'function' && n.findAll((x) => x.children.length === 1 && x.children[0] === label).length > 0);
  act(() => hit[hit.length - 1].props.onPress());
};

beforeEach(() => {
  jest.useFakeTimers();
  mockNav.go.mockClear();
  comesBackIn = jest.spyOn(arranging, 'comesBackIn');
  buildPlan = jest.spyOn(planning, 'buildPlan');
  comingDays = jest.spyOn(queue, 'comingDays');
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('Today on a day off', () => {
  const off = (n: number): Situation => ({ kind: 'off', until: addDays(DAY, n) });

  test('says so, and when it starts again', () => {
    const d = doc({ skills: [maths], topics: [later('a', 5)] });
    given(d, off(5));
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Day off', 'You can close the app. You start again on Monday.']));
    expect(page()).not.toMatch(/Nothing to do|Add something new|Practise anyway/);

    given(d, off(1));
    show(<TodayScreen />);
    expect(page()).toContain('You start again tomorrow.');

    given(d, off(7));
    show(<TodayScreen />);
    expect(page()).toContain('You start again on Wednesday 19 August.');
  });

  test('can be practised on, if there is something', () => {
    given(doc({ skills: [maths], topics: [later('a', 1)] }), off(1));
    // What "one more" finds on a day off.
    buildPlan.mockImplementation((d: Doc, day: string, extra = 0) => real.buildPlan(extra ? { ...d, topics: [due('a')] } : d, day, extra));
    show(<TodayScreen />);
    press('Practise anyway');
    expect(mockNav.go).toHaveBeenCalledWith({ name: 'session', more: true });
  });

  test('keeps what was already done', () => {
    given(doc({ skills: [maths], topics: [later('a', 4)], reviews: [rated('a')] }), off(3));
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Day off', 'Topic a', 'in 4 days']));
    expect(page()).not.toContain('done for today');
  });
});

describe('Today on the first day back', () => {
  const back: Situation = { kind: 'back', away: 9 };
  const moved = later('z', 2, { arranged: { from: '2026-08-05', why: 'back' } });

  test('welcomes, and says what was spread but not how much', () => {
    given(doc({ skills: [maths], topics: [due('a'), due('b'), due('c'), moved] }), back);
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Welcome back', 'Three to start with. The rest is spread over the coming days.', 'Start']));
    expect(page()).not.toMatch(/9|Three things/);
  });

  test('one thing, and nothing spread', () => {
    given(doc({ skills: [maths], topics: [due('a')] }), back);
    show(<TodayScreen />);
    expect(texts()).toContain('One to start with.');
    expect(page()).not.toContain('spread');
  });

  test('after the first it is a day like any other', () => {
    given(doc({ skills: [maths], topics: [later('a', 4), due('b'), due('c'), moved], reviews: [rated('a')] }), back);
    show(<TodayScreen />);
    expect(texts()).toContain('Two things left');
    expect(texts()).toContain('Continue');
    expect(page()).not.toMatch(/Welcome back|to start with/);
  });
});

describe('Plan', () => {
  test('a break is one row, with its deadlines', () => {
    given(doc({ skills: [maths], topics: [due('a')] }), { kind: 'normal' });
    comingDays.mockReturnValue({
      days: [
        { day: DAY, lines: [{ key: 'a', title: 'Topic a', skill: maths }] },
        { day: '2026-08-14', off: '2026-08-14', lines: [] },
        { day: '2026-08-17', off: '2026-08-20', lines: [{ key: 'h', title: 'Sheet 4 is due', skill: maths }] },
      ],
      later: 0,
    });
    show(<PlanScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['12', 'Wed', '14', 'Fri', 'Day off', '17', 'Mon', 'Days off, back Fri 21 Aug', 'Sheet 4 is due']));
  });

  test('with nothing but a break, it still says how to fill it', () => {
    given(doc({ skills: [maths] }), { kind: 'off', until: addDays(DAY, 1) });
    comingDays.mockReturnValue({ days: [{ day: DAY, off: DAY, lines: [] }], later: 0 });
    show(<PlanScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Wed', 'Day off', 'Add topics']));
  });

  test('an exam further off has its own line, with the weeks up to it', () => {
    given(doc({ skills: [{ ...maths, target_date: addDays(DAY, 40) }], topics: [due('a')] }), { kind: 'normal' });
    comingDays.mockImplementation(real.comingDays);
    show(<PlanScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Up to your last exam', 'Maths exam', 'Now', 'Sep', 'Days off']));
  });

  test('an exam within the two weeks is only in the days', () => {
    given(doc({ skills: [{ ...maths, target_date: addDays(DAY, 4) }], topics: [due('a')] }), { kind: 'normal' });
    comingDays.mockImplementation(real.comingDays);
    show(<PlanScreen />);
    expect(texts()).toContain('Maths exam');
    expect(page()).not.toContain('Up to your last exam');
  });

  test('what is over the limit is only said on a normal day', () => {
    const d = doc({ skills: [maths], topics: [due('a'), due('b')] });
    d.settings.daily_capacity = 1;
    given(d, { kind: 'normal' });
    show(<PlanScreen />);
    expect(page()).toContain('1 over your 1 a day');
    given(d, { kind: 'back', away: 4 });
    show(<PlanScreen />);
    expect(page()).not.toContain('over your');
  });
});

describe('Practice', () => {
  const answers: Record<string, number> = { failed: 1, hard: 6, ok: 9, easy: 23 };

  test('the beads promise the day it really comes back, worked out once', () => {
    given(doc({ skills: [maths], topics: [due('a')] }), { kind: 'normal' });
    comesBackIn.mockImplementation((...a: unknown[]) => answers[a[3] as Rating]);
    show(<SessionScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['1 day', '6 days', '9 days', '23 days']));
    const names = tree!.root.findAll((n) => typeof n.props.accessibilityLabel === 'string').map((n) => n.props.accessibilityLabel);
    expect(names.some((n: string) => /^OK\. .*back in 9 days$/.test(n))).toBe(true);
    show(<SessionScreen />);
    expect(comesBackIn).toHaveBeenCalledTimes(4);
  });

  test('the last answer is told by the date it has now', () => {
    const a = later('a', 6);
    const undoable: UndoEntry = { topic: due('a'), reviewId: 'r-a', title: a.title, rating: 'ok', nextInterval: 4 };
    given(doc({ skills: [maths], topics: [a, due('b')], reviews: [rated('a')] }), { kind: 'normal' }, { undoable });
    show(<SessionScreen />);
    expect(labels()).toContain('Undo. Topic a: back in 6 days');
  });
});

/** The engine's own answers, as the store hands them over. */
describe('with the real engine', () => {
  const live = (d: Doc) => {
    const shown = arrange(d, DAY);
    given(shown, situationOn(shown, DAY));
  };

  test('a day off: practising anyway is one topic, and then the day is over', () => {
    const d = doc({ skills: [maths], topics: [due('a'), due('b')] });
    d.settings = { ...d.settings, days_off: [{ from: DAY, to: addDays(DAY, 1) }] };
    live(d);
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Day off', 'You can close the app. You start again on Friday.', 'Practise anyway']));
    show(<PlanScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Wed', 'Days off, back Fri 14 Aug', 'Fri']));

    show(<SessionScreen more />);
    expect(labels()).toContain('1 of 1');
    const rest = d.topics.find((x) => !texts().includes(x.title))!;
    const first = d.topics.find((x) => x !== rest)!;
    live({ ...d, topics: [{ ...first, due_on: addDays(DAY, 4) }, rest], reviews: [rated(first.id)] });
    show(<SessionScreen more />);
    expect(mockNav.go).toHaveBeenCalledWith({ name: 'today' });
  });

  test('a day back: three, and one more after them', () => {
    const past = { due_on: '2026-08-03', created_at: '2026-07-01T09:00:00.000Z', last_reviewed_at: '2026-07-29T09:00:00.000Z' };
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const old = ids.map((id): Review => ({ ...rated(id), id: `o-${id}`, rated_at: '2026-07-29T09:00:00.000Z', next_interval: 5 }));
    const d = doc({ skills: [maths], topics: ids.map((id) => due(id, past)), reviews: old });
    live(d);
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(['Welcome back', 'Three to start with. The rest is spread over the coming days.']));

    const first = (mockStore.plan!.focus).map((i) => i.topic.id);
    live({
      ...d,
      topics: d.topics.map((x) => (first.includes(x.id) ? { ...x, due_on: addDays(DAY, 5) } : x)),
      reviews: [...old, ...first.map(rated)],
    });
    show(<TodayScreen />);
    expect(texts()).toEqual(expect.arrayContaining(["You're done\nfor today", 'Do one more anyway']));
    show(<SessionScreen more />);
    expect(labels()).toContain('4 of 4');
  });
});

describe('A topic', () => {
  test.each([
    ['exam', 'Moved to before the exam.'],
    ['off', 'Moved because of a day off.'],
    ['back', 'Moved to a later day while you catch up.'],
  ] as const)('says why it moved: %s', (why, words) => {
    const x = later('a', 4, { arranged: { from: '2026-08-14', why } });
    given(doc({ skills: [maths], topics: [x] }), { kind: 'normal' });
    show(<TopicSheet topic={x} skill={maths} onClose={() => undefined} />);
    expect(page()).toContain(words);
  });
});
