import { addDays, Day, daysBetween, formatShort } from './dates';
import { DaysOff } from './types';

/**
 * The list of breaks behind Settings: in order, and never two that touch.
 * What reviews do about them is in `arrange`.
 */

/** Breaks over for longer than this are let go. Newer ones still explain why nothing was done. */
export const KEEP_DAYS = 30;

const inOrder = ({ from, to }: DaysOff): DaysOff => (from <= to ? { from, to } : { from: to, to: from });

export function addOff(list: DaysOff[], range: DaysOff, today: Day): DaysOff[] {
  const out: DaysOff[] = [];
  for (const o of [...list, range].map(inOrder).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))) {
    const last = out[out.length - 1];
    // Off until Friday and off from Saturday is one break.
    if (last && o.from <= addDays(last.to, 1)) out[out.length - 1] = { from: last.from, to: o.to > last.to ? o.to : last.to };
    else out.push(o);
  }
  return out.filter((o) => daysBetween(o.to, today) <= KEEP_DAYS);
}

/** The days already taken stay: only what is left of a break can be given back. */
export function removeOff(list: DaysOff[], range: DaysOff, today: Day): DaysOff[] {
  return list.flatMap((o) => {
    if (o.from !== range.from || o.to !== range.to) return [o];
    if (o.from >= today) return [];
    const yesterday = addDays(today, -1);
    return [o.to > yesterday ? { from: o.from, to: yesterday } : o];
  });
}

/** Those not over yet, the next one first. */
export function comingOff(list: DaysOff[], today: Day): DaysOff[] {
  return list.filter((o) => o.to >= today).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** "Fri 2 Jan", or "Fri 2 Jan to Mon 5 Jan". */
export function offLabel({ from, to }: DaysOff): string {
  return from === to ? formatShort(from) : `${formatShort(from)} to ${formatShort(to)}`;
}
