import type { Route, RouteName } from './router';

/**
 * The walk around the app, on the real pages. The words say what a page is for and
 * never ask for a tap on it, since opening something else ends the walk. Kept pure so it can be tested without a renderer.
 */

type Stop = {
  page: Extract<RouteName, 'today' | 'plan' | 'subjects' | 'progress' | 'settings'>;
  /** What in the bar it hangs from: the page itself, or the one it is opened from. */
  at: 'today' | 'plan' | 'subjects' | 'add';
  title: string;
  about: string;
  /** On a wide window, where the way there is another one. */
  aboutWide?: string;
};

export const GUIDE: Stop[] = [
  { page: 'today', at: 'today', title: 'Today', about: 'What to study now, one thing at a time. The app picks the order.' },
  { page: 'plan', at: 'plan', title: 'Plan', about: 'What comes back on which day. The app fills it in for you.' },
  { page: 'subjects', at: 'subjects', title: 'Subjects', about: 'Everything you study. Each one holds its topics and its exam date.' },
  { page: 'progress', at: 'subjects', title: 'Progress', about: 'How each subject is going. You open it from Subjects.' },
  {
    page: 'settings',
    at: 'today',
    title: 'Settings',
    about: 'Topics a day, days off and reminders. You open it at the top of Today.',
    aboutWide: 'Topics a day, days off and reminders.',
  },
  { page: 'today', at: 'add', title: 'Add', about: 'New topics from class and homework go in here. The app plans them.' },
];

/** Where the walk is once `route` is on screen: along with a page that is on it, over on any other. */
export function follow(step: number | null, route: Route): number | null {
  if (step === null || GUIDE[step].page === route.name) return step;
  const stop = GUIDE.findIndex((s) => s.page === route.name);
  return stop < 0 ? null : stop;
}
