import { createElement as h, Fragment } from 'react';
import { View } from 'react-native';
import renderer, { act, ReactTestRenderer } from 'react-test-renderer';
import { EntryLine } from '../adding';
import { BAR, barLayout, barNeck } from '../barShape';
import { Circle, dropPath, joint } from '../metaball';
import { easeInOut } from '../motion';
import { BarPlace, dropField, fly, FlyingDrop, flyingDrop, land, placeBar, placeField, PlusFlight, tint, travel, useFlight } from '../plusFlight';
import { TabBar } from '../shell';

let mockStill = false;
let mockRoute = 'today';
jest.mock('../../theme/theme', () => ({
  useTheme: () => ({ c: jest.requireActual('../../theme/tokens').LIGHT, dark: false, reduceMotion: mockStill }),
}));
jest.mock('../../store/store', () => ({ useStore: () => ({}) }));
jest.mock('../../nav/router', () => ({ useNav: () => ({ route: { name: mockRoute }, guide: null, go: () => undefined }), showsTabs: () => true }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const steps = Array.from({ length: 201 }, (_, i) => i / 200);
const phones: [number, number][] = [
  [320, 250],
  [390, 330],
  [430, 420],
];
/** A phone 800 high: the bar's corner, its end and where Add has its button. */
const phone = (width: number, y: number) => {
  const { add, waist } = barLayout(width);
  const corner = { x: 0, y: 716 };
  return { add, right: add - waist, waist, corner, end: { x: add, y: corner.y + BAR.cy, r: BAR.end }, field: { x: width - 57, y, r: 25 } };
};

describe('the flight', () => {
  it.each(phones)('starts as the bar’s end and lands as the field’s button (%i wide)', (width, y) => {
    const { end, field } = phone(width, y);
    expect(flyingDrop(travel(end, field, 0), end, field)).toMatchObject({ ...end, stretch: 0, plus: 28 });
    expect(flyingDrop(travel(end, field, 1), end, field)).toEqual({ ...field, stretch: 0, plus: 24, near: 1 });
    let last = Infinity;
    for (const p of steps) {
      const d = flyingDrop(travel(end, field, p), end, field);
      const middle = d.y - d.stretch / 2;
      expect(middle).toBeLessThanOrEqual(last);
      last = middle;
      expect(dropPath(d, d.stretch)).not.toMatch(/NaN|Infinity/);
    }
  });

  it.each(phones)('draws the neck out of the bar, thins it and lets go once (%i wide)', (width, y) => {
    const { end, field, right, waist, corner } = phone(width, y);
    const a = { x: right, y: BAR.cy, r: BAR.r };
    const thickness = (d: Circle, sink: number) => {
      const j = barNeck({ right, drop: d, rest: waist, sink });
      return j ? Math.hypot(j.p3[0] - j.p4[0], j.p3[1] - j.p4[1]) : 0;
    };
    let last = Infinity;
    for (const p of steps) {
      const sink = easeInOut(Math.min(1, (p * 460) / 300));
      const down = sink * 84;
      const c = flyingDrop(travel(end, field, p), { ...end, y: end.y + down }, field);
      const drop = { ...c, y: c.y - corner.y - down };
      const j = barNeck({ right, drop, rest: waist, sink });
      const now = thickness(drop, sink);
      expect(now).toBeLessThanOrEqual(last + 0.2);
      // It fades to a thread before it goes, so nothing vanishes at once.
      if (!now && last) expect(last).toBeLessThan(16);
      last = now;
      if (!j) continue;
      expect(JSON.stringify(j)).not.toContain('null');
      // On the bar's curve, not on its flat edges, and on the round part of the drop.
      expect(Math.min(j.p1[0], j.p2[0])).toBeGreaterThanOrEqual(a.x - 0.001);
      if (c.stretch) expect(Math.min(j.p3[1], j.p4[1])).toBeGreaterThanOrEqual(drop.y - 0.001);
    }
    expect(last).toBe(0);
  });

  it.each(phones)('has the bar’s own neck at rest (%i wide)', (width, y) => {
    const { end, right, waist, corner } = phone(width, y);
    const drop = { ...end, y: end.y - corner.y };
    const neck = barNeck({ right, drop, rest: waist, sink: 0 })!;
    // What pillPath draws.
    const own = joint({ x: right, y: BAR.cy, r: BAR.r }, drop, BAR.r + BAR.end + 40)!;
    (Object.keys(own) as (keyof typeof own)[]).forEach((k) => {
      expect(neck[k][0]).toBeCloseTo(own[k][0], 6);
      expect(neck[k][1]).toBeCloseTo(own[k][1], 6);
    });
  });
});

let queue: Map<number, () => void>;
/** One frame, `ms` later. */
const pass = (ms: number) =>
  act(() => {
    jest.setSystemTime(Date.now() + ms);
    const due = [...queue.values()];
    queue.clear();
    due.forEach((f) => f());
  });

beforeEach(() => {
  jest.useFakeTimers();
  queue = new Map();
  let id = 0;
  global.requestAnimationFrame = (f) => {
    queue.set(++id, () => f(0));
    return id;
  };
  global.cancelAnimationFrame = (n) => void queue.delete(n as number);
});
afterEach(() => jest.useRealTimers());

describe('a drop on its way', () => {
  const { corner, end, field } = phone(390, 330);
  const bar = (): BarPlace => ({ corner, end });
  const id = {};
  let seen: FlyingDrop | undefined;
  const at = () => seen;
  const Probe = () => {
    seen = useFlight()?.drop;
    return null;
  };
  const go = (to: 'field' | 'bar') => act(() => fly(to));
  let tree: ReactTestRenderer;

  beforeEach(() => {
    act(() => void (tree = renderer.create(h(Probe))));
    placeBar(bar);
  });
  afterEach(() => {
    act(() => {
      land();
      tree.unmount();
    });
    dropField(id);
    placeBar(null);
  });

  it('goes to the field and is over when it is there', () => {
    placeField(id, () => ({ ...field, waits: false }));
    go('field');
    expect(at()).toMatchObject(end);
    pass(230);
    expect(at()!.y).toBeLessThan(end.y);
    pass(300);
    expect(at()).toBeUndefined();
  });

  it('turns round where it is', () => {
    placeField(id, () => ({ ...field, waits: false }));
    go('field');
    pass(230);
    const before = at();
    go('bar');
    expect(at()).toEqual(before);
    pass(500);
    expect(at()).toBeUndefined();
  });

  it('leaves from the field’s last place when that is gone', () => {
    go('field');
    placeField(id, () => ({ ...field, waits: false }));
    dropField(id);
    go('bar');
    expect(at()).toMatchObject(field);
  });

  it('stays with the bar when there is no field, or none in sight', () => {
    go('field');
    expect(at()).toBeUndefined();
    placeField(id, () => ({ ...field, y: 5000, waits: false }));
    go('field');
    expect(at()).toBeUndefined();
    go('bar');
    expect(at()).toBeUndefined();
  });

  it('turns towards a new field without a jump', () => {
    placeField(id, () => ({ ...field, waits: false }));
    go('field');
    pass(230);
    const before = at()!;
    dropField(id);
    placeField(id, () => ({ ...field, y: 450, waits: false }));
    pass(0);
    expect(at()!.x).toBeCloseTo(before.x);
    expect(at()!.y).toBeCloseTo(before.y, 0);
  });
});

it('runs one colour into another', () => {
  expect(tint('#16202e', '#8592a0', 0)).toBe('#16202e');
  expect(tint('#16202e', '#8592a0', 1)).toBe('#8592a0');
});

describe('the button on screen', () => {
  const App = ({ route, shown, fieldY = 330 }: { route: string; shown: boolean; fieldY?: number | null }) => {
    mockRoute = route;
    where = fieldY ?? 0;
    return h(
      Fragment,
      null,
      route === 'add' && fieldY !== null ? h(EntryLine, { value: '', onChange: () => undefined, onAdd: () => undefined, placeholder: '', label: 'x' }) : null,
      h(TabBar, { shown }),
      h(PlusFlight),
    );
  };
  let where = 0;
  let tree: ReactTestRenderer;
  // Told apart by height: the field, the bar, and the overlay over everything.
  const views = View.prototype as unknown as { getBoundingClientRect?: () => object };
  function box(this: { props: { style?: unknown } }) {
    const style = JSON.stringify(this.props.style ?? null);
    if (style.includes('"height":68')) return { x: 24, y: where, width: 702, height: 68 };
    return style.includes('"top":0') ? { x: 0, y: 0, width: 750, height: 1334 } : { x: 0, y: 1250, width: 750, height: 84 };
  }
  const to = (route: string, shown: boolean, fieldY?: number | null) => act(() => tree.update(h(App, { route, shown, fieldY })));
  /** Every + there is, and how many of them are in the air. */
  const pluses = () => {
    const all = JSON.stringify(tree.toJSON()).match(/"d":"M[^"]*"/g) ?? [];
    const still = all.filter((d) => d.includes('M12 5v14M5 12h14')).length;
    const flying = all.filter((d) => /"M[\d.]+ [\d.]+v\d+\.\d\dM[\d.]+ [\d.]+h\d+\.\d\d"/.test(d)).length;
    return { still, flying };
  };

  beforeEach(() => {
    mockStill = false;
    views.getBoundingClientRect = box;
    act(() => void (tree = renderer.create(h(App, { route: 'today', shown: true }))));
  });
  afterEach(() => {
    act(() => tree.unmount());
    delete views.getBoundingClientRect;
  });

  const settle = (each: { still: number; flying: number }) => {
    for (let i = 0; i < 27; i++) {
      expect(pluses()).toEqual(each);
      pass(16);
    }
    pass(100);
  };

  it('is one drop all the way there and back', () => {
    expect(pluses()).toEqual({ still: 1, flying: 0 });
    to('add', false);
    settle({ still: 0, flying: 1 });
    expect(pluses()).toEqual({ still: 1, flying: 0 });
    to('today', true);
    settle({ still: 0, flying: 1 });
    expect(pluses()).toEqual({ still: 1, flying: 0 });
  });

  it('is still one drop when it is turned round, and round again', () => {
    to('add', false);
    pass(150);
    to('today', true);
    pass(150);
    expect(pluses()).toEqual({ still: 0, flying: 1 });
    to('add', false);
    settle({ still: 0, flying: 1 });
    expect(pluses()).toEqual({ still: 1, flying: 0 });
  });

  it('goes with the bar when Add has no field, and when another page opens', () => {
    for (const page of ['add', 'settings']) {
      to(page, false, null);
      expect(pluses()).toEqual({ still: 1, flying: 0 });
      pass(400);
      expect(pluses()).toEqual({ still: 0, flying: 0 });
      to('today', true);
      expect(pluses()).toEqual({ still: 1, flying: 0 });
      pass(400);
    }
  });

  it('simply changes places with reduced motion', () => {
    mockStill = true;
    to('add', false);
    expect(pluses()).toEqual({ still: 1, flying: 0 });
    to('today', true);
    expect(pluses()).toEqual({ still: 1, flying: 0 });
  });
});
