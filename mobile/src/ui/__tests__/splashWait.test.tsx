import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../theme/theme';
import { Splash } from '../splash';
import { GATHER, SPLASH_HOLD, SPLASH_MOST, splashStays } from '../splashShape';

test('it stays long enough to be seen, and waits for the account only so long', () => {
  expect(splashStays(true, 200, 0)).toBe(SPLASH_HOLD - 200);
  expect(splashStays(true, 5000, 0)).toBe(0);
  expect(splashStays(false, 5000, 0)).toBe(SPLASH_MOST);
  expect(splashStays(false, 5000, SPLASH_MOST + 1)).toBe(0);
});

describe('the splash', () => {
  let tree: renderer.ReactTestRenderer;
  const done = jest.fn();
  const draw = (ready: boolean) => (
    <ThemeProvider choice="light" onChoice={() => undefined}>
      <Splash ready={ready} pour={false} onDone={done} />
    </ThemeProvider>
  );
  const pass = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

  beforeEach(() => {
    jest.useFakeTimers();
    done.mockClear();
  });
  afterEach(() => {
    act(() => tree.unmount());
    jest.useRealTimers();
  });

  it('opens soon after what it waited for is there', () => {
    act(() => void (tree = renderer.create(draw(false))));
    pass(1200);
    expect(done).not.toHaveBeenCalled();
    act(() => tree.update(draw(true)));
    pass(GATHER + 100);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('opens without it when it takes too long, and only once when it comes after all', () => {
    act(() => void (tree = renderer.create(draw(false))));
    pass(SPLASH_MOST + 100);
    act(() => tree.update(draw(true)));
    pass(GATHER + 100);
    expect(done).toHaveBeenCalledTimes(1);
    pass(5000);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
