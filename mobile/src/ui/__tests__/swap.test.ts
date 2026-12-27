import { createElement as h } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { motion } from '../../theme/tokens';
import { Arrive, Unfold } from '../swap';

let mockReduce = false;
jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: mockReduce }) }));

const words = (s: string | null) => h(Unfold, null, s ? h(Text, null, s) : null);

/** The outer view's height: a number while it moves, undefined at rest, null once it is gone. */
const heightOf = (tree: renderer.ReactTestRenderer) => {
  const outer = tree.root.findAllByType(View)[0];
  return outer ? StyleSheet.flatten(outer.props.style)?.height : null;
};
const layout = (tree: renderer.ReactTestRenderer, height: number) =>
  act(() => tree.root.findAllByType(View)[1].props.onLayout({ nativeEvent: { layout: { height } } }));
const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
const mount = (node: React.ReactElement) => {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(node);
  });
  return tree;
};

describe('what opens in place', () => {
  beforeEach(() => {
    mockReduce = false;
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('is simply there when the page opens with it', () => {
    expect(heightOf(mount(words('a')))).toBeUndefined();
  });

  it('makes room bit by bit, then lets go of its height', () => {
    const tree = mount(words(null));
    expect(heightOf(tree)).toBeNull();
    act(() => tree.update(words('a')));
    expect(heightOf(tree)).toBe(0);
    layout(tree, 100);
    wait(motion.disclose / 2);
    expect(heightOf(tree)).toBeGreaterThan(0);
    expect(heightOf(tree)).toBeLessThan(100);
    wait(motion.disclose);
    expect(heightOf(tree)).toBeUndefined();
  });

  it('keeps what it held while it closes, and then is gone', () => {
    const tree = mount(words('a'));
    layout(tree, 100);
    act(() => tree.update(words(null)));
    expect(heightOf(tree)).toBe(100);
    expect(tree.root.findByType(Text).props.children).toBe('a');
    wait(motion.disclose * 2);
    expect(heightOf(tree)).toBeNull();
  });

  it('ends as last asked when tapped back and forth', () => {
    const tree = mount(words('a'));
    layout(tree, 100);
    for (const s of [null, 'b', null, 'c']) {
      act(() => tree.update(words(s)));
      wait(40);
    }
    wait(motion.disclose * 2);
    expect(heightOf(tree)).toBeUndefined();
    expect(tree.root.findByType(Text).props.children).toBe('c');
  });

  it('does not move with reduced motion', () => {
    mockReduce = true;
    const tree = mount(words(null));
    act(() => tree.update(words('a')));
    expect(heightOf(tree)).toBeUndefined();
    act(() => tree.update(words(null)));
    expect(heightOf(tree)).toBeNull();
  });
});

describe('what arrives from the side', () => {
  const xOf = (from: number) => {
    const tree = mount(h(Arrive, { from, children: h(Text, null, 'a') }));
    const x = StyleSheet.flatten(tree.root.findAllByType(View)[0].props.style)?.transform;
    act(() => tree.unmount());
    return x;
  };

  it('has no offset when the page has just opened, or with reduced motion', () => {
    mockReduce = false;
    expect(xOf(0)).toBeUndefined();
    expect(xOf(22)).toBeDefined();
    mockReduce = true;
    expect(xOf(22)).toBeUndefined();
  });
});
