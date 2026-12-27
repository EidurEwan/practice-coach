import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { Circle } from 'react-native-svg';
import { joint } from '../metaball';
import { Blob, easeInOut, mixBlob, pairBlobs } from '../motion';
import { Strand } from '../strand';
import { END, fallAt, grip, restBlobs, strandRules } from '../strandShape';

jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: false }) }));

const rows = (keys: string, joined = true) => [...keys].map((key) => ({ key, color: '#000', joined }));
const rest = (keys: string, joined = true, heights = {}) => restBlobs(rows(keys, joined), heights, 10, 46);
const move = (from: Blob[], to: Blob[], above = false) => pairBlobs(from, to, strandRules(() => from, to, 10, above));

describe('a strand', () => {
  it('puts each dot in the middle of its row, wrapped or not', () => {
    expect(rest('abc', true, { a: 46, b: 70, c: 46 }).map((b) => b.y)).toEqual([23, 81, 139, 162]);
  });

  it('takes a new row to be as tall as the shortest one already measured', () => {
    expect(rest('abc', true, { a: 52, b: 76 }).map((b) => b.y)).toEqual([26, 90, 154, 180]);
    expect(rest('')).toMatchObject([{ key: END, y: 0 }]);
  });

  it('buds a new drop off the one above, which keeps hold of the one below', () => {
    const [a, c, b] = move(rest('ab'), rest('acb'));
    expect(c.from.y).toBe(a.from.y);
    expect(c.from.r).toBeCloseTo(9.6);
    expect(c.from.x).toBe(1);
    expect(b.from.y).toBe(69);
  });

  it('lets a new first drop bud off the one below, or fall in from above', () => {
    expect(move(rest('a'), rest('ca'))[0].from).toMatchObject({ y: 23 });
    expect(move(rest('a'), rest('ca'), true)[0].from).toMatchObject({ y: 0, x: 0 });
    // Unseen for the first half, while the one falling to it is still on its way.
    expect(mixBlob(move(rest('a'), rest('ca'), true)[0], easeInOut(0.55)).r).toBe(0);
    expect(move(rest(''), rest('c'))[0].from).toMatchObject({ y: 23, r: 0 });
  });

  it('draws a removed drop into its neighbour, and leaves the last one to shrink', () => {
    const pairs = move(rest('abc'), rest('ac'));
    expect(pairs.map((p) => p.to.key)).toEqual(['a', 'b', 'c', END]);
    expect(pairs[1].to).toMatchObject({ y: 23, x: 1 });
    expect(move(rest('ab'), rest('b'))[0].to).toMatchObject({ y: 23 });
    expect(move(rest('a'), rest(''))[0].to.r).toBe(0);
  });

  it('starts a new movement from where an unfinished one had got to', () => {
    const half = move(rest('a'), rest('ba'), true).map((p) => mixBlob(p, 0.5));
    const pairs = move(half, rest('cba'), true);
    expect(pairs[1].from).toEqual(half[0]);
    expect(pairs[2].from).toEqual(half[1]);
  });

  it('forms a joint from nothing up to exactly the one at rest', () => {
    const [a, b] = rest('ab').map((d) => ({ x: 10, y: d.y, r: d.r }));
    const waist = (hold: number) => {
      const j = joint(grip(a, hold), grip(b, hold), 62);
      return j ? Math.abs(j.p1[0] - j.p2[0]) : 0;
    };
    const widths = [0, 0.25, 0.5, 0.75, 1].map(waist);
    expect(widths).toEqual(widths.slice().sort((x, y) => x - y));
    expect(widths[0]).toBe(0);
    expect(joint(grip(a, 1), grip(b, 1), 62)).toEqual(joint(a, b, 62));
  });
});

it('drops from inside the button to the top of the list, and is gone', () => {
  const button = { x: 300, y: 34 };
  expect(fallAt(0, button, 10, 48)).toEqual({ x: 300, y: 34, r: 12 });
  expect(fallAt(1, button, 10, 48)).toEqual({ x: 10, y: 82, r: 0 });
});

describe('the strand on screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const strand = (keys: string, props = {}) => React.createElement(Strand, { rows: [...keys].map((key) => ({ key, color: `#${key.repeat(3)}`, joined: true, children: null })), ...props });
  const dots = (tree: ReactTestRenderer) =>
    Object.fromEntries(tree.root.findAllByType(Circle).map(({ props }) => [props.fill[1], [Math.round(props.cy * 10) / 10, Math.round(props.r * 10) / 10]]));
  const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const mount = (el: React.ReactElement) => {
    let tree!: ReactTestRenderer;
    act(() => void (tree = create(el)));
    return tree;
  };
  const settled = (keys: string) => Object.fromEntries([...keys].map((key, i) => [key, [23 + 46 * i, 10]]));

  it('is simply there when opened, unless it is told that it arrives', () => {
    expect(dots(mount(strand('ab')))).toEqual(settled('ab'));
    const late = mount(strand('ab', { arriving: true }));
    expect(dots(late)).toMatchObject({ a: [23, 0], b: [69, 0] });
    wait(500);
    expect(dots(late)).toEqual(settled('ab'));
  });

  it('moves for a new row and a removed one, and ends as if it had never moved', () => {
    const tree = mount(strand('ab'));
    act(() => tree.update(strand('acb')));
    expect(dots(tree)).toEqual({ a: [23, 10], c: [23, 9.6], b: [69, 10] });
    wait(200);
    act(() => tree.update(strand('cb')));
    expect(Object.keys(dots(tree)).sort()).toEqual(['a', 'b', 'c']);
    wait(500);
    // Every strand names its own gradients.
    const drawn = (x: ReactTestRenderer) => JSON.stringify(x.toJSON()).replace(/dr\w+"/g, '');
    expect(drawn(tree)).toBe(drawn(mount(strand('cb'))));
  });

  it('takes five in a row, faster than they land', () => {
    const tree = mount(strand('', { fromAbove: true }));
    for (const keys of ['a', 'ba', 'cba', 'dcba', 'edcba']) {
      act(() => tree.update(strand(keys, { fromAbove: true })));
      wait(80);
    }
    wait(500);
    expect(dots(tree)).toEqual(settled('edcba'));
  });
});
