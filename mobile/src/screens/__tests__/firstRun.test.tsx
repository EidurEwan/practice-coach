import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { doc, skill, topic } from '../../engine/__tests__/factory';
import { buildPlan } from '../../engine/plan';
import { Doc } from '../../engine/types';
import type { Store } from '../../store/store';
import { ThemeProvider } from '../../theme/theme';
import { OnboardingScreen } from '../Onboarding';
import { TourScreen } from '../Tour';

const DAY = '2026-08-12';
const mockNav = { go: jest.fn(), look: jest.fn(), back: jest.fn(), canGoBack: true, route: { name: 'tour', step: 1 } };
let mockStore: Partial<Store>;

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../nav/router', () => ({ useNav: () => mockNav }));
jest.mock('../../store/store', () => ({ useStore: () => mockStore }));
jest.mock('../../notify/schedule', () => ({}));
jest.mock('../../sync/auth', () => ({ useAuth: () => ({ signedIn: false }) }));

let tree: renderer.ReactTestRenderer | null = null;
function show(el: React.ReactElement) {
  act(() => {
    tree?.unmount();
    tree = renderer.create(<ThemeProvider choice="light" onChoice={() => undefined}>{el}</ThemeProvider>);
  });
}
const page = () =>
  tree!.root
    .findAll((n) => (n.type as unknown) === 'Text' || n.type === Text)
    .filter((n) => !n.children.some((c) => typeof c !== 'string'))
    .map((n) => n.children.join(''))
    .join('\n');
/** An answer is an icon, so it is found by its name: "OK. What it means. Back in 6 days". */
const named = (name: unknown, label: string) => typeof name === 'string' && (name === label || name.startsWith(`${label}. `));
const press = (label: string) => {
  const hit = tree!.root.findAll((n) => typeof n.props.onPress === 'function' && (named(n.props.accessibilityLabel, label) || n.findAll((x) => x.children.length === 1 && x.children[0] === label).length > 0));
  act(() => hit[hit.length - 1].props.onPress());
};
/** Nothing that saves is here, so anything that tries to fails the test. */
const given = (d: Doc, over: Partial<Store> = {}) => {
  mockStore = { doc: d, day: DAY, plan: buildPlan(d, DAY), ...over };
};
const settings = (onboarded: boolean) => ({ ...doc({}).settings, onboarded });

beforeEach(() => {
  jest.useFakeTimers();
  mockNav.go.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  jest.useRealTimers();
});

describe('the example day', () => {
  it('goes from what is next to how it went to when it is back', () => {
    given(doc({ settings: settings(false) }));
    show(<TourScreen step={1} />);
    press('Start');
    expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'tour', step: 2 });
    show(<TourScreen step={2} />);
    press('Hard');
    expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'tour', step: 3, rating: 'hard' });
  });

  it('shows a longer wait for a better answer, each one that is tried', () => {
    given(doc({ settings: settings(false) }));
    show(<TourScreen step={3} rating="failed" />);
    expect(page()).toContain('Failed.\nBack tomorrow.');
    const waits = ['Hard', 'OK', 'Easy'].map((label) => {
      press(label);
      return Number(page().match(new RegExp(`${label}\\.\\nBack in (\\d+) days\\.`))![1]);
    });
    expect(waits[0]).toBeGreaterThan(1);
    expect(waits[1]).toBeGreaterThan(waits[0]);
    expect(waits[2]).toBeGreaterThan(waits[1]);
  });

  it('leads on to setup the first time, and back to Settings after that', () => {
    given(doc({ settings: settings(false) }));
    show(<TourScreen step={3} rating="ok" />);
    press('Set up mine');
    expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'onboarding', step: 1 });
    given(doc({ settings: settings(true) }));
    show(<TourScreen step={3} rating="ok" />);
    press('Done');
    expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'settings' });
  });
});

describe('setup', () => {
  const maths = skill({ id: 'm', name: 'Maths' });
  const physics = skill({ id: 'p', name: 'Physics' });

  it('asks about one subject after the other, then opens the day', () => {
    const updateSettings = jest.fn();
    given(doc({ skills: [maths, physics], settings: settings(false) }), { updateSettings });
    show(<OnboardingScreen step={2} />);
    expect(page()).toContain('What have you covered in Maths?');
    press('Next: Physics');
    expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'onboarding', step: 3 });
    show(<OnboardingScreen step={3} />);
    expect(page()).toContain('What have you covered in Physics?');
    expect(updateSettings).not.toHaveBeenCalled();
    press('See today');
    expect(updateSettings).toHaveBeenCalledWith({ onboarded: true });
    expect(mockNav.look).toHaveBeenCalledWith(0);
  });

  it('asks for the exam, for the subject it is on', () => {
    const updateSkill = jest.fn();
    given(doc({ skills: [maths, { ...physics, target_date: '2026-12-10' }], settings: settings(false) }), { updateSkill });
    show(<OnboardingScreen step={2} />);
    expect(page()).toMatch(/Exam date\nIf you know it/);
    press('Exam date');
    press('20');
    expect(updateSkill).toHaveBeenCalledWith('m', { target_date: '2026-08-20' });
    show(<OnboardingScreen step={3} />);
    expect(page()).toMatch(/Exam date\nThu 10 Dec/);
  });

  it('says what the list so far turns into', () => {
    const of = (n: number, due: string) => topic({ id: `t${n}`, title: `T${n}`, skill_id: 'm', due_on: due });
    given(doc({ skills: [maths], topics: [of(1, DAY), of(2, DAY), of(3, '2026-08-13')], settings: settings(false) }));
    show(<OnboardingScreen step={2} />);
    expect(page()).toContain('2 for today, 1 for the days after');
    given(doc({ skills: [maths], settings: settings(false) }));
    show(<OnboardingScreen step={2} />);
    expect(page()).toContain('You can also add them later.');
  });
});
