import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { Pages } from '../Pages';
import { Route } from '../router';

const mockTheme = { reduceMotion: false };
jest.mock('../../theme/theme', () => ({ useTheme: () => mockTheme }));

/** Moves under way. They end when a test says so. */
let moves: { end: () => void; stopped: boolean }[] = [];
let log: string[] = [];
let count = 0;

/** Says which instance it is, so a remount shows. */
function Probe({ route }: { route: Route }) {
  const [id] = useState(() => ++count);
  useEffect(() => {
    log.push(`+${route.name}`);
    return () => void log.push(`-${route.name}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Text>{`${route.name}${route.name === 'add' ? (route.subject ?? '') : ''}#${id}`}</Text>;
}

const draw = (route: Route) => <Probe route={route} />;
const at = (route: Route) => <Pages route={route} pageKey={route.name} render={draw} />;

let tree: renderer.ReactTestRenderer;
const open = (name: 'today' | 'plan' | 'subjects' | 'session' | 'add', subject?: string) => {
  const el = at({ name, subject } as Route);
  act(() => {
    if (tree) tree.update(el);
    else tree = renderer.create(el);
  });
};

/** Each page in order, the one on its way out in brackets. */
const shown = () => {
  const box = tree.toJSON() as renderer.ReactTestRendererJSON;
  return (box.children as renderer.ReactTestRendererJSON[]).map((p) => {
    const words = (p.children![0] as renderer.ReactTestRendererJSON).children![0];
    const away = StyleSheet.flatten(p.props.style).pointerEvents === 'none';
    expect(!!p.props.accessibilityElementsHidden).toBe(away);
    return away ? `(${words})` : words;
  });
};

beforeEach(() => {
  tree = undefined as unknown as renderer.ReactTestRenderer;
  [moves, log, count] = [[], [], 0];
  mockTheme.reduceMotion = false;
  jest.spyOn(Animated, 'parallel').mockImplementation(() => {
    let done: Animated.EndCallback | undefined;
    const move = { end: () => act(() => done?.({ finished: true })), stopped: false };
    return {
      start: (cb) => {
        done = cb;
        moves.push(move);
      },
      stop: () => {
        move.stopped = true;
        done?.({ finished: false });
      },
      reset: () => undefined,
    };
  });
});
afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
});

describe('Pages', () => {
  test('nothing moves when the app opens', () => {
    open('today');
    expect(shown()).toEqual(['today#1']);
    expect(moves).toHaveLength(0);
  });

  test('the old page stays, with its own route, until the move is over', () => {
    open('add', 'maths');
    open('plan');
    expect(shown()).toEqual(['(addmaths#1)', 'plan#2']);
    moves[0].end();
    expect(shown()).toEqual(['plan#2']);
    expect(log).toEqual(['+add', '+plan', '-add']);
  });

  test('turning round midway brings the same page back, in the same place', () => {
    open('today');
    open('plan');
    open('today');
    expect(shown()).toEqual(['today#1', '(plan#2)']);
    expect(moves[0].stopped).toBe(true);
    // The end of a move that was overtaken changes nothing.
    moves[0].end();
    expect(shown()).toEqual(['today#1', '(plan#2)']);
    moves[1].end();
    expect(shown()).toEqual(['today#1']);
    expect(log).toEqual(['+today', '+plan', '-plan']);
  });

  test('a third page midway leaves only one on its way out', () => {
    open('today');
    open('plan');
    open('subjects');
    expect(shown()).toEqual(['(plan#2)', 'subjects#3']);
    moves[1].end();
    expect(shown()).toEqual(['subjects#3']);
  });

  test('back and forth ends with one page', () => {
    open('today');
    for (const name of ['plan', 'today', 'plan', 'today', 'plan'] as const) open(name);
    expect(shown()).toEqual(['(today#1)', 'plan#2']);
    moves[moves.length - 1].end();
    expect(shown()).toEqual(['plan#2']);
  });

  test('screens that hand over their drops change in one commit, even midway', () => {
    open('plan');
    open('today');
    open('session');
    expect(shown()).toEqual(['session#3']);
    expect(moves).toHaveLength(1);
    expect(moves[0].stopped).toBe(true);
  });

  test('a new route for the same page is a change to it, not a move', () => {
    open('add', 'maths');
    open('add', 'french');
    expect(shown()).toEqual(['addfrench#1']);
    expect(moves).toHaveLength(0);
  });

  test('with reduced motion pages swap at once', () => {
    mockTheme.reduceMotion = true;
    open('today');
    open('plan');
    expect(shown()).toEqual(['plan#2']);
    expect(moves).toHaveLength(0);
  });
});
