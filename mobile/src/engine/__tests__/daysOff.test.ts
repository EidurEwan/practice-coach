import { createElement, useState } from 'react';
import { StyleSheet } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../theme/theme';
import { pillPiece } from '../../ui/DayPicker';
import { DaysOffPicker } from '../../ui/DaysOff';
import { addOff, comingOff, offLabel, removeOff } from '../daysOff';
import { DaysOff } from '../types';

// Remove buttons are all that is needed of this file, and it brings the whole store with it.
jest.mock('../../store/store', () => ({ useStore: () => ({}) }));

const off = (from: string, to = from): DaysOff => ({ from, to });
const TODAY = '2026-03-10';

describe('the list of days off', () => {
  it('puts the ends in order and the list too', () => {
    expect(addOff([off('2026-03-20')], off('2026-03-14', '2026-03-12'), TODAY)).toEqual([off('2026-03-12', '2026-03-14'), off('2026-03-20')]);
  });

  it('joins what overlaps, touches or lies inside, over a month end too', () => {
    const list = [off('2026-03-28', '2026-03-31'), off('2026-04-03', '2026-04-05')];
    expect(addOff(list, off('2026-04-01', '2026-04-02'), TODAY)).toEqual([off('2026-03-28', '2026-04-05')]);
    expect(addOff(list, off('2026-03-29'), TODAY)).toEqual(list);
    expect(addOff(list, off('2026-04-01'), TODAY)).toEqual([off('2026-03-28', '2026-04-01'), list[1]]);
  });

  it('keeps recent breaks and lets old ones go', () => {
    const list = [off('2026-01-01', '2026-02-07'), off('2026-02-08', '2026-02-08')];
    expect(addOff([list[0]], off('2026-03-20'), TODAY)).toEqual([off('2026-03-20')]);
    expect(addOff([off('2026-02-01', '2026-02-08')], off('2026-03-20'), TODAY)).toHaveLength(2);
  });

  it('gives back only the days still to come', () => {
    const now = off('2026-03-08', '2026-03-12');
    const next = off('2026-03-20');
    expect(removeOff([now, next], now, TODAY)).toEqual([off('2026-03-08', '2026-03-09'), next]);
    expect(removeOff([now, next], next, TODAY)).toEqual([now]);
    expect(removeOff([off(TODAY, '2026-03-12')], off(TODAY, '2026-03-12'), TODAY)).toEqual([]);
  });

  it('knows which are not over, and what to call them', () => {
    expect(comingOff([off('2026-03-09'), off(TODAY), off('2026-03-20')], TODAY)).toEqual([off(TODAY), off('2026-03-20')]);
    expect(offLabel(off('2026-01-02'))).toBe('Fri 2 Jan');
    expect(offLabel(off('2026-01-02', '2026-01-05'))).toBe('Fri 2 Jan to Mon 5 Jan');
  });
});

it('cuts a pill straight where it goes on, and rounds it where it ends', () => {
  expect(pillPiece(2, 2, 0, 6, 50, 40)).toEqual({ left: 105, width: 40, startCorner: 20, endCorner: 20 });
  expect(pillPiece(5, 9, 0, 6, 50, 40)).toEqual({ left: 255, width: 95, startCorner: 20, endCorner: 0 });
  expect(pillPiece(-2, 2, 0, 6, 50, 40)).toEqual({ left: 0, width: 145, startCorner: 0, endCorner: 20 });
  // From the month before, whose days are not shown.
  expect(pillPiece(-4, 4, 3, 6, 50, 40)).toMatchObject({ left: 150, startCorner: 0 });
  // Nothing is left over in the next week, even where a day is narrower than the pill.
  expect(pillPiece(-3, -1, 0, 6, 38, 40)).toBeNull();
  expect(pillPiece(7, 9, 0, 6, 38, 40)).toBeNull();
});

describe('picking days off', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function open(start: DaysOff[] = []) {
    let saved = start;
    const changes = jest.fn();
    function Host() {
      const [value, setValue] = useState(start);
      return createElement(DaysOffPicker, { value, day: TODAY, onChange: (v: DaysOff[]) => (changes(), (saved = v), setValue(v)) });
    }
    let tree!: renderer.ReactTestRenderer;
    act(() => void (tree = renderer.create(createElement(ThemeProvider, { choice: 'light', onChoice: () => undefined, children: createElement(Host) }))));
    const measure = () =>
      act(() => tree.root.findAll((n) => typeof n.type === 'string' && !!n.props.onLayout).forEach((n) => n.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 350, height: 44 } } })));
    measure();
    const button = (label: string) => tree.root.findAll((n) => n.props.accessibilityLabel === label && !!n.props.onPress)[0];
    const words = () => JSON.stringify(tree.toJSON());
    return {
      changes,
      words,
      measure,
      has: (label: string) => !!button(label),
      state: (label: string) => tree.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityLabel === label)[0].props.accessibilityState,
      tap: (label: string) => act(() => button(label).props.onPress()),
      startOver: () => act(() => tree.root.findAll((n) => n.props.label === 'Start over')[0].props.onPress()),
      settle: () => act(() => void jest.advanceTimersByTime(1000)),
      saved: () => saved,
      pills: () =>
        tree.root
          .findAll((n) => typeof n.type === 'string' && StyleSheet.flatten(n.props.style)?.borderTopLeftRadius !== undefined)
          .map((n) => StyleSheet.flatten(n.props.style))
          .map((s) => [s.left, s.width]),
      close: () => act(() => tree.unmount()),
    };
  }

  it('saves one break on the second tap, in either order', () => {
    const p = open();
    expect(p.words()).toContain('Tap the first day.');
    p.tap('Saturday 14 March');
    expect(p.changes).not.toHaveBeenCalled();
    expect(p.words()).toContain('Tap the last day');
    expect(p.state('Saturday 14 March, first day chosen').selected).toBe(true);
    p.tap('Thursday 12 March');
    expect(p.changes).toHaveBeenCalledTimes(1);
    expect(p.saved()).toEqual([off('2026-03-12', '2026-03-14')]);
    // Starts as the day that was tapped, and runs out from there.
    expect(p.pills()).toEqual([[255, 40]]);
    p.settle();
    expect(p.pills()).toEqual([[155, 140]]);
    expect(p.has('Friday 13 March, day off')).toBe(true);
    expect(p.has('Remove Thu 12 Mar to Sat 14 Mar')).toBe(true);
    expect(p.words()).toContain('Tap the first day.');
    p.close();
  });

  it('takes the same day twice as one day off', () => {
    const p = open();
    p.tap('Saturday 14 March');
    p.tap('Saturday 14 March, first day chosen');
    expect(p.saved()).toEqual([off('2026-03-14')]);
    p.close();
  });

  it('starts over without saving, and removes a break', () => {
    const p = open([off('2026-03-20', '2026-03-24')]);
    expect(p.pills()).toEqual([[205, 145], [0, 95]]);
    p.tap('Saturday 14 March');
    p.startOver();
    p.settle();
    expect(p.words()).toContain('Tap the first day.');
    expect(p.words()).not.toContain('Start over');
    expect(p.changes).not.toHaveBeenCalled();
    p.tap('Remove Fri 20 Mar to Tue 24 Mar');
    p.settle();
    expect(p.saved()).toEqual([]);
    expect(p.pills()).toEqual([]);
    expect(p.has('Remove Fri 20 Mar to Tue 24 Mar')).toBe(false);
    p.close();
  });
});
