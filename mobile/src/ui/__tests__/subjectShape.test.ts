import { act, createElement } from 'react';
import { View } from 'react-native';
import { create, ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import { dropPath, packSubjects } from '../metaball';
import { SubjectDome, SubjectDrops, SubjectItem, useOpenedFrom } from '../subjectDrops';
import { inside, mixShape, nearest, neck, restDome, shift } from '../subjectShape';

let mockStill = false;
jest.mock('../../theme/theme', () => ({ useTheme: () => ({ reduceMotion: mockStill, c: { tx: '#000' } }) }));

describe('the shapes a subject takes', () => {
  it('starts and ends exactly in place', () => {
    const circle = { x: 80, y: 300, r: 60, stretch: 0 };
    const rest = restDome(390, 240);
    expect(rest.y + rest.r).toBeCloseTo(240);
    expect(mixShape(circle, rest, 0)).toEqual(circle);
    expect(dropPath(mixShape(circle, rest, 1))).toBe(dropPath(rest));
  });

  it('buds from inside the nearest circle', () => {
    const near = { x: 100, y: 0, r: 40 };
    const c = { x: 200, y: 0, r: 40 };
    expect(nearest(c, [{ x: 0, y: 0, r: 40 }, near])).toBe(near);
    expect(nearest(c, [])).toBeNull();
    expect(inside(near, c)).toEqual({ x: 120, y: 0 });
  });

  it('thins as they part and is gone before they rest', () => {
    const a = { x: 0, y: 0, r: 70 };
    let last = neck(a, { x: 125, y: 0, r: 55 })!.half;
    for (let gap = 0; gap < 8; gap += 0.01) {
      const n = neck(a, { x: 125 + gap, y: 0, r: 55 });
      const half = n?.half ?? 0;
      expect(half).toBeLessThanOrEqual(last);
      expect(last - half).toBeLessThan(1);
      last = half;
    }
    expect(last).toBe(0);
  });

  it('never breaks into NaN, at any distance or size', () => {
    for (const r of [0, 1, 4, 31, 116]) {
      for (let d = 0; d < 220; d += 1) expect(neck({ x: 0, y: 0, r: 70 }, { x: d, y: d / 3, r })?.d ?? '').not.toMatch(/NaN|Infinity/);
    }
  });

  it('never joins subjects at rest', () => {
    for (const width of [272, 342, 382]) {
      const { circles } = packSubjects([1, 30, 4, 0, 12, 7].map((topics, i) => ({ name: `Subject ${i}`, topics })), width);
      circles.forEach((a, i) => circles.slice(i + 1).forEach((b) => expect(neck(a, b)).toBeNull()));
    }
  });
});

describe('between the list and a page', () => {
  const item = (id: string, topics = 3): SubjectItem => ({ id, name: id, color: `#${id}`, topics, icon: 'book', percent: 0, label: id });
  const items = [item('aaa'), item('bbb', 9)];
  let page: ReactTestRenderer;

  const Page = ({ id }: { id: string }) => createElement(SubjectDome, { id, color: `#${id}`, width: 390, height: 240, from: useOpenedFrom(id) });
  const list = (subjects = items) => createElement(SubjectDrops, { key: 'list', subjects, onOpen: () => undefined });
  const subject = (id: string) => createElement(Page, { key: id, id });
  /** What is filled. Outlines have no fill. */
  const paths = () => page.root.findAll((n) => (n.type as unknown) === 'RNSVGPath' && !!n.props.fill).map((n) => n.props.d as string);
  const show = (el: React.ReactElement) =>
    act(() => {
      if (page) page.update(el);
      else page = create(el);
    });
  const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
  const button = (id: string): ReactTestInstance => page.root.findAll((n) => n.props.accessibilityLabel === id && n.props.onPress)[0];
  const wrappers = () => page.root.findAll((n) => (n.type as unknown) === 'View' && JSON.stringify(n.props.style ?? null).includes('"transform":[{"translateX"'));

  // The stand-in for a View cannot be measured.
  beforeAll(() => Object.assign(View.prototype, { getBoundingClientRect: () => ({ x: 24, y: 90, width: 342, height: 400 }) }));
  beforeEach(() => {
    jest.useFakeTimers();
    mockStill = false;
    page = undefined as unknown as ReactTestRenderer;
  });
  afterEach(() => {
    act(() => page.unmount());
    jest.useRealTimers();
  });

  const rest = dropPath(restDome(390, 240));

  it('grows the tapped circle into the dome, and shrinks it back', () => {
    show(list());
    expect(paths()).toEqual([]);
    act(() => button('bbb').props.onPress());
    show(subject('bbb'));
    expect(paths()).toEqual([dropPath(packSubjects(items, 342).circles[1])]);
    wait(1000);
    expect(paths()).toEqual([rest]);

    show(list());
    expect(paths()).toEqual([dropPath(shift(restDome(390, 240), 24, 90))]);
    // A tap is taken, and the drop turns round, before it has finished.
    wait(200);
    act(() => button('bbb').props.onPress());
    show(subject('bbb'));
    expect(paths()[0]).not.toBe(rest);
    wait(1000);
    show(list());
    wait(1000);
    expect(paths()).toEqual([]);
    expect(wrappers()).toHaveLength(0);
  });

  it('is simply there when opened any other way, or with reduced motion', () => {
    show(subject('aaa'));
    expect(paths()).toEqual([rest]);
    show(list([items[1]]));
    expect(paths()).toEqual([]);
    mockStill = true;
    act(() => button('bbb').props.onPress());
    show(subject('bbb'));
    expect(paths()).toEqual([rest]);
    show(list());
    expect(paths()).toEqual([]);
  });

  it('buds a new circle off a neighbour, and comes to rest with nothing between them', () => {
    show(list());
    show(list([...items, item('ccc')]));
    expect(wrappers().length).toBeGreaterThan(0);
    let necks = 0;
    for (let i = 0; i < 30; i++) {
      wait(16);
      necks += paths().length;
    }
    expect(necks).toBeGreaterThan(0);
    expect(paths()).toEqual([]);
    expect(wrappers()).toHaveLength(0);
    show(list());
    wait(600);
    expect(wrappers()).toHaveLength(0);
    expect(paths()).toEqual([]);
  });
});
