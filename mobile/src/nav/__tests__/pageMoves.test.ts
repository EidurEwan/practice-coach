import { FADE, sideOf } from '../pageMoves';
import { AuthStep, Route } from '../router';

const today: Route = { name: 'today' };
const plan: Route = { name: 'plan' };
const subjects: Route = { name: 'subjects' };
const subject: Route = { name: 'subject', id: 'a' };
const settings: Route = { name: 'settings' };
const progress: Route = { name: 'progress' };
const add: Route = { name: 'add' };
const setup = (step: number): Route => ({ name: 'onboarding', step });
const account = (step: AuthStep, from: 'settings' | 'onboarding' = 'settings'): Route => ({ name: 'account', from, step });

/** There and back. */
const both = (a: Route, b: Route) => [sideOf(a, b), sideOf(b, a)];

describe('how one page takes over from another', () => {
  test('tabs move the way the highlight in the bar does', () => {
    expect(both(today, plan)).toEqual([1, -1]);
    expect(both(plan, subjects)).toEqual([1, -1]);
    expect(both(today, subjects)).toEqual([1, -1]);
  });

  test('going deeper comes from the right, and going back from the left', () => {
    expect(both(today, settings)).toEqual([1, -1]);
    expect(both(subject, settings)).toEqual([1, -1]);
    expect(both(subjects, progress)).toEqual([1, -1]);
    expect(both(progress, subject)).toEqual([1, -1]);
    for (const step of ['welcome', 'done'] as const) expect(both(settings, account(step))).toEqual([1, -1]);
    expect(both(account('welcome'), account('create'))).toEqual([1, -1]);
    expect(both(account('welcome'), account('forgot'))).toEqual([1, -1]);
    expect(both(account('create'), account('verify'))).toEqual([1, -1]);
    expect(sideOf(account('verify'), account('done'))).toBe(1);
  });

  test('setup lies before everything else', () => {
    expect(both(setup(1), account('welcome', 'onboarding'))).toEqual([1, -1]);
    expect(sideOf(setup(2), today)).toBe(1);
  });

  test('nothing moves sideways to or from Add', () => {
    for (const r of [today, plan, subjects, subject, settings]) expect(both(r, add)).toEqual([0, 0]);
  });

  test('screens that hand their drops over swap at once', () => {
    expect(both(today, { name: 'session', more: true })).toEqual([null, null]);
    expect(both(subjects, subject)).toEqual([null, null]);
    expect(both(setup(1), setup(2))).toEqual([null, null]);
  });

  test('any other pair only fades', () => {
    expect(both(subject, today)).toEqual([0, 0]);
    expect(both(progress, { name: 'sky' })).toEqual([0, 0]);
    expect(both(subject, { name: 'subject', id: 'b' })).toEqual([0, 0]);
  });

  test('the screen never empties halfway', () => {
    const at = (ms: number, f: { ms: number; ease: (t: number) => number }) => f.ease(Math.min(1, ms / f.ms));
    for (let ms = 0; ms <= 300; ms += 5) expect(1 - at(ms, FADE.out) + at(ms, FADE.in)).toBeGreaterThan(0.75);
  });
});

it('goes from the example into setup, and only fades in from Settings', () => {
  const tour = (step: number): Route => ({ name: 'tour', step });
  expect(sideOf(tour(1), tour(2))).toBeNull();
  expect(sideOf(tour(3), setup(1))).toBe(1);
  expect(sideOf(setup(1), tour(1))).toBe(-1);
  expect(sideOf({ name: 'settings' }, tour(1))).toBe(0);
});
