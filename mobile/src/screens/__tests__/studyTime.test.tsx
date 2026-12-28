import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { doc, skill } from '../../engine/__tests__/factory';
import { buildPlan } from '../../engine/plan';
import { ThemeProvider } from '../../theme/theme';
import { OnboardingScreen } from '../Onboarding';
import { SettingsScreen } from '../Settings';

const DAY = '2026-08-12';
const mockNav = { go: jest.fn(), look: jest.fn(), back: jest.fn(), canGoBack: true, route: { name: 'onboarding' } };
const mockOpen = jest.fn();
const mockSave = jest.fn(async () => undefined);
let mockPrefs = { enabled: false, time: '08:00' };
let mockStore: Record<string, unknown>;

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../nav/router', () => ({ useNav: () => mockNav }));
jest.mock('../../store/store', () => ({ useStore: () => mockStore }));
jest.mock('../../sync/auth', () => ({ useAuth: () => ({ signedIn: false, sync: {} }) }));
// As in the browser, where the calendar is.
jest.mock('../../notify/calendar', () => ({ ...jest.requireActual('../../notify/calendar'), HAS_CALENDAR: true, openEvent: (t: string) => mockOpen(t) }));
jest.mock('../../notify/schedule', () => ({ loadPrefs: async () => mockPrefs, savePrefs: (p: unknown) => (mockSave as jest.Mock)(p) }));

let tree: renderer.ReactTestRenderer | null = null;
const show = async (el: React.ReactElement) => {
  await act(async () => {
    tree?.unmount();
    tree = renderer.create(<ThemeProvider choice="light" onChoice={() => undefined}>{el}</ThemeProvider>);
  });
};
const page = () =>
  tree!.root
    .findAll((n) => (n.type as unknown) === 'Text' || n.type === Text)
    .filter((n) => !n.children.some((c) => typeof c !== 'string'))
    .map((n) => n.children.join(''))
    .join('\n');
const press = (label: string) => {
  const hit = tree!.root.findAll(
    (n) => typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || n.findAll((x) => x.children.length === 1 && x.children[0] === label).length > 0),
  );
  act(() => hit[hit.length - 1].props.onPress());
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPrefs = { enabled: false, time: '08:00' };
  const d = doc({ skills: [skill({ id: 'm', name: 'Maths' }), skill({ id: 'p', name: 'Physics' })], settings: { ...doc().settings, onboarded: false } });
  mockStore = { doc: d, day: DAY, plan: buildPlan(d, DAY), updateSettings: jest.fn() };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  jest.useRealTimers();
});

test('setup asks for a time after the last subject, and adds it before it goes on', async () => {
  await show(<OnboardingScreen step={3} />);
  press('Next');
  expect(mockNav.go).toHaveBeenLastCalledWith({ name: 'onboarding', step: 4 });
  expect(mockStore.updateSettings).not.toHaveBeenCalled();

  await show(<OnboardingScreen step={4} />);
  expect(page()).toContain('When do you want to study?');
  press('Half an hour later');
  expect(page()).toContain('5:30 pm');
  press('Add to calendar');
  expect(mockOpen).toHaveBeenCalledWith('17:30');
  expect(mockSave).toHaveBeenCalledWith({ enabled: true, time: '17:30' });
  expect(mockStore.updateSettings).not.toHaveBeenCalled();
  expect(page()).toContain('Every day at 5:30 pm');
  press('See today');
  expect(mockStore.updateSettings).toHaveBeenCalledWith({ onboarded: true });
  expect(mockNav.look).toHaveBeenCalledWith(0);
});

test('it can be skipped, and then nothing is opened or saved', async () => {
  await show(<OnboardingScreen step={4} />);
  press('Skip');
  expect(mockStore.updateSettings).toHaveBeenCalledWith({ onboarded: true });
  expect(mockOpen).not.toHaveBeenCalled();
  expect(mockSave).not.toHaveBeenCalled();
});

test('without a subject the page before it still says so', async () => {
  const d = doc({ settings: { ...doc().settings, onboarded: false } });
  mockStore = { ...mockStore, doc: d, plan: buildPlan(d, DAY) };
  await show(<OnboardingScreen step={2} />);
  expect(page()).toContain('No subjects yet');
});

test('Settings has the time in place of a reminder that cannot come', async () => {
  await show(<SettingsScreen />);
  expect(page()).toContain('Study time');
  expect(page()).not.toContain('Daily reminder');
  press('Study time: Not set');
  expect(page()).not.toContain('delete the old event');
  press('Add to calendar');
  expect(mockOpen).toHaveBeenCalledWith('17:00');
  expect(page()).toContain('delete the old event');
});

test('Settings starts from the time that was picked before', async () => {
  mockPrefs = { enabled: true, time: '19:30' };
  await show(<SettingsScreen />);
  press('Study time: 7:30 pm');
  press('Half an hour earlier');
  press('Add to calendar');
  expect(mockSave).toHaveBeenCalledWith({ enabled: true, time: '19:00' });
});
