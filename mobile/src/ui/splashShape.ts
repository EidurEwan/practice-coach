import { MARK } from './logo';
import { Drop } from './metaball';

/**
 * The first thing on screen: the logo in the middle of the window. The page has
 * the same drawing in itself (public/index.html), so that it is there before any
 * of this has loaded. `SPLASH=write npx jest splash` writes it in from here.
 */

/** The logo is up at least this long from when the app was opened, so it can be seen. */
export const SPLASH_HOLD = 900;
/** It waits for what the account has at most this long from when the app itself was there. */
export const SPLASH_MOST = 2000;
/** How much longer the logo stays, from how long ago the app was opened and the splash took over. */
export const splashStays = (ready: boolean, opened: number, tookOver: number) =>
  Math.max(0, SPLASH_HOLD - opened, ready ? 0 : SPLASH_MOST - tookOver);
/** The three drops running together into one. */
export const GATHER = 520;

export const SPLASH_SCALE = 1.1;
/** Where the logo's own zero lies from the middle of the window. */
export const SPLASH_AT = { x: 38.5 * SPLASH_SCALE, y: -48 };
/** From the middle of the window down to the line the name stands on. */
export const WORD_AT = 82;
/** The name in its own face, drawn out, since the font is not there yet either. Its middle is at 0. */
export const WORD =
  'M-63.9 -20.25H-58.31V0H-63.9ZM-55.89 -15.42H-50.35L-49.35 -9.26V0H-54.86V-10.1ZM-43.68 -15.88Q-41.47 -15.88 -39.9 -14.98Q-38.34 -14.09 -37.51 -12.47Q-36.69 -10.85 -36.69 -8.64V0H-42.2V-7.83Q-42.2 -9.56 -43.07 -10.48Q-43.95 -11.39 -45.6 -11.39Q-46.73 -11.39 -47.58 -10.91Q-48.43 -10.42 -48.89 -9.53Q-49.35 -8.64 -49.35 -7.42L-51.05 -8.32Q-50.73 -10.77 -49.68 -12.46Q-48.62 -14.15 -47.08 -15.01Q-45.54 -15.88 -43.68 -15.88ZM-35.45 -11.34V-13.74L-32.32 -15.01L-29.95 -19.57H-26.81V-15.42H-20.33V-11.34H-26.81V-6.8Q-26.81 -5.13 -26.14 -4.46Q-25.46 -3.78 -23.68 -3.78Q-22.55 -3.78 -21.67 -3.98Q-20.79 -4.18 -20.06 -4.51V-0.35Q-20.87 -0.05 -22.2 0.19Q-23.52 0.43 -24.92 0.43Q-27.49 0.43 -29.12 -0.35Q-30.76 -1.13 -31.54 -2.61Q-32.32 -4.08 -32.32 -6.05V-11.34ZM-9.03 0.43Q-11.84 0.43 -14.04 -0.59Q-16.24 -1.62 -17.51 -3.47Q-18.78 -5.32 -18.78 -7.78Q-18.78 -10.18 -17.56 -12Q-16.35 -13.82 -14.23 -14.85Q-12.11 -15.88 -9.43 -15.88Q-6.65 -15.88 -4.69 -14.67Q-2.74 -13.47 -1.67 -11.29Q-0.6 -9.1 -0.6 -6.13H-14.32V-9.45H-3.71L-5.52 -8.29Q-5.63 -9.48 -6.11 -10.3Q-6.6 -11.12 -7.39 -11.56Q-8.19 -11.99 -9.3 -11.99Q-10.51 -11.99 -11.38 -11.5Q-12.24 -11.02 -12.73 -10.17Q-13.21 -9.31 -13.21 -8.18Q-13.21 -6.72 -12.55 -5.71Q-11.89 -4.7 -10.61 -4.16Q-9.33 -3.62 -7.46 -3.62Q-5.76 -3.62 -4.07 -4.06Q-2.39 -4.51 -1.01 -5.32V-1.81Q-2.6 -0.73 -4.64 -0.15Q-6.68 0.43 -9.03 0.43ZM0.77 -15.42H6.38L7.3 -9.91V0H1.79V-10.23ZM14.54 -15.66V-10.96Q13.73 -11.12 13.01 -11.19Q12.29 -11.26 11.7 -11.26Q10.51 -11.26 9.51 -10.79Q8.52 -10.31 7.91 -9.23Q7.3 -8.15 7.3 -6.34L6.25 -7.64Q6.46 -9.31 6.9 -10.79Q7.33 -12.26 8.07 -13.41Q8.81 -14.55 9.92 -15.21Q11.03 -15.88 12.62 -15.88Q13.08 -15.88 13.56 -15.82Q14.05 -15.77 14.54 -15.66ZM26.06 -2.62 24.17 -2.65 29.51 -15.42H35.4L28.19 0H21.9L14.69 -15.42H20.79ZM50.62 0 49.92 -5.56 50.65 -7.7 49.92 -9.83 50.62 -15.42H56.34L55.37 -7.72L56.34 0ZM51.92 -7.7Q51.54 -5.26 50.42 -3.43Q49.3 -1.59 47.58 -0.58Q45.87 0.43 43.68 0.43Q41.41 0.43 39.7 -0.58Q37.98 -1.59 37.01 -3.44Q36.04 -5.29 36.04 -7.7Q36.04 -10.15 37.01 -11.99Q37.98 -13.82 39.7 -14.85Q41.41 -15.88 43.68 -15.88Q45.87 -15.88 47.58 -14.86Q49.3 -13.85 50.43 -12.03Q51.57 -10.21 51.92 -7.7ZM41.63 -7.7Q41.63 -6.56 42.1 -5.67Q42.58 -4.78 43.41 -4.28Q44.25 -3.78 45.33 -3.78Q46.46 -3.78 47.46 -4.28Q48.46 -4.78 49.22 -5.67Q49.97 -6.56 50.35 -7.7Q49.97 -8.86 49.22 -9.75Q48.46 -10.64 47.46 -11.15Q46.46 -11.66 45.33 -11.66Q44.25 -11.66 43.41 -11.15Q42.58 -10.64 42.1 -9.75Q41.63 -8.86 41.63 -7.7ZM58.74 -20.79H64.28V0H58.74Z';

/** The one drop left: in the middle of where the three were, with about as much in it as they had. */
const ONE = { x: 0, y: -26, r: 58 };

/** From the logo at 0 to one drop at 1, in the window. The largest lies on top, so the others go in behind it. */
export function splashDrops(width: number, height: number, p: number): Drop[] {
  // Apart a little first, to gather speed, and no braking: the first screen takes the last drop on from there.
  const e = p * p * (2.8 * p - 1.8);
  const m = (a: number, b: number) => a + (b - a) * e;
  const drops = MARK.map((d, i): Drop => ({
    ...d,
    x: width / 2 + m(SPLASH_AT.x + d.x * SPLASH_SCALE, ONE.x),
    y: height / 2 + m(SPLASH_AT.y + d.y * SPLASH_SCALE, ONE.y),
    r: m(d.r * SPLASH_SCALE, i ? d.r * 0.6 : ONE.r),
    cling: d.cling && d.cling * SPLASH_SCALE,
  }));
  return p < 1 ? drops : drops.slice(0, 1);
}
