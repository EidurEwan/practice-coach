import { createContext, useContext, useLayoutEffect } from 'react';
import { Platform } from 'react-native';

/** True inside a page that is on its way out. It no longer says what the top looks like. */
export const Leaving = createContext(false);

let ground: string | null = null;
let over: { color: string }[] = [];

/**
 * The colour behind the clock when the web app is opened from a home screen and iOS
 * starts the page under a strip instead of running it up behind the clock. The
 * phone paints that strip itself, from `theme-color` or from the page's background
 * depending on its version, so both are kept the same.
 */
function paint() {
  const color = over.at(-1)?.color ?? ground;
  if (!color || typeof document === 'undefined') return;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
}

/** For the app: the colour under every page. */
export function useGround(color: string) {
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    ground = color;
    paint();
  }, [color]);
}

/** For a page whose top is not the ground's colour. Null when it is. */
export function useTopColour(color: string | null) {
  const leaving = useContext(Leaving);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !color || leaving) return;
    const mine = { color };
    over.push(mine);
    paint();
    return () => {
      over = over.filter((o) => o !== mine);
      paint();
    };
  }, [color, leaving]);
}

/** Opened from an iPhone's home screen. The page starts under a strip in one flat colour if the top inset is 0. */
export const UNDER_STRIP = Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as { standalone?: boolean }).standalone === true;
