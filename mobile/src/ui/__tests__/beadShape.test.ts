import { createElement, ReactElement } from 'react';
import renderer, { act } from 'react-test-renderer';
import { Circle as SvgCircle } from 'react-native-svg';
import { ThemeProvider } from '../../theme/theme';
import { AnswerBeads, StepDots, takeIn } from '../beads';
import { beadRow, gulp, HOLDER, leanBeads, stepDots } from '../beadShape';
import { joint, jointPath } from '../metaball';

describe('the answers', () => {
  it('leaves room for a held bead, and for the other row, inside a phone 320 wide', () => {
    for (const count of [2, 4] as const) {
      const { beads, width, height, room } = beadRow(count, 320 / 390);
      expect(width + 2 * room.side).toBeLessThanOrEqual(320);
      for (const held of beads) {
        for (const b of leanBeads(beads, { [held.key]: 1.1 })) {
          expect(b.x - b.r).toBeGreaterThanOrEqual(-room.side);
          expect(b.x + b.r).toBeLessThanOrEqual(width + room.side);
          expect(b.y - b.r).toBeGreaterThanOrEqual(-room.top);
          expect(b.y + b.r).toBeLessThanOrEqual(height + room.bottom);
        }
      }
    }
  });

  it('swells the held bead, draws its neighbours in, and changes nothing at rest', () => {
    const { beads } = beadRow(4, 1);
    expect(leanBeads(beads, {})).toEqual(beads);
    const [a, b, c, d] = leanBeads(beads, { b: 1 });
    expect(b.r).toBeGreaterThan(beads[1].r);
    expect(a.r).toBeLessThan(beads[0].r);
    expect(a.x).toBeGreaterThan(beads[0].x);
    expect(c.x).toBeLessThan(beads[2].x);
    expect(d).toEqual(beads[3]);
    expect(b.r + c.r - (c.x - b.x)).toBeGreaterThan(beads[1].r + beads[2].r - (beads[2].x - beads[1].x));
  });

  it('keeps a holder in the row of two for every bead that is not in it', () => {
    const two = beadRow(2, 1).beads.map((b) => b.key);
    for (const { key } of beadRow(4, 1).beads) expect(two).toContain(two.includes(key) ? key : HOLDER[key]);
  });

  it('takes an answer in from rest and back to rest', () => {
    expect(gulp(0)).toBeCloseTo(0);
    expect(gulp(1)).toBeCloseTo(0);
    expect(gulp(0.2)).toBeGreaterThan(0.5);
    expect(gulp(0.7)).toBeLessThan(0);
  });
});

describe('the steps', () => {
  it('starts with an empty ring, ends fused, and only joins on the way', () => {
    expect(stepDots(0)).toMatchObject({ second: { x: 35, r: 0 }, neck: null });
    expect(stepDots(0.4).neck).toBeNull();
    const { first, second, neck } = stepDots(1);
    expect(second).toEqual({ x: 33, y: 9, r: 9 });
    expect(neck).toBe(jointPath(joint(first, second, 40)!));
    for (let p = 0; p <= 1; p += 0.05) expect(stepDots(p).neck ?? '').not.toMatch(/NaN|Infinity/);
  });
});

describe('one screen taking over from another', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const page = (key: string, child: ReactElement | null) => createElement(ThemeProvider, { choice: 'light', onChoice: () => undefined, children: child && createElement(child.type, { ...(child.props as object), key }) });
  const show = (tree: renderer.ReactTestRenderer | null, key: string, child: ReactElement | null) => {
    let out = tree;
    act(() => {
      if (out) out.update(page(key, child));
      else out = renderer.create(page(key, child));
    });
    return out!;
  };
  const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const sizes = (tree: renderer.ReactTestRenderer) => tree.root.findAllByType(SvgCircle).map((c) => c.props.r as number);
  const four = createElement(AnswerBeads, { count: 4, k: 1, held: null });
  const two = createElement(AnswerBeads, { count: 2, k: 1, held: null });

  it('splits two beads into four and merges them again', () => {
    const tree = show(null, 'homework', two);
    expect(sizes(tree)).toEqual([66, 72]);
    show(tree, 'topic', four);
    expect(sizes(tree)).toEqual([66, 66, 72, 72]);
    wait(1000);
    expect(sizes(tree)).toEqual([37, 40.5, 44.5, 49.5]);
    show(tree, 'homework again', two);
    expect(sizes(tree)).toEqual([37, 40.5, 44.5, 49.5]);
    wait(1000);
    expect(sizes(tree)).toEqual([66, 72]);
    act(() => tree.unmount());
  });

  it('shows the answer going in on the next card, and only there', () => {
    const tree = show(null, 'one', four);
    takeIn(1);
    show(tree, 'two', four);
    wait(100);
    expect(sizes(tree)[1]).toBeGreaterThan(41);
    wait(1000);
    expect(sizes(tree)).toEqual([37, 40.5, 44.5, 49.5]);
    takeIn(1);
    show(tree, 'none', null);
    show(tree, 'three', four);
    wait(100);
    expect(sizes(tree)).toEqual([37, 40.5, 44.5, 49.5]);
    act(() => tree.unmount());
  });

  it('fills the second step on the way there, lets go on the way back, and is still on opening', () => {
    const dots = (step: number) => createElement(StepDots, { step });
    const tree = show(null, '1', dots(1));
    wait(200);
    expect(sizes(tree)).toEqual([6, 9]);
    show(tree, '2', dots(2));
    expect(sizes(tree)).toEqual([6, 9]);
    wait(1000);
    expect(sizes(tree)).toEqual([9, 9]);
    show(tree, '1 again', dots(1));
    expect(sizes(tree)).toEqual([9, 9]);
    wait(1000);
    expect(sizes(tree)).toEqual([6, 9]);
    act(() => tree.unmount());
  });
});
