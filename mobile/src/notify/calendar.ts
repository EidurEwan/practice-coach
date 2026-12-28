import { Platform } from 'react-native';
import { parseTime } from './reminders';

/**
 * A daily event for the calendar of the phone, with an alert.
 *
 * On the web there is nothing of the app's own that can speak up while it is
 * closed, and the calendar can. The events are files that are part of the site
 * (public/calendar), one for each time, and not made on the spot: an iPhone
 * hands a file from a server to its calendar, and is not known to do that with
 * one a page has made. `STUDY_EVENTS=write npx jest calendar` writes them.
 */
export const HAS_CALENDAR = Platform.OS === 'web';

/** Each half hour from 6 in the morning to half past 11 at night. */
export const STUDY_TIMES = Array.from({ length: 36 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
export const DEFAULT_STUDY_TIME = '17:00';

/** Half an hour later, or earlier with -1. After the last comes the first. */
export function shiftTime(time: string, by: 1 | -1): string {
  const { hour, minute } = parseTime(time);
  const at = Math.round((hour * 60 + minute) / 30) - 12;
  return STUDY_TIMES[(((at + by) % STUDY_TIMES.length) + STUDY_TIMES.length) % STUDY_TIMES.length];
}

export const eventFile = (time: string) => `calendar/${time.replace(':', '')}.ics`;

/**
 * The time has no zone, so it is the same on the clock wherever you are. No link
 * to the app: on an iPhone it would open in Safari, which does not have what is
 * saved in the app on the home screen.
 */
export function eventText(time: string): string {
  const at = time.replace(':', '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Interval//Study time//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:study-${at}@interval`,
    'DTSTAMP:20261228T000000Z',
    `DTSTART:20261228T${at}00`,
    'DURATION:PT30M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Study',
    'DESCRIPTION:Open Interval and press Start.',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Study',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/** Opened by a link, so the app itself stays where it is. Has to come straight from a press. */
export function openEvent(time: string) {
  const a = document.createElement('a');
  a.href = eventFile(time);
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
