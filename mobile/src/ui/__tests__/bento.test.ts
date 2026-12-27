import { createElement, useState } from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useFades } from '../motion';
import { Bento, usePanelWidth } from '../bento';

let mockWindow = 375;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: mockWindow, height: 800 }) }));
jest.mock('../shell', () => ({ useWide: () => mockWindow >= 960 }));
jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: false, c: { surf: '#ffffff' } }) }));

const mount = (el: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => void (tree = create(el)));
  return tree;
};

describe('panels', () => {
  const seen: Record<string, number> = {};
  const Item = ({ name }: { name: string; weight?: number }) => {
    seen[name] = usePanelWidth();
    return null;
  };
  const draw = (window: number, names: string, weight = 1) => {
    mockWindow = window;
    for (const k of Object.keys(seen)) delete seen[k];
    const tree = mount(createElement(Bento, null, [...names].map((n, i) => createElement(Item, { key: n, name: n, weight: i ? 1 : weight }))));
    const necks = tree.root.findAll((n) => (n.type as unknown) === 'RNSVGPath').length;
    act(() => tree.unmount());
    return necks;
  };

  it('lie under each other on a phone, as wide as the page', () => {
    expect(draw(375, 'abc')).toBe(0);
    expect(seen).toEqual({ a: 291, b: 291, c: 291 });
  });

  it('are one shape in a grid, every row filled', () => {
    // One neck between neighbours, and one from each row to the next.
    expect(draw(820, 'abcd')).toBe(2 + 1);
    expect(seen.a + seen.b + 4 * 18 + 20).toBeCloseTo(820 - 48);
    draw(820, 'ab', 2);
    expect(seen.a).toBeGreaterThan(seen.b);
  });

  it('never leave one alone under rows of three', () => {
    expect(draw(1280, 'abcd')).toBe(1 + 1 + 1);
    expect(seen.c).toBeCloseTo(seen.d);
  });
});

describe('colours that fade in', () => {
  let shown: Record<string, number>;
  let set: (on: Record<string, boolean>) => void;
  const Fades = ({ first }: { first: Record<string, boolean> }) => {
    const [on, setOn] = useState(first);
    set = setOn;
    shown = useFades(on, 400);
    return null;
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

  it('are there at once in a new drawing, and take their time after that', () => {
    mount(createElement(Fades, { first: { ab: true, bc: false } }));
    expect(shown).toEqual({ ab: 1, bc: 0 });
    act(() => set({ ab: false, bc: true }));
    let last = 0;
    for (let i = 0; i < 20; i++) {
      wait(16);
      expect(shown.bc - last).toBeLessThan(0.1);
      last = shown.bc;
    }
    expect(last).toBeGreaterThan(0.6);
    // Let go halfway, it turns round from where it is.
    act(() => set({ ab: true, bc: false }));
    expect(shown.bc).toBeCloseTo(last, 1);
    wait(600);
    expect(shown).toEqual({ ab: 1, bc: 0 });
  });
});
