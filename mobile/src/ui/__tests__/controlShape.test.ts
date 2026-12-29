import { createElement, FunctionComponent } from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../theme/theme';
import { ahead, behind, covered, fillInset, mixHex, splitCircle, stretchPath } from '../controlShape';
import { DayPicker } from '../DayPicker';
import { Chip, Segmented, Toggle } from '../primitives';

const bar = { width: 80, height: 44, top: 4, corner: 22 };

describe('a travelling control', () => {
  it('starts and ends whole, with its front never behind its back', () => {
    for (const ease of [ahead, behind]) {
      expect(ease(0)).toBe(0);
      expect(ease(1)).toBe(1);
    }
    for (let t = 0; t <= 1; t += 0.05) expect(ahead(t)).toBeGreaterThanOrEqual(behind(t));
  });

  it('is a plain bar at rest and has a waist when stretched', () => {
    const ys = (d: string) => [...d.matchAll(/C[^CAVZ]+/g)].map((m) => Number(m[0].slice(1).split(' ')[5]));
    expect(ys(stretchPath(4, 4, bar))).toEqual([4, 4, 48, 48]);
    const [top, , bottom] = ys(stretchPath(60, 4, bar));
    expect(top).toBeGreaterThan(4);
    expect(bottom).toBeLessThan(48);
    expect(bottom - top).toBeGreaterThan(20);
  });

  it('only gets longer when it is round, with no pinch in the middle', () => {
    const ys = (d: string) => [...d.matchAll(/C[^CAVZ]+/g)].map((m) => Number(m[0].slice(1).split(' ')[5]));
    expect(ys(stretchPath(52, 4, { ...bar, width: 44 }))).toEqual([4, 4, 48, 48]);
  });

  it('draws the same whichever way it goes, and never breaks into NaN', () => {
    expect(stretchPath(4, 90, bar)).toBe(stretchPath(90, 4, bar));
    for (let x = 0; x < 300; x += 7) expect(stretchPath(x, 4, { ...bar, height: 26, width: 26 })).not.toMatch(/NaN|Infinity/);
  });

  it('knows what it lies over', () => {
    expect([0, 1, 2].map((i) => covered(i, 1, 1))).toEqual([0, 1, 0]);
    expect([0, 1, 2].map((i) => covered(i, 1.5, 0))).toEqual([1, 1, 0.5]);
  });

  it('shrinks its two ends as they part', () => {
    const at = (x: number) => ({ x, y: 0, r: 20 });
    expect(splitCircle(at(0), at(0))[0].r).toBe(20);
    expect(splitCircle(at(0), at(300)).map((c) => c.r)).toEqual([16, 16]);
  });
});

it('fills a chip from a round drop in the middle out to its edges', () => {
  expect(fillInset(0, 100, 44)).toEqual({ x: 50, y: 22 });
  expect(fillInset(0.2, 100, 44)).toEqual({ x: 40, y: 12 });
  expect(fillInset(0.6, 100, 44)).toEqual({ x: 20, y: 0 });
  expect(fillInset(1, 100, 44)).toEqual({ x: 0, y: 0 });
});

it('mixes colours, and gives back the exact ones at each end', () => {
  expect(mixHex('#fff', '#000000', 0)).toBe('#fff');
  expect(mixHex('#ffffff', '#000000', 1)).toBe('#000000');
  expect(mixHex('#000000', '#ff8000', 0.5)).toBe('#804000');
});

describe('the controls themselves', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const noop = () => undefined;

  /** What is drawn at rest, a third of the way to a new state, and once there. */
  function change<P extends object>(Control: FunctionComponent<P>, before: P, after: P) {
    const node = (props: P) => createElement(ThemeProvider, { choice: 'light', onChoice: noop, children: createElement(Control, props) });
    let tree!: renderer.ReactTestRenderer;
    const measure = () =>
      act(() => {
        const seen = new Set<unknown>();
        tree.root.findAll((n) => typeof n.type === 'string' && !!n.props.onLayout).forEach((n) => {
          if (seen.has(n.props.onLayout)) return;
          seen.add(n.props.onLayout);
          n.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 52 } } });
        });
      });
    const drawn = () => JSON.stringify(tree.toJSON());
    act(() => void (tree = renderer.create(node(before))));
    measure();
    const start = drawn();
    act(() => void tree.update(node(after)));
    act(() => void jest.advanceTimersByTime(140));
    const during = drawn();
    act(() => void jest.advanceTimersByTime(1000));
    const end = drawn();
    act(() => void tree.update(node(before)));
    act(() => void jest.advanceTimersByTime(1000));
    const back = drawn();
    act(() => tree.unmount());
    return { start, during, end, back };
  }

  const seg = { onChange: noop, options: ['a', 'b', 'c'].map((key) => ({ key, label: key })) };
  const cases = {
    toggle: () => change(Toggle, { value: false, onChange: noop }, { value: true, onChange: noop }),
    segmented: () => change(Segmented, { ...seg, value: 'a' }, { ...seg, value: 'c' }),
    'a day': () => change(DayPicker, { value: '2026-03-04', onChange: noop }, { value: '2026-03-12', onChange: noop }),
    'a first day': () => change(DayPicker, { value: null, min: '2026-03-01', onChange: noop }, { value: '2026-03-12', min: '2026-03-01', onChange: noop }),
  };

  it.each(Object.entries(cases))('%s is drawn as a drop only while it moves', (_, run) => {
    const { start, during, end, back } = run();
    // The month's two arrows are drawn too, so it is the one more that counts.
    const drawings = (s: string) => s.split('RNSVGSvgView').length;
    expect(drawings(during)).toBe(drawings(start) + 1);
    expect(drawings(end)).toBe(drawings(start));
    expect(end).not.toBe(start);
    expect(back).toBe(start);
  });

  it('a chip shows its label in both colours only while it fills', () => {
    const { start, during, end, back } = change(Chip, { label: 'Maths', selected: false }, { label: 'Maths', selected: true });
    const labels = (s: string) => s.match(/"children":\["Maths"\]/g)?.length;
    expect([start, during, end, back].map(labels)).toEqual([1, 2, 1, 1]);
    expect(back).toBe(start);
  });
});
