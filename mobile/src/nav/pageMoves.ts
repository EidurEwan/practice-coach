import { Easing } from 'react-native';
import { motion } from '../theme/tokens';
import { AuthStep, Route, RouteName, TABS } from './router';

/** How one page takes over from another, kept pure so it can be tested without a renderer. */

/** Which side the new page comes in from: 1 the right, -1 the left, 0 neither, it only fades. */
export type Side = -1 | 0 | 1;

/** How far a page drifts. Enough to say which way, not enough to have to wait for. */
export const DRIFT = 24;

/** The old page is gone in the first third. The new one is mostly there by then, so the two never dip together. */
export const FADE = {
  out: { ms: motion.page / 3, ease: Easing.linear },
  in: { ms: motion.page * 0.6, ease: Easing.out(Easing.quad) },
};

/** Drawings on these pairs run from one screen into the other, which only works when both change in one commit. */
const HANDS_OVER: [RouteName, RouteName][] = [
  ['today', 'session'],
  ['subjects', 'subject'],
  ['onboarding', 'onboarding'],
  ['tour', 'tour'],
];

const AUTH: AuthStep[] = ['welcome', 'forgot', 'create', 'verify', 'done'];

/** How far in a page lies. Setup comes before everything, the account steps after Settings. */
function depth(route: Route): number {
  switch (route.name) {
    case 'tour':
      return -2;
    case 'onboarding':
      return -1;
    // Between the subjects it is opened from and the one it opens.
    case 'progress':
      return 0.5;
    case 'settings':
      return 2;
    case 'account':
      return 3 + AUTH.indexOf(route.step);
    default:
      return TABS.includes(route.name) ? 0 : 1;
  }
}

/** The side `to` comes in from when it replaces `from`, or null when the two swap at once. */
export function sideOf(from: Route, to: Route): Side | null {
  const pair = (a: RouteName, b: RouteName) => (from.name === a && to.name === b) || (from.name === b && to.name === a);
  if (HANDS_OVER.some(([a, b]) => pair(a, b))) return null;

  // The + flies between the bar and Add's field, so the field has to hold still.
  if (from.name === 'add' || to.name === 'add') return 0;

  // Before everything in setup, but asked for from Settings it is neither before nor after.
  if (pair('tour', 'settings')) return 0;

  // Night falls over the whole page. Sideways, its edge would show.
  if (from.name === 'sky' || to.name === 'sky') return 0;

  // The way the bar's highlight goes.
  if (TABS.includes(from.name) && TABS.includes(to.name)) return Math.sign(TABS.indexOf(to.name) - TABS.indexOf(from.name)) as Side;

  const steps = (r: Route) => r.name === 'progress' || r.name === 'settings' || r.name === 'account' || r.name === 'onboarding' || r.name === 'tour';
  return steps(from) || steps(to) ? (Math.sign(depth(to) - depth(from)) as Side) : 0;
}
