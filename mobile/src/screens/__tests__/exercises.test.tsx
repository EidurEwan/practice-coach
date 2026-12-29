import React from 'react';
import { Text, TextInput } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { doc, skill, topic } from '../../engine/__tests__/factory';
import { addDays } from '../../engine/dates';
import { buildPlan } from '../../engine/plan';
import { Doc, Mistake } from '../../engine/types';
import * as actions from '../../store/actions';
import { ThemeProvider } from '../../theme/theme';
import { PastExamsSheet } from '../exerciseParts';
import { SessionScreen } from '../Session';
import { TodayScreen } from '../Today';

const DAY = '2026-08-12';
const AT = new Date(2026, 7, 12, 10).toISOString();
const mockNav = { go: jest.fn(), back: jest.fn(), route: { name: 'today' } };
let mockStore: Record<string, unknown>;
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../nav/router', () => ({ useNav: () => mockNav }));
jest.mock('../../store/store', () => ({ useStore: () => mockStore }));

let live: Doc;
let tree: renderer.ReactTestRenderer | null = null;
let shown: () => React.ReactElement;
const draw = () => {
  const page = <ThemeProvider choice="light" onChoice={() => undefined}>{shown()}</ThemeProvider>;
  if (tree) tree.update(page);
  else tree = renderer.create(page);
};
/** A store that does what the real one does, without saving. */
function set(d: Doc) {
  live = d;
  const to = (f: (...a: any[]) => Doc) => (...a: unknown[]) => { set(f(...a)); draw(); };
  mockStore = {
    doc: d, day: DAY, plan: buildPlan(d, DAY), situation: { kind: 'normal' }, undoable: null,
    rate: (id: string, r: 'ok') => { const x = actions.rate(live, id, r, DAY, DAY, AT)!; set(x.doc); draw(); return { weakened: x.weakened, plateau: false, interval: 1 }; },
    noteMistakes: to((id, texts) => actions.noteMistakes(live, id, texts, DAY, AT)),
    practiseMistake: to((t, id, again) => actions.practiseMistake(live, t, id, again, DAY, AT)),
    undoMistake: to((t, id) => actions.restoreMistake(live, t, id, DAY, AT)),
    setShortDay: to((short) => actions.editSettings(live, { short_on: short ? DAY : null }, AT)),
    finishPractice: to((id, results) => actions.finishPractice(live, id, results, DAY, AT).doc),
    putOffPractice: to((id) => actions.delayPractice(live, id, DAY, AT)),
    addPastExam: to((id, name, points) => actions.addPastExam(live, id, name, points, AT)),
    updateTopic: to((id, e) => actions.editTopic(live, id, e, AT)),
  };
}
const open = (el: () => React.ReactElement) => { shown = el; act(draw); };
const page = () => tree!.root.findAll((n) => (n.type as unknown) === 'Text' || n.type === Text).filter((n) => !n.children.some((c) => typeof c !== 'string')).map((n) => n.children.join('')).join('\n');
/** An answer is an icon, so it is found by its name: "OK. What it means. Back in 6 days". */
const named = (name: unknown, label: string) => typeof name === 'string' && (name === label || name.startsWith(`${label}. `));
const press = (label: string) => {
  const hit = tree!.root.findAll((n) => typeof n.props.onPress === 'function' && (named(n.props.accessibilityLabel, label) || n.findAll((x) => x.children.length === 1 && x.children[0] === label).length > 0));
  act(() => { hit[hit.length - 1].props.onPress(); });
  act(() => { jest.advanceTimersByTime(3000); });
};
const type = (at: number, text: string) => act(() => tree!.root.findAllByType(TextInput)[at].props.onChangeText(text));

const maths = skill({ id: 's', name: 'Maths' });
const due = (id: string, over = {}) => topic({ id, skill_id: 's', title: `Topic ${id}`, due_on: DAY, ...over });
const mistake: Mistake = { id: 'm', text: 'Lost a sign', made_on: addDays(DAY, -4), times: 1, clean: 0, due_on: DAY, done_on: null, fixed_on: null, before: null };
const claude = { ...doc().settings, claude_questions: true };

beforeEach(() => { jest.useFakeTimers(); mockNav.go.mockClear(); });
afterEach(() => { act(() => tree?.unmount()); tree = null; jest.useRealTimers(); });

test('Today names the subject beside its icon, and says homework in full to a screen reader', () => {
  set(doc({ skills: [{ ...maths, homework: [{ id: 'h', title: 'Sheet 4', due_on: addDays(DAY, 2), done_on: null, not_before: null }] }], topics: [due('a')] }));
  open(() => <TodayScreen />);
  expect(page()).toContain('Two things today');
  expect(page()).toMatch(/Maths\nSheet 4\nFriday/);
  expect(tree!.root.findAll((n) => n.props.accessibilityLabel === 'Homework, due Friday').length).toBeGreaterThan(0);
});

test('a failed topic asks what went wrong, also on the last one', () => {
  set(doc({ skills: [maths], topics: [due('a')] }));
  open(() => <SessionScreen />);
  press('Failed');
  expect(page()).toContain('What went wrong?');
  type(0, 'Lost a sign');
  press('Save and carry on');
  expect(live.topics[0].mistakes).toMatchObject([{ text: 'Lost a sign' }]);
  expect(live.topics[0].sub_skill).toBeNull();
  expect(mockNav.go).toHaveBeenCalledWith({ name: 'today' });
});

test('Hard asks too, and it takes one tap to go on', () => {
  set(doc({ skills: [maths], topics: [due('a')] }));
  open(() => <SessionScreen />);
  press('Hard');
  expect(page()).toContain('What went wrong?');
  press('Nothing, carry on');
  expect(live.topics[0].mistakes).toEqual([]);
  expect(mockNav.go).toHaveBeenCalledWith({ name: 'today' });
});

test('OK and Easy ask nothing', () => {
  set(doc({ skills: [maths], topics: [due('a'), due('b')] }));
  open(() => <SessionScreen />);
  press('OK');
  expect(page()).not.toContain('What went wrong?');
});

test('a mistake is an exercise, and a slip can be undone', () => {
  set(doc({ skills: [maths], topics: [due('a', { due_on: '2026-09-01', mistakes: [{ ...mistake, clean: 1 }] }), due('b')] }));
  open(() => <SessionScreen />);
  press('OK');
  expect(page()).toMatch(/Lost a sign[\s\S]*Did it happen again\?/);
  press('No');
  expect(live.topics[0].mistakes[0].fixed_on).toBe(DAY);
});

test("Claude's answer becomes the rating, and it is not asked again", () => {
  set(doc({ skills: [maths], topics: [due('a'), due('b')], settings: claude }));
  open(() => <SessionScreen />);
  const first = buildPlan(live, DAY).focus[0].topic.id;
  press('Practise with Claude');
  type(0, 'I liked it');
  expect(page()).toContain('There is no RESULT line in it');
  type(0, 'RESULT: Failed\nMISTAKE: Lost a sign');
  press('Save');
  expect(live.reviews).toMatchObject([{ topic_id: first, rating: 'failed' }]);
  expect(live.topics.find((x) => x.id === first)!.mistakes).toHaveLength(1);
  expect(page()).not.toContain('What went wrong?');
});

test('a practice exam, without Claude', () => {
  const k = { ...maths, target_date: addDays(DAY, 10), past_exams: [{ id: 'e', name: 'Spring 2025' }] };
  set(doc({ skills: [k], topics: [due('a', { due_on: '2026-08-19' }), due('b', { due_on: '2026-08-19' })] }));
  open(() => <SessionScreen />);
  expect(page()).toMatch(/Practice exam[\s\S]*Use: Spring 2025/);
  expect(page()).not.toContain('Claude');
  press("It's done");
  press('Topic b');
  press('Save');
  expect(live.skills[0].practice_exams).toEqual([DAY]);
  expect(live.reviews).toMatchObject([{ topic_id: 'b', rating: 'failed' }]);
});

test('a past exam from Claude is filled in, and can be changed by hand', () => {
  set(doc({ skills: [maths], topics: ['a', 'b', 'c', 'd'].map((id) => due(id, { created_at: id })), settings: claude }));
  open(() => <PastExamsSheet skill={live.skills[0]} open onClose={() => undefined} />);
  type(0, 'EXAM: 2024\nTOPIC 1: 70\nTOPIC 2: 30');
  press('Topic b');
  press('Save');
  expect(live.skills[0].past_exams).toMatchObject([{ name: '2024' }]);
  expect(live.topics.map((x) => x.exam_weight)).toEqual([2, 1, 1, 1]);
  expect(page()).toContain('Counts most: Topic a.');
});
